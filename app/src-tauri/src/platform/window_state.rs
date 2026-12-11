use crate::{application::Backend, model::AppResult, storage::Store};
use serde::{Deserialize, Serialize};
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, Window};

const WINDOW_GEOMETRY_KEY: &str = "mainWindowSize";
const WINDOW_GEOMETRY_SAVE_DEBOUNCE: Duration = Duration::from_millis(300);
const RESTORE_SUPPRESS_DURATION: Duration = Duration::from_millis(500);
const MIN_PERSISTED_DIMENSION: f64 = 100.0;
const MIN_VALID_POSITION: i32 = -30_000;
const DEFAULT_WIDTH: f64 = 1200.0;
const DEFAULT_HEIGHT: f64 = 720.0;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
pub(crate) struct WindowGeometry {
    pub width: f64,
    pub height: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub x: Option<i32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub y: Option<i32>,
    #[serde(default)]
    pub maximized: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct MonitorWorkArea {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
}

impl MonitorWorkArea {
    fn from_monitor(monitor: &Monitor) -> Self {
        let area = monitor.work_area();
        let scale = monitor.scale_factor();
        Self {
            x: area.position.x,
            y: area.position.y,
            width: area.size.width,
            height: area.size.height,
            scale_factor: if scale.is_finite() && scale > 0.0 {
                scale
            } else {
                1.0
            },
        }
    }

    fn contains_point(&self, px: i32, py: i32) -> bool {
        let right = self.x.saturating_add(self.width as i32);
        let bottom = self.y.saturating_add(self.height as i32);
        px >= self.x && px < right && py >= self.y && py < bottom
    }

    fn position(&self) -> (i32, i32) {
        (self.x, self.y)
    }
}

#[derive(Default)]
pub(crate) struct WindowStateTracker {
    state: Mutex<TrackerInner>,
}

#[derive(Default)]
struct TrackerInner {
    ready: bool,
    suppress_until: Option<Instant>,
    pending_save_token: u64,
}

impl WindowStateTracker {
    pub(crate) fn mark_restored(&self) {
        if let Ok(mut inner) = self.state.lock() {
            inner.ready = true;
            inner.suppress_until = Some(Instant::now() + RESTORE_SUPPRESS_DURATION);
        }
    }

    fn is_ready(&self) -> bool {
        self.state.lock().map(|inner| inner.ready).unwrap_or(false)
    }

    fn should_ignore_event(&self) -> bool {
        let Ok(inner) = self.state.lock() else {
            return true;
        };
        if !inner.ready {
            return true;
        }
        inner
            .suppress_until
            .is_some_and(|until| Instant::now() < until)
    }

    fn bump_save_token(&self) -> u64 {
        let Ok(mut inner) = self.state.lock() else {
            return 0;
        };
        inner.pending_save_token = inner.pending_save_token.wrapping_add(1);
        inner.pending_save_token
    }

