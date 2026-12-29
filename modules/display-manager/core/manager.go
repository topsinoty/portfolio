package core

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

type Manager struct {
	session      Session
	applications Applications
	journal      Journal
	desk         Desk
	opened       bool
}

func New(session Session, applications Applications, journal Journal) *Manager {
	return &Manager{session: session, applications: applications, journal: journal}
}

func (manager *Manager) OpenDesktop() error {
	if manager.opened {
		return nil
	}

	err := manager.resumeSession()

	if errors.Is(err, values.Conflict) {
		err = manager.resumeSession()
	}

	if err != nil {
		return err
	}

	manager.opened = true

	for _, window := range manager.desk.Windows {
		if window.Process != "" {
			_ = manager.applications.Show(window.Process)
		}
	}

	return nil
}

func (manager *Manager) resumeSession() error {
	if err := manager.adoptCommittedSession(); err != nil {
		return err
	}

	for at := range manager.desk.Windows {
		window := &manager.desk.Windows[at]

		if window.Process != "" {
			continue
		}

		process, err := manager.applications.Open(window.Application)

		if err != nil {
			_ = manager.journal.RecordUnopened(*window, err)

			continue
		}

		window.Process = process
	}

	return manager.save(manager.desk)
}

func (manager *Manager) commit(change Change) error {
	next, err := manager.desk.with(change)

	if err != nil {
		return err
	}

	err = manager.save(next)

	if !errors.Is(err, values.Conflict) {
		return err
	}

	if err := manager.adoptCommittedSession(); err != nil {
		return err
	}

	next, refused := manager.desk.with(change)

	if err := manager.save(next); err != nil {
		return err
	}

	return refused
}

func (manager *Manager) save(next Desk) error {
	revision, err := manager.session.Save(next)

	if err != nil {
		return err
	}

	next.Revision = revision
	manager.desk = next

	return nil
}

func (manager *Manager) adoptCommittedSession() error {
	committed, err := manager.session.Restore()

	if err != nil {
		return err
	}

	for _, window := range manager.desk.Windows {
		if kept, err := committed.window(window.Key); err == nil {
			kept.Process = window.Process
		} else if err := manager.stopApplication(window); err != nil {
			return err
		}
	}

	manager.desk = committed

	return nil
}

func (manager *Manager) stopApplication(window Window) error {
	if window.Process == "" {
		return nil
	}

	err := manager.applications.Cancel(window.Process)

	if errors.Is(err, values.Missing) {
		return nil
	}

	return err
}
