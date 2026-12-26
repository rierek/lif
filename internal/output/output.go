package output

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"

	"github.com/rierek/lif/pkg/item"
)

// Error codes for JSON responses
const (
	ErrNotFound      = "NOT_FOUND"
	ErrNoLifDir      = "NO_LIF_DIR"
	ErrInvalidStatus = "INVALID_STATUS"
	ErrFileError     = "FILE_ERROR"
	ErrValidation    = "VALIDATION_ERROR"
	ErrConflict      = "CONFLICT"
	ErrPolicy        = "POLICY_VIOLATION"
	ErrPartialWrite  = "PARTIAL_WRITE" // the write is done, a later step failed
)

// Response is the standard JSON response envelope.
type Response struct {
	Success  bool         `json:"success"`
	Item     *item.Item   `json:"item,omitempty"`
	Items    []*item.Item `json:"items,omitempty"`
	Count    int          `json:"count,omitempty"`
	Message  string       `json:"message,omitempty"`
	Warnings []string     `json:"warnings,omitempty"`
	Error    string       `json:"error,omitempty"`
	Code     string       `json:"code,omitempty"`
	Path     string       `json:"path,omitempty"`
	Refused  []Refusal    `json:"refused,omitempty"`
}

// Refusal names one item of a command over many that was left as it is, with the reason.
type Refusal struct {
	ID    string `json:"id"`
	Error string `json:"error"`
}

// Warnings, when set, returns what a caller must know about this run besides
// its result, or nil when all is well. Every item answer of SuccessSingle and
// SuccessMultiple and every Response carries it.
var Warnings func() []string

func warnings() []string {
	if Warnings == nil {
		return nil
	}
	return Warnings()
}

// ItemExtras are the keys that some --json answers add to an item object.
type ItemExtras struct {
	// AllBlockedBy is in the answers of show, and of start with one ID: the IDs of the direct blockers, stored on this item or on the blocker.
	AllBlockedBy []string `json:"all_blocked_by,omitempty"`
	// AllBlocking is in the answers of show, and of start with one ID: the IDs of the items it blocks directly, stored on either item.
	AllBlocking []string `json:"all_blocking,omitempty"`
	// Warnings is in the answer of a write when project hooks or gates did not run.
	Warnings []string `json:"warnings,omitempty"`
}

// ItemObject renders b as b.MarshalJSON does, with the keys of extras and the
// warnings of this run behind its own.
func ItemObject(b *item.Item, extras ItemExtras) (json.RawMessage, error) {
	extras.Warnings = warnings()
	object, err := json.Marshal(b)
	if err != nil {
		return nil, err
	}
	added, err := json.Marshal(extras)
	if err != nil {
		return nil, err
	}
	if len(added) > len("{}") {
		object = append(append(object[:len(object)-1], ','), added[1:]...)
	}
	return object, nil
}

// Value outputs v as indented JSON to stdout.
func Value(v any) error {
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	return enc.Encode(v)
}

// JSON outputs a response as JSON to stdout.
func JSON(resp Response) error {
	resp.Warnings = append(resp.Warnings, warnings()...)
	return Value(resp)
}

// SuccessSingle outputs a single item directly (no wrapper).
// This allows intuitive jq usage: lif show --json <id> | jq '.title'
func SuccessSingle(b *item.Item) error {
	object, err := ItemObject(b, ItemExtras{})
	if err != nil {
		return err
	}
	return Value(object)
}

// OrderedItem names an item that order gave a key beside the one it placed.
type OrderedItem struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

// SuccessOrdered is SuccessSingle for order, with also_ordered added to the
// item's object. Item marshals itself, so the field is spliced in.
func SuccessOrdered(b *item.Item, also []OrderedItem) error {
	doc, err := ItemObject(b, ItemExtras{})
	if err != nil {
		return err
	}
	names, err := json.Marshal(also)
	if err != nil {
		return err
	}
	doc = append(append(append(doc[:len(doc)-1], `,"also_ordered":`...), names...), '}')
	var out bytes.Buffer
	if err := json.Indent(&out, doc, "", "  "); err != nil {
		return err
	}
	out.WriteByte('\n')
	_, err = os.Stdout.Write(out.Bytes())
	return err
}

