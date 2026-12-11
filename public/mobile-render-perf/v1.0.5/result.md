# mobile-render-perf v1.0.5 执行结果

## 改动摘要

### 1. `TabPager` 切换曲线重塑（[tab-pager.tsx](../../../app/src/features/mobile/tab-pager.tsx)）

- **替换拖沓原生 `smooth` 滚动**：将 `scrollToIndex(index, 'smooth')` 从 Chromium WebView 默认约 500ms+ 的缓动曲线替换为基于 `requestAnimationFrame` 的自定义 `easeOutQuart`（$1 - (1 - t)^4$）急停曲线：
  - 相邻单页切换耗时 **160ms**
  - 跨两页直跳耗时 **190ms**
- **解除 CSS `scroll-snap-type` 逐帧回弹冲突**：动画期间临时设置 `node.style.scrollSnapType = 'none'`，动画到达目标或被 `cancelScrollAnimation` 中断（手指按下 `onTouchStart` / 组件卸载）时立即恢复 `''`。
- **首屏与减动效处理**：`committed.current === -1`（首次挂载或从子页面返回）或系统开启 `prefers-reduced-motion: reduce` 时，直接使用 `behavior: 'auto'` 瞬间就位，不再做多余动画。
- **手势收口防抖**：将 `onScroll` 内的 `settleTimer` 防抖由 `80ms` 缩短为 `50ms`，切换落位更迅速。

### 2. 单元测试补充（[mobile-tab-pager.test.mjs](../../../app/tests/mobile-tab-pager.test.mjs)）

- 在 `mountPager` 中暴露 `setActiveIndex` 以验证运行期 Tab 动态切换。
- 新增 `tab switch animates with snappy rAF ease-out rather than browser smooth scroll` 用例，验证切换不再调用原生 `scrollTo({ behavior: 'smooth' })`，且在 220ms 内精准停靠到 `320px` 并恢复 `scrollSnapType === ''`。

## 验证结果

| 检查项           | 命令                                                                           | 结果                     |
| ---------------- | ------------------------------------------------------------------------------ | ------------------------ |
| 移动端测试集     | `node --test app/tests/mobile-*.test.mjs`                                      | 109 / 109 通过           |
| TypeScript 检查  | `pnpm --dir app exec tsc --noEmit`                                             | 通过（exit code 0）      |
| 代码格式化       | `pnpm --dir app format`                                                        | 通过（exit code 0）      |
| Android APK 构建 | `pnpm --dir app build:android`                                                 | 通过，v2/v3 签名校验通过 |
| Release 产物校验 | `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk` | 通过                     |

- **APK 产物**：`release-packages/Nons-Android-arm64.apk`
  - Size: `325485547` 字节
  - LastWriteTime: `2026-12-05 21:16:20`
  - SHA-256: `A4ED1A3102D72F895514DB040A05043869D1FEF60A81D151E9AE2175CAE2E447`
