# 安卓端 Bug 修复与纯抽屉滑出 + 遮罩淡入重构方案 (v1.0.3 Plan)

## 1. 目标与背景

针对代码审查定位的 5 个功能/交互 Bug 与 4 个性能瓶颈，进行全面修复并正式将移动端设置抽屉重构为**纯抽屉滑出 + 遮罩淡入**：

1. 彻底移除 `.app-shell` 的全屏缩放（`scale(0.94)`）与位移（`translateX(24px)`），避免 WebView GPU 将整屏内容压缩重采样引发掉帧；
2. 抽屉（`.settings-sheet`）仅做 `translate3d` 纯滑出，遮罩（`.settings-sheet-backdrop`）仅做 `opacity` 纯淡入，且仅在 `[data-drawer-active='true']` 期间分配 `will-change` 与显示节点；
3. 将 `TabPager` 的 `touchmove` 恢复为 `{ passive: false }` 并在拖拽抽屉期间精准 `preventDefault()`，杜绝双向拖拽时底层横向切页争抢 `scrollLeft`；
4. 修复 `SettingsDialog` 的 `modal` 模式、`drawer.css` 中 `[data-closed]` 选择器错误、全屏播放器关闭动画末尾闪回、工作区后台隐式保留以及离屏封面并发解码风暴。

---

## 2. 改动列表

- **抽屉动画架构与样式**：
  - `app/src/styles/drawer.css`、`app/src/styles/settings.css`、`app/src/features/settings/shell/settings-drawer.ts`
- **Bug 修复与合成层/解码治理**：
  - `app/src/features/mobile/tab-pager.tsx`
  - `app/src/features/settings/shell/settings-dialog.tsx`
  - `app/src/features/playback/mobile/use-mobile-player-gestures.ts`
  - `app/src/features/workspace/music-workspace.tsx`
  - `app/src/styles/android.css`、`app/src/styles/tab-pager.css`、`app/src/styles/music-controls.css`
  - `app/src/components/music/cover.tsx`
- **单元测试对齐**：
  - `app/tests/mobile-drawer-style.test.mjs`、`app/tests/mobile-settings-drawer-store.test.mjs`、`app/tests/mobile-tab-pager.test.mjs`、`app/tests/cover-source.test.mjs`

---

## 3. 验证标准

- `node --test app/tests/mobile-*.test.mjs app/tests/cover-source.test.mjs` 全部通过；
- `pnpm --dir app exec tsc --noEmit` 0 错误；
- `pnpm --dir app test` 全量通过；
- `pnpm --dir app format` 代码格式化通过。
