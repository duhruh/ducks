package pkg

import "github.com/sirupsen/logrus"

var (
	// GitCommit -
	GitCommit string
	// BuildTime -
	BuildTime string
	// Version -
	Version string
)

// WithBuildInfo - wraps the given logger with the build information
func WithBuildInfo(logger logrus.FieldLogger) logrus.FieldLogger {
	return logger.WithFields(logrus.Fields{
		"commit":     GitCommit,
		"build-time": BuildTime,
		"version":    Version,
	})
}
