package pkg

import (
	"flag"
	"fmt"

	"github.com/duhruh/ducks/backend/pkg/config"
	log "github.com/sirupsen/logrus"
)

func Info(c *config.Config, logger log.FieldLogger, help bool, version bool) bool {
	if help {
		usage(c, logger)
		return true
	}

	if version {
		versionInfo(logger)
		return true
	}

	return false
}

func usage(c *config.Config, logger log.FieldLogger) {
	fmt.Fprintf(logger.(*log.Entry).Logger.Out, "Usage of %v [options]:\n\n%s\n\n", "ducks", "better audio")
	flag.PrintDefaults()
}
func versionInfo(logger log.FieldLogger) {
	logger.Info("version info")
}
