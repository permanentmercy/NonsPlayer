# mobile-render-perf v1.0.6 执行结果

## 改动摘要

1. **移除安卓行级点击聚焦与悬停重绘闪烁**（[song-actions.tsx](../../../app/src/components/music/song-actions.tsx)、[android.css](../../../app/src/styles/android.css)）
   - `SongContextMenu` 的 `<ContextMenu.Trigger>` 在 `isAndroid()` 下不再附加 `tabIndex={0}`，防止单击歌曲行触发行聚焦与 `:focus-within`。
   - `android.css` 在 `:root[data-platform='android']` 下屏蔽桌面端 `.track-row` / `.track-row td` 的 160ms 背景过渡、`:hover`/`:focus-within` 的 `box-shadow` 与 `z-index` 层级切换、非当前行的悬停底色和标题强调色闪变，改为仅保留轻度按压瞬间反馈（`:active` 5% 前景遮罩）。

2. **消除 `TrackList` 切歌引起的同步布局重测与表模型重建**（[track-list.tsx](../../../app/src/components/music/track-list.tsx)）
   - 将 `extraColumns` 默认值抽为模块级常量 `EMPTY_EXTRA_COLUMNS`，并将 `sizingSpecs` 的依赖稳定为 `hasSelection`、`hasAppend` 与 `extraColumnLabels`，切歌更新 `currentKey` 时不再触发 `useTrackColumnSizing` / `useReactTable` 重建列头。
   - 在 `ResizeObserver` 内对 `scrollMargin` 进行 `Math.round` 取整并按 `>= 1px` 变化去重提交，消除亚像素波动导致的虚拟列表震荡。
   - 新增 `measureRow` 回调 ref，在移动端以 `node.dataset.measuredMode` 缓存行高测量状态，避免切歌重渲染期间为每条可见行重复执行 `getBoundingClientRect()` 测量。

3. **样式守卫测试**（[mobile-touch-styles.test.mjs](../../../app/tests/mobile-touch-styles.test.mjs)）
   - 新增 `Android disables desktop row hover and focus-within transitions that flash on tap` 用例验证触摸行闪烁屏蔽规则。

## 验证与产物

| 检查项                 | 命令                                                                                                                                                           | 结果                |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 移动端 + 歌曲列表单测  | `node --test app/tests/mobile-*.test.mjs app/tests/collection-menu.test.mjs app/tests/track-list-query.test.mjs app/tests/library-playback-selection.test.mjs` | 140 / 140 通过      |
| TypeScript 检查        | `pnpm --dir app exec tsc --noEmit`                                                                                                                             | 通过（exit code 0） |
| 代码格式化             | `pnpm --dir app format`                                                                                                                                        | 通过（exit code 0） |
| Android APK 构建与校验 | `pnpm --dir app build:android` & `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`                                                | 通过                |

- **APK 产物**：`release-packages/Nons-Android-arm64.apk`
  - Size: `325489643` 字节
  - LastWriteTime: `2026-12-05 22:02:48`
  - SHA-256: `D931BF06B4F582D8E13C9760294DFA92E344074CB8CD9FE664661B4A46D44567`
