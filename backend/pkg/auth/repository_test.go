package auth

import (
	"database/sql/driver"
	"errors"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/brianvoe/gofakeit/v6"
	"github.com/duhruh/ducks/backend/pkg/crypto"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/go-cmp/cmp"
	"github.com/google/go-cmp/cmp/cmpopts"
	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestGORMUserRepository_Delete(t *testing.T) {
	type args struct {
		user *models.User
	}
	type generator func(t *testing.T, args args) *GORMUserRepository
	tests := []struct {
		name      string
		args      args
		wantErr   bool
		generator generator
	}{
		{
			name: "delete successfullly",
			args: args{
				user: randomUser(),
			},
			generator: func(t *testing.T, args args) *GORMUserRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectBegin()
				mock.ExpectExec("UPDATE \"users\" SET \"deleted_at\"=$1 WHERE \"users\".\"uuid\" = $2 AND \"users\".\"deleted_at\" IS NULL").
					WithArgs(validArgument{}, args.user.UUID).
					WillReturnResult(sqlmock.NewResult(1, 1))
				mock.ExpectCommit()
				return NewGORMUserRepository(connection)
			},
			wantErr: false,
		},
		{
			name: "delete error",
			args: args{
				user: randomUser(),
			},
			generator: func(t *testing.T, args args) *GORMUserRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectBegin()
				mock.ExpectExec("UPDATE \"users\" SET \"deleted_at\"=$1 WHERE \"users\".\"uuid\" = $2 AND \"users\".\"deleted_at\" IS NULL").
					WithArgs(validArgument{}, args.user.UUID).
					WillReturnError(errors.New("no"))
				mock.ExpectCommit()
				return NewGORMUserRepository(connection)
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.generator(t, tt.args).Delete(tt.args.user); (err != nil) != tt.wantErr {
				t.Errorf("GORMUserRepository.Delete() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

type validArgument struct {
}

func (v validArgument) Match(driver.Value) bool {
	return true
}

func expectUserSave(mock sqlmock.Sqlmock) *sqlmock.ExpectedExec {
	return mock.ExpectExec("UPDATE \"users\" SET \"username\"=$1,\"email\"=$2,\"photo_url\"=$3,\"password\"=$4,\"role\"=$5,\"created_at\"=$6,\"updated_at\"=$7,\"deleted_at\"=$8 WHERE \"users\".\"deleted_at\" IS NULL AND \"uuid\" = $9")
}

func TestGORMUserRepository_Save(t *testing.T) {
	type args struct {
		user *models.User
	}
	type generator func(t *testing.T, args args) *GORMUserRepository
	tests := []struct {
		name      string
		ur        *GORMUserRepository
		args      args
		wantErr   bool
		generator generator
	}{
		{
			name: "saves successfullly",
			args: args{
				user: randomUser(),
			},
			generator: func(t *testing.T, args args) *GORMUserRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectBegin()
				expectUserSave(mock).
					WithArgs(args.user.Username,
						args.user.Email,
						args.user.PhotoURL,
						args.user.Password,
						args.user.Role,
						args.user.CreatedAt,
						validArgument{},
						args.user.DeletedAt,
						args.user.UUID,
					).WillReturnResult(sqlmock.NewResult(1, 1))
				mock.ExpectCommit()

				return NewGORMUserRepository(connection)
			},
		},

		{
			name: "save error",
			args: args{
				user: randomUser(),
			},
			wantErr: true,
			generator: func(t *testing.T, args args) *GORMUserRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectBegin()
				expectUserSave(mock).
					WithArgs(args.user.Username,
						args.user.Email,
						args.user.PhotoURL,
						args.user.Password,
						args.user.Role,
						args.user.CreatedAt,
						validArgument{},
						args.user.DeletedAt,
						args.user.UUID,
					).WillReturnError(errors.New("no"))
				mock.ExpectCommit()

				return NewGORMUserRepository(connection)
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.generator(t, tt.args).Save(tt.args.user); (err != nil) != tt.wantErr {
				t.Errorf("GORMUserRepository.Save() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

func testConnectionMock(t *testing.T) (*gorm.DB, sqlmock.Sqlmock) {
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

func expectUserFind(mock sqlmock.Sqlmock) *sqlmock.ExpectedQuery {
	return mock.ExpectQuery("SELECT * FROM \"users\" WHERE \"users\".\"uuid\" = $1 AND \"users\".\"deleted_at\" IS NULL ORDER BY \"users\".\"uuid\" LIMIT $2")
}

var userTableColumnNames = []string{"uuid", "username", "email", "password", "role"}

func TestGORMUserRepository_Find(t *testing.T) {
	type generator func(t *testing.T, user *models.User, id uuid.UUID) *GORMUserRepository
	tests := []struct {
		name      string
		want      *models.User
		wantErr   bool
		generator generator
	}{
		{
			name: "finds successfullly",
			want: randomUser(),
			generator: func(t *testing.T, user *models.User, id uuid.UUID) *GORMUserRepository {
				connection, mock := testConnectionMock(t)

				expectUserFind(mock).
					WithArgs(id.String(), 1).
					WillReturnRows(sqlmock.NewRows(userTableColumnNames).
						AddRow(id.String(), user.Username, user.Email, user.Password, user.Role))
				return NewGORMUserRepository(connection)
			},
		},
		{
			name:    "finds returns error",
			wantErr: true,
			generator: func(t *testing.T, user *models.User, id uuid.UUID) *GORMUserRepository {
				connection, mock := testConnectionMock(t)

				expectUserFind(mock).
					WithArgs(id.String(), 1).
					WillReturnRows(sqlmock.NewRows([]string{}))
				return NewGORMUserRepository(connection)
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			u := uuid.New()
			if tt.want != nil {
				u = tt.want.UUID
			}
			got, err := tt.generator(t, tt.want, u).Find(u)
			if (err != nil) != tt.wantErr {
				t.Errorf("GORMUserRepository.Find() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				cmpopts.IgnoreFields(crypto.SaltedPassword{}, "saltSize"),
				cmpopts.IgnoreFields(crypto.SaltedPassword{}, "plainText"),
			}
			if tt.want != nil && !cmp.Equal(got, tt.want, options...) {
				t.Errorf("GORMUserRepository.Find() = %v, want %v", got, tt.want)
			}
		})
	}
}

func expectUserSelectQuery(mock sqlmock.Sqlmock) *sqlmock.ExpectedQuery {
	return mock.ExpectQuery("SELECT * FROM \"users\" WHERE email = $1 AND \"users\".\"deleted_at\" IS NULL ORDER BY \"users\".\"uuid\" LIMIT $2")
}
func expectUserSelectQueryWithoutDeleted(mock sqlmock.Sqlmock) *sqlmock.ExpectedQuery {
	return mock.ExpectQuery("SELECT * FROM \"users\" WHERE email = $1 ORDER BY \"users\".\"uuid\" LIMIT $2")
}

type repoGenerator func(t *testing.T, user *models.User) *GORMUserRepository

func randomUser() *models.User {
	pass := crypto.NewSaltedPassword(gofakeit.Word(), 10)
	pass.Encrypt()
	return &models.User{
		UUID:     uuid.New(),
		Username: gofakeit.Username(),
		Email:    gofakeit.Email(),
		Password: pass,
		Role:     "user",
	}
}
func TestGORMUserRepository_FindByEmail(t *testing.T) {
	type args struct {
		deleted bool
	}
	tests := []struct {
		name      string
		args      args
		wantErr   bool
		generator repoGenerator
		wantUser  bool
	}{
		{
			name: "no record found",
			args: args{
				deleted: false,
			},
			wantErr: true,
			generator: func(t *testing.T, user *models.User) *GORMUserRepository {
				connection, mock := testConnectionMock(t)

				expectUserSelectQuery(mock).
					WithArgs(user.Email, 1).
					WillReturnRows(sqlmock.NewRows([]string{}))

				return NewGORMUserRepository(connection)
			},
		},
		{
			name: "returns user",
			args: args{
				deleted: false,
			},
			wantUser: true,
			generator: func(t *testing.T, user *models.User) *GORMUserRepository {
				connection, mock := testConnectionMock(t)

				jsonb, _ := user.Password.Value()

				expectUserSelectQuery(mock).
					WithArgs(user.Email, 1).
					WillReturnRows(sqlmock.NewRows([]string{"uuid", "username", "email", "password", "role"}).
						AddRow(user.UUID.String(), user.Username, user.Email, jsonb, user.Role))

				return NewGORMUserRepository(connection)
			},
		},
		{
			name: "returns deleted user",
			args: args{
				deleted: true,
			},
			wantUser: true,
			generator: func(t *testing.T, user *models.User) *GORMUserRepository {
				connection, mock := testConnectionMock(t)

				jsonb, _ := user.Password.Value()

				expectUserSelectQueryWithoutDeleted(mock).
					WithArgs(user.Email, 1).
					WillReturnRows(sqlmock.NewRows([]string{"uuid", "username", "email", "password", "role"}).
						AddRow(user.UUID.String(), user.Username, user.Email, jsonb, user.Role))

				return NewGORMUserRepository(connection)
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			user := randomUser()
			got, err := tt.generator(t, user).FindByEmail(user.Email, tt.args.deleted)
			if (err != nil) != tt.wantErr {
				t.Errorf("GORMUserRepository.FindByEmail() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				cmpopts.IgnoreFields(crypto.SaltedPassword{}, "saltSize"),
				cmpopts.IgnoreFields(crypto.SaltedPassword{}, "plainText"),
			}
			if tt.wantUser && !cmp.Equal(got, user, options...) {
				t.Errorf("GORMUserRepository.FindByEmail() = %v, want %v", got, user)
			}
		})
	}
}
