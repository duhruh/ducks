package email

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"google.golang.org/api/option"
	htransport "google.golang.org/api/transport/http"
)

const (
	RequestTypeVerifyEmail   = "VERIFY_EMAIL"
	RequestTypePasswordReset = "PASSWORD_RESET"
	identityToolkitScope     = "https://www.googleapis.com/auth/identitytoolkit"
)

// ErrEmailNotFound indicates Firebase Authentication has no account for the requested email.
var ErrEmailNotFound = errors.New("email not found")

// OOBLinkGenerator creates out-of-band Firebase Authentication action links without sending email.
type OOBLinkGenerator interface {
	GenerateLink(ctx context.Context, requestType, email string) (string, error)
}

// IdentityToolkitLinkGenerator calls Identity Toolkit's accounts:sendOobCode endpoint
// with returnOobLink=true using Application Default Credentials.
type IdentityToolkitLinkGenerator struct {
	projectID string
	endpoint  string
	client    *http.Client
}

// NewIdentityToolkitLinkGenerator builds a generator authenticated with ADC.
func NewIdentityToolkitLinkGenerator(ctx context.Context, projectID string) (*IdentityToolkitLinkGenerator, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		return nil, errors.New("firebase project ID is required")
	}
	client, _, err := htransport.NewClient(ctx, option.WithScopes(identityToolkitScope))
	if err != nil {
		return nil, fmt.Errorf("create identity toolkit http client: %w", err)
	}
	endpoint := fmt.Sprintf("https://identitytoolkit.googleapis.com/v1/projects/%s/accounts:sendOobCode", projectID)
	return NewIdentityToolkitLinkGeneratorWithClient(projectID, endpoint, client), nil
}

// NewIdentityToolkitLinkGeneratorWithClient builds a generator with an injected HTTP client and endpoint.
func NewIdentityToolkitLinkGeneratorWithClient(projectID, endpoint string, client *http.Client) *IdentityToolkitLinkGenerator {
	return &IdentityToolkitLinkGenerator{
		projectID: strings.TrimSpace(projectID),
		endpoint:  strings.TrimSpace(endpoint),
		client:    client,
	}
}

func (g *IdentityToolkitLinkGenerator) GenerateLink(ctx context.Context, requestType, email string) (string, error) {
	payload := struct {
		RequestType   string `json:"requestType"`
		Email         string `json:"email"`
		ReturnOOBLink bool   `json:"returnOobLink"`
	}{
		RequestType:   requestType,
		Email:         strings.TrimSpace(email),
		ReturnOOBLink: true,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("marshal sendOobCode request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.endpoint, bytes.NewReader(body))
	if err != nil {
		return "", fmt.Errorf("build sendOobCode request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	if g.projectID != "" {
		req.Header.Set("x-goog-user-project", g.projectID)
	}

	resp, err := g.client.Do(req)
	if err != nil {
		return "", fmt.Errorf("call sendOobCode: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", fmt.Errorf("read sendOobCode response: %w", err)
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		if resp.StatusCode == http.StatusBadRequest && strings.Contains(string(respBody), "EMAIL_NOT_FOUND") {
			return "", ErrEmailNotFound
		}
		return "", fmt.Errorf("sendOobCode returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	var result struct {
		OOBLink string `json:"oobLink"`
	}
	if err := json.Unmarshal(respBody, &result); err != nil {
		return "", fmt.Errorf("decode sendOobCode response: %w", err)
	}
	if strings.TrimSpace(result.OOBLink) == "" {
		return "", errors.New("sendOobCode response missing oobLink")
	}
	return result.OOBLink, nil
}
