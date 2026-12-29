package core

import (
	"errors"

	"topsinoty.com/modules/contracts/values"
)

func (manager *Manager) Arrange(change Change) error {
	if !manager.opened {
		return values.Closed
	}

	return manager.commit(change)
}

func (manager *Manager) Open(application string) (string, error) {
	if !manager.opened {
		return "", values.Closed
	}

	process, err := manager.applications.Open(application)

	if err != nil {
		return "", err
	}

	if err := manager.showOnceSaved(process, addWindow{application: application, process: process}); err != nil {
		return "", err
	}

	return manager.desk.Focused, nil
}

func (manager *Manager) Close(key string) error {
	window, err := manager.openWindow(key)

	if err != nil {
		return err
	}

	if err := manager.stopApplication(window); err != nil {
		return err
	}

	return manager.commit(removeWindow{key: key})
}

func (manager *Manager) Input(key, text string, entered bool) error {
	window, err := manager.openWindow(key)

	if err != nil {
		return err
	}

	if window.Process != "" {
		err := manager.applications.Input(window.Process, text, entered)

		if !errors.Is(err, values.Missing) {
			return err
		}
	}

	process, err := manager.applications.Open(window.Application)

	if err != nil {
		return err
	}

	if err := manager.showOnceSaved(process, serveWindow{key: key, process: process}); err != nil {
		return err
	}

	return manager.applications.Input(process, text, entered)
}

func (manager *Manager) openWindow(key string) (Window, error) {
	if !manager.opened {
		return Window{}, values.Closed
	}

	window, err := manager.desk.window(key)

	if err != nil {
		return Window{}, err
	}

	return *window, nil
}

func (manager *Manager) showOnceSaved(process string, change Change) error {
	if err := manager.commit(change); err != nil {
		_ = manager.applications.Cancel(process)

		return err
	}

	_ = manager.applications.Show(process)

	return nil
}
