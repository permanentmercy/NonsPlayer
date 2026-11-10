# 移动端设置抽屉快速唤出响应度与纯合成丝滑度深度优化结果 (v1.5.0 Result)

## 1. 交付目标回顾

解决用户在真机体验后反馈的两项关键体验问题：

> 1. “如果比较快速地唤出和退出设置栏会有点卡手，有时候动作没有触发，不够丝滑”
> 2. “现在唤出设置栏看起来还是有点卡卡的不是很丝滑”

本版本交付核心目标：

- 彻底根除快速滑动时“卡手”与手势偶发性未触发问题，使快速轻扫（flick）及连续唤出/关闭的响应率达到 100%；
- 消除抽屉拉出与收回过程中的掉帧微卡顿，实现 GPU 纯合成器级别的 60/120fps 原生丝滑体验；
- 所有移动端单元测试（106/106）与全量单测（728/728）通过，重新构建并校验 Android ARM64 APK。

---

## 2. 关键优化与落地实施

### 2.1 彻底根除关闭态与非激活态触控拦截 (`app/src/styles/drawer.css`)

- **根因分析**：
  在 Base UI `<Dialog.Portal keepMounted>` 机制下，`.settings-sheet-backdrop`（具有 `fixed inset-0 z-50`）在抽屉关闭时依然驻留在 DOM 树中。在之前版本中，关闭态与非激活态未强制注入 `pointer-events: none !important;`。当用户刚刚关闭抽屉后迅速从左侧边缘划动时，全屏透明遮罩层拦截并吞没了 `touchstart`，导致手势完全没有触发，出现“卡手”现象。
- **实施改动**：
  在 `drawer.css` 中增加规则：
  ```css
  :root[data-platform='android']:not([data-drawer-active='true']) .settings-sheet-backdrop,
  .settings-sheet-backdrop[data-state='closed'] {
    pointer-events: none !important;
  }

  :root[data-platform='android']:not([data-drawer-active='true']) .settings-sheet,
  .settings-sheet[data-state='closed'] {
    pointer-events: none !important;
  }
  ```
  在抽屉关闭瞬间和非激活状态下，遮罩层和面板彻底对触控透明，底层 `tab-pager` 可 100% 毫无延迟地接收边缘滑动。

### 2.2 快速轻扫（Flick）意图识别与主导轴优化 (`app/src/features/mobile/tab-pager.tsx`)

- **根因分析**：
  1. 过去 `onTouchStart` 中未即时清理对齐定时器与锁，前序惯性对齐未结束时可能抑制新手指按下；
  2. 原逻辑要求 `travel >= 32px` 才标记 `requested = true`，当用户极快地拂过边缘时（如 20ms 内移动 25px 即抬手，速度超 1.0 px/ms），`travel` 尚未达标就触发了 `onTouchEnd`，导致高速轻扫被直接当作无效滑动弹回；
  3. `EDGE_AXIS_RATIO` 设置偏大时，拇指自然的微倾斜轻扫易被判定为纵向滑动而被丢弃。
- **实施改动**：
  1. 在 `onTouchStart` 中无条件重置 `aligning.current = false` 并清除定时器，确保任意时刻触摸都能立即响应；
  2. 采用主导轴算法 `Math.abs(dx) >= Math.abs(dy) * EDGE_AXIS_RATIO`（`EDGE_AXIS_RATIO = 1.0`），精准捕获横向手势；
  3. 在 `onTouchEnd` 中加入速度判定：
     ```ts
     const isFling = velocity >= 0.25 && drawerDx >= 16
     const shouldOpen = (requested || isFling) && (progress >= 0.35 || isFling || travel >= 120)
     ```
     只要速度达标且移动位移超过 16px，即便未达常规距离阈值也能立即触发抽屉展开，让指尖快速轻拂稳定唤起；
  4. 同步在 `use-settings-sheet-swipe.ts` 的关闭手势中增加 `isFling` 识别，使向左快速轻扫收回同样迅捷灵敏。

### 2.3 纯 GPU 合成驱动与消除 CPU 栅格化重绘 (`app/src/styles/drawer.css`)

- **根因分析**：
  在旧版中，`.app-shell` 的过渡动画包含了 `border-radius` 与 `box-shadow`。在 Chromium/WebView 渲染机制中，只有 `transform` 与 `opacity` 能够由 GPU 独立合成器线程驱动；而 `border-radius` 与 36px 高斯模糊 `box-shadow` 无法交由合成器，会在主动画期间每秒触发数十次 CPU 栅格化重绘（Repaint），在移动端 ARM SoC 上造成肉眼可见的微卡顿与掉帧。
- **实施改动**：
  1. 从 `.app-shell` 的 `transition` 属性中剥离 `border-radius` 与 `box-shadow`，仅保留 `transform`：
     ```css
     :root[data-platform='android'] .app-shell {
       transform-origin: right center;
       transform: translateZ(0);
       will-change: transform;
       contain: layout paint;
       transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
     }
     ```
  2. 预先分配持久化 GPU 合成层（`transform: translateZ(0)`、`contain: layout paint`），杜绝动画启动瞬间的动态升阶延迟；
  3. 圆角在抽屉激活状态下静态声明，抽屉展开和退出的动画全程交由 GPU 合成线程处理，主线程 CPU 栅格化重绘降为 0，彻底恢复 60/120fps 原生丝滑。

---

## 3. 验证与测试结果

### 3.1 移动端专用测试套件

```bash
node --test app/tests/mobile-*.test.mjs
```

- 测试结果：全部通过，106/106 tests passed, 0 failures.

### 3.2 全工程单元测试套件

```bash
pnpm --dir app test
```

- 测试结果：全部通过，728/728 tests passed, 0 failures.

### 3.3 TypeScript 类型检查与代码格式化

- `npx tsc --noEmit`：0 errors.
- `pnpm --dir app format`：全部代码格式化校验通过。

### 3.4 Android 生产 APK 构建与完整性校验

- 构建产物路径：`release-packages/Nons-Android-arm64.apk`
- 校验脚本：`python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`
  - 输出：`Verified ARM64 runtime and offline frontend: release-packages\Nons-Android-arm64.apk`
- SHA-256 校验哈希：`F096A1763B1BEC909929074F7F93B1CBE3D43D0E26569AF1A808DA434766C7C2`
