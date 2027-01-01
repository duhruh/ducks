package email

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
)

const (
	defaultMaxPerEmail = 5
	defaultMaxPerIP    = 20
	defaultRateWindow  = 10 * time.Minute
)

// ErrRateLimited is returned when a sender key exceeds its sliding-window quota.
var ErrRateLimited = errors.New("too many email requests; please try again later")

// Service orchestrates Firebase OOB link generation, HTML/text rendering, and delivery.
type Service struct {
	links       OOBLinkGenerator
	sender      Sender
	from        string
	now         func() time.Time
	maxPerEmail int
	maxPerIP    int
	window      time.Duration

	mu      sync.Mutex
	buckets map[string][]time.Time
}

// NewService constructs an auth email service.
func NewService(links OOBLinkGenerator, sender Sender, from string) *Service {
	return &Service{
		links:       links,
		sender:      sender,
		from:        strings.TrimSpace(from),
		now:         time.Now,
		maxPerEmail: defaultMaxPerEmail,
		maxPerIP:    defaultMaxPerIP,
		window:      defaultRateWindow,
		buckets:     make(map[string][]time.Time),
	}
}

func (s *Service) allow(key string, limit int) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := s.now()
	cutoff := now.Add(-s.window)

	existing := s.buckets[key]
	kept := existing[:0]
	for _, ts := range existing {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= limit {
		s.buckets[key] = kept
		return false
	}
	s.buckets[key] = append(kept, now)
	return true
}

func validateEmail(raw string) (string, error) {
	email := strings.TrimSpace(raw)
	if email == "" || !strings.Contains(email, "@") {
		return "", errors.New("valid email address is required")
	}
	return email, nil
}

// SendVerificationEmail generates a Firebase verification link and sends the Ducks HTML email.
func (s *Service) SendVerificationEmail(ctx context.Context, toEmail, displayName string) error {
	targetEmail, err := validateEmail(toEmail)
	if err != nil {
		return err
	}
	if !s.allow("verify:email:"+strings.ToLower(targetEmail), s.maxPerEmail) {
		return ErrRateLimited
	}

	link, err := s.links.GenerateLink(ctx, RequestTypeVerifyEmail, targetEmail)
	if err != nil {
		return fmt.Errorf("generate verification link: %w", err)
	}

	subject, htmlBody, textBody := RenderVerifyEmail(displayName, link)
	if _, err := s.sender.Send(ctx, Message{
		From:    s.from,
		To:      targetEmail,
		Subject: subject,
		HTML:    htmlBody,
		Text:    textBody,
	}); err != nil {
		return fmt.Errorf("send verification email: %w", err)
	}
	return nil
}

// SendPasswordResetEmail generates a Firebase password reset link and sends the Ducks HTML email.
// Missing accounts return nil silently to avoid account enumeration.
func (s *Service) SendPasswordResetEmail(ctx context.Context, toEmail, clientIP string) error {
	targetEmail, err := validateEmail(toEmail)
	if err != nil {
		return err
	}
	if ip := strings.TrimSpace(clientIP); ip != "" {
		if !s.allow("reset:ip:"+ip, s.maxPerIP) {
			return ErrRateLimited
		}
	}
	if !s.allow("reset:email:"+strings.ToLower(targetEmail), s.maxPerEmail) {
		return ErrRateLimited
	}

	link, err := s.links.GenerateLink(ctx, RequestTypePasswordReset, targetEmail)
	if err != nil {
		if errors.Is(err, ErrEmailNotFound) {
			return nil
		}
		return fmt.Errorf("generate password reset link: %w", err)
	}

	subject, htmlBody, textBody := RenderPasswordReset(targetEmail, link)
	if _, err := s.sender.Send(ctx, Message{
		From:    s.from,
		To:      targetEmail,
		Subject: subject,
		HTML:    htmlBody,
		Text:    textBody,
	}); err != nil {
		return fmt.Errorf("send password reset email: %w", err)
	}
	return nil
}
