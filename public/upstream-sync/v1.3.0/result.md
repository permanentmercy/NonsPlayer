# 上游 v1.12.7 与 v1.12.8 同步结果

## 审查

- 上游更新范围为 `d0a5a5a..c2980ed`，共 8 个提交，包含 `v1.12.7` 和 `v1.12.8`。
- 本次更新恢复自建普通歌单的单曲和批量移除，为歌单、专辑和歌手播放增加随机起点，并切换 QQ 歌词匹配的歌曲搜索接口。
- 批量移除存在重入风险。后端每次成功写入都会发送 `music-changed`，歌单页收到事件后会重新挂载内容，重置 `removing` 和选中状态。第一首移除后，剩余写入可能仍在后台执行，而新页面已经允许开始另一轮移除。当前新增测试的写入桩未模拟该事件，风险来自代码路径审查，尚未在真实账号上验证。

## 合并

- 在 `feature/cloud-sync` 合入 `upstream/main`，合并提交为 `f414546`。
- 采用上游 `prettyplease 0.3.0` 方案，使其与 `bindgen 0.73.2` 共用 `syn 3.0.6`，取代 `v1.2.0` 记录的锁文件临时修复。保留本地 FFmpeg 重连超时判断。
- 暂存重叠的 `tauri.conf.json`，合并后恢复本地窗口启动设置并核对三方合并结果。其余已修改及未跟踪文件保留。

## 验证

- `pnpm --dir app exec tsc --noEmit` 通过，`pnpm --dir app test` 通过 740 项测试。
- `cargo tree --locked --manifest-path app/src-tauri/Cargo.toml -p bindgen@0.73.2 --depth 2` 确认依赖版本一致。
- `cargo check --locked --offline --lib --manifest-path app/src-tauri/Cargo.toml` 通过，报告 3 项未使用代码警告。
- Git 空白检查和上游祖先关系检查通过。
