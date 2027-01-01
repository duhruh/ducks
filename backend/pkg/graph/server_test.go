package graph

import (
	"context"
	"errors"
	"testing"

	"github.com/duhruh/ducks/backend/pkg/auth"
	"github.com/duhruh/ducks/backend/pkg/models"
	ps "github.com/duhruh/ducks/backend/proto/v1/graph"
	"github.com/google/go-cmp/cmp"
	"github.com/google/uuid"
	"google.golang.org/protobuf/testing/protocmp"
)

type FakeGraphRepo struct {
	graphsById             map[uuid.UUID]*models.Graph
	saveError              bool
	deleteError            bool
	listError              bool
	lastOwner              *uuid.UUID
	lastIncludeUnPublished bool
}

func (f *FakeGraphRepo) Save(graph *models.Graph) error {
	if f.saveError {
		return errors.New("what")
	}
	return nil
}
func (f *FakeGraphRepo) Find(uuid uuid.UUID) (*models.Graph, error) {
	g, ok := f.graphsById[uuid]
	if !ok {
		return nil, errors.New("what")
	}
	return g, nil
}
func (f *FakeGraphRepo) Delete(graph *models.Graph) error {
	if f.deleteError {
		return errors.New("delete")
	}
	return nil
}
func (f *FakeGraphRepo) List(page int, owner *uuid.UUID, includeUnPublished bool) ([]models.Graph, error) {
	f.lastOwner = owner
	f.lastIncludeUnPublished = includeUnPublished
	if f.listError {
		return []models.Graph{}, errors.New("list")
	}

	var graphs []models.Graph
	for _, v := range f.graphsById {
		graphs = append(graphs, *v)
	}
	return graphs, nil
}

type FakeFavoriteRepo struct {
	saveError        bool
	deleteError      bool
	favoritesByUuids map[uuid.UUID][]models.Favorite
}

func (f *FakeFavoriteRepo) Save(favorite *models.Favorite) error {
	if f.saveError {
		return errors.New("error")
	}
	return nil
}
func (f *FakeFavoriteRepo) FindByUserId(id uuid.UUID) ([]models.Favorite, error) {
	favorites, ok := f.favoritesByUuids[id]
	if !ok {
		return nil, errors.New("no")
	}

	return favorites, nil
}
func (f *FakeFavoriteRepo) FindByUserIdGraphId(userId uuid.UUID, graphId uuid.UUID) (*models.Favorite, error) {
	favorites, err := f.FindByUserId(userId)
	if err != nil {
		return nil, err
	}

	for _, f := range favorites {
		if f.GraphUUID == graphId {
			return &f, nil
		}
	}
	return nil, errors.New("no")
}
func (f *FakeFavoriteRepo) Delete(favorite *models.Favorite) error {
	if f.deleteError {
		return errors.New("no")
	}
	return nil
}
func Test_graphServer_CreateGraph(t *testing.T) {
	type args struct {
		c  context.Context
		in *ps.CreateGraphRequest
	}
	tests := []struct {
		name    string
		s       ps.GraphServer
		args    args
		want    *ps.CreateGraphResponse
		wantErr bool
	}{
		{
			name: "invalid uuid in context",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c:  context.Background(),
				in: &ps.CreateGraphRequest{},
			},
			wantErr: true,
		},
		{
			name: "unable to save graph",
			s:    NewServer(&FakeGraphRepo{saveError: true}, &FakeFavoriteRepo{}),
			args: args{
				c:  auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.CreateGraphRequest{},
			},
			wantErr: true,
		},
		{
			name: "graph saved",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.CreateGraphRequest{
					Graph: &ps.OwnedGraph{
						Name: "hello",
					},
				},
			},
			want: &ps.CreateGraphResponse{
				Graph: &ps.OwnedGraph{
					Name: "hello",
				},
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.CreateGraph(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("graphServer.CreateGraph() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if tt.want != nil && got.Graph.Name != tt.want.Graph.Name {
				t.Errorf("graphServer.CreateGraph() = %v, want %v", got, tt.want)
			}
		})
	}
}

