package server

import (
	"reflect"
	"testing"

	"github.com/duhruh/ducks/backend/pkg/config"
)

func TestAccessibleRolesFromConfig(t *testing.T) {
	cfg := &config.Config{}
	tomlData := []byte(`
[[grpc.services.auth]]
method = "LoginUser"
roles = ["all"]

[[grpc.services.auth]]
method = "DeleteUser"
roles = ["user"]

[[grpc.services.graph]]
method = "ListGraphs"
roles = ["user"]

[[grpc.services.reflection]]
method = "ServerReflectionInfo"
roles = ["all"]
`)
	if err := cfg.LoadFromString(tomlData); err != nil {
		t.Fatalf("LoadFromString() error = %v", err)
	}

	got := accessibleRolesFromConfig(cfg)
	want := map[string][]string{
		"/backend.proto.v1.auth.Auth/LoginUser":                       {"all"},
		"/backend.proto.v1.auth.Auth/DeleteUser":                      {"user"},
		"/backend.proto.v1.graph.Graph/ListGraphs":                    {"user"},
		"/grpc.reflection.v1alpha.ServerReflection/ServerReflectionInfo": {"all"},
		"/grpc.reflection.v1.ServerReflection/ServerReflectionInfo":      {"all"},
	}

	if !reflect.DeepEqual(got, want) {
		t.Errorf("accessibleRolesFromConfig() =\n%#v\nwant:\n%#v", got, want)
	}
}
