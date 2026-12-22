use super::{Config, Effect, Message, Preview};
use crate::model::{HostAsset, Session, State};
use std::collections::BTreeMap;
use topsi_core::Package;

const SESSION: &str = "6f1c2f0e-8c1b-4d0b-9a4e-2f1d3c4b5a69";

#[test]
fn delivery_replaces_only_the_session_generation_and_saves_state() {
    let mut preview = Preview::new(Config {}).expect("create preview");
    for (generation, now) in [(1, 10), (2, 20)] {
        let effects = preview
            .step(Message::Deliver {
                session: SESSION.into(),
                generation,
                files: vec![("/index.html".into(), vec![generation as u8].into())],
                now,
            })
            .expect("deliver generation");
        assert!(matches!(effects.last(), Some(Effect::Stored { .. })));
        assert_eq!(preview.save().sessions[SESSION].generation, generation);
    }
}

#[test]
fn stale_delivery_does_not_change_saved_state() {
    let mut preview = Preview::restore(State {
        sessions: BTreeMap::from([(
            SESSION.into(),
            Session {
                generation: 2,
                seen: 10,
            },
        )]),
    })
    .expect("restore state");
    let effects = preview
        .step(Message::Deliver {
            session: SESSION.into(),
            generation: 2,
            files: vec![],
            now: 20,
        })
        .expect("deliver is a normal refusal");
    assert!(matches!(effects.as_slice(), [Effect::Refused { .. }]));
    assert_eq!(preview.save().sessions[SESSION].seen, 10);
}

#[test]
fn reads_touch_live_generation_and_expire_old_sessions() {
    let stale = "0b5a3c1d-2e4f-4a6b-8c9d-1e2f3a4b5c6d";
    let mut preview = Preview::restore(State {
        sessions: BTreeMap::from([
            (
                SESSION.into(),
                Session {
                    generation: 2,
                    seen: 100,
                },
            ),
            (
                stale.into(),
                Session {
                    generation: 1,
                    seen: 0,
                },
            ),
        ]),
    })
    .expect("restore state");
    let effects = preview
        .step(Message::Read {
            pathname: format!("/s/{SESSION}/2/"),
            now: 1_800_050,
        })
        .expect("read address");
    assert!(
        effects
            .iter()
            .any(|effect| matches!(effect, Effect::Get { .. }))
    );
    assert!(!preview.save().sessions.contains_key(stale));
    assert_eq!(preview.save().sessions[SESSION].seen, 1_800_050);
}

#[test]
fn host_plan_keeps_page_script_and_missing_responses_private() {
    let mut preview = Preview::new(Config {}).expect("create preview");
    for (pathname, asset, status) in [
        ("/", HostAsset::Page, 200),
        ("/host.js", HostAsset::Host, 200),
        ("/sw.js", HostAsset::Sw, 200),
        ("/other", HostAsset::Missing, 404),
    ] {
        let effects = preview
            .step(Message::Host {
                site: "https://site.test".into(),
                pathname: pathname.into(),
            })
            .expect("host plan");
        let [
            Effect::Host {
                asset: actual,
                status: actual_status,
                headers,
                body,
            },
        ] = effects.as_slice()
        else {
            panic!("expected host plan");
        };
        assert_eq!(*actual, asset);
        assert_eq!(*actual_status, status);
        assert!(headers["Content-Security-Policy"].contains("frame-ancestors https://site.test"));
        assert_eq!(headers["X-Robots-Tag"], "noindex, nofollow");
        if asset == HostAsset::Page {
            assert!(body.contains("data-site=\"https://site.test\""));
        }
    }
}
