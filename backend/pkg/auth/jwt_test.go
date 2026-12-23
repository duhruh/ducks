package auth

import (
	"testing"
	"time"

	"github.com/duhruh/ducks/backend/pkg/crypto"
	"github.com/duhruh/ducks/backend/pkg/models"
)

func TestJWTManager_Generate(t *testing.T) {
	type args struct {
		user *models.User
	}
	tests := []struct {
		name    string
		j       JWTManager
		args    args
		want    string
		wantErr bool
	}{
		{
			name: "generates a valid token",
			j:    NewJWTManager("secret", 5*time.Minute),
			args: args{user: models.NewUser("username", "e@mail.com", crypto.NewSaltedPassword("password", 10), "user")},
			want: "username",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.j.Generate(tt.args.user)
			if (err != nil) != tt.wantErr {
				t.Errorf("JWTManager.Generate() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			tok, err := tt.j.Verify(got)
			if err != nil {
				t.Errorf("JWTManager.Verify() unexpected error = %v", err)
				return
			}
			if tok.Username != tt.want {
				t.Errorf("JWTManager.Generate() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestJWTManager_VerifyInvalid(t *testing.T) {
	user := models.NewUser("username", "e@mail.com", crypto.NewSaltedPassword("password", 10), "user")

	j := NewJWTManager("secret", 5*time.Minute)
	token, err := j.Generate(user)
	if err != nil {
		t.Fatalf("Generate() error = %v", err)
	}

	wrongSecret := NewJWTManager("other-secret", 5*time.Minute)
	if _, err := wrongSecret.Verify(token); err == nil {
		t.Error("Verify() with wrong secret expected error, got nil")
	}

	expired := NewJWTManager("secret", -1*time.Minute)
	expiredToken, err := expired.Generate(user)
	if err != nil {
		t.Fatalf("Generate() expired error = %v", err)
	}
	if _, err := j.Verify(expiredToken); err == nil {
		t.Error("Verify() with expired token expected error, got nil")
	}
}
