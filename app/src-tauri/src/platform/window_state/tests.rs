
use super::*;

fn monitor(x: i32, y: i32, width: u32, height: u32, scale_factor: f64) -> MonitorWorkArea {
    MonitorWorkArea {
        x,
        y,
        width,
        height,
        scale_factor,
    }
}

#[test]
fn parses_legacy_and_positioned_payloads_and_rejects_invalid_values() {
    assert_eq!(
        parse_window_bounds(Some(r#"{"width":1440,"height":900,"maximized":true}"#)),
        Some(WindowBounds {
            width: 1440.0,
            height: 900.0,
            x: None,
            y: None,
            maximized: true,
        })
    );
    assert_eq!(
        parse_window_bounds(Some(
            r#"{"width":1360,"height":820,"x":120,"y":80,"maximized":false}"#
        )),
        Some(WindowBounds {
            width: 1360.0,
            height: 820.0,
            x: Some(120),
            y: Some(80),
            maximized: false,
        })
    );
    // Windows minimized sentinel (-32000, -32000) is stripped while preserving size.
    assert_eq!(
        parse_window_bounds(Some(
            r#"{"width":1360,"height":820,"x":-32000,"y":-32000,"maximized":false}"#
        )),
        Some(WindowBounds {
            width: 1360.0,
            height: 820.0,
            x: None,
            y: None,
            maximized: false,
        })
    );
    assert!(parse_window_bounds(Some(r#"{"width":0,"height":900}"#)).is_none());
    assert!(parse_window_bounds(Some(r#"{"width":1440}"#)).is_none());
    assert!(parse_window_bounds(Some("invalid")).is_none());
    assert!(parse_window_bounds(None).is_none());
}

#[test]
fn restores_on_secondary_monitor_and_clamps_to_work_area() {
    let primary = monitor(0, 0, 1920, 1040, 1.0);
    let secondary = monitor(1920, 0, 2560, 1400, 1.5);
    let plan = resolve_restore_plan(
        WindowBounds {
            width: 1400.0,
            height: 800.0,
            x: Some(2100),
            y: Some(100),
            maximized: false,
        },
        1200.0,
        720.0,
        &[primary, secondary],
        Some(primary),
    );
    assert_eq!(plan.width, 1400.0);
    assert_eq!(plan.height, 800.0);
    assert_eq!(plan.position, Some(PhysicalPosition::new(2100, 100)));

    assert!(!plan.maximized);
}

#[test]
fn clamps_partially_offscreen_window_into_work_area() {
    let primary = monitor(0, 0, 1920, 1040, 1.0);
    let plan = resolve_restore_plan(
        WindowBounds {
            width: 1200.0,
            height: 720.0,
            x: Some(1500),
            y: Some(800),
            maximized: false,
        },
        1200.0,
        720.0,
        &[primary],
        Some(primary),
    );
    assert_eq!(plan.position, Some(PhysicalPosition::new(720, 320)));
}

#[test]
fn detached_monitor_falls_back_to_primary_and_centers() {
    let primary = monitor(0, 0, 1920, 1040, 1.0);
    let plan = resolve_restore_plan(
        WindowBounds {
            width: 1400.0,
            height: 850.0,
            x: Some(2600),
            y: Some(120),
            maximized: true,
        },
        1200.0,
        720.0,
        &[primary],
        Some(primary),
    );
    assert_eq!(plan.width, 1400.0);
    assert_eq!(plan.height, 850.0);
    assert_eq!(plan.position, Some(PhysicalPosition::new(260, 95)));
    assert!(plan.maximized);
}

#[test]
fn builder_gets_saved_size_and_negative_position_before_creation() {
    let area = monitor(-2560, 0, 2560, 1440, 1.5);
    let saved = WindowBounds {
        width: 1400.0,
        height: 800.0,
        x: Some(-2400),
        y: Some(90),
        maximized: true,
    };
    let plan = resolve_restore_plan(saved, 1200.0, 720.0, &[area], None);
    let mut config = tauri::utils::config::WindowConfig::default();
    plan.apply(&mut config);
    assert_eq!((config.width, config.height), (1400.0, 800.0));
    assert_eq!((config.x, config.y), (Some(-1600.0), Some(60.0)));
    assert!(config.maximized);
}

#[test]
fn window_bounds_survive_restart_with_position_and_maximized_flag() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("settings.sqlite3");
    let store = crate::storage::Store::open(&path).unwrap();
    let expected = WindowBounds {
        width: 1360.0,
        height: 820.0,
        x: Some(180),
        y: Some(90),
        maximized: true,
    };
    assert!(write_window_bounds(&store, expected));
    drop(store);
    let store = crate::storage::Store::open(&path).unwrap();
    assert_eq!(read_window_bounds(&store), Some(expected));
}