func Test_graphServer_ReadGraph(t *testing.T) {
	graph := models.NewGraph("hello", uuid.New(), nil)
	graph.UUID = uuid.New()
	type args struct {
		c  context.Context
		in *ps.ReadGraphRequest
	}
	tests := []struct {
		name    string
		s       ps.GraphServer
		args    args
		want    *ps.ReadGraphResponse
		wantErr bool
	}{
		{
			name: "invalid uuid",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c:  context.Background(),
				in: &ps.ReadGraphRequest{Graph: &ps.OwnedGraph{Uuid: "no"}},
			},
			wantErr: true,
		},
		{
			name: "find error",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c:  context.Background(),
				in: &ps.ReadGraphRequest{Graph: &ps.OwnedGraph{Uuid: uuid.New().String()}},
			},
			wantErr: true,
		},
		{
			name: "reads a graph",
			s: NewServer(&FakeGraphRepo{
				graphsById: map[uuid.UUID]*models.Graph{graph.UUID: graph},
			}, &FakeFavoriteRepo{}),
			args: args{
				c:  context.Background(),
				in: &ps.ReadGraphRequest{Graph: &ps.OwnedGraph{Uuid: graph.UUID.String()}},
			},
			want: &ps.ReadGraphResponse{
				Graph: &ps.OwnedGraph{
					Uuid:  graph.UUID.String(),
					Name:  graph.Name,
					Owner: graph.Owner.String(),
				},
			},
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.ReadGraph(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("graphServer.ReadGraph() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				protocmp.Transform(),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "createdAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "updatedAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "deletedAt"),
			}

			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("graphServer.ReadGraph() = %v, want %v", got, tt.want)
			}
		})
	}
}

func Test_graphServer_UpdateGraph(t *testing.T) {
	graph := models.NewGraph("hello", uuid.New(), nil)
	graph.UUID = uuid.New()
	type args struct {
		c  context.Context
		in *ps.UpdateGraphRequest
	}
	tests := []struct {
		name    string
		s       ps.GraphServer
		args    args
		want    *ps.UpdateGraphResponse
		wantErr bool
	}{
		{
			name: "invalid uuid",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c: context.Background(),
				in: &ps.UpdateGraphRequest{
					Graph: &ps.OwnedGraph{
						Uuid: "no",
					},
				},
			},
			wantErr: true,
		},
		{
			name: "find error",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c: context.Background(),
				in: &ps.UpdateGraphRequest{
					Graph: &ps.OwnedGraph{
						Uuid: uuid.NewString(),
					},
				},
			},
			wantErr: true,
		},
		{
			name: "invalid user",
			s: NewServer(&FakeGraphRepo{
				graphsById: map[uuid.UUID]*models.Graph{
					graph.UUID: graph,
				},
			}, &FakeFavoriteRepo{}),
			args: args{
				c: context.Background(),
				in: &ps.UpdateGraphRequest{
					Graph: &ps.OwnedGraph{
						Uuid: graph.UUID.String(),
					},
				},
			},
			wantErr: true,
		},
		{
			name: "user does not own graph",
			s: NewServer(&FakeGraphRepo{
				graphsById: map[uuid.UUID]*models.Graph{
					graph.UUID: graph,
				},
			}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.UpdateGraphRequest{
					Graph: &ps.OwnedGraph{
						Uuid: graph.UUID.String(),
					},
				},
			},
			wantErr: true,
		},
		{
			name: "cannot save graph",
			s: NewServer(&FakeGraphRepo{
				graphsById: map[uuid.UUID]*models.Graph{
					graph.UUID: graph,
				},
				saveError: true,
			}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), graph.Owner),
				in: &ps.UpdateGraphRequest{
					Graph: &ps.OwnedGraph{
						Uuid: graph.UUID.String(),
					},
				},
			},
			wantErr: true,
		},
		{
			name: "saves graph",
			s: NewServer(&FakeGraphRepo{
				graphsById: map[uuid.UUID]*models.Graph{
					graph.UUID: graph,
				},
			}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), graph.Owner),
				in: &ps.UpdateGraphRequest{
					Graph: &ps.OwnedGraph{
						Uuid: graph.UUID.String(),
						Name: graph.Name + "updatedName",
					},
				},
			},
			wantErr: false,
			want: &ps.UpdateGraphResponse{
				Graph: &ps.OwnedGraph{
					Name:  graph.Name + "updatedName",
					Uuid:  graph.UUID.String(),
					Owner: graph.Owner.String(),
				},
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.UpdateGraph(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("graphServer.UpdateGraph() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				protocmp.Transform(),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "createdAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "updatedAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "deletedAt"),
			}

			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("graphServer.UpdateGraph() = %v, want %v", got, tt.want)
			}
		})
	}
}

