package email

import (
	_ "embed"
	"fmt"
	"html"
	"strings"
)

//go:embed templates/verify_email.html
var verifyEmailTemplateHTML string

//go:embed templates/reset_password.html
var resetPasswordTemplateHTML string

//go:embed templates/ducks-icon.png
var DucksIconPNG []byte

// DucksIconPublicURL is the HTTPS URL used inside outbound emails.
const DucksIconPublicURL = "https://ducks.duhruh.dev/assets/ducks-icon.png"

// RenderVerifyEmail renders the Ducks-branded verification email in both HTML and plain text.
func RenderVerifyEmail(displayName, link string) (subject, htmlBody, textBody string) {
	name := strings.TrimSpace(displayName)
	if name == "" {
		name = "there"
	}

	subject = "Verify your Ducks email address"
	htmlBody = strings.ReplaceAll(verifyEmailTemplateHTML, "%DISPLAY_NAME%", html.EscapeString(name))
	htmlBody = strings.ReplaceAll(htmlBody, "%LINK%", html.EscapeString(link))

	textBody = fmt.Sprintf(
		"Welcome to Ducks, %s!\n\n"+
			"Verify your email address to finish setting up your Ducks account and start syncing and sharing audio chains:\n\n"+
			"%s\n\n"+
			"If you didn't create a Ducks account, you can safely ignore this email.\n\n"+
			"Thanks,\nThe Ducks team\n",
		name,
		link,
	)
	return subject, htmlBody, textBody
}

// RenderPasswordReset renders the Ducks-branded password reset email in both HTML and plain text.
func RenderPasswordReset(email, link string) (subject, htmlBody, textBody string) {
	targetEmail := strings.TrimSpace(email)

	subject = "Reset your Ducks password"
	htmlBody = strings.ReplaceAll(resetPasswordTemplateHTML, "%EMAIL%", html.EscapeString(targetEmail))
	htmlBody = strings.ReplaceAll(htmlBody, "%LINK%", html.EscapeString(link))

	textBody = fmt.Sprintf(
		"Reset your password\n\n"+
			"We received a request to reset the Ducks password for %s. Follow this link to choose a new password:\n\n"+
			"%s\n\n"+
			"If you didn't ask to reset your password, you can safely ignore this email — your account stays secure.\n\n"+
			"Thanks,\nThe Ducks team\n",
		targetEmail,
		link,
	)
	return subject, htmlBody, textBody
}
