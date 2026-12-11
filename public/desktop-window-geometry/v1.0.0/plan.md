# 桌面端窗口几何记忆与无闪烁启动恢复方案 (`v1.0.0`)

## 1. 问题根因分析

1. **启动时先创建默认大小可见窗口，再延伸/缩放至上次大小**
   - `app/src-tauri/tauri.conf.json` 中 `windows[0]` 未配置 `"visible": false`，Tauri 启动时立即以 `1200×720` 显示窗口，随后 `desktop::setup` 调用 `restore_main_window_size` 修改大小（及最大化），导致用户肉眼看到窗口先出现再拉伸。
2. **窗口位置（`x`, `y`）完全未记忆，且窗口大小记忆偶发丢失**
   - 原 `WindowSize` 仅包含 `{ width, height, maximized }`，未记录位置坐标，也未监听 `WindowEvent::Moved` 或调用 `set_position`。
   - 原 `save_main_window_size` 未过滤最小化（`is_minimized`）、隐藏（`!is_visible`）或异常尺寸/坐标（如 Windows 最小化时的 `-32000` 坐标或 `0×0`），最小化到托盘或异常状态触发 `Resized` 时会覆盖正确记录。
   - 原 `WINDOW_SIZE_SAVE_INTERVAL` 采用前缘节流（leading throttle），连续拖拽缩放或移动结束时最后 300ms 内的事件会被静默丢弃。
   - 窗口启动恢复期间的异步 `Resized` / `ScaleFactorChanged` 回声事件可能在状态稳定前覆盖持久化值；同时，隐藏窗口后直接退出或触发 `confirm_main_close` 隐藏前若未保存，也会导致最后状态丢失。

## 2. 修复方案设计

1. **隐藏初始化 + 先恢复后显示 (`tauri.conf.json` + `window_state.rs`)**
   - 在 `app/src-tauri/tauri.conf.json` 的 `app.windows[0]` 中设置 `"visible": false`（Android 端由 `tauri.android.conf.json` 覆盖，不受影响）。
   - 在 `restore_and_show_main_window` 中：先读取持久化状态并恢复非最大化尺寸与多显示器安全校验后的物理位置，标记恢复完成并设置短暂抑制期，再处理最大化或直接 `show()` + `set_focus()`（`plugin-probe` 特性除外；首次安装无记录或恢复异常也必须保证最终 `show()`）。
2. **独立模块 `app/src-tauri/src/platform/window_state.rs`**
   - 定义 `WindowGeometry { width, height, x: Option<i32>, y: Option<i32>, maximized: bool }`，沿用 SQLite 设置键 `"mainWindowSize"`，完全兼容旧版无 `x`/`y` 的 JSON。
   - `save_main_window_geometry`：仅在 `ready == true`、窗口可见且非最小化时保存；忽略 `< 100.0` 的异常逻辑尺寸与 `<= -30000` 的离屏坐标；处于最大化状态时保留上一次正常非最大化宽高，并确保保存有效的当前显示器工作区位置（如原本已有同显示器有效位置则保留）。
   - `schedule_main_window_save`：以 `300ms` 尾缘防抖（trailing debounce）替代前缘节流，并尊重 `suppress_until`（启动恢复后 500ms 内跳过回声事件），确保拖拽/移动结束后的最终状态不丢失。
   - `resolve_restored_geometry`：支持多显示器与混合 DPI 缩放，将恢复尺寸限制在目标显示器工作区范围内，并在找不到包含原窗口中心点的显示器（如外接显示器断开）时回退至主显示器并钳位坐标到工作区内。
3. **接入 `desktop.rs`**
   - 替换旧 `WindowSize` / `WindowSizeSave` 逻辑，导出 `pub(crate) use super::window_state::save_main_window_geometry as save_main_window_size;` 以兼容 `application::mod` 的退出保存调用。
   - 在 `confirm_main_close` 隐藏或退出前、`CloseRequested` 隐藏前均主动调用一次 `save_main_window_size`。
   - 在 `on_window_event` 中同时监听 `Resized`、`Moved` 和 `ScaleFactorChanged` 并调用 `schedule_main_window_save`。

## 3. 验证标准

- `cargo fmt --manifest-path app/src-tauri/Cargo.toml -- --check` 通过。
- `cargo test --manifest-path app/src-tauri/Cargo.toml --lib platform::` 全部单元测试通过（含旧格式兼容、`-32000` 过滤、SQLite 持久化往返、多显示器与断连回退钳位、超大尺寸限制）。
- `cargo check --manifest-path app/src-tauri/Cargo.toml` 无报错。
- `pnpm --dir app test` 与 `pnpm --dir app format:check` 通过。
