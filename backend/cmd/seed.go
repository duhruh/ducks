package main

import (
	"errors"

	"github.com/duhruh/ducks/audio/proto/v1/audio"
	"github.com/duhruh/ducks/backend/pkg/auth"
	"github.com/duhruh/ducks/backend/pkg/crypto"
	"github.com/duhruh/ducks/backend/pkg/graph"
	"github.com/duhruh/ducks/backend/pkg/models"
	log "github.com/sirupsen/logrus"
	"gorm.io/gorm"
)

const (
	devSeedEmail    = "dev@ducks.audio"
	devSeedUsername = "DJ Quack"
	devSeedPassword = "ducks123"
)

func seedNode(id string, nodeType audio.AudioProcessorGraph_Node_Type, x, y int32, plugin *audio.Plugin) *audio.AudioProcessorGraph_Node {
	return &audio.AudioProcessorGraph_Node{
		Id:       id,
		Type:     nodeType,
		Instance: plugin,
		GuiData: &audio.AudioProcessorGraph_GUIData{
			Position: &audio.AudioProcessorGraph_GUIData_Position{
				X: x,
				Y: y,
			},
			IsDraggable: true,
		},
	}
}

func seedStereoLinks(fromID, toID string) []*audio.AudioProcessorGraph_Connection {
	return []*audio.AudioProcessorGraph_Connection{
		{
			From: &audio.AudioProcessorGraph_Port{NodeId: fromID, Channel: 0, IsMidi: false},
			To:   &audio.AudioProcessorGraph_Port{NodeId: toID, Channel: 0, IsMidi: false},
		},
		{
			From: &audio.AudioProcessorGraph_Port{NodeId: fromID, Channel: 1, IsMidi: false},
			To:   &audio.AudioProcessorGraph_Port{NodeId: toID, Channel: 1, IsMidi: false},
		},
	}
}