    fn is_latest_token(&self, token: u64) -> bool {
        self.state
            .lock()
            .map(|inner| inner.ready && inner.pending_save_token == token)
            .unwrap_or(false)
    }
}

pub(crate) fn parse_window_geometry(raw: Option<&str>) -> Option<WindowGeometry> {
    let parsed: WindowGeometry = serde_json::from_str(raw?).ok()?;
    if !parsed.width.is_finite()
        || !parsed.height.is_finite()
        || parsed.width < MIN_PERSISTED_DIMENSION
        || parsed.height < MIN_PERSISTED_DIMENSION
    {
        return None;
    }
    let valid_pos = parsed
        .x
        .zip(parsed.y)
        .filter(|&(x, y)| x > MIN_VALID_POSITION && y > MIN_VALID_POSITION);
    Some(WindowGeometry {
        width: parsed.width,
        height: parsed.height,
        x: valid_pos.map(|(x, _)| x),
        y: valid_pos.map(|(_, y)| y),
        maximized: parsed.maximized,
    })
}

pub(crate) fn read_window_geometry(store: &Store) -> Option<WindowGeometry> {
    match store.setting(WINDOW_GEOMETRY_KEY) {
        Ok(raw) => parse_window_geometry(raw.as_deref()),
        Err(error) => {
            crate::infrastructure::diagnostics::warn("window.geometry.read", error);
            None
        }
    }
}

pub(crate) fn write_window_geometry(store: &Store, geometry: WindowGeometry) {
    let Ok(payload) = serde_json::to_string(&geometry) else {
        return;
    };
    if let Err(error) = store.set_setting(WINDOW_GEOMETRY_KEY, &payload) {
        crate::infrastructure::diagnostics::warn("window.geometry.write", error);
    }
}

fn configured_min_size(app: &AppHandle) -> (f64, f64) {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .or_else(|| app.config().app.windows.first());
    let min_width = config
        .and_then(|window| window.min_width)
        .unwrap_or(DEFAULT_WIDTH);
    let min_height = config
        .and_then(|window| window.min_height)
        .unwrap_or(DEFAULT_HEIGHT);
    (min_width, min_height)
}

fn current_monitor_area(window: &Window) -> Option<MonitorWorkArea> {
    window
        .current_monitor()
        .ok()
        .flatten()
        .map(|monitor| MonitorWorkArea::from_monitor(&monitor))
}

fn logical_inner_size(window: &Window) -> Option<(f64, f64)> {
    let size = window.inner_size().ok()?;
    let scale = window.scale_factor().ok()?;
    if !scale.is_finite() || scale <= 0.0 {
        return None;
    }
    let logical = size.to_logical::<f64>(scale);
    let width = logical.width.round();
    let height = logical.height.round();
    if !width.is_finite()
        || !height.is_finite()
        || width < MIN_PERSISTED_DIMENSION
        || height < MIN_PERSISTED_DIMENSION
    {
        return None;
    }
    Some((width, height))
}

fn valid_outer_position(window: &Window) -> Option<(i32, i32)> {
    let pos = window.outer_position().ok()?;
    if pos.x > MIN_VALID_POSITION && pos.y > MIN_VALID_POSITION {
        Some((pos.x, pos.y))
    } else {
        None
    }
}

pub(crate) fn resolve_restored_geometry(
    saved: WindowGeometry,
    min_width: f64,
    min_height: f64,
    monitors: &[MonitorWorkArea],
    primary_monitor: Option<&MonitorWorkArea>,
    current_monitor: Option<&MonitorWorkArea>,
) -> WindowGeometry {
    let target = if let (Some(sx), Some(sy)) = (saved.x, saved.y) {
        monitors
            .iter()
            .find(|monitor| {
                let half_w = ((saved.width * monitor.scale_factor) * 0.5).round() as i32;
                let half_h = ((saved.height * monitor.scale_factor) * 0.5).round() as i32;
                monitor.contains_point(sx.saturating_add(half_w), sy.saturating_add(half_h))
            })
            .or_else(|| {
                monitors
                    .iter()
                    .find(|monitor| monitor.contains_point(sx, sy))
            })
            .or(primary_monitor)
            .or(current_monitor)
            .or_else(|| monitors.first())
    } else {
        current_monitor
            .or(primary_monitor)
            .or_else(|| monitors.first())
    };

    let Some(monitor) = target else {
        return WindowGeometry {
            width: saved.width.max(min_width),
            height: saved.height.max(min_height),
            x: saved.x,
            y: saved.y,
            maximized: saved.maximized,
        };
    };

    let scale = if monitor.scale_factor.is_finite() && monitor.scale_factor > 0.0 {
        monitor.scale_factor
    } else {
        1.0
    };
    let max_logical_w = (monitor.width as f64 / scale).max(min_width);
    let max_logical_h = (monitor.height as f64 / scale).max(min_height);
    let width = saved.width.clamp(min_width, max_logical_w);
    let height = saved.height.clamp(min_height, max_logical_h);

    let (x, y) = if let (Some(sx), Some(sy)) = (saved.x, saved.y) {
        let phys_w = (width * scale).round().max(0.0) as i32;
        let phys_h = (height * scale).round().max(0.0) as i32;
        let max_x = monitor
            .x
            .saturating_add((monitor.width as i32).saturating_sub(phys_w).max(0));
        let max_y = monitor
            .y
            .saturating_add((monitor.height as i32).saturating_sub(phys_h).max(0));
        (
            Some(sx.clamp(monitor.x, max_x)),
            Some(sy.clamp(monitor.y, max_y)),
        )
    } else {
        (None, None)
    };

    WindowGeometry {
        width,
        height,
        x,
        y,
        maximized: saved.maximized,
    }
}

pub(crate) fn save_main_window_geometry(window: &Window) {
    if window.label() != "main" {
        return;
    }
    if let Some(tracker) = window.try_state::<WindowStateTracker>() {
        if !tracker.is_ready() {
            return;
        }
    }
    if window.is_minimized().unwrap_or(false) || !window.is_visible().unwrap_or(false) {
        return;
    }
    let Some(backend) = window.try_state::<Backend>() else {
        return;
    };
    let previous = read_window_geometry(&backend.store);
    let maximized = window.is_maximized().unwrap_or(false);

    if maximized {
        let (min_width, min_height) = configured_min_size(window.app_handle());
        let (width, height) = previous
            .map(|item| (item.width.max(min_width), item.height.max(min_height)))
            .unwrap_or((DEFAULT_WIDTH.max(min_width), DEFAULT_HEIGHT.max(min_height)));
        let monitor_area = current_monitor_area(window);
        let kept_pos = previous
            .and_then(|item| item.x.zip(item.y))
            .filter(|&(px, py)| monitor_area.map_or(true, |area| area.contains_point(px, py)));
        let (x, y) = match kept_pos.or_else(|| monitor_area.map(|area| area.position())) {
            Some((px, py)) => (Some(px), Some(py)),
            None => (None, None),
        };
        write_window_geometry(
            &backend.store,
            WindowGeometry {
                width,
                height,
                x,
                y,
                maximized: true,
            },
        );
        return;
    }

    let Some((width, height)) = logical_inner_size(window) else {
        return;
    };
    let (x, y) = match valid_outer_position(window) {
        Some((px, py)) => (Some(px), Some(py)),
        None => (
            previous.and_then(|item| item.x),
            previous.and_then(|item| item.y),
        ),
    };
    write_window_geometry(
        &backend.store,
        WindowGeometry {
            width,
            height,
            x,
            y,
            maximized: false,
        },
    );
}

pub(crate) fn schedule_main_window_save(window: &Window) {
    if window.label() != "main" {
        return;
    }
    let Some(tracker) = window.try_state::<WindowStateTracker>() else {
        return;
    };
    if tracker.should_ignore_event() {
        return;
    }
    let token = tracker.bump_save_token();
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(WINDOW_GEOMETRY_SAVE_DEBOUNCE).await;
        let app_for_main = app.clone();
        let _ = app.run_on_main_thread(move || {
            let Some(tracker) = app_for_main.try_state::<WindowStateTracker>() else {
                return;
            };
            if !tracker.is_latest_token(token) {
                return;
            }
            if let Some(main_window) = app_for_main.get_window("main") {
                save_main_window_geometry(&main_window);
            }
        });
    });
}

