# 移动端渲染链路与动画性能优化方案 (v1.0.0)

## 1. 背景与根因诊断

对 Android 端 WebView 绘制链路及前端动画代码的完整排查发现，底层已开启 GPU 硬件加速，但多条关键动画与交互链路把渲染打回 CPU 主线程或触发了昂贵的离屏渲染重采样：

1. **抽屉进度变量挂载在 `:root` + 高频 `getBoundingClientRect()` 强制同步回流**：
   - `settings-drawer.ts` 在每次 `touchmove` / `pointermove` 时把 `--nons-drawer-progress` 写到 `document.documentElement`（`:root`），导致 Chromium 每帧对整棵 DOM 树执行大范围 Recalculate Style，且缺少 `requestAnimationFrame` 合批。
   - `use-settings-sheet-swipe.ts` 在每次 `move` 中读取 `node.getBoundingClientRect().width` 紧接着写入 `:root` 样式，触发 Layout Thrashing，并对 `.app-shell` 附加动态 `border-radius: 16px` 裁剪。
2. **移动端默认开启多层 `backdrop-filter: blur()` 与全屏 `blur-3xl`**：
   - `use-glass-effect.ts` 默认在 Android 开启 `backdrop-filter: blur(20px/24px)`（底部导航 + 悬浮播放条两层常驻毛玻璃）及大尺寸 `box-shadow`。
   - `album-background.tsx` 在 WebGL Canvas 就绪（`data-ready="true"`）后仍保留底层 `blur-3xl` 图片参与全屏合成，且 WebGL FPS/RenderScale 未针对移动端调优。
3. **`TabPager` 绑定了非 passive `touchmove` 监听阻断合成器滚动**：
   - `tab-pager.tsx` 对滚动容器注册了 `{ passive: false }` 的 `touchmove`，导致合成器线程每帧阻塞等待主线程 JS 执行完才推进横滑，且每次 `touchmove` 实时读取 `node.clientWidth`。
4. **全屏播放器开关瞬间整树 `display: none` 切换导致首帧卡顿**：
   - `music-workspace.tsx` 使用 `nowPlaying ? 'hidden' : 'flex min-h-0 flex-1'` 在动画首帧直接切换整棵主工作区 `display: none`，引发大面积布局重排与层重建；`use-mobile-player-gestures.ts` 下拉关闭缺少 `rAF` 合批。
5. **播放态常驻重绘源**：
   - `use-lyrics-settings.ts` 默认在 Android 开启逐行 DOM `filter: blur()`（`autoBlur`）。
   - `audio-lines.tsx` 使用 Framer Motion 每帧驱动 6 条 SVG 线段的几何属性 `y1`/`y2`，无法走 GPU 合成。
   - `mobile-playback-bar.tsx` 在顶层订阅 `useProgress()`，每次进度推送均重渲染整个底栏并通过 CSS `conic-gradient` 触发按钮区域重绘。

## 2. 优化清单

1. **抽屉与手势管线纯合成化**：
   - 通过 `@property --nons-drawer-progress`（`inherits: false`）限制属性继承；将变量写入范围收窄至 `.app-shell`、`.settings-sheet`、`.settings-sheet-backdrop` 三个合成层目标节点，并在拖拽态使用 `requestAnimationFrame` 合批，同时去掉 `.app-shell` 动态 `border-radius`。
   - 在 `use-settings-sheet-swipe.ts` 中于 `pointerdown` 缓存抽屉宽度，消除每帧 `getBoundingClientRect()`。
2. **Android 毛玻璃与模糊背景默认降级**：
   - Android 端默认关闭 `glass-effect`（支持用户在设置中手动恢复），缩小 `.glass-surface` 阴影扩散半径。
   - WebGL 背景在 Android 调整为 `24fps` / `0.35` 分辨率缩放；`data-ready="true"` 后隐藏底层 `<img>` 并移除模糊滤镜。
3. **恢复 `TabPager` 原生合成器滚动**：
   - 改为 `{ passive: true }` 监听 `touchmove`，移除 `preventDefault()`（借助 `overscroll-behavior-x: contain` 与拖拽态 `touch-action: none` 避免越界滚动），并缓存容器宽度。
4. **消除全屏播放器开关回流与手势合批**：
   - 主工作区切换改用 `visibility: hidden` + `pointerEvents: none` + `inert`，避免销毁布局树；为 `.mobile-fullscreen-player` 增加独立合成提示与 `rAF` 手势更新合批。
5. **清除播放态 CPU 重绘源**：
   - Android 默认关闭歌词 `autoBlur`；`AudioLines` 改为纯 CSS `transform: scaleY(...)` 合成动画；`MobilePlaybackBar` 抽离 `MobilePlaybackToggle` 子组件隔离 `useProgress()`，并用 SVG `stroke-dashoffset` 替代 `conic-gradient`。

## 3. 验证与产物要求

- 更新对应单元测试以匹配新 DOM 契约并补充验证。
- 执行 `pnpm --dir app test`、`pnpm --dir app build`、`pnpm --dir app format:check` 全部通过。
- 执行结果回写至 `public/mobile-render-perf/v1.0.0/result.md` 并更新 `public/plan.md`。
