# 移动端连续切页与抽屉唤出无缝衔接优化结果 (v1.2.0 Result)

## 1. 交付目标回顾

解决用户反馈的核心手势阻断缺陷：

> “在从右向左滑动到音乐库界面的时候如果页面动画还没结束那么再从右到左滑动只会结束动画让页面归位，要再划一次才能唤出设置栏”

---

## 2. 核心技术实施

### 2.1 剔除延迟提交标志对抽屉判定产生的虚假阻断 (`tab-pager.tsx`)

- 原判定逻辑依赖 `committed.current <= 0`。`committed.current` 是在 `scrollend` 或 120ms 防抖定时器之后才异步同步的 React 路由标记。
- 当用户从右侧标签滑向音乐库（Page 0）时，即便物理视口已经到达或几乎到达 0，`committed.current` 仍可能保持为 1。
- 优化后直接以实时的物理滚动位置与滑动方向判定，彻底破除定时器异步延迟对手势唤起的阻断。

### 2.2 动画未结束手势无缝承接与动态锚点计算 (`tab-pager.tsx`)

- **惯性/平滑动画即时归位**：
  在 `onTouchMove` 中，一旦判定为横向右滑手势（`axis === 'x' && dx > 0`）且视口位于音乐库范围内（`node.scrollLeft < width * 0.5`）：
  - 若 `node.scrollLeft > 0`（微小的未完滚动残留），立即将其硬性归零（`node.scrollLeft = 0`）并同步 `committed.current = 0`，终止尚未结束的惯性回弹；
  - 清理 `aligning.current` 与对齐定时器，防止对齐守卫吞没用户当前的触摸位移。
- **平滑无死区抽屉拉出**：
  - 若触摸起始时视口已接近音乐库（`startScrollLeft <= 48`），将抽屉起始锚点 `drawerStartX` 锁定在手指最初按下的 `startX`，用户整段滑动行程以 1:1 无死区直接驱动抽屉拉出；
  - 若起始点距离较远，锚点动态从归零点衔接，后续位移平滑无跳变地驱动抽屉展开。
- **松手吸附逻辑**：
  在 `onTouchEnd` 中依据以 `drawerStartX` 为基准的有效位移 `drawerDx` 计算速度和进度，确保在动画中途介入的滑动在达到 32px 阈值或快速 flick 时依然能平滑吸附展开。

---

## 3. 测试与验证结果

### 3.1 移动端测试与新增针对性用例

在 `tests/mobile-tab-pager.test.mjs` 中新增针对性测试：

- `a rightward drag while scrolling into the first page opens the settings sheet without requiring a second swipe`:
  模拟页面正向 Page 0 滚动且剩余微小偏移（`scrollLeft = 30`）时，用户的右滑手势能够立即将滚动位置归位为 0，并在第一次滑动中直接触发设置栏打开请求与进度追踪。
- **全部移动端单测**：
  `node --test tests/mobile-*.test.mjs` **104/104 项全部通过**。

### 3.2 全局测试与类型检查

- `npx tsc --noEmit`：0 错误，TypeScript 类型检查通过。
- `pnpm test`：726 项全量测试全部一次性通过。

### 3.3 Android APK 构建与物化校验

- 构建命令：`pnpm build:android`
- 产物路径：`release-packages/Nons-Android-arm64.apk`
- 完整性校验：`python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`
  ```
  Verified ARM64 runtime and offline frontend: release-packages\Nons-Android-arm64.apk
  ```
- **文件摘要**：
  - SHA-256：`40a1ab0a6de09e2a7c8439c1265c84592655abbf176c0302fc0184f65232466b`
  - 签名方案：APK Signature Scheme v2 & v3 签名验证通过。

---

## 4. 结论与状态更新

- 切页动画未完全结束时再次右滑唤出设置栏的操作已无缝支持，不再产生“仅结束动画归位需再划一次”的手势吞没缺陷。
- `v1.2.0` 开发完成并通过全部自动化测试与真实 APK 打包验证。
