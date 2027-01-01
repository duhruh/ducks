package graph

import (
	"errors"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/brianvoe/gofakeit/v6"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/duhruh/ducks/backend/test"
	"github.com/google/go-cmp/cmp"
	"github.com/google/go-cmp/cmp/cmpopts"
	"github.com/google/uuid"
)

func TestGORMGraphRepository_Delete(t *testing.T) {
	type args struct {
		graph *models.Graph
	}
	type generator func(t *testing.T, args args) *GORMGraphRepository
	tests := []struct {
		name      string
		generator generator
		args      args
		wantErr   bool
	}{
		{
			name: "deletes graph",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				mock.ExpectBegin()
				mock.ExpectExec("UPDATE \"graphs\" SET \"deleted_at\"=$1 WHERE \"graphs\".\"uuid\" = $2 AND \"graphs\".\"deleted_at\" IS NULL").
					WithArgs(test.ValidArgument(), args.graph.UUID).
					WillReturnResult(sqlmock.NewResult(1, 1))
				mock.ExpectCommit()
				return NewGORMGraphRepository(connection)
			},
			args: args{
				graph: &models.Graph{
					UUID:  uuid.New(),
					Owner: uuid.New(),
				},
			},
			wantErr: false,
		},
		{
			name: "delete graph error",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				mock.ExpectBegin()
				mock.ExpectExec("UPDATE \"graphs\" SET \"deleted_at\"=$1 WHERE \"graphs\".\"uuid\" = $2 AND \"graphs\".\"deleted_at\" IS NULL").
					WithArgs(test.ValidArgument(), args.graph.UUID).
					WillReturnError(errors.New("no"))
				mock.ExpectCommit()
				return NewGORMGraphRepository(connection)
			},
			args: args{
				graph: &models.Graph{
					UUID:  uuid.New(),
					Owner: uuid.New(),
				},
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.generator(t, tt.args).Delete(tt.args.graph); (err != nil) != tt.wantErr {
				t.Errorf("GORMGraphRepository.Delete() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

func TestGORMGraphRepository_Save(t *testing.T) {
	type args struct {
		graph *models.Graph
	}
	type generator func(t *testing.T, args args) *GORMGraphRepository
	tests := []struct {
		name      string
		generator generator
		args      args
		wantErr   bool
	}{
		{
			name: "saves graph",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				mock.ExpectBegin()
				mock.ExpectExec("INSERT INTO \"graphs\" (\"uuid\",\"name\",\"owner\",\"published\",\"description\",\"tags\",\"favorite_count\",\"graph\",\"created_at\",\"updated_at\",\"deleted_at\") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)").
					WithArgs(
						test.ValidArgument(),
						args.graph.Name,
						args.graph.Owner,
						args.graph.Published,
						args.graph.Description,
						args.graph.Tags,
						args.graph.FavoriteCount,
						args.graph.Graph,
						test.ValidArgument(),
						test.ValidArgument(),
						args.graph.DeletedAt,
					).
					WillReturnResult(sqlmock.NewResult(1, 1))
				mock.ExpectCommit()
				return NewGORMGraphRepository(connection)
			},
			args: args{
				graph: models.NewGraph(gofakeit.Name(), uuid.New(), nil),
			},
			wantErr: false,
		},
		{
			name: "save graph error",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				mock.ExpectBegin()
				mock.ExpectExec("INSERT INTO \"graphs\" (\"uuid\",\"name\",\"owner\",\"published\",\"description\",\"tags\",\"favorite_count\",\"graph\",\"created_at\",\"updated_at\",\"deleted_at\") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)").
					WithArgs(
						test.ValidArgument(),
						args.graph.Name,
						args.graph.Owner,
						args.graph.Published,
						args.graph.Description,
						args.graph.Tags,
						args.graph.FavoriteCount,
						args.graph.Graph,
						test.ValidArgument(),
						test.ValidArgument(),
						args.graph.DeletedAt,
					).
					WillReturnError(errors.New("no"))
				mock.ExpectCommit()
				return NewGORMGraphRepository(connection)
			},
			args: args{
				graph: models.NewGraph(gofakeit.Name(), uuid.New(), nil),
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.generator(t, tt.args).Save(tt.args.graph); (err != nil) != tt.wantErr {
				t.Errorf("GORMGraphRepository.Save() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

func TestGORMGraphRepository_Find(t *testing.T) {
	graph := models.NewGraph(gofakeit.Name(), uuid.New(), nil)
	graph.UUID = uuid.New()
	type args struct {
		uuid uuid.UUID
	}
	type generator func(t *testing.T, args args) *GORMGraphRepository
	tests := []struct {
		name      string
		generator generator
		args      args
		want      *models.Graph
		wantErr   bool
	}{
		{
			name: "find graph returns an error",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				mock.ExpectQuery("select * from graphs").WillReturnError(errors.New("no"))

				return NewGORMGraphRepository(connection)
			},
			args: args{
				uuid: uuid.New(),
			},
			wantErr: true,
		},
		{
			name: "find graph",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				mock.ExpectQuery("SELECT * FROM \"graphs\" WHERE \"graphs\".\"uuid\" = $1 AND \"graphs\".\"deleted_at\" IS NULL ORDER BY \"graphs\".\"uuid\" LIMIT $2").
					WithArgs(args.uuid, 1).
					WillReturnRows(sqlmock.NewRows([]string{"uuid", "name", "owner", "published", "graph", "created_at", "updated_at", "deleted_at"}).
						AddRow(graph.UUID, graph.Name, graph.Owner, graph.Published, graph.Graph, graph.CreatedAt, graph.UpdatedAt, graph.DeletedAt))

				return NewGORMGraphRepository(connection)
			},
			args: args{
				uuid: graph.UUID,
			},
			want:    graph,
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.generator(t, tt.args).Find(tt.args.uuid)
			if (err != nil) != tt.wantErr {
				t.Errorf("GORMGraphRepository.Find() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			options := []cmp.Option{
				cmpopts.IgnoreFields(models.Graph{}, "Graph"),
			}
			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("GORMGraphRepository.Find() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestGORMGraphRepository_List(t *testing.T) {
	published := []models.Graph{
		*models.NewGraph(gofakeit.Name(), uuid.New(), nil),
		*models.NewGraph(gofakeit.Name(), uuid.New(), nil),
	}
	for i := range published {
		published[i].Published = true
	}
	owner := uuid.New()
	publishedOwner := []models.Graph{
		*models.NewGraph(gofakeit.Name(), owner, nil),
		*models.NewGraph(gofakeit.Name(), owner, nil),
	}
	for i := range published {
		published[i].Published = true
	}

	type args struct {
		page               int
		owner              *uuid.UUID
		includeUnPublished bool
	}
	type generator func(t *testing.T, args args) *GORMGraphRepository
	tests := []struct {
		name      string
		generator generator
		args      args
		want      []models.Graph
		wantErr   bool
	}{
		{
			name: "list only published graphs",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				expect := mock.ExpectQuery("SELECT * FROM \"graphs\" WHERE \"graphs\".\"published\" = $1 AND \"graphs\".\"deleted_at\" IS NULL LIMIT $2").
					WithArgs(!args.includeUnPublished, 100)

				rows := sqlmock.NewRows(test.GraphColumnNames())
				for _, p := range published {
					rows.AddRow(p.UUID, p.Name, p.Owner, p.Published, p.Graph, p.CreatedAt, p.UpdatedAt, p.DeletedAt)
				}
				expect.WillReturnRows(rows)

				return NewGORMGraphRepository(connection)
			},
			args: args{
				page:               0,
				owner:              nil,
				includeUnPublished: false,
			},
			want: published,
		},
		{
			name: "list only published graphs page 0 even if page is negative",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				expect := mock.ExpectQuery("SELECT * FROM \"graphs\" WHERE \"graphs\".\"published\" = $1 AND \"graphs\".\"deleted_at\" IS NULL LIMIT $2").
					WithArgs(!args.includeUnPublished, 100)

				rows := sqlmock.NewRows(test.GraphColumnNames())
				for _, p := range published {
					rows.AddRow(p.UUID, p.Name, p.Owner, p.Published, p.Graph, p.CreatedAt, p.UpdatedAt, p.DeletedAt)
				}
				expect.WillReturnRows(rows)

				return NewGORMGraphRepository(connection)
			},
			args: args{
				page:               -1,
				owner:              nil,
				includeUnPublished: false,
			},
			want: published,
		},
		{
			name: "list only published graphs page 1",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				expect := mock.ExpectQuery("SELECT * FROM \"graphs\" WHERE \"graphs\".\"published\" = $1 AND \"graphs\".\"deleted_at\" IS NULL LIMIT $2 OFFSET $3").
					WithArgs(!args.includeUnPublished, 100, 101)

				rows := sqlmock.NewRows(test.GraphColumnNames())
				for _, p := range published {
					rows.AddRow(p.UUID, p.Name, p.Owner, p.Published, p.Graph, p.CreatedAt, p.UpdatedAt, p.DeletedAt)
				}
				expect.WillReturnRows(rows)

				return NewGORMGraphRepository(connection)
			},
			args: args{
				page:               1,
				owner:              nil,
				includeUnPublished: false,
			},
			want: published,
		},
		{
			name: "list only published graphs page 2",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				expect := mock.ExpectQuery("SELECT * FROM \"graphs\" WHERE \"graphs\".\"published\" = $1 AND \"graphs\".\"deleted_at\" IS NULL LIMIT $2 OFFSET $3").
					WithArgs(!args.includeUnPublished, 100, 201)

				rows := sqlmock.NewRows(test.GraphColumnNames())
				for _, p := range published {
					rows.AddRow(p.UUID, p.Name, p.Owner, p.Published, p.Graph, p.CreatedAt, p.UpdatedAt, p.DeletedAt)
				}
				expect.WillReturnRows(rows)

				return NewGORMGraphRepository(connection)
			},
			args: args{
				page:               2,
				owner:              nil,
				includeUnPublished: false,
			},
			want: published,
		},
		{
			name: "list only published graphs by owner",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				expect := mock.ExpectQuery("SELECT * FROM \"graphs\" WHERE (\"graphs\".\"owner\" = $1 AND \"graphs\".\"published\" = $2) AND \"graphs\".\"deleted_at\" IS NULL LIMIT $3").
					WithArgs(args.owner, !args.includeUnPublished, 100)

				rows := sqlmock.NewRows(test.GraphColumnNames())
				for _, p := range publishedOwner {
					rows.AddRow(p.UUID, p.Name, p.Owner, p.Published, p.Graph, p.CreatedAt, p.UpdatedAt, p.DeletedAt)
				}
				expect.WillReturnRows(rows)

				return NewGORMGraphRepository(connection)
			},
			args: args{
				page:               0,
				owner:              &owner,
				includeUnPublished: false,
			},
			want: publishedOwner,
		},
		{
			name: "list only published graphs by owner and include unpublished",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				expect := mock.ExpectQuery("SELECT * FROM \"graphs\" WHERE (\"graphs\".\"owner\" = $1 AND \"graphs\".\"published\" = $2) AND \"graphs\".\"deleted_at\" IS NULL LIMIT $3").
					WithArgs(args.owner, !args.includeUnPublished, 100)

				rows := sqlmock.NewRows(test.GraphColumnNames())
				for _, p := range publishedOwner {
					rows.AddRow(p.UUID, p.Name, p.Owner, p.Published, p.Graph, p.CreatedAt, p.UpdatedAt, p.DeletedAt)
				}
				expect.WillReturnRows(rows)

				return NewGORMGraphRepository(connection)
			},
			args: args{
				page:               0,
				owner:              &owner,
				includeUnPublished: true,
			},
			want: publishedOwner,
		},
		{
			name: "list returns error",
			generator: func(t *testing.T, args args) *GORMGraphRepository {
				connection, mock := test.ConnectionMock(t)
				mock.ExpectQuery("SELECT * FROM \"graphs\" WHERE (\"graphs\".\"owner\" = $1 AND \"graphs\".\"published\" = $2) AND \"graphs\".\"deleted_at\" IS NULL LIMIT $3").
					WithArgs(args.owner, !args.includeUnPublished, 100).
					WillReturnError(errors.New("no"))

				return NewGORMGraphRepository(connection)
			},
			args: args{
				page:               0,
				owner:              &owner,
				includeUnPublished: true,
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.generator(t, tt.args).List(tt.args.page, tt.args.owner, tt.args.includeUnPublished)
			if (err != nil) != tt.wantErr {
				t.Errorf("GORMGraphRepository.List() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			options := []cmp.Option{
				cmpopts.IgnoreFields(models.Graph{}, "Graph"),
			}
			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("GORMGraphRepository.List() = %v, want %v", got, tt.want)
			}
		})
	}
}
