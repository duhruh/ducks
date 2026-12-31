package graph

import (
	"context"
	"errors"
	"time"

	"cloud.google.com/go/firestore"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/uuid"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"gorm.io/gorm"
)

const (
	favUsersCollection     = "users"
	favoritesSubcollection = "favorites"
)

type firestoreFavoriteDoc struct {
	UserUUID  string     `firestore:"user_uuid"`
	GraphUUID string     `firestore:"graph_uuid"`
	CreatedAt time.Time  `firestore:"created_at"`
	UpdatedAt time.Time  `firestore:"updated_at"`
	DeletedAt *time.Time `firestore:"deleted_at"`
}

func favoriteToFirestoreDoc(f *models.Favorite, now time.Time) firestoreFavoriteDoc {
	if f.CreatedAt.IsZero() {
		f.CreatedAt = now
	}
	f.UpdatedAt = now
	return firestoreFavoriteDoc{
		UserUUID:  f.UserUUID.String(),
		GraphUUID: f.GraphUUID.String(),
		CreatedAt: f.CreatedAt,
		UpdatedAt: f.UpdatedAt,
		DeletedAt: nil,
	}
}

func firestoreDocToFavorite(doc firestoreFavoriteDoc) (*models.Favorite, error) {
	uid, err := uuid.Parse(doc.UserUUID)
	if err != nil {
		return nil, err
	}
	gid, err := uuid.Parse(doc.GraphUUID)
	if err != nil {
		return nil, err
	}
	return &models.Favorite{
		UserUUID:  uid,
		GraphUUID: gid,
		CreatedAt: doc.CreatedAt,
		UpdatedAt: doc.UpdatedAt,
	}, nil
}

type favoriteDocStore interface {
	saveFavorite(ctx context.Context, doc firestoreFavoriteDoc) error
	getFavorite(ctx context.Context, userID, graphID string) (*firestoreFavoriteDoc, error)
	listFavoritesByUser(ctx context.Context, userID string) ([]firestoreFavoriteDoc, error)
	deleteFavorite(ctx context.Context, userID, graphID string) error
}

type realFavoriteDocStore struct {
	client *firestore.Client
}

func (s *realFavoriteDocStore) col(userID string) *firestore.CollectionRef {
	return s.client.Collection(favUsersCollection).Doc(userID).Collection(favoritesSubcollection)
}

func (s *realFavoriteDocStore) saveFavorite(ctx context.Context, doc firestoreFavoriteDoc) error {
	_, err := s.col(doc.UserUUID).Doc(doc.GraphUUID).Set(ctx, doc)
	return err
}

func (s *realFavoriteDocStore) getFavorite(ctx context.Context, userID, graphID string) (*firestoreFavoriteDoc, error) {
	snap, err := s.col(userID).Doc(graphID).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return nil, gorm.ErrRecordNotFound
		}
		return nil, err
	}
	var doc firestoreFavoriteDoc
	if err := snap.DataTo(&doc); err != nil {
		return nil, err
	}
	return &doc, nil
}

func (s *realFavoriteDocStore) listFavoritesByUser(ctx context.Context, userID string) ([]firestoreFavoriteDoc, error) {
	iter := s.col(userID).Documents(ctx)
	defer iter.Stop()

	docs := []firestoreFavoriteDoc{}
	for {
		snap, err := iter.Next()
		if errors.Is(err, iterator.Done) {
			break
		}
		if err != nil {
			return nil, err
		}
		var doc firestoreFavoriteDoc
		if err := snap.DataTo(&doc); err != nil {
			return nil, err
		}
		docs = append(docs, doc)
	}
	return docs, nil
}

func (s *realFavoriteDocStore) deleteFavorite(ctx context.Context, userID, graphID string) error {
	_, err := s.col(userID).Doc(graphID).Delete(ctx)
	return err
}

// FirestoreFavoriteRepository implements FavoriteRepository backed by Cloud Firestore subcollections.
type FirestoreFavoriteRepository struct {
	store favoriteDocStore
	now   func() time.Time
}

func NewFirestoreFavoriteRepository(client *firestore.Client) *FirestoreFavoriteRepository {
	return newFirestoreFavoriteRepositoryWithStore(&realFavoriteDocStore{client: client})
}

func newFirestoreFavoriteRepositoryWithStore(store favoriteDocStore) *FirestoreFavoriteRepository {
	return &FirestoreFavoriteRepository{
		store: store,
		now:   time.Now,
	}
}

func (r *FirestoreFavoriteRepository) Save(favorite *models.Favorite) error {
	if favorite == nil {
		return errors.New("favorite is nil")
	}
	doc := favoriteToFirestoreDoc(favorite, r.now())
	return r.store.saveFavorite(context.Background(), doc)
}

func (r *FirestoreFavoriteRepository) FindByUserId(id uuid.UUID) ([]models.Favorite, error) {
	docs, err := r.store.listFavoritesByUser(context.Background(), id.String())
	if err != nil {
		return nil, err
	}
	result := make([]models.Favorite, 0, len(docs))
	for _, doc := range docs {
		fav, err := firestoreDocToFavorite(doc)
		if err != nil {
			return nil, err
		}
		result = append(result, *fav)
	}
	return result, nil
}

func (r *FirestoreFavoriteRepository) FindByUserIdGraphId(userId uuid.UUID, graphId uuid.UUID) (*models.Favorite, error) {
	doc, err := r.store.getFavorite(context.Background(), userId.String(), graphId.String())
	if err != nil {
		return nil, err
	}
	return firestoreDocToFavorite(*doc)
}

func (r *FirestoreFavoriteRepository) Delete(favorite *models.Favorite) error {
	if favorite == nil {
		return errors.New("favorite is nil")
	}
	return r.store.deleteFavorite(context.Background(), favorite.UserUUID.String(), favorite.GraphUUID.String())
}
