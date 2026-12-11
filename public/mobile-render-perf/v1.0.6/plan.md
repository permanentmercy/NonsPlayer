# mobile-render-perf v1.0.6 实施计划

## 问题原因定位

移动端在歌曲列表单击一首歌时出现整行或列表明显重绘闪烁，主要源于以下 4 处耦合触发：

1. **行级 `tabIndex={0}` + `:hover` / `:focus-within` 桌面交互样式穿透**：[song-actions.tsx](../../../app/src/components/music/song-actions.tsx) 为 `ContextMenu.Trigger` 固定绑定了 `tabIndex={0}`，手指单击歌曲后会令整行 `<tr>` 获得焦点，同时触发 WebView `:hover` 与 `:focus-within`，叠加上 [track-list.css](../../../app/src/styles/track-list.css) 的 160ms 背景过渡、`box-shadow` 阴影提升及标题强调色突变，产生明显的「黑块闪一下再跳蓝复原」视觉闪烁。
2. **列宽表结构在切歌时反复重建**：[track-list.tsx](../../../app/src/components/music/track-list.tsx) 中 `extraColumns = []` 每次渲染生成新数组引用，`sizingSpecs` 直接依赖 `selection`、`onAppend` 与 `extraColumns`，导致 `currentKey` 变化时 `useTrackColumnSizing` 与 `useReactTable` 同步重建列模型，牵连表头与全列微抖重排。
3. **虚拟行 `measureElement` 每次重渲染全量回流**：`<tr ref={virtualizer.measureElement}>` 在 React 重渲染期间频繁触发回调，导致每条可见行在切换高亮时被重新执行 `getBoundingClientRect()` 测量并重排滚动区间。
4. **`scrollMargin` 亚像素抖动**：`ResizeObserver` 直接 `setScrollMargin(float)`，切歌引起常驻播放栏微弱布局变化或浮点数差异时引发二次虚拟列表重绘。

## 改动方案

1. **隔离安卓行级焦点与桌面悬停闪烁**（[song-actions.tsx](../../../app/src/components/music/song-actions.tsx)、[android.css](../../../app/src/styles/android.css)）：
   - `SongContextMenu` 在 `isAndroid()` 下移除 `tabIndex={0}`（设为 `undefined`）。
   - `android.css` 在 `:root[data-platform='android']` 下清除 `.track-row` 与 `.track-row td` 的过渡动画、`:hover`/`:focus-within` 投影、临时背景及标题变色，只保留轻柔的 `:active` 按压反馈。
2. **稳定 `TrackList` 渲染与虚拟测量**（[track-list.tsx](../../../app/src/components/music/track-list.tsx)）：
   - 提升 `EMPTY_EXTRA_COLUMNS` 常量，并将 `sizingSpecs` 的依赖稳定为 `hasSelection`、`hasAppend`、`extraColumnKey` 与 `extraColumnLabels`。
   - 对 `scrollMargin` 进行 `Math.round` 取整并按 `>= 1px` 阈值去重更新。
   - 新增 `measureRow` 回调 ref，在 `mobile` 下按 `cardMode` 缓存行测量标记，避免切歌重渲染期间对未变行重复触发同步布局测量。
3. **测试与重新构建**（[mobile-touch-styles.test.mjs](../../../app/tests/mobile-touch-styles.test.mjs)）：
   - 补充样式守卫测试并运行全套相关单元测试、TypeScript 检查、格式化与 Android ARM64 APK 构建校验。
