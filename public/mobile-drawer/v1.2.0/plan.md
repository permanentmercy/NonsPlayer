# 移动端连续切页与抽屉唤出无缝衔接优化方案 (v1.2.0 Plan)

## 1. 目标与背景

用户真机体验反馈：

> “在从右向左滑动到音乐库界面的时候如果页面动画还没结束那么再从右到左滑动只会结束动画让页面归位，要再划一次才能唤出设置栏”

### 根因分析

1. **动画中途拦截导致手势被原生滚动容器吞没**：
   - 当用户从右侧标签（发现 / 本地）滑动切换到音乐库（Page 0）时，浏览器 CSS scroll-snap 或平滑滚动正在进行中（`node.scrollLeft` 正在从正数减小到 0）。
   - 用户在动画未完全结束（`node.scrollLeft` 仍为 10~40px 左右，或 `committed.current` 仍为 1）时，再次向右滑动试图唤出设置抽屉。
   - 此时手指触碰屏幕，浏览器原生滚动机制立即打断惯性滚动，`node.scrollLeft` 停留在当前位置。
2. **抽屉判定条件过于严苛且状态未动态响应**：
   - 原 `tab-pager.tsx` 在 `onTouchMove` 中判定抽屉拖拽的条件为：
     `axis === 'x' && dx > 0 && committed.current <= 0 && node.scrollLeft <= 1`
   - `committed.current` 是由防抖定时器（120ms）或 `scrollend` 延迟提交的状态；动画未结束时 `committed.current` 仍为 1；
   - 且 `node.scrollLeft` 尚未归零，导致 `dragging` 直接判为 `false`；
   - 并且 `axis` 一旦被判定锁定后，后续 `touchmove` 事件不再重新评估 `dragging`；
   - 结果：第二次滑动的全部位移被原生滚动容器消费（仅将页面推到 0 归位），抽屉手势完全不响应，用户必须松手并进行第三次滑动才能打开设置栏。

---

## 2. 详细解决方案

1. **破除异步 `committed.current` 滞后对抽屉唤出的阻断**：
   - 移除抽屉判定中对延迟提交变量 `committed.current <= 0` 的硬依赖，直接基于实时的物理滚动位置与滑动方向进行判定。
2. **动画进行中无缝承接抽屉拖拽手势**：
   - 在 `onTouchStart` 中记录起始 `startScrollLeft`，并释放 `aligning.current` 对手势的锁定。
   - 当检测到横向右滑意图（`axis === 'x' && dx > 0`）且视口已处于音乐库范围（`node.scrollLeft < width * 0.5`）时：
     - 若 `node.scrollLeft > 0`，立刻将其归零（`node.scrollLeft = 0`）并同步 `committed.current = 0`，消除尚未结束的微弱惯性滚动动画；
     - 若触摸起始时已在音乐库边缘（`startScrollLeft <= 48`），抽屉锚点 `drawerStartX` 直接沿用 `startX`，用户整段滑动位移 1:1 驱动抽屉拉出，无死区；
     - 若起始滚动距离较远，锚点动态从归零点衔接，后续位移平滑无跳跃地驱动抽屉展开。
3. **编写针对性单元测试**：
   - 在 `mobile-tab-pager.test.mjs` 中增加测试用例：模拟在页面仍处于微小滚动偏移（如 `scrollLeft = 30`）且正在滑向 Page 0 时，右滑手势无需二次滑动即可直接唤出设置抽屉并使页面归位。
4. **验证与打包**：
   - 运行全部移动端与工程测试（`node --test tests/mobile-*.test.mjs`, `pnpm test`, `npx tsc --noEmit`）。
   - 构建 Android APK 并校验签名与离线完整性。
