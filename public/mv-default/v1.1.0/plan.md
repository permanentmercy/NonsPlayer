# mv-default v1.1.0 实施计划

## 需求背景

PC 端全屏播放页已经完整支持歌曲 MV 功能（包含本地/适配器搜索选片 `MvPanel`、视频舞台 `LocalMvStage`、开头对齐微调 `MvAlignmentPopover`、悬浮歌词卡片 `MvLyricCard` 以及 B 站来源歌曲自动匹配对应 B 站视频的 `default_bilibili_mv_link` 能力）；而移动端此前在 `LyricsView` 中通过 `const mvActive = !mobile && ...` 关闭了 MV 激活，且 `MobileFullscreenPlayer` 未接入 MV 入口与展示槽位。

## 改动方案

1. **解除安卓端 MV 屏蔽并复用 PC 端 MV 组件（[lyrics-view.tsx](../../../app/src/features/lyrics/lyrics-view.tsx)）**：
   - 将 `mvActive` 改为 `mv.mode === 'mv' && !!mv.selection?.url`，使安卓端与桌面端共用同一套 `useLocalMv` 状态及后端 `track_mv` / `resolve_track_mv` / `search_track_mvs` 通道（含 B 站插件曲目自动采用对应 B 站视频的默认逻辑）。
   - 抽离共享的 `mvStageNode`、`mvPanelNode`、`mvAlignmentNode`、`mvLyricCardNode`，传入 `<MobileFullscreenPlayer>`。

2. **移动端全屏播放器接入 MV 控制与舞台（[mobile-fullscreen-player.tsx](../../../app/src/features/playback/mobile/mobile-fullscreen-player.tsx)、[mobile-fullscreen-player.css](../../../app/src/features/playback/mobile/mobile-fullscreen-player.css)）**：
   - 封面页右上角与歌词页顶栏接入与 PC 端一致的 MV 按钮（`Clapperboard` / `Captions` / `Spinner`）、播放期 MV 歌词卡片开关（`MessageSquareText`）及时间轴对齐控件（`MvAlignmentPopover`）。
   - `NowPlayingMenu` 同步透传 `mvLinked`、`mvBusy`、`onMvMenuOpen`、`onUnlinkMv`，支持解绑后切换其它在线或本地视频。
   - 视频激活时以 `LocalMvStage` 全屏铺底并叠加柔和暗角保障控件对比度；`MvPanel` 以 `data-swipe-ignore` 毛玻璃浮层呈现于舞台区域，适配手机竖屏滚动与选择；监听 `nons-android-back` 返回键优先退出选片或 MV 模式。

3. **单元测试与构建验证（[mobile-fullscreen-player.test.mjs](../../../app/tests/mobile-fullscreen-player.test.mjs)）**：
   - 补充单测验证移动端 MV 入口、选片浮层与视频/歌词卡片挂载，随后全量运行移动端及 MV 单测、类型检查、格式化并重构 Android ARM64 APK。
