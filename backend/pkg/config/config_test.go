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

func TestConfig_ApplyEnvOverrides(t *testing.T) {
	t.Run("applies supported overrides", func(t *testing.T) {
		t.Setenv("PORT", "9000")
		t.Setenv("DUCKS_GRPC_ADDRESS", "127.0.0.1:9095")
		t.Setenv("DUCKS_GATEWAY_BACKEND_ADDRESS", "127.0.0.1:9095")
		t.Setenv("DUCKS_LOG_LEVEL", "warn")
		t.Setenv("DUCKS_JWT_SECRET", "override-secret")
		t.Setenv("DUCKS_JWT_EXPIRY", "30m")
		t.Setenv("DUCKS_AUTH_PROVIDER", "FIREBASE")
		t.Setenv("DUCKS_FIREBASE_PROJECT_ID", "ducks-prod")
		t.Setenv("DUCKS_DB_ENGINE", "FIRESTORE")
		t.Setenv("DATABASE_URL", "postgres://u:p@h/db")
		t.Setenv("DUCKS_FIRESTORE_PROJECT_ID", "ducks-prod-fs")
		t.Setenv("DUCKS_FIRESTORE_DATABASE_ID", "custom-db")
		t.Setenv("DUCKS_CORS_ALLOWED_ORIGINS", "https://ducks.duhruh.dev, https://api.ducks.duhruh.dev , ")

		cfg := &Config{}
		if err := cfg.ApplyEnvOverrides(); err != nil {
			t.Fatalf("ApplyEnvOverrides() error = %v", err)
		}

		if cfg.Gateway.Address != ":9000" {
			t.Errorf("Gateway.Address = %q, want :9000", cfg.Gateway.Address)
		}
		if cfg.GRPC.Address != "127.0.0.1:9095" {
			t.Errorf("GRPC.Address = %q, want 127.0.0.1:9095", cfg.GRPC.Address)
		}
		if cfg.Gateway.BackendAddress != "127.0.0.1:9095" {
			t.Errorf("Gateway.BackendAddress = %q, want 127.0.0.1:9095", cfg.Gateway.BackendAddress)
		}
		if cfg.Log.Level != logrus.WarnLevel {
			t.Errorf("Log.Level = %v, want warn", cfg.Log.Level)
		}
		if cfg.JWT.Secret != "override-secret" {
			t.Errorf("JWT.Secret = %q, want override-secret", cfg.JWT.Secret)
		}
		if cfg.JWT.Expiry.Duration != 30*time.Minute {
			t.Errorf("JWT.Expiry = %v, want 30m", cfg.JWT.Expiry.Duration)
		}
		if cfg.Auth.Provider != "firebase" {
			t.Errorf("Auth.Provider = %q, want firebase", cfg.Auth.Provider)
		}
		if cfg.Auth.FirebaseProjectID != "ducks-prod" {
			t.Errorf("Auth.FirebaseProjectID = %q, want ducks-prod", cfg.Auth.FirebaseProjectID)
		}
		if cfg.Database.Engine != "firestore" {
			t.Errorf("Database.Engine = %q, want firestore", cfg.Database.Engine)
		}
		if cfg.Database.DSNOverride != "postgres://u:p@h/db" {
			t.Errorf("Database.DSNOverride = %q, want postgres://u:p@h/db", cfg.Database.DSNOverride)
		}
		if cfg.Database.ProjectID != "ducks-prod-fs" {
			t.Errorf("Database.ProjectID = %q, want ducks-prod-fs", cfg.Database.ProjectID)
		}
		if cfg.Database.DatabaseID != "custom-db" {
			t.Errorf("Database.DatabaseID = %q, want custom-db", cfg.Database.DatabaseID)
		}
		wantOrigins := []string{"https://ducks.duhruh.dev", "https://api.ducks.duhruh.dev"}
		if !reflect.DeepEqual(cfg.Gateway.AllowedOrigins, wantOrigins) {
			t.Errorf("Gateway.AllowedOrigins = %v, want %v", cfg.Gateway.AllowedOrigins, wantOrigins)
		}
	})

	t.Run("falls back to GOOGLE_CLOUD_PROJECT for firebase and firestore", func(t *testing.T) {
		t.Setenv("DUCKS_AUTH_PROVIDER", "firebase")
		t.Setenv("DUCKS_DB_ENGINE", "firestore")
		t.Setenv("GOOGLE_CLOUD_PROJECT", "gcp-fallback-proj")

		cfg := &Config{}
		if err := cfg.ApplyEnvOverrides(); err != nil {
			t.Fatalf("ApplyEnvOverrides() error = %v", err)
		}
		if cfg.Auth.FirebaseProjectID != "gcp-fallback-proj" {
			t.Errorf("Auth.FirebaseProjectID = %q, want gcp-fallback-proj", cfg.Auth.FirebaseProjectID)
		}
		if cfg.Database.ProjectID != "gcp-fallback-proj" {
			t.Errorf("Database.ProjectID = %q, want gcp-fallback-proj", cfg.Database.ProjectID)
		}
	})

	t.Run("returns error on invalid log level", func(t *testing.T) {
		t.Setenv("DUCKS_LOG_LEVEL", "not-a-level")
		cfg := &Config{}
		if err := cfg.ApplyEnvOverrides(); err == nil {
			t.Fatal("expected error for invalid DUCKS_LOG_LEVEL")
		}
	})

	t.Run("returns error on invalid jwt expiry", func(t *testing.T) {
		t.Setenv("DUCKS_JWT_EXPIRY", "forever")
		cfg := &Config{}
		if err := cfg.ApplyEnvOverrides(); err == nil {
			t.Fatal("expected error for invalid DUCKS_JWT_EXPIRY")
		}
	})

	t.Run("keeps PORT containing colon verbatim", func(t *testing.T) {
		t.Setenv("PORT", "127.0.0.1:8888")
		cfg := &Config{}
		if err := cfg.ApplyEnvOverrides(); err != nil {
			t.Fatalf("ApplyEnvOverrides() error = %v", err)
		}
		if cfg.Gateway.Address != "127.0.0.1:8888" {
			t.Errorf("Gateway.Address = %q, want 127.0.0.1:8888", cfg.Gateway.Address)
		}
	})

	t.Run("loads email env overrides and default From address", func(t *testing.T) {
		t.Setenv("DUCKS_RESEND_API_KEY", "re_test_key")
		cfg := &Config{}
		if err := cfg.ApplyEnvOverrides(); err != nil {
			t.Fatalf("ApplyEnvOverrides() error = %v", err)
		}
		if cfg.Email.ResendAPIKey != "re_test_key" {
			t.Errorf("Email.ResendAPIKey = %q, want re_test_key", cfg.Email.ResendAPIKey)
		}
		if cfg.Email.From != "Ducks <noreply@mail.ducks.duhruh.dev>" {
			t.Errorf("Email.From = %q, want default Ducks sender", cfg.Email.From)
		}

		t.Setenv("DUCKS_EMAIL_FROM", "Custom Ducks <auth@example.com>")
		if err := cfg.ApplyEnvOverrides(); err != nil {
			t.Fatalf("ApplyEnvOverrides() error = %v", err)
		}
		if cfg.Email.From != "Custom Ducks <auth@example.com>" {
			t.Errorf("Email.From = %q, want Custom Ducks <auth@example.com>", cfg.Email.From)
		}
	})
}
