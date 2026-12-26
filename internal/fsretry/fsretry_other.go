//go:build !windows

package fsretry

func retryable(error) bool { return false }
