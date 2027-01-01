package prefs

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"time"

	"cloud.google.com/go/firestore"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const userPreferencesCollection = "user_preferences"

// Document represents a user's portable cloud workspace preferences.
type Document struct {
	Preferences json.RawMessage `json:"preferences"`
	UpdatedAt   time.Time       `json:"updatedAt"`
}

// Store persists portable user workspace preferences (mixer layout, MIDI/hotkey maps, app booleans).
type Store interface {
	Get(ctx context.Context, userID uuid.UUID) (*Document, error)
	Save(ctx context.Context, userID uuid.UUID, raw json.RawMessage) (*Document, error)
}

// MemoryStore is a thread-safe in-memory Store for local development and tests.
type MemoryStore struct {
	mu    sync.RWMutex
	items map[uuid.UUID]Document
	now   func() time.Time
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{
		items: make(map[uuid.UUID]Document),
		now:   time.Now,
	}
}

func (m *MemoryStore) Get(_ context.Context, userID uuid.UUID) (*Document, error) {
	if userID == uuid.Nil {
		return nil, errors.New("invalid user id")
	}
	m.mu.RLock()
	defer m.mu.RUnlock()
	doc, ok := m.items[userID]
	if !ok {
		return nil, nil
	}
	cp := Document{
		Preferences: append(json.RawMessage(nil), doc.Preferences...),
		UpdatedAt:   doc.UpdatedAt,
	}
	return &cp, nil
}

func (m *MemoryStore) Save(_ context.Context, userID uuid.UUID, raw json.RawMessage) (*Document, error) {
	if userID == uuid.Nil {
		return nil, errors.New("invalid user id")
	}
	if !json.Valid(raw) {
		return nil, errors.New("preferences must be valid JSON")
	}
	doc := Document{
		Preferences: append(json.RawMessage(nil), raw...),
		UpdatedAt:   m.now().UTC(),
	}
	m.mu.Lock()
	m.items[userID] = doc
	m.mu.Unlock()
	cp := Document{
		Preferences: append(json.RawMessage(nil), doc.Preferences...),
		UpdatedAt:   doc.UpdatedAt,
	}
	return &cp, nil
}

type firestorePrefsDoc struct {
	Payload   string    `firestore:"payload"`
	UpdatedAt time.Time `firestore:"updated_at"`
}

// FirestoreStore persists user preferences in Cloud Firestore.
type FirestoreStore struct {
	client *firestore.Client
	now    func() time.Time
}

func NewFirestoreStore(client *firestore.Client) *FirestoreStore {
	return &FirestoreStore{
		client: client,
		now:    time.Now,
	}
}

func (s *FirestoreStore) Get(ctx context.Context, userID uuid.UUID) (*Document, error) {
	if userID == uuid.Nil {
		return nil, errors.New("invalid user id")
	}
	snap, err := s.client.Collection(userPreferencesCollection).Doc(userID.String()).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return nil, nil
		}
		return nil, err
	}
	var doc firestorePrefsDoc
	if err := snap.DataTo(&doc); err != nil {
		return nil, err
	}
	raw := json.RawMessage(doc.Payload)
	if !json.Valid(raw) {
		return nil, errors.New("stored preferences JSON is invalid")
	}
	return &Document{
		Preferences: raw,
		UpdatedAt:   doc.UpdatedAt,
	}, nil
}

func (s *FirestoreStore) Save(ctx context.Context, userID uuid.UUID, raw json.RawMessage) (*Document, error) {
	if userID == uuid.Nil {
		return nil, errors.New("invalid user id")
	}
	if !json.Valid(raw) {
		return nil, errors.New("preferences must be valid JSON")
	}
	now := s.now().UTC()
	doc := firestorePrefsDoc{
		Payload:   string(raw),
		UpdatedAt: now,
	}
	if _, err := s.client.Collection(userPreferencesCollection).Doc(userID.String()).Set(ctx, doc); err != nil {
		return nil, err
	}
	return &Document{
		Preferences: append(json.RawMessage(nil), raw...),
		UpdatedAt:   now,
	}, nil
}
