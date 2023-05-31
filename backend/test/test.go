package test

import (
	"database/sql/driver"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func GraphColumnNames() []string {
	return []string{"uuid", "name", "owner", "published", "graph", "created_at", "updated_at", "deleted_at"}
}

type validArgument struct {
}

func (v validArgument) Match(driver.Value) bool {
	return true
}
func ValidArgument() validArgument {
	return validArgument{}
}

func ConnectionMock(t *testing.T) (*gorm.DB, sqlmock.Sqlmock) {
	con, mock, err := sqlmock.New(sqlmock.QueryMatcherOption(sqlmock.QueryMatcherEqual))
	if err != nil {
		t.Errorf("unabled to get sqlmock: %v", err)
	}

	connection, err := gorm.Open(postgres.New(postgres.Config{
		Conn: con,
	}), &gorm.Config{})
	if err != nil {
		t.Errorf("unabled to get gorm connection: %v", err)
	}

	return connection, mock
}
