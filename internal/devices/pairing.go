package devices

import (
	"crypto/rand"
	"crypto/subtle"
	"errors"
	"fmt"
	"math/big"
	"sync"
	"time"
)

const (
	codeDigits = 8

	// codeLifetime and maxWrongCodes are what makes eight digits enough: a
	// stranger has five guesses among 100 million.
	codeLifetime  = 5 * time.Minute
	maxWrongCodes = 5
)

var (
	// ErrWrongCode is returned for a code that is wrong, used or expired, and
	// when no code is waiting.
	ErrWrongCode = errors.New("the pairing code does not work")
	// ErrTooManyTries is returned once too many wrong codes have ended the one
	// that was waiting.
	ErrTooManyTries = errors.New("too many wrong pairing codes")
)

// PairingState is what became of the last pairing code.
type PairingState string

const (
	PairingNone    PairingState = "none"
	PairingWaiting PairingState = "waiting"
	PairingUsed    PairingState = "used"
	PairingLocked  PairingState = "locked"
	PairingExpired PairingState = "expired"
)

// Pairing holds the one pairing code of a server: a short code that signs in
// one device. It lives in memory only. The zero value has no code.
type Pairing struct {
	mu      sync.Mutex
	code    string
	state   PairingState
	expires time.Time
	wrong   int
	device  Device
	now     func() time.Time // time.Now when nil; for tests
}

// Create returns a new code and the end of its lifetime. A code before it
// stops working.
func (p *Pairing) Create() (code string, expires time.Time, err error) {
	n, err := rand.Int(rand.Reader, big.NewInt(100_000_000))
	if err != nil {
		return "", time.Time{}, err
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.reset(PairingWaiting)
	p.code = fmt.Sprintf("%0*d", codeDigits, n)
	p.expires = p.time().Add(codeLifetime)
	return p.code, p.expires, nil
}

// Use signs a device in with a code, which then stops working. When signIn
// fails the code stays as it was.
func (p *Pairing) Use(code string, signIn func() (Device, error)) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	switch state := p.current(); {
	case state == PairingLocked:
		return ErrTooManyTries
	case state != PairingWaiting || len(code) != codeDigits:
		return ErrWrongCode
	case subtle.ConstantTimeCompare([]byte(code), []byte(p.code)) != 1:
		if p.wrong++; p.wrong < maxWrongCodes {
			return ErrWrongCode
		}
		p.reset(PairingLocked)
		return ErrTooManyTries
	}
	d, err := signIn()
	if err != nil {
		return err
	}
	p.reset(PairingUsed)
	p.device = d
	return nil
}

// State is what became of the last code; device is the one that used it.
func (p *Pairing) State() (state PairingState, device Device) {
	p.mu.Lock()
	defer p.mu.Unlock()
	state = p.current() // may end the code, and with it the device
	return state, p.device
}

// Cancel ends the code that is waiting.
func (p *Pairing) Cancel() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.reset(PairingNone)
}

func (p *Pairing) current() PairingState {
	if p.state == PairingWaiting && !p.time().Before(p.expires) {
		p.reset(PairingExpired)
	}
	if p.state == "" {
		return PairingNone
	}
	return p.state
}

func (p *Pairing) reset(state PairingState) {
	p.state, p.code, p.wrong, p.device = state, "", 0, Device{}
}

func (p *Pairing) time() time.Time {
	if p.now != nil {
		return p.now()
	}
	return time.Now()
}
