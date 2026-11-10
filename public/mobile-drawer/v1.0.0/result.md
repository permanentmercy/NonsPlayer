# 移动端设置抽屉（YouTube 式）跟手动画实现结果产物 (v1.0.0 Result)

## 1. 产物与版本信息

| 产物项                       |           版本            |          目标平台           | 说明 / 交付路径                                                            |
| :--------------------------- | :-----------------------: | :-------------------------: | :------------------------------------------------------------------------- |
| **抽屉背景后退与缩放样式**   |         `v1.0.0`          |       Android WebView       | `app/src/styles/drawer.css`（全局导入于 `globals.css`）                    |
| **手势跟手驱动层**           |         `v1.0.0`          |       Android WebView       | `app/src/features/settings/shell/use-settings-sheet-swipe.ts`              |
| **抽屉状态外部存储与通知**   |         `v1.0.0`          |      全平台 / Android       | `app/src/features/settings/shell/settings-sheet-state.ts`                  |
| **程序化与手势生命周期联动** |         `v1.0.0`          |       Android WebView       | `app/src/features/settings/shell/settings-dialog.tsx`                      |
| **最左页边缘右滑跟手触发**   |         `v1.0.0`          |       Android WebView       | `app/src/features/mobile/tab-pager.tsx`                                    |
| **单测套件覆盖**             |         `v1.0.0`          |      Node.js 测试套件       | 103 条移动端单测全部通过（全量 725 条测试全绿）                            |
| **Android 安装包 (APK)**     | `v1.12.1 (Drawer v1.0.0)` | Android ARM64 (`arm64-v8a`) | `release-packages/Nons-Android-arm64.apk` (309 MB / sha256: `2b86a7be...`) |
| **本期计划文档**             |         `v1.0.0`          |              -              | [plan.md](plan.md)                                                         |

---

## 2. 背景与核心问题解决

在先前版本中，主标签分页已改造为原生 CSS Scroll Snap，设置抽屉底层数据层 `settings-drawer.ts` 也已就绪，但用户提出核心体验需求：

> **"手感好了，但是拖出设置栏的时候要做成像youtube那样的抽屉动画"**

实现 YouTube 风格抽屉面临以下核心问题与冲突：

1. **抽屉面板必须实时跟手**：手指按住最左侧往右拖动时，抽屉应实时跟随手指移动，松手时根据拖动位移（0.5）或甩手速度（0.25px/ms）吸附至全开或退回，而非原先的"抬手才触发开弹窗"。
2. **背景内容同步后退（YouTube Indent）**：抽屉推开时，后面的主视图 `.app-shell` 必须同步向右偏移（`translateX(24px)`）、整体缩小（`scale(0.94)`），并呈现圆角与阴影；关闭时平滑恢复。
3. **消除样式冲突**：原 `use-settings-sheet-swipe.ts` 直接写入 `node.style.transform = translate3d(...)`，内联样式优先级高于类名，与 CSS 变量 `--nons-drawer-progress` 驱动的过渡互相覆盖冲突。
4. **程序化与手势统一**：点击顶栏齿轮、关闭按钮、Android 返回键、抽屉内选项跳转等路径均需走统一的 260ms 平滑缓动过渡。

---

## 3. 具体实现细节

### 3.1 背景缩放与后退样式 (`app/src/styles/drawer.css`)

- 定义 `:root[data-platform='android'][data-drawer-active='true'] .app-shell` 规则：
  - `transform: translateX(calc(24px * var(--nons-drawer-progress, 0))) scale(calc(1 - 0.06 * var(--nons-drawer-progress, 0)));`
  - `transform-origin: right center;`
  - `border-radius: calc(18px * var(--nons-drawer-progress, 0));`
  - `box-shadow: 0 18px 48px rgb(0 0 0 / calc(0.28 * var(--nons-drawer-progress, 0)));`
  - 过渡时间为 `260ms cubic-bezier(0.22, 1, 0.36, 1)`，与 `.settings-sheet` 保持完全一致。
