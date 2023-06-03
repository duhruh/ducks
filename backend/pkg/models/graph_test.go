package models

import (
	"database/sql/driver"
	"reflect"
	"testing"

	"github.com/duhruh/ducks/backend/proto/v1/audio"
	ps "github.com/duhruh/ducks/backend/proto/v1/graph"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func TestGraph_BeforeCreate(t *testing.T) {
	type args struct {
		tx *gorm.DB
	}
	tests := []struct {
		name    string
		g       *Graph
		args    args
		wantErr bool
	}{
		{
			name: "should add uuid",
			g:    NewGraph("something", uuid.New(), nil),
			args: args{
				tx: nil,
			},
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.g.BeforeCreate(tt.args.tx); (err != nil) != tt.wantErr {
				t.Errorf("Graph.BeforeCreate() error = %v, wantErr %v", err, tt.wantErr)
			}
			if tt.g.UUID.String() == "" {
				t.Errorf("Graph.BeforeCreate() = %v, want uuid", tt.g)
			}
		})
	}
}

func TestGraph_Proto(t *testing.T) {
	tests := []struct {
		name    string
		g       *Graph
		want    *ps.OwnedGraph
		wantErr bool
	}{
		{
			name: "should generate proto",
			g:    NewGraph("hello", uuid.New(), nil),
			want: &ps.OwnedGraph{
				Name: "hello",
			},
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.g.Proto()
			if (err != nil) != tt.wantErr {
				t.Errorf("Graph.Proto() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if tt.want.Name != got.Name {
				t.Errorf("Graph.Proto() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestGORMAudioProcessorGraph_Value(t *testing.T) {
	tests := []struct {
		name    string
		g       *GORMAudioProcessorGraph
		want    driver.Value
		wantErr bool
	}{
		{
			name:    "should generate blank slice",
			g:       &GORMAudioProcessorGraph{AudioProcessorGraph: nil},
			want:    []byte{},
			wantErr: false,
		},
		{
			name: "should generate proto",
			g: &GORMAudioProcessorGraph{AudioProcessorGraph: &audio.AudioProcessorGraph{
				Id:          "something",
				Nodes:       []*audio.AudioProcessorGraph_Node{},
				Connections: []*audio.AudioProcessorGraph_Connection{},
			}},
			want:    []byte("\n\tsomething"),
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.g.Value()
			if (err != nil) != tt.wantErr {
				t.Errorf("GORMAudioProcessorGraph.Value() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if len(got.([]byte)) == 0 && len(tt.want.([]byte)) == 0 {
				return
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("GORMAudioProcessorGraph.Value() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestGORMAudioProcessorGraph_Scan(t *testing.T) {
	type args struct {
		value interface{}
	}
	tests := []struct {
		name    string
		g       *GORMAudioProcessorGraph
		args    args
		wantErr bool
	}{
		{
			name: "can't type cast value",
			g:    &GORMAudioProcessorGraph{},
			args: args{
				value: false,
			},
			wantErr: true,
		},
		{
			name: "can't unmarshal byte",
			g:    &GORMAudioProcessorGraph{},
			args: args{
				value: []byte("{hello}"),
			},
			wantErr: true,
		},
		{
			name: "unmarshals graph",
			g:    &GORMAudioProcessorGraph{},
			args: args{
				value: []byte("\n\tsomething"),
			},
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.g.Scan(tt.args.value); (err != nil) != tt.wantErr {
				t.Errorf("GORMAudioProcessorGraph.Scan() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}
