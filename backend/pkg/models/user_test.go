package models

import (
	"testing"

	"github.com/duhruh/ducks/backend/pkg/crypto"
	as "github.com/duhruh/ducks/backend/proto/v1/auth"
	"gorm.io/gorm"
)

func TestUser_BeforeCreate(t *testing.T) {
	type args struct {
		tx *gorm.DB
	}
	tests := []struct {
		name    string
		u       *User
		args    args
		wantErr bool
	}{
		{
			name: "generates a user with a uuid",
			u:    NewUser("username", "email", crypto.NewSaltedPassword("hello", 10), "user"),
			args: args{
				tx: nil,
			},
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.u.BeforeCreate(tt.args.tx); (err != nil) != tt.wantErr {
				t.Errorf("User.BeforeCreate() error = %v, wantErr %v", err, tt.wantErr)
			}
			if tt.u.UUID.String() == "" {
				t.Errorf("User.BeforeCreate() = %v, user to have UUID", tt.u)
			}
		})
	}
}

func TestUser_Proto(t *testing.T) {
	tests := []struct {
		name    string
		u       *User
		want    *as.User
		wantErr bool
	}{
		{
			name: "should generate user proto",
			u:    NewUser("username", "email", crypto.NewSaltedPassword("hello", 10), "user"),
			want: &as.User{
				Email:    "email",
				Username: "username",
				Role:     "user",
			},
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.u.Proto()
			if (err != nil) != tt.wantErr {
				t.Errorf("User.Proto() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if got.Username != tt.want.Username {
				t.Errorf("User.Proto() = %v, want %v", got, tt.want)
			}
		})
	}
}
