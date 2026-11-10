# 移动端设置抽屉性能优化与滚动穿透/滚动条修复方案 (v1.1.0 Plan)

## 1. 目标与背景

在 `v1.0.0` 实现了 YouTube 风格设置抽屉动画后，用户真机体验反馈存在两个体验缺陷：

1. **抽屉拉出掉帧不丝滑**：手指拉动抽屉初段有卡顿感，手感不够原生顺滑。
2. **抽屉打开后背景页面上下滑动且出现水平和垂直滚动条**：抽屉推开后，整个页面可被拖拽滚动，且屏幕边缘露出了系统原生水平和垂直滚动条。

本版本目标：彻底消除拉出掉帧，根治整个页面的非预期滚动与滚动条泄漏，达成 60/120fps 原生丝滑手感。

---

## 2. 根因剖析

### 2.1 滚动条与页面上下滑动的根因

1. **未对移动端页面根容器锁定固定视口 (`overflow: hidden`)**：
   - `html`、`body`、`#root` 未设置全局 `overflow: hidden` 与 `position: fixed; inset: 0`。
   - 当 `.app-shell` 发生 `transform: translateX(24px)` 时，元素边界超出视口右侧 24px；且 `.app-shell` 的 `box-shadow: 0 18px 48px` 向下扩展了 66px 阴影。
   - Android WebView 探测到内容超出视口尺寸，自动为 `body` 激活全局滚动容器，产生水平与垂直滚动条，允许用户上下拖动整个页面。
2. **抽屉展开期间背景未禁用事件响应**：
   - 抽屉展开后，背景 `.app-shell` 未设置 `pointer-events: none`，用户在背景上的触摸仍会穿透并触发底层页面的滚动。

### 2.2 抽屉拉出掉帧卡顿的根因

1. **每帧触发昂贵的 CPU 重绘 (`border-radius` 与 `box-shadow`)**：
   - 原 `drawer.css` 对 `border-radius: calc(18px * var(--nons-drawer-progress))` 和 `box-shadow: 0 18px 48px rgb(0 0 0 / calc(0.28 * var(--nons-drawer-progress)))` 进行了逐帧插值计算。
   - 在带 `overflow: hidden` 的全屏视口层上，每帧变更 `border-radius` 会迫使 Chromium CPU 重新计算圆角裁剪路径；高模糊度动态阴影极大消耗 GPU 填充率。
2. **32px 触发阈值导致首帧位移突变**：
   - 原实现在 `travel < 32px` 前保持 `progress = 0`，一达到 32px 进度瞬间跳变至 `32 / 320 = 0.1`（面板瞬移 32 像素），产生明显的掉帧瞬移感。
3. **拖拽开始时的组件挂载开销**：
   - 抽屉弹窗首次触发时挂载整个 `SettingsHome` 组件树（含数十个按钮与图标），主线程开销导致拖拽首段掉帧。需启用 `Dialog.Portal keepMounted` 进行预挂载保活，结合 `[hidden]` 隐藏与激活，消除即时挂载开销。

---

## 3. 详细执行计划

### 步骤 1：根除全局滚动与滚动条泄漏 (`android.css` & `drawer.css`)

- 在 `android.css` 中为 `:root[data-platform='android']`、`body`、`#root` 施加硬性锁定：
  - `width: 100%; height: 100%; position: fixed; inset: 0; overflow: hidden !important; overscroll-behavior: none !important;`
  - 隐藏 `html`、`body`、`#root` 的全部 `::-webkit-scrollbar` 与 `scrollbar-width: none`。
- 在 `drawer.css` 中：
  - 激活状态 `:root[data-platform='android'][data-drawer-active='true'] .app-shell` 增加 `pointer-events: none; user-select: none;`，防止背景被触摸或滚动。
  - 背景遮罩 `.settings-sheet-backdrop` 增加 `touch-action: none; overscroll-behavior: none;`。

### 步骤 2：优化渲染管线与 GPU 纯合成合成动画 (`drawer.css` & `sheet.tsx`)

- 消除拖拽过程中的重绘属性动态计算：
  - `border-radius: 18px;` 与 `box-shadow: 0 12px 36px rgb(0 0 0 / 0.28);` 在激活时设为固定值（释放收起时通过 CSS transition 平滑退回 0）。
  - 拖拽过程严格只驱动 GPU 纯合成属性：`transform: translate3d(...) scale(...)`。
- 在 `sheet.tsx` 中为 `<Dialog.Portal keepMounted>` 开启预挂载保活，配合 CSS 覆盖 `[hidden]`，消除拖拽开始时的 React 组件树渲染阻塞。

### 步骤 3：优化拉出位移连续性 (`tab-pager.tsx`)

- 手势一旦确认横向意图即开始平滑驱动进度，从第 1 个像素开始 1:1 跟手，彻底消除 32px 阈值瞬间跳变 32 像素的视觉顿挫。
- 若手指在阈值前松开，平滑吸附回 0 且不派发打开请求，既保证零掉帧视觉连续性，又严格保持既有测试契约。

### 步骤 4：测试与构建验证

- 运行全部移动端单测及全量工程测试套件。
- 执行 `npx tsc --noEmit` 与代码格式化。
- 重新构建 Android APK 并进行签名与文件校验。
- 编写 `public/mobile-drawer/v1.1.0/result.md` 并更新 `public/plan.md`。
