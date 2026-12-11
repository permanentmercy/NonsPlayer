# 安卓端 Bug 修复与纯抽屉滑出 + 遮罩淡入重构结果报告 (v1.0.3 Result)

## 1. 修复内容与改造细节

针对审查发现的 5 项交互与性能问题，完成以下重构与修复：

1. **改为纯抽屉滑出 + 遮罩淡入（彻底消除全屏缩放重采样开销）**
   - **[drawer.css](../../../app/src/styles/drawer.css)**、**[settings.css](../../../app/src/styles/settings.css)**、**[settings-drawer.ts](../../../app/src/features/settings/shell/settings-drawer.ts)**：
     - 彻底移除 `.app-shell` 的全屏 `scale(0.94)`、`translateX(24px)`、`transform` 动画及 `will-change`/`contain` 合成层提升，仅在 `[data-drawer-active='true']` 期间保留事件隔离（`pointer-events: none !important`）；
     - `.settings-sheet` 与 `.settings-sheet-backdrop` 仅做纯滑出与纯透明淡入，且 `will-change: transform/opacity` 与 `[hidden]` 显隐放行仅在 `[data-drawer-active='true']` 时生效，抽屉关闭后彻底释放 GPU 纹理显存；
     - 修正 `@base-ui/react` 关闭态选择器为 `[data-closed]`（替代无效的 `[data-state='closed']`）；
     - **修复 Tailwind `@layer base` `[hidden]` 优先级覆盖导致拖拽中隐身**：Tailwind v4 在 `@layer base` 内生成了 `[hidden]:where(:not([hidden=until-found])) { display: none !important }`，依据 CSS Cascade Layers 规范，`@layer base !important` 优先级高于非分层样式中的 `!important`。现将 `.settings-sheet[hidden]` / `.settings-sheet-backdrop[hidden]` 的显隐放行规则移入 `@layer base { ... }`（编译后紧随 `[hidden]` 之后），确保抽屉激活瞬间立即可见；
     - **拖拽第 1 像素即刻唤醒挂载 (`tab-pager.tsx`)**：在 `onTouchMove` 进入 `dragging` 状态时即刻触发 `requestSettingsSheet()` 移除 `hidden`（不再延迟至 `touchend`），若最终滑距或速度未达到打开阈值松手或取消时自动回弹并调用 `dismissSettingsSheet()`；
     - **强化逐帧内联跟手驱动 (`settings-drawer.ts`)**：`dragging === true` 期间直接将 `.settings-sheet` 的 `style.transform` 设为 `translate3d(${(progress - 1) * 100}%, 0, 0)`、`.settings-sheet-backdrop` 的 `style.opacity` 设为 `String(progress)`，彻底规避 Android WebView 在复杂 CSS `calc(var(...))` 下的跟手延迟；松手切换为 `dragging === false` 时清除两者的内联样式，平滑交由 CSS 静态端点动画完成吸附或回弹。

2. **解决抽屉拖拽与横向切页冲突**
   - **[tab-pager.tsx](../../../app/src/features/mobile/tab-pager.tsx)**：将 `touchmove` 监听器改回 `{ passive: false }`，在确认进入抽屉拖拽（`dragging`）后对可取消事件精确执行 `event.preventDefault()`，彻底防止手指反向推回抽屉时被底层 `.tab-pager` 抢占触发切页滚动；移除浏览器规范下无效的动态 `:root[data-drawer-dragging='true'] .tab-pager { touch-action: none }`。

3. **恢复标准 Dialog 模态交互与工作区显存释放**
   - **[settings-dialog.tsx](../../../app/src/features/settings/shell/settings-dialog.tsx)**：将 `Sheet` 恢复标准 `modal` 模式，避免 `modal="trap-focus"` 下点击穿透或遮罩交互异常；
   - **[music-workspace.tsx](../../../app/src/features/workspace/music-workspace.tsx)**：全屏播放器打开期间恢复 `className={nowPlaying ? 'hidden' : 'flex min-h-0 flex-1'}`（`display: none`），释放后台工作区 GPU 合成层资源并防止高优先级子元素视觉穿透。

4. **消除全屏播放器关闭动画闪回**
   - **[use-mobile-player-gestures.ts](../../../app/src/features/playback/mobile/use-mobile-player-gestures.ts)**：下滑关闭定时器中先调用 `stateRef.current.onClose()` 通知退出，再于下一帧 `requestAnimationFrame` 中复原内联样式，避免隐藏前瞬间上弹闪现一帧。

5. **清理冗余合成层与恢复封面视口懒加载**
   - 移除 [android.css](../../../app/src/styles/android.css) 中遗留的 `#music-content { will-change: transform }`、[tab-pager.css](../../../app/src/styles/tab-pager.css) 中 `.tab-pager-slot` 的常驻 `transform: translateZ(0)` 与 [music-controls.css](../../../app/src/styles/music-controls.css) 中 `.audio-lines-bar` 的 `will-change: transform`，遏制 GPU Tile 缓存溢出；
   - 改造 [cover.tsx](../../../app/src/components/music/cover.tsx) 恢复视口级 `IntersectionObserver`（`{ rootMargin: '200px' }`）与 `loading={loading}`，消除离屏 Tab 封面全量并发解码风暴。

---

## 2. 单元测试与验证结果

- **移动端与封面定向测试**：
  - `node --test app/tests/mobile-*.test.mjs`：**108 / 108 全部通过**（含 `settings-drawer.ts` 拖拽内联 `style.transform`/`style.opacity` 逐帧驱动与松手清空断言）；
  - `node --test app/tests/cover-source.test.mjs`：**20 / 20 全部通过**。
- **TypeScript 类型检查**：
  - `pnpm --dir app exec tsc --noEmit`：**0 错误通过**。
- **全量前端测试套件**：
  - `pnpm --dir app test`：**737 / 737 全部通过**（0 失败，0 跳过）。
- **格式化检验**：
  - `pnpm --dir app format`：全部代码与文档格式化通过。
- **Android ARM64 APK 构建与校验**：
  - 构建命令：`pnpm --dir app build:android`
  - 分发路径：`release-packages/Nons-Android-arm64.apk`
  - 文件大小：325,485,547 字节（~310.41 MB）
  - 更新时间：`2026/12/05 20:55:49`
  - SHA-256：`FF2F48B94F33608FF455221C7A1DE8E15DD6532E57A8E43CD6328279FF0D40E4`
  - `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`：**通过**（`Verified ARM64 runtime and offline frontend`，v2/v3 签名正常）。

---

## 3. 结论

安卓端上次性能优化引入的 5 项交互/渲染 Bug 已全部修复，且设置抽屉已成功切换为严格逐帧跟手的纯抽屉滑出 + 遮罩淡入方案，最新 Android ARM64 APK 已编译替换并校验通过。
