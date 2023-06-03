package graph

import (
	"github.com/duhruh/ducks/backend/pkg/db"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/uuid"
)

type GraphRepository interface {
	Save(graph *models.Graph) error
	Find(uuid uuid.UUID) (*models.Graph, error)
	Delete(graph *models.Graph) error
	List(page int, owner *uuid.UUID, includeUnPublished bool) ([]models.Graph, error)
}

type GORMGraphRepository struct {
	conn db.DatabaseConnection
}

func NewGORMGraphRepository(conn db.DatabaseConnection) *GORMGraphRepository {
	return &GORMGraphRepository{
		conn: conn,
	}
}

func (gr *GORMGraphRepository) Delete(graph *models.Graph) error {
	return gr.conn.Delete(graph).Error
}

func (gr *GORMGraphRepository) Save(graph *models.Graph) error {
	return gr.conn.Save(graph).Error
}

func (gr *GORMGraphRepository) Find(uuid uuid.UUID) (*models.Graph, error) {
	var graph models.Graph
	tx := gr.conn.First(&graph, uuid)
	if tx.Error != nil {
		return nil, tx.Error
	}

	return &graph, nil
}

func (gr *GORMGraphRepository) List(page int, owner *uuid.UUID, includeUnPublished bool) ([]models.Graph, error) {
	var graphs []models.Graph

	if page < 0 {
		page = 0
	}
	limit := 100
	offset := limit * page
	if offset > 0 {
		offset += 1
	}

	wheres := map[string]interface{}{
		"graphs.published": true,
	}
	if owner != nil {
		wheres["graphs.owner"] = *owner
	}
	if includeUnPublished {
		wheres["graphs.published"] = false
	}

	tx := gr.conn.Limit(limit).Offset(offset).Where(wheres).Find(&graphs)

	if tx.Error != nil {
		return nil, tx.Error
	}

	return graphs, nil
}
