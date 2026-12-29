package core

import "topsinoty.com/modules/contracts/values"

const (
	displayService = "os.display#Display"
	sessionService = "os.session#Session"
)

func (server *DisplayServer) Save(base string, arrangement Arrangement, serving Serving) (string, error) {
	if _, err := server.admit(sessionService, "Save"); err != nil {
		return "", err
	}

	previous, err := server.sessionAt(base)

	if err != nil {
		return "", err
	}

	if err := arrangement.validate(); err != nil {
		return "", err
	}

	next := previous.rearranged(arrangement)

	return next.Revision, server.commit(next, serving)
}

func (server *DisplayServer) Restore() (session Session, found bool, err error) {
	if _, err := server.admit(sessionService, "Restore"); err != nil {
		return Session{}, false, err
	}

	session, err = server.loadSession()

	if err != nil || session.Revision == "" {
		return Session{}, false, err
	}

	return session, true, server.files.Restore(session.FilesRevision)
}

func (server *DisplayServer) Draw(surface Surface) error {
	session, key, err := server.callersWindow("Draw")

	if err != nil {
		return err
	}

	return server.commit(session.withSurface(key, surface), server.serving)
}

func (server *DisplayServer) Recall() (surface Surface, found bool, err error) {
	session, key, err := server.callersWindow("Recall")

	if err != nil {
		return Surface{}, false, err
	}

	surface, found = session.Held[key]

	return surface, found, nil
}

func (server *DisplayServer) admit(service, operation string) (process string, err error) {
	caller, err := server.authority.Caller()

	if err != nil {
		return "", err
	}

	return caller.Process, caller.Authorize(service, operation)
}

func (server *DisplayServer) sessionAt(base string) (Session, error) {
	if base == "" {
		return Session{}, nil
	}

	session, err := server.loadSession()

	if err == nil && session.Revision != base {
		return Session{}, values.Conflict
	}

	return session, err
}

func (server *DisplayServer) callersWindow(operation string) (session Session, key string, err error) {
	process, err := server.admit(displayService, operation)

	if err != nil {
		return Session{}, "", err
	}

	key, served := server.serving[process]

	if !served {
		return Session{}, "", values.Missing
	}

	session, err = server.loadSession()

	if err == nil && !session.hasWindow(key) {
		return Session{}, "", values.Missing
	}

	return session, key, err
}