fn show_main_window_if_allowed(window: &Window) -> AppResult<()> {
    if !cfg!(feature = "plugin-probe") {
        window.show().map_err(|error| error.to_string())?;
        let _ = window.set_focus();
    }
    Ok(())
}

fn apply_saved_geometry(app: &tauri::App, window: &Window) -> AppResult<()> {
    let store = &app.state::<Backend>().store;
    let Some(saved) = read_window_geometry(store) else {
        return Ok(());
    };
    let (min_width, min_height) = configured_min_size(app.handle());
    let monitors: Vec<MonitorWorkArea> = window
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .map(MonitorWorkArea::from_monitor)
        .collect();
    let primary = window
        .primary_monitor()
        .ok()
        .flatten()
        .map(|monitor| MonitorWorkArea::from_monitor(&monitor));
    let current = current_monitor_area(window);
    let resolved = resolve_restored_geometry(
        saved,
        min_width,
        min_height,
        &monitors,
        primary.as_ref(),
        current.as_ref(),
    );

    // Move first so mixed-DPI monitors compute the subsequent logical size at target DPI.
    if let (Some(x), Some(y)) = (resolved.x, resolved.y) {
        window
            .set_position(PhysicalPosition::new(x, y))
            .map_err(|error| error.to_string())?;
    }
    window
        .set_size(LogicalSize::new(resolved.width, resolved.height))
        .map_err(|error| error.to_string())?;
    if resolved.maximized && !cfg!(feature = "plugin-probe") {
        window.maximize().map_err(|error| error.to_string())?;
    }
    write_window_geometry(store, resolved);
    Ok(())
}

pub(crate) fn restore_and_show_main_window(app: &tauri::App) -> AppResult<()> {
    let Some(window) = app.get_window("main") else {
        return Ok(());
    };
    let restore_result = apply_saved_geometry(app, &window);
    if let Some(tracker) = app.try_state::<WindowStateTracker>() {
        tracker.mark_restored();
    }
    let show_result = show_main_window_if_allowed(&window);
    restore_result?;
    show_result
}

