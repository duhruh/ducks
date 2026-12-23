package auth

import (
	"context"

	"github.com/duhruh/ducks/backend/pkg/crypto"
	"github.com/duhruh/ducks/backend/pkg/models"
	as "github.com/duhruh/ducks/backend/proto/v1/auth"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type authServer struct {
	as.UnimplementedAuthServer
	userRepository UserRepository
	jwtManager     JWTManager
}

func (s *authServer) LoginUser(c context.Context, in *as.LoginUserRequest) (*as.LoginUserResponse, error) {
	user, err := s.userRepository.FindByEmail(in.GetUser().GetEmail(), false)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot find user: %v", err)
	}

	if user == nil || !user.Password.Equal(in.GetUser().GetPassword()) {
		return nil, status.Errorf(codes.NotFound, "invalid password: %v", err)
	}

	token, err := s.jwtManager.Generate(user)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot generate token: %v", err)
	}
	return &as.LoginUserResponse{
		AccessToken: &as.Token{Token: token},
	}, nil
}

func (s *authServer) CreateUser(c context.Context, in *as.CreateUserRequest) (*as.CreateUserResponse, error) {
	_, err := s.userRepository.FindByEmail(in.GetUser().GetEmail(), true)
	if err == nil {
		return nil, status.Errorf(codes.AlreadyExists, "email is already registered")
	}

	saltedPassword := crypto.NewSaltedPassword(in.GetUser().GetPassword(), 16)

	if err := saltedPassword.Encrypt(); err != nil {
		return nil, status.Errorf(codes.Internal, "cannot create user password: %v", err)
	}

	user := models.NewUser(in.GetUser().GetUsername(), in.GetUser().GetEmail(), saltedPassword, "user")

	err = s.userRepository.Save(user)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot save user: %v", err)
	}

	userProto, err := user.Proto()
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot convert user: %v", err)
	}

	return &as.CreateUserResponse{
		User: userProto,
	}, nil
}

func (s *authServer) DeleteUser(c context.Context, in *as.DeleteUserRequest) (*as.DeleteUserResponse, error) {
	id, err := UserUUIDFromContext(c)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot get user: %v", err)
	}
	user, err := s.userRepository.Find(id)
	if err != nil {
		return nil, status.Errorf(codes.NotFound, "user not found: %v", err)
	}

	if err := s.userRepository.Delete(user); err != nil {
		return nil, status.Errorf(codes.Internal, "cannot delete user: %v", err)
	}

	userProto, err := user.Proto()
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot convert user: %v", err)
	}

	return &as.DeleteUserResponse{
		User: userProto,
	}, nil
}

func (s *authServer) UpdateUser(c context.Context, in *as.UpdateUserRequest) (*as.UpdateUserResponse, error) {
	id, err := UserUUIDFromContext(c)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot get user: %v", err)
	}

	user, err := s.userRepository.Find(id)
	if err != nil {
		return nil, status.Errorf(codes.NotFound, "user not found: %v", err)
	}

	//todo: make username unique
	user.Username = in.GetUser().GetUsername()
	// user.Email = in.GetUser().GetEmail()

	err = s.userRepository.Save(user)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "unable to save user: %v", err)
	}

	userProto, err := user.Proto()
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot convert user: %v", err)
	}

	return &as.UpdateUserResponse{
		User: userProto,
	}, nil
}

func (s *authServer) GetUser(c context.Context, in *as.GetUserRequest) (*as.GetUserResponse, error) {
	_, err := UserUUIDFromContext(c)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "cannot get user: %v", err)
	}
	id, err := uuid.Parse(in.GetUser().GetUuid())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "invalid user id: %v", err)
	}
	user, err := s.userRepository.Find(id)
	if err != nil {
		return nil, status.Errorf(codes.NotFound, "user not found: %v", err)
	}

	userProto, err := user.Proto()
	if err != nil {
		return nil, status.Errorf(codes.Internal, "can't get proto: %v", err)
	}
	userProto.Email = "" // remove email

	return &as.GetUserResponse{
		User: userProto,
	}, nil
}

func NewServer(userRepository UserRepository, jwtManager JWTManager) as.AuthServer {
	return &authServer{
		userRepository: userRepository,
		jwtManager:     jwtManager,
	}
}
