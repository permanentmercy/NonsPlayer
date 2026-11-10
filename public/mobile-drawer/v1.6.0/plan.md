# 移动端设置按钮预按外围光晕与伪焦点彻底根除方案 (v1.6.0 Plan)

## 1. 目标与背景

用户在真机体验中提出以下问题：

> **“设置按钮始终有个预按的那个外围光晕”**

本版本核心优化目标：

- 彻底消除移动端顶部标题栏设置按钮（齿轮图标）上常显的“预按外围光晕”（3px 焦点光圈环、高亮边框与常显悬浮/按压底色）；
- 根除 Base UI `<Dialog.Portal keepMounted>` 与 `FloatingFocusManager` 在组件挂载及抽屉关闭时自动调用 `.focus()` 导致的伪焦点锁定；
- 杜绝移动端 Android WebView 下触控点击后无 blur 导致的“粘性 hover”与“伪焦点”问题；
- 保证所有单元测试（106/106 移动端单测，728/728 全量单测）通过，重新构建并校验 Android ARM64 APK。

---

## 2. 根因剖析

通过系统排查移动端 Android WebView 焦点状态机与 Base UI FloatingFocusManager 的运行逻辑，定位到以下根本原因：

### 2.1 `keepMounted` 触发 `FloatingFocusManager` 挂载即夺焦

- 为了保证手势抽屉实时可拉出，移动端抽屉使用了 Base UI `<Dialog.Portal keepMounted>`；
- `<Dialog.Popup>` 在页面初始化首帧即挂载至 DOM；
- `DialogPopup` 内部包裹了 `@floating-ui/react` 的 `FloatingFocusManager`，其 `returnFocus` 参数默认指向 `finalFocus`（未传时缺省为 `true`，即返回焦点给触发器）；
- 当应用冷启动首帧，`keepMounted` 导致 `FloatingFocusManager` 挂载，但此时 `open === false`，触发了其退出/返回焦点的微任务（`queueMicrotask(() => tabbableReturnElement.focus())`）；
- **因此，设置按钮在页面一打开甚至用户尚未触摸前，就被脚本自动执行了 `.focus()` 夺焦！** 并在后续每次关闭抽屉时反复被强制夺焦。

### 2.2 Chromium / WebView 脚本调用 `.focus()` 触发 `:focus-visible`

- 在 W3C 规范及现代 Chromium 中，通过 JS `element.focus()` 获得焦点的元素默认被判定为 `:focus-visible`；
- NonsPlayer 全局 `Button` 组件在 `buttonVariants` 中定义了：
  ```css
  focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50
  ```
- 该样式在 44x44 的圆形幽灵按钮外围绘制了一圈 3px 宽的半透明圆环（`box-shadow: 0 0 0 3px ...`）及高亮边框；用户肉眼看到的正是这一圈“外围光晕”；
- 移动端 Android WebView 在触控操作模式下没有鼠标失焦事件，页面非交互区域点击不会使按钮 `blur()`，导致焦点永远停留在设置按钮上，光晕“始终”常驻。

### 2.3 移动端触摸的“粘性 Hover”与 `aria-expanded`

- 当按钮处于 `:focus` 或被点击后，移动端 WebView 会同时附加 `:hover` 伪类；
- `variant="ghost"` 声明了 `hover:bg-muted` 与 `aria-expanded:bg-muted`，使按钮内部呈现常显的浅灰圆底，整体看起来如同一颗“被常按/预按”的按钮。

---

## 3. 详细解决方案

### 步骤 1：禁用 `FloatingFocusManager` 自动返回焦点 (`app/src/components/ui/sheet.tsx`)

- 在 `SheetContent` 中，为 `<Dialog.Popup>` 显式设置 `finalFocus={false}`；
- 杜绝 `keepMounted` 挂载时以及抽屉关闭时自动对触发按钮调用 `.focus()`。

### 步骤 2：触控标题栏按钮主动失焦与移除键盘序 (`app/src/features/workspace/android-titlebar.tsx`)

- 为设置按钮与搜索按钮配置 `tabIndex={-1}`，避免作为键盘 Tab 停靠点；
- 在点击与指针抬起事件中触发 `e.currentTarget.blur()`，确保触控结束瞬间彻底清除所有焦点状态。

### 步骤 3：Android 标题栏操作按钮样式重置与消除粘性 Hover (`app/src/styles/android.css`)

- 为 `:root[data-platform='android'] .android-titlebar-actions button` 显式清除 `:focus`、`:focus-visible`、`[data-popup-open]` 及 `[aria-expanded='true']` 下的外围光晕：
  ```css
  outline: none !important;
  box-shadow: none !important;
  border-color: transparent !important;
  background-color: transparent !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-shadow: 0 0 #0000 !important;
  ```
- 配合 `@media (hover: none)`，在无鼠标触控环境下消除 `:hover:not(:active)` 的粘性底色，仅保留真机下指尖按下瞬间（`:active`）的天然触控反馈。

### 步骤 4：单测与构建验证

- 验证 `node --test app/tests/mobile-*.test.mjs`；
- 全量运行 `pnpm --dir app test`；
- 重新构建 Android APK 并进行签名与体积校验。