func Test_graphServer_DeleteGraph(t *testing.T) {
	graph := models.NewGraph("hello", uuid.New(), nil)
	graph.UUID = uuid.New()
	type args struct {
		c  context.Context
		in *ps.DeleteGraphRequest
	}
	tests := []struct {
		name    string
		s       ps.GraphServer
		args    args
		want    *ps.DeleteGraphResponse
		wantErr bool
	}{
		{
			name: "invalid auth uuid",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c:  context.Background(),
				in: &ps.DeleteGraphRequest{},
			},
			wantErr: true,
		},
		{
			name: "invalid graph uuid",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.DeleteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: "no"},
				},
			},
			wantErr: true,
		},
		{
			name: "unable to find graph",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.DeleteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: uuid.NewString()},
				},
			},
			wantErr: true,
		},

		{
			name: "graph not owned by user",
			s: NewServer(&FakeGraphRepo{
				graphsById: map[uuid.UUID]*models.Graph{
					graph.UUID: graph,
				},
			}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.DeleteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: graph.UUID.String()},
				},
			},
			wantErr: true,
		},

		{
			name: "delete graph error",
			s: NewServer(&FakeGraphRepo{
				graphsById: map[uuid.UUID]*models.Graph{
					graph.UUID: graph,
				},
				deleteError: true,
			}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), graph.Owner),
				in: &ps.DeleteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: graph.UUID.String()},
				},
			},
			wantErr: true,
		},

		{
			name: "deletes graph",
			s: NewServer(&FakeGraphRepo{
				graphsById: map[uuid.UUID]*models.Graph{
					graph.UUID: graph,
				},
			}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), graph.Owner),
				in: &ps.DeleteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: graph.UUID.String()},
				},
			},
			want: &ps.DeleteGraphResponse{
				Graph: &ps.OwnedGraph{
					Uuid:  graph.UUID.String(),
					Name:  graph.Name,
					Owner: graph.Owner.String(),
				},
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.DeleteGraph(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("graphServer.DeleteGraph() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				protocmp.Transform(),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "createdAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "updatedAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "deletedAt"),
			}

			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("graphServer.DeleteGraph() = %v, want %v", got, tt.want)
			}
		})
	}
}

