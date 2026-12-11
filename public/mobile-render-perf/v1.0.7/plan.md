# mobile-render-perf v1.0.7 实施计划

## 问题排查结论

经核查全部歌单详情页源码（`MobileMusicLibrary`、`StreamingPlaylistPage`、`LocalPlaylistPage`、`AggregatePage`），歌单内单击歌曲导致整个列表清空闪烁并重新拉取数据的根本原因位于以下两处：

1. **聚合歌单页（[aggregate-page.tsx](../../../app/src/features/aggregate/aggregate-page.tsx)）单击播放触发全表重置**：
   - 此前 `<TrackList onPlay>` 调用了 `run(() => playAggregate(id, ...))`，其中不仅执行了 `setBusy(true)`，还在播放成功后调用了 `await reload()`；
   - `reload()` 递增了 `useAggregateLibrary()` 的 `revision`，而该 `revision` 被错误放在了 `loader`（`useCallback`）的依赖中；
   - `usePagedList` 一旦检测到 `loader` 引用变化，就会把其视为一次全新的查询，瞬间将当前 `view` 替换为 `empty`（`items = []`）并发起从第 0 页开始的重新加载，导致在歌单里每次点一首歌都会整页闪白重刷；
   - 此外 `list.items.map((member) => member.track)` 每次渲染都会重新分配新数组，加剧子列表比对开销。

2. **本地歌单页（[local-playlist-page.tsx](../../../app/src/features/local/local-playlist-page.tsx)）`loader` 依赖同样包含变更版本号**：
   - `[id, refresh, revision]` 写在 `loader` 依赖中而非 `refreshKey`，任何本地元数据更新都会触发整表清零重载。

## 修复方案

1. **修复 `AggregatePage`**：
   - 将 `revision` 从 `loader` 依赖移至 `usePagedList(..., { refreshKey: revision })`，让后台刷新在不清空当前列表的前提下平滑更新；
   - 新增独立于 `run`/`reload` 的 `playHeader` 与 `playing` 状态给页头「播放」按钮，清单内单曲 `onPlay` 直接执行 `playAggregate(id, items[index]?.key)`，不再触碰 `busy` 与 `reload()`；
   - 用 `useMemo` 缓存 `tracks` 并传给 `useTrackBatch` 和 `<TrackList>`。
2. **修复 `LocalPlaylistPage`**：
   - 将 `[id, refresh, revision]` 从 `loader` 依赖抽离至 `usePagedList(..., { refreshKey: `${refresh}:${revision}` })`。
3. **验证与重新编译**：
   - 运行相关单测、TypeScript 检查与格式化，重新编译并使用 `scripts/verify-android-apk.py` 校验 `release-packages/Nons-Android-arm64.apk`。
