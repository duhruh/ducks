package db

import (
	"database/sql"
	"errors"
	"fmt"

	"github.com/duhruh/ducks/backend/pkg/models"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

const postgresEngine = "postgres"

func connectionForEngine(engine string, conn *sql.DB) (*gorm.DB, error) {
	switch engine {
	case postgresEngine:
		return gorm.Open(postgres.New(postgres.Config{
			Conn: conn,
		}), &gorm.Config{})
	default:
		return nil, errors.New("no valid engine")
	}
}

func Connection(engine string, conn *sql.DB) (*gorm.DB, error) {

	db, err := connectionForEngine(engine, conn)
	if err != nil {
		return nil, fmt.Errorf("failed to connect database: %v", err)
	}

	err = db.SetupJoinTable(&models.User{}, "Favorites", &models.Favorite{})
	if err != nil {
		return nil, fmt.Errorf("failed to migrate favorites: %v", err)
	}

	err = db.AutoMigrate(
		&models.User{},
		&models.Graph{},
		&models.Favorite{},
	)
	if err != nil {
		return nil, fmt.Errorf("failed to migrate: %v", err)
	}

	return db, nil
}
