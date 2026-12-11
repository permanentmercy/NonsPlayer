# mobile-nav-pill v1.0.0 实施计划

## 目标

将移动端底部导航栏（`.mobile-navigation`）从全宽贴底横条重构为类似 Telegram 的**圆角胶囊浮窗（Floating Pill）**样式，并为各导航项增加垂直排布的图标与激活态胶囊高亮背景，同时保持桌面端导航与移动端手势、播放栏安全间距兼容。

## 改动方案

1. **导航项图标与垂直布局**（[music-nav-buttons.tsx](../../../app/src/features/workspace/music-nav-buttons.tsx)、[music-navigation-items.tsx](../../../app/src/features/workspace/music-navigation-items.tsx)）：
   - 主导航按钮在 `mobile` 模式下渲染 `lucide-react` 图标（`Library`、`Compass`、`HardDrive`）与 `.mobile-navigation-label` 文字标签；补充 `is-selected` 类名。
   - 工具入口与插件扩展入口在 `mobile` 模式下同样配齐 `Wrench` / `Puzzle` 图标与 `.mobile-navigation-label`。

2. **圆角浮窗样式与层级间距**（[android.css](../../../app/src/styles/android.css)、[glass.css](../../../app/src/styles/glass.css)、[playback.css](../../../app/src/styles/playback.css)）：
   - `.mobile-navigation`：左右与底部各留安全边距悬浮定位（`border-radius: 999px`、`max-width: 440px`、`backdrop-filter: blur(22px) saturate(160%)`、半透明边框与柔和投影）。
   - `.mobile-navigation-item`：纵向居中 `flex-direction: column`，激活态呈现内嵌圆角胶囊高亮背景与主题强调色，并消除移动端悬停残留。
   - `glass.css` 关闭毛玻璃时采用不透明卡片背景；`playback.css` 将底部迷你播放栏（`.persistent-playback[data-mobile-expanded]`）及其内容留白相应上移 `10px`（`78px` / `154px`），避免与悬浮导航重叠加挤。

3. **测试与验证**（[mobile-touch-styles.test.mjs](../../../app/tests/mobile-touch-styles.test.mjs)）：
   - 补充样式断言验证悬浮胶囊关键属性，运行全量移动端测试、类型检查、格式化以及 Android ARM64 APK 构建校验。
