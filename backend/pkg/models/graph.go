package models

import (
	"database/sql/driver"
	"errors"
	"fmt"
	"time"

	"github.com/duhruh/ducks/audio/proto/v1/audio"
	ps "github.com/duhruh/ducks/backend/proto/v1/graph"
	"github.com/golang/protobuf/proto"
	"github.com/golang/protobuf/ptypes"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type GORMAudioProcessorGraph struct {
	*audio.AudioProcessorGraph
}

func (g *GORMAudioProcessorGraph) Scan(value interface{}) error {
	bytes, ok := value.([]byte)
	if !ok {
		return errors.New(fmt.Sprint("Failed to unmarshal AudioProcessorGraph value:", value))
	}

	graph := &audio.AudioProcessorGraph{}

	err := proto.Unmarshal(bytes, graph)
	if err != nil {
		return err
	}
	g.AudioProcessorGraph = graph
	return nil
}

// Value return json value, implement driver.Valuer interface
func (g *GORMAudioProcessorGraph) Value() (driver.Value, error) {
	if g.AudioProcessorGraph == nil {
		var b []byte
		return b, nil
	}

	return proto.Marshal(g.AudioProcessorGraph)
}

type Graph struct {
	UUID      uuid.UUID `gorm:"type:uuid;primaryKey"`
	Name      string
	Owner     uuid.UUID `gorm:"type:uuid"`
	Published bool
	Graph     *GORMAudioProcessorGraph
	// Favorites []Graph `gorm:"many2many:favorites;joinForeignKey:GraphUUID;foreignKey:UUID"`
	CreatedAt time.Time
	UpdatedAt time.Time
	DeletedAt gorm.DeletedAt `gorm:"index"`
}

func NewGraph(name string, owner uuid.UUID, graph *audio.AudioProcessorGraph) *Graph {
	return &Graph{
		Name:      name,
		Owner:     owner,
		Published: false,
		Graph:     &GORMAudioProcessorGraph{graph},
	}
}

func (g *Graph) BeforeCreate(tx *gorm.DB) error {
	g.UUID = uuid.New()

	return nil
}

func (g *Graph) Proto() (*ps.OwnedGraph, error) {
	created, err := ptypes.TimestampProto(g.CreatedAt)
	if err != nil {
		return nil, fmt.Errorf("could not parse created timestamp: %v", err)
	}
	updated, err := ptypes.TimestampProto(g.UpdatedAt)
	if err != nil {
		return nil, fmt.Errorf("could not parse updated timestamp: %v", err)
	}
	deleted, err := ptypes.TimestampProto(g.DeletedAt.Time)
	if err != nil {
		return nil, fmt.Errorf("could not parse deleted timestamp: %v", err)
	}

	return &ps.OwnedGraph{
		Uuid:      g.UUID.String(),
		Name:      g.Name,
		Owner:     g.Owner.String(),
		Published: g.Published,
		Graph:     g.Graph.AudioProcessorGraph,
		CreatedAt: created,
		UpdatedAt: updated,
		DeletedAt: deleted,
	}, nil
}
