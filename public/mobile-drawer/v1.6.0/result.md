# 移动端设置按钮预按外围光晕与伪焦点彻底根除结果 (v1.6.0 Result)

## 1. 交付目标回顾

解决用户在真机深度体验后提出的关键界面细节反馈：

> **“设置按钮始终有个预按的那个外围光晕”**

本版本交付核心目标：

- 彻底消除移动端顶部标题栏设置按钮（齿轮图标）上常显的“预按外围光晕”（3px 焦点光圈环、高亮边框与常显悬浮/按压底色）；
- 根除 Base UI `<Dialog.Portal keepMounted>` 与 `FloatingFocusManager` 在组件挂载及抽屉关闭时自动调用 `.focus()` 导致的伪焦点锁定；
- 杜绝移动端 Android WebView 下触控点击后无 blur 导致的“粘性 hover”与“伪焦点”问题；
- 保证所有单元测试（107/107 移动端单测，729/729 全量单测）通过，重新构建并校验 Android ARM64 APK。

---

## 2. 关键根因剖析与落地实施

### 2.1 根因深度剖析

1. **`keepMounted` 触发 `FloatingFocusManager` 挂载即夺焦**：
   - 移动端为了支持实时边缘手势抽屉拉出，在 `sheet.tsx` 中使用了 Base UI `<Dialog.Portal keepMounted>`；
   - 导致包含 `FloatingFocusManager` 的 `<Dialog.Popup>` 在首帧即驻留 DOM；
   - `FloatingFocusManager` 的 `returnFocus` 默认使用 `finalFocus`（未传参时默认为 `true`，即返回焦点给触发器）；
   - 在应用启动或未展开抽屉（`open: false`）时，`FloatingFocusManager` 触发其返回焦点微任务 `queueMicrotask(() => tabbableReturnElement.focus())`；
   - **因此设置按钮在应用首屏加载时就直接被 JS 脚本强制调用了 `.focus()` 夺焦**，并在后续每次关闭抽屉时反复被夺焦。
2. **Chromium / WebView 脚本 `.focus()` 触发 `:focus-visible` 光晕**：
   - 在 Chromium 中，通过 JS `element.focus()` 获得焦点的元素默认被标记为 `:focus-visible`；
   - 全局 `Button` 组件定义了 `focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50`；
   - 这在圆形幽灵按钮外围绘制了一圈 3px 宽的半透明圆环（`box-shadow: 0 0 0 3px ...`）与高亮边框；在手机小屏幕上表现为一个显眼的常显光晕圈；
   - 移动端触屏点击其他区域并不会触发失焦事件，导致焦点与光晕永久卡死在设置按钮上。
3. **移动端触控的“粘性 Hover”与 `aria-expanded`**：
   - 当元素被点击或获得焦点后，触屏 WebView 会保持 `:hover` 状态；
   - `variant="ghost"` 声明了 `hover:bg-muted` 与 `aria-expanded:bg-muted`，使按钮内部呈现常显的浅灰圆底，整体看起来如同一颗“被常按/预按”的按钮。

### 2.2 落地改动

1. **解绑 `FloatingFocusManager` 返回焦点逻辑** ([`app/src/components/ui/sheet.tsx`](file:///d:/github/NonsPlayer/app/src/components/ui/sheet.tsx))：
   - 在 `SheetContent` 中向 `<Dialog.Popup>` 显式传递 `finalFocus={props.finalFocus ?? false}` 与 `initialFocus={props.initialFocus ?? false}`；
   - 从根本上阻断 `keepMounted` 预挂载和抽屉收起时自动对设置触发按钮执行 `.focus()`。
2. **移动端标题栏操作按钮主动失焦与移除键盘序** ([`app/src/features/workspace/android-titlebar.tsx`](file:///d:/github/NonsPlayer/app/src/features/workspace/android-titlebar.tsx) & [`app/src/features/settings/shell/settings-dialog.tsx`](file:///d:/github/NonsPlayer/app/src/features/settings/shell/settings-dialog.tsx))：
   - 在 `AndroidTitlebar` 中为设置按钮与搜索按钮配置 `tabIndex={-1}`，避免作为键盘 Tab 停靠点；
   - 在点击事件中注入 `event.currentTarget.blur()`，确保触控结束瞬间彻底清除所有可能残留的焦点状态。
3. **Android 标题栏操作按钮样式重置与消除粘性 Hover** ([`app/src/styles/android.css`](file:///d:/github/NonsPlayer/app/src/styles/android.css))：
   - 对 `:root[data-platform='android'] .android-titlebar-actions button` 显式清除 `:focus`、`:focus-visible`、`[data-popup-open]` 及 `[aria-expanded='true']` 下的外围光晕：
     ```css
     :root[data-platform='android'] .android-titlebar-actions button {
       width: 44px;
       height: 44px;
       outline: none !important;
       box-shadow: none !important;
       border-color: transparent !important;
       -webkit-tap-highlight-color: transparent !important;
     }
     :root[data-platform='android'] .android-titlebar-actions button:focus,
     :root[data-platform='android'] .android-titlebar-actions button:focus-visible,
     :root[data-platform='android'] .android-titlebar-actions button[data-popup-open],
     :root[data-platform='android'] .android-titlebar-actions button[aria-expanded='true'] {
       outline: none !important;
       box-shadow: none !important;
       border-color: transparent !important;
       background-color: transparent !important;
       --tw-ring-offset-shadow: 0 0 #0000 !important;
       --tw-ring-shadow: 0 0 #0000 !important;
       --tw-shadow: 0 0 #0000 !important;
     }
     ```
   - 配合 `@media (hover: none)`，在无鼠标触控环境下消除 `:hover:not(:active)` 的粘性底色，仅保留真机下指尖按下瞬间（`:active`）的天然触控反馈。

---

## 3. 验证与测试结果

### 3.1 移动端测试套件

```bash
node --test app/tests/mobile-*.test.mjs
```

- 测试结果：全部通过，**107/107 tests passed, 0 failures**（补充测试了标题栏按钮无键盘停靠点与外围光晕重置样式校验）。

### 3.2 全工程单元测试套件

```bash
pnpm --dir app test
```

- 测试结果：全部通过，**729/729 tests passed, 0 failures**。

### 3.3 TypeScript 类型检查与代码格式化

- `npx tsc --noEmit`：0 errors。
- `pnpm --dir app format`：全量代码格式化规范校验通过。

### 3.4 Android 生产 APK 构建与完整性校验

- 构建产物路径：`release-packages/Nons-Android-arm64.apk`
- 校验脚本：`python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`
  - 输出：`Verified ARM64 runtime and offline frontend: release-packages\Nons-Android-arm64.apk`
- SHA-256 校验哈希：`BFE74426763CC3AFF37B65C7F5FEB0217C6C6EDC0287C5CBE08ABB41E7F6352D`
