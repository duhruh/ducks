package auth

import (
	"context"
	"testing"
	"time"

	"github.com/duhruh/ducks/backend/pkg/crypto"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/sirupsen/logrus"
	"google.golang.org/grpc"
	"google.golang.org/grpc/metadata"
)

func genNewLogger() logrus.FieldLogger {

	return logrus.New().WithField("foo", "bar")
}
func TestAuthInterceptor_Unary(t *testing.T) {
	manager := NewJWTManager("secret", 5*time.Minute)
	token, _ := manager.Generate(models.NewUser("username", "e@mail.com", crypto.NewSaltedPassword("password", 10), "user"))
	tests := []struct {
		name            string
		i               *AuthInterceptor
		info            *grpc.UnaryServerInfo
		handler         grpc.UnaryHandler
		want            interface{}
		wantErr         bool
		callbackContext context.Context
	}{
		{
			name: "no role allowed",
			info: &grpc.UnaryServerInfo{FullMethod: "helloworld"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i:               NewAuthInterceptor(NewJWTManager("secret", 5*time.Minute), genNewLogger(), map[string][]string{}),
			wantErr:         true,
			callbackContext: context.Background(),
		},
		{
			name: "if role is all, allow everyone",
			info: &grpc.UnaryServerInfo{FullMethod: "openendpoint"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(NewJWTManager("secret", 5*time.Minute), genNewLogger(), map[string][]string{
				"openendpoint": {"all"},
			}),
			wantErr:         false,
			want:            1,
			callbackContext: context.Background(),
		},
		{
			name: "no metadata provided in context",
			info: &grpc.UnaryServerInfo{FullMethod: "something"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(NewJWTManager("secret", 5*time.Minute), genNewLogger(), map[string][]string{
				"something": {"user"},
			}),
			wantErr:         true,
			callbackContext: context.Background(),
		},
		{
			name: "no authorization in metadata",
			info: &grpc.UnaryServerInfo{FullMethod: "something"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(NewJWTManager("secret", 5*time.Minute), genNewLogger(), map[string][]string{
				"something": {"user"},
			}),
			wantErr:         true,
			callbackContext: metadata.NewIncomingContext(context.Background(), metadata.MD{}),
		},
		{
			name: "token not valid in metadata",
			info: &grpc.UnaryServerInfo{FullMethod: "something"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(NewJWTManager("secret", 5*time.Minute), genNewLogger(), map[string][]string{
				"something": {"user"},
			}),
			wantErr:         true,
			callbackContext: metadata.NewIncomingContext(context.Background(), metadata.MD{"authorization": {"invalid"}}),
		},
		{
			name: "allows user with correct role",
			info: &grpc.UnaryServerInfo{FullMethod: "something"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(manager, genNewLogger(), map[string][]string{
				"something": {"user"},
			}),
			wantErr: false,
			callbackContext: metadata.NewIncomingContext(context.Background(), metadata.MD{
				"authorization": {token},
			}),
			want: 1,
		},
		{
			name: "user doesn't have correct role",
			info: &grpc.UnaryServerInfo{FullMethod: "something"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(manager, genNewLogger(), map[string][]string{
				"something": {"admin"},
			}),
			wantErr: true,
			callbackContext: metadata.NewIncomingContext(context.Background(), metadata.MD{
				"authorization": {token},
			}),
		},
		{
			name: "empty roles slice returns unauthenticated without panic",
			info: &grpc.UnaryServerInfo{FullMethod: "emptyroles"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(manager, genNewLogger(), map[string][]string{
				"emptyroles": {},
			}),
			wantErr:         true,
			callbackContext: context.Background(),
		},
		{
			name: "allows user with Bearer prefix",
			info: &grpc.UnaryServerInfo{FullMethod: "something"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(manager, genNewLogger(), map[string][]string{
				"something": {"user"},
			}),
			wantErr: false,
			callbackContext: metadata.NewIncomingContext(context.Background(), metadata.MD{
				"authorization": {"Bearer " + token},
			}),
			want: 1,
		},
		{
			name: "allows user with lowercase bearer prefix",
			info: &grpc.UnaryServerInfo{FullMethod: "something"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(manager, genNewLogger(), map[string][]string{
				"something": {"user"},
			}),
			wantErr: false,
			callbackContext: metadata.NewIncomingContext(context.Background(), metadata.MD{
				"authorization": {"bearer " + token},
			}),
			want: 1,
		},
		{
			name: "allows user with uppercase BEARER prefix",
			info: &grpc.UnaryServerInfo{FullMethod: "something"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(manager, genNewLogger(), map[string][]string{
				"something": {"user"},
			}),
			wantErr: false,
			callbackContext: metadata.NewIncomingContext(context.Background(), metadata.MD{
				"authorization": {"BEARER " + token},
			}),
			want: 1,
		},
		{
			name: "rejects Bearer prefix with empty token",
			info: &grpc.UnaryServerInfo{FullMethod: "something"},
			handler: func(ctx context.Context, req interface{}) (interface{}, error) {
				return 1, nil
			},
			i: NewAuthInterceptor(manager, genNewLogger(), map[string][]string{
				"something": {"user"},
			}),
			wantErr: true,
			callbackContext: metadata.NewIncomingContext(context.Background(), metadata.MD{
				"authorization": {"Bearer "},
			}),
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := tt.i.Unary()
			got, err := f(tt.callbackContext, 1, tt.info, tt.handler)
			if (err != nil) != tt.wantErr {
				t.Errorf("AuthInterceptor.Unary() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if got != tt.want {
				t.Errorf("AuthInterceptor.Unary() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestAuthInterceptor_Stream(t *testing.T) {
	manager := NewJWTManager("secret", 5*time.Minute)
	token, _ := manager.Generate(models.NewUser("username", "e@mail.com", crypto.NewSaltedPassword("password", 10), "user"))

	tests := []struct {
		name    string
		i       *AuthInterceptor
		want    grpc.StreamServerInterceptor
		handler grpc.StreamHandler
		ss      grpc.ServerStream
		info    *grpc.StreamServerInfo
		wantErr bool
	}{
		{
			name: "no role allowed",
			ss:   &FakeServerStream{c: context.Background()},
			info: &grpc.StreamServerInfo{FullMethod: "helloworld"},
			handler: func(srv interface{}, stream grpc.ServerStream) error {
				return nil
			},
			i:       NewAuthInterceptor(NewJWTManager("secret", 5*time.Minute), genNewLogger(), map[string][]string{}),
			wantErr: true,
		},
		{
			name: "allows user with correct role",
			info: &grpc.StreamServerInfo{FullMethod: "something"},
			ss: &FakeServerStream{c: metadata.NewIncomingContext(context.Background(), metadata.MD{
				"authorization": {token},
			})},
			handler: func(srv interface{}, stream grpc.ServerStream) error {
				return nil
			},
			i: NewAuthInterceptor(manager, genNewLogger(), map[string][]string{
				"something": {"user"},
			}),
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := tt.i.Stream()
			err := f(1, tt.ss, tt.info, tt.handler)
			if (err != nil) != tt.wantErr {
				t.Errorf("AuthInterceptor.Stream() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
		})
	}
}
