# 恢复高帧率背景缩放效果与设置栏右侧圆角方案 (v1.0.4 Plan)

## 1. 目标与背景

在确认纯抽屉滑出 + 遮罩淡入达到完全流畅后，进一步完善视觉与交互体验：

1. **恢复背景缩放效果**：抽屉拉出及打开期间，主工作区容器（`.app-shell`）向右平移并轻微缩小（`translate3d(24px, 0, 0) scale(0.94)`）；
2. **保持高帧率纯 GPU 合成**：严格统一 `.app-shell` 起止与拖拽期的 `translate3d(Xpx, 0, 0) scale(S)` 函数签名，防止退化为矩阵分解；仅在 `[data-drawer-active='true']` 时按需赋予 `will-change: transform`，且仅动画化 `transform`，并在拖拽期通过内联 `style.transform` 逐帧同步写入以绕过 `calc(var(...))` 延迟；
3. **设置栏右侧圆角**：为移动端 `.settings-sheet` 增加右侧 20px 圆角（`border-top-right-radius: 20px; border-bottom-right-radius: 20px;`），提升抽屉边缘质感。

---

## 2. 改动方案

- **[app/src/styles/drawer.css](../../../app/src/styles/drawer.css)**：
  - 恢复 `.app-shell` 的背景缩放、右移与 `[data-drawer-dragging='true']` 过渡禁用，保留 `@layer base` 内 `[hidden]` 覆写及 `[data-closed]` 规则；
  - 为 `.settings-sheet` 增加 `border-top-right-radius: 20px; border-bottom-right-radius: 20px;`；
  - 添加 `prefers-reduced-motion` 对 `.app-shell` 的过渡缩短支持。
- **[app/src/features/settings/shell/settings-drawer.ts](../../../app/src/features/settings/shell/settings-drawer.ts)**：
  - `TARGET_SELECTORS` 恢复为 `['.app-shell', '.settings-sheet', '.settings-sheet-backdrop']`；
  - `flushProgressToTargets()` 在 `dragging === true` 时同步为 `.app-shell` 写入 `translate3d(${24 * progress}px, 0, 0) scale(${1 - 0.06 * progress})`，松手时清空内联 `style.transform`。
- **单元测试对齐**：
  - [app/tests/mobile-drawer-style.test.mjs](../../../app/tests/mobile-drawer-style.test.mjs) 与 [app/tests/mobile-settings-drawer-store.test.mjs](../../../app/tests/mobile-settings-drawer-store.test.mjs)。

---

## 3. 验证与交付

- `node --test app/tests/mobile-*.test.mjs` 全部通过；
- `pnpm --dir app exec tsc --noEmit` 0 错误、`pnpm --dir app format` 通过；
- 重新编译并替换 `release-packages/Nons-Android-arm64.apk`，运行 `scripts/verify-android-apk.py` 校验通过。
