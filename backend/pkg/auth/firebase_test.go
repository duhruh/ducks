package auth

import (
	"crypto/rand"
	"crypto/rsa"
	"sync/atomic"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func generateTestRSAKey(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("GenerateKey() error = %v", err)
	}
	return key
}

func signFirebaseToken(t *testing.T, key *rsa.PrivateKey, kid string, claims jwt.MapClaims) string {
	t.Helper()
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	tok.Header["kid"] = kid
	signed, err := tok.SignedString(key)
	if err != nil {
		t.Fatalf("SignedString() error = %v", err)
	}
	return signed
}

func TestFirebaseUIDToUUID_Deterministic(t *testing.T) {
	a := FirebaseUIDToUUID("firebase-uid-123")
	b := FirebaseUIDToUUID("firebase-uid-123")
	c := FirebaseUIDToUUID("firebase-uid-456")

	if a != b {
		t.Errorf("expected deterministic UUID, got %v != %v", a, b)
	}
	if a == c {
		t.Errorf("expected distinct UUIDs for distinct UIDs, both %v", a)
	}
}

func TestFirebaseTokenVerifier_Verify(t *testing.T) {
	priv := generateTestRSAKey(t)
	projectID := "ducks-test-proj"
	now := time.Now().Truncate(time.Second)

	var fetches atomic.Int32
	verifier := NewFirebaseTokenVerifierWithFetcher(projectID, func() (map[string]*rsa.PublicKey, time.Time, error) {
		fetches.Add(1)
		return map[string]*rsa.PublicKey{"kid-1": &priv.PublicKey}, now.Add(time.Hour), nil
	})
	verifier.now = func() time.Time { return now }

	t.Run("accepts valid token and maps claims", func(t *testing.T) {
		raw := signFirebaseToken(t, priv, "kid-1", jwt.MapClaims{
			"iss":   "https://securetoken.google.com/" + projectID,
			"aud":   projectID,
			"sub":   "uid-abc",
			"email": "djquack@example.com",
			"name":  "DJ Quack",
			"iat":   now.Add(-time.Minute).Unix(),
			"exp":   now.Add(time.Hour).Unix(),
		})

		claims, err := verifier.Verify(raw)
		if err != nil {
			t.Fatalf("Verify() error = %v", err)
		}
		if claims.UUID != FirebaseUIDToUUID("uid-abc") {
			t.Errorf("UUID = %v, want %v", claims.UUID, FirebaseUIDToUUID("uid-abc"))
		}
		if claims.Email != "djquack@example.com" {
			t.Errorf("Email = %q, want djquack@example.com", claims.Email)
		}
		if claims.Username != "DJ Quack" {
			t.Errorf("Username = %q, want DJ Quack", claims.Username)
		}
		if claims.Role != "user" {
			t.Errorf("Role = %q, want user", claims.Role)
		}
	})

	t.Run("caches certs across verifications", func(t *testing.T) {
		raw := signFirebaseToken(t, priv, "kid-1", jwt.MapClaims{
			"iss":   "https://securetoken.google.com/" + projectID,
			"aud":   projectID,
			"sub":   "uid-xyz",
			"email": "quack@example.com",
			"iat":   now.Add(-time.Minute).Unix(),
			"exp":   now.Add(time.Hour).Unix(),
		})
		claims, err := verifier.Verify(raw)
		if err != nil {
			t.Fatalf("Verify() error = %v", err)
		}
		if claims.Username != "quack" {
			t.Errorf("Username fallback = %q, want quack", claims.Username)
		}
		if fetches.Load() != 1 {
			t.Errorf("expected 1 cert fetch due to caching, got %d", fetches.Load())
		}
	})

	t.Run("rejects wrong audience", func(t *testing.T) {
		raw := signFirebaseToken(t, priv, "kid-1", jwt.MapClaims{
			"iss": "https://securetoken.google.com/" + projectID,
			"aud": "other-project",
			"sub": "uid-abc",
			"iat": now.Add(-time.Minute).Unix(),
			"exp": now.Add(time.Hour).Unix(),
		})
		if _, err := verifier.Verify(raw); err == nil {
			t.Fatal("expected error for wrong audience")
		}
	})

	t.Run("rejects wrong issuer", func(t *testing.T) {
		raw := signFirebaseToken(t, priv, "kid-1", jwt.MapClaims{
			"iss": "https://securetoken.google.com/other-project",
			"aud": projectID,
			"sub": "uid-abc",
			"iat": now.Add(-time.Minute).Unix(),
			"exp": now.Add(time.Hour).Unix(),
		})
		if _, err := verifier.Verify(raw); err == nil {
			t.Fatal("expected error for wrong issuer")
		}
	})

	t.Run("rejects expired token", func(t *testing.T) {
		raw := signFirebaseToken(t, priv, "kid-1", jwt.MapClaims{
			"iss": "https://securetoken.google.com/" + projectID,
			"aud": projectID,
			"sub": "uid-abc",
			"iat": now.Add(-2 * time.Hour).Unix(),
			"exp": now.Add(-time.Minute).Unix(),
		})
		if _, err := verifier.Verify(raw); err == nil {
			t.Fatal("expected error for expired token")
		}
	})

	t.Run("rejects missing subject", func(t *testing.T) {
		raw := signFirebaseToken(t, priv, "kid-1", jwt.MapClaims{
			"iss": "https://securetoken.google.com/" + projectID,
			"aud": projectID,
			"iat": now.Add(-time.Minute).Unix(),
			"exp": now.Add(time.Hour).Unix(),
		})
		if _, err := verifier.Verify(raw); err == nil {
			t.Fatal("expected error for missing subject")
		}
	})

	t.Run("rejects HS256 token", func(t *testing.T) {
		tok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
			"iss": "https://securetoken.google.com/" + projectID,
			"aud": projectID,
			"sub": "uid-abc",
			"iat": now.Add(-time.Minute).Unix(),
			"exp": now.Add(time.Hour).Unix(),
		})
		raw, err := tok.SignedString([]byte("secret"))
		if err != nil {
			t.Fatalf("SignedString() error = %v", err)
		}
		if _, err := verifier.Verify(raw); err == nil {
			t.Fatal("expected error for HS256 token")
		}
	})

	t.Run("rejects future iat", func(t *testing.T) {
		raw := signFirebaseToken(t, priv, "kid-1", jwt.MapClaims{
			"iss": "https://securetoken.google.com/" + projectID,
			"aud": projectID,
			"sub": "uid-abc",
			"iat": now.Add(time.Minute).Unix(),
			"exp": now.Add(time.Hour).Unix(),
		})
		if _, err := verifier.Verify(raw); err == nil {
			t.Fatal("expected error for future iat")
		}
	})

	t.Run("rejects empty project id", func(t *testing.T) {
		empty := NewFirebaseTokenVerifierWithFetcher("", func() (map[string]*rsa.PublicKey, time.Time, error) {
			return nil, now.Add(time.Hour), nil
		})
		if _, err := empty.Verify("abc"); err == nil {
			t.Fatal("expected error when projectID is empty")
		}
	})
}
