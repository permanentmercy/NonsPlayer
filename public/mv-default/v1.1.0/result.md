# mv-default v1.1.0 执行结果

## 改动摘要

1. **解除安卓端 MV 屏蔽并共享 PC 端组件（[lyrics-view.tsx](../../../app/src/features/lyrics/lyrics-view.tsx)）**
   - 将 `mvActive` 由 `!mobile && mv.mode === 'mv' && !!mv.selection?.url` 调整为 `mv.mode === 'mv' && !!mv.selection?.url`。
   - 抽离 `mvStageNode`、`mvPanelNode`、`mvAlignmentNode`、`mvLyricCardNode` 并传入 `<MobileFullscreenPlayer>`，全面复用到安卓全屏播放页；同时直接共用后端 `default_bilibili_mv_link` 与 `useLocalMv` 逻辑，播放 B 站来源歌曲并打开 MV 时自动解析与播放对应的 B 站视频。

2. **移动端全屏播放器接入完整 MV 控制与界面（[mobile-fullscreen-player.tsx](../../../app/src/features/playback/mobile/mobile-fullscreen-player.tsx)、[mobile-fullscreen-player.css](../../../app/src/features/playback/mobile/mobile-fullscreen-player.css)）**
   - **入口与动作栏**：在封面页右上角（`.mobile-cover-top-actions`）及歌词页顶栏接入「打开/关闭 MV（`Clapperboard` / `Captions` / `Spinner`）」按钮；MV 播放态下呈现开头对齐微调（`MvAlignmentPopover`）和悬浮 MV 歌词卡片开关（`MessageSquareText`）；`NowPlayingMenu` 同步传递 `mvLinked`、`mvBusy`、`onMvMenuOpen`、`onUnlinkMv`，支持菜单内解绑后切换其它视频或本地视频。
   - **舞台与浮层**：视频激活时以 `LocalMvStage` 全屏铺底播放并叠加柔和渐变暗角保障底部歌词卡片、时间轴与播控按钮清晰可读；MV 选片面板（`MvPanel`）以半透明毛玻璃圆角浮层（`.mobile-mv-panel-overlay`，带 `data-swipe-ignore`）显示于屏幕中央支持搜索、选取适配器视频与本地视频。
   - **返回键手势适配**：监听 `nons-android-back`，优先关闭选片浮层或退出 MV 返回歌词页。

3. **单元测试补充（[mobile-fullscreen-player.test.mjs](../../../app/tests/mobile-fullscreen-player.test.mjs)）**
   - 新增测试用例验证移动端 MV 开关按钮、`NowPlayingMenu` 解绑回调、带 `data-swipe-ignore` 的 `MvPanel` 选片浮层以及 `LocalMvStage` / `MvLyricCard` / `MvAlignmentPopover` 挂载。

## 验证与产物

| 检查项                 | 命令                                                                                                            | 结果                |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------- |
| 移动端 + 本地 MV 测试  | `node --test app/tests/mobile-*.test.mjs app/tests/local-mv.test.mjs`                                           | 121 / 121 通过      |
| TypeScript 检查        | `pnpm --dir app exec tsc --noEmit`                                                                              | 通过（exit code 0） |
| 代码格式化             | `pnpm --dir app format`                                                                                         | 通过（exit code 0） |
| Android APK 构建与校验 | `pnpm --dir app build:android` & `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk` | 通过                |

- **APK 产物**：`release-packages/Nons-Android-arm64.apk`
  - Size: `325489643` 字节
  - LastWriteTime: `2026-12-05 21:52:53`
  - SHA-256: `C8E34523C046FA532206FF2318C5F3032F4AC15FD69737EE94D25CD357164D34`
