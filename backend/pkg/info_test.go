package pkg

import (
	"bytes"
	"flag"
	"regexp"
	"testing"

	"github.com/duhruh/ducks/backend/pkg/config"
	log "github.com/sirupsen/logrus"
)

func TestInfo(t *testing.T) {

	type LoggerGenerator func() (*log.Entry, *bytes.Buffer)
	type args struct {
		c       *config.Config
		lg      LoggerGenerator
		help    bool
		version bool
	}

	tests := []struct {
		name      string
		args      args
		want      bool
		wantRegex *regexp.Regexp
	}{
		{
			name: "no-op",
			args: args{
				lg: func() (*log.Entry, *bytes.Buffer) {
					inmemory := log.New()
					var memLog bytes.Buffer
					flag.CommandLine.SetOutput(&memLog)
					inmemory.SetOutput(&memLog)
					return inmemory.WithField("foo", "bar"), &memLog
				},
			},
			want: false,
		},
		{
			name: "prints usage information",
			args: args{
				lg: func() (*log.Entry, *bytes.Buffer) {
					inmemory := log.New()
					var memLog bytes.Buffer
					flag.CommandLine.SetOutput(&memLog)
					inmemory.SetOutput(&memLog)
					return inmemory.WithField("foo", "bar"), &memLog
				},
				help: true,
			},
			want:      true,
			wantRegex: regexp.MustCompile(`(?m)Usage`),
		},
		{
			name: "prints usage information",
			args: args{
				lg: func() (*log.Entry, *bytes.Buffer) {
					inmemory := log.New()
					var memLog bytes.Buffer
					flag.CommandLine.SetOutput(&memLog)
					inmemory.SetOutput(&memLog)
					return inmemory.WithField("foo", "bar"), &memLog
				},
				version: true,
			},
			want:      true,
			wantRegex: regexp.MustCompile(`(?m)version`),
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			logger, mem := tt.args.lg()
			if got := Info(tt.args.c, logger, tt.args.help, tt.args.version); got != tt.want {
				t.Errorf("Info() = %v, want %v", got, tt.want)
			}

			if tt.wantRegex != nil && !tt.wantRegex.Match(mem.Bytes()) {
				t.Errorf("Info() = %v, want %v", mem.String(), tt.wantRegex)
			}
		})
	}
}
