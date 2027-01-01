package graph

import (
	"context"
	"errors"
	"sort"
	"time"

	"cloud.google.com/go/firestore"
	"github.com/duhruh/ducks/audio/proto/v1/audio"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/uuid"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"
)

const graphsCollection = "graphs"

type firestoreGraphDoc struct {
	UUID          string     `firestore:"uuid"`
	Name          string     `firestore:"name"`
	Owner         string     `firestore:"owner"`
	Published     bool       `firestore:"published"`
	Description   string     `firestore:"description"`
	Tags          []string   `firestore:"tags"`
	FavoriteCount int32      `firestore:"favorite_count"`
	GraphProto    []byte     `firestore:"graph_proto"`
	CreatedAt     time.Time  `firestore:"created_at"`
	UpdatedAt     time.Time  `firestore:"updated_at"`
	DeletedAt     *time.Time `firestore:"deleted_at"`
}

func graphToFirestoreDoc(g *models.Graph, now time.Time) (firestoreGraphDoc, error) {
	if g.UUID == uuid.Nil {
		g.UUID = uuid.New()
	}
	if g.CreatedAt.IsZero() {
		g.CreatedAt = now
	}
	g.UpdatedAt = now

	var raw []byte
	if g.Graph != nil && g.Graph.AudioProcessorGraph != nil {
		var err error
		raw, err = proto.Marshal(g.Graph.AudioProcessorGraph)
		if err != nil {
			return firestoreGraphDoc{}, err
		}
	}

	var deletedAt *time.Time
	if g.DeletedAt.Valid {
		t := g.DeletedAt.Time
		deletedAt = &t
	}

	return firestoreGraphDoc{
		UUID:          g.UUID.String(),
		Name:          g.Name,
		Owner:         g.Owner.String(),
		Published:     g.Published,
		Description:   g.Description,
		Tags:          g.TagList(),
		FavoriteCount: g.FavoriteCount,
		GraphProto:    raw,
		CreatedAt:     g.CreatedAt,
		UpdatedAt:     g.UpdatedAt,
		DeletedAt:     deletedAt,
	}, nil
}

func firestoreDocToGraph(doc firestoreGraphDoc) (*models.Graph, error) {
	id, err := uuid.Parse(doc.UUID)
	if err != nil {
		return nil, err
	}
	ownerID, err := uuid.Parse(doc.Owner)
	if err != nil {
		return nil, err
	}

	var audioGraph *audio.AudioProcessorGraph
	if len(doc.GraphProto) > 0 {
		audioGraph = &audio.AudioProcessorGraph{}
		if err := proto.Unmarshal(doc.GraphProto, audioGraph); err != nil {
			return nil, err
		}
	}

	var deletedAt gorm.DeletedAt
	if doc.DeletedAt != nil {
		deletedAt = gorm.DeletedAt{Time: *doc.DeletedAt, Valid: true}
	}

	g := &models.Graph{
		UUID:          id,
		Name:          doc.Name,
		Owner:         ownerID,
		Published:     doc.Published,
		Description:   doc.Description,
		FavoriteCount: doc.FavoriteCount,
		Graph:         &models.GORMAudioProcessorGraph{AudioProcessorGraph: audioGraph},
		CreatedAt:     doc.CreatedAt,
		UpdatedAt:     doc.UpdatedAt,
		DeletedAt:     deletedAt,
	}
	g.SetTagList(doc.Tags)
	return g, nil
}

type graphDocStore interface {
	saveGraph(ctx context.Context, doc firestoreGraphDoc) error
	getGraph(ctx context.Context, id string) (*firestoreGraphDoc, error)
	deleteGraph(ctx context.Context, id string, deletedAt time.Time) error
	listGraphs(ctx context.Context, published bool, owner string, limit int, offset int) ([]firestoreGraphDoc, error)
}

type realGraphDocStore struct {
	client *firestore.Client
}

func (s *realGraphDocStore) saveGraph(ctx context.Context, doc firestoreGraphDoc) error {
	_, err := s.client.Collection(graphsCollection).Doc(doc.UUID).Set(ctx, doc)
	return err
}

func (s *realGraphDocStore) getGraph(ctx context.Context, id string) (*firestoreGraphDoc, error) {
	snap, err := s.client.Collection(graphsCollection).Doc(id).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return nil, gorm.ErrRecordNotFound
		}
		return nil, err
	}
	var doc firestoreGraphDoc
	if err := snap.DataTo(&doc); err != nil {
		return nil, err
	}
	return &doc, nil
}

