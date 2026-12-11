# 恢复高帧率背景缩放效果与设置栏右侧圆角结果报告 (v1.0.4 Result)

## 1. 任务概述

在保证设置抽屉纯滑出高帧率的基础上，恢复了侧边抽屉打开及拖动过程中背后主界面的 YouTube 风格缩放效果，并为设置栏右侧添加圆角装饰，同时完成全套测试与最新 Android ARM64 APK 编译替换。

---

## 2. 核心实现与优化机制

1. **高帧率背景缩放恢复 ([drawer.css](../../../app/src/styles/drawer.css))**：
   - **严格统一变换函数签名**：关闭态 `transform: translate3d(0px, 0, 0) scale(1);`、打开态 `transform: translate3d(24px, 0, 0) scale(0.94);`、拖拽期同样严格按 `translate3d(${24 * progress}px, 0, 0) scale(${1 - 0.06 * progress})` 输出，彻底避免混合签名退化为 CPU 矩阵分解插值；
   - **按需分配 GPU 合成层**：仅在 `[data-drawer-active='true']` 期间为 `.app-shell` 施加 `will-change: transform;` 与预设静态圆角 `border-radius: 16px;`，过渡仅动画化 `transform`，不触发任何每帧 `border-radius` 或投影重绘；关闭后彻底释放合成层显存。
2. **设置栏右侧圆角 ([drawer.css](../../../app/src/styles/drawer.css))**：
   - 为 `:root[data-platform='android'] .settings-sheet` 新增 `border-top-right-radius: 20px; border-bottom-right-radius: 20px;`，呈现顺滑柔和的右侧边界圆角与阴影层次。
3. **三端同步内联 1:1 跟手驱动 ([settings-drawer.ts](../../../app/src/features/settings/shell/settings-drawer.ts))**：
   - 将 `TARGET_SELECTORS` 恢复为 `['.app-shell', '.settings-sheet', '.settings-sheet-backdrop']`；
   - 在 `dragging === true` 期间同步向 `.app-shell`、`.settings-sheet` 和遮罩写入内联 `style.transform`/`style.opacity` 绕过 WebView `calc(var(...))` 延迟，松手瞬间清空并交由 CSS 静态端点完成平滑吸附/回弹。
4. **修复从右向左滑回关闭动画被 `[hidden]` 截断问题 ([drawer.css](../../../app/src/styles/drawer.css))**：
   - 将 `@layer base` 内的 `.settings-sheet[hidden]` / `.settings-sheet-backdrop[hidden]` 显隐放行规则去掉 `[data-drawer-active='true']` 条件限制，确保从右向左关闭瞬间（`data-drawer-active` 刚切回 `'false'`、Base UI 加上 `hidden` 时）不被 Tailwind 的 `[hidden] { display: none !important }` 瞬间隐身，完整播放 240ms 平滑收起与遮罩淡出动画；`will-change` 与交互屏蔽依然在关闭态保持按需卸载与禁止点击穿透。
5. **单测对齐与校验**：
   - 同步更新 [mobile-drawer-style.test.mjs](../../../app/tests/mobile-drawer-style.test.mjs) 与 [mobile-settings-drawer-store.test.mjs](../../../app/tests/mobile-settings-drawer-store.test.mjs)，验证背景缩放、右侧 20px 圆角、`@layer base` `[hidden]` 显隐覆写及三端拖拽跟手逻辑。

---

## 3. 验证与交付

- **移动端测试**：`node --test app/tests/mobile-*.test.mjs` — **108 / 108 全部通过**
- **TypeScript & 格式化**：`pnpm --dir app exec tsc --noEmit`（0 错误）与 `pnpm --dir app format` 通过
- **Android ARM64 APK**：
  - 分发路径：`release-packages/Nons-Android-arm64.apk`
  - 文件大小：325,485,547 字节（~310.41 MB）
  - 更新时间：`2026/12/05 21:10:35`
  - SHA-256：`0C887BB11D96AAAC2D5028BE449925B7AA893F8EB3DC79BF4CF2360F440891F7`
  - 完整性校验：`python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk` -> **通过**（`Verified ARM64 runtime and offline frontend`，v2/v3 签名正常）
