package server

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/duhruh/ducks/backend/pkg/auth"
	"github.com/duhruh/ducks/backend/pkg/email"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/duhruh/ducks/backend/pkg/prefs"
	"github.com/google/uuid"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
)

func TestServeHealth(t *testing.T) {
	mux := runtime.NewServeMux()
	if err := serveHealth(mux); err != nil {
		t.Fatalf("serveHealth() error = %v", err)
	}

	for _, path := range []string{"/health", "/healthz"} {
		t.Run(path, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, path, nil)
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)

			if rec.Code != http.StatusOK {
				t.Fatalf("GET %s status = %d, want %d", path, rec.Code, http.StatusOK)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
				t.Errorf("Content-Type = %q, want application/json", ct)
			}
			if body := rec.Body.String(); body != `{"status":"ok"}` {
				t.Errorf("body = %q, want %q", body, `{"status":"ok"}`)
			}
		})
	}
}

func TestWithCORS(t *testing.T) {
	mux := runtime.NewServeMux()
	if err := serveHealth(mux); err != nil {
		t.Fatalf("serveHealth() error = %v", err)
	}

	t.Run("allows all when origins empty", func(t *testing.T) {
		handler := withCORS(mux, nil)
		req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
		req.Header.Set("Origin", "https://anywhere.example.com")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "*" {
			t.Errorf("Access-Control-Allow-Origin = %q, want *", got)
		}
	})

	t.Run("restricts to configured origins", func(t *testing.T) {
		handler := withCORS(mux, []string{"https://ducks.duhruh.dev"})

		allowedReq := httptest.NewRequest(http.MethodGet, "/healthz", nil)
		allowedReq.Header.Set("Origin", "https://ducks.duhruh.dev")
		allowedRec := httptest.NewRecorder()
		handler.ServeHTTP(allowedRec, allowedReq)
		if got := allowedRec.Header().Get("Access-Control-Allow-Origin"); got != "https://ducks.duhruh.dev" {
			t.Errorf("allowed origin header = %q, want https://ducks.duhruh.dev", got)
		}

		deniedReq := httptest.NewRequest(http.MethodGet, "/healthz", nil)
		deniedReq.Header.Set("Origin", "https://evil.example.com")
		deniedRec := httptest.NewRecorder()
		handler.ServeHTTP(deniedRec, deniedReq)
		if got := deniedRec.Header().Get("Access-Control-Allow-Origin"); got != "" {
			t.Errorf("denied origin header = %q, want empty", got)
		}
	})
}

type fakeTokenVerifier struct {
	claims *auth.UserClaims
	err    error
}

func (f *fakeTokenVerifier) Verify(token string) (*auth.UserClaims, error) {
	if f.err != nil {
		return nil, f.err
	}
	return f.claims, nil
}

type fakeOOBGen struct {
	link string
	err  error
}

func (f *fakeOOBGen) GenerateLink(ctx context.Context, requestType, target string) (string, error) {
	return f.link, f.err
}

type fakeEmailSender struct {
	msgs []email.Message
	err  error
}

func (f *fakeEmailSender) Send(ctx context.Context, msg email.Message) (string, error) {
	f.msgs = append(f.msgs, msg)
	return "email_1", f.err
}

