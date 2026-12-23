package graph

import (
	"database/sql/driver"
	"errors"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/google/go-cmp/cmp"
	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestGORMFavoriteRepository_Delete(t *testing.T) {
	type args struct {
		favorite *models.Favorite
	}
	type generator func(t *testing.T, args args) *GORMFavoriteRepository
	tests := []struct {
		name      string
		generator generator
		args      args
		wantErr   bool
	}{
		{
			name: "deletes a favorite",
			generator: func(t *testing.T, args args) *GORMFavoriteRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectBegin()
				mock.ExpectExec("UPDATE \"favorites\" SET \"deleted_at\"=$1 WHERE (\"favorites\".\"user_uuid\",\"favorites\".\"graph_uuid\") IN (($2,$3)) AND \"favorites\".\"deleted_at\" IS NULL").
					WithArgs(validArgument{}, args.favorite.UserUUID, args.favorite.GraphUUID).
					WillReturnResult(sqlmock.NewResult(1, 1))
				mock.ExpectCommit()
				return NewGORMFavoriteRepository(connection)
			},
			args: args{
				favorite: models.NewFavorite(uuid.New(), uuid.New()),
			},
			wantErr: false,
		},
		{
			name: "delete favorite error",
			generator: func(t *testing.T, args args) *GORMFavoriteRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectBegin()
				mock.ExpectExec("UPDATE \"favorites\" SET \"deleted_at\"=$1 WHERE (\"favorites\".\"user_uuid\",\"favorites\".\"graph_uuid\") IN (($2,$3)) AND \"favorites\".\"deleted_at\" IS NULL").
					WithArgs(validArgument{}, args.favorite.UserUUID, args.favorite.GraphUUID).
					WillReturnError(errors.New("no"))
				mock.ExpectCommit()
				return NewGORMFavoriteRepository(connection)
			},
			args: args{
				favorite: models.NewFavorite(uuid.New(), uuid.New()),
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.generator(t, tt.args).Delete(tt.args.favorite); (err != nil) != tt.wantErr {
				t.Errorf("GORMFavoriteRepository.Delete() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

type validArgument struct {
}

func (v validArgument) Match(driver.Value) bool {
	return true
}
func TestGORMFavoriteRepository_Save(t *testing.T) {
	type args struct {
		favorite *models.Favorite
	}
	type generator func(t *testing.T, args args) *GORMFavoriteRepository

	tests := []struct {
		name      string
		generator generator
		args      args
		wantErr   bool
	}{
		{
			name: "saves favorite",
			generator: func(t *testing.T, args args) *GORMFavoriteRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectBegin()
				mock.ExpectExec("UPDATE \"favorites\" SET \"created_at\"=$1,\"updated_at\"=$2,\"deleted_at\"=$3 WHERE \"favorites\".\"deleted_at\" IS NULL AND \"user_uuid\" = $4 AND \"graph_uuid\" = $5").
					WithArgs(args.favorite.CreatedAt, validArgument{}, args.favorite.DeletedAt, args.favorite.UserUUID, args.favorite.GraphUUID).
					WillReturnResult(sqlmock.NewResult(1, 1))
				mock.ExpectCommit()
				return NewGORMFavoriteRepository(connection)
			},
			args: args{
				favorite: &models.Favorite{
					UserUUID:  uuid.New(),
					GraphUUID: uuid.New(),
				},
			},
			wantErr: false,
		},
		{
			name: "save favorite error",
			generator: func(t *testing.T, args args) *GORMFavoriteRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectBegin()
				mock.ExpectExec("UPDATE \"favorites\" SET \"created_at\"=$1,\"updated_at\"=$2,\"deleted_at\"=$3 WHERE \"favorites\".\"deleted_at\" IS NULL AND \"user_uuid\" = $4 AND \"graph_uuid\" = $5").
					WithArgs(args.favorite.CreatedAt, validArgument{}, args.favorite.DeletedAt, args.favorite.UserUUID, args.favorite.GraphUUID).
					WillReturnError(errors.New("no"))
				mock.ExpectCommit()
				return NewGORMFavoriteRepository(connection)
			},
			args: args{
				favorite: &models.Favorite{
					UserUUID:  uuid.New(),
					GraphUUID: uuid.New(),
				},
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.generator(t, tt.args).Save(tt.args.favorite); (err != nil) != tt.wantErr {
				t.Errorf("GORMFavoriteRepository.Save() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

func TestGORMFavoriteRepository_FindByUserIdGraphId(t *testing.T) {
	type args struct {
		userId  uuid.UUID
		graphId uuid.UUID
	}
	type generator func(t *testing.T, args args, want *models.Favorite) *GORMFavoriteRepository

	tests := []struct {
		name      string
		generator generator
		args      args
		want      *models.Favorite
		wantErr   bool
	}{
		{
			name: "finds by userid and graph",
			args: args{
				userId:  uuid.New(),
				graphId: uuid.New(),
			},
			want: &models.Favorite{
				UserUUID:  uuid.New(),
				GraphUUID: uuid.New(),
			},
			wantErr: false,
			generator: func(t *testing.T, args args, want *models.Favorite) *GORMFavoriteRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectQuery("SELECT * FROM \"favorites\" WHERE (\"favorites\".\"user_uuid\" = $1 AND \"favorites\".\"graph_uuid\" = $2) AND \"favorites\".\"deleted_at\" IS NULL ORDER BY \"favorites\".\"user_uuid\" LIMIT $3").
					WithArgs(args.userId, args.graphId, 1).
					WillReturnRows(sqlmock.NewRows(favoritesColumnNames).
						AddRow(
							want.UserUUID,
							want.GraphUUID,
							want.CreatedAt,
							want.UpdatedAt,
							want.DeletedAt,
						))
				return NewGORMFavoriteRepository(connection)
			},
		},
		{
			name: "finds by userid and graph returns error",
			args: args{
				userId:  uuid.New(),
				graphId: uuid.New(),
			},
			wantErr: true,
			generator: func(t *testing.T, args args, want *models.Favorite) *GORMFavoriteRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectQuery("SELECT * FROM \"favorites\" WHERE (\"favorites\".\"user_uuid\" = $1 AND \"favorites\".\"graph_uuid\" = $2) AND \"favorites\".\"deleted_at\" IS NULL ORDER BY \"favorites\".\"user_uuid\" LIMIT $3").
					WithArgs(args.userId, args.graphId, 1).
					WillReturnError(errors.New("no"))
				return NewGORMFavoriteRepository(connection)
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uId := uuid.New()
			gId := uuid.New()
			if tt.want != nil {
				uId = tt.want.UserUUID
				gId = tt.want.GraphUUID
			}
			got, err := tt.generator(t, args{uId, gId}, tt.want).FindByUserIdGraphId(uId, gId)
			if (err != nil) != tt.wantErr {
				t.Errorf("GORMFavoriteRepository.FindByUserIdGraphId() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if !cmp.Equal(got, tt.want) {
				t.Errorf("GORMFavoriteRepository.FindByUserIdGraphId() = %v, want %v", got, tt.want)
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

var favoritesColumnNames = []string{"user_uuid", "graph_uuid", "created_at", "updated_at", "deleted_at"}

// type validArgument struct {
// }

// func (v validArgument) Match(driver.Value) bool {
// 	return true
// }

func TestGORMFavoriteRepository_FindByUserId(t *testing.T) {
	type args struct {
		id uuid.UUID
	}
	type generator func(t *testing.T, args args, want []models.Favorite) *GORMFavoriteRepository
	tests := []struct {
		name      string
		generator generator
		args      args
		want      []models.Favorite
		wantErr   bool
	}{
		{
			name: "returns list of favorites",
			generator: func(t *testing.T, args args, want []models.Favorite) *GORMFavoriteRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectQuery("SELECT * FROM \"favorites\" WHERE \"favorites\".\"user_uuid\" = $1 AND \"favorites\".\"deleted_at\" IS NULL").
					WithArgs(args.id).
					WillReturnRows(sqlmock.NewRows(favoritesColumnNames).
						AddRow(
							want[0].UserUUID,
							want[0].GraphUUID,
							want[0].CreatedAt,
							want[0].UpdatedAt,
							want[0].DeletedAt,
						))
				return NewGORMFavoriteRepository(connection)
			},
			args: args{
				id: uuid.New(),
			},
			want: []models.Favorite{
				{
					UserUUID:  uuid.New(),
					GraphUUID: uuid.New(),
					CreatedAt: time.Now(),
				},
			},
			wantErr: false,
		},
		{
			name: "returns an error",
			generator: func(t *testing.T, args args, want []models.Favorite) *GORMFavoriteRepository {
				connection, mock := testConnectionMock(t)
				mock.ExpectQuery("SELECT * FROM \"favorites\" WHERE \"favorites\".\"user_uuid\" = $1 AND \"favorites\".\"deleted_at\" IS NULL").
					WithArgs(args.id).
					WillReturnError(errors.New("some error"))
				return NewGORMFavoriteRepository(connection)
			},
			args: args{
				id: uuid.New(),
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.generator(t, tt.args, tt.want).FindByUserId(tt.args.id)
			if (err != nil) != tt.wantErr {
				t.Errorf("GORMFavoriteRepository.FindByUserId() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if !cmp.Equal(got, tt.want) {
				t.Errorf("GORMFavoriteRepository.FindByUserId() = %v, want %v", got, tt.want)
			}
		})
	}
}