func Test_graphServer_ListGraphs(t *testing.T) {
	owner := uuid.New()
	graph := models.NewGraph("hello", owner, nil)
	graph.UUID = uuid.New()
	type args struct {
		c  context.Context
		in *ps.ListGraphsRequest
	}
	tests := []struct {
		name    string
		s       ps.GraphServer
		args    args
		want    *ps.ListGraphsResponse
		wantErr bool
	}{
		{
			name: "list auth error",
			s:    NewServer(&FakeGraphRepo{listError: true}, &FakeFavoriteRepo{}),
			args: args{
				c: context.Background(),
				in: &ps.ListGraphsRequest{
					PageFilter: &ps.PageFilter{
						Page: 0,
					},
				},
			},
			wantErr: true,
		},
		{
			name: "list error",
			s:    NewServer(&FakeGraphRepo{listError: true}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.ListGraphsRequest{
					PageFilter: &ps.PageFilter{
						Page: 0,
					},
				},
			},
			wantErr: true,
		},
		{
			name: "list graphs with owner",
			s: NewServer(&FakeGraphRepo{graphsById: map[uuid.UUID]*models.Graph{
				graph.UUID: graph,
			}}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), owner),
				in: &ps.ListGraphsRequest{
					PageFilter: &ps.PageFilter{
						Page: 0,
					},
					OwnerFilter: &ps.OwnerFilter{
						Uuid: owner.String(),
					},
				},
			},
			want: &ps.ListGraphsResponse{
				Graphs: []*ps.OwnedGraph{
					{
						Name:  graph.Name,
						Owner: graph.Owner.String(),
						Uuid:  graph.UUID.String(),
					},
				},
			},
		},
		{
			name: "list graphs",
			s: NewServer(&FakeGraphRepo{graphsById: map[uuid.UUID]*models.Graph{
				graph.UUID: graph,
			}}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.ListGraphsRequest{
					PageFilter: &ps.PageFilter{
						Page: 0,
					},
				},
			},
			want: &ps.ListGraphsResponse{
				Graphs: []*ps.OwnedGraph{
					{
						Name:  graph.Name,
						Owner: graph.Owner.String(),
						Uuid:  graph.UUID.String(),
					},
				},
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.ListGraphs(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("graphServer.ListGraphs() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				protocmp.Transform(),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "createdAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "updatedAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "deletedAt"),
			}

			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("graphServer.ListGraphs() = %v, want %v", got, tt.want)
			}
		})
	}
}

func Test_graphServer_ListGraphs_UnpublishedVisibility(t *testing.T) {
	ownerID := uuid.New()
	otherUserID := uuid.New()

	t.Run("owner sees own unpublished graphs", func(t *testing.T) {
		repo := &FakeGraphRepo{}
		srv := NewServer(repo, &FakeFavoriteRepo{})
		ctx := auth.WithUserUUID(context.Background(), ownerID)
		_, err := srv.ListGraphs(ctx, &ps.ListGraphsRequest{
			OwnerFilter: &ps.OwnerFilter{Uuid: ownerID.String()},
		})
		if err != nil {
			t.Fatalf("ListGraphs() unexpected error = %v", err)
		}
		if !repo.lastIncludeUnPublished {
			t.Errorf("expected includeUnPublished=true when owner queries own graphs, got false")
		}
		if repo.lastOwner == nil || *repo.lastOwner != ownerID {
			t.Errorf("expected owner=%v, got %v", ownerID, repo.lastOwner)
		}
	})

	t.Run("other user does not see owner unpublished graphs", func(t *testing.T) {
		repo := &FakeGraphRepo{}
		srv := NewServer(repo, &FakeFavoriteRepo{})
		ctx := auth.WithUserUUID(context.Background(), otherUserID)
		_, err := srv.ListGraphs(ctx, &ps.ListGraphsRequest{
			OwnerFilter: &ps.OwnerFilter{Uuid: ownerID.String()},
		})
		if err != nil {
			t.Fatalf("ListGraphs() unexpected error = %v", err)
		}
		if repo.lastIncludeUnPublished {
			t.Errorf("expected includeUnPublished=false when different user queries owner graphs, got true")
		}
	})

	t.Run("nil owner filter does not include unpublished graphs", func(t *testing.T) {
		repo := &FakeGraphRepo{}
		srv := NewServer(repo, &FakeFavoriteRepo{})
		ctx := auth.WithUserUUID(context.Background(), ownerID)
		_, err := srv.ListGraphs(ctx, &ps.ListGraphsRequest{})
		if err != nil {
			t.Fatalf("ListGraphs() unexpected error = %v", err)
		}
		if repo.lastIncludeUnPublished {
			t.Errorf("expected includeUnPublished=false when owner filter is nil, got true")
		}
	})
}

