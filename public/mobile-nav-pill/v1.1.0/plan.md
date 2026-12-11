# mobile-nav-pill v1.1.0 实施计划

## 需求目标

1. **手指滑动切换页面同步采用急停动画**：`TabPager` 在手指横滑松手或快速轻拂时，接管惯性回弹，走 `scrollToIndex(targetIndex, 'smooth')` 的 160ms `easeOutQuart` 干脆急停动画并立即对齐路由。
2. **隐藏顶部导航栏**：隐藏安卓端主标签页顶部的页面标题、搜索按钮与设置按钮（仅保留状态栏安全区间距以及左边缘右滑唤出设置抽屉的 `SettingsDialog` 挂载）。
3. **搜索页迁入底部悬浮导航与横向分页**：将「搜索」作为第 4 个主标签页放入底部胶囊浮窗（`library` / `discover` / `search` / `local`）与 `TabPager`，支持按钮点击与左右滑动切换。
4. **移除搜索栏自动聚焦**：进入或滑动到搜索页时不自动弹出软键盘（移除 `autoFocus`）。
5. **重塑搜索页输入框样式**：按 NonsPlayer 黑白极简毛玻璃胶囊风格重构 `.mobile-search-form`、清空/提交按钮、搜索历史标签与搜索建议列表。

## 改动文件

- [tab-pager.tsx](../../../app/src/features/mobile/tab-pager.tsx)
- [android-titlebar.tsx](../../../app/src/features/workspace/android-titlebar.tsx)
- [mobile-tabs.ts](../../../app/src/features/mobile/mobile-tabs.ts)
- [music-nav-buttons.tsx](../../../app/src/features/workspace/music-nav-buttons.tsx)
- [tab-root-slot.tsx](../../../app/src/features/mobile/tab-root-slot.tsx)
- [use-primary-music-page.ts](../../../app/src/features/workspace/use-primary-music-page.ts)
- [music-search.tsx](../../../app/src/features/search/music-search.tsx)
- [android.css](../../../app/src/styles/android.css)
- 单元测试：[mobile-app-bar.test.mjs](../../../app/tests/mobile-app-bar.test.mjs)、[mobile-tabs.test.mjs](../../../app/tests/mobile-tabs.test.mjs)、[music-nav-buttons.test.mjs](../../../app/tests/music-nav-buttons.test.mjs)、[music-search.test.mjs](../../../app/tests/music-search.test.mjs)、[mobile-tab-pager.test.mjs](../../../app/tests/mobile-tab-pager.test.mjs)
