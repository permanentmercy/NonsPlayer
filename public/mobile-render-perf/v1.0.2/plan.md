# 移动端抽屉合成器线程流畅度深度优化方案 (v1.0.2)

## 1. 根因分析

在 `v1.0.0` 消除 `:root` 逐帧样式重算后，真机验证发现抽屉仍不够丝滑，进一步对 Base UI `Dialog` 生命周期、CSS 过渡端点与拖拽期 React 调度进行深度排查，定位到以下 6 项深层瓶颈：

1. **`display: none`（`[hidden]`）开关反复销毁与重建布局/纹理（`drawer.css`）**：
   - `.settings-sheet[hidden]` 与 `.settings-sheet-backdrop[hidden]` 仅在 `data-drawer-active='true'` 时覆写为 `display: flex / block`。点击打开时第 1 帧刚从 `display: none` 恢复布局（破坏 CSS transition 起帧）；关闭时 `data-drawer-active` 瞬间回落为 `'false'`，导致面板直接跳回 `display: none` 而丢失收起过渡，并且每次开关都反复销毁/重建 GPU 合成层纹理。
2. **拖拽中途触发 React 与 Base UI Dialog 打开卡顿（`tab-pager.tsx`）**：
   - `onTouchMove` 在手指横滑刚超过 `32px` 时即调用 `requestSettingsSheet()`，在跟手拖拽最敏感的帧内直接触发 `SettingsDialog` `setOpen(true)` 与 Base UI 弹窗初始化，造成跟手中途掉帧卡顿。
3. **Base UI `modal={true}` 默认滚动锁定触发重排（`settings-dialog.tsx`）**：
   - `Sheet` 默认 `modal={true}` 会在每次开关时执行 `useScrollLock`，读取布局尺寸并修改 `document.body.style`，与 Android 端已有的 CSS 视口锁定重复且引发回流。
4. **内联 `onOpenPage` 依赖导致无效 `resetDrawer()`（`settings-dialog.tsx`）**：
   - 移动端抽屉的 3 个 `useEffect` 依赖了每次父组件渲染都会生成新引用的内联箭头函数 `onOpenPage`，导致 `AndroidTitlebar` 无关重渲染时错误触发 `resetDrawer()`。
5. **`@property` `calc()` 过渡无法完全下放至 GPU 合成线程（`drawer.css`、`settings.css`、`settings-drawer.ts`）**：
   - 使用动态 `calc((var(--nons-drawer-progress) - 1) * 100%)` 驱动非拖拽态的 CSS 过渡时，Chromium 主线程仍需参与自定义属性插值；改用静态 `transform` / `opacity` 终点配合 `data-drawer-open`，可将点击/松手后的打开与收起过渡 100% 交由 GPU 合成线程（Compositor Thread）执行。
6. **移动大阴影与拖拽期冗余工作**：
   - `.settings-sheet` 携带的 `shadow-xl`（25px 模糊投影）在抽屉移动时带来额外 GPU 合成开销；`SettingsHome` 未做 `memo` 记忆化；`TabPager` 在每次 `touchmove` 时重复写入 `scrollLeft = 0` 并读取 `window.innerWidth`。

## 2. 优化方案

1. **新增 `data-drawer-open` 静态终点状态（`settings-drawer.ts`）**：
   - 在 `:root` 同步维护 `data-drawer-open`（`progress >= 1 && !dragging ? 'true' : 'false'`），仅在状态变化时写入。
2. **抽屉与遮罩层常驻预热 + 静态合成端点（`drawer.css`、`settings.css`）**：
   - 在 `:root[data-platform='android']` 下始终保持 `.settings-sheet[hidden]` 为 `display: flex !important;`、`.settings-sheet-backdrop[hidden]` 为 `display: block !important;`，使 GPU 合成层纹理常驻预热，避免 `display: none` 切换卡顿。
   - 非拖拽态（默认关闭态与 `[data-drawer-open='true']` 打开态）使用纯静态 `transform` / `opacity` 端点；仅在 `[data-drawer-dragging='true']` 时读取 `--nons-drawer-progress` 1:1 跟手。
   - 将 Android 端 `.settings-sheet` 阴影收窄为轻量 `box-shadow: 2px 0 12px rgb(0 0 0 / 0.14);`。
3. **消除拖拽中 React/Dialog 卡顿与滚动锁重排（`tab-pager.tsx`、`settings-dialog.tsx`、`settings-home.tsx`）**：
   - `TabPager` 在 `onTouchStart` 缓存 `drawerWidth`、守卫 `node.scrollLeft !== 0` 再归零，并将 `requestSettingsSheet()` 延迟到 `onTouchEnd` 确认打开时才触发，拖拽全程零 React 重渲染。
   - `SettingsDialog` 为 `Sheet` 传入 `modal="trap-focus"` 跳过 `useScrollLock` 重排，并用稳定布尔 `isMobileSheet` 替代 `onOpenPage` 作为 `useEffect` 依赖。
   - 使用 `memo` 包裹 `SettingsHome`。

## 3. 验证与打包要求

- 更新 `mobile-tab-pager.test.mjs` 与 `mobile-settings-drawer-store.test.mjs`，确保全量单元测试、类型检查、生产构建与格式检查全部通过。
- 重新执行 `pnpm --dir app build:android` 编译 Android ARM64 APK 并更新 `release-packages/Nons-Android-arm64.apk`，完成签名与校验。
- 回写产物报告至 `public/mobile-render-perf/v1.0.2/result.md` 并更新 `public/plan.md`。
