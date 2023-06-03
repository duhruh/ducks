package models

import (
	"fmt"
	"time"

	"github.com/duhruh/ducks/backend/pkg/crypto"
	as "github.com/duhruh/ducks/backend/proto/v1/auth"
	"github.com/golang/protobuf/ptypes"
	"github.com/google/uuid"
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
	created, err := ptypes.TimestampProto(u.CreatedAt)
	if err != nil {
		return nil, fmt.Errorf("could not parse created timestamp: %v", err)
	}
	updated, err := ptypes.TimestampProto(u.UpdatedAt)
	if err != nil {
		return nil, fmt.Errorf("could not parse updated timestamp: %v", err)
	}
	deleted, err := ptypes.TimestampProto(u.DeletedAt.Time)
	if err != nil {
		return nil, fmt.Errorf("could not parse deleted timestamp: %v", err)
	}

	return &as.User{
		Uuid:      u.UUID.String(),
		Email:     u.Email,
		Username:  u.Username,
		Role:      u.Role.String(),
		CreatedAt: created,
		UpdatedAt: updated,
		DeletedAt: deleted,
	}, nil
}
