package db

import (
	"database/sql"
	"errors"
	"fmt"

	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/glebarez/sqlite"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

const (
	postgresEngine = "postgres"
	sqliteEngine   = "sqlite"
)

func migrate(db *gorm.DB) (*gorm.DB, error) {
	if err := db.SetupJoinTable(&models.User{}, "Favorites", &models.Favorite{}); err != nil {
		return nil, fmt.Errorf("failed to migrate favorites: %v", err)
	}

	if err := db.AutoMigrate(
		&models.User{},
		&models.Graph{},
		&models.Favorite{},
	); err != nil {
		return nil, fmt.Errorf("failed to migrate: %v", err)
	}

	return db, nil
}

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

	return migrate(db)
}

func OpenSQLite(dsn string) (*gorm.DB, error) {
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	if err != nil {
		return nil, fmt.Errorf("failed to connect sqlite database: %v", err)
	}

	if err := db.Exec("PRAGMA foreign_keys = ON").Error; err != nil {
		return nil, fmt.Errorf("failed to enable sqlite foreign keys: %v", err)
	}

	return migrate(db)
}
