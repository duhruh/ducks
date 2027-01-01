package graph

import (
	"context"
	"errors"
	"sort"
	"testing"
	"time"

	"github.com/duhruh/ducks/audio/proto/v1/audio"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type memGraphDocStore struct {
	graphs map[string]firestoreGraphDoc
}

func newMemGraphDocStore() *memGraphDocStore {
	return &memGraphDocStore{graphs: map[string]firestoreGraphDoc{}}
}

func (m *memGraphDocStore) saveGraph(_ context.Context, doc firestoreGraphDoc) error {
	m.graphs[doc.UUID] = doc
	return nil
}

func (m *memGraphDocStore) getGraph(_ context.Context, id string) (*firestoreGraphDoc, error) {
	doc, ok := m.graphs[id]
	if !ok {
		return nil, gorm.ErrRecordNotFound
	}
	cp := doc
	return &cp, nil
}

func (m *memGraphDocStore) deleteGraph(_ context.Context, id string, deletedAt time.Time) error {
	doc, ok := m.graphs[id]
	if !ok {
		return gorm.ErrRecordNotFound
	}
	doc.DeletedAt = &deletedAt
	doc.UpdatedAt = deletedAt
	m.graphs[id] = doc
	return nil
}

func (m *memGraphDocStore) listGraphs(_ context.Context, published bool, owner string, limit int, offset int) ([]firestoreGraphDoc, error) {
	filtered := []firestoreGraphDoc{}
	for _, doc := range m.graphs {
		if doc.DeletedAt != nil || doc.Published != published {
			continue
		}
		if owner != "" && doc.Owner != owner {
			continue
		}
		filtered = append(filtered, doc)
	}
	sort.Slice(filtered, func(i, j int) bool {
		return filtered[i].CreatedAt.After(filtered[j].CreatedAt)
	})
	if offset >= len(filtered) {
		return []firestoreGraphDoc{}, nil
	}
	end := offset + limit
	if end > len(filtered) {
		end = len(filtered)
	}
	return filtered[offset:end], nil
}

func TestFirestoreGraphRepository(t *testing.T) {
	repo := newFirestoreGraphRepositoryWithStore(newMemGraphDocStore())
	ownerA := uuid.New()
	ownerB := uuid.New()

	protoGraph := &audio.AudioProcessorGraph{Id: "voice-chain"}
	g1 := models.NewGraph("Published A", ownerA, protoGraph)
	g1.Published = true
	g1.Description = "Warm broadcast vocal chain"
	g1.SetTagList([]string{"Vocal", "Broadcast", "vocal"})
	g1.FavoriteCount = 3
	if err := repo.Save(g1); err != nil {
		t.Fatalf("Save(g1) error = %v", err)
	}

	g2 := models.NewGraph("Draft A", ownerA, nil)
	g2.Published = false
	if err := repo.Save(g2); err != nil {
		t.Fatalf("Save(g2) error = %v", err)
	}

	g3 := models.NewGraph("Published B", ownerB, nil)
	g3.Published = true
	if err := repo.Save(g3); err != nil {
		t.Fatalf("Save(g3) error = %v", err)
	}

	found, err := repo.Find(g1.UUID)
	if err != nil {
		t.Fatalf("Find() error = %v", err)
	}
	if found.Name != "Published A" || found.Graph.GetId() != "voice-chain" {
		t.Errorf("unexpected found graph: %+v", found)
	}
	if found.Description != "Warm broadcast vocal chain" || found.FavoriteCount != 3 || len(found.TagList()) != 2 {
		t.Errorf("unexpected metadata on found graph: desc=%q tags=%v fav=%d", found.Description, found.TagList(), found.FavoriteCount)
	}

	pubAll, err := repo.List(0, nil, false)
	if err != nil {
		t.Fatalf("List(published all) error = %v", err)
	}
	if len(pubAll) != 2 {
		t.Fatalf("len(pubAll) = %d, want 2", len(pubAll))
	}

	ownerAGraphs, err := repo.List(0, &ownerA, true)
	if err != nil {
		t.Fatalf("List(ownerA includeUnPublished=true) error = %v", err)
	}
	if len(ownerAGraphs) != 2 {
		t.Fatalf("len(ownerAGraphs) = %d, want 2: %+v", len(ownerAGraphs), ownerAGraphs)
	}
	if !ownerAGraphs[0].CreatedAt.After(ownerAGraphs[1].CreatedAt) && !ownerAGraphs[0].CreatedAt.Equal(ownerAGraphs[1].CreatedAt) {
		t.Fatalf("expected ownerAGraphs sorted by CreatedAt desc: %+v", ownerAGraphs)
	}

	if err := repo.Delete(g1); err != nil {
		t.Fatalf("Delete() error = %v", err)
	}
	if _, err := repo.Find(g1.UUID); !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Errorf("expected ErrRecordNotFound after Delete, got %v", err)
	}
}
