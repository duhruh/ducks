package auth

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type memUserDocStore struct {
	users  map[string]firestoreUserDoc
	emails map[string]string
}

func newMemUserDocStore() *memUserDocStore {
	return &memUserDocStore{
		users:  map[string]firestoreUserDoc{},
		emails: map[string]string{},
	}
}

func (m *memUserDocStore) saveUser(_ context.Context, doc firestoreUserDoc) error {
	if doc.EmailKey != "" {
		if existing, ok := m.emails[doc.EmailKey]; ok && existing != doc.UUID {
			if existingUser, exists := m.users[existing]; exists && !canReclaimEmailReservation(&existingUser) {
				return errors.New("email is already registered")
			}
		}
		m.emails[doc.EmailKey] = doc.UUID
	}
	m.users[doc.UUID] = doc
	return nil
}

func (m *memUserDocStore) getUser(_ context.Context, id string) (*firestoreUserDoc, error) {
	doc, ok := m.users[id]
	if !ok {
		return nil, gorm.ErrRecordNotFound
	}
	copyDoc := doc
	return &copyDoc, nil
}

func (m *memUserDocStore) getUserByEmail(_ context.Context, emailKey string) (*firestoreUserDoc, error) {
	uid, ok := m.emails[emailKey]
	if !ok {
		return nil, gorm.ErrRecordNotFound
	}
	return m.getUser(context.Background(), uid)
}

func (m *memUserDocStore) deleteUser(_ context.Context, id string, deletedAt time.Time) error {
	doc, ok := m.users[id]
	if !ok {
		return gorm.ErrRecordNotFound
	}
	doc.DeletedAt = &deletedAt
	doc.UpdatedAt = deletedAt
	m.users[id] = doc
	return nil
}

func TestFirestoreUserRepository(t *testing.T) {
	repo := newFirestoreUserRepositoryWithStore(newMemUserDocStore())

	user := models.NewUser("DJ Quack", "Quack@Example.COM", nil, models.UserRole)
	user.PhotoURL = "https://duhruh.me/ducks/assets/avatars/neon-duck.svg"
	if err := repo.Save(user); err != nil {
		t.Fatalf("Save() error = %v", err)
	}
	if user.UUID == uuid.Nil {
		t.Fatal("expected Save() to assign UUID")
	}

	got, err := repo.Find(user.UUID)
	if err != nil {
		t.Fatalf("Find() error = %v", err)
	}
	if got.Username != "DJ Quack" || got.Email != "Quack@Example.COM" {
		t.Errorf("unexpected user: %+v", got)
	}
	if got.PhotoURL != "https://duhruh.me/ducks/assets/avatars/neon-duck.svg" {
		t.Errorf("PhotoURL = %q, want neon-duck URL", got.PhotoURL)
	}

	byEmail, err := repo.FindByEmail("quack@example.com", false)
	if err != nil {
		t.Fatalf("FindByEmail() error = %v", err)
	}
	if byEmail.UUID != user.UUID {
		t.Errorf("FindByEmail UUID = %v, want %v", byEmail.UUID, user.UUID)
	}

	dup := models.NewUser("Impostor", "quack@example.com", nil, models.UserRole)
	if err := repo.Save(dup); err == nil {
		t.Fatal("expected duplicate email Save() to fail")
	}

	if err := repo.Delete(user); err != nil {
		t.Fatalf("Delete() error = %v", err)
	}
	if _, err := repo.Find(user.UUID); !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Errorf("expected ErrRecordNotFound after Delete, got %v", err)
	}
	if _, err := repo.FindByEmail("quack@example.com", false); !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Errorf("expected ErrRecordNotFound for active lookup after Delete, got %v", err)
	}
	deletedUser, err := repo.FindByEmail("quack@example.com", true)
	if err != nil {
		t.Fatalf("FindByEmail(deleted=true) error = %v", err)
	}
	if !deletedUser.DeletedAt.Valid {
		t.Error("expected deleted user to have DeletedAt set")
	}

	recreated := models.NewUser("DJ Quack II", "quack@example.com", nil, models.UserRole)
	if err := repo.Save(recreated); err != nil {
		t.Fatalf("expected re-registering deleted email to succeed, got %v", err)
	}
	activeAgain, err := repo.FindByEmail("quack@example.com", false)
	if err != nil {
		t.Fatalf("FindByEmail() after re-registration error = %v", err)
	}
	if activeAgain.UUID != recreated.UUID {
		t.Errorf("FindByEmail UUID = %v, want new user %v", activeAgain.UUID, recreated.UUID)
	}
}

func TestCanReclaimEmailReservation(t *testing.T) {
	now := time.Now()
	if !canReclaimEmailReservation(nil) {
		t.Error("expected nil existing user to be reclaimable")
	}
	if !canReclaimEmailReservation(&firestoreUserDoc{DeletedAt: &now}) {
		t.Error("expected soft-deleted user to be reclaimable")
	}
	if canReclaimEmailReservation(&firestoreUserDoc{DeletedAt: nil}) {
		t.Error("expected active user to NOT be reclaimable")
	}
}
