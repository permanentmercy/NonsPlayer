# 上游主仓库更新审查与代码合并方案 (v1.0.0 Plan)

## 1. 目标与背景

上游原仓库（`upstream: https://github.com/Miaoyww/NonsPlayer.git`）已发布 `v1.12.3` 与 `v1.12.4` 更新（提交范围 `117ad59..8563fbd`，共 15 个提交）。

本版本目标：

- 审查上游最新提交改动内容与技术实现细节；
- 将 `upstream/main` 平滑合并进当前分支 `feature/cloud-sync`；
- 妥善解决合并可能产生的冲突，完整保留我们实现的特性（云端双向同步服务、B站适配器支持、移动端 YouTube 风格跟手抽屉动画、快速唤出优化及外围光晕修复）与上游新增特性（批量操作工具栏、shadcn Checkbox 统一选曲、下载管理重构、启动任务栏封面竞态修复等）；
- 验证所有移动端与全量单元测试，重新编译并校验 Android ARM64 APK。

---

## 2. 上游更新审查与改动分析

### 2.1 上游提交列表 (117ad59..8563fbd)

1. `815523c` feat(ui): 批量选择改用 shadcn 复选框（新增 `app/src/components/ui/checkbox.tsx`）
2. `b2f53b3` feat(playlist): 普通歌单支持批量下载
3. `8bbaece` feat(downloads): 优化批量下载入队与队列策略
4. `9984a6e` feat(library): 统一歌曲批量选择与通用操作（新增 `batch-toolbar.tsx`）
5. `405c1ac` style: 格式化批量操作相关文件
6. `aee15d0` fix(aggregate): 修复批量操作入口与移动选曲
7. `9fd9b47` feat(downloads): 重构下载管理弹窗与多项批量操作
8. `e61519b` fix: 移除歌曲列表的常驻选中状态（清理 `selectedKey` 耦合）
9. `898994d` fix(build): 修复 Windows 测试资源链接
10. `3486328` test: 补充批量菜单测试桩
11. `7a498c8` docs: 补充 1.12.3 发布说明
12. `dd7df6f` chore(release): 发布 1.12.3
13. `f39b0eb` fix(playback): 修复启动时任务栏封面读取竞态（向 `Player::start` 注入 `cover_runtime`）
14. `5ab0af2` docs: 补充 1.12.4 发布说明
15. `8563fbd` chore(release): 发布 1.12.4

### 2.2 潜在冲突文件预判与处理策略

经交叉比对，双方共同修改的文件共有 12 个：

- `app/src-tauri/src/application/mod.rs`：上游调整了 `Player::start` 参数注入与 `downloads_add_many` 注册，我们增加了 `bundled_adapters` 挂载与后台 `cloud_sync`，两者修改区域不同，可完美结合；
- `app/src/components/music/track-list.tsx`：上游引入 `<Checkbox>` 并移除 `selectedKey`，我们增加了移动端长按防误触和操作菜单列，合并时保留移动端菜单列并采用上游统一的 Checkbox；
- `app/src/features/library/music-library/mobile-music-library.tsx`：上游接入了批量工具栏，我们移除了冗余的设置按钮，合并时兼顾两项改动；
- `app/tests/track-list-query.test.mjs`：双方补充了各自独立的测试用例，按区段结合；
- 版本与配置文件（`Cargo.toml`、`package.json`、`tauri.conf.json`、`CHANGELOG.md`）：跟进上游 `1.12.4` 版本号，并在 `CHANGELOG.md` 中完整整合上游更新说明与我们的未发布增强特性。

---

## 3. 执行实施步骤

1. **执行 Git Merge**：运行 `git merge upstream/main`；
2. **审查并解决冲突**：逐一审查所有产生冲突的文件，精细合并代码；
3. **单测套件验证**：运行 `node --test app/tests/mobile-*.test.mjs` 与 `pnpm --dir app test`，确保原有全部测试及上游新增测试均 100% 通过；
4. **代码格式化与类型检查**：运行 `npx tsc --noEmit` 和 `pnpm --dir app format`；
5. **编译与完整性校验**：重新构建 Android ARM64 APK 并校验哈希与运行时完整性；
6. **产物归档与全局追踪**：编写 `public/upstream-sync/v1.0.0/result.md`，更新 `public/plan.md`。
