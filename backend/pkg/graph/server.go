package graph

import (
	"context"
	"time"

	"github.com/duhruh/ducks/backend/pkg/auth"
	"github.com/duhruh/ducks/backend/pkg/models"
	ps "github.com/duhruh/ducks/backend/proto/v1/graph"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type graphServer struct {
	ps.UnimplementedGraphServer
	graphRepository    GraphRepository
	favoriteRepository FavoriteRepository
}

func (s *graphServer) CreateGraph(c context.Context, in *ps.CreateGraphRequest) (*ps.CreateGraphResponse, error) {
	id, err := auth.UserUUIDFromContext(c)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot get user: %v", err)
	}

	graph := models.NewGraph(in.GetGraph().GetName(), id, in.GetGraph().GetGraph())
	err = s.graphRepository.Save(graph)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "could not save graph: %v", err)
	}

	graphProto, err := graph.Proto()
	if err != nil {
		return nil, status.Errorf(codes.Internal, "could not convert graph to proto: %v", err)
	}

	return &ps.CreateGraphResponse{
		Graph: graphProto,
	}, nil
}

func (s *graphServer) ReadGraph(c context.Context, in *ps.ReadGraphRequest) (*ps.ReadGraphResponse, error) {
	graphUUID, err := uuid.Parse(in.GetGraph().GetUuid())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot parse graph uuid: %v", err)
	}

	graph, err := s.graphRepository.Find(graphUUID)
	if err != nil {
		return nil, status.Errorf(codes.NotFound, "could not find graph: %v", err)
	}

	graphProto, err := graph.Proto()
	if err != nil {
		return nil, status.Errorf(codes.Internal, "could not convert graph to proto: %v", err)
	}

	return &ps.ReadGraphResponse{
		Graph: graphProto,
	}, nil
}

func (s *graphServer) UpdateGraph(c context.Context, in *ps.UpdateGraphRequest) (*ps.UpdateGraphResponse, error) {
	graphUUID, err := uuid.Parse(in.GetGraph().GetUuid())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot parse graph uuid: %v", err)
	}

	graph, err := s.graphRepository.Find(graphUUID)
	if err != nil {
		return nil, status.Errorf(codes.NotFound, "could not find graph: %v", err)
	}
	userId, err := auth.UserUUIDFromContext(c)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot get user: %v", err)
	}

	if graph.Owner != userId {
		return nil, status.Errorf(codes.PermissionDenied, "graphs can only be edited by their owner")
	}

	graph.UpdatedAt = time.Now()

	graph.Name = in.GetGraph().GetName()
	graph.Published = in.GetGraph().GetPublished()
	graph.Graph = &models.GORMAudioProcessorGraph{AudioProcessorGraph: in.GetGraph().GetGraph()}

	err = s.graphRepository.Save(graph)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "could not save graph: %v", err)
	}

	graphProto, err := graph.Proto()
	if err != nil {
		return nil, status.Errorf(codes.Internal, "could not convert graph to proto: %v", err)
	}

	return &ps.UpdateGraphResponse{
		Graph: graphProto,
	}, nil
}

func (s *graphServer) DeleteGraph(c context.Context, in *ps.DeleteGraphRequest) (*ps.DeleteGraphResponse, error) {

	userId, err := auth.UserUUIDFromContext(c)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot get user: %v", err)
	}

	graphUUID, err := uuid.Parse(in.GetGraph().GetUuid())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot parse graph uuid: %v", err)
	}

	graph, err := s.graphRepository.Find(graphUUID)
	if err != nil {
		return nil, status.Errorf(codes.NotFound, "could not find graph: %v", err)
	}

	if graph.Owner != userId {
		return nil, status.Errorf(codes.PermissionDenied, "graphs can only be deleted by their owner")
	}

	// graph.DeletedAt = time.Now()

	err = s.graphRepository.Delete(graph)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "could not delete graph: %v", err)
	}

	graphProto, err := graph.Proto()
	if err != nil {
		return nil, status.Errorf(codes.Internal, "could not convert graph to proto: %v", err)
	}
	return &ps.DeleteGraphResponse{
		Graph: graphProto,
	}, nil
}

