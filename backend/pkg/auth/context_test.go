package auth

import (
	"context"
	"reflect"
	"testing"

	"github.com/google/uuid"
	"google.golang.org/grpc"
	"google.golang.org/grpc/metadata"
)

func TestWithUserUUID(t *testing.T) {
	u := uuid.New()
	type args struct {
		ctx  context.Context
		uuid uuid.UUID
	}
	tests := []struct {
		name string
		args args
		want context.Context
	}{
		{
			name: "returns context with uuid",
			args: args{
				ctx:  context.Background(),
				uuid: u,
			},
			want: context.WithValue(context.Background(), UserUUID, u.String()),
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := WithUserUUID(tt.args.ctx, tt.args.uuid); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("WithUserUUID() = %v, want %v", got, tt.want)
			}
		})
	}
}

type FakeServerStream struct {
	c context.Context
}

func (f *FakeServerStream) SetHeader(metadata.MD) error {
	return nil
}
func (f *FakeServerStream) SendHeader(metadata.MD) error {
	return nil
}
func (f *FakeServerStream) SetTrailer(metadata.MD) {
	return
}
func (f *FakeServerStream) Context() context.Context {
	return f.c
}
func (f *FakeServerStream) SendMsg(m interface{}) error {
	return nil
}
func (f *FakeServerStream) RecvMsg(m interface{}) error {
	return nil
}
func TestWithUserUUIDStream(t *testing.T) {

	id := uuid.New()
	type args struct {
		ss   grpc.ServerStream
		uuid uuid.UUID
	}
	tests := []struct {
		name string
		args args
		want uuid.UUID
	}{
		{
			name: "returns same stream server",
			args: args{
				ss: &FakeServerStream{
					c: context.Background(),
				},
				uuid: id,
			},
			want: id,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := WithUserUUIDStream(tt.args.ss, tt.args.uuid); got.Context().Value(UserUUID) != tt.want.String() {
				t.Errorf("WithUserUUIDStream() = %v, want %v", got.Context().Value(UserUUID), tt.want)
			}
		})
	}
}

func TestUserUUIDFromContext(t *testing.T) {
	u := uuid.New()
	type args struct {
		ctx context.Context
	}
	tests := []struct {
		name    string
		args    args
		want    uuid.UUID
		wantErr bool
	}{
		{
			name: "get uuid from context",
			args: args{
				ctx: WithUserUUID(context.Background(), u),
			},
			want:    u,
			wantErr: false,
		},
		{
			name: "not able to type cast uuid",
			args: args{
				ctx: context.WithValue(context.Background(), UserUUID, 1),
			},
			wantErr: true,
		},
		{
			name: "not able to parse uuid",
			args: args{
				ctx: context.WithValue(context.Background(), UserUUID, "no"),
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := UserUUIDFromContext(tt.args.ctx)
			if (err != nil) != tt.wantErr {
				t.Errorf("UserUUIDFromContext() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("UserUUIDFromContext() = %v, want %v", got, tt.want)
			}
		})
	}
}
