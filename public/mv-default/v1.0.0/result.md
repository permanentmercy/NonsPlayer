# B 站歌曲默认 MV 自动使用对应 B 站视频结果报告 (v1.0.0 Result)

## 1. 问题核查与需求达成

### 问题 1：歌单歌曲下载完成后再去播放是否自动使用本地音频文件

- **核查结论：是的**。
  - 下载完成写入映射：[app/src-tauri/src/downloads/mod.rs](../../app/src-tauri/src/downloads/mod.rs) 调用 `store.link_download(&task.track.key, &path, quality)` 存入数据库 `download_links` 表；
  - 播放解析优先命中本地：[app/src-tauri/src/playback/player.rs](../../app/src-tauri/src/playback/player.rs) 中 `Actor::resolve` 通过 `prefers_local`（线上歌曲且未强制走流媒体）检索 `store.download_local(&track.key)`。若对应磁盘文件存在，则自动以本地 `TrackSource::Local` 直接播放，同时保留原在线歌曲身份与元数据；
  - 容错回落：若本地文件被移除或解析失败，播放器会发出通知并无缝切回流媒体源播放。

### 问题 2：B 站歌曲默认 MV 自动使用对应 B 站视频

- **已完成修改**：当播放曲目来自 B 站（`source == "bilibili"`）且未显式绑定其他 MV 或本地视频时，开启 MV 功能直接采用歌曲对应的 B 站视频（即 `online.reference.id`），并支持正常触发视频代理、缓存保存及对齐偏移调整。

---

## 2. 详细代码改动

1. **后端 MV 解析引擎 ([app/src-tauri/src/mv/mod.rs](../../app/src-tauri/src/mv/mod.rs))**：
   - 新增 `default_bilibili_mv_link(track)`：对 `TrackSource::Online` 且 `online.reference.source == "bilibili"` 的歌曲自动生成默认 `MvLink`（`mv_id = online.reference.id`，默认偏移 `0`）；
   - 抽离 `available_mv_binding(backend, link)`：统一检查已保存缓存文件与适配器可用状态；
   - 更新 `track_mv`：显式在线绑定 > 显式本地绑定 > B 站默认 MV 绑定；
   - 更新 `resolve_track_mv`：无显式绑定时自动回落 `default_bilibili_mv_link(&track)` 执行解析并开启后台缓存保存；
   - 更新 `set_mv_offset`：针对默认 B 站视频直接调整开头对齐偏移时，自动写入 `mv_link` 后保存偏移；
   - 新增单元测试 `default_bilibili_mv_link_matches_bilibili_online_tracks_only`。
2. **前端 Hook 状态控制 ([app/src/features/mv/use-local-mv.ts](../../app/src/features/mv/use-local-mv.ts))**：
   - 新增 `defaultSuppressed` 引用追踪：用户在默认 B 站 MV 下点击“解除 MV 绑定”后，下次点开 MV 按钮会直接进入选择面板 `'select'` 方便更换本地视频或其它视频；在切歌或重新绑定其他视频时复位该标记。
3. **前端单测 ([app/tests/local-mv.test.mjs](../../app/tests/local-mv.test.mjs))**：
   - 新增用例验证默认 B 站 MV 首次点开直接进 `'mv'`、解绑后再次点开返回 `'select'` 进入选片界面。

---

## 3. 验证结果

- `node --test app/tests/local-mv.test.mjs`：**13 / 13 通过**
- `pnpm --dir app test`：**737 / 737 全部通过**
- `pnpm --dir app exec tsc --noEmit`：**0 错误通过**
- `cargo check --manifest-path app/src-tauri/Cargo.toml --tests`：**0 编译错误通过**
- `pnpm --dir app format`：全库格式化通过

---

## 4. 后续提示

代码修改已完成并通过验证，如需立即体验新版行为，可在确认后重新编译并替换桌面端 `Nons.exe` 或移动端 APK。