func (s *graphServer) ListGraphs(c context.Context, in *ps.ListGraphsRequest) (*ps.ListGraphsResponse, error) {

	userId, err := auth.UserUUIDFromContext(c)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot get user: %v", err)
	}

	var owner *uuid.UUID
	o, err := uuid.Parse(in.GetOwnerFilter().GetUuid())
	if err == nil {
		owner = &o
	}

	graphs, err := s.graphRepository.List(int(in.GetPageFilter().GetPage()), owner, owner != nil && *owner == userId)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "could not get graphs: %v", err)
	}

	graphProtos := []*ps.OwnedGraph{}
	for _, graph := range graphs {
		graphProto, err := graph.Proto()
		if err != nil {
			return nil, status.Errorf(codes.Internal, "could not convert graph to proto: %v", err)
		}
		graphProtos = append(graphProtos, graphProto)
	}

	return &ps.ListGraphsResponse{
		Graphs: graphProtos,
	}, nil
}

func (s *graphServer) FavoriteGraph(c context.Context, in *ps.FavoriteGraphRequest) (*ps.FavoriteGraphResponse, error) {
	userId, err := auth.UserUUIDFromContext(c)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot get user: %v", err)
	}

	graphUUID, err := uuid.Parse(in.GetGraph().GetUuid())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot parse graph uuid: %v", err)
	}

	graph, err := s.graphRepository.Find(graphUUID)
	if err != nil {
		return nil, status.Errorf(codes.NotFound, "could not find graph: %v", err)
	}

	favorite := models.NewFavorite(userId, graph.UUID)

	err = s.favoriteRepository.Save(favorite)

	if err != nil {
		return nil, status.Errorf(codes.Internal, "could not save favorite: %v", err)
	}

	graphProto, err := graph.Proto()
	if err != nil {
		return nil, status.Errorf(codes.Internal, "couldn't convert graph to proto: %v", err)
	}

	return &ps.FavoriteGraphResponse{
		Graph: graphProto,
	}, nil
}

func (s *graphServer) UnFavoriteGraph(c context.Context, in *ps.UnFavoriteGraphRequest) (*ps.UnFavoriteGraphResponse, error) {
	userId, err := auth.UserUUIDFromContext(c)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot get user: %v", err)
	}

	graphUUID, err := uuid.Parse(in.GetGraph().GetUuid())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot parse graph uuid: %v", err)
	}

	favorite, err := s.favoriteRepository.FindByUserIdGraphId(userId, graphUUID)
	if err != nil {
		return nil, status.Errorf(codes.NotFound, "graph never favorited: %v", err)
	}

	err = s.favoriteRepository.Delete(favorite)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot delete favorite: %v", err)
	}

	return &ps.UnFavoriteGraphResponse{
		Graph: &ps.OwnedGraph{
			Uuid: graphUUID.String(),
		},
	}, nil
}

func (s *graphServer) ListFavoriteGraphs(c context.Context, in *ps.ListFavoriteGraphsRequest) (*ps.ListFavoriteGraphsResponse, error) {
	userId, err := auth.UserUUIDFromContext(c)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot get user: %v", err)
	}

	favorites, err := s.favoriteRepository.FindByUserId(userId)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "could not get favorites")
	}

	graphProtos := []*ps.OwnedGraph{}

	for _, fav := range favorites {
		graph, err := s.graphRepository.Find(fav.GraphUUID)
		if err != nil {
			return nil, status.Errorf(codes.Internal, "could not get graph: %v", err)
		}
		graphProto, err := graph.Proto()
		if err != nil {
			return nil, status.Errorf(codes.Internal, "could not convert graph to proto: %v", err)
		}
		graphProtos = append(graphProtos, graphProto)
	}

	return &ps.ListFavoriteGraphsResponse{
		Graphs: graphProtos,
	}, nil
}
func NewServer(graphRepository GraphRepository, favoriteRepository FavoriteRepository) ps.GraphServer {
	return &graphServer{
		graphRepository:    graphRepository,
		favoriteRepository: favoriteRepository,
	}
}
