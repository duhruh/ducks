package auth

import (
	"context"
	"errors"
	"testing"

	"github.com/duhruh/ducks/backend/pkg/crypto"
	"github.com/duhruh/ducks/backend/pkg/models"
	as "github.com/duhruh/ducks/backend/proto/v1/auth"
	"github.com/google/go-cmp/cmp"
	"github.com/google/uuid"
	"google.golang.org/protobuf/testing/protocmp"
)

type FakeUserRepo struct {
	usersByUuid  map[uuid.UUID]*models.User
	usersByEmail map[string]*models.User
	saveError    bool
	deleteError  bool
}

func (f *FakeUserRepo) Save(user *models.User) error {
	if f.saveError {
		return errors.New("save")
	}
	return nil
}
func (f *FakeUserRepo) Find(uuid uuid.UUID) (*models.User, error) {
	u, ok := f.usersByUuid[uuid]
	if !ok {
		return nil, errors.New("no")
	}
	return u, nil
}
func (f *FakeUserRepo) FindByEmail(email string, deleted bool) (*models.User, error) {
	u, ok := f.usersByEmail[email]
	if !ok {
		return nil, errors.New("no")
	}
	return u, nil
}
func (f *FakeUserRepo) Delete(user *models.User) error {
	if f.deleteError {
		return errors.New("delete")
	}
	return nil
}

type FakeJwt struct {
	generateError bool
}

func (f *FakeJwt) Generate(user *models.User) (string, error) {
	if f.generateError {
		return "", errors.New("something")
	}
	return "somthing", nil
}
func (f *FakeJwt) Verify(accessToken string) (*UserClaims, error) {
	return nil, nil
}

func Test_authServer_LoginUser(t *testing.T) {
	password := crypto.NewSaltedPassword("hello", 10)
	password.Encrypt()
	user := models.NewUser("username", "foo@bar.com", password, "user")
	type args struct {
		c  context.Context
		in *as.LoginUserRequest
	}
	tests := []struct {
		name    string
		s       as.AuthServer
		args    args
		wantErr bool
	}{
		{
			name: "user cannot be found",
			s:    NewServer(&FakeUserRepo{usersByEmail: make(map[string]*models.User)}, &FakeJwt{}),
			args: args{
				c:  context.Background(),
				in: &as.LoginUserRequest{},
			},
			wantErr: true,
		},
		{
			name: "invalid password",
			s: NewServer(&FakeUserRepo{
				usersByEmail: map[string]*models.User{
					"foo@bar.com": user,
				},
			}, &FakeJwt{}),
			args: args{
				c:  context.Background(),
				in: &as.LoginUserRequest{User: &as.User{Email: "foo@bar.com", Password: "no"}},
			},
			wantErr: true,
		},
		{
			name: "cannot generate token",
			s: NewServer(&FakeUserRepo{
				usersByEmail: map[string]*models.User{
					"foo@bar.com": user,
				},
			}, &FakeJwt{generateError: true}),
			args: args{
				c:  context.Background(),
				in: &as.LoginUserRequest{User: &as.User{Email: "foo@bar.com", Password: "hello"}},
			},
			wantErr: true,
		},
		{
			name: "logs in user",
			s: NewServer(&FakeUserRepo{
				usersByEmail: map[string]*models.User{
					"foo@bar.com": user,
				},
			}, &FakeJwt{generateError: false}),
			args: args{
				c:  context.Background(),
				in: &as.LoginUserRequest{User: &as.User{Email: "foo@bar.com", Password: "hello"}},
			},
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.LoginUser(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("authServer.LoginUser() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
			if got != nil && got.AccessToken.Token == "" {
				t.Errorf("authServer.LoginUser() = %v, want valid string", got)
			}
		})
	}
}

func Test_authServer_CreateUser(t *testing.T) {
	password := crypto.NewSaltedPassword("hello", 10)
	password.Encrypt()
	user := models.NewUser("username", "foo@bar.com", password, "user")
	type args struct {
		c  context.Context
		in *as.CreateUserRequest
	}
	tests := []struct {
		name    string
		s       as.AuthServer
		args    args
		want    *as.CreateUserResponse
		wantErr bool
	}{
		{
			name: "email is already registered",
			s: NewServer(&FakeUserRepo{usersByEmail: map[string]*models.User{
				"foo@bar.com": user,
			}}, &FakeJwt{}),
			args: args{
				c: context.Background(),
				in: &as.CreateUserRequest{
					User: &as.User{Email: "foo@bar.com"},
				},
			},
			wantErr: true,
		},
		{
			name: "save error",
			s: NewServer(&FakeUserRepo{usersByEmail: map[string]*models.User{
				"foo@bar.com": user,
			}, saveError: true}, &FakeJwt{}),
			args: args{
				c: context.Background(),
				in: &as.CreateUserRequest{
					User: &as.User{Email: "another@bar.com", Username: "hello", Password: "hi"},
				},
			},
			wantErr: true,
		},
		{
			name: "returns created user",
			s: NewServer(&FakeUserRepo{usersByEmail: map[string]*models.User{
				"foo@bar.com": user,
			}, saveError: false}, &FakeJwt{}),
			args: args{
				c: context.Background(),
				in: &as.CreateUserRequest{
					User: &as.User{Email: "another@bar.com", Username: "hello", Password: "hi"},
				},
			},
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := tt.s.CreateUser(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("authServer.CreateUser() error = %v, wantErr %v", err, tt.wantErr)
				return
			}
		})
	}
}

