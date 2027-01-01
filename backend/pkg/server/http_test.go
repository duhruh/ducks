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
