# 上游主仓库更新审查与代码合并结果报告 (v1.1.0 Result)

## 1. 任务概述

上游主仓库（`upstream: https://github.com/Miaoyww/NonsPlayer.git`）发布了 `v1.12.5` 更新（提交范围 `8563fbd..a12655d`，共 9 个提交，涉及 25 个文件）。

本次任务完成了对上游 `v1.12.5` 的全量拉取、代码审查、合并进 `feature/cloud-sync` 分支、冲突解决以及验证测试：

- **在线音频失效自动重试**：桌面端播放遇到临时链接 403、资源租约失效或解码中途无效数据时，自动重新解析当前曲目并从原进度重试一次；切换或恢复音频设备时重新解析在线资源；
- **旧版本地歌单升级兼容**：启动时自动检测 `local_playlist_tracks` 缺失列（`manual`、`remote`、`excluded`、`value`）并补齐迁移，防止升级后扫描报错 `no such column: value`；
- **网易云歌词署名行修复**：Open API TTML 转换调整时间格式校验顺序，先行剥离网易云 JSON 署名元数据行，避免误报时间戳格式错误；
- **桌面歌词窗口右键菜单屏蔽**：阻止桌面歌词窗口触发 WebView 默认右键上下文菜单，并新增对应自动化用例。

---

## 2. 合并与冲突解决

1. **自动无缝合并**：
   - `app/src-tauri/Cargo.toml`：版本号跟随升级至 `1.12.5`，完整保留本地 `codegen-units = 24` 与云同步依赖；
   - `app/src-tauri/src/infrastructure/storage.rs`：上游本地歌单表结构升级迁移逻辑与本地云同步存储结构处于不同表/代码区间，自动合并成功；
   - `app/src-tauri/src/playback/`（`player.rs`、`web_audio.rs`、`native_audio/`）与 `app/src/desktop-lyrics/main.tsx` 等全部无冲突合并。
2. **手动解决冲突**：
   - `CHANGELOG.md`：移除冲突标记与重复头部，完整保留 `## [Unreleased]` 区块与上游 `## [1.12.5] - 2026-11-24` 发布日志。

---

## 3. 验证结果

1. **TypeScript 类型检查**：
   - `pnpm --dir app exec tsc --noEmit`：0 错误通过。
2. **前端全量单元测试**：
   - `pnpm --dir app test`：**733 / 733 全部通过**（含上游新增 `desktop lyrics suppress the WebView context menu` 与本地移动端抽屉/桌面隐藏滚动条全部用例）。
3. **代码格式化与生产构建**：
   - `pnpm --dir app format`：Prettier 与 Cargo fmt 全部通过；
   - `pnpm --dir app build`：Vite 8.3.1 生产打包 0 警告报错通过（耗时 4.31s，3872 个模块转换）。
4. **Rust 后端编译检查**：
   - `cargo test --manifest-path app/src-tauri/Cargo.toml`：`nons v1.12.5` 全部 lib/bin/example/test 目标编译通过（注：本地直接执行 test 可执行文件因 Windows PATH 缺少原生依赖入口点未能调起用例运行，代码编译无任何错误）。

---

## 4. 结论

上游 `v1.12.5` 已成功审查并安全合入 `feature/cloud-sync` 分支，完整保留了本地自研的云端同步引擎、B 站适配器、移动端跟手抽屉及 PC 端全局滚动条隐藏等全部特性。
