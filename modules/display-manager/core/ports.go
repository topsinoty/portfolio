package core

type Session interface {
	Restore() (Desk, error)
	Save(desk Desk) (revision string, err error)
}

type Journal interface {
	RecordUnopened(window Window, refusal error) error
}

type Applications interface {
	Open(application string) (process string, err error)
	Show(process string) error
	Input(process, text string, entered bool) error
	Cancel(process string) error
}
