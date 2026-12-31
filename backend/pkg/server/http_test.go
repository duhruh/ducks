package server

import (
	"net/http"
	"net/http/httptest"
	"testing"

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
