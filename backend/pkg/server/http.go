package server

import (
	"context"
	"net"
	"net/http"
	"sync"

	"github.com/duhruh/ducks/backend/pkg/config"
	as "github.com/duhruh/ducks/backend/proto/v1/auth"
	ps "github.com/duhruh/ducks/backend/proto/v1/graph"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"github.com/rs/cors"
	log "github.com/sirupsen/logrus"
	"google.golang.org/grpc"
)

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

	err := serveOpenAPI(mux)
	if err != nil {
		logger.Panicf("couldn't mount open api routes: %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	dialOptions := []grpc.DialOption{}

	if appConfig.GRPC.EnableTLS {
		creds, err := loadTLSCredentials(appConfig.GRPC.Certs)
		if err != nil {
			logger.Panicf("couldn't load tls credentials for http->grpc connection")
		}
		dialOptions = append(dialOptions, grpc.WithTransportCredentials(creds))
	} else {
		dialOptions = append(dialOptions, grpc.WithInsecure())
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

	if appConfig.Gateway.EnableTLS {
		return http.ServeTLS(listener, mux, appConfig.Gateway.Certs.ServerCert, appConfig.Gateway.Certs.ServerKey)
	}

	return http.Serve(listener, withCORS(mux))
}

func serveOpenAPI(mux *runtime.ServeMux) error {
	// serve open-api spec
	fs := http.FileServer(http.Dir("/app/api/openapi-spec"))
	return mux.HandlePath("GET", "/api/spec/*", generateGRPCHandlerFunc(http.StripPrefix("/api/spec/", fs)))
}

func withCORS(mux *runtime.ServeMux) http.Handler {
	return cors.AllowAll().Handler(mux)
}

func generateGRPCHandlerFunc(h http.Handler) runtime.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request, pathParams map[string]string) {
		h.ServeHTTP(w, r)
	}
}
