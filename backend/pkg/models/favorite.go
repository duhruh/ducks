package models

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Favorite struct {
	UserUUID  uuid.UUID `gorm:"type:uuid;primaryKey"`
	GraphUUID uuid.UUID `gorm:"type:uuid;primaryKey"`
	CreatedAt time.Time
	UpdatedAt time.Time
	DeletedAt gorm.DeletedAt `gorm:"index"`
}

func NewFavorite(userId uuid.UUID, graphId uuid.UUID) *Favorite {
	return &Favorite{
		UserUUID:  userId,
		GraphUUID: graphId,
		CreatedAt: time.Now(),
	}
}
