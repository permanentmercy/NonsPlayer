# 移动端设置抽屉（YouTube 式）跟手动画实现方案 (v1.0.0 Plan)

## 1. 目标与背景

根据 [docs/mobile-drawer-handoff.md](docs/mobile-drawer-handoff.md) 与用户需求：
用户反馈："手感好了，但是拖出设置栏的时候要做成像youtube那样的抽屉动画"。

当前主标签分页（Scroll Snap）已完成，抽屉底层状态管理 `settings-drawer.ts` 已完成，但手势跟手拖拽与动画驱动尚未接通：

1. 抽屉面板跟手：手指按住抽屉左边缘往右拖，抽屉实时跟着手指移动，而不是等抬手才弹出；抽屉内向左拖动能实时缩回。
2. 背景内容后退：抽屉推开的同时，后面的 `.app-shell` 页面整体缩小并右移（类似 YouTube `Drawer.Indent` 效果），带圆角与阴影。
3. 统一驱动源：通过 CSS 变量 `--nons-drawer-progress` 与属性 `data-drawer-active`、`data-drawer-dragging` 控制，彻底移除 `use-settings-sheet-swipe.ts` 中的 inline style transform 冲突。
4. 分页器边缘拖拽接线：`tab-pager.tsx` 最左页右滑时实时驱动抽屉 progress 与 dragging 状态，松手根据位移与速度吸附（0 或 1）。

## 2. 详细执行计划

### 步骤 1：新建 `drawer.css` 并引入全局样式

- 在 `app/src/styles/drawer.css` 定义 `:root[data-platform='android'][data-drawer-active='true'] .app-shell` 的缩放与位移过渡规则。
- 当 `data-drawer-dragging='true'` 时取消过渡以确保 1:1 跟手无延迟。
- 在 `app/src/styles/globals.css` 中引入 `@import './drawer.css';`。

### 步骤 2：重写 `use-settings-sheet-swipe.ts` 为手势进度驱动

- 移除所有对 `node.style.transform` 和 `node.style.transition` 的直接写入。
- 拖拽过程更新 `setDrawerDragging(true)` 并根据手指水平位移计算 `progress`，调用 `setDrawerProgress(progress)`。
- 抬手根据滑动位移（阈值 0.5）或速度吸附到 0 或 1，调用 `setDrawerDragging(false)`。
- 保留现有的点击抑制（suppressClick）与纵向滚动锁定放弃机制。

### 步骤 3：接线 `settings-dialog.tsx` 与 `sheet.tsx`

- 确保程序化开关（齿轮图标点击、关闭按钮、Android 返回键等）正确驱动进度 `setDrawerProgress(1)` / `setDrawerProgress(0)`。
- 避免挂载/卸载竞态，在打开状态变化与抽屉手势间形成协同。

### 步骤 4：改造 `tab-pager.tsx` 最左页右滑为实时跟手开抽屉

- 在 `touchmove` 检测到最左页且向右滑时：
  - 触发 `requestSettingsSheet()` 打开抽屉。
  - 设置 `setDrawerDragging(true)`。
  - 依据抽屉宽度计算实时进度并更新 `setDrawerProgress(progress)`。
- 在 `touchend` / `touchcancel` 时：
  - `setDrawerDragging(false)`。
  - 根据拖拽距离与速度决定最终吸附到 1 保持开启，或吸附到 0 关闭抽屉。

### 步骤 5：测试重构与覆盖

- 更新 `app/tests/mobile-settings-sheet-swipe.test.mjs`，断言 `--nons-drawer-progress` 及 `data-drawer-*` 属性。
- 更新 `app/tests/mobile-settings-sheet-portal.test.mjs`。
- 新增/更新样式与手势测试（例如 `app/tests/mobile-drawer-style.test.mjs`）。
- 运行完整测试套件 `pnpm test`，确保全部用例通过。
- 运行 `npx tsc --noEmit` 检查类型安全。

### 步骤 6：文档更新与构建验证

- 更新 `docs/mobile-touch-plan.md`、`docs/adr/0010-mobile-navigation.md`、`CHANGELOG.md`。
- 执行 Android APK 构建或构建产物校验。
- 整理完成 `public/mobile-drawer/v1.0.0/result.md`，并在 `public/plan.md` 标记完成。