func Test_graphServer_FavoriteGraph(t *testing.T) {
	graph := models.NewGraph("hello", uuid.New(), nil)
	graph.UUID = uuid.New()
	type args struct {
		c  context.Context
		in *ps.FavoriteGraphRequest
	}
	tests := []struct {
		name    string
		s       ps.GraphServer
		args    args
		want    *ps.FavoriteGraphResponse
		wantErr bool
	}{
		{
			name: "auth uuid is invalid",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c:  context.Background(),
				in: &ps.FavoriteGraphRequest{},
			},
			wantErr: true,
		},
		{
			name: "graph id is bad",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.FavoriteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: "no"},
				},
			},
			wantErr: true,
		},
		{
			name: "graph cannot be found",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.FavoriteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: uuid.NewString()},
				},
			},
			wantErr: true,
		},
		{
			name: "favorite save error",
			s: NewServer(&FakeGraphRepo{
				graphsById: map[uuid.UUID]*models.Graph{
					graph.UUID: graph,
				},
			}, &FakeFavoriteRepo{saveError: true}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.FavoriteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: graph.UUID.String()},
				},
			},
			wantErr: true,
		},
		{
			name: "creates favorite",
			s: NewServer(&FakeGraphRepo{
				graphsById: map[uuid.UUID]*models.Graph{
					graph.UUID: graph,
				},
			}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.FavoriteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: graph.UUID.String()},
				},
			},
			want: &ps.FavoriteGraphResponse{
				Graph: &ps.OwnedGraph{
					Uuid:          graph.UUID.String(),
					Name:          graph.Name,
					Owner:         graph.Owner.String(),
					FavoriteCount: 1,
				},
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.FavoriteGraph(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("graphServer.FavoriteGraph() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				protocmp.Transform(),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "createdAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "updatedAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "deletedAt"),
			}

			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("graphServer.ListGraphs() = %v, want %v", got, tt.want)
			}
		})
	}
}

func Test_graphServer_UnFavoriteGraph(t *testing.T) {
	firstUser := uuid.New()
	firstGraph := uuid.New()
	favoriteMap := map[uuid.UUID][]models.Favorite{
		firstUser: {
			*models.NewFavorite(firstUser, firstGraph),
		},
	}
	type args struct {
		c  context.Context
		in *ps.UnFavoriteGraphRequest
	}
	tests := []struct {
		name    string
		s       ps.GraphServer
		args    args
		want    *ps.UnFavoriteGraphResponse
		wantErr bool
	}{
		{
			name: "requires user uuid",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c:  context.Background(),
				in: &ps.UnFavoriteGraphRequest{},
			},
			wantErr: true,
		},
		{
			name: "requires valid graph uuid",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.UnFavoriteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: "no"},
				},
			},
			wantErr: true,
		},
		{
			name: "no favorite found",
			s: NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{
				favoritesByUuids: favoriteMap,
			}),
			args: args{
				c: auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.UnFavoriteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: uuid.NewString()},
				},
			},
			wantErr: true,
		},
		{
			name: "delete error",
			s: NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{
				favoritesByUuids: favoriteMap,
				deleteError:      true,
			}),
			args: args{
				c: auth.WithUserUUID(context.Background(), firstUser),
				in: &ps.UnFavoriteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: firstGraph.String()},
				},
			},
			wantErr: true,
		},
		{
			name: "returns the favorited graph",
			s: NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{
				favoritesByUuids: favoriteMap,
			}),
			args: args{
				c: auth.WithUserUUID(context.Background(), firstUser),
				in: &ps.UnFavoriteGraphRequest{
					Graph: &ps.OwnedGraph{Uuid: firstGraph.String()},
				},
			},
			want: &ps.UnFavoriteGraphResponse{
				Graph: &ps.OwnedGraph{
					Uuid: firstGraph.String(),
				},
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.UnFavoriteGraph(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("graphServer.UnFavoriteGraph() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				protocmp.Transform(),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "createdAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "updatedAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "deletedAt"),
			}

			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("graphServer.UnFavoriteGraph() = %v, want %v", got, tt.want)
			}
		})
	}
}

