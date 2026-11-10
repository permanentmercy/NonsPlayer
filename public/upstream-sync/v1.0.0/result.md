# 上游主仓库更新审查与代码合并结果报告 (v1.0.0 Result)

## 1. 任务概述

上游主仓库（`upstream: https://github.com/Miaoyww/NonsPlayer.git`）连续发布了两个版本更新：

- **v1.12.3**：歌曲批量选择改用 shadcn 复选框、新增统一批量操作工具栏（`batch-toolbar.tsx`）、普通歌单批量下载入队支持（队列容量扩大至 1000 首）、下载管理弹窗重构为工作区弹窗外壳（新增下载中/已下载标签页与目录跳转）、移除歌曲列表常驻选中态等；
- **v1.12.4**：修复应用启动恢复包含在线封面歌曲时，任务栏封面在后端状态就绪前读取导致崩溃日志的竞态问题（向 `Player::start` 注入 `cover_runtime`）。

本次任务对上游包含 15 个提交的改动（`117ad59..8563fbd`）进行了详尽审查，将其平滑合并进分支 `feature/cloud-sync`，精细解决了可能破坏自研特性的冲突点，并通过了全部自动化单测、构建了最新的 Android ARM64 试用包。

---

## 2. 审查与技术改动分析

### 2.1 上游提交列表 (`117ad59..8563fbd`)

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

### 2.2 冲突解决与核心代码融合

在合并过程中，对关键冲突文件实施了精细化人工审查与融合：

1. **`app/src-tauri/src/application/mod.rs` (自动平滑合并)**：
   - 上游改动：将 `cover_runtime` 注入 `Player::start`，并在应用启动时注册 `downloads_add_many` 命令；
   - 本地改动：随包挂载内置 B 站适配器 `bundled_adapters`，并启动后台增量 `cloud_sync` 同步线程；
   - 结果：双方处于不同的模块初始化生命周期区间，自动无缝结合。

2. **`app/src/components/music/track-list.tsx` (冲突解决)**：
   - 上游改动：弃用内部原有的行选中状态 `selectedKey`，将序号列头与多选列彻底升级为 shadcn `<Checkbox>`，并联动 `useTrackBatch` 工具栏；
   - 本地改动：移动端单击触发当前歌曲播放并保留列表为播放队列，长按弹出菜单时松手拦截后续伪点击（`rowClickSuppressed()`），以及移动端行末常驻操作菜单列；
   - 解决方案：全面采纳上游 shadcn `<Checkbox>` 现代选曲逻辑与无常驻高亮设计，同时完整保留移动端的单击播放队列注入、`rowClickSuppressed()` 长按防误触机制与移动端操作菜单按钮。

3. **`CHANGELOG.md` (冲突解决)**：
   - 结构重整：整合上游 `v1.12.4` 与 `v1.12.3` 官方发布日志，同时在 `[Unreleased]` 中完整保留我们自研的云端双向同步、B站音源适配器、移动端 YouTube 风格跟手抽屉动画及设置按钮防光晕优化等详尽技术说明。

---

## 3. 测试与验证结果

### 3.1 单元测试套件

1. **移动端专用测试套件**：
   - 命令：`node --test app/tests/mobile-*.test.mjs`
   - 结果：**107 / 107 全部通过** (耗时 ~6.8s)

2. **全量应用测试套件**：
   - 命令：`pnpm --dir app test`
   - 结果：**729 / 729 全部通过** (耗时 ~22.3s)，覆盖上游新增的批量工具栏、下载队列、选曲测试桩及原有所有播放/适配器/移动端用例。

3. **代码规范与类型检查**：
   - `npx tsc --noEmit`：0 错误，TypeScript 类型系统完全一致。
   - `pnpm --dir app format`：通过 Prettier 与 Rustfmt 统一代码风格。

---

## 4. 产物与安装包构建

针对合并后的代码重新执行完整 Android 原生构建，并导出至发布目录：

- **产物文件**：`release-packages/Nons-Android-arm64.apk`
- **版本标识**：`v1.12.4` (内部应用版本号同步升至 1.12.4)
- **APK 校验工具**：`python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`
- **签名与运行时状态**：
  - Verified using v2 & v3 scheme: `true`
  - ARM64 Native Runtime (`libnons_lib.so`): 正常链接且包含最新 upstream 补丁与 cloud-sync 后台引擎
  - Offline Frontend Assets: 完整打包内置
- **SHA-256 校验和**：
  ```
  56258FD5729844A9075CC090100864990E981BE942531DF6498360CE0290DF64
  ```

---

## 5. 结论

上游主仓库 `1.12.3` 与 `1.12.4` 已全部成功拉取、审查、合并并验证完毕，所有功能特性（批量操作、下载重构、启动竞态修复、云同步、B站适配器、跟手抽屉动画）均稳定兼容，测试与安装包全部通过。
