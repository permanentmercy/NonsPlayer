# 移动端设置二级页面返回及抽屉往复拖拽性能优化方案 (v1.3.0 Plan)

## 1. 目标与背景

用户真机反馈两项体验缺陷：

1. **独立设置子界面退出后设置栏也被关闭**：
   - 打开设置抽屉后进入任意独立设置界面（如常规设置、个性化、播放设置等），点击左上角返回或按系统返回键退出该界面后，直接回到了音乐库底层页面，设置抽屉被关闭，用户必须再次从边缘右滑才能进入下一个设置项。
2. **音乐库中从左到右滑出抽屉后不松手、再从右到左推回时严重掉帧卡顿**：
   - 处于音乐库向右拖拽抽屉，手指保持按住屏幕不松开，然后反向向左推回时，抽屉页面帧率骤降并发生明显卡顿；而下方其他标签页之间的正常左右滑动却非常流畅。

本版本目标：

- 规范设置层级导航流转：从独立设置子页面退出时无缝回到设置抽屉根菜单；
- 彻底根治抽屉拉出后不松手反向推回时的掉帧卡顿，实现双向往复拖拽 60/120fps 原生流畅。

---

## 2. 根因剖析

### 2.1 设置子页面退出后设置栏被关闭的根因

- 用户在设置抽屉（`SettingsHome`）中点击某个设置项时，`SettingsDialog` 执行了 `setOpen(false)` 关闭抽屉，并调用 `navigate('settings', section)` 导航到设置子页面。
- 此时页面历史栈为 `[..., { view: 'library' }, { view: 'settings', query: '...' }]`。
- 用户在子页面中点击返回（`back()`）时，历史栈弹出子页面，当前页面变为 `library`；由于抽屉早在进入子页面时就被 `setOpen(false)`，因此用户直接回到了底层音乐库，无法连续配置其他设置。

### 2.2 抽屉拉出后不松手反向推回掉帧卡顿的根因

1. **原生横向滚动容器与抽屉手势双重冲突**：
   - `tab-pager` 的 `touchmove` 事件绑定使用了 `{ passive: true }`，未在抽屉拖拽激活时调用 `event.preventDefault()`；
   - 当用户手指从右向左滑动（推回抽屉）时，底层 `tab-pager`（具有 `touch-action: pan-x pan-y` 和 `scroll-snap-type: x mandatory`）误以为用户试图从音乐库滑向发现页，开始原生水平滚动；
   - 导致浏览器合成器一边在水平滚动分页，一边在执行 JS 驱动的 `--nons-drawer-progress` 与 `.app-shell` 缩放矩阵变换，双重重度合成引发剧烈掉帧。
2. **拖拽期间 `.settings-sheet` 与 `.settings-sheet-backdrop` 未禁用 CSS Transition**：
   - `drawer.css` 在 `[data-drawer-dragging='true']` 时仅对 `.app-shell` 设置了 `transition: none !important`，遗漏了 `.settings-sheet` 与 `.settings-sheet-backdrop`；
   - 导致拖拽过程中，设置抽屉和遮罩每帧都在启动和反转 `260ms cubic-bezier` 的 CSS 过渡，反向滑动时每秒产生数十次过渡动画反转与重绘。
3. **`data-drawer-active` 在 0 临界点反复颠簸**：
   - 原 `publishProgress` 中 `root.dataset.drawerActive = progress > 0 ? 'true' : 'false'`；
   - 当手指推回接近起点（`progress` 归零）时，`drawerActive` 频繁在 `true` 与 `false` 之间跳变，导致 `.app-shell` 的 `border-radius: 18px` 和 `box-shadow` 在拖拽中途被频繁添加和删除，触发昂贵的栅格化重绘。

---

## 3. 详细解决方案

### 步骤 1：设置子页面退出平滑返回设置抽屉

- 在 `music-workspace.tsx` 中识别从设置抽屉发起的子页面导航（设置各项与账号管理）；
- 封装 `handleBack`：当从设置子页面（`page.view === 'settings'` 或从抽屉进入的 `view === 'accounts'`）退出并返回到主界面标签时，调用 `requestSettingsSheet()` 重新唤起设置抽屉；
- 将 `handleBack` 分发给 `MobilePageHeader` 的 `onBack` 与 `useAndroidBack`，使得点击左上角返回或按 Android 物理/手势返回键时，都能平滑回到设置抽屉菜单。

### 步骤 2：消除抽屉往复拖拽掉帧

- 在 `tab-pager.tsx` 中将 `touchmove` 改为非 passive（`{ passive: false }`）：
  - 当 `dragging === true` 时，强制执行 `event.preventDefault()` 并固定 `node.scrollLeft = 0`，完全阻止原生滚动容器介入；
- 在 `drawer.css` 中为 `.settings-sheet` 与 `.settings-sheet-backdrop` 在 `[data-drawer-dragging='true']` 期间施加 `transition: none !important;`；
- 在 `settings-drawer.ts` 中修正 `drawerActive` 状态为 `progress > 0 || dragging`，确保手势未释放前始终保持激活态，杜绝临界点圆角与阴影颠簸。

### 步骤 3：单测、全量测试与打包验证

- 增加针对性单元测试，验证返回流转与拖拽事件阻断；
- 运行 `tsc --noEmit`、`node --test tests/mobile-*.test.mjs` 及 `pnpm test`；
- 重新构建 Android APK 并通过完整性验证。
