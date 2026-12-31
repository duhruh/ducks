package server

import (
	"fmt"
	"net"
	"sync"

	"github.com/duhruh/ducks/backend/pkg/auth"
	"github.com/duhruh/ducks/backend/pkg/config"
	as "github.com/duhruh/ducks/backend/proto/v1/auth"
	"github.com/duhruh/ducks/backend/proto/v1/graph"
	ps "github.com/duhruh/ducks/backend/proto/v1/graph"
	log "github.com/sirupsen/logrus"
	"google.golang.org/grpc"
	"google.golang.org/grpc/reflection"
)

func GenerateGRPCWaitGroup(appConfig *config.Config, logger log.FieldLogger, listener net.Listener, authServer as.AuthServer, graphServer graph.GraphServer, tokenVerifier auth.TokenVerifier) WaitGroupServerGenerator {
	return func(wg *sync.WaitGroup) {
		defer wg.Done()
		err := RunGRPC(appConfig, logger, authServer, graphServer, tokenVerifier, listener)
		if err != nil {
			logger.Panicf("could not start GRPC server: %v\n", err)
		}
	}
}

func accessibleRolesFromConfig(cfg *config.Config) map[string][]string {
	accessibleRolesMap := make(map[string][]string)

	for _, m := range cfg.GRPC.Services.Auth {
		key := fmt.Sprintf("/backend.proto.v1.auth.Auth/%v", m.Method)
		accessibleRolesMap[key] = m.Roles
	}
	for _, m := range cfg.GRPC.Services.Graph {
		key := fmt.Sprintf("/backend.proto.v1.graph.Graph/%v", m.Method)
		accessibleRolesMap[key] = m.Roles
	}
	for _, m := range cfg.GRPC.Services.Reflection {
		keyV1Alpha := fmt.Sprintf("/grpc.reflection.v1alpha.ServerReflection/%v", m.Method)
		accessibleRolesMap[keyV1Alpha] = m.Roles
		keyV1 := fmt.Sprintf("/grpc.reflection.v1.ServerReflection/%v", m.Method)
		accessibleRolesMap[keyV1] = m.Roles
	}

	return accessibleRolesMap
}

func RunGRPC(
	appConfig *config.Config,
	logger log.FieldLogger,
	authServer as.AuthServer,
	graphServer ps.GraphServer,
	tokenVerifier auth.TokenVerifier,
	listener net.Listener,
) error {
	interceptor := auth.NewAuthInterceptor(tokenVerifier, logger, accessibleRolesFromConfig(appConfig))

	serverOptions := []grpc.ServerOption{
		grpc.ChainUnaryInterceptor(
			GenerateMTLSDebug(logger),
			interceptor.Unary(),
		),
		grpc.StreamInterceptor(interceptor.Stream()),
	}

	if appConfig.GRPC.EnableTLS {
		tlsCredentials, err := loadTLSCredentials(appConfig.GRPC.Certs)
		if err != nil {
			return fmt.Errorf("cannot load TLS credentials: %w", err)
		}

		serverOptions = append(serverOptions, grpc.Creds(tlsCredentials))
	}

	grpcServer := grpc.NewServer(serverOptions...)

	reflection.Register(grpcServer)
	ps.RegisterGraphServer(grpcServer, graphServer)
	as.RegisterAuthServer(grpcServer, authServer)

	logger.WithFields(log.Fields{
		"address": listener.Addr().String(),
		"tls":     appConfig.GRPC.EnableTLS,
	}).Infof("Start GRPC server")
	return grpcServer.Serve(listener)
}
