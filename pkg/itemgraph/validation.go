package itemgraph

import (
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

const (
	// MaxTitleLength is the largest title, in characters, a mutation accepts.
	MaxTitleLength = 1000

	// MaxBodyBytes is the largest body a mutation accepts.
	MaxBodyBytes = 1 << 20

	// MaxExtraValueBytes is the largest extra key value a mutation accepts.
	MaxExtraValueBytes = 64 << 10
)

// ValidateExtra checks the extra keys an update writes and removes: no key is
// empty, a reserved front matter field or in both lists. A written key is also
// safe for front matter (see item.ValidateExtraKey) and named once, and its
// value does not exceed MaxExtraValueBytes. A removal takes any other key, so
// every key a file can hold can be removed.
func ValidateExtra(set []*model.ExtraKeyInput, unset []string) error {
	checkKey := func(key string) error {
		if key == "" {
			return itemcore.Invalid("invalid extra key %q: must not be empty", key)
		}
		if _, reserved := item.ReservedKeyFlag(key); reserved {
			return itemcore.Invalid("invalid extra key %q: it is a reserved front matter field", key)
		}
		return nil
	}
	written := make(map[string]bool, len(set))
	for _, e := range set {
		if err := checkKey(e.Key); err != nil {
			return err
		}
		if err := item.ValidateExtraKey(e.Key); err != nil {
			return &itemcore.ValidationError{Err: err}
		}
		if written[e.Key] {
			return itemcore.Invalid("extra key %q is named twice in setExtra", e.Key)
		}
		if len(e.Value) > MaxExtraValueBytes {
			return itemcore.Invalid("invalid value of extra key %q: %d bytes exceeds the limit of %d", e.Key, len(e.Value), MaxExtraValueBytes)
		}
		written[e.Key] = true
	}
	for _, key := range unset {
		if err := checkKey(key); err != nil {
			return err
		}
		if written[key] {
			return itemcore.Invalid("extra key %q is in both setExtra and unsetExtra", key)
		}
	}
	return nil
}

// ValidatePrefix checks a caller-supplied item ID prefix.
func ValidatePrefix(prefix string) error {
	if err := item.ValidatePrefix(prefix); err != nil {
		return &itemcore.ValidationError{Err: err}
	}
	return nil
}

// ValidateTitle checks that a title is present, within the length limit and
// free of control characters (NUL, newline, escape): a hook gets the title as
// an argument and a NUL cannot be one.
func ValidateTitle(title string) error {
	if strings.TrimSpace(title) == "" {
		return itemcore.Invalid("invalid title: must not be empty")
	}
	if n := utf8.RuneCountInString(title); n > MaxTitleLength {
		return itemcore.Invalid("invalid title: %d characters exceeds the limit of %d", n, MaxTitleLength)
	}
	if strings.ContainsFunc(title, unicode.IsControl) {
		return itemcore.Invalid("invalid title: must not contain control characters")
	}
	return nil
}

// ValidateBody checks that a body is within the size limit.
func ValidateBody(body string) error {
	if len(body) > MaxBodyBytes {
		return itemcore.Invalid("invalid body: %d bytes exceeds the limit of %d", len(body), MaxBodyBytes)
	}
	return nil
}

// ValidateTags checks every tag against the shared tag rules.
func ValidateTags(tags []string) error {
	for _, tag := range tags {
		if err := item.ValidateTag(tag); err != nil {
			return &itemcore.ValidationError{Err: err}
		}
	}
	return nil
}

// ValidateCreateInput checks every caller-supplied field of a create before
// anything is written.
func (r *CoreResolver) ValidateCreateInput(input model.CreateItemInput) error {
	if err := ValidateTitle(input.Title); err != nil {
		return err
	}
	if err := r.validateEnums(input.Status, input.Type, input.Priority); err != nil {
		return err
	}
	if input.Body != nil {
		if err := ValidateBody(*input.Body); err != nil {
			return err
		}
	}
	if err := ValidateTags(input.Tags); err != nil {
		return err
	}
	if input.Prefix != nil && *input.Prefix != "" {
		if err := ValidatePrefix(*input.Prefix); err != nil {
			return err
		}
		if cfg := r.validationConfig(); !cfg.IsAllowedPrefix(*input.Prefix) {
			return itemcore.Invalid("prefix %q is not configured: list it in %s.extra_prefixes (allowed: %q)", *input.Prefix, cfg.SectionKey(), cfg.AllowedPrefixes())
		}
	}
	return ValidateExtra(input.SetExtra, nil)
}

// validateUpdateInput checks the fields an update actually supplies. Fields the
// input leaves alone are not validated: an item written by an older build may
// carry a value this one no longer accepts, and that must not make the rest of
// the item uneditable. The body is checked after the modifications are applied.
func (r *CoreResolver) validateUpdateInput(input model.UpdateItemInput) error {
	if input.Title != nil {
		if err := ValidateTitle(*input.Title); err != nil {
			return err
		}
	}
	if err := r.validateEnums(input.Status, input.Type, input.Priority); err != nil {
		return err
	}
	if err := ValidateTags(input.Tags); err != nil {
		return err
	}
	if err := ValidateTags(input.AddTags); err != nil {
		return err
	}
	return ValidateExtra(input.SetExtra, input.UnsetExtra)
}

// validationConfig returns the config the enum checks read. A Core built
// without one still has to validate, so fall back to the built-in tables.
func (r *CoreResolver) validationConfig() *config.Config {
	if cfg := r.Core.Config(); cfg != nil {
		return cfg
	}
	return config.Default()
}

// validateEnums checks status, type and priority against the configured
// tables. Empty values are left to the defaults applied further down.
func (r *CoreResolver) validateEnums(status, typeName, priority *string) error {
	cfg := r.validationConfig()
	if status != nil && *status != "" && !cfg.IsValidStatus(*status) {
		return itemcore.Invalid("invalid status %q: must be one of %s", *status, cfg.StatusNames())
	}
	if typeName != nil && *typeName != "" && !cfg.IsValidType(*typeName) {
		return itemcore.Invalid("invalid type %q: must be one of %s", *typeName, cfg.TypeNames())
	}
	if priority != nil && *priority != "" && !cfg.IsValidPriority(*priority) {
		return itemcore.Invalid("invalid priority %q: must be one of %s", *priority, cfg.PriorityNames())
	}
	return nil
}
