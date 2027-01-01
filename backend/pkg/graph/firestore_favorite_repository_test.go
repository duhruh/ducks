package graph

import (
	"context"
	"errors"
	"testing"

	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type memFavoriteDocStore struct {
	data map[string]map[string]firestoreFavoriteDoc
}

func newMemFavoriteDocStore() *memFavoriteDocStore {
	return &memFavoriteDocStore{data: map[string]map[string]firestoreFavoriteDoc{}}
}

func (m *memFavoriteDocStore) saveFavorite(_ context.Context, doc firestoreFavoriteDoc) error {
	if _, ok := m.data[doc.UserUUID]; !ok {
		m.data[doc.UserUUID] = map[string]firestoreFavoriteDoc{}
	}
	m.data[doc.UserUUID][doc.GraphUUID] = doc
	return nil
}

func (m *memFavoriteDocStore) getFavorite(_ context.Context, userID, graphID string) (*firestoreFavoriteDoc, error) {
	userFavs, ok := m.data[userID]
	if !ok {
		return nil, gorm.ErrRecordNotFound
	}
	doc, ok := userFavs[graphID]
	if !ok {
		return nil, gorm.ErrRecordNotFound
	}
	cp := doc
	return &cp, nil
}

func (m *memFavoriteDocStore) listFavoritesByUser(_ context.Context, userID string) ([]firestoreFavoriteDoc, error) {
	userFavs := m.data[userID]
	res := make([]firestoreFavoriteDoc, 0, len(userFavs))
	for _, doc := range userFavs {
		res = append(res, doc)
	}
	return res, nil
}

func (m *memFavoriteDocStore) deleteFavorite(_ context.Context, userID, graphID string) error {
	if userFavs, ok := m.data[userID]; ok {
		delete(userFavs, graphID)
	}
	return nil
}

func TestFirestoreFavoriteRepository(t *testing.T) {
	repo := newFirestoreFavoriteRepositoryWithStore(newMemFavoriteDocStore())
	userID := uuid.New()
	graph1 := uuid.New()
	graph2 := uuid.New()

	fav1 := models.NewFavorite(userID, graph1)
	fav2 := models.NewFavorite(userID, graph2)
	if err := repo.Save(fav1); err != nil {
		t.Fatalf("Save(fav1) error = %v", err)
	}
	if err := repo.Save(fav2); err != nil {
		t.Fatalf("Save(fav2) error = %v", err)
	}

	got, err := repo.FindByUserIdGraphId(userID, graph1)
	if err != nil {
		t.Fatalf("FindByUserIdGraphId() error = %v", err)
	}
	if got.GraphUUID != graph1 {
		t.Errorf("GraphUUID = %v, want %v", got.GraphUUID, graph1)
	}

	list, err := repo.FindByUserId(userID)
	if err != nil {
		t.Fatalf("FindByUserId() error = %v", err)
	}
	if len(list) != 2 {
		t.Fatalf("len(list) = %d, want 2", len(list))
	}

	if err := repo.Delete(fav1); err != nil {
		t.Fatalf("Delete() error = %v", err)
	}
	if _, err := repo.FindByUserIdGraphId(userID, graph1); !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Errorf("expected ErrRecordNotFound after Delete, got %v", err)
	}
}
