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
			tok, _ := tt.j.Verify(got)
			if tok.Username != tt.want {
				t.Errorf("JWTManager.Generate() = %v, want %v", got, tt.want)
			}
		})
	}
}
