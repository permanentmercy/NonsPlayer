# mobile-render-perf v1.0.5 实施计划

## 问题背景

移动端底部三个主页面（我的音乐 / 发现 / 本地）通过 `TabPager` 切换时，依赖浏览器原生的 `node.scrollTo({ left: target, behavior: 'smooth' })`。Chromium WebView 内置的 `smooth` 滚动耗时约 500ms+ 且尾段减速拖沓，导致点击底部导航切换页面不够干脆利落；同时首次挂载或从子页返回时 `committed.current === -1` 也可能触发平滑滚动。

## 改动方案

1. **自定义快速急停 `rAF` 滚动曲线（`app/src/features/mobile/tab-pager.tsx`）**：
   - 新增 `scrollFrame` ref 与 `cancelScrollAnimation` 辅助函数，支持随时取消进行中的动画并恢复 `node.style.scrollSnapType = ''`。
   - `scrollToIndex(index, behavior)`：
     - 先调用 `cancelScrollAnimation(node)` 清理旧动画。
     - 当 `behavior !== 'smooth'` 或命中 `(prefers-reduced-motion: reduce)` 或无 `requestAnimationFrame` 时，走 `auto` 瞬间对齐。
     - 否则启动 `requestAnimationFrame` 插值动画，采用 `easeOutQuart`（`1 - (1 - t)^4`）急停曲线：跨 1 页耗时 `160ms`，跨多页耗时 `190ms`；动画期间临时设 `node.style.scrollSnapType = 'none'` 防止 CSS `scroll-snap-type: x mandatory` 回弹拉扯，结束后恢复 `''` 并同步 `committed.current` 与 `aligning.current = false`。
   - 首次挂载/返回对齐（`committed.current === -1`）强制使用 `'auto'` 瞬间就位，不再触发动画。
   - 手指按下（`onTouchStart`）与组件卸载时主动调用 `cancelScrollAnimation` 打断正在进行的滚动动画，保证跟手即停。
   - 将 `onScroll` 内的 `settleTimer` 防抖时间由 `80ms` 收紧至 `50ms`。

2. **单元测试覆盖（`app/tests/mobile-tab-pager.test.mjs`）**：
   - 为 `mountPager` 暴露 `setActiveIndex`，保持首次挂载对齐使用 `behavior: 'auto'` 的断言通过。
   - 新增测试用例验证动态切换 `activeIndex` 时，220ms 内完成目标页对齐（`scrollLeft === 320`）、`scrollSnapType` 恢复为 `''`、且不再调用原生 `scrollTo({ behavior: 'smooth' })`。

3. **验证与构建打包**：
   - 运行 `node --test app/tests/mobile-*.test.mjs`、`pnpm --dir app exec tsc --noEmit`、`pnpm --dir app format`。
   - 运行 `pnpm --dir app build:android` 编译 APK，覆盖复制到 `release-packages/Nons-Android-arm64.apk`，并用 `scripts/verify-android-apk.py` 校验签名与产物信息。

## 预期产物

- [tab-pager.tsx](../../../app/src/features/mobile/tab-pager.tsx)
- [mobile-tab-pager.test.mjs](../../../app/tests/mobile-tab-pager.test.mjs)
- [result.md](result.md)
