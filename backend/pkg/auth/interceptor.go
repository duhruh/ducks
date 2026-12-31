package auth

import (
	"context"
	"strings"

	"github.com/google/uuid"
	"github.com/sirupsen/logrus"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
)

type AuthInterceptor struct {
	tokenVerifier   TokenVerifier
	accessibleRoles map[string][]string
	logger          logrus.FieldLogger
}

func NewAuthInterceptor(tokenVerifier TokenVerifier, logger logrus.FieldLogger, accessibleRoles map[string][]string) *AuthInterceptor {
	return &AuthInterceptor{
		tokenVerifier:   tokenVerifier,
		accessibleRoles: accessibleRoles,
		logger:          logger,
	}
}

func (i *AuthInterceptor) Unary() grpc.UnaryServerInterceptor {
	return func(ctx context.Context,
		req interface{},
		info *grpc.UnaryServerInfo,
		handler grpc.UnaryHandler,
	) (interface{}, error) {
		i.logger.WithFields(logrus.Fields{
			"rpc": info.FullMethod,
		}).Info("unary interceptor")

		id, err := i.authorize(ctx, info.FullMethod)
		if err != nil {
			return nil, err
		}
		return handler(WithUserUUID(ctx, id), req)
	}
}

func (i *AuthInterceptor) Stream() grpc.StreamServerInterceptor {
	return func(
		srv interface{},
		ss grpc.ServerStream,
		info *grpc.StreamServerInfo,
		handler grpc.StreamHandler,
	) error {
		i.logger.WithFields(logrus.Fields{
			"rpc": info.FullMethod,
		}).Info("stream interceptor")

		id, err := i.authorize(ss.Context(), info.FullMethod)
		if err != nil {
			return err
		}
		return handler(srv, WithUserUUIDStream(ss, id))
	}
}

func (i *AuthInterceptor) authorize(ctx context.Context, method string) (uuid.UUID, error) {
	accessibleRoles, ok := i.accessibleRoles[method]
	var uid uuid.UUID
	if !ok || len(accessibleRoles) == 0 {
		return uid, status.Errorf(codes.Unauthenticated, "no roles defined")
	}

	if accessibleRoles[0] == "all" {
		return uid, nil
	}

	md, ok := metadata.FromIncomingContext(ctx)
	if !ok {
		return uid, status.Errorf(codes.Unauthenticated, "metadata not provided")
	}
	values := md["authorization"]
	if len(values) == 0 {
		return uid, status.Errorf(codes.Unauthenticated, "token not provided")
	}

	token := strings.TrimSpace(values[0])
	if len(token) >= 7 && strings.EqualFold(token[:7], "Bearer ") {
		token = strings.TrimSpace(token[7:])
	}

	claims, err := i.tokenVerifier.Verify(token)
	if err != nil {
		return uid, status.Errorf(codes.Unauthenticated, "invalid token: %v", err)
	}

	for _, role := range accessibleRoles {
		if role == claims.Role {
			return claims.UUID, nil
		}
	}

	return uid, status.Error(codes.PermissionDenied, "user role not valid")
}
