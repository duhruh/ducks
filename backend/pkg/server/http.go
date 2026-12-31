package server

import (
	"context"
	"net"
	"net/http"
	"os"
	"sync"

	"github.com/duhruh/ducks/backend/pkg/config"
	as "github.com/duhruh/ducks/backend/proto/v1/auth"
	ps "github.com/duhruh/ducks/backend/proto/v1/graph"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"github.com/rs/cors"
	log "github.com/sirupsen/logrus"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

const defaultOpenAPISpecDir = "/app/api/openapi-spec"

func GenerateHTTPWaitGroup(appConfig *config.Config, logger log.FieldLogger, listener net.Listener, grpcEndpoint string) WaitGroupServerGenerator {
	return func(wg *sync.WaitGroup) {
		defer wg.Done()
		err := RunHTTP(appConfig, logger, listener, grpcEndpoint)
		if err != nil {
			logger.Panicf("could not start HTTP server: %v\n", err)
		}
	}
}

func RunHTTP(
	appConfig *config.Config,
	logger log.FieldLogger,
	listener net.Listener,
	grpcEndpoint string,
) error {
	mux := runtime.NewServeMux()

	err := serveHealth(mux)
	if err != nil {
		return err
	}

	err = serveOpenAPI(mux, appConfig.Gateway.OpenAPISpecDir, logger)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	dialOptions := []grpc.DialOption{}

	if appConfig.GRPC.EnableTLS {
		creds, err := loadTLSCredentials(appConfig.GRPC.Certs)
		if err != nil {
			logger.Panicf("couldn't load tls credentials for http->grpc connection: %v", err)
		}
		dialOptions = append(dialOptions, grpc.WithTransportCredentials(creds))
	} else {
		dialOptions = append(dialOptions, grpc.WithTransportCredentials(insecure.NewCredentials()))
	}

	err = as.RegisterAuthHandlerFromEndpoint(ctx, mux, grpcEndpoint, dialOptions)
	if err != nil {
		return err
	}
	err = ps.RegisterGraphHandlerFromEndpoint(ctx, mux, grpcEndpoint, dialOptions)
	if err != nil {
		return err
	}

	logger.WithFields(log.Fields{
		"address": listener.Addr().String(),
		"tls":     appConfig.Gateway.EnableTLS,
	}).Info("Start REST server")

	handler := withCORS(mux, appConfig.Gateway.AllowedOrigins)
	if appConfig.Gateway.EnableTLS {
		return http.ServeTLS(listener, handler, appConfig.Gateway.Certs.ServerCert, appConfig.Gateway.Certs.ServerKey)
	}

	return http.Serve(listener, handler)
}

func serveHealth(mux *runtime.ServeMux) error {
	handler := func(w http.ResponseWriter, r *http.Request, pathParams map[string]string) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	}
	if err := mux.HandlePath("GET", "/health", handler); err != nil {
		return err
	}
	return mux.HandlePath("GET", "/healthz", handler)
}

func serveOpenAPI(mux *runtime.ServeMux, specDir string, logger log.FieldLogger) error {
	if specDir == "" {
		specDir = defaultOpenAPISpecDir
	}

	info, err := os.Stat(specDir)
	if err != nil || !info.IsDir() {
		if logger != nil {
			logger.WithField("dir", specDir).Warn("OpenAPI spec directory not found, skipping /api/spec/ routes")
		}
		return nil
	}

	fs := http.FileServer(http.Dir(specDir))
	return mux.HandlePath("GET", "/api/spec/*", generateGRPCHandlerFunc(http.StripPrefix("/api/spec/", fs)))
}

func withCORS(mux *runtime.ServeMux, allowedOrigins []string) http.Handler {
	if len(allowedOrigins) == 0 {
		return cors.AllowAll().Handler(mux)
	}
	return cors.New(cors.Options{
		AllowedOrigins:   allowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Authorization", "Content-Type"},
		AllowCredentials: true,
	}).Handler(mux)
}

func generateGRPCHandlerFunc(h http.Handler) runtime.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request, pathParams map[string]string) {
		h.ServeHTTP(w, r)
	}
}
