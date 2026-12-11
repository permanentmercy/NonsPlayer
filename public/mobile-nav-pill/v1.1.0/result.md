# mobile-nav-pill v1.1.0 执行结果

## 改动摘要

1. **手指横滑同步接入 160ms `easeOutQuart` 急停曲线**（[tab-pager.tsx](../../../app/src/features/mobile/tab-pager.tsx)）
   - 在 `onTouchMove` 中对水平切页手势接管 `node.scrollLeft` 并跟踪瞬时横向速度（`velocityX`），同时保留首页左缘右滑唤出设置抽屉。
   - 松手后（`finishTabDrag`）依据位移（`>= 22%` 屏宽）与快滑速度（`>= 0.3px/ms` 且位移 `> 16px`）判定目标页，直接调用 `scrollToIndex(targetIndex, 'smooth')` 播放 `160ms` `easeOutQuart` 急停动画并同步切换路由，与底部按钮点击动画完全统一。

2. **隐藏安卓端顶部栏**（[android-titlebar.tsx](../../../app/src/features/workspace/android-titlebar.tsx)）
   - 移除顶部可见的页面标题、右上角搜索按钮与设置按钮；仅保留安全区高度占位和隐藏触发器的 `SettingsDialog`，继续支撑首页左滑呼出设置侧边栏。

3. **搜索页并入底部悬浮胶囊与四页滑动切换**（[mobile-tabs.ts](../../../app/src/features/mobile/mobile-tabs.ts)、[music-nav-buttons.tsx](../../../app/src/features/workspace/music-nav-buttons.tsx)、[tab-root-slot.tsx](../../../app/src/features/mobile/tab-root-slot.tsx)、[use-primary-music-page.ts](../../../app/src/features/workspace/use-primary-music-page.ts)）
   - 底部悬浮导航与 `TabPager` 扩展为 4 个主页面：**音乐库**（`library`） / **发现**（`discover`） / **搜索**（`search`） / **本地**（`local`），底部胶囊图标接入 `Search`。
   - `SearchPage` 作为第 3 个槽位常驻 `TabPager` 内并预加载，输入或查看搜索结果期间始终保留底部导航，不再弹出独立顶栏覆盖切换体验。

4. **关闭搜索页自动聚焦并重塑搜索栏样式**（[music-search.tsx](../../../app/src/features/search/music-search.tsx)、[android.css](../../../app/src/styles/android.css)）
   - 移除移动端搜索框 `<Input>` 的 `autoFocus`，切换到搜索页不会自动弹起软键盘，仅在用户主动点击输入框后唤起。
   - 将 `.mobile-search-form` 改造为 46px 高的半透明全圆角胶囊（`color-mix(in oklch, var(--foreground) 6%, transparent)` + 8% 细描边 + 聚焦微微提亮），内置输入清空圆钮（`X`）与高对比单色提交胶囊按钮；历史标签与搜索建议同步精简圆角与间距以贴合播放器视觉。

## 验证与产物

| 检查项                       | 命令                                                                                                            | 结果                |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------- |
| 移动端 + 导航按钮 + 搜索测试 | `node --test app/tests/mobile-*.test.mjs app/tests/music-nav-buttons.test.mjs app/tests/music-search.test.mjs`  | 125 / 125 通过      |
| TypeScript 检查              | `pnpm --dir app exec tsc --noEmit`                                                                              | 通过（exit code 0） |
| 代码格式化                   | `pnpm --dir app format`                                                                                         | 通过（exit code 0） |
| Android APK 构建与校验       | `pnpm --dir app build:android` & `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk` | 通过                |

- **APK 产物**：`release-packages/Nons-Android-arm64.apk`
  - Size: `325489643` 字节
  - LastWriteTime: `2026-12-05 21:43:46`
  - SHA-256: `995BE957C2D317F40DF7F37A545C83F46986D65AF18A18A46748A7A29D691F1A`
