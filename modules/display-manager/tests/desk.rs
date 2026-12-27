use os_contracts::complete;
use os_contracts::os::types::types::Contract;
use os_display_manager::desk;

fn shell() -> Contract {
    Contract {
        service: "demo#Shell".into(),
        version: "1".into(),
        pin: "sha256:0".into(),
    }
}

#[test]
fn d03_actions_keep_keys_stacking_focus_and_drafts() {
    let mut desktop = desk::empty();
    let first = desk::open(&mut desktop, shell(), true);
    let second = desk::open(&mut desktop, shell(), false);
    assert_ne!(first, second);
    assert_eq!(desktop.focused.as_deref(), Some(second.as_str()));
    assert!(desk::draft(&mut desktop, &first, "ec".into()).is_ok());
    assert!(desk::draft(&mut desktop, &second, "x".into()).is_err());
    assert!(desk::minimize(&mut desktop, &first, true).is_ok());
    assert!(desk::focus(&mut desktop, &first).is_ok());
    let order: Vec<&str> = desktop
        .windows
        .iter()
        .map(|window| window.key.as_str())
        .collect();
    assert_eq!(order, [second.as_str(), first.as_str()]);
    assert_eq!(
        desktop.windows.last().map(|window| window.minimized),
        Some(false)
    );
    assert!(desk::place(&mut desktop, &first, (-5, 7, 300, 200)).is_ok());
    assert!(desk::place(&mut desktop, &first, (0, 0, 0, 200)).is_err());
    assert!(desk::minimize(&mut desktop, &first, true).is_ok());
    assert_eq!(desktop.focused, None);
    assert!(
        complete(
            &desktop.windows,
            &desktop.terminals,
            desktop.focused.as_ref()
        )
        .is_ok()
    );
}

#[test]
fn d03_closing_removes_the_terminal_and_keys_are_not_reused_while_higher_ones_live() {
    let mut desktop = desk::empty();
    let first = desk::open(&mut desktop, shell(), true);
    let second = desk::open(&mut desktop, shell(), true);
    assert!(desk::close(&mut desktop, &first).is_ok());
    assert!(desk::close(&mut desktop, &first).is_err());
    assert_eq!(desktop.terminals.len(), 1);
    assert_eq!(desktop.focused.as_deref(), Some(second.as_str()));
    let third = desk::open(&mut desktop, shell(), false);
    assert!(third != first && third != second);
    assert!(
        complete(
            &desktop.windows,
            &desktop.terminals,
            desktop.focused.as_ref()
        )
        .is_ok()
    );
}
