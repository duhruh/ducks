package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"

	"github.com/duhruh/ducks/backend/pkg/auth"
	"github.com/duhruh/ducks/backend/pkg/config"
	"github.com/duhruh/ducks/backend/pkg/email"
	as "github.com/duhruh/ducks/backend/proto/v1/auth"
	ps "github.com/duhruh/ducks/backend/proto/v1/graph"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"github.com/rs/cors"
	log "github.com/sirupsen/logrus"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

const defaultOpenAPISpecDir = "/app/api/openapi-spec"

func GenerateHTTPWaitGroup(
	appConfig *config.Config,
	logger log.FieldLogger,
	listener net.Listener,
	grpcEndpoint string,
	tokenVerifier auth.TokenVerifier,
	emailService *email.Service,
) WaitGroupServerGenerator {
	return func(wg *sync.WaitGroup) {
		defer wg.Done()
		err := RunHTTP(appConfig, logger, listener, grpcEndpoint, tokenVerifier, emailService)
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
	tokenVerifier auth.TokenVerifier,
	emailService *email.Service,
) error {
	mux := runtime.NewServeMux()

	err := serveHealth(mux)
	if err != nil {
		return err
	}

	err = serveAuthEmail(mux, tokenVerifier, emailService, logger)
	if err != nil {
		return err
	}

	err = serveOpenAPI(mux, appConfig.Gateway.OpenAPISpecDir, logger)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	dialOptions := []grpc.DialOption{}

	if appConfig.GRPC.EnableTLS {
		creds, err := loadTLSCredentials(appConfig.GRPC.Certs)
		if err != nil {
			logger.Panicf("couldn't load tls credentials for http->grpc connection: %v", err)
		}
		dialOptions = append(dialOptions, grpc.WithTransportCredentials(creds))
	} else {
		dialOptions = append(dialOptions, grpc.WithTransportCredentials(insecure.NewCredentials()))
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

	handler := withCORS(mux, appConfig.Gateway.AllowedOrigins)
	if appConfig.Gateway.EnableTLS {
		return http.ServeTLS(listener, handler, appConfig.Gateway.Certs.ServerCert, appConfig.Gateway.Certs.ServerKey)
	}

	return http.Serve(listener, handler)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func extractBearerToken(r *http.Request) string {
	raw := strings.TrimSpace(r.Header.Get("Authorization"))
	if len(raw) >= 7 && strings.EqualFold(raw[:7], "Bearer ") {
		return strings.TrimSpace(raw[7:])
	}
	return ""
}

func extractClientIP(r *http.Request) string {
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		if first, _, ok := strings.Cut(xff, ","); ok {
			return strings.TrimSpace(first)
		}
		return xff
	}
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err == nil {
		return host
	}
	return strings.TrimSpace(r.RemoteAddr)
}

func serveAuthEmail(
	mux *runtime.ServeMux,
	tokenVerifier auth.TokenVerifier,
	emailService *email.Service,
	logger log.FieldLogger,
) error {
	if err := mux.HandlePath("POST", "/v1/auth/send-verification-email", func(w http.ResponseWriter, r *http.Request, _ map[string]string) {
		if emailService == nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "email service not configured"})
			return
		}
		token := extractBearerToken(r)
		if token == "" || tokenVerifier == nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "authorization token required"})
			return
		}
		claims, err := tokenVerifier.Verify(token)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid authorization token"})
			return
		}
		if strings.TrimSpace(claims.Email) == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "authenticated user has no email address"})
			return
		}

		if err := emailService.SendVerificationEmail(r.Context(), claims.Email, claims.Username); err != nil {
			if errors.Is(err, email.ErrRateLimited) {
				writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": err.Error()})
				return
			}
			if logger != nil {
				logger.WithError(err).Error("Failed to send verification email")
			}
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "failed to send verification email"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "sent"})
	}); err != nil {
		return err
	}

	return mux.HandlePath("POST", "/v1/auth/send-password-reset", func(w http.ResponseWriter, r *http.Request, _ map[string]string) {
		if emailService == nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "email service not configured"})
			return
		}
		var req struct {
			Email string `json:"email"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
			return
		}
		target := strings.TrimSpace(req.Email)
		if target == "" || !strings.Contains(target, "@") {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "valid email address is required"})
			return
		}

		if err := emailService.SendPasswordResetEmail(r.Context(), target, extractClientIP(r)); err != nil {
			if errors.Is(err, email.ErrRateLimited) {
				writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": err.Error()})
				return
			}
			if logger != nil {
				logger.WithError(err).Error("Failed to send password reset email")
			}
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "failed to send password reset email"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
}

func serveHealth(mux *runtime.ServeMux) error {
	handler := func(w http.ResponseWriter, r *http.Request, pathParams map[string]string) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	}
	if err := mux.HandlePath("GET", "/health", handler); err != nil {
		return err
	}
	return mux.HandlePath("GET", "/healthz", handler)
}

func serveOpenAPI(mux *runtime.ServeMux, specDir string, logger log.FieldLogger) error {
	if specDir == "" {
		specDir = defaultOpenAPISpecDir
	}

	info, err := os.Stat(specDir)
	if err != nil || !info.IsDir() {
		if logger != nil {
			logger.WithField("dir", specDir).Warn("OpenAPI spec directory not found, skipping /api/spec/ routes")
		}
		return nil
	}

	fs := http.FileServer(http.Dir(specDir))
	return mux.HandlePath("GET", "/api/spec/*", generateGRPCHandlerFunc(http.StripPrefix("/api/spec/", fs)))
}

func withCORS(mux *runtime.ServeMux, allowedOrigins []string) http.Handler {
	if len(allowedOrigins) == 0 {
		return cors.AllowAll().Handler(mux)
	}
	return cors.New(cors.Options{
		AllowedOrigins:   allowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Authorization", "Content-Type"},
		AllowCredentials: true,
	}).Handler(mux)
}

func generateGRPCHandlerFunc(h http.Handler) runtime.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request, pathParams map[string]string) {
		h.ServeHTTP(w, r)
	}
}
