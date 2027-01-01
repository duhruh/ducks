package auth

import (
	"context"
	"errors"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"gorm.io/gorm"
)

const (
	usersCollection  = "users"
	emailsCollection = "emails"
)

type firestoreUserDoc struct {
	UUID      string     `firestore:"uuid"`
	Username  string     `firestore:"username"`
	Email     string     `firestore:"email"`
	EmailKey  string     `firestore:"email_lower"`
	PhotoURL  string     `firestore:"photo_url"`
	Role      string     `firestore:"role"`
	CreatedAt time.Time  `firestore:"created_at"`
	UpdatedAt time.Time  `firestore:"updated_at"`
	DeletedAt *time.Time `firestore:"deleted_at"`
}

func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

func canReclaimEmailReservation(existing *firestoreUserDoc) bool {
	return existing == nil || existing.DeletedAt != nil
}

func userToFirestoreDoc(user *models.User, now time.Time) firestoreUserDoc {
	if user.UUID == uuid.Nil {
		user.UUID = uuid.New()
	}
	if user.CreatedAt.IsZero() {
		user.CreatedAt = now
	}
	user.UpdatedAt = now

	var deletedAt *time.Time
	if user.DeletedAt.Valid {
		t := user.DeletedAt.Time
		deletedAt = &t
	}

	return firestoreUserDoc{
		UUID:      user.UUID.String(),
		Username:  user.Username,
		Email:     user.Email,
		EmailKey:  normalizeEmail(user.Email),
		PhotoURL:  user.PhotoURL,
		Role:      user.Role.String(),
		CreatedAt: user.CreatedAt,
		UpdatedAt: user.UpdatedAt,
		DeletedAt: deletedAt,
	}
}

func firestoreDocToUser(doc firestoreUserDoc) (*models.User, error) {
	id, err := uuid.Parse(doc.UUID)
	if err != nil {
		return nil, err
	}
	var deletedAt gorm.DeletedAt
	if doc.DeletedAt != nil {
		deletedAt = gorm.DeletedAt{Time: *doc.DeletedAt, Valid: true}
	}
	return &models.User{
		UUID:      id,
		Username:  doc.Username,
		Email:     doc.Email,
		PhotoURL:  doc.PhotoURL,
		Role:      models.Role(doc.Role),
		CreatedAt: doc.CreatedAt,
		UpdatedAt: doc.UpdatedAt,
		DeletedAt: deletedAt,
	}, nil
}

type userDocStore interface {
	saveUser(ctx context.Context, doc firestoreUserDoc) error
	getUser(ctx context.Context, id string) (*firestoreUserDoc, error)
	getUserByEmail(ctx context.Context, emailKey string) (*firestoreUserDoc, error)
	deleteUser(ctx context.Context, id string, deletedAt time.Time) error
}

type realUserDocStore struct {
	client *firestore.Client
}

func (s *realUserDocStore) saveUser(ctx context.Context, doc firestoreUserDoc) error {
	return s.client.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		userRef := s.client.Collection(usersCollection).Doc(doc.UUID)

		if doc.EmailKey != "" {
			emailRef := s.client.Collection(emailsCollection).Doc(doc.EmailKey)
			snap, err := tx.Get(emailRef)
			if err != nil && status.Code(err) != codes.NotFound {
				return err
			}
			if snap != nil && snap.Exists() {
				if existingUID, _ := snap.DataAt("user_uuid"); existingUID != nil {
					if str, ok := existingUID.(string); ok && str != "" && str != doc.UUID {
						existingUserSnap, userErr := tx.Get(s.client.Collection(usersCollection).Doc(str))
						if userErr != nil && status.Code(userErr) != codes.NotFound {
							return userErr
						}
						if existingUserSnap != nil && existingUserSnap.Exists() {
							var existingUser firestoreUserDoc
							if dataErr := existingUserSnap.DataTo(&existingUser); dataErr != nil {
								return dataErr
							}
							if !canReclaimEmailReservation(&existingUser) {
								return status.Errorf(codes.AlreadyExists, "email is already registered")
							}
						}
					}
				}
			}
			if err := tx.Set(emailRef, map[string]interface{}{"user_uuid": doc.UUID}); err != nil {
				return err
			}
		}

		return tx.Set(userRef, doc)
	})
}

func (s *realUserDocStore) getUser(ctx context.Context, id string) (*firestoreUserDoc, error) {
	snap, err := s.client.Collection(usersCollection).Doc(id).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return nil, gorm.ErrRecordNotFound
		}
		return nil, err
	}
	var doc firestoreUserDoc
	if err := snap.DataTo(&doc); err != nil {
		return nil, err
	}
	return &doc, nil
}

func (s *realUserDocStore) getUserByEmail(ctx context.Context, emailKey string) (*firestoreUserDoc, error) {
	emailSnap, err := s.client.Collection(emailsCollection).Doc(emailKey).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return nil, gorm.ErrRecordNotFound
		}
		return nil, err
	}
	rawUID, err := emailSnap.DataAt("user_uuid")
	if err != nil {
		return nil, err
	}
	uid, ok := rawUID.(string)
	if !ok || uid == "" {
		return nil, gorm.ErrRecordNotFound
	}
	return s.getUser(ctx, uid)
}

func (s *realUserDocStore) deleteUser(ctx context.Context, id string, deletedAt time.Time) error {
	userRef := s.client.Collection(usersCollection).Doc(id)
	_, err := userRef.Update(ctx, []firestore.Update{
		{Path: "deleted_at", Value: deletedAt},
		{Path: "updated_at", Value: deletedAt},
	})
	if status.Code(err) == codes.NotFound {
		return gorm.ErrRecordNotFound
	}
	return err
}

// FirestoreUserRepository implements UserRepository backed by Cloud Firestore.
type FirestoreUserRepository struct {
	store userDocStore
	now   func() time.Time
}

func NewFirestoreUserRepository(client *firestore.Client) *FirestoreUserRepository {
	return newFirestoreUserRepositoryWithStore(&realUserDocStore{client: client})
}

func newFirestoreUserRepositoryWithStore(store userDocStore) *FirestoreUserRepository {
	return &FirestoreUserRepository{
		store: store,
		now:   time.Now,
	}
}

func (r *FirestoreUserRepository) Save(user *models.User) error {
	if user == nil {
		return errors.New("user is nil")
	}
	doc := userToFirestoreDoc(user, r.now())
	return r.store.saveUser(context.Background(), doc)
}

func (r *FirestoreUserRepository) Find(id uuid.UUID) (*models.User, error) {
	doc, err := r.store.getUser(context.Background(), id.String())
	if err != nil {
		return nil, err
	}
	if doc.DeletedAt != nil {
		return nil, gorm.ErrRecordNotFound
	}
	return firestoreDocToUser(*doc)
}

func (r *FirestoreUserRepository) FindByEmail(email string, deleted bool) (*models.User, error) {
	key := normalizeEmail(email)
	if key == "" {
		return nil, gorm.ErrRecordNotFound
	}
	doc, err := r.store.getUserByEmail(context.Background(), key)
	if err != nil {
		return nil, err
	}
	if !deleted && doc.DeletedAt != nil {
		return nil, gorm.ErrRecordNotFound
	}
	return firestoreDocToUser(*doc)
}

func (r *FirestoreUserRepository) Delete(user *models.User) error {
	if user == nil {
		return errors.New("user is nil")
	}
	now := r.now()
	if err := r.store.deleteUser(context.Background(), user.UUID.String(), now); err != nil {
		return err
	}
	user.DeletedAt = gorm.DeletedAt{Time: now, Valid: true}
	user.UpdatedAt = now
	return nil
}