func Test_graphServer_ListFavoriteGraphs(t *testing.T) {
	firstUser := uuid.New()
	firstGraph := uuid.New()
	favoriteMap := map[uuid.UUID][]models.Favorite{
		firstUser: {
			*models.NewFavorite(firstUser, firstGraph),
		},
	}

	graphMap := map[uuid.UUID]*models.Graph{
		firstGraph: models.NewGraph("hello", firstUser, nil),
	}
	graphMap[firstGraph].UUID = firstGraph

	type args struct {
		c  context.Context
		in *ps.ListFavoriteGraphsRequest
	}
	tests := []struct {
		name    string
		s       ps.GraphServer
		args    args
		want    *ps.ListFavoriteGraphsResponse
		wantErr bool
	}{
		{
			name: "invalid user id",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c:  context.Background(),
				in: &ps.ListFavoriteGraphsRequest{},
			},
			wantErr: true,
		},
		{
			name: "no favorites found",
			s:    NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{}),
			args: args{
				c:  auth.WithUserUUID(context.Background(), uuid.New()),
				in: &ps.ListFavoriteGraphsRequest{},
			},
			wantErr: true,
		},
		{
			name: "can't find graph for favorite",
			s: NewServer(&FakeGraphRepo{}, &FakeFavoriteRepo{
				favoritesByUuids: favoriteMap,
			}),
			args: args{
				c:  auth.WithUserUUID(context.Background(), firstUser),
				in: &ps.ListFavoriteGraphsRequest{},
			},
			wantErr: true,
		},
		{
			name: "list favorites",
			s: NewServer(&FakeGraphRepo{
				graphsById: graphMap,
			}, &FakeFavoriteRepo{
				favoritesByUuids: favoriteMap,
			}),
			args: args{
				c:  auth.WithUserUUID(context.Background(), firstUser),
				in: &ps.ListFavoriteGraphsRequest{},
			},
			want: &ps.ListFavoriteGraphsResponse{
				Graphs: []*ps.OwnedGraph{
					{
						Uuid:  graphMap[firstGraph].UUID.String(),
						Name:  graphMap[firstGraph].Name,
						Owner: graphMap[firstGraph].Owner.String(),
					},
				},
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.ListFavoriteGraphs(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("graphServer.ListFavoriteGraphs() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				protocmp.Transform(),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "createdAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "updatedAt"),
				protocmp.IgnoreFields(&ps.OwnedGraph{}, "deletedAt"),
			}

			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("graphServer.ListFavoriteGraphs() = %v, want %v", got, tt.want)
			}
		})
	}
}

type fakeGraphUserRepo struct {
	users map[uuid.UUID]*models.User
}

func (f *fakeGraphUserRepo) Save(_ *models.User) error                 { return nil }
func (f *fakeGraphUserRepo) FindByEmail(_ string, _ bool) (*models.User, error) {
	return nil, errors.New("not found")
}
func (f *fakeGraphUserRepo) Delete(_ *models.User) error { return nil }
func (f *fakeGraphUserRepo) Find(id uuid.UUID) (*models.User, error) {
	u, ok := f.users[id]
	if !ok {
		return nil, errors.New("not found")
	}
	return u, nil
}

