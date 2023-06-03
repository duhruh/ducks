package auth

import (
	"github.com/duhruh/ducks/backend/pkg/db"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/uuid"
)

type UserRepository interface {
	Save(user *models.User) error
	Find(uuid uuid.UUID) (*models.User, error)
	FindByEmail(email string, deleted bool) (*models.User, error)
	Delete(user *models.User) error
}

type GORMUserRepository struct {
	conn db.DatabaseConnection
}

func NewGORMUserRepository(conn db.DatabaseConnection) *GORMUserRepository {
	return &GORMUserRepository{
		conn: conn,
	}
}

func (ur *GORMUserRepository) Delete(user *models.User) error {
	return ur.conn.Delete(user).Error
}

func (ur *GORMUserRepository) Save(user *models.User) error {
	return ur.conn.Save(user).Error
}

func (ur *GORMUserRepository) Find(uuid uuid.UUID) (*models.User, error) {
	var user models.User
	tx := ur.conn.First(&user, uuid)
	if tx.Error != nil {
		return nil, tx.Error
	}

	return &user, nil
}

func (ur *GORMUserRepository) FindByEmail(email string, deleted bool) (*models.User, error) {
	var user models.User
	tx := ur.conn.Where("email = ?", email)
	if deleted {
		tx.Unscoped()
	}
	tx = tx.First(&user)
	if tx.Error != nil {
		return nil, tx.Error
	}
	return &user, nil
}
