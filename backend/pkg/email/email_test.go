package email

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestRenderVerifyEmail(t *testing.T) {
	subject, htmlBody, textBody := RenderVerifyEmail(`<script>alert("x")</script>`, "https://ducks-duhruh.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=abc")
	if subject != "Verify your Ducks email address" {
		t.Fatalf("unexpected subject: %q", subject)
	}
	for _, want := range []string{"DUCKS", "The Ducks team", "https://duhruh.me/ducks/assets/ducks-icon.png", "&lt;script&gt;", "oobCode=abc"} {
		if !strings.Contains(htmlBody, want) {
			t.Errorf("htmlBody missing %q", want)
		}
	}
	for _, forbidden := range []string{"%APP_NAME%", "%DISPLAY_NAME%", "%LINK%", "<script>alert"} {
		if strings.Contains(htmlBody, forbidden) {
			t.Errorf("htmlBody unexpectedly contained %q", forbidden)
		}
	}
	if !strings.Contains(textBody, "The Ducks team") || !strings.Contains(textBody, "oobCode=abc") {
		t.Errorf("textBody missing expected content: %q", textBody)
	}

	_, fallbackHTML, fallbackText := RenderVerifyEmail("   ", "https://example.com/verify")
	if !strings.Contains(fallbackHTML, "Welcome to Ducks, there!") {
		t.Errorf("expected blank display name fallback in HTML")
	}
	if !strings.Contains(fallbackText, "Welcome to Ducks, there!") {
		t.Errorf("expected blank display name fallback in text")
	}
}

func TestRenderPasswordReset(t *testing.T) {
	subject, htmlBody, textBody := RenderPasswordReset("user@ducks.audio", "https://example.com/reset?code=123")
	if subject != "Reset your Ducks password" {
		t.Fatalf("unexpected subject: %q", subject)
	}
	for _, want := range []string{"DUCKS", "The Ducks team", "https://duhruh.me/ducks/assets/ducks-icon.png", "user@ducks.audio", "code=123"} {
		if !strings.Contains(htmlBody, want) {
			t.Errorf("htmlBody missing %q", want)
		}
	}
	for _, forbidden := range []string{"%APP_NAME%", "%EMAIL%", "%LINK%", "ducks-duhruh"} {
		if strings.Contains(htmlBody, forbidden) {
			t.Errorf("htmlBody unexpectedly contained %q", forbidden)
		}
	}
	if !strings.Contains(textBody, "The Ducks team") || !strings.Contains(textBody, "user@ducks.audio") {
		t.Errorf("textBody missing expected content: %q", textBody)
	}
}

