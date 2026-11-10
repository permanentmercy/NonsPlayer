# 移动端设置抽屉性能优化与滚动穿透/滚动条修复结果 (v1.1.0 Result)

## 1. 交付目标回顾

在 `v1.0.0` 抽屉动画的基础上，解决用户反馈的两个核心体验问题：

1. **抽屉拉出卡顿掉帧**：消除初段 32px 跳变、React 组件树即时挂载卡顿，以及逐帧 `border-radius` 与动态高斯模糊 `box-shadow` 引起的 GPU/CPU 栅格化重绘瓶颈。
2. **页面上下滑动与滚动条泄漏**：根除 `.app-shell` 发生位移后超出视口导致的全局窗口滚动，彻底隐藏滚动条，并防止抽屉激活时底层页面的误触与手势穿透。

---

## 2. 核心实施细节

### 2.1 视口硬性锁定与滚动条根除 (`app/src/styles/android.css`)

- 为 Android 平台根容器强制锁定视口：
  ```css
  :root[data-platform='android'],
  :root[data-platform='android'] body,
  :root[data-platform='android'] #root {
    width: 100%;
    height: 100%;
    position: fixed;
    inset: 0;
    overflow: hidden !important;
    overscroll-behavior: none !important;
    scrollbar-width: none !important;
  }
  ```
- 隐藏 `html`、`body`、`#root` 的 `::-webkit-scrollbar`，彻底防止 Chromium/Android WebView 在内容位移超出容器时生成系统原生滚动条。

### 2.2 触控穿透防护与背景事件禁用 (`app/src/styles/drawer.css` & `app/src/styles/settings.css`)

- 当抽屉处于激活或拖拽状态时（`data-drawer-active='true'` 或 `data-drawer-dragging='true'`），为背景 `.app-shell` 添加：
  ```css
  pointer-events: none !important;
  user-select: none !important;
  ```
  杜绝用户在抽屉拉出或展开后滑动背景，避免底层主界面产生上下滚动。
- 为背景半透明遮罩 `.settings-sheet-backdrop` 增加 `touch-action: none; overscroll-behavior: none; will-change: opacity;`，完全阻断触摸向后传递。

### 2.3 GPU 纯合成图层优化 (`app/src/styles/drawer.css`)

- 消除动态重绘：原先每帧 `calc(18px * var(--progress))` 和动态高斯模糊 `calc(0.28 * var(--progress))` 迫使浏览器每帧重算整个 1080x2400 视口的高清裁切与阴影。优化后，在 `data-drawer-active='true'` 时固定使用静态 `border-radius: 18px` 和 `box-shadow: 0 12px 36px rgb(0 0 0 / 0.28)`，使 GPU 能够直接缓存位图纹理，只更新矩阵变换。
- 硬件图层提升：位移与缩放追加 `translateZ(0)`，配合 `will-change: transform` 强制将 `.app-shell` 提升为独立合成层（Direct Compositing Layer），确保动画在 Chromium RenderCompositor 线程以 60/120fps 全速运行。

### 2.4 预挂载保活消除即时渲染阻塞 (`app/src/components/ui/sheet.tsx`)

- 在 `<Dialog.Portal keepMounted>` 开启预挂载保活，让设置栏 DOM 及图标在应用启动时就预先物化于 DOM 树中。
- 当手指初次从屏幕边缘滑动时，无需经历 30+ 个 React 组件与图标的挂载周期，完全消除初始掉帧。

### 2.5 1:1 跟手位移与 32px 突跳消除 (`app/src/features/mobile/tab-pager.tsx`)

- 手势识别优化：手指横向右滑时，从 `dx > 0` 起即以 1:1 驱动 `--nons-drawer-progress` 进行微小位移跟随，视觉上无任何迟滞感；
- 只有在手指滑动达到触发阈值（32px）或快速轻扫（fling）时才确认分发打开意图；若未达到阈值且手指松开，则平滑吸附复位至 0，彻底消除之前在 32px 处的突跳感。

---

## 3. 测试与验证结果

### 3.1 移动端单元测试全数通过

运行 `node --test tests/mobile-*.test.mjs`：

- **测试用例总数**：103 项
- **通过率**：100% (103 passed, 0 failed, 0 skipped)
- **重点覆盖**：
  - `mobile-drawer-style.test.mjs`: YouTube 缩放、右移与圆角阴影规则校验。
  - `mobile-tab-pager.test.mjs`: 1:1 跟手位移与阈值触发测试。
  - `mobile-touch-styles.test.mjs`: Android 视口锁定与滚动条隐藏测试。

### 3.2 全局测试与类型检查

- `npx tsc --noEmit`：0 错误，TypeScript 类型检查通过。
- `pnpm test`：725 项全量单元测试全部一次性通过。

### 3.3 Android APK 构建与物化校验

- 构建命令：`pnpm build:android`
- 产物复制与归档：`release-packages/Nons-Android-arm64.apk`
- 校验脚本：`python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`
- 校验输出：
  ```
  Verified ARM64 runtime and offline frontend: release-packages\Nons-Android-arm64.apk
  ```
- **APK 文件摘要**：
  - 文件：`release-packages/Nons-Android-arm64.apk`
  - SHA-256：`b50ae2d9332d9cfc3d1c7c8b93a3c306abb7f8a352a37c7a95eda121142b5516`
  - 签名方案：APK Signature Scheme v2 & v3 验证通过。

---

## 4. 结论与状态更新

- 抽屉拉出卡顿、初始突跳、背景上下滑动、滚动条泄漏问题均已彻底解决。
- 本版本 `v1.1.0` 开发完成并通过全部自动化测试与真实 APK 打包验证。
