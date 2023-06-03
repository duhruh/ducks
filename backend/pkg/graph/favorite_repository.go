package graph

import (
	"github.com/duhruh/ducks/backend/pkg/db"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/uuid"
)

type FavoriteRepository interface {
	Save(favorite *models.Favorite) error
	FindByUserId(id uuid.UUID) ([]models.Favorite, error)
	FindByUserIdGraphId(userId uuid.UUID, graphId uuid.UUID) (*models.Favorite, error)
	Delete(favorite *models.Favorite) error
}

type GORMFavoriteRepository struct {
	conn db.DatabaseConnection
}

func NewGORMFavoriteRepository(conn db.DatabaseConnection) *GORMFavoriteRepository {
	return &GORMFavoriteRepository{
		conn: conn,
	}
}

func (fr *GORMFavoriteRepository) Delete(favorite *models.Favorite) error {
	return fr.conn.Delete(favorite).Error
}

func (fr *GORMFavoriteRepository) Save(favorite *models.Favorite) error {
	return fr.conn.Save(favorite).Error
}

func (fr *GORMFavoriteRepository) FindByUserIdGraphId(userId uuid.UUID, graphId uuid.UUID) (*models.Favorite, error) {
	var fav models.Favorite
	tx := fr.conn.Where(&models.Favorite{
		UserUUID:  userId,
		GraphUUID: graphId,
	}).First(&fav)

	if tx.Error != nil {
		return nil, tx.Error
	}

	return &fav, nil
}
func (fr *GORMFavoriteRepository) FindByUserId(id uuid.UUID) ([]models.Favorite, error) {
	var favs []models.Favorite

	where := &models.Favorite{
		UserUUID: id,
	}

	tx := fr.conn.Where(where).Find(&favs)
	if tx.Error != nil {
		return nil, tx.Error
	}

	return favs, nil
}
