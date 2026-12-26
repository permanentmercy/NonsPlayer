use crate::{application::Backend, model::AppResult};
use serde::{Deserialize, Serialize};
use std::{sync::Mutex, time::Duration};
use tauri::{Manager, Monitor, PhysicalPosition, Window};

const WINDOW_STATE_KEY: &str = "mainWindowSize";
const SAVE_DEBOUNCE: Duration = Duration::from_millis(180);
const DEFAULT_WIDTH: f64 = 1200.0;
const DEFAULT_HEIGHT: f64 = 720.0;
/// Windows moves minimized windows to (-32000, -32000); guard against sentinel coordinates.
const MINIMIZED_COORD_SENTINEL: i32 = -30_000;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
pub(crate) struct WindowBounds {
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
struct MonitorWorkArea {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    scale_factor: f64,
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

    fn right(self) -> i64 {
        self.x as i64 + self.width as i64
    }

    fn bottom(self) -> i64 {
        self.y as i64 + self.height as i64
    }

    fn intersection_area(self, x: i32, y: i32, width: i64, height: i64) -> i64 {
        let left = (self.x as i64).max(x as i64);
        let top = (self.y as i64).max(y as i64);
        let right = self.right().min((x as i64).saturating_add(width));
        let bottom = self.bottom().min((y as i64).saturating_add(height));
        let w = (right - left).max(0);
        let h = (bottom - top).max(0);
        w.saturating_mul(h)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct RestorePlan {
    width: f64,
    height: f64,
    position: Option<PhysicalPosition<i32>>,
    scale: f64,
    maximized: bool,
}

#[derive(Default)]
struct WindowState {
    bounds: Option<WindowBounds>,
    persisted: Option<WindowBounds>,
    pending: Option<tauri::async_runtime::JoinHandle<()>>,
}

fn parse_window_bounds(raw: Option<&str>) -> Option<WindowBounds> {
    let mut bounds: WindowBounds = serde_json::from_str(raw?).ok()?;
    if !(bounds.width.is_finite()
        && bounds.height.is_finite()
        && bounds.width > 0.0
        && bounds.height > 0.0)
    {
        return None;
    }
    // Discard partial or Windows minimized sentinel coordinates while keeping valid dimensions.
    match (bounds.x, bounds.y) {
        (Some(x), Some(y)) if x > MINIMIZED_COORD_SENTINEL && y > MINIMIZED_COORD_SENTINEL => {}
        _ => {
            bounds.x = None;
            bounds.y = None;
        }
    }
    Some(bounds)
}

fn read_window_bounds(store: &crate::storage::Store) -> Option<WindowBounds> {
    let raw = store.setting(WINDOW_STATE_KEY).unwrap_or_else(|error| {
        crate::infrastructure::diagnostics::warn("window.state.read", error);
        None
    });
    parse_window_bounds(raw.as_deref())
}

fn write_window_bounds(store: &crate::storage::Store, bounds: WindowBounds) -> bool {
    let Ok(value) = serde_json::to_string(&bounds) else {
        crate::infrastructure::diagnostics::warn("window.state.write", "主窗口状态序列化失败");
        return false;
    };
    if let Err(error) = store.set_setting(WINDOW_STATE_KEY, &value) {
        crate::infrastructure::diagnostics::warn("window.state.write", error);
        return false;
    }
    true
}

fn configured_bounds(window: &Window) -> (f64, f64) {
    window
        .app_handle()
        .config()
        .app
        .windows
        .iter()
        .find(|config| config.label == window.label())
        .map_or((DEFAULT_WIDTH, DEFAULT_HEIGHT), |config| {
            (config.width, config.height)
        })
}

fn resolve_restore_plan(
    saved: WindowBounds,
    min_width: f64,
    min_height: f64,
    monitors: &[MonitorWorkArea],
    primary: Option<MonitorWorkArea>,
) -> RestorePlan {
    // Pick the monitor with the largest overlap against the saved window rect.
    let matched_monitor = match (saved.x, saved.y) {
        (Some(x), Some(y)) => monitors
            .iter()
            .copied()
            .filter_map(|monitor| {
                let phys_w = (saved.width * monitor.scale_factor).round().max(1.0) as i64;
                let phys_h = (saved.height * monitor.scale_factor).round().max(1.0) as i64;
                let area = monitor.intersection_area(x, y, phys_w, phys_h);
                (area > 0).then_some((area, monitor))
            })
            .max_by_key(|(area, _)| *area)
            .map(|(_, monitor)| monitor),
        _ => None,
    };

    let target_monitor = matched_monitor
        .or(primary)
        .or_else(|| monitors.first().copied());

    let (max_width, max_height) = target_monitor.map_or((f64::MAX, f64::MAX), |monitor| {
        (
            monitor.width as f64 / monitor.scale_factor,
            monitor.height as f64 / monitor.scale_factor,
        )
    });

    let width = saved.width.clamp(min_width, max_width.max(min_width));
    let height = saved.height.clamp(min_height, max_height.max(min_height));

    let position = match (saved.x, saved.y, matched_monitor) {
        (Some(raw_x), Some(raw_y), Some(monitor)) => {
            let phys_w = (width * monitor.scale_factor).round() as i64;
            let phys_h = (height * monitor.scale_factor).round() as i64;
            let max_x = (monitor.right() - phys_w).max(monitor.x as i64);
            let max_y = (monitor.bottom() - phys_h).max(monitor.y as i64);
            let clamped_x = (raw_x as i64).clamp(monitor.x as i64, max_x) as i32;
            let clamped_y = (raw_y as i64).clamp(monitor.y as i64, max_y) as i32;
            Some(PhysicalPosition::new(clamped_x, clamped_y))
        }
        // Saved position was missing (legacy payload) or its external monitor is detached.
        _ => target_monitor.map(|m| {
            PhysicalPosition::new(
                m.x + ((m.width as f64 - width * m.scale_factor).max(0.0) / 2.0).round() as i32,
                m.y + ((m.height as f64 - height * m.scale_factor).max(0.0) / 2.0).round() as i32,
            )
        }),
    };

    RestorePlan {
        width,
        height,
        position,
        scale: target_monitor.map_or(1.0, |m| m.scale_factor),
        maximized: saved.maximized,
    }
}

fn sample<T>(value: tauri::Result<T>) -> Option<T> {
    value
        .inspect_err(|error| crate::infrastructure::diagnostics::warn("window.state.sample", error))
        .ok()
}

fn sample_window_bounds(window: &Window, previous: Option<WindowBounds>) -> Option<WindowBounds> {
    if sample(window.is_minimized())?
        || sample(window.is_fullscreen())?
        || !sample(window.is_visible())?
    {
        return None;
    }

    if sample(window.is_maximized())? {
        let (width, height, x, y) = previous
            .map(|prev| (prev.width, prev.height, prev.x, prev.y))
            .unwrap_or_else(|| {
                let (w, h) = configured_bounds(window);
                (w, h, None, None)
            });
        return Some(WindowBounds {
            width,
            height,
            x,
            y,
            maximized: true,
        });
    }

    let scale = sample(window.scale_factor())?;
    if !scale.is_finite() || scale <= 0.0 {
        return None;
    }
    let size = sample(window.inner_size())?.to_logical::<f64>(scale);
    if !size.width.is_finite()
        || !size.height.is_finite()
        || size.width <= 0.0
        || size.height <= 0.0
    {
        return None;
    }
    let position = sample(window.outer_position()).and_then(|pos| {
        (pos.x > MINIMIZED_COORD_SENTINEL && pos.y > MINIMIZED_COORD_SENTINEL)
            .then_some((pos.x, pos.y))
    });
    let (x, y) = match position {
        Some((px, py)) => (Some(px), Some(py)),
        None => previous.map_or((None, None), |prev| (prev.x, prev.y)),
    };

    Some(WindowBounds {
        width: size.width,
        height: size.height,
        x,
        y,
        maximized: false,
    })
}

pub(crate) fn create_main_window(app: &tauri::App, store: &crate::storage::Store) -> AppResult<()> {
    let mut config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .ok_or("主窗口配置不可用")?
        .clone();
    if super::autostart::launched_by_autostart() {
        let silent = super::autostart::silent_startup_enabled(store).unwrap_or_else(|error| {
            crate::infrastructure::diagnostics::warn(
                "autostart.silent_startup.startup_read",
                error,
            );
            false
        });
        config.visible &= !silent;
    }
    let saved = read_window_bounds(store);
    if let Some(bounds) = saved {
        let monitors = sample(app.available_monitors()).unwrap_or_default();
        let areas: Vec<_> = monitors.iter().map(MonitorWorkArea::from_monitor).collect();
        let primary = sample(app.primary_monitor())
            .flatten()
            .as_ref()
            .map(MonitorWorkArea::from_monitor);
        let plan = resolve_restore_plan(
            bounds,
            config.min_width.unwrap_or(1.0),
            config.min_height.unwrap_or(1.0),
            &areas,
            primary,
        );
        plan.apply(&mut config);
    }
    // Tao normally shows the restored rectangle before maximizing it. Keep the
    // normal placement for Restore, but give Windows the very first show command.
    #[cfg(windows)]
    let show_maximized = config.visible && config.maximized;
    #[cfg(windows)]
    if show_maximized {
        config.visible = false;
        config.maximized = false;
    }
    let builder =
        tauri::WebviewWindowBuilder::from_config(app, &config).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    let builder = if let Some(data) = crate::infrastructure::directories::portable() {
        builder
            .initialization_script(if crate::performance::root().is_some() {
                "window.__NONS_PERFORMANCE__ = true;"
            } else {
                ""
            })
            .data_directory(data.join("webview"))
    } else {
        builder
    };
    let _main = builder.build().map_err(|e| e.to_string())?;
    #[cfg(windows)]
    if show_maximized {
        use windows::Win32::{
            Foundation::HWND,
            UI::WindowsAndMessaging::{ShowWindow, SW_SHOWMAXIMIZED},
        };
        let handle = _main.hwnd().map_err(|e| e.to_string())?;
        // SAFETY: setup owns the freshly created HWND and runs on its UI thread.
        // ShowWindow returns the previous visibility, not a success flag.
        unsafe {
            let _ = ShowWindow(HWND(handle.0), SW_SHOWMAXIMIZED);
        }
        // Synchronize Tao's visibility flag for subsequent tray and focus actions.
        _main.show().map_err(|e| e.to_string())?;
    }
    app.manage(Mutex::new(WindowState {
        bounds: saved,
        persisted: saved,
        pending: None,
    }));
    Ok(())
}

impl RestorePlan {
    fn apply(self, config: &mut tauri::utils::config::WindowConfig) {
        config.width = self.width;
        config.height = self.height;
        config.maximized = self.maximized;
        if let Some(pos) = self.position {
            let logical = pos.to_logical::<f64>(self.scale);
            config.center = false;
            config.x = Some(logical.x);
            config.y = Some(logical.y);
        }
    }
}

impl WindowState {
    // Serialize writes with the exit flush so a delayed save cannot overwrite newer bounds.
    fn persist(&mut self, store: &crate::storage::Store) {
        if let Some(bounds) = self.bounds {
            if self.persisted != Some(bounds) && write_window_bounds(store, bounds) {
                self.persisted = Some(bounds);
            }
        }
    }
}

// Windows dispatches move/resize before the maximized flag settles. Sample only
// after the burst, otherwise the maximized rectangle replaces the normal one.
pub(crate) fn on_geometry_changed(window: &Window) {
    let Some(state) = window.try_state::<Mutex<WindowState>>() else {
        return;
    };
    let Ok(mut state) = state.lock() else {
        crate::infrastructure::diagnostics::warn("window.state.schedule", "主窗口状态锁不可用");
        return;
    };
    if let Some(task) = state.pending.take() {
        task.abort();
    }
    let window = window.clone();
    state.pending = Some(tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SAVE_DEBOUNCE).await;
        let target = window.clone();
        if let Err(error) = window.run_on_main_thread(move || flush(&target)) {
            crate::infrastructure::diagnostics::warn("window.state.schedule", error);
        }
    }));
}

pub(crate) fn flush(window: &Window) {
    let Some(state) = window.try_state::<Mutex<WindowState>>() else {
        return;
    };
    let Some(backend) = window.try_state::<Backend>() else {
        return;
    };
    let Ok(mut state) = state.lock() else {
        crate::infrastructure::diagnostics::warn("window.state.lock", "主窗口状态锁不可用");
        return;
    };
    if let Some(task) = state.pending.take() {
        task.abort();
    }
    if let Some(bounds) = sample_window_bounds(window, state.bounds) {
        state.bounds = Some(bounds);
    }
    state.persist(&backend.store);
}

#[cfg(test)]
mod tests;
