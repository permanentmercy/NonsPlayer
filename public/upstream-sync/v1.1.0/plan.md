# 上游主仓库更新审查与代码合并方案 (v1.1.0 Plan)

## 1. 目标与背景

上游原仓库（`upstream: https://github.com/Miaoyww/NonsPlayer.git`）已发布 `v1.12.5` 更新（提交范围 `8563fbd..a12655d`，共 9 个提交，涉及 25 个文件）。

本版本目标：

- 审查上游 `v1.12.5` 最新提交改动内容与技术实现细节；
- 将 `upstream/main` 平滑合并进当前分支 `feature/cloud-sync`；
- 妥善解决 `CHANGELOG.md`、`app/src-tauri/Cargo.toml`、`app/src-tauri/src/infrastructure/storage.rs` 等潜在冲突文件，完整保留本地自研特性（云端双向同步、B 站适配器支持、移动端 YouTube 风格跟手抽屉动画、PC 端滚动条隐藏等）；
- 验证 TypeScript 类型检查、Rust `cargo test` 及全量前端测试套件（`pnpm --dir app test`），确保 100% 通过。

---

## 2. 上游更新审查与改动分析 (`8563fbd..a12655d`)

### 2.1 上游提交列表

1. `d518e76` fix(local): 修复升级后本地歌单表结构导致的扫描失败
2. `3a08e70` docs: 更新特别鸣谢部分，添加对 AWMC-TEAM 的感谢
3. `ae82469` fix(open-api): 网易云署名行不再被当作 LRC 时间戳校验
4. `2e55b41` Merge pull request #26 from payprays/fix/netease-metadata-timing
5. `f4c493e` Merge branch 'main' of https://github.com/Miaoyww/Nons
6. `a7bc80d` fix(desktop-lyrics): 修复桌面歌词窗口右键弹出 WebView 默认菜单的问题并添加相应测试 Fixes #27
7. `c92d8d3` fix(playback): 重试失效的在线音频资源
8. `09deb52` docs: 补充 1.12.5 发布说明
9. `a12655d` chore(release): 发布 1.12.5

### 2.2 潜在冲突文件预判

双方共同修改的文件仅 3 个：

- `CHANGELOG.md`：需整合上游 `1.12.5` 发布日志并保留本地 `[Unreleased]` 自研特性记录；
- `app/src-tauri/Cargo.toml`：上游升级版本号至 `1.12.5`，本地保留 `codegen-units = 24` 与云同步依赖；
- `app/src-tauri/src/infrastructure/storage.rs`：上游修复了升级后本地歌单表结构导致的扫描失败，本地调整过数据库初始化或配置相关逻辑，需逐行审阅合并。

---

## 3. 执行步骤

1. **深度审查**：检视上游核心代码改动（尤其是 `storage.rs`、`player.rs`、`web_audio.rs`、`native_audio/` 与 `desktop-lyrics/main.tsx`）；
2. **执行合并**：运行 `git merge upstream/main --no-commit`，处理冲突；
3. **测试验证**：运行 `pnpm --dir app exec tsc --noEmit`、`pnpm --dir app test` 及 `cargo test`；
4. **格式化与提交**：运行 `pnpm --dir app format`，提交合并代码并归档 `result.md`。
