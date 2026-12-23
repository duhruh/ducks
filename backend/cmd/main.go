package main

import (
	"database/sql"
	"flag"
	"net"
	"os"
	"sync"

	"github.com/duhruh/ducks/backend/pkg"
	"github.com/duhruh/ducks/backend/pkg/auth"
	"github.com/duhruh/ducks/backend/pkg/config"
	"github.com/duhruh/ducks/backend/pkg/db"
	"github.com/duhruh/ducks/backend/pkg/graph"
	"github.com/duhruh/ducks/backend/pkg/server"

	log "github.com/sirupsen/logrus"

	_ "github.com/jackc/pgx/v5/stdlib"
)

const (
	defaultConfigPath = "ducks.toml"
)

var (
	configFile = flag.String("config", defaultConfigPath, "toml file to load")
	help       = flag.Bool("help", false, "prints the help information")
	version    = flag.Bool("version", false, "prints the version information")
)

func init() {
	log.SetOutput(os.Stdout)
}

func main() {
	flag.Parse()

	appConfig, err := config.NewConfig(*configFile)
	if err != nil {
		log.Panicf("couldn't load application config: %v", err)
	}

	log.SetLevel(appConfig.Log.Level)
	defaultLogger := pkg.WithBuildInfo(log.StandardLogger())

	if pkg.Info(appConfig, defaultLogger, *help, *version) {
		return
	}

	driverName := appConfig.Database.Engine
	if driverName == "postgres" {
		driverName = "pgx"
	}

	conn, err := sql.Open(driverName, appConfig.Database.DSN())
	if err != nil {
		defaultLogger.Panicf("couldn't open sql connection: %v", err)
	}

	connection, err := db.Connection(appConfig.Database.Engine, conn)
	if err != nil {
		defaultLogger.Panicf("couldn't create gorm connection: %v", err)
	}

	userRepository := auth.NewGORMUserRepository(connection)
	jwtManager := auth.NewJWTManager(appConfig.JWT.Secret, appConfig.JWT.Expiry.Duration)

	authServer := auth.NewServer(userRepository, jwtManager)

	graphRepository := graph.NewGORMGraphRepository(connection)
	favoriteRepository := graph.NewGORMFavoriteRepository(connection)

	graphServer := graph.NewServer(graphRepository, favoriteRepository)

	var wg sync.WaitGroup

	grpcListener, err := net.Listen("tcp", appConfig.GRPC.Address)
	if err != nil {
		defaultLogger.Panicf("couldn't create grpc tcp listener: %v", err)
	}

	httpListener, err := net.Listen("tcp", appConfig.Gateway.Address)
	if err != nil {
		defaultLogger.Panicf("couldn't create http tcp listener: %v", err)
	}

	servers := []server.WaitGroupServerGenerator{
		server.GenerateGRPCWaitGroup(appConfig, defaultLogger.WithFields(log.Fields{"transport": "GRPC"}), grpcListener, authServer, graphServer, jwtManager),
		server.GenerateHTTPWaitGroup(appConfig, defaultLogger.WithFields(log.Fields{"transport": "HTTP"}), httpListener, appConfig.Gateway.BackendAddress),
	}

	for _, serverWg := range servers {
		wg.Add(1)
		go serverWg(&wg)
	}

	wg.Wait()
}
