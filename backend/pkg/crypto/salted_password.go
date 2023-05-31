package crypto

import (
	"crypto/rand"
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
	Salt      []byte `json:"salt"`
}

func NewSaltedPassword(plainText string, saltSize int) *SaltedPassword {
	return &SaltedPassword{
		saltSize:  saltSize,
		plainText: plainText,
	}
}

func (p *SaltedPassword) Encrypt() error {
	var passwordBytes = []byte(p.plainText)

	if err := p.generateSalt(); err != nil {
		return err
	}

	passwordBytes = append(passwordBytes, p.Salt...)

	hashedPassword, err := bcrypt.GenerateFromPassword(passwordBytes, bcrypt.DefaultCost)

	if err != nil {
		return err
	}

	p.Password = string(hashedPassword)

	return nil
}

func (p *SaltedPassword) generateSalt() error {
	var salt = make([]byte, p.saltSize)

	_, err := rand.Read(salt[:])

	if err != nil {
		return err
	}

	p.Salt = salt

	return nil
}

func (p *SaltedPassword) Equal(password string) bool {
	passwordBytes := []byte(password)
	passwordBytes = append(passwordBytes, p.Salt...)
	err := bcrypt.CompareHashAndPassword([]byte(p.Password), passwordBytes)
	return err == nil
}

// Scan implements the sql.Scanner interface
func (p *SaltedPassword) Scan(value interface{}) error {
	bytes, ok := value.([]byte)
	if !ok {
		return errors.New(fmt.Sprint("Failed to unmarshal JSONB value:", value))
	}

	return json.Unmarshal(bytes, p)
}
func (p *SaltedPassword) Value() (driver.Value, error) {
	return json.Marshal(p)
}
