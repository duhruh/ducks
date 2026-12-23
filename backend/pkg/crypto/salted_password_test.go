package crypto

import (
	"strings"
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
		{
			name:    "encrypts 72-byte password without manual salt overflow",
			p:       NewSaltedPassword(strings.Repeat("a", 72), 16),
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.p.Encrypt(); (err != nil) != tt.wantErr {
				t.Errorf("SaltedPassword.Encrypt() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if !tt.wantErr {
				if tt.p.Password == "" {
					t.Error("SaltedPassword.Encrypt() left Password empty")
				}
				if len(tt.p.Salt) != 0 {
					t.Errorf("SaltedPassword.Encrypt() expected no manual Salt, got %d bytes", len(tt.p.Salt))
				}
			}
		})
	}
}

func TestSaltedPassword_Equal(t *testing.T) {
	longPassword := strings.Repeat("b", 72)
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
			name:        "72-byte passwords are equal",
			p:           NewSaltedPassword(longPassword, 16),
			args:        args{password: longPassword},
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
				if err := tt.p.Encrypt(); err != nil {
					t.Fatalf("SaltedPassword.Encrypt() error = %v", err)
				}
			}
			if got := tt.p.Equal(tt.args.password); got != tt.want {
				t.Errorf("SaltedPassword.Equal() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestSaltedPassword_Value_Scan(t *testing.T) {
	orig := NewSaltedPassword("hello", 10)
	if err := orig.Encrypt(); err != nil {
		t.Fatalf("Encrypt() error = %v", err)
	}
	got, err := orig.Value()
	if err != nil {
		t.Fatalf("Value() error = %v", err)
	}

	fromBytes := &SaltedPassword{}
	if err := fromBytes.Scan(got); err != nil {
		t.Fatalf("Scan([]byte) error = %v", err)
	}
	if orig.Password != fromBytes.Password {
		t.Errorf("Scan([]byte) = %v, want %v", fromBytes.Password, orig.Password)
	}
	if !fromBytes.Equal("hello") {
		t.Error("Scan([]byte) password failed Equal check")
	}

	fromString := &SaltedPassword{}
	if err := fromString.Scan(string(got.([]byte))); err != nil {
		t.Fatalf("Scan(string) error = %v", err)
	}
	if orig.Password != fromString.Password {
		t.Errorf("Scan(string) = %v, want %v", fromString.Password, orig.Password)
	}
	if err := (&SaltedPassword{}).Scan(12345); err == nil {
		t.Error("Scan(int) expected error, got nil")
	}
}
