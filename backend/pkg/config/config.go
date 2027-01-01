package config

import (
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/BurntSushi/toml"
	"github.com/sirupsen/logrus"
)

type duration struct {
	time.Duration
}

func (d *duration) UnmarshalText(text []byte) error {
	var err error
	d.Duration, err = time.ParseDuration(string(text))
	return err
}

type Config struct {
	Gateway  gatewayConfig  `toml:"gateway"`
	GRPC     grpcConfig     `toml:"grpc"`
	JWT      jwtConfig      `toml:"jwt"`
	Auth     authConfig     `toml:"auth"`
	Email    emailConfig    `toml:"email"`
	Log      logConfig      `toml:"log"`
	Database DatabaseConfig `toml:"database"`
}

type emailConfig struct {
	ResendAPIKey string `toml:"resend_api_key"`
	From         string `toml:"from"`
}

type authConfig struct {
	Provider          string `toml:"provider"`
	FirebaseProjectID string `toml:"firebase_project_id"`
}

type DatabaseConfig struct {
	Engine      string `toml:"engine"`
	DSNOverride string `toml:"dsn"`
	ProjectID   string `toml:"project_id"`
	DatabaseID  string `toml:"database_id"`
	Host        string `toml:"host"`
	User        string `toml:"user"`
	Password    string `toml:"password"`
	Name        string `toml:"name"`
	Port        int    `toml:"port"`
	SSLMode     string `toml:"ssl_mode"`
	Timezone    string `toml:"timezone"`
}

func (d DatabaseConfig) DSN() string {
	if d.DSNOverride != "" {
		return d.DSNOverride
	}
	if d.Engine == "sqlite" {
		if d.Name == "" {
			return ".ducks-dev.db"
		}
		return d.Name
	}
	return fmt.Sprintf(
		"host=%s user=%s password=%s dbname=%s port=%d sslmode=%s TimeZone=%s",
		d.Host,
		d.User,
		d.Password,
		d.Name,
		d.Port,
		d.SSLMode,
		d.Timezone,
	)
}

type logConfig struct {
	Level logrus.Level `toml:"level"`
}
type jwtConfig struct {
	Secret string   `toml:"secret"`
	Expiry duration `toml:"expiry"`
}

type Certs struct {
	ServerCert           string `toml:"cert"`
	ServerKey            string `toml:"key"`
	CertificateAuthority string `toml:"ca"`
	Hostname             string `toml:"hostname"`
}

type gatewayConfig struct {
	Address        string   `toml:"address"`
	EnableTLS      bool     `toml:"enable_tls"`
	Certs          Certs    `toml:"certs"`
	BackendAddress string   `toml:"backend_address"`
	OpenAPISpecDir string   `toml:"openapi_spec_dir"`
	AllowedOrigins []string `toml:"allowed_origins"`
}

type grpcConfig struct {
	Address   string   `toml:"address"`
	EnableTLS bool     `toml:"enable_tls"`
	Certs     Certs    `toml:"certs"`
	Services  services `toml:"services"`
}

type route struct {
	Method string   `toml:"method"`
	Roles  []string `toml:"roles"`
}

type services struct {
	Auth       []route `toml:"auth"`
	Graph      []route `toml:"graph"`
	Reflection []route `toml:"reflection"`
}

func (c *Config) LoadFromFile(path string) error {
	bytes, err := os.ReadFile(path)
	if err != nil {
		return err
	}

	return c.LoadFromString(bytes)
}

func (c *Config) LoadFromString(bytes []byte) error {
	if _, err := toml.Decode(string(bytes), c); err != nil {
		return err
	}

	return nil
}

func (c *Config) ApplyEnvOverrides() error {
	if port := strings.TrimSpace(os.Getenv("PORT")); port != "" {
		if strings.Contains(port, ":") {
			c.Gateway.Address = port
		} else {
			c.Gateway.Address = ":" + port
		}
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_GRPC_ADDRESS")); v != "" {
		c.GRPC.Address = v
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_GATEWAY_BACKEND_ADDRESS")); v != "" {
		c.Gateway.BackendAddress = v
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_LOG_LEVEL")); v != "" {
		lvl, err := logrus.ParseLevel(v)
		if err != nil {
			return fmt.Errorf("invalid DUCKS_LOG_LEVEL %q: %w", v, err)
		}
		c.Log.Level = lvl
	}
	if v := os.Getenv("DUCKS_JWT_SECRET"); v != "" {
		c.JWT.Secret = v
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_JWT_EXPIRY")); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil {
			return fmt.Errorf("invalid DUCKS_JWT_EXPIRY %q: %w", v, err)
		}
		c.JWT.Expiry.Duration = d
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_AUTH_PROVIDER")); v != "" {
		c.Auth.Provider = strings.ToLower(v)
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_FIREBASE_PROJECT_ID")); v != "" {
		c.Auth.FirebaseProjectID = v
	} else if c.Auth.Provider == "firebase" && c.Auth.FirebaseProjectID == "" {
		if gcp := strings.TrimSpace(os.Getenv("GOOGLE_CLOUD_PROJECT")); gcp != "" {
			c.Auth.FirebaseProjectID = gcp
		}
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_DB_ENGINE")); v != "" {
		c.Database.Engine = strings.ToLower(v)
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_DB_DSN")); v != "" {
		c.Database.DSNOverride = v
	} else if v := strings.TrimSpace(os.Getenv("DATABASE_URL")); v != "" {
		c.Database.DSNOverride = v
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_FIRESTORE_PROJECT_ID")); v != "" {
		c.Database.ProjectID = v
	} else if c.Database.Engine == "firestore" && c.Database.ProjectID == "" {
		if gcp := strings.TrimSpace(os.Getenv("GOOGLE_CLOUD_PROJECT")); gcp != "" {
			c.Database.ProjectID = gcp
		}
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_FIRESTORE_DATABASE_ID")); v != "" {
		c.Database.DatabaseID = v
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_CORS_ALLOWED_ORIGINS")); v != "" {
		parts := strings.Split(v, ",")
		origins := make([]string, 0, len(parts))
		for _, p := range parts {
			if trimmed := strings.TrimSpace(p); trimmed != "" {
				origins = append(origins, trimmed)
			}
		}
		c.Gateway.AllowedOrigins = origins
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_RESEND_API_KEY")); v != "" {
		c.Email.ResendAPIKey = v
	}
	if v := strings.TrimSpace(os.Getenv("DUCKS_EMAIL_FROM")); v != "" {
		c.Email.From = v
	}
	if c.Email.ResendAPIKey != "" && c.Email.From == "" {
		c.Email.From = "Ducks <noreply@mail.ducks.duhruh.dev>"
	}
	return nil
}

func NewConfig(path string) (*Config, error) {
	config := &Config{}

	err := config.LoadFromFile(path)
	if err != nil {
		return nil, err
	}
	if err := config.ApplyEnvOverrides(); err != nil {
		return nil, err
	}
	return config, nil
}
