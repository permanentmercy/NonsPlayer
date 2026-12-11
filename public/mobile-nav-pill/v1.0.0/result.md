# mobile-nav-pill v1.0.0 执行结果

## 改动摘要

### 1. 移动端导航图标与垂直排版（[music-nav-buttons.tsx](../../../app/src/features/workspace/music-nav-buttons.tsx)、[music-navigation-items.tsx](../../../app/src/features/workspace/music-navigation-items.tsx)）

- 在 `MusicNavButtons` 中接入 `lucide-react` 图标（`Library` 音乐库、`Compass` 发现、`HardDrive` 本地），在 `mobile` 模式下以「上图标 + 下文字（`.mobile-navigation-icon` + `.mobile-navigation-label`）」垂直结构渲染，并补充激活态类名 `is-selected`；桌面端保留原始纯文字按钮风格。
- 在 `MusicNavigationItems` 中为移动端的「工具」入口与插件扩展入口补充 `Wrench` / `Puzzle` 图标及 `.mobile-navigation-label`。

### 2. Telegram 风格悬浮圆角胶囊样式（[android.css](../../../app/src/styles/android.css)、[glass.css](../../../app/src/styles/glass.css)、[playback.css](../../../app/src/styles/playback.css)）

- `.mobile-navigation`：改为左右距边缘 `12px` + 安全区、距底部 `10px` + 安全区的悬浮胶囊（`border-radius: 999px`、`max-width: 440px`、`min-height: 58px`、`padding: 4px`、`backdrop-filter: blur(22px) saturate(160%)`、半透明描边与柔和悬浮阴影）。
- `.mobile-navigation-item`：纵向居中 `flex-direction: column`、`border-radius: 999px`；选中态（`.is-selected` / `[aria-current='page']`）呈现内嵌圆角胶囊底色与主题强调色，并重置触摸悬停样式与增加按下微缩放反馈（`scale(0.96)`）。
- `glass.css`：关闭毛玻璃时为 `.mobile-navigation` 保留独立浮窗卡片背景色 `var(--card, var(--background))`。
- `playback.css`：为适配底部浮窗上移 `10px`，将 `.persistent-playback[data-mobile-expanded]` 的 `bottom` 由 `68px` 调整为 `78px`，并同步将 `--mobile-playback-clearance` 由 `144px` 提升至 `154px`。

### 3. 单元测试与验证（[music-nav-buttons.test.mjs](../../../app/tests/music-nav-buttons.test.mjs)、[mobile-touch-styles.test.mjs](../../../app/tests/mobile-touch-styles.test.mjs)）

| 检查项                 | 命令                                                                                                            | 结果                |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------- |
| 移动端 + 导航按钮测试  | `node --test app/tests/mobile-*.test.mjs app/tests/music-nav-buttons.test.mjs`                                  | 115 / 115 通过      |
| TypeScript 检查        | `pnpm --dir app exec tsc --noEmit`                                                                              | 通过（exit code 0） |
| 代码格式化             | `pnpm --dir app format`                                                                                         | 通过（exit code 0） |
| Android APK 构建与校验 | `pnpm --dir app build:android` & `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk` | 通过                |

- **APK 产物**：`release-packages/Nons-Android-arm64.apk`
  - Size: `325489643` 字节
  - LastWriteTime: `2026-12-05 21:29:41`
  - SHA-256: `EC1AB2B1F96C4A119B5D6033FD7A8CAE0E0DCF64B5D8C4A2BD8C769E417BC5AA`
