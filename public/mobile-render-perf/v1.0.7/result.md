# mobile-render-perf v1.0.7 执行结果

## 排查确认

此前在 `v1.0.6` 中已重新编译 APK（并非未编译），但仅覆盖了 `TrackList` 自身的行级悬停/聚焦闪烁；针对**歌单详情页**内部排查后发现，聚合歌单与本地歌单页存在「单击歌曲直接重置整页数据源」的重绘根因：

1. **聚合歌单页（[aggregate-page.tsx](../../../app/src/features/aggregate/aggregate-page.tsx)）**：
   - `TrackList` 的 `onPlay` 此前通过 `run(() => playAggregate(...))` 调用 `await reload()`；
   - `reload()` 会递增 `revision`，而 `revision` 之前放在 `loader`（`useCallback`）依赖里；
   - `usePagedList` 检测到 `loader` 变更后会将其当成全新查询，先把 `items` 清空为 `[]`，导致全部行封面与内容先消失闪烁（Skeleton/空白）再重新向 Rust 拉取整页数据并重新渲染。
2. **本地歌单页（[local-playlist-page.tsx](../../../app/src/features/local/local-playlist-page.tsx)）**：
   - `loader` 依赖同样包含了 `refresh` 与 `revision`，变更时也会触发同样的整表清零重载。

## 修复改动

1. **`AggregatePage` 单曲播放去重与后台刷新隔离**（[aggregate-page.tsx](../../../app/src/features/aggregate/aggregate-page.tsx)）
   - 将 `revision` 移出 `loader` 依赖，传入 `usePagedList(loader, 100, isTauri(), { refreshKey: revision })`，确保真正编辑歌单时只做后台静默增量刷新、不再瞬间清空列表；
   - 新增独立 `playing` 状态与 `playHeader` 给页头播放按钮使用；列表行单击 `onPlay` 直接执行 `playAggregate(id, items[index]?.key)`，彻底去掉 `setBusy(true)` 与 `reload()`；
   - 用 `useMemo` 固定 `tracks` 引用并同时供给 `useTrackBatch` 和 `<TrackList>`。
2. **`LocalPlaylistPage` 改为 `refreshKey` 刷新**（[local-playlist-page.tsx](../../../app/src/features/local/local-playlist-page.tsx)）
   - 将 `[refresh, revision]` 移出 `loader` 依赖并传入 `refreshKey: `${refresh}:${revision}``。

## 验证与产物

| 检查项                           | 命令                                                                                                                        | 结果                |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 移动端 + 列表查询 + 歌单选择测试 | `node --test app/tests/mobile-*.test.mjs app/tests/track-list-query.test.mjs app/tests/library-playback-selection.test.mjs` | 133 / 133 通过      |
| TypeScript 检查                  | `pnpm --dir app exec tsc --noEmit`                                                                                          | 通过（exit code 0） |
| 代码格式化                       | `pnpm --dir app format`                                                                                                     | 通过（exit code 0） |
| Android APK 构建与校验           | `pnpm --dir app build:android` & `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`             | 通过                |

- **APK 产物**：`release-packages/Nons-Android-arm64.apk`
  - Size: `325489643` 字节
  - LastWriteTime: `2026-12-05 22:09:54`
  - SHA-256: `C1A6997E7EE83A6C023CF6583767F4508AD290448F471602A0181FB3A3C793C1`
