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

## 本地改动归档

| 提交 | 功能 |
| --- | --- |
| `5071383` | Windows 窗口位置与尺寸恢复 |
| `9f078c1` | B 站歌曲默认 MV 与解绑 |
| `4f25184` | 歌曲行闪烁和播放时的歌单重载 |
| `eb926c3` | Android 底部导航、搜索与设置抽屉 |
| `f59ac27` | Android 歌词背景的渲染开销 |
| `11a96ff` | 播放状态指示与迷你进度条重绘 |
| `c1a99d8` | Android 全屏播放器的 MV 和退出手势 |
| `a3ffd6d` | 项目计划及移动端性能、UI 抽离、历史 Windows 构建记录 |

共享的 Android 样式、播放栏样式和触控测试按变更片段随功能提交。分组后 `app/` 工作区与提交内容一致，重新运行的 740 项前端测试全部通过。

## Windows x64 Release 与本地替换

- `node scripts/tauri.mjs build --no-bundle --ci -- --locked` 构建成功。归档 [Nons-1.12.8-Windows-x64-Release.exe](../../../release-packages/Nons-1.12.8-Windows-x64-Release.exe)，核对 PE 架构为 x64、产品版本为 `1.12.8`。
- 已覆盖本地安装的 `Nons.exe`。构建、归档和安装文件均为 48,392,704 字节，SHA-256 均为 `D5D8398A9B421F10BEAD700BF636208DA39EBE73F158D8215CD5B5FA51217770`。
- 从安装目录启动新版本，确认主窗口已出现且能够响应。旧版 `1.12.6` 保存在 `.local/nons-install-backup/20261211-112030-before-1.12.8/Nons.exe`。