func Test_authServer_DeleteUser(t *testing.T) {
	password := crypto.NewSaltedPassword("hello", 10)
	password.Encrypt()
	user := models.NewUser("username", "foo@bar.com", password, "user")
	user.UUID = uuid.New()
	type args struct {
		c  context.Context
		in *as.DeleteUserRequest
	}
	tests := []struct {
		name    string
		s       as.AuthServer
		args    args
		want    *as.DeleteUserResponse
		wantErr bool
	}{
		{
			name: "unable to get uuid from context",
			s:    NewServer(&FakeUserRepo{}, &FakeJwt{}),
			args: args{
				c:  context.WithValue(context.Background(), UserUUID, 1),
				in: nil,
			},
			wantErr: true,
		},
		{
			name: "unable to find user",
			s:    NewServer(&FakeUserRepo{}, &FakeJwt{}),
			args: args{
				c:  WithUserUUID(context.Background(), uuid.New()),
				in: nil,
			},
			wantErr: true,
		},
		{
			name: "delete error is propagated",
			s: NewServer(&FakeUserRepo{
				usersByUuid: map[uuid.UUID]*models.User{
					user.UUID: user,
				},
				deleteError: true,
			}, &FakeJwt{}),
			args: args{
				c:  WithUserUUID(context.Background(), user.UUID),
				in: nil,
			},
			wantErr: true,
		},
		{
			name: "deletes user",
			s: NewServer(&FakeUserRepo{
				usersByUuid: map[uuid.UUID]*models.User{
					user.UUID: user,
				},
			}, &FakeJwt{}),
			args: args{
				c:  WithUserUUID(context.Background(), user.UUID),
				in: nil,
			},
			wantErr: false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := tt.s.DeleteUser(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("authServer.DeleteUser() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

		})
	}
}

func Test_authServer_UpdateUser(t *testing.T) {
	password := crypto.NewSaltedPassword("hello", 10)
	password.Encrypt()
	user := models.NewUser("username", "email@email.com", password, "user")
	user.UUID = uuid.New()
	type args struct {
		c  context.Context
		in *as.UpdateUserRequest
	}
	tests := []struct {
		name    string
		s       as.AuthServer
		args    args
		want    *as.UpdateUserResponse
		wantErr bool
	}{
		{
			name: "returns error when user not logged in",
			s:    NewServer(&FakeUserRepo{}, &FakeJwt{}),
			args: args{
				c:  context.Background(),
				in: &as.UpdateUserRequest{},
			},
			wantErr: true,
		},
		{
			name: "find error",
			s:    NewServer(&FakeUserRepo{}, &FakeJwt{}),
			args: args{
				c:  WithUserUUID(context.Background(), uuid.New()),
				in: &as.UpdateUserRequest{},
			},
			wantErr: true,
		},
		{
			name: "save error",
			s: NewServer(&FakeUserRepo{
				saveError: true,
				usersByUuid: map[uuid.UUID]*models.User{
					user.UUID: user,
				},
			}, &FakeJwt{}),
			args: args{
				c: WithUserUUID(context.Background(), user.UUID),
				in: &as.UpdateUserRequest{
					User: &as.User{
						Username: "changed",
					},
				},
			},
			wantErr: true,
		},
		{
			name: "saves user",
			s: NewServer(&FakeUserRepo{
				usersByUuid: map[uuid.UUID]*models.User{
					user.UUID: user,
				},
			}, &FakeJwt{}),
			args: args{
				c: WithUserUUID(context.Background(), user.UUID),
				in: &as.UpdateUserRequest{
					User: &as.User{
						Username: "changed",
					},
				},
			},
			want: &as.UpdateUserResponse{
				User: &as.User{
					Uuid:     user.UUID.String(),
					Email:    user.Email,
					Role:     user.Role.String(),
					Username: "changed",
				},
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.UpdateUser(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("authServer.UpdateUser() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				protocmp.Transform(),
				protocmp.IgnoreFields(&as.User{}, "createdAt"),
				protocmp.IgnoreFields(&as.User{}, "updatedAt"),
				protocmp.IgnoreFields(&as.User{}, "deletedAt"),
			}

			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("authServer.UpdateUser() = %v, want %v", got, tt.want)
			}
		})
	}
}

func Test_authServer_GetUser(t *testing.T) {
	password := crypto.NewSaltedPassword("hello", 10)
	password.Encrypt()
	user := models.NewUser("username", "email@email.com", password, "user")
	user.UUID = uuid.New()
	type args struct {
		c  context.Context
		in *as.GetUserRequest
	}
	tests := []struct {
		name    string
		s       as.AuthServer
		args    args
		want    *as.GetUserResponse
		wantErr bool
	}{
		{
			name: "need a user to look at users",
			s:    NewServer(&FakeUserRepo{}, &FakeJwt{}),
			args: args{
				c:  context.Background(),
				in: &as.GetUserRequest{},
			},
			wantErr: true,
		},
		{
			name: "invalid user lookup",
			s:    NewServer(&FakeUserRepo{}, &FakeJwt{}),
			args: args{
				c: WithUserUUID(context.Background(), uuid.New()),
				in: &as.GetUserRequest{
					User: &as.User{Uuid: "no"},
				},
			},
			wantErr: true,
		},
		{
			name: "unable to find user",
			s:    NewServer(&FakeUserRepo{}, &FakeJwt{}),
			args: args{
				c: WithUserUUID(context.Background(), uuid.New()),
				in: &as.GetUserRequest{
					User: &as.User{Uuid: uuid.New().String()},
				},
			},
			wantErr: true,
		},
		{
			name: "returns user with sensitive information removed",
			s: NewServer(&FakeUserRepo{
				usersByUuid: map[uuid.UUID]*models.User{
					user.UUID: user,
				},
			}, &FakeJwt{}),
			args: args{
				c: WithUserUUID(context.Background(), uuid.New()),
				in: &as.GetUserRequest{
					User: &as.User{Uuid: user.UUID.String()},
				},
			},
			want: &as.GetUserResponse{
				User: &as.User{
					Username: user.Username,
					Uuid:     user.UUID.String(),
					Role:     user.Role.String(),
					Email:    "",
				},
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.s.GetUser(tt.args.c, tt.args.in)
			if (err != nil) != tt.wantErr {
				t.Errorf("authServer.GetUser() error = %v, wantErr %v", err, tt.wantErr)
				return
			}

			options := []cmp.Option{
				protocmp.Transform(),
				protocmp.IgnoreFields(&as.User{}, "createdAt"),
				protocmp.IgnoreFields(&as.User{}, "updatedAt"),
				protocmp.IgnoreFields(&as.User{}, "deletedAt"),
			}

			if !cmp.Equal(got, tt.want, options...) {
				t.Errorf("authServer.GetUser() = %v, want %v", got, tt.want)
			}
		})
	}
}

func Test_authServer_FirebaseMode(t *testing.T) {
	uid := uuid.New()
	repo := &FakeUserRepo{
		usersByUuid:  map[uuid.UUID]*models.User{},
		usersByEmail: map[string]*models.User{},
	}
	srv := NewServerWithOptions(repo, nil, true)

	t.Run("LoginUser returns Unimplemented", func(t *testing.T) {
		if _, err := srv.LoginUser(context.Background(), &as.LoginUserRequest{}); err == nil {
			t.Fatal("expected Unimplemented error for LoginUser in firebase mode")
		}
	})

	t.Run("CreateUser requires authenticated context", func(t *testing.T) {
		if _, err := srv.CreateUser(context.Background(), &as.CreateUserRequest{
			User: &as.User{Email: "fb@example.com", Username: "fb"},
		}); err == nil {
			t.Fatal("expected Unauthenticated error when context has no user UUID")
		}
	})

	t.Run("CreateUser creates profile for authenticated firebase user", func(t *testing.T) {
		resp, err := srv.CreateUser(WithUserUUID(context.Background(), uid), &as.CreateUserRequest{
			User: &as.User{Email: "fb@example.com", Username: "FB Duck"},
		})
		if err != nil {
			t.Fatalf("CreateUser() error = %v", err)
		}
		if resp.GetUser().GetUuid() != uid.String() {
			t.Errorf("Uuid = %q, want %q", resp.GetUser().GetUuid(), uid.String())
		}
		if resp.GetUser().GetUsername() != "FB Duck" {
			t.Errorf("Username = %q, want FB Duck", resp.GetUser().GetUsername())
		}
	})

	t.Run("CreateUser updates existing profile idempotently", func(t *testing.T) {
		repo.usersByUuid[uid] = &models.User{
			UUID:     uid,
			Email:    "old@example.com",
			Username: "Old",
			Role:     models.UserRole,
		}
		resp, err := srv.CreateUser(WithUserUUID(context.Background(), uid), &as.CreateUserRequest{
			User: &as.User{Email: "new@example.com", Username: "New Name", PhotoUrl: "https://example.com/a.png"},
		})
		if err != nil {
			t.Fatalf("CreateUser() error = %v", err)
		}
		if resp.GetUser().GetEmail() != "new@example.com" || resp.GetUser().GetUsername() != "New Name" || resp.GetUser().GetPhotoUrl() != "https://example.com/a.png" {
			t.Errorf("unexpected updated profile: %+v", resp.GetUser())
		}
	})

	t.Run("UpdateUser upserts missing profile and clears photo_url", func(t *testing.T) {
		missingUID := uuid.New()
		resp, err := srv.UpdateUser(WithUserUUID(context.Background(), missingUID), &as.UpdateUserRequest{
			User: &as.User{Email: "upserted@example.com", Username: "Upserted Duck", PhotoUrl: "https://example.com/duck.png"},
		})
		if err != nil {
			t.Fatalf("UpdateUser(upsert) error = %v", err)
		}
		if resp.GetUser().GetUuid() != missingUID.String() || resp.GetUser().GetUsername() != "Upserted Duck" || resp.GetUser().GetPhotoUrl() != "https://example.com/duck.png" {
			t.Errorf("unexpected upserted user: %+v", resp.GetUser())
		}

		cleared, err := srv.UpdateUser(WithUserUUID(context.Background(), uid), &as.UpdateUserRequest{
			User: &as.User{Username: "Cleared Duck", PhotoUrl: ""},
		})
		if err != nil {
			t.Fatalf("UpdateUser(clear photo) error = %v", err)
		}
		if cleared.GetUser().GetUsername() != "Cleared Duck" || cleared.GetUser().GetPhotoUrl() != "" {
			t.Errorf("expected cleared photo_url, got %+v", cleared.GetUser())
		}
	})

	t.Run("DeleteUser succeeds when profile doc does not exist", func(t *testing.T) {
		if _, err := srv.DeleteUser(WithUserUUID(context.Background(), uuid.New()), &as.DeleteUserRequest{}); err != nil {
			t.Fatalf("DeleteUser(missing) error = %v", err)
		}
	})
}
