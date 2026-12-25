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
// one device. It lives in memory only.
type Pairing struct {
	devices *Store
	now     func() time.Time

	mu      sync.Mutex
	code    string
	state   PairingState
	expires time.Time
	wrong   int
	owner   string // ID of the device that asked for the code; empty for a script
	device  Device // the one that used it
}

// NewPairing returns the pairing of the server that keeps devices, without a
// code.
func NewPairing(devices *Store) *Pairing {
	return &Pairing{devices: devices, now: wallClock, state: PairingNone}
}

// Create returns a new code and the end of its lifetime. A code before it
// stops working. owner is the ID of the device that asks, empty for a script
// with the access token: a code ends with its owner, on whatever server that
// is removed, or a device that is locked out could come back with it.
func (p *Pairing) Create(owner string) (code string, expires time.Time, err error) {
	n, err := rand.Int(rand.Reader, big.NewInt(100_000_000))
	if err != nil {
		return "", time.Time{}, err
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.reset(PairingWaiting)
	p.code = fmt.Sprintf("%0*d", codeDigits, n)
	p.owner = owner
	p.expires = p.now().Add(codeLifetime)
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
	if p.state == PairingWaiting {
		switch {
		case !p.now().Before(p.expires):
			p.reset(PairingExpired)
		case p.owner != "" && !p.devices.Has(p.owner):
			p.reset(PairingNone)
		}
	}
	return p.state
}

func (p *Pairing) reset(state PairingState) {
	p.state, p.code, p.wrong, p.owner, p.device = state, "", 0, "", Device{}
}