// SuccessMultiple outputs an item array directly (no wrapper).
// This allows intuitive jq usage: lif list --json | jq '.[]'
func SuccessMultiple(items []*item.Item) error {
	if len(warnings()) == 0 {
		return Value(items)
	}
	objects := make([]json.RawMessage, len(items))
	for i, b := range items {
		object, err := ItemObject(b, ItemExtras{})
		if err != nil {
			return err
		}
		objects[i] = object
	}
	return Value(objects)
}

// SuccessMessage outputs a success response with just a message.
func SuccessMessage(message string) error {
	return JSON(Response{
		Success: true,
		Message: message,
	})
}

// SuccessInit outputs a success response for init command, naming the store
// directory init initialized.
func SuccessInit(path string) error {
	return JSON(Response{
		Success: true,
		Message: "Initialized " + filepath.Base(path) + " directory",
		Path:    path,
	})
}

// PartialFailure outputs a failed multi-item response naming the items that
// were already written before the failure struck. It is the one Response
// literal still built with the envelope: a bare array cannot carry the
// failure, so batch verbs keep this document for the case where a write
// loop over several IDs fails partway through.
//
// Like Error, it returns an *emittedError rather than the encoder's own
// result: JSON only fails if os.Stdout itself breaks, and surfacing that nil
// in the common case would leave reportExecutionError free to print a
// second, human-readable copy of the failure this function just wrote.
func PartialFailure(items []*item.Item, code string, err error) error {
	message := err.Error()
	_ = JSON(Response{
		Success: false,
		Items:   items,
		Count:   len(items),
		Error:   message,
		Code:    code,
	})
	return &emittedError{message: message}
}

// Refused outputs a failed response of a command that went on past the items it
// was refused: count items were done, as message says, refused lists the others
// and failure is the error text.
func Refused(count int, message, failure, code string, refused []Refusal) error {
	_ = JSON(Response{Count: count, Message: message, Error: failure, Code: code, Refused: refused})
	return &emittedError{message: failure}
}

// emittedError marks an error whose machine-readable document has already
// been written to stdout. The reporting path at the top of the CLI reads that
// mark to decide whether the failure still needs a human-readable line on
// stderr, so that a --json consumer gets exactly one artifact and an error
// raised before the output layer was reached is not swallowed.
type emittedError struct {
	message string
}

func (e *emittedError) Error() string { return e.message }

// Emitted reports whether err has already been written as a JSON document.
func Emitted(err error) bool {
	var e *emittedError
	return errors.As(err, &e)
}

// silentError marks an error that reached the top-level failure path but
// carries no message worth a stderr line -- e.g. an interactive picker the
// user backed out of. Distinct from emittedError: Emitted means a
// machine-readable document was already written; Silent means there is no
// document and none is needed either, because the outcome (a non-zero
// exit) already says everything the caller needs.
type silentError struct {
	message string
}

func (e *silentError) Error() string { return e.message }

// Silent wraps message as an error reportExecutionError will not print to
// stderr. The process still exits non-zero (R-11 AC3): only the redundant
// human-readable line is suppressed.
func Silent(message string) error {
	return &silentError{message: message}
}

// IsSilent reports whether err, or any error it wraps, was built by
// Silent.
func IsSilent(err error) bool {
	var e *silentError
	return errors.As(err, &e)
}

// Error outputs an error response and returns an error for command handling.
func Error(code string, message string) error {
	_ = JSON(Response{
		Success: false,
		Error:   message,
		Code:    code,
	})
	return &emittedError{message: message}
}

// ErrorFrom outputs an error response from an existing error.
func ErrorFrom(code string, err error) error {
	return Error(code, err.Error())
}
