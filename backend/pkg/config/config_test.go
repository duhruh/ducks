package config

import (
	"reflect"
	"testing"
	"time"

	"github.com/bazelbuild/rules_go/go/tools/bazel"
	"github.com/sirupsen/logrus"
)

func TestConfig_LoadFromString(t *testing.T) {
	type args struct {
		bytes []byte
	}
	tests := []struct {
		name    string
		c       *Config
		args    args
		wantErr bool
	}{
		{
			name: "loads from string",
			c:    &Config{},
			args: args{
				bytes: []byte(`[log]
				level="debug"`),
			},
			wantErr: false,
		},
		{
			name: "invalid toml",
			c:    &Config{},
			args: args{
				bytes: []byte(`[[ what,$!@#`),
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.c.LoadFromString(tt.args.bytes); (err != nil) != tt.wantErr {
				t.Errorf("Config.LoadFromString() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

func TestConfig_LoadFromFile(t *testing.T) {
	v := "backend/test/data/config.toml"
	path, err := bazel.Runfile(v)
	if err != nil {
		t.Fatalf("Could not find runfile %v: %v", v, err)
	}
	type args struct {
		path string
	}
	tests := []struct {
		name    string
		c       *Config
		args    args
		wantErr bool
	}{
		{
			name: "loads from file",
			c:    &Config{},
			args: args{
				path: path,
			},
			wantErr: false,
		},
		{
			name: "loads from file",
			c:    &Config{},
			args: args{
				path: "../../test/data/FILEDOESNOTEXIST.toml",
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.c.LoadFromFile(tt.args.path); (err != nil) != tt.wantErr {
				t.Errorf("Config.LoadFromFile() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

func TestNewConfig(t *testing.T) {
	v := "backend/test/data/config.toml"
	path, err := bazel.Runfile(v)
	if err != nil {
		t.Fatalf("Could not find runfile %v: %v", v, err)
	}

	type args struct {
		path string
	}
	tests := []struct {
		name    string
		args    args
		want    *Config
		wantErr bool
	}{
		{
			name: "generates a config from a file",
			args: args{
				path: path,
			},
			want: &Config{
				Log: logConfig{
					Level: logrus.DebugLevel,
				},
				JWT: jwtConfig{
					Secret: "what",
					Expiry: duration{15 * time.Minute},
				},
			},
		},
		{
			name: "can't load file",
			args: args{
				path: "../../test/data/DOESNOTEXIST.toml",
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := NewConfig(tt.args.path)
			if (err != nil) != tt.wantErr {
				t.Errorf("NewConfig() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("NewConfig() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestDatabaseConfig_DSN(t *testing.T) {
	tests := []struct {
		name string
		d    DatabaseConfig
		want string
	}{
		{
			name: "generates a valid dns",
			d: DatabaseConfig{
				Host:     "1",
				User:     "2",
				Password: "3",
				Name:     "4",
				Port:     5,
				SSLMode:  "6",
				Timezone: "7",
			},
			want: "host=1 user=2 password=3 dbname=4 port=5 sslmode=6 TimeZone=7",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := tt.d.DSN(); got != tt.want {
				t.Errorf("DatabaseConfig.DSN() = %v, want %v", got, tt.want)
			}
		})
	}
}
