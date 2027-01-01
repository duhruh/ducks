package models

import (
	"database/sql/driver"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/duhruh/ducks/audio/proto/v1/audio"
	ps "github.com/duhruh/ducks/backend/proto/v1/graph"
	"github.com/google/uuid"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"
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
	UUID          uuid.UUID `gorm:"type:uuid;primaryKey"`
	Name          string
	Owner         uuid.UUID `gorm:"type:uuid"`
	Published     bool
	Description   string
	Tags          string
	FavoriteCount int32
	Graph         *GORMAudioProcessorGraph
	// Favorites []Graph `gorm:"many2many:favorites;joinForeignKey:GraphUUID;foreignKey:UUID"`
	CreatedAt time.Time
	UpdatedAt time.Time
	DeletedAt gorm.DeletedAt `gorm:"index"`
}

func (g *Graph) TagList() []string {
	if strings.TrimSpace(g.Tags) == "" {
		return nil
	}
	parts := strings.Split(g.Tags, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if t := strings.TrimSpace(p); t != "" {
			out = append(out, t)
		}
	}
	return out
}

func (g *Graph) SetTagList(tags []string) {
	seen := make(map[string]struct{}, len(tags))
	clean := make([]string, 0, len(tags))
	for _, raw := range tags {
		t := strings.ToLower(strings.TrimSpace(raw))
		if t == "" {
			continue
		}
		if len(t) > 24 {
			t = t[:24]
		}
		if _, exists := seen[t]; exists {
			continue
		}
		seen[t] = struct{}{}
		clean = append(clean, t)
		if len(clean) >= 6 {
			break
		}
	}
	g.Tags = strings.Join(clean, ",")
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
	created := timestamppb.New(g.CreatedAt)
	updated := timestamppb.New(g.UpdatedAt)
	deleted := timestamppb.New(g.DeletedAt.Time)

	var audioGraph *audio.AudioProcessorGraph
	if g.Graph != nil {
		audioGraph = g.Graph.AudioProcessorGraph
	}

	return &ps.OwnedGraph{
		Uuid:          g.UUID.String(),
		Name:          g.Name,
		Owner:         g.Owner.String(),
		Published:     g.Published,
		Description:   g.Description,
		Tags:          g.TagList(),
		FavoriteCount: g.FavoriteCount,
		Graph:         audioGraph,
		CreatedAt:     created,
		UpdatedAt:     updated,
		DeletedAt:     deleted,
	}, nil
}
