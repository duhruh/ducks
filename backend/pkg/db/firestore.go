package db

import (
	"context"
	"fmt"
	"strings"

	"cloud.google.com/go/firestore"
)

// OpenFirestore connects to Cloud Firestore using Application Default Credentials.
// On Cloud Run this authenticates automatically via the attached service account.
func OpenFirestore(ctx context.Context, projectID, databaseID string) (*firestore.Client, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		return nil, fmt.Errorf("firestore project_id is required")
	}

	databaseID = strings.TrimSpace(databaseID)
	if databaseID == "" || databaseID == "(default)" {
		return firestore.NewClient(ctx, projectID)
	}
	return firestore.NewClientWithDatabase(ctx, projectID, databaseID)
}
