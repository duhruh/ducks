package auth

import (
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/duhruh/ducks/backend/pkg/models"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

const firebaseCertsURL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"

var (
	// DucksFirebaseNamespace is the fixed UUIDv5 namespace used to deterministically
	// map Firebase Authentication string UIDs to Ducks user UUIDs.
	DucksFirebaseNamespace = uuid.MustParse("9f3b8c1e-4b2a-5d6e-8f1a-2c3d4e5f6a7b")

	maxAgeRegex = regexp.MustCompile(`max-age=(\d+)`)
)

// FirebaseUIDToUUID deterministically maps a Firebase UID string to a UUIDv5.
func FirebaseUIDToUUID(uid string) uuid.UUID {
	return uuid.NewSHA1(DucksFirebaseNamespace, []byte(uid))
}

// CertFetcher returns a map of key ID (kid) -> *rsa.PublicKey and a cache expiry time.
type CertFetcher func() (map[string]*rsa.PublicKey, time.Time, error)

// FirebaseTokenVerifier verifies Firebase Authentication ID tokens (RS256 JWTs)
// per Google's official verification specification.
type FirebaseTokenVerifier struct {
	projectID   string
	fetchCerts  CertFetcher
	now         func() time.Time
	mu          sync.RWMutex
	certs       map[string]*rsa.PublicKey
	certsExpiry time.Time
}

// NewFirebaseTokenVerifier constructs a verifier using Google's public securetoken certs.
func NewFirebaseTokenVerifier(projectID string) *FirebaseTokenVerifier {
	client := &http.Client{Timeout: 10 * time.Second}
	return NewFirebaseTokenVerifierWithFetcher(projectID, defaultFirebaseCertFetcher(client, firebaseCertsURL))
}

// NewFirebaseTokenVerifierWithFetcher constructs a verifier with a custom cert fetcher (for tests).
func NewFirebaseTokenVerifierWithFetcher(projectID string, fetcher CertFetcher) *FirebaseTokenVerifier {
	return &FirebaseTokenVerifier{
		projectID:  strings.TrimSpace(projectID),
		fetchCerts: fetcher,
		now:        time.Now,
	}
}

func defaultFirebaseCertFetcher(client *http.Client, url string) CertFetcher {
	return func() (map[string]*rsa.PublicKey, time.Time, error) {
		resp, err := client.Get(url)
		if err != nil {
			return nil, time.Time{}, fmt.Errorf("fetch firebase public certs: %w", err)
		}
		defer resp.Body.Close()

		if resp.StatusCode != http.StatusOK {
			return nil, time.Time{}, fmt.Errorf("fetch firebase public certs: unexpected status %d", resp.StatusCode)
		}

		var raw map[string]string
		if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
			return nil, time.Time{}, fmt.Errorf("decode firebase public certs: %w", err)
		}

		certs := make(map[string]*rsa.PublicKey, len(raw))
		for kid, pemStr := range raw {
			key, err := parseRSAPublicKeyFromPEMCert(pemStr)
			if err != nil {
				return nil, time.Time{}, fmt.Errorf("parse firebase cert %q: %w", kid, err)
			}
			certs[kid] = key
		}

		ttl := time.Hour
		if m := maxAgeRegex.FindStringSubmatch(resp.Header.Get("Cache-Control")); len(m) == 2 {
			if secs, err := strconv.Atoi(m[1]); err == nil && secs > 0 {
				ttl = time.Duration(secs) * time.Second
			}
		}

		return certs, time.Now().Add(ttl), nil
	}
}

func parseRSAPublicKeyFromPEMCert(pemStr string) (*rsa.PublicKey, error) {
	block, _ := pem.Decode([]byte(pemStr))
	if block == nil {
		return nil, errors.New("no PEM block found")
	}
	cert, err := x509.ParseCertificate(block.Bytes)
	if err != nil {
		return nil, err
	}
	pub, ok := cert.PublicKey.(*rsa.PublicKey)
	if !ok {
		return nil, errors.New("certificate public key is not RSA")
	}
	return pub, nil
}

func (v *FirebaseTokenVerifier) getPublicKey(kid string) (*rsa.PublicKey, error) {
	now := v.now()

	v.mu.RLock()
	if now.Before(v.certsExpiry) && v.certs != nil {
		key, ok := v.certs[kid]
		v.mu.RUnlock()
		if ok {
			return key, nil
		}
		// Unknown kid with valid cache: fall through to force a single refresh.
	} else {
		v.mu.RUnlock()
	}

	v.mu.Lock()
	defer v.mu.Unlock()

	// Double-check after acquiring write lock if another goroutine refreshed.
	if now.Before(v.certsExpiry) && v.certs != nil {
		if key, ok := v.certs[kid]; ok {
			return key, nil
		}
	}

	certs, expiry, err := v.fetchCerts()
	if err != nil {
		return nil, err
	}
	v.certs = certs
	v.certsExpiry = expiry

	key, ok := v.certs[kid]
	if !ok {
		return nil, fmt.Errorf("unknown firebase cert kid %q", kid)
	}
	return key, nil
}

// Verify validates a Firebase ID token and maps it to Ducks UserClaims.
func (v *FirebaseTokenVerifier) Verify(accessToken string) (*UserClaims, error) {
	if v.projectID == "" {
		return nil, errors.New("firebase project ID is not configured")
	}
	if strings.TrimSpace(accessToken) == "" {
		return nil, errors.New("empty firebase token")
	}

	expectedIssuer := "https://securetoken.google.com/" + v.projectID

	claims := jwt.MapClaims{}
	token, err := jwt.ParseWithClaims(
		accessToken,
		claims,
		func(t *jwt.Token) (interface{}, error) {
			if t.Method.Alg() != jwt.SigningMethodRS256.Alg() {
				return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
			}
			kid, ok := t.Header["kid"].(string)
			if !ok || kid == "" {
				return nil, errors.New("missing kid header")
			}
			return v.getPublicKey(kid)
		},
		jwt.WithAudience(v.projectID),
		jwt.WithIssuer(expectedIssuer),
		jwt.WithLeeway(5*time.Second),
		jwt.WithTimeFunc(v.now),
		jwt.WithIssuedAt(),
		jwt.WithExpirationRequired(),
		jwt.WithValidMethods([]string{jwt.SigningMethodRS256.Alg()}),
	)
	if err != nil || !token.Valid {
		return nil, fmt.Errorf("invalid firebase token: %w", err)
	}

	sub, err := claims.GetSubject()
	if err != nil || strings.TrimSpace(sub) == "" {
		return nil, errors.New("firebase token missing subject")
	}

	email, _ := claims["email"].(string)
	username, _ := claims["name"].(string)
	if strings.TrimSpace(username) == "" && email != "" {
		if idx := strings.Index(email, "@"); idx > 0 {
			username = email[:idx]
		}
	}

	role, _ := claims["role"].(string)
	if strings.TrimSpace(role) == "" {
		role = models.UserRole.String()
	}

	return &UserClaims{
		UUID:     FirebaseUIDToUUID(sub),
		Username: username,
		Email:    email,
		Role:     role,
	}, nil
}
