//go:build !windows

package agent

import "os/exec"

// processJob does nothing here: claude gets a SIGINT and stops its own children.
type processJob struct{}

func newProcessJob(*exec.Cmd) (*processJob, error) { return nil, nil }

func (*processJob) trackChildren() {}

func (*processJob) close() {}
