package config

import (
	"fmt"
	"os"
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
	Log      logConfig      `toml:"log"`
	Database DatabaseConfig `toml:"database"`
}

type DatabaseConfig struct {
	Engine      string `toml:"engine"`
	DSNOverride string `toml:"dsn"`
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
	Address        string `toml:"address"`
	EnableTLS      bool   `toml:"enable_tls"`
	Certs          Certs  `toml:"certs"`
	BackendAddress string `toml:"backend_address"`
	OpenAPISpecDir string `toml:"openapi_spec_dir"`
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

func NewConfig(path string) (*Config, error) {
	config := &Config{}

	err := config.LoadFromFile(path)

	if err != nil {
		return nil, err
	}
	return config, nil
}
