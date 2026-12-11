# B 站歌曲默认 MV 自动使用对应 B 站视频方案 (v1.0.0 Plan)

## 1. 背景与目标

针对用户对以下两个机制的核查与需求：

1. **已核查确认**：歌单中在线歌曲通过内置下载器下载完成后，再去播放会自动优先使用本地音频文件（由 `downloads/mod.rs` 写入 `download_links`，`playback/player.rs` 的 `Actor::resolve` 通过 `prefers_local` 优先构造本地播放源并在失效时回落流媒体）。
2. **默认 MV 行为增强**：当正在播放的歌曲来自 B 站（`source == "bilibili"`）且用户未曾手动绑定其他 MV 或本地视频时，打开 MV 功能将默认自动使用该歌曲对应的 B 站视频（即 `online.reference.id`），无需手动搜索再点选绑定。同时保留用户后续“解除 MV 绑定”并替换为本地视频或其他视频的能力。

---

## 2. 改动方案

1. **Rust 后端 ([app/src-tauri/src/mv/mod.rs](../../app/src-tauri/src/mv/mod.rs))**：
   - 新增纯函数 `default_bilibili_mv_link(track)`：对 `TrackSource::Online` 且来源为 `"bilibili"` 的曲目，构造 `MvLink { source: "bilibili", mv_id: online.reference.id, title, offset_ms: 0 }`；
   - 抽离辅助函数 `available_mv_binding(backend, link)`：统一检查缓存状态与适配器可用性；
   - 改造 `track_mv`：按“显式在线 MV 绑定 > 显式本地 MV 绑定 > B 站曲目默认 MV”优先级返回绑定信息；
   - 改造 `resolve_track_mv`：若无显式 `mv_link` 则自动回退 `default_bilibili_mv_link(&track)` 进行视频解析、代理下发及后台缓存保存；
   - 改造 `set_mv_offset`：针对使用默认 B 站视频但尚未持久化记录的曲目调整偏移时，自动写入 `mv_link` 并保存偏移量；
   - 补充 Rust 单元测试 `default_bilibili_mv_link_matches_bilibili_online_tracks_only`。
2. **前端交互 ([app/src/features/mv/use-local-mv.ts](../../app/src/features/mv/use-local-mv.ts))**：
   - 新增 `defaultSuppressed` 状态追踪：当用户点击“解除 MV 绑定”后，下一次点击 MV 按钮直接进入选择面板 `'select'` 以便更换本地视频或其他视频，而不是再次自动跳入默认视频；
   - 在切歌、显式绑定远程 MV 或应用本地 MV 后自动重置 `defaultSuppressed`。
3. **前端单元测试 ([app/tests/local-mv.test.mjs](../../app/tests/local-mv.test.mjs))**：
   - 补充测试验证默认 B 站 MV 的首次直接开启与解除绑定后进入选择面板的行为。

---

## 3. 验收标准

- `node --test app/tests/local-mv.test.mjs` 全部通过；
- `pnpm --dir app exec tsc --noEmit` 0 错误；
- `pnpm --dir app test` 全量前端单测 100% 通过；
- `cargo check --manifest-path app/src-tauri/Cargo.toml --tests` 0 编译错误通过；
- `pnpm --dir app format` 代码样式检查通过。
