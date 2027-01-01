package main

import (
	"context"
	"database/sql"
	"flag"
	"net"
	"os"
	"sync"

	"github.com/duhruh/ducks/backend/pkg"
	"github.com/duhruh/ducks/backend/pkg/auth"
	"github.com/duhruh/ducks/backend/pkg/config"
	"github.com/duhruh/ducks/backend/pkg/db"
	"github.com/duhruh/ducks/backend/pkg/email"
	"github.com/duhruh/ducks/backend/pkg/graph"
	"github.com/duhruh/ducks/backend/pkg/prefs"
	"github.com/duhruh/ducks/backend/pkg/server"

	log "github.com/sirupsen/logrus"

	_ "github.com/jackc/pgx/v5/stdlib"
)

const (
	defaultConfigPath = "ducks.toml"
)

var (
	configFile = flag.String("config", defaultConfigPath, "toml file to load")
	seed       = flag.Bool("seed", false, "seed local dev user and starter graphs when missing")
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

	var (
		userRepository     auth.UserRepository
		graphRepository    graph.GraphRepository
		favoriteRepository graph.FavoriteRepository
		prefsStore         prefs.Store
	)

	switch appConfig.Database.Engine {
	case "firestore":
		defaultLogger.Infof("Opening firestore database: project=%s database=%s", appConfig.Database.ProjectID, appConfig.Database.DatabaseID)
		fsClient, fsErr := db.OpenFirestore(context.Background(), appConfig.Database.ProjectID, appConfig.Database.DatabaseID)
		if fsErr != nil {
			defaultLogger.Panicf("couldn't open firestore connection: %v", fsErr)
		}
		defer fsClient.Close()

		userRepository = auth.NewFirestoreUserRepository(fsClient)
		graphRepository = graph.NewFirestoreGraphRepository(fsClient)
		favoriteRepository = graph.NewFirestoreFavoriteRepository(fsClient)
		prefsStore = prefs.NewFirestoreStore(fsClient)
	case "sqlite":
		defaultLogger.Infof("Opening sqlite database: %s", appConfig.Database.DSN())
		connection, err := db.OpenSQLite(appConfig.Database.DSN())
		if err != nil {
			defaultLogger.Panicf("couldn't open sqlite connection: %v", err)
		}
		userRepository = auth.NewGORMUserRepository(connection)
		graphRepository = graph.NewGORMGraphRepository(connection)
		favoriteRepository = graph.NewGORMFavoriteRepository(connection)
		prefsStore = prefs.NewMemoryStore()
	default:
		driverName := appConfig.Database.Engine
		if driverName == "postgres" {
			driverName = "pgx"
		}

		conn, openErr := sql.Open(driverName, appConfig.Database.DSN())
		if openErr != nil {
			defaultLogger.Panicf("couldn't open sql connection: %v", openErr)
		}

		connection, connErr := db.Connection(appConfig.Database.Engine, conn)
		if connErr != nil {
			defaultLogger.Panicf("couldn't create gorm connection: %v", connErr)
		}
		userRepository = auth.NewGORMUserRepository(connection)
		graphRepository = graph.NewGORMGraphRepository(connection)
		favoriteRepository = graph.NewGORMFavoriteRepository(connection)
		prefsStore = prefs.NewMemoryStore()
	}

	var (
		tokenVerifier auth.TokenVerifier
		jwtManager    auth.JWTManager
		firebaseMode  bool
	)
	if appConfig.Auth.Provider == "firebase" {
		defaultLogger.Infof("Using Firebase Authentication token verifier: project=%s", appConfig.Auth.FirebaseProjectID)
		tokenVerifier = auth.NewFirebaseTokenVerifier(appConfig.Auth.FirebaseProjectID)
		firebaseMode = true
	} else {
		jwtManager = auth.NewJWTManager(appConfig.JWT.Secret, appConfig.JWT.Expiry.Duration)
		tokenVerifier = jwtManager
	}

	authServer := auth.NewServerWithOptions(userRepository, jwtManager, firebaseMode)

	if *seed {
		if err := seedDevData(defaultLogger, userRepository, graphRepository); err != nil {
			defaultLogger.Panicf("couldn't seed dev data: %v", err)
		}
	}

	graphServer := graph.NewServerWithUsers(graphRepository, favoriteRepository, userRepository)

	var wg sync.WaitGroup

	grpcListener, err := net.Listen("tcp", appConfig.GRPC.Address)
	if err != nil {
		defaultLogger.Panicf("couldn't create grpc tcp listener: %v", err)
	}

	httpListener, err := net.Listen("tcp", appConfig.Gateway.Address)
	if err != nil {
		defaultLogger.Panicf("couldn't create http tcp listener: %v", err)
	}

	var emailService *email.Service
	if firebaseMode && appConfig.Email.ResendAPIKey != "" {
		oobGen, oobErr := email.NewIdentityToolkitLinkGenerator(context.Background(), appConfig.Auth.FirebaseProjectID)
		if oobErr != nil {
			defaultLogger.WithError(oobErr).Error("Failed to initialize Firebase OOB link generator; branded auth emails disabled")
		} else {
			sender := email.NewResendSender(appConfig.Email.ResendAPIKey)
			emailService = email.NewService(oobGen, sender, appConfig.Email.From)
			defaultLogger.Infof("Enabled Ducks-branded auth emails via Resend: from=%s", appConfig.Email.From)
		}
	}

	servers := []server.WaitGroupServerGenerator{
		server.GenerateGRPCWaitGroup(appConfig, defaultLogger.WithFields(log.Fields{"transport": "GRPC"}), grpcListener, authServer, graphServer, tokenVerifier),
		server.GenerateHTTPWaitGroup(appConfig, defaultLogger.WithFields(log.Fields{"transport": "HTTP"}), httpListener, appConfig.Gateway.BackendAddress, tokenVerifier, emailService, prefsStore, graphRepository, userRepository),
	}

	for _, serverWg := range servers {
		wg.Add(1)
		go serverWg(&wg)
	}

	wg.Wait()
}