func Test_graphServer_EnrichesOwnerProfile(t *testing.T) {
	ownerID := uuid.New()
	graphID := uuid.New()
	g := &models.Graph{
		UUID:      graphID,
		Name:      "Studio Vocal",
		Owner:     ownerID,
		Published: true,
	}
	srv := NewServerWithUsers(
		&FakeGraphRepo{graphsById: map[uuid.UUID]*models.Graph{graphID: g}},
		&FakeFavoriteRepo{favoritesByUuids: map[uuid.UUID][]models.Favorite{}},
		&fakeGraphUserRepo{
			users: map[uuid.UUID]*models.User{
				ownerID: {
					UUID:     ownerID,
					Username: "duhruh",
					PhotoURL: "https://duhruh.me/ducks/assets/avatars/neon-duck.svg",
				},
			},
		},
	)

	ctx := auth.WithUserUUID(context.Background(), ownerID)
	readResp, err := srv.ReadGraph(ctx, &ps.ReadGraphRequest{Graph: &ps.OwnedGraph{Uuid: graphID.String()}})
	if err != nil {
		t.Fatalf("ReadGraph() error = %v", err)
	}
	if readResp.GetGraph().GetOwnerUsername() != "duhruh" {
		t.Errorf("OwnerUsername = %q, want duhruh", readResp.GetGraph().GetOwnerUsername())
	}
	if readResp.GetGraph().GetOwnerPhotoUrl() != "https://duhruh.me/ducks/assets/avatars/neon-duck.svg" {
		t.Errorf("OwnerPhotoUrl = %q, want neon-duck URL", readResp.GetGraph().GetOwnerPhotoUrl())
	}

	listResp, err := srv.ListGraphs(ctx, &ps.ListGraphsRequest{})
	if err != nil {
		t.Fatalf("ListGraphs() error = %v", err)
	}
	if len(listResp.GetGraphs()) != 1 {
		t.Fatalf("len(ListGraphs) = %d, want 1", len(listResp.GetGraphs()))
	}
	if listResp.GetGraphs()[0].GetOwnerUsername() != "duhruh" {
		t.Errorf("ListGraphs OwnerUsername = %q, want duhruh", listResp.GetGraphs()[0].GetOwnerUsername())
	}
}

func Test_graphServer_FavoriteCountAndMetadata(t *testing.T) {
	ownerID := uuid.New()
	graphID := uuid.New()
	g := &models.Graph{
		UUID:          graphID,
		Name:          "Podcast Chain",
		Owner:         ownerID,
		Published:     true,
		Description:   "Clean voice",
		Tags:          "vocal,podcast",
		FavoriteCount: 0,
	}
	favRepo := &FakeFavoriteRepo{favoritesByUuids: map[uuid.UUID][]models.Favorite{}}
	srv := NewServer(&FakeGraphRepo{graphsById: map[uuid.UUID]*models.Graph{graphID: g}}, favRepo)
	ctx := auth.WithUserUUID(context.Background(), ownerID)

	favResp, err := srv.FavoriteGraph(ctx, &ps.FavoriteGraphRequest{Graph: &ps.OwnedGraph{Uuid: graphID.String()}})
	if err != nil {
		t.Fatalf("FavoriteGraph() error = %v", err)
	}
	if favResp.GetGraph().GetFavoriteCount() != 1 || favResp.GetGraph().GetDescription() != "Clean voice" || len(favResp.GetGraph().GetTags()) != 2 {
		t.Fatalf("unexpected favorite response: %+v", favResp.GetGraph())
	}

	favRepo.favoritesByUuids[ownerID] = []models.Favorite{{UserUUID: ownerID, GraphUUID: graphID}}
	if _, err := srv.FavoriteGraph(ctx, &ps.FavoriteGraphRequest{Graph: &ps.OwnedGraph{Uuid: graphID.String()}}); err != nil {
		t.Fatalf("duplicate FavoriteGraph() error = %v", err)
	}
	if g.FavoriteCount != 1 {
		t.Errorf("FavoriteCount after duplicate favorite = %d, want 1", g.FavoriteCount)
	}

	if _, err := srv.UnFavoriteGraph(ctx, &ps.UnFavoriteGraphRequest{Graph: &ps.OwnedGraph{Uuid: graphID.String()}}); err != nil {
		t.Fatalf("UnFavoriteGraph() error = %v", err)
	}
	if g.FavoriteCount != 0 {
		t.Errorf("FavoriteCount after unfavorite = %d, want 0", g.FavoriteCount)
	}
}