func (s *realGraphDocStore) deleteGraph(ctx context.Context, id string, deletedAt time.Time) error {
	_, err := s.client.Collection(graphsCollection).Doc(id).Update(ctx, []firestore.Update{
		{Path: "deleted_at", Value: deletedAt},
		{Path: "updated_at", Value: deletedAt},
	})
	if status.Code(err) == codes.NotFound {
		return gorm.ErrRecordNotFound
	}
	return err
}

func (s *realGraphDocStore) listGraphs(ctx context.Context, published bool, owner string, limit int, offset int) ([]firestoreGraphDoc, error) {
	q := s.client.Collection(graphsCollection).
		Where("deleted_at", "==", nil).
		Where("published", "==", published)
	if owner != "" {
		q = q.Where("owner", "==", owner)
	}
	q = q.OrderBy("created_at", firestore.Desc).Limit(limit)
	if offset > 0 {
		q = q.Offset(offset)
	}

	iter := q.Documents(ctx)
	defer iter.Stop()

	docs := []firestoreGraphDoc{}
	for {
		snap, err := iter.Next()
		if errors.Is(err, iterator.Done) {
			break
		}
		if err != nil {
			return nil, err
		}
		var doc firestoreGraphDoc
		if err := snap.DataTo(&doc); err != nil {
			return nil, err
		}
		docs = append(docs, doc)
	}
	return docs, nil
}

// FirestoreGraphRepository implements GraphRepository backed by Cloud Firestore.
type FirestoreGraphRepository struct {
	store graphDocStore
	now   func() time.Time
}

func NewFirestoreGraphRepository(client *firestore.Client) *FirestoreGraphRepository {
	return newFirestoreGraphRepositoryWithStore(&realGraphDocStore{client: client})
}

func newFirestoreGraphRepositoryWithStore(store graphDocStore) *FirestoreGraphRepository {
	return &FirestoreGraphRepository{
		store: store,
		now:   time.Now,
	}
}

func (r *FirestoreGraphRepository) Save(g *models.Graph) error {
	if g == nil {
		return errors.New("graph is nil")
	}
	doc, err := graphToFirestoreDoc(g, r.now())
	if err != nil {
		return err
	}
	return r.store.saveGraph(context.Background(), doc)
}

func (r *FirestoreGraphRepository) Find(id uuid.UUID) (*models.Graph, error) {
	doc, err := r.store.getGraph(context.Background(), id.String())
	if err != nil {
		return nil, err
	}
	if doc.DeletedAt != nil {
		return nil, gorm.ErrRecordNotFound
	}
	return firestoreDocToGraph(*doc)
}

func (r *FirestoreGraphRepository) Delete(g *models.Graph) error {
	if g == nil {
		return errors.New("graph is nil")
	}
	now := r.now()
	if err := r.store.deleteGraph(context.Background(), g.UUID.String(), now); err != nil {
		return err
	}
	g.DeletedAt = gorm.DeletedAt{Time: now, Valid: true}
	g.UpdatedAt = now
	return nil
}

func (r *FirestoreGraphRepository) List(page int, owner *uuid.UUID, includeUnPublished bool) ([]models.Graph, error) {
	if page < 0 {
		page = 0
	}
	limit := 100
	offset := limit * page
	if offset > 0 {
		offset += 1
	}

	ownerStr := ""
	if owner != nil {
		ownerStr = owner.String()
	}

	var docs []firestoreGraphDoc
	var err error
	if !includeUnPublished {
		docs, err = r.store.listGraphs(context.Background(), true, ownerStr, limit, offset)
		if err != nil {
			return nil, err
		}
	} else {
		fetchLimit := offset + limit
		pubDocs, pubErr := r.store.listGraphs(context.Background(), true, ownerStr, fetchLimit, 0)
		if pubErr != nil {
			return nil, pubErr
		}
		draftDocs, draftErr := r.store.listGraphs(context.Background(), false, ownerStr, fetchLimit, 0)
		if draftErr != nil {
			return nil, draftErr
		}
		docs = make([]firestoreGraphDoc, 0, len(pubDocs)+len(draftDocs))
		docs = append(docs, pubDocs...)
		docs = append(docs, draftDocs...)
		sort.Slice(docs, func(i, j int) bool {
			return docs[i].CreatedAt.After(docs[j].CreatedAt)
		})
		if offset >= len(docs) {
			docs = nil
		} else {
			end := offset + limit
			if end > len(docs) {
				end = len(docs)
			}
			docs = docs[offset:end]
		}
	}

	result := make([]models.Graph, 0, len(docs))
	for _, doc := range docs {
		g, err := firestoreDocToGraph(doc)
		if err != nil {
			return nil, err
		}
		result = append(result, *g)
	}
	return result, nil
}
