package crypto

import (
	"testing"
)

func TestSaltedPassword_Encrypt(t *testing.T) {
	tests := []struct {
		name    string
		p       *SaltedPassword
		wantErr bool
	}{
		{
			name:    "encrypts password",
			p:       NewSaltedPassword("hello", 2),
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.p.Encrypt(); (err != nil) != tt.wantErr {
				t.Errorf("SaltedPassword.Encrypt() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

func TestSaltedPassword_Equal(t *testing.T) {
	type args struct {
		password string
	}
	tests := []struct {
		name        string
		p           *SaltedPassword
		args        args
		want        bool
		callEncrypt bool
	}{
		{
			name:        "passwords are equal",
			p:           NewSaltedPassword("hello", 10),
			args:        args{password: "hello"},
			want:        true,
			callEncrypt: true,
		},
		{
			name:        "passwords are not equal",
			p:           NewSaltedPassword("hello", 10),
			args:        args{password: "hi"},
			want:        false,
			callEncrypt: true,
		},
		{
			name:        "passwords wont be equal if encrypt is never called",
			p:           NewSaltedPassword("hello", 10),
			args:        args{password: "hello"},
			want:        false,
			callEncrypt: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if tt.callEncrypt {
				tt.p.Encrypt()
			}
			if got := tt.p.Equal(tt.args.password); got != tt.want {
				t.Errorf("SaltedPassword.Equal() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestSaltedPassword_Value_Scan(t *testing.T) {
	tests := []struct {
		name string
		p    *SaltedPassword
	}{
		{
			name: "returns a json representation of the password",
			p:    NewSaltedPassword("hello", 10),
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.p.Encrypt()
			got, _ := tt.p.Value()

			p := &SaltedPassword{}
			p.Scan(got)

			if tt.p.Password != p.Password {
				t.Errorf("SaltedPassword.Value() = %v, want %v", p.Password, tt.p.Password)
			}
		})
	}
}
