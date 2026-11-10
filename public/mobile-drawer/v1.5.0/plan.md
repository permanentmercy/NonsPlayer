# 移动端设置抽屉快速唤出响应度与纯合成丝滑度深度优化方案 (v1.5.0 Plan)

## 1. 目标与背景

用户在真机深度体验后提出两项关键交互反馈：

1. **快速唤出和退出设置栏会有点卡手，有时候动作没有触发，不够丝滑**；
2. **现在唤出设置栏看起来还是有点卡卡的不是很丝滑**。

本版本核心优化目标：

- 彻底根除快速滑动时“卡手”与手势偶发性未触发问题，使快速轻扫（flick）及连续唤出/关闭的响应率达到 100%；
- 消除抽屉拉出与收回过程中的掉帧微卡顿，实现 GPU 纯合成器级别的 60/120fps 原生丝滑体验。

---

## 2. 根因剖析与性能瓶颈定位

通过对 Android WebView 触控事件流与 GPU 渲染合成管线的系统化分析，定位到以下关键瓶颈：

### 2.1 遮罩层与抽屉在关闭状态下的触控穿透屏障（导致“动作没有触发、卡手”）

- 在 `sheet.tsx` 中使用 Base UI `<Dialog.Portal keepMounted>`；
- 当抽屉关闭（`open === false`）后，`.settings-sheet-backdrop`（具有 `fixed inset-0 z-50`）在过渡动画期间及关闭态依然保留在 DOM 中；
- 原样式中未在关闭及非激活状态对 `.settings-sheet-backdrop` 和 `.settings-sheet` 强制施加 `pointer-events: none !important;`；
- 当用户刚刚快速关闭抽屉、紧接着迅速尝试从屏幕边缘再次向右划出时，**手指触控事件直接被全屏透明的 backdrop 拦截并吞没**，底层的 `tab-pager` 根本无法收到 `touchstart`，导致用户感觉“动作没有触发、卡手”，必须等待过渡彻底完成或划第二次才能触发。

### 2.2 快速轻扫（Flick）被刚性距离阈值丢弃（导致快速动作不响应）

- 原 `tab-pager.tsx` 中设定了 `EDGE_TRIGGER_DISTANCE = 32px`，且仅在 `travel >= 32px` 时才置 `requested = true`；
- 在用户极快速的指尖轻扫操作中（如 20ms 内移动 25px 即抬手，速度高达 1.25 px/ms），`travel` 尚未达到 32px 即触发 `touchend`；
- 原 `onTouchEnd` 判定 `if (requested) { ... } else { setDrawerProgress(0) }`，**直接将所有未达 32px 的高速轻扫判定为无效滑动并归零回弹**，忽略了强烈的速度加速度意图。
- 此外，轴向锁判定 `EDGE_AXIS_RATIO = 1.2` 过于严苛，对大拇指自然弧度快速划动手势（通常带有纵向分量）容易误锁为 `y` 轴。

### 2.3 背景 `.app-shell` 动画属性包含非合成器属性（导致“唤出看起来卡卡的”）

- 在 `drawer.css` 中，`.app-shell` 定义了：
  ```css
  transition:
    transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
    border-radius 260ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 260ms cubic-bezier(0.22, 1, 0.36, 1);
  ```
- **关键性能真相**：在浏览器引擎中，只有 `transform` 和 `opacity` 能交由 GPU 合成线程直接计算，**`border-radius` 与 `box-shadow` 的过渡无法交由合成器，必须在主线程 CPU 上逐帧重绘 (Repaint)**；
- 对包含大量子节点、图片和文字的整个应用视口 `.app-shell` 逐帧计算 36px 高斯模糊投影和圆角裁切，使得动画每秒触发几十次昂贵的 CPU 栅格化重绘，在移动端 ARM 芯片上严重掉帧；
- 此外，`.app-shell` 在非激活态未预先设置 `will-change: transform` 和独立的合成图层，在手势启动瞬间引发实时的 GPU 图层升阶开销。

---

## 3. 详细解决方案

### 步骤 1：彻底隔离关闭态触控拦截 (`drawer.css` & `settings.css`)

- 在 `drawer.css` 中为移动端非激活态与关闭态的遮罩层和抽屉面板强制注入触控穿透规则：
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
- 确保抽屉只要处于关闭或开始关闭的瞬间，底层主屏和手势识别器即刻完全开放，再次快速拉出 0 阻碍。

### 步骤 2：优化轻扫识别灵敏度与主轴锁定算法 (`tab-pager.tsx`)

- 在 `onTouchStart` 中无条件重置 `aligning.current`，释放任何对齐锁；
- 将轴向判断优化为主导轴判定（`Math.abs(dx) >= Math.abs(dy)`），允许自然的斜向指尖轻扫直接捕获为横向手势；
- 在 `onTouchEnd` 中加入速度判定：
  当检测到快速轻扫（`velocity >= 0.25` 且 `drawerDx >= 16px`）时，即便位移较短也判定为有效唤起并提交打开（`requestSettingsSheet()` 与 `setDrawerProgress(1)`），确保指尖快速一拂即可稳定出鞘；
- 在 `use-settings-sheet-swipe.ts` 中针对快速向左轻扫做同样的鲁棒性判定，确保极速向左轻扫也能顺畅关闭。

### 步骤 3：背景缩放纯 GPU 合成化与零重绘优化 (`drawer.css`)

- 从 `drawer.css` 的 `transition` 属性列表中移除 `border-radius` 与 `box-shadow`，仅保留纯 GPU 合成线程驱动的 `transform`：
  ```css
  :root[data-platform='android'] .app-shell {
    transform-origin: right center;
    transform: translateZ(0);
    will-change: transform;
    contain: layout paint;
    transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  ```
- 为 `.app-shell` 预先分配持久化硬件合成图层（`transform: translateZ(0)`、`contain: layout paint`），杜绝手势开始时的图层升阶卡顿；
- 对激活态背景缩放仅使用 `transform` 驱动，圆角在激活态直接静态应用，完全消除逐帧 CPU 重绘开销。

### 步骤 4：单测、全量测试与 APK 构建验证

- 验证所有移动端测试与全工程 728 项单元测试；
- 重新构建 Android ARM64 APK 并通过完整性签名校验。