#[cfg(test)]
mod tests {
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
    fn window_geometry_accepts_legacy_payloads_and_rejects_invalid_values() {
        assert_eq!(
            parse_window_geometry(Some(r#"{"width":1440,"height":900,"maximized":true}"#)),
            Some(WindowGeometry {
                width: 1440.0,
                height: 900.0,
                x: None,
                y: None,
                maximized: true,
            })
        );
        assert_eq!(
            parse_window_geometry(Some(r#"{"width":1440,"height":900,"x":120,"y":80}"#)),
            Some(WindowGeometry {
                width: 1440.0,
                height: 900.0,
                x: Some(120),
                y: Some(80),
                maximized: false,
            })
        );
        // Sentinel off-screen minimized coordinates are stripped while preserving valid size.
        assert_eq!(
            parse_window_geometry(Some(r#"{"width":1440,"height":900,"x":-32000,"y":-32000}"#)),
            Some(WindowGeometry {
                width: 1440.0,
                height: 900.0,
                x: None,
                y: None,
                maximized: false,
            })
        );
        assert!(parse_window_geometry(Some(r#"{"width":0,"height":900}"#)).is_none());
        assert!(parse_window_geometry(Some(r#"{"width":80,"height":900}"#)).is_none());
        assert!(parse_window_geometry(Some(r#"{"width":1440}"#)).is_none());
        assert!(parse_window_geometry(Some("invalid")).is_none());
        assert!(parse_window_geometry(None).is_none());
    }

    #[test]
    fn window_geometry_survives_restart_with_position_and_maximized_flag() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("settings.sqlite3");
        let store = crate::storage::Store::open(&path).unwrap();
        let expected = WindowGeometry {
            width: 1360.0,
            height: 820.0,
            x: Some(240),
            y: Some(95),
            maximized: true,
        };
        write_window_geometry(&store, expected);
        drop(store);
        let store = crate::storage::Store::open(&path).unwrap();
        assert_eq!(read_window_geometry(&store), Some(expected));
    }

    #[test]
    fn resolve_preserves_secondary_monitor_position_across_mixed_dpi() {
        let primary = monitor(0, 0, 1920, 1040, 1.0);
        let secondary = monitor(1920, 0, 2880, 1800, 1.5);
        let saved = WindowGeometry {
            width: 1440.0,
            height: 900.0,
            x: Some(2040),
            y: Some(120),
            maximized: false,
        };

        let resolved = resolve_restored_geometry(
            saved,
            1200.0,
            720.0,
            &[primary, secondary],
            Some(&primary),
            Some(&primary),
        );

        assert_eq!(resolved, saved);
    }

    #[test]
    fn resolve_clamps_disconnected_monitor_position_and_oversized_bounds_to_primary() {
        let primary = monitor(0, 0, 1920, 1040, 1.0);
        let saved = WindowGeometry {
            width: 2400.0,
            height: 1400.0,
            x: Some(2600),
            y: Some(300),
            maximized: false,
        };

        let resolved = resolve_restored_geometry(
            saved,
            1200.0,
            720.0,
            &[primary],
            Some(&primary),
            Some(&primary),
        );

        assert_eq!(
            resolved,
            WindowGeometry {
                width: 1920.0,
                height: 1040.0,
                x: Some(0),
                y: Some(0),
                maximized: false,
            }
        );
    }

    #[test]
    fn resolve_clamps_partially_offscreen_window_inside_work_area() {
        let primary = monitor(0, 0, 1920, 1040, 1.0);
        let saved = WindowGeometry {
            width: 1400.0,
            height: 800.0,
            x: Some(1600),
            y: Some(700),
            maximized: false,
        };

        let resolved = resolve_restored_geometry(
            saved,
            1200.0,
            720.0,
            &[primary],
            Some(&primary),
            Some(&primary),
        );

        assert_eq!(
            resolved,
            WindowGeometry {
                width: 1400.0,
                height: 800.0,
                x: Some(520),
                y: Some(240),
                maximized: false,
            }
        );
    }

    #[test]
    fn resolve_keeps_legacy_missing_position_unset() {
        let primary = monitor(0, 0, 1920, 1040, 1.0);
        let saved = WindowGeometry {
            width: 1360.0,
            height: 820.0,
            x: None,
            y: None,
            maximized: false,
        };

        let resolved = resolve_restored_geometry(
            saved,
            1200.0,
            720.0,
            &[primary],
            Some(&primary),
            Some(&primary),
        );

        assert_eq!(resolved, saved);
    }
}