- 在拖拽期间匹配 `:root[data-platform='android'][data-drawer-dragging='true'] .app-shell`，设置 `transition: none`，确保 1:1 跟手无延迟。
- 在 `app/src/styles/globals.css` 中引入 `@import './drawer.css';`。

### 3.2 手势跟手驱动层改造 (`app/src/features/settings/shell/use-settings-sheet-swipe.ts`)

- 彻底移除对 `node.style.transform` 和 `node.style.transition` 的内联样式写入。
- 抽屉打开状态下向左滑动：
  - 判定横向手势锁定后，调用 `setDrawerDragging(true)`。
  - 读取抽屉实时宽度计算位移比例，实时更新 `setDrawerProgress(1 + raw / width)`。
- 松手时（`pointerup` / `pointercancel`）：
  - `setDrawerDragging(false)` 恢复 CSS 过渡。
  - 根据拖拽比例（`progress <= 0.5`）或甩手速度判定，吸附到 0 并调用 `onClose()` 关闭，或吸附回 1。
  - 维持点击抑制与纵向滚动归还机制。

### 3.3 外部通知与程序化生命周期 (`settings-sheet-state.ts` & `settings-dialog.tsx`)

- 在 `settings-sheet-state.ts` 中新增单调计数器 `dismissSettingsSheet()` 与 `useSettingsSheetDismiss()`，使手势放弃吸附回 0 时能够通知 `settings-dialog.tsx` 安全关闭弹窗。
- 在 `settings-dialog.tsx` 中增加 `open` 状态监听副作用：
  - 非拖拽状态下程序化打开时，自动触发 `setDrawerProgress(1)` 进行 260ms 展开过渡。
  - 程序化关闭时，触发 `setDrawerProgress(0)` 进行 260ms 收回过渡。
  - 组件卸载时安全重置 `resetDrawer()`。

### 3.4 原生分页器边缘右滑跟手触发 (`app/src/features/mobile/tab-pager.tsx`)

- 在首个标签页（`committed.current <= 0 && node.scrollLeft <= 1`）向右滑动时：
  - 一旦横向位移达到 32px 阈值，立即调用 `requestSettingsSheet()` 打开抽屉并标记 `setDrawerDragging(true)`。
  - 后续 `touchmove` 事件实时计算抽屉宽度占比并更新 `setDrawerProgress(progress)`，抽屉与背景缩放即时跟手联动。
- 在 `touchend` 触发时：
  - `setDrawerDragging(false)`。
  - 若 `progress >= 0.5` 或滑动速度达到甩手阈值，吸附至 `setDrawerProgress(1)` 保持展开；若未达阈值，则平滑吸附至 `setDrawerProgress(0)` 并调用 `dismissSettingsSheet()` 收回。

---

## 4. 自动化测试与质量闸门

### 4.1 测试套件执行结果

- `mobile-drawer-style.test.mjs`：样式存在性、全局导入与 CSS 变量驱动断言（2/2 通过）。
- `mobile-settings-sheet-swipe.test.mjs`：重写断言覆盖 `data-drawer-*` 属性与进度值变化（9/9 通过）。
- `mobile-settings-sheet-portal.test.mjs`：真实 `Dialog.Portal` 挂载下左滑拖拽断言（1/1 通过）。
- `mobile-tab-pager.test.mjs`：扩展右滑拖拽实时跟手与进度更新断言（9/9 通过）。
- `mobile-settings-sheet-effect.test.mjs`：更新 mock 环境适配（2/2 通过）。
- **全量移动端单测**：`tests/mobile-*.test.mjs` 共 **103 条全部通过（103 pass / 0 fail）**。
- **全量工程测试套件**：`tests/*.test.mjs` 共 **725 条全部通过（725 pass / 0 fail）**。
- **静态类型检查**：`npx tsc --noEmit` 0 错误（Clean）。
- **前端打包编译**：`pnpm build` 5.70s 完成，dist 产物生成正常。
