package db

import (
	"database/sql"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/duhruh/ducks/backend/pkg/models"
)

func expectTables(mock sqlmock.Sqlmock) {
	mock.ExpectQuery(`SELECT count\(\*\) FROM information_schema\.tables WHERE table_schema = CURRENT_SCHEMA\(\) AND table_name = \$1 AND table_type = \$2`).WithArgs("users", "BASE TABLE").WillReturnRows(sqlmock.NewRows([]string{}))
	mock.ExpectExec(`CREATE TABLE "users" \("uuid" uuid,"username" text,"email" text,"photo_url" text,"password" bytea,"role" text,"created_at" timestamptz,"updated_at" timestamptz,"deleted_at" timestamptz,PRIMARY KEY \("uuid"\)\)`).WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectExec(`CREATE INDEX IF NOT EXISTS "idx_users_deleted_at" ON "users" \("deleted_at"\)`).WillReturnResult(sqlmock.NewResult(1, 1))

	mock.ExpectQuery(`SELECT count\(\*\) FROM information_schema\.tables WHERE table_schema = CURRENT_SCHEMA\(\) AND table_name = \$1 AND table_type = \$2`).WithArgs("graphs", "BASE TABLE").WillReturnRows(sqlmock.NewRows([]string{}))
	mock.ExpectExec(`CREATE TABLE "graphs" \("uuid" uuid,"name" text,"owner" uuid,"published" boolean,"description" text,"tags" text,"favorite_count" integer,"graph" bytea,"created_at" timestamptz,"updated_at" timestamptz,"deleted_at" timestamptz,PRIMARY KEY \("uuid"\),CONSTRAINT "fk_users_graphs" FOREIGN KEY \("owner"\) REFERENCES "users"\("uuid"\)\)`).WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectExec(`CREATE INDEX IF NOT EXISTS "idx_graphs_deleted_at" ON "graphs" \("deleted_at"\)`).WillReturnResult(sqlmock.NewResult(1, 1))

	mock.ExpectQuery(`SELECT count\(\*\) FROM information_schema\.tables WHERE table_schema = CURRENT_SCHEMA\(\) AND table_name = \$1 AND table_type = \$2`).WithArgs("favorites", "BASE TABLE").WillReturnRows(sqlmock.NewRows([]string{}))

	prefix := `CREATE TABLE "favorites" \("user_uuid" uuid,"graph_uuid" uuid,"created_at" timestamptz,"updated_at" timestamptz,"deleted_at" timestamptz,PRIMARY KEY \("user_uuid","graph_uuid"\),CONSTRAINT `
	firstOrder := `"fk_favorites_graph" FOREIGN KEY \("graph_uuid"\) REFERENCES "graphs"\("uuid"\),CONSTRAINT "fk_favorites_user" FOREIGN KEY \("user_uuid"\) REFERENCES "users"\("uuid"\)\)`
	secondOrder := `"fk_favorites_user" FOREIGN KEY \("user_uuid"\) REFERENCES "users"\("uuid"\),CONSTRAINT "fk_favorites_graph" FOREIGN KEY \("graph_uuid"\) REFERENCES "graphs"\("uuid"\)\)`
	completeQuery := prefix + "(" + firstOrder + "|" + secondOrder + ")"
	mock.ExpectExec(completeQuery).WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectExec(`CREATE INDEX IF NOT EXISTS "idx_favorites_deleted_at" ON "favorites" \("deleted_at"\)`).WillReturnResult(sqlmock.NewResult(1, 1))

}

func TestConnection(t *testing.T) {
	db, mock, err := sqlmock.New(sqlmock.QueryMatcherOption(sqlmock.QueryMatcherRegexp))

	if err != nil {
		t.Fatalf("an error '%s' was not expected when opening a stub database connection", err)
	}
	type args struct {
		engine string
		conn   *sql.DB
	}
	tests := []struct {
		name           string
		args           args
		wantConnection bool
		wantErr        bool
		withTables     bool
	}{
		{
			name: "a valid connection is returned",
			args: args{
				engine: "postgres",
				conn:   db,
			},
			withTables:     true,
			wantConnection: true,
		},
		{
			name: "invalid engine",
			args: args{
				engine: "poop",
				conn:   db,
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if tt.withTables {
				expectTables(mock)
			}
			got, err := Connection(tt.args.engine, tt.args.conn)
			if (err != nil) != tt.wantErr {
				t.Errorf("Connection() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			if tt.wantConnection && got == nil {
				t.Error("Connection() = nil, want a valid connection")
			}
		})
	}
}

func TestOpenSQLite(t *testing.T) {
	conn, err := OpenSQLite(":memory:")
	if err != nil {
		t.Fatalf("OpenSQLite() failed: %v", err)
	}

	user := models.NewUser("dev_duck", "dev@ducks.audio", nil, models.UserRole)
	if err := conn.Create(user).Error; err != nil {
		t.Fatalf("failed to insert user into sqlite: %v", err)
	}

	graph := models.NewGraph("Test Chain", user.UUID, nil)
	graph.Published = true
	if err := conn.Create(graph).Error; err != nil {
		t.Fatalf("failed to insert graph into sqlite: %v", err)
	}

	fav := &models.Favorite{UserUUID: user.UUID, GraphUUID: graph.UUID}
	if err := conn.Create(fav).Error; err != nil {
		t.Fatalf("failed to insert favorite into sqlite: %v", err)
	}

	var count int64
	if err := conn.Model(&models.Graph{}).Where("owner = ? AND published = ?", user.UUID, true).Count(&count).Error; err != nil {
		t.Fatalf("failed to query graphs: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected 1 graph, got %d", count)
	}
}