func seedStarterGraphs() []*audio.AudioProcessorGraph {
	broadcastConnections := make([]*audio.AudioProcessorGraph_Connection, 0, 8)
	broadcastConnections = append(broadcastConnections, seedStereoLinks("audio-input", "gate-1")...)
	broadcastConnections = append(broadcastConnections, seedStereoLinks("gate-1", "eq-1")...)
	broadcastConnections = append(broadcastConnections, seedStereoLinks("eq-1", "comp-1")...)
	broadcastConnections = append(broadcastConnections, seedStereoLinks("comp-1", "audio-output")...)

	synthConnections := make([]*audio.AudioProcessorGraph_Connection, 0, 7)
	synthConnections = append(synthConnections, &audio.AudioProcessorGraph_Connection{
		From: &audio.AudioProcessorGraph_Port{NodeId: "midi-input", Channel: 69, IsMidi: true},
		To:   &audio.AudioProcessorGraph_Port{NodeId: "serum-1", Channel: 69, IsMidi: true},
	})
	synthConnections = append(synthConnections, seedStereoLinks("serum-1", "verb-1")...)
	synthConnections = append(synthConnections, seedStereoLinks("verb-1", "audio-output")...)

	masterConnections := make([]*audio.AudioProcessorGraph_Connection, 0, 6)
	masterConnections = append(masterConnections, seedStereoLinks("audio-input", "proq-1")...)
	masterConnections = append(masterConnections, seedStereoLinks("proq-1", "ott-1")...)
	masterConnections = append(masterConnections, seedStereoLinks("ott-1", "audio-output")...)

	return []*audio.AudioProcessorGraph{
		{
			Id: "Studio Broadcast Voice",
			Nodes: []*audio.AudioProcessorGraph_Node{
				seedNode("audio-input", audio.AudioProcessorGraph_Node_InputAudio, 40, 120, nil),
				seedNode("gate-1", audio.AudioProcessorGraph_Node_Plugin, 410, 120, &audio.Plugin{
					Name:              "ReaGate",
					DescriptiveName:   "ReaGate (Cockos)",
					PluginFormatName:  "VST3",
					NumInputChannels:  2,
					NumOutputChannels: 2,
				}),
				seedNode("eq-1", audio.AudioProcessorGraph_Node_Plugin, 780, 120, &audio.Plugin{
					Name:              "ReaEQ",
					DescriptiveName:   "ReaEQ (Cockos)",
					PluginFormatName:  "VST3",
					NumInputChannels:  2,
					NumOutputChannels: 2,
				}),
				seedNode("comp-1", audio.AudioProcessorGraph_Node_Plugin, 1150, 120, &audio.Plugin{
					Name:              "ReaComp",
					DescriptiveName:   "ReaComp (Cockos)",
					PluginFormatName:  "VST3",
					NumInputChannels:  2,
					NumOutputChannels: 2,
				}),
				seedNode("audio-output", audio.AudioProcessorGraph_Node_OutputAudio, 1520, 120, nil),
			},
			Connections: broadcastConnections,
		},
		{
			Id: "Neon Horizon Synth Rig",
			Nodes: []*audio.AudioProcessorGraph_Node{
				seedNode("midi-input", audio.AudioProcessorGraph_Node_InputMidi, 40, 140, nil),
				seedNode("serum-1", audio.AudioProcessorGraph_Node_Plugin, 410, 140, &audio.Plugin{
					Name:              "Serum",
					DescriptiveName:   "Serum Wavetable Synth",
					PluginFormatName:  "VST3",
					NumInputChannels:  0,
					NumOutputChannels: 2,
				}),
				seedNode("verb-1", audio.AudioProcessorGraph_Node_Plugin, 780, 140, &audio.Plugin{
					Name:              "Valhalla VintageVerb",
					DescriptiveName:   "Valhalla VintageVerb",
					PluginFormatName:  "VST3",
					NumInputChannels:  2,
					NumOutputChannels: 2,
				}),
				seedNode("audio-output", audio.AudioProcessorGraph_Node_OutputAudio, 1150, 140, nil),
			},
			Connections: synthConnections,
		},
		{
			Id: "OTT Streaming Master",
			Nodes: []*audio.AudioProcessorGraph_Node{
				seedNode("audio-input", audio.AudioProcessorGraph_Node_InputAudio, 40, 120, nil),
				seedNode("proq-1", audio.AudioProcessorGraph_Node_Plugin, 410, 120, &audio.Plugin{
					Name:              "FabFilter Pro-Q 3",
					DescriptiveName:   "FabFilter Pro-Q 3",
					PluginFormatName:  "VST3",
					NumInputChannels:  2,
					NumOutputChannels: 2,
				}),
				seedNode("ott-1", audio.AudioProcessorGraph_Node_Plugin, 780, 120, &audio.Plugin{
					Name:              "OTT",
					DescriptiveName:   "OTT Multiband Compressor",
					PluginFormatName:  "VST3",
					NumInputChannels:  2,
					NumOutputChannels: 2,
				}),
				seedNode("audio-output", audio.AudioProcessorGraph_Node_OutputAudio, 1150, 120, nil),
			},
			Connections: masterConnections,
		},
	}
}

func seedDevData(logger log.FieldLogger, userRepo auth.UserRepository, graphRepo graph.GraphRepository) error {
	user, err := userRepo.FindByEmail(devSeedEmail, false)
	if err != nil {
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		pw := crypto.NewSaltedPassword(devSeedPassword, 0)
		if err := pw.Encrypt(); err != nil {
			return err
		}
		user = models.NewUser(devSeedUsername, devSeedEmail, pw, models.UserRole)
		if err := userRepo.Save(user); err != nil {
			return err
		}
		logger.Infof("Seeded dev account: %s / %s", devSeedEmail, devSeedPassword)
	} else {
		logger.Infof("Dev account already present: %s", devSeedEmail)
	}

	existing, err := graphRepo.List(0, &user.UUID, false)
	if err != nil {
		return err
	}
	if len(existing) > 0 {
		logger.Infof("Starter graphs already present (%d found)", len(existing))
		return nil
	}

	starters := seedStarterGraphs()
	for _, protoGraph := range starters {
		g := models.NewGraph(protoGraph.Id, user.UUID, protoGraph)
		g.Published = true
		if err := graphRepo.Save(g); err != nil {
			return err
		}
	}
	logger.Infof("Seeded %d published starter graphs for %s", len(starters), devSeedEmail)
	return nil
}
