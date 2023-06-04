package main

import (
	"log"
	"os"
	"os/exec"
)

func main() {
	args := []string{
		"run",
		"--",
		"@io_bazel_rules_go//go/tools/gopackagesdriver",
	}

	args = append(args, os.Args[1:]...)

	cmd := exec.Command("bazel", args...)
	cmd.Env = append(os.Environ(), "GOPACKAGESDRIVER_BAZEL_BUILD_FLAGS=--strategy=GoStdlibList=local")

	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	err := cmd.Run()
	if err != nil {
		log.Fatalf("error running bazel: %v", err)
	}
}
