package adapters

import (
	"bytes"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/display-server/core"
)

type storedSession struct {
	Pin           string                   `json:"pin"`
	Revision      string                   `json:"revision"`
	FilesRevision string                   `json:"files-revision"`
	Focused       *string                  `json:"focused,omitempty"`
	Windows       []storedWindow           `json:"windows"`
	Surfaces      map[string]storedSurface `json:"surfaces"`
}

type storedWindow struct {
	Key         string `json:"key"`
	Application string `json:"application"`
	X           int32  `json:"x"`
	Y           int32  `json:"y"`
	Width       uint64 `json:"width"`
	Height      uint64 `json:"height"`
	Minimized   bool   `json:"minimized"`
}

type storedSurface struct {
	Title string       `json:"title"`
	Text  string       `json:"text"`
	Field *storedField `json:"field,omitempty"`
}

type storedField struct {
	Label string `json:"label"`
	Text  string `json:"text"`
}

func encode(session core.Session) []byte {
	stored := storedSession{
		Revision:      session.Revision,
		FilesRevision: session.FilesRevision,
		Focused:       session.Focused,
		Windows:       []storedWindow{},
		Surfaces:      map[string]storedSurface{},
	}

	for _, window := range session.Windows {
		stored.Windows = append(stored.Windows, storedWindow(window))
	}

	for key, held := range session.Held {
		stored.Surfaces[key] = storedSurface{Title: held.Title, Text: held.Text, Field: (*storedField)(held.Field)}
	}

	stored.Pin = values.Pin(values.Encode(stored))

	return values.Encode(stored)
}

func decode(encoded []byte) (core.Session, error) {
	stored, err := input.JSON[storedSession](encoded, "required")

	if err != nil {
		return core.Session{}, err
	}

	session := core.Session{
		Revision:      stored.Revision,
		FilesRevision: stored.FilesRevision,
		Held:          map[string]core.Surface{},
		Arrangement:   core.Arrangement{Focused: stored.Focused},
	}

	for _, window := range stored.Windows {
		session.Windows = append(session.Windows, core.Window(window))
	}

	for key, held := range stored.Surfaces {
		session.Held[key] = core.Surface{Title: held.Title, Text: held.Text, Field: (*core.Field)(held.Field)}
	}

	if !bytes.Equal(encode(session), encoded) {
		return core.Session{}, values.Invalid
	}

	return session, nil
}
