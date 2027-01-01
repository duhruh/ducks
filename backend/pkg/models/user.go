package models

import (
	"time"

	"github.com/duhruh/ducks/backend/pkg/crypto"
	as "github.com/duhruh/ducks/backend/proto/v1/auth"
	"github.com/google/uuid"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"
)

type Role string

const (
	UserRole  Role = "user"
	AdminRole Role = "admin"
	AllRole   Role = "all"
)

func (r Role) IsAll() bool {
	return r == AllRole
}
func (r Role) String() string {
	return string(r)
}

type User struct {
	UUID      uuid.UUID `gorm:"type:uuid;primaryKey"`
	Username  string
	Email     string
	PhotoURL  string
	Password  *crypto.SaltedPassword
	Role      Role
	Graphs    []Graph `gorm:"foreignKey:Owner;references:UUID"`
	Favorites []Graph `gorm:"many2many:favorites;joinForeignKey:UserUUID;foreignKey:UUID;joinReferences:GraphUUID;References:UUID"`
	CreatedAt time.Time
	UpdatedAt time.Time
	DeletedAt gorm.DeletedAt `gorm:"index"`
}

func NewUser(username string, email string, password *crypto.SaltedPassword, role Role) *User {
	return &User{
		Username: username,
		Email:    email,
		Password: password,
		Role:     role,
	}
}

func (u *User) BeforeCreate(tx *gorm.DB) error {
	u.UUID = uuid.New()

	return nil
}

func (u *User) Proto() (*as.User, error) {
	created := timestamppb.New(u.CreatedAt)
	updated := timestamppb.New(u.UpdatedAt)
	deleted := timestamppb.New(u.DeletedAt.Time)

	return &as.User{
		Uuid:      u.UUID.String(),
		Email:     u.Email,
		Username:  u.Username,
		Role:      u.Role.String(),
		PhotoUrl:  u.PhotoURL,
		CreatedAt: created,
		UpdatedAt: updated,
		DeletedAt: deleted,
	}, nil
}
