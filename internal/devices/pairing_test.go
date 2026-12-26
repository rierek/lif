package devices

import (
	"errors"
	"regexp"
	"testing"
	"time"
)

func pair(p *Pairing, code string) error {
	return p.Use(code, func() (Device, error) { return Device{ID: "d", Name: "Phone"}, nil })
}

func newPairing(t *testing.T, c *clock) *Pairing {
	t.Helper()
	s := open(t, "", testToken, c)
	p := NewPairing(s)
	p.now = s.now
	return p
}

func mustCreate(t *testing.T, p *Pairing) string {
	t.Helper()
	code, _, err := p.Create("")
	if err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`^\d{8}$`).MatchString(code) {
		t.Fatalf("code %q, want 8 digits", code)
	}
	return code
}

// wrongCode is a code of the right length that is not code.
func wrongCode(code string) string {
	b := []byte(code)
	b[0] = '0' + (b[0]-'0'+1)%10
	return string(b)
}

func wantState(t *testing.T, p *Pairing, want PairingState) {
	t.Helper()
	if got, _ := p.State(); got != want {
		t.Errorf("state %q, want %q", got, want)
	}
}

func TestPairingCodeWorksOnce(t *testing.T) {
	p := newPairing(t, nil)
	wantState(t, p, PairingNone)
	if err := pair(p, ""); !errors.Is(err, ErrWrongCode) {
		t.Errorf("no code waiting: %v, want ErrWrongCode", err)
	}

	first := mustCreate(t, p)
	code := mustCreate(t, p)
	wantState(t, p, PairingWaiting)
	if first != code {
		if err := pair(p, first); !errors.Is(err, ErrWrongCode) {
			t.Errorf("the code before: %v, want ErrWrongCode", err)
		}
	}
	if err := p.Use(code, func() (Device, error) { return Device{}, errors.New("disk full") }); err == nil {
		t.Error("a failed sign-in reported no error")
	}
	wantState(t, p, PairingWaiting) // the code was not spent
	if err := pair(p, code); err != nil {
		t.Fatal(err)
	}
	if state, d := p.State(); state != PairingUsed || d.Name != "Phone" {
		t.Errorf("state %q, device %+v; want used by Phone", state, d)
	}
	if err := pair(p, code); !errors.Is(err, ErrWrongCode) {
		t.Errorf("the second use: %v, want ErrWrongCode", err)
	}
}

func TestPairingCodeEnds(t *testing.T) {
	c := newClock()
	p := newPairing(t, c)
	code := mustCreate(t, p)
	c.add(codeLifetime)
	if err := pair(p, code); !errors.Is(err, ErrWrongCode) {
		t.Errorf("after five minutes: %v, want ErrWrongCode", err)
	}
	wantState(t, p, PairingExpired)

	code = mustCreate(t, p)
	c.add(codeLifetime - time.Second)
	p.Cancel()
	if err := pair(p, code); !errors.Is(err, ErrWrongCode) {
		t.Errorf("after Cancel: %v, want ErrWrongCode", err)
	}
	wantState(t, p, PairingNone)
}

func TestFiveWrongCodesEndThePairing(t *testing.T) {
	p := newPairing(t, nil)
	code := mustCreate(t, p)
	for range 10 {
		if err := pair(p, "1234"); !errors.Is(err, ErrWrongCode) { // a typing slip is no guess
			t.Fatalf("a short code: %v", err)
		}
	}
	for i := range 4 {
		if err := pair(p, wrongCode(code)); !errors.Is(err, ErrWrongCode) {
			t.Fatalf("wrong code %d: %v, want ErrWrongCode", i+1, err)
		}
	}
	for range 2 {
		if err := pair(p, wrongCode(code)); !errors.Is(err, ErrTooManyTries) {
			t.Errorf("the fifth wrong code and later: %v, want ErrTooManyTries", err)
		}
	}
	if err := pair(p, code); !errors.Is(err, ErrTooManyTries) {
		t.Errorf("the right code afterwards: %v, want ErrTooManyTries", err)
	}
	wantState(t, p, PairingLocked)
	if err := pair(p, mustCreate(t, p)); err != nil {
		t.Errorf("a new code: %v", err)
	}
}

// A code ends with the device that asked for it, also when another server
// removes that device, and with no other.
func TestPairingCodeEndsWithItsOwner(t *testing.T) {
	path := tempFile(t)
	s, other := open(t, path, testToken, nil), open(t, path, testToken, nil)
	p := NewPairing(s)
	_, owner := signIn(t, s, "Stolen")
	_, phone := signIn(t, s, "Phone")
	code, _, err := p.Create(owner.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Remove(phone.ID); err != nil {
		t.Fatal(err)
	}
	wantState(t, p, PairingWaiting)
	if err := other.Remove(owner.ID); err != nil {
		t.Fatal(err)
	}
	if err := pair(p, code); !errors.Is(err, ErrWrongCode) {
		t.Errorf("the code of a removed device: %v, want ErrWrongCode", err)
	}
	wantState(t, p, PairingNone)
	if code, _, _ = p.Create(owner.ID); pair(p, code) == nil {
		t.Error("a device that is gone made a code that works")
	}
}
