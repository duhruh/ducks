package crypto

import (
	"database/sql/driver"
	"encoding/json"
	"errors"
	"fmt"

	"golang.org/x/crypto/bcrypt"
)

type SaltedPassword struct {
	saltSize  int    `json:"-"`
	plainText string `json:"-"`
	Password  string `json:"password"`
	Salt      []byte `json:"salt,omitempty"`
}

func NewSaltedPassword(plainText string, saltSize int) *SaltedPassword {
	return &SaltedPassword{
		saltSize:  saltSize,
		plainText: plainText,
	}
}

func (p *SaltedPassword) Encrypt() error {
	// bcrypt generates and embeds its own random salt; do not append a manual salt.
	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(p.plainText), bcrypt.DefaultCost)
	if err != nil {
		return err
	}

	p.Password = string(hashedPassword)
	p.Salt = nil

	return nil
}

func (p *SaltedPassword) Equal(password string) bool {
	if p.Password == "" {
		return false
	}
	err := bcrypt.CompareHashAndPassword([]byte(p.Password), []byte(password))
	return err == nil
}

// Scan implements the sql.Scanner interface.
func (p *SaltedPassword) Scan(value interface{}) error {
	switch v := value.(type) {
	case []byte:
		return json.Unmarshal(v, p)
	case string:
		return json.Unmarshal([]byte(v), p)
	default:
		return errors.New(fmt.Sprint("Failed to unmarshal JSONB value:", value))
	}
}

// Value implements the driver.Valuer interface.
func (p *SaltedPassword) Value() (driver.Value, error) {
	return json.Marshal(p)
}
