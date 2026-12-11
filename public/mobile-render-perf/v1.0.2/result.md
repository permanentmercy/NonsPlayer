# 移动端抽屉合成器线程流畅度深度优化产物报告 (v1.0.2)

## 1. 修复内容与改造细节

1. **抽屉常驻合成层预热（去除 `display: none` 开关重建）**
   - **[drawer.css](../../../app/src/styles/drawer.css)**：在 `:root[data-platform='android']` 下始终保持 `.settings-sheet[hidden]` 为 `display: flex !important;`、`.settings-sheet-backdrop[hidden]` 为 `display: block !important;`，避免每次开关抽屉时从 `display: none` 重新布局并重建 GPU 合成层纹理；同时将 Android 端 `.settings-sheet` 阴影收窄为轻量 `box-shadow: 2px 0 12px rgb(0 0 0 / 0.14);`。

2. **静态 GPU 合成线程端点（[settings-drawer.ts](../../../app/src/features/settings/shell/settings-drawer.ts)、[drawer.css](../../../app/src/styles/drawer.css)、[settings.css](../../../app/src/styles/settings.css)）**
   - 在 `settings-drawer.ts` 新增 `syncOpenFlag()`，在 `:root` 同步维护 `data-drawer-open`（`progress >= 1 && !dragging ? 'true' : 'false'`）。
   - 关闭态与打开态（`[data-drawer-open='true']`）全部使用静态 `transform` / `opacity` 端点（`translate3d(-100%, 0, 0)` ↔ `translate3d(0, 0, 0)`、`opacity: 0` ↔ `opacity: 1`、`translate3d(0, 0, 0) scale(1)` ↔ `translateX(24px) scale(0.94) translateZ(0)`），让点击打开/关闭与松手回弹/吸附过渡 100% 运行在 GPU 合成线程上；仅在 `[data-drawer-dragging='true']` 时通过 `--nons-drawer-progress` 1:1 跟手。

3. **消除拖拽中 React/Dialog 卡顿与 `useScrollLock` 重排**
   - **[tab-pager.tsx](../../../app/src/features/mobile/tab-pager.tsx)**：在 `onTouchStart` 缓存 `drawerWidth`，在 `dragging` 分支仅当 `node.scrollLeft !== 0` 时归零，并将 `requestSettingsSheet()` 延迟到 `onTouchEnd` 确认打开抽屉时再调用，确保跟手拖拽期间零 React 状态更新与弹窗挂载开销。
   - **[settings-dialog.tsx](../../../app/src/features/settings/shell/settings-dialog.tsx)**：为 `Sheet` 显式传入 `modal="trap-focus"`，跳过 Base UI 默认 `modal={true}` 引发的 `useScrollLock` 布局读取与 `document.body.style` 修改；引入稳定布尔值 `isMobileSheet` 替代内联回调 `onOpenPage` 作为移动端抽屉副作用依赖，消除无关重渲染触发 `resetDrawer()`。
   - **[settings-home.tsx](../../../app/src/features/settings/shell/settings-home.tsx)**：使用 `memo` 包裹 `SettingsHome`。

## 2. 单元测试、构建与 APK 打包校验

- **单元测试适配与扩展**：
  - [mobile-tab-pager.test.mjs](../../../app/tests/mobile-tab-pager.test.mjs)：验证右滑拖拽过程中 `settingsRequests` 保持为 `0`（零 React 唤醒），并在 `touchend` 确认打开时发起请求。
  - [mobile-settings-drawer-store.test.mjs](../../../app/tests/mobile-settings-drawer-store.test.mjs)：验证 `data-drawer-open` 在初始、中间进度、拖拽态、完成打开与重置态下的状态流转。
- **验证与构建结果**：
  - `pnpm --dir app test`：**通过**（`tests 736`，`pass 736`，`fail 0`）。
  - `pnpm --dir app build`：**通过**（`tsc && vite build` 零错误完成）。
  - `pnpm --dir app format:check`：通过 Prettier 与 `cargo fmt --check`。
- **Android ARM64 APK 产物与校验**：
  - 构建命令：`pnpm --dir app build:android`
  - 分发路径：`release-packages/Nons-Android-arm64.apk`
  - 文件大小：`325,631,035` 字节（~310.55 MB）
  - 更新时间：`2026/11/27 13:45:55`
  - SHA-256：`78F934A68D5A002F642823920443FC359965F17DAACF130FAC10EA70E22553AA`
  - `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`：**通过**（`Verified ARM64 runtime and offline frontend`，v2/v3 签名与 16KB 对齐校验均通过）。
