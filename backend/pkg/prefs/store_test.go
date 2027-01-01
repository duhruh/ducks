package prefs

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
)

func TestMemoryStore(t *testing.T) {
	store := NewMemoryStore()
	ctx := context.Background()
	uid := uuid.New()

	// Empty lookup returns nil, nil
	got, err := store.Get(ctx, uid)
	if err != nil || got != nil {
		t.Fatalf("initial Get() = (%v, %v), want (nil, nil)", got, err)
	}

	// Rejects invalid JSON
	if _, err := store.Save(ctx, uid, json.RawMessage(`{bad`)); err == nil {
		t.Fatal("expected error for invalid JSON")
	}

	// Saves and retrieves preferences
	payload := json.RawMessage(`{"mixer":{"enabled":true}}`)
	saved, err := store.Save(ctx, uid, payload)
	if err != nil {
		t.Fatalf("Save() error = %v", err)
	}
	if saved.UpdatedAt.IsZero() {
		t.Error("expected UpdatedAt to be set")
	}

	fetched, err := store.Get(ctx, uid)
	if err != nil {
		t.Fatalf("Get() error = %v", err)
	}
	if fetched == nil || string(fetched.Preferences) != string(payload) {
		t.Fatalf("Get() = %+v, want payload %s", fetched, payload)
	}
}