func TestServeAuthEmail(t *testing.T) {
	t.Run("returns 503 when email service is nil", func(t *testing.T) {
		mux := runtime.NewServeMux()
		if err := serveAuthEmail(mux, nil, nil, nil); err != nil {
			t.Fatalf("serveAuthEmail() error = %v", err)
		}
		for _, path := range []string{"/v1/auth/send-verification-email", "/v1/auth/send-password-reset"} {
			req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{"email":"a@b.com"}`))
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)
			if rec.Code != http.StatusServiceUnavailable {
				t.Errorf("%s status = %d, want 503", path, rec.Code)
			}
		}
	})

	t.Run("verification email requires valid bearer token and sends email", func(t *testing.T) {
		sender := &fakeEmailSender{}
		svc := email.NewService(&fakeOOBGen{link: "https://example.com/v"}, sender, "Ducks <noreply@mail.ducks.duhruh.dev>")
		verifier := &fakeTokenVerifier{claims: &auth.UserClaims{Email: "u@ducks.audio", Username: "Quack"}}

		mux := runtime.NewServeMux()
		if err := serveAuthEmail(mux, verifier, svc, nil); err != nil {
			t.Fatalf("serveAuthEmail() error = %v", err)
		}

		noAuthReq := httptest.NewRequest(http.MethodPost, "/v1/auth/send-verification-email", nil)
		noAuthRec := httptest.NewRecorder()
		mux.ServeHTTP(noAuthRec, noAuthReq)
		if noAuthRec.Code != http.StatusUnauthorized {
			t.Fatalf("no auth status = %d, want 401", noAuthRec.Code)
		}

		badVerifier := &fakeTokenVerifier{err: errors.New("expired")}
		badMux := runtime.NewServeMux()
		_ = serveAuthEmail(badMux, badVerifier, svc, nil)
		badReq := httptest.NewRequest(http.MethodPost, "/v1/auth/send-verification-email", nil)
		badReq.Header.Set("Authorization", "Bearer bad")
		badRec := httptest.NewRecorder()
		badMux.ServeHTTP(badRec, badReq)
		if badRec.Code != http.StatusUnauthorized {
			t.Fatalf("bad token status = %d, want 401", badRec.Code)
		}

		okReq := httptest.NewRequest(http.MethodPost, "/v1/auth/send-verification-email", nil)
		okReq.Header.Set("Authorization", "Bearer good")
		okRec := httptest.NewRecorder()
		mux.ServeHTTP(okRec, okReq)
		if okRec.Code != http.StatusOK {
			t.Fatalf("ok status = %d, want 200 (body=%s)", okRec.Code, okRec.Body.String())
		}
		if len(sender.msgs) != 1 || sender.msgs[0].To != "u@ducks.audio" {
			t.Errorf("unexpected sent messages: %+v", sender.msgs)
		}
	})

	t.Run("password reset validates input, sends email, and enforces rate limit", func(t *testing.T) {
		sender := &fakeEmailSender{}
		svc := email.NewService(&fakeOOBGen{link: "https://example.com/r"}, sender, "Ducks <noreply@mail.ducks.duhruh.dev>")

		mux := runtime.NewServeMux()
		if err := serveAuthEmail(mux, nil, svc, nil); err != nil {
			t.Fatalf("serveAuthEmail() error = %v", err)
		}

		badReq := httptest.NewRequest(http.MethodPost, "/v1/auth/send-password-reset", strings.NewReader(`{"email":"nope"}`))
		badRec := httptest.NewRecorder()
		mux.ServeHTTP(badRec, badReq)
		if badRec.Code != http.StatusBadRequest {
			t.Fatalf("invalid email status = %d, want 400", badRec.Code)
		}

		var lastCode int
		for i := 0; i < 6; i++ {
			req := httptest.NewRequest(http.MethodPost, "/v1/auth/send-password-reset", strings.NewReader(`{"email":"reset@ducks.audio"}`))
			req.Header.Set("X-Forwarded-For", "203.0.113.10, 10.0.0.1")
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)
			lastCode = rec.Code
			if i < 5 && rec.Code != http.StatusOK {
				t.Fatalf("attempt %d status = %d, want 200", i, rec.Code)
			}
		}
		if lastCode != http.StatusTooManyRequests {
			t.Fatalf("6th attempt status = %d, want 429", lastCode)
		}
	})
}

func TestServeUserPreferences(t *testing.T) {
	uid := uuid.New()
	store := prefs.NewMemoryStore()
	verifier := &fakeTokenVerifier{claims: &auth.UserClaims{UUID: uid, Email: "u@ducks.audio"}}

	mux := runtime.NewServeMux()
	if err := serveUserPreferences(mux, verifier, store, nil); err != nil {
		t.Fatalf("serveUserPreferences() error = %v", err)
	}

	// Unauthenticated rejected
	unauthReq := httptest.NewRequest(http.MethodGet, "/v1/user/preferences", nil)
	unauthRec := httptest.NewRecorder()
	mux.ServeHTTP(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("GET unauth status = %d, want 401", unauthRec.Code)
	}

	// Empty GET returns null preferences
	getReq := httptest.NewRequest(http.MethodGet, "/v1/user/preferences", nil)
	getReq.Header.Set("Authorization", "Bearer ok")
	getRec := httptest.NewRecorder()
	mux.ServeHTTP(getRec, getReq)
	if getRec.Code != http.StatusOK || !strings.Contains(getRec.Body.String(), `"preferences":null`) {
		t.Fatalf("initial GET = %d %s", getRec.Code, getRec.Body.String())
	}

	// PUT validates JSON object
	badPut := httptest.NewRequest(http.MethodPut, "/v1/user/preferences", strings.NewReader(`{"preferences":[1,2]}`))
	badPut.Header.Set("Authorization", "Bearer ok")
	badPutRec := httptest.NewRecorder()
	mux.ServeHTTP(badPutRec, badPut)
	if badPutRec.Code != http.StatusBadRequest {
		t.Fatalf("bad PUT status = %d, want 400", badPutRec.Code)
	}

	// PUT saves and GET returns saved preferences
	putReq := httptest.NewRequest(http.MethodPut, "/v1/user/preferences", strings.NewReader(`{"preferences":{"mixer":{"enabled":true}}}`))
	putReq.Header.Set("Authorization", "Bearer ok")
	putRec := httptest.NewRecorder()
	mux.ServeHTTP(putRec, putReq)
	if putRec.Code != http.StatusOK {
		t.Fatalf("PUT status = %d, want 200 (body=%s)", putRec.Code, putRec.Body.String())
	}

	getReq2 := httptest.NewRequest(http.MethodGet, "/v1/user/preferences", nil)
	getReq2.Header.Set("Authorization", "Bearer ok")
	getRec2 := httptest.NewRecorder()
	mux.ServeHTTP(getRec2, getReq2)
	if getRec2.Code != http.StatusOK || !strings.Contains(getRec2.Body.String(), `"mixer":{"enabled":true}`) {
		t.Fatalf("GET after PUT = %d %s", getRec2.Code, getRec2.Body.String())
	}
}

type fakeGraphRepo struct {
	graphs map[uuid.UUID]*models.Graph
}

func (f *fakeGraphRepo) Save(g *models.Graph) error {
	f.graphs[g.UUID] = g
	return nil
}

func (f *fakeGraphRepo) Find(id uuid.UUID) (*models.Graph, error) {
	if g, ok := f.graphs[id]; ok {
		return g, nil
	}
	return nil, errors.New("not found")
}

func (f *fakeGraphRepo) Delete(g *models.Graph) error {
	delete(f.graphs, g.UUID)
	return nil
}

func (f *fakeGraphRepo) List(page int, owner *uuid.UUID, includeUnPublished bool) ([]models.Graph, error) {
	result := []models.Graph{}
	for _, g := range f.graphs {
		if !includeUnPublished && !g.Published {
			continue
		}
		if owner != nil && g.Owner != *owner {
			continue
		}
		result = append(result, *g)
	}
	return result, nil
}

type fakeUserRepo struct {
	users map[uuid.UUID]*models.User
}

func (f *fakeUserRepo) Save(u *models.User) error {
	f.users[u.UUID] = u
	return nil
}

func (f *fakeUserRepo) Find(id uuid.UUID) (*models.User, error) {
	if u, ok := f.users[id]; ok {
		return u, nil
	}
	return nil, errors.New("not found")
}

func (f *fakeUserRepo) FindByEmail(email string, deleted bool) (*models.User, error) {
	return nil, errors.New("not found")
}

func (f *fakeUserRepo) Delete(u *models.User) error {
	delete(f.users, u.UUID)
	return nil
}

func TestServePublicGraph(t *testing.T) {
	ownerID := uuid.New()
	pubID := uuid.New()
	draftID := uuid.New()

	graphRepo := &fakeGraphRepo{
		graphs: map[uuid.UUID]*models.Graph{
			pubID: {
				UUID:          pubID,
				Name:          "Broadcast Vox",
				Owner:         ownerID,
				Published:     true,
				Description:   "Clean voice chain",
				FavoriteCount: 7,
			},
			draftID: {
				UUID:      draftID,
				Name:      "Private Draft",
				Owner:     ownerID,
				Published: false,
			},
		},
	}
	graphRepo.graphs[pubID].SetTagList([]string{"vocal", "podcast"})
	userRepo := &fakeUserRepo{
		users: map[uuid.UUID]*models.User{
			ownerID: {
				UUID:     ownerID,
				Username: "duhruh",
				Email:    "secret@example.com",
				PhotoURL: "https://example.com/avatar.png",
			},
		},
	}

	t.Run("returns 503 when graph repo is nil", func(t *testing.T) {
		mux := runtime.NewServeMux()
		if err := servePublicGraph(mux, nil, nil, nil); err != nil {
			t.Fatalf("servePublicGraph() error = %v", err)
		}
		req := httptest.NewRequest(http.MethodGet, "/v1/public/graphs/"+pubID.String(), nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusServiceUnavailable {
			t.Fatalf("status = %d, want 503", rec.Code)
		}
	})

	mux := runtime.NewServeMux()
	if err := servePublicGraph(mux, graphRepo, userRepo, nil); err != nil {
		t.Fatalf("servePublicGraph() error = %v", err)
	}

	t.Run("returns 200 for published graph with owner metadata and no email", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/v1/public/graphs/"+pubID.String(), nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200 (body=%s)", rec.Code, rec.Body.String())
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "public, max-age=60" {
			t.Errorf("Cache-Control = %q, want public, max-age=60", cc)
		}
		body := rec.Body.String()
		for _, want := range []string{`"name":"Broadcast Vox"`, `"ownerUsername":"duhruh"`, `"ownerPhotoUrl":"https://example.com/avatar.png"`, `"favoriteCount":7`, `"Clean voice chain"`} {
			if !strings.Contains(body, want) {
				t.Errorf("response body missing %s: %s", want, body)
			}
		}
		if strings.Contains(body, "secret@example.com") {
			t.Errorf("response body leaked owner email: %s", body)
		}
	})

	t.Run("returns 404 for unpublished draft", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/v1/public/graphs/"+draftID.String(), nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("status = %d, want 404", rec.Code)
		}
	})

	t.Run("returns 404 for missing graph", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/v1/public/graphs/"+uuid.New().String(), nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("status = %d, want 404", rec.Code)
		}
	})

	t.Run("returns 400 for invalid UUID", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/v1/public/graphs/not-a-uuid", nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("status = %d, want 400", rec.Code)
		}
	})
}

func TestServePublicCreator(t *testing.T) {
	ownerID := uuid.New()
	otherOwnerID := uuid.New()
	pub1 := uuid.New()
	pub2 := uuid.New()
	draft := uuid.New()
	otherPub := uuid.New()

	graphRepo := &fakeGraphRepo{
		graphs: map[uuid.UUID]*models.Graph{
			pub1: {
				UUID:          pub1,
				Name:          "Vocal Chain",
				Owner:         ownerID,
				Published:     true,
				Description:   "Warm vocal",
				FavoriteCount: 4,
			},
			pub2: {
				UUID:          pub2,
				Name:          "Stream Chain",
				Owner:         ownerID,
				Published:     true,
				FavoriteCount: 5,
			},
			draft: {
				UUID:          draft,
				Name:          "Secret Draft",
				Owner:         ownerID,
				Published:     false,
				FavoriteCount: 99,
			},
			otherPub: {
				UUID:          otherPub,
				Name:          "Other Chain",
				Owner:         otherOwnerID,
				Published:     true,
				FavoriteCount: 1,
			},
		},
	}
	userRepo := &fakeUserRepo{
		users: map[uuid.UUID]*models.User{
			ownerID: {
				UUID:     ownerID,
				Username: "duhruh",
				Email:    "private@example.com",
				PhotoURL: "https://duhruh.me/ducks/assets/ducks-icon.png",
			},
			otherOwnerID: {
				UUID:     otherOwnerID,
				Username: "someone",
				Email:    "other@example.com",
			},
		},
	}

	t.Run("returns 503 when repos are nil", func(t *testing.T) {
		mux := runtime.NewServeMux()
		if err := servePublicCreator(mux, nil, nil, nil); err != nil {
			t.Fatalf("servePublicCreator() error = %v", err)
		}
		req := httptest.NewRequest(http.MethodGet, "/v1/public/creators/"+ownerID.String(), nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusServiceUnavailable {
			t.Fatalf("status = %d, want 503", rec.Code)
		}
	})

	mux := runtime.NewServeMux()
	if err := servePublicCreator(mux, graphRepo, userRepo, nil); err != nil {
		t.Fatalf("servePublicCreator() error = %v", err)
	}

	assertCreatorResponse := func(t *testing.T, rec *httptest.ResponseRecorder) {
		t.Helper()
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200 (body=%s)", rec.Code, rec.Body.String())
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "public, max-age=60" {
			t.Errorf("Cache-Control = %q, want public, max-age=60", cc)
		}
		body := rec.Body.String()
		for _, want := range []string{
			`"username":"duhruh"`,
			`"chainCount":2`,
			`"totalFavorites":9`,
			`"name":"Vocal Chain"`,
			`"name":"Stream Chain"`,
		} {
			if !strings.Contains(body, want) {
				t.Errorf("response missing %s: %s", want, body)
			}
		}
		for _, forbid := range []string{"private@example.com", "Secret Draft", "Other Chain"} {
			if strings.Contains(body, forbid) {
				t.Errorf("response leaked %s: %s", forbid, body)
			}
		}
	}

	t.Run("returns 200 by UUID", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/v1/public/creators/"+ownerID.String(), nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		assertCreatorResponse(t, rec)
	})

	t.Run("returns 200 by username case-insensitively", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/v1/public/creators/DUHRUH", nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		assertCreatorResponse(t, rec)
	})

	t.Run("returns 404 for unknown UUID", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/v1/public/creators/"+uuid.New().String(), nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("status = %d, want 404", rec.Code)
		}
	})

	t.Run("returns 404 for unknown username", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/v1/public/creators/nobody_here", nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("status = %d, want 404", rec.Code)
		}
	})
}
