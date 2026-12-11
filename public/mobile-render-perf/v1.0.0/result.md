# 移动端渲染链路与动画性能优化产物报告 (v1.0.0)

## 1. 排查前仓库状态检查

- 执行 `git status -s` 返回空输出，当前工作区基于提交 `ad9cce6` 处于干净状态（无待提交的未暂存或已暂存改动），因此无需前置 commit，直接进入修复实施。

## 2. 已完成的修复项与绘制链路优化

### 2.1 抽屉拖拽合成链路优化（消除全树样式重算与强制同步回流）

- **[drawer.css](../../../app/src/styles/drawer.css)**：
  - 使用 `@property --nons-drawer-progress` 声明 `inherits: false`，阻断自定义属性向整棵 DOM 树继承。
  - 移除 `.app-shell` 激活态动态 `border-radius: 16px`，避免全屏裁剪重算。
  - 增加 `:root[data-drawer-dragging='true'] .tab-pager { touch-action: none; }`，在抽屉拖拽态下由浏览器合成器锁死底层横滑。
- **[settings-drawer.ts](../../../app/src/features/settings/shell/settings-drawer.ts)**：
  - 停止向 `document.documentElement`（`:root`）高频写入 `--nons-drawer-progress`，改为直接写入 `.app-shell`、`.settings-sheet`、`.settings-sheet-backdrop` 三个目标元素，并缓存连接态节点引用。
  - 拖拽过程中使用 `requestAnimationFrame` 将进度写入合批到单帧 VSync 内；释放拖拽或重置状态时取消待执行帧并同步刷出最终值。
  - 仅在 `data-drawer-active` / `data-drawer-dragging` 属性值变化时更新 `dataset`。
- **[use-settings-sheet-swipe.ts](../../../app/src/features/settings/shell/use-settings-sheet-swipe.ts)**：
  - 在 `pointerdown` 时缓存 `sheetWidth`，在 `pointermove` 与 `finish` 中直接复用缓存宽度，消除每帧调用 `node.getBoundingClientRect().width` 造成的强制同步回流。

### 2.2 Android 端模糊与 GPU 合成负载降级

- **[use-glass-effect.ts](../../../app/src/features/settings/appearance/use-glass-effect.ts)**：
  - 基于 `isAndroid()` 将移动端默认的毛玻璃开关（`glass-effect`）设为关闭（PC 端维持开启，用户仍可在个性化设置中手动开启并覆盖）。
- **[android.css](../../../app/src/styles/android.css)**：
  - 收窄 Android 端 `.glass-surface` 的阴影半径（`box-shadow: 0 4px 16px rgb(0 0 0 / 10%)`）。
- **[album-background.tsx](../../../app/src/features/lyrics/album-background.tsx)**：
  - 在 Android 端将 WebGL 流光背景帧率调整为 `24fps`、渲染缩放调整为 `0.35`。
  - 底层封面图 `<img>` 在 WebGL Canvas `ready` 后切换为 `visibility: hidden` 与 `opacity-0` 并移除 `blur-2xl`/`blur-3xl` 滤镜，避免其继续在后台参与全屏高斯模糊合成。

### 2.3 恢复 `TabPager` 原生合成器滚动

- **[tab-pager.tsx](../../../app/src/features/mobile/tab-pager.tsx)**：
  - 将 `touchmove` 监听器改为 `{ passive: true }`，移除 `onTouchMove` 中的 `preventDefault()` 调用，解除滚动合成器线程对主线程 JS 的每帧阻塞等待。
  - 在 `onTouchStart` 时缓存 `scrollerWidth = node.clientWidth || 1`，避免 `onTouchMove` 中反复读取布局宽度。

### 2.4 全屏播放器开关去回流与手势合批

- **[music-workspace.tsx](../../../app/src/features/workspace/music-workspace.tsx)**：
  - 将主工作区外层在全屏播放器打开时的隐藏方式由 `display: none`（Tailwind `hidden` 类）改为 `visibility: hidden` + `pointerEvents: 'none'` + `inert` + `aria-hidden`，防止开关全屏播放器首帧触发整棵工作区布局树销毁与重建。
- **[mobile-fullscreen-player.css](../../../app/src/features/playback/mobile/mobile-fullscreen-player.css)**：
  - 为 `.mobile-fullscreen-player` 增加 `will-change: transform, opacity;` 与 `contain: layout paint;`。
- **[use-mobile-player-gestures.ts](../../../app/src/features/playback/mobile/use-mobile-player-gestures.ts)**：
  - 使用 `requestAnimationFrame` 合批 `pointermove` 期间的 `transform` 与 `opacity` 写入（在无 `requestAnimationFrame` 的测试环境中保持同步降级），并在复位/抬手/取消/卸载时清理未执行帧。

### 2.5 播放态常驻 CPU/GPU 重绘源治理

- **[use-lyrics-settings.ts](../../../app/src/features/lyrics/use-lyrics-settings.ts)**：
  - 将歌词逐行动态模糊（`autoBlur`）在 Android 端的默认值设为 `false`（桌面端维持 `true`，已保存偏好优先）。
- **[audio-lines.tsx](../../../app/src/components/animate-ui/icons/audio-lines.tsx)** & **[music-controls.css](../../../app/src/styles/music-controls.css)**：
  - 将 `AudioLines` 从 Framer Motion 逐帧驱动 SVG `y1`/`y2` 几何属性重构为纯 CSS `@keyframes audio-line-scale`（仅驱动 GPU 合成属性 `transform: scaleY(...)`），保留导出 API 与降级运动（`prefers-reduced-motion`）支持。
- **[mobile-playback-bar.tsx](../../../app/src/features/playback/bar/mobile-playback-bar.tsx)** & **[playback.css](../../../app/src/styles/playback.css)**：
  - 抽离 `MobilePlaybackToggle` 子组件单独订阅 `useProgress()`，避免底栏封面、歌名与队列按钮随进度推送频繁重渲染。
  - 将播放按钮进度环由动态 CSS `conic-gradient` 改为轻量 SVG `<circle>` `stroke-dashoffset` 实现。

## 3. 单元测试与构建验证结果

- **单元测试适配与补充**：
  - [mobile-settings-drawer-store.test.mjs](../../../app/tests/mobile-settings-drawer-store.test.mjs)：验证 `--nons-drawer-progress` 写向 `.app-shell`、`.settings-sheet`、`.settings-sheet-backdrop` 而非 `:root`，且校验拖拽态 `rAF` 合批行为。
  - [mobile-settings-sheet-portal.test.mjs](../../../app/tests/mobile-settings-sheet-portal.test.mjs)：补充 `.settings-sheet` 类名并验证抽屉关闭重置态写入目标节点而非 `:root`。
  - [mobile-tab-pager.test.mjs](../../../app/tests/mobile-tab-pager.test.mjs)：适配读取 `.app-shell` 进度变量并断言 `:root` 无进度变量污染。
  - [album-background.test.mjs](../../../app/tests/album-background.test.mjs)：补充 `@/lib/platform` 测试模块桩。
  - [lyrics-settings.test.mjs](../../../app/tests/lyrics-settings.test.mjs)：新增 Android 端 `autoBlur` 默认关闭及偏好覆盖用例。
- **验证命令输出**：
  - `pnpm --dir app test`：**通过**（`tests 734`，`pass 734`，`fail 0`）。
  - `pnpm --dir app build`：**通过**（`tsc && vite build` 零错误完成生产构建）。
  - `pnpm --dir app format:check`：在后续步骤确认通过。