func TestIdentityToolkitLinkGenerator(t *testing.T) {
	t.Run("returns oobLink on success", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodPost {
				t.Errorf("method = %s, want POST", r.Method)
			}
			if got := r.Header.Get("x-goog-user-project"); got != "ducks-test" {
				t.Errorf("x-goog-user-project = %q, want ducks-test", got)
			}
			var body map[string]any
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatalf("decode body: %v", err)
			}
			if body["requestType"] != RequestTypeVerifyEmail || body["email"] != "a@b.com" || body["returnOobLink"] != true {
				t.Errorf("unexpected payload: %+v", body)
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"oobLink":"https://example.com/oob"}`)
		}))
		defer srv.Close()

		gen := NewIdentityToolkitLinkGeneratorWithClient("ducks-test", srv.URL, srv.Client())
		link, err := gen.GenerateLink(context.Background(), RequestTypeVerifyEmail, "a@b.com")
		if err != nil {
			t.Fatalf("GenerateLink() error = %v", err)
		}
		if link != "https://example.com/oob" {
			t.Errorf("link = %q, want https://example.com/oob", link)
		}
	})

	t.Run("maps EMAIL_NOT_FOUND to ErrEmailNotFound", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = io.WriteString(w, `{"error":{"code":400,"message":"EMAIL_NOT_FOUND"}}`)
		}))
		defer srv.Close()

		gen := NewIdentityToolkitLinkGeneratorWithClient("ducks-test", srv.URL, srv.Client())
		_, err := gen.GenerateLink(context.Background(), RequestTypePasswordReset, "missing@b.com")
		if !errors.Is(err, ErrEmailNotFound) {
			t.Fatalf("error = %v, want ErrEmailNotFound", err)
		}
	})

	t.Run("returns error on non-2xx status", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusInternalServerError)
			_, _ = io.WriteString(w, `boom`)
		}))
		defer srv.Close()

		gen := NewIdentityToolkitLinkGeneratorWithClient("ducks-test", srv.URL, srv.Client())
		if _, err := gen.GenerateLink(context.Background(), RequestTypeVerifyEmail, "a@b.com"); err == nil {
			t.Fatal("expected error for HTTP 500")
		}
	})
}

func TestResendSender(t *testing.T) {
	const secretKey = "re_secret_unit_test_key"

	t.Run("sends expected payload and auth header", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if got := r.Header.Get("Authorization"); got != "Bearer "+secretKey {
				t.Errorf("Authorization = %q", got)
			}
			var body struct {
				From    string   `json:"from"`
				To      []string `json:"to"`
				Subject string   `json:"subject"`
				HTML    string   `json:"html"`
				Text    string   `json:"text"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatalf("decode body: %v", err)
			}
			if body.From != "Ducks <noreply@mail.ducks.duhruh.dev>" || len(body.To) != 1 || body.To[0] != "u@ducks.audio" {
				t.Errorf("unexpected envelope: %+v", body)
			}
			if body.Subject != "Hi" || body.HTML != "<b>Hi</b>" || body.Text != "Hi" {
				t.Errorf("unexpected content: %+v", body)
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"id":"email_123"}`)
		}))
		defer srv.Close()

		sender := NewResendSenderWithClient(secretKey, srv.URL, srv.Client())
		id, err := sender.Send(context.Background(), Message{
			From:    "Ducks <noreply@mail.ducks.duhruh.dev>",
			To:      "u@ducks.audio",
			Subject: "Hi",
			HTML:    "<b>Hi</b>",
			Text:    "Hi",
		})
		if err != nil {
			t.Fatalf("Send() error = %v", err)
		}
		if id != "email_123" {
			t.Errorf("id = %q, want email_123", id)
		}
	})

	t.Run("does not leak API key in error", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = io.WriteString(w, `{"message":"unauthorized"}`)
		}))
		defer srv.Close()

		sender := NewResendSenderWithClient(secretKey, srv.URL, srv.Client())
		_, err := sender.Send(context.Background(), Message{From: "a@b.com", To: "c@d.com"})
		if err == nil {
			t.Fatal("expected error for HTTP 401")
		}
		if strings.Contains(err.Error(), secretKey) {
			t.Fatalf("error leaked secret API key: %v", err)
		}
	})
}

type fakeLinkGen struct {
	link string
	err  error
}

func (f *fakeLinkGen) GenerateLink(ctx context.Context, requestType, email string) (string, error) {
	return f.link, f.err
}

type fakeSender struct {
	calls []Message
	err   error
}

func (f *fakeSender) Send(ctx context.Context, msg Message) (string, error) {
	f.calls = append(f.calls, msg)
	return "msg_1", f.err
}

func TestService(t *testing.T) {
	t.Run("sends verification email", func(t *testing.T) {
		links := &fakeLinkGen{link: "https://example.com/verify"}
		sender := &fakeSender{}
		svc := NewService(links, sender, "Ducks <noreply@mail.ducks.duhruh.dev>")

		if err := svc.SendVerificationEmail(context.Background(), "user@ducks.audio", "Ducky"); err != nil {
			t.Fatalf("SendVerificationEmail() error = %v", err)
		}
		if len(sender.calls) != 1 {
			t.Fatalf("expected 1 email sent, got %d", len(sender.calls))
		}
		if !strings.Contains(sender.calls[0].HTML, "Welcome to Ducks, Ducky!") {
			t.Errorf("unexpected html body")
		}
	})

	t.Run("password reset silently succeeds for unknown account", func(t *testing.T) {
		links := &fakeLinkGen{err: ErrEmailNotFound}
		sender := &fakeSender{}
		svc := NewService(links, sender, "Ducks <noreply@mail.ducks.duhruh.dev>")

		if err := svc.SendPasswordResetEmail(context.Background(), "nobody@ducks.audio", "1.2.3.4"); err != nil {
			t.Fatalf("SendPasswordResetEmail() error = %v, want nil", err)
		}
		if len(sender.calls) != 0 {
			t.Fatalf("expected 0 emails sent, got %d", len(sender.calls))
		}
	})

	t.Run("rate limits repeated sends per email", func(t *testing.T) {
		links := &fakeLinkGen{link: "https://example.com/reset"}
		sender := &fakeSender{}
		svc := NewService(links, sender, "Ducks <noreply@mail.ducks.duhruh.dev>")
		now := time.Now()
		svc.now = func() time.Time { return now }

		for i := 0; i < defaultMaxPerEmail; i++ {
			if err := svc.SendPasswordResetEmail(context.Background(), "repeat@ducks.audio", ""); err != nil {
				t.Fatalf("attempt %d error = %v", i, err)
			}
		}
		if err := svc.SendPasswordResetEmail(context.Background(), "repeat@ducks.audio", ""); !errors.Is(err, ErrRateLimited) {
			t.Fatalf("expected ErrRateLimited, got %v", err)
		}
		now = now.Add(defaultRateWindow + time.Second)
		if err := svc.SendPasswordResetEmail(context.Background(), "repeat@ducks.audio", ""); err != nil {
			t.Fatalf("expected send to succeed after window expiry, got %v", err)
		}
	})

	t.Run("rewrites firebaseapp action links to branded Ducks handler", func(t *testing.T) {
		raw := "https://ducks-duhruh.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=CODE123&apiKey=KEY&lang=en"
		links := &fakeLinkGen{link: raw}
		sender := &fakeSender{}
		svc := NewService(links, sender, "Ducks <noreply@mail.ducks.duhruh.dev>")

		if err := svc.SendVerificationEmail(context.Background(), "user@ducks.audio", "Ducky"); err != nil {
			t.Fatalf("SendVerificationEmail() error = %v", err)
		}
		msg := sender.calls[0]
		if !strings.Contains(msg.HTML, "https://duhruh.me/ducks/auth-action.html") || !strings.Contains(msg.Text, "https://duhruh.me/ducks/auth-action.html") {
			t.Errorf("expected rewritten action link in HTML and text:\nHTML=%s\nText=%s", msg.HTML, msg.Text)
		}
		if strings.Contains(msg.HTML, "firebaseapp.com") || strings.Contains(msg.Text, "firebaseapp.com") {
			t.Errorf("expected firebaseapp.com host to be stripped from sent email")
		}
	})
}

func TestRewriteActionLink(t *testing.T) {
	t.Run("rewrites verifyEmail link and preserves lang while stripping apiKey", func(t *testing.T) {
		raw := "https://ducks-duhruh.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=abc_123&apiKey=secret&lang=en"
		got := RewriteActionLink(raw, defaultActionPageURL)
		want := "https://duhruh.me/ducks/auth-action.html?lang=en&mode=verifyEmail&oobCode=abc_123"
		if got != want {
			t.Fatalf("got %q, want %q", got, want)
		}
	})

	t.Run("rewrites resetPassword link without lang", func(t *testing.T) {
		raw := "https://ducks-duhruh.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=xyz&apiKey=secret"
		got := RewriteActionLink(raw, defaultActionPageURL)
		want := "https://duhruh.me/ducks/auth-action.html?mode=resetPassword&oobCode=xyz"
		if got != want {
			t.Fatalf("got %q, want %q", got, want)
		}
	})

	t.Run("leaves link unchanged when mode or oobCode missing", func(t *testing.T) {
		raw := "https://example.com/custom?foo=bar"
		if got := RewriteActionLink(raw, defaultActionPageURL); got != raw {
			t.Fatalf("got %q, want %q", got, raw)
		}
	})
}
