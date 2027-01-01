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
	"github.com/duhruh/ducks/backend/pkg/graph"
	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/duhruh/ducks/backend/pkg/prefs"
	as "github.com/duhruh/ducks/backend/proto/v1/auth"
	ps "github.com/duhruh/ducks/backend/proto/v1/graph"
	"github.com/google/uuid"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"github.com/rs/cors"
	log "github.com/sirupsen/logrus"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/protobuf/encoding/protojson"
)

const defaultOpenAPISpecDir = "/app/api/openapi-spec"

func GenerateHTTPWaitGroup(
	appConfig *config.Config,
	logger log.FieldLogger,
	listener net.Listener,
	grpcEndpoint string,
	tokenVerifier auth.TokenVerifier,
	emailService *email.Service,
	prefsStore prefs.Store,
	graphRepo graph.GraphRepository,
	userRepo auth.UserRepository,
) WaitGroupServerGenerator {
	return func(wg *sync.WaitGroup) {
		defer wg.Done()
		err := RunHTTP(appConfig, logger, listener, grpcEndpoint, tokenVerifier, emailService, prefsStore, graphRepo, userRepo)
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
	prefsStore prefs.Store,
	graphRepo graph.GraphRepository,
	userRepo auth.UserRepository,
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

	err = serveUserPreferences(mux, tokenVerifier, prefsStore, logger)
	if err != nil {
		return err
	}

	err = servePublicGraph(mux, graphRepo, userRepo, logger)
	if err != nil {
		return err
	}

	err = servePublicCreator(mux, graphRepo, userRepo, logger)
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

func serveUserPreferences(
	mux *runtime.ServeMux,
	tokenVerifier auth.TokenVerifier,
	prefsStore prefs.Store,
	logger log.FieldLogger,
) error {
	authorize := func(w http.ResponseWriter, r *http.Request) (*auth.UserClaims, bool) {
		if prefsStore == nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "preferences store not configured"})
			return nil, false
		}
		token := extractBearerToken(r)
		if token == "" || tokenVerifier == nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "authorization token required"})
			return nil, false
		}
		claims, err := tokenVerifier.Verify(token)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid authorization token"})
			return nil, false
		}
		return claims, true
	}

	if err := mux.HandlePath("GET", "/v1/user/preferences", func(w http.ResponseWriter, r *http.Request, _ map[string]string) {
		claims, ok := authorize(w, r)
		if !ok {
			return
		}
		doc, err := prefsStore.Get(r.Context(), claims.UUID)
		if err != nil {
			if logger != nil {
				logger.WithError(err).Error("Failed to read user preferences")
			}
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load preferences"})
			return
		}
		if doc == nil {
			writeJSON(w, http.StatusOK, map[string]any{"preferences": nil, "updatedAt": ""})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"preferences": doc.Preferences,
			"updatedAt":   doc.UpdatedAt.UTC().Format("2006-01-02T15:04:05Z07:00"),
		})
	}); err != nil {
		return err
	}

	return mux.HandlePath("PUT", "/v1/user/preferences", func(w http.ResponseWriter, r *http.Request, _ map[string]string) {
		claims, ok := authorize(w, r)
		if !ok {
			return
		}
		var req struct {
			Preferences json.RawMessage `json:"preferences"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 128*1024)).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
			return
		}
		trimmed := strings.TrimSpace(string(req.Preferences))
		if trimmed == "" || !strings.HasPrefix(trimmed, "{") || !json.Valid(req.Preferences) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "preferences must be a JSON object"})
			return
		}
		doc, err := prefsStore.Save(r.Context(), claims.UUID, req.Preferences)
		if err != nil {
			if logger != nil {
				logger.WithError(err).Error("Failed to save user preferences")
			}
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save preferences"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"status":    "ok",
			"updatedAt": doc.UpdatedAt.UTC().Format("2006-01-02T15:04:05Z07:00"),
		})
	})
}

func servePublicGraph(
	mux *runtime.ServeMux,
	graphRepo graph.GraphRepository,
	userRepo auth.UserRepository,
	logger log.FieldLogger,
) error {
	marshaler := protojson.MarshalOptions{
		UseProtoNames:   false,
		EmitUnpopulated: false,
	}
	return mux.HandlePath("GET", "/v1/public/graphs/{uuid}", func(w http.ResponseWriter, r *http.Request, pathParams map[string]string) {
		if graphRepo == nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "graph repository not configured"})
			return
		}
		rawID := strings.TrimSpace(pathParams["uuid"])
		graphID, err := uuid.Parse(rawID)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid graph uuid"})
			return
		}
		g, err := graphRepo.Find(graphID)
		if err != nil || g == nil || !g.Published {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "graph not found"})
			return
		}
		graphProto, err := g.Proto()
		if err != nil {
			if logger != nil {
				logger.WithError(err).Error("Failed to convert public graph to proto")
			}
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load graph"})
			return
		}
		if userRepo != nil && g.Owner != uuid.Nil {
			if owner, findErr := userRepo.Find(g.Owner); findErr == nil && owner != nil {
				graphProto.OwnerUsername = owner.Username
				graphProto.OwnerPhotoUrl = owner.PhotoURL
			}
		}
		raw, err := marshaler.Marshal(graphProto)
		if err != nil {
			if logger != nil {
				logger.WithError(err).Error("Failed to marshal public graph")
			}
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to marshal graph"})
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=60")
		writeJSON(w, http.StatusOK, map[string]json.RawMessage{"graph": raw})
	})
}

func servePublicCreator(
	mux *runtime.ServeMux,
	graphRepo graph.GraphRepository,
	userRepo auth.UserRepository,
	logger log.FieldLogger,
) error {
	marshaler := protojson.MarshalOptions{
		UseProtoNames:   false,
		EmitUnpopulated: false,
	}
	type publicCreatorSummary struct {
		UUID           string `json:"uuid"`
		Username       string `json:"username"`
		PhotoURL       string `json:"photoUrl,omitempty"`
		ChainCount     int    `json:"chainCount"`
		TotalFavorites int    `json:"totalFavorites"`
	}
	return mux.HandlePath("GET", "/v1/public/creators/{identifier}", func(w http.ResponseWriter, r *http.Request, pathParams map[string]string) {
		if graphRepo == nil || userRepo == nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "creator profile service not configured"})
			return
		}
		identifier := strings.TrimSpace(pathParams["identifier"])
		if identifier == "" || len(identifier) > 64 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid creator identifier"})
			return
		}

		var owner *models.User
		if parsedID, err := uuid.Parse(identifier); err == nil {
			found, findErr := userRepo.Find(parsedID)
			if findErr != nil || found == nil {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "creator not found"})
				return
			}
			owner = found
		} else {
			pubGraphs, listErr := graphRepo.List(0, nil, false)
			if listErr != nil {
				if logger != nil {
					logger.WithError(listErr).Error("Failed to list public graphs for creator lookup")
				}
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load creator"})
				return
			}
			ownerCache := make(map[uuid.UUID]*models.User)
			for _, g := range pubGraphs {
				if !g.Published || g.Owner == uuid.Nil {
					continue
				}
				candidate, ok := ownerCache[g.Owner]
				if !ok {
					found, findErr := userRepo.Find(g.Owner)
					if findErr == nil {
						candidate = found
					}
					ownerCache[g.Owner] = candidate
				}
				if candidate != nil && strings.EqualFold(strings.TrimSpace(candidate.Username), identifier) {
					owner = candidate
					break
				}
			}
			if owner == nil {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "creator not found"})
				return
			}
		}

		ownerID := owner.UUID
		graphs, err := graphRepo.List(0, &ownerID, false)
		if err != nil {
			if logger != nil {
				logger.WithError(err).Error("Failed to list creator published graphs")
			}
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load creator chains"})
			return
		}

		rawGraphs := make([]json.RawMessage, 0, len(graphs))
		totalFavorites := 0
		for i := range graphs {
			g := &graphs[i]
			if !g.Published {
				continue
			}
			graphProto, protoErr := g.Proto()
			if protoErr != nil {
				if logger != nil {
					logger.WithError(protoErr).Error("Failed to convert creator graph to proto")
				}
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load creator chains"})
				return
			}
			graphProto.OwnerUsername = owner.Username
			graphProto.OwnerPhotoUrl = owner.PhotoURL
			raw, marshalErr := marshaler.Marshal(graphProto)
			if marshalErr != nil {
				if logger != nil {
					logger.WithError(marshalErr).Error("Failed to marshal creator graph")
				}
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to marshal creator chains"})
				return
			}
			rawGraphs = append(rawGraphs, raw)
			totalFavorites += int(g.FavoriteCount)
		}

		w.Header().Set("Cache-Control", "public, max-age=60")
		writeJSON(w, http.StatusOK, map[string]any{
			"creator": publicCreatorSummary{
				UUID:           owner.UUID.String(),
				Username:       owner.Username,
				PhotoURL:       owner.PhotoURL,
				ChainCount:     len(rawGraphs),
				TotalFavorites: totalFavorites,
			},
			"graphs": rawGraphs,
		})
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
