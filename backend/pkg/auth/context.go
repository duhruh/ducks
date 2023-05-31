package auth

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"google.golang.org/grpc"
)

const (
	UserUUID = iota
)

func WithUserUUID(ctx context.Context, uuid uuid.UUID) context.Context {
	return context.WithValue(ctx, UserUUID, uuid.String())
}

func WithUserUUIDStream(ss grpc.ServerStream, uuid uuid.UUID) grpc.ServerStream {
	return &StreamUserId{
		ServerStream: ss,
		uuid:         uuid,
	}
}

func UserUUIDFromContext(ctx context.Context) (uuid.UUID, error) {
	tk := ctx.Value(UserUUID)

	var uid uuid.UUID
	userUUID, ok := tk.(string)
	if !ok {
		return uid, fmt.Errorf("unable to extract uuid from context")
	}
	uuid, err := uuid.Parse(userUUID)
	if err != nil {
		return uid, fmt.Errorf("unable to parse uuid: %v", userUUID)
	}
	return uuid, nil
}

type StreamUserId struct {
	uuid uuid.UUID
	grpc.ServerStream
}

func (s *StreamUserId) Context() context.Context {
	return WithUserUUID(s.ServerStream.Context(), s.uuid)
}
