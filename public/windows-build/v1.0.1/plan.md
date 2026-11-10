# Windows Release 重新编译与安装替换方案 (v1.0.1 Plan)

## 1. 背景与目标

在成功合并上游 `v1.12.3` 与 `v1.12.4` 更新后（包括批量操作工具栏、shadcn Checkbox 统一选曲、下载管理弹窗重构、启动任务栏封面竞态修复，以及内置的云端同步和 B 站适配器），此前仅完成了 Android 端 APK 的重新编译。

当前目标：

1. 使用 Tauri v2 完整工具链重新编译 Windows x64 Release 可执行文件（含前端生产打包与后端资源绑定）；
2. 开启本机 24 核心并行编译加速（`CARGO_BUILD_JOBS=24`，`codegen-units=24`）；
3. 将最新构建二进制同步替换至：
   - 项目分发目录：`release-packages/Nons-Windows-x64-Release.exe`
   - 本地实际运行安装目录：`D:\software\nons\Nons.exe`
4. 实机启动校验窗口句柄（`MainWindowHandle`）、WebView 挂载与日志正常。

---

## 2. 实施步骤

1. **环境准备与编译触发**：
   - 配置环境：`$env:LIBCLANG_PATH="D:\github\NonsPlayer\.local\llvm"`, `$env:CARGO_BUILD_JOBS="24"`
   - 运行：`node scripts/tauri.mjs build --no-bundle --ci`
2. **构建产物归档与双重替换**：
   - 产物源：`app/src-tauri/target/release/Nons.exe`
   - 覆盖目标 1：`release-packages/Nons-Windows-x64-Release.exe`
   - 覆盖目标 2：`D:\software\nons\Nons.exe`
3. **实机启动验证**：
   - 启动测试进程 `D:\software\nons\Nons.exe`
   - 检查 `MainWindowHandle` 是否大于 0，主窗口标题是否正常呈现
   - 确认无崩溃后关闭测试进程
4. **产物记录与文档更新**：
   - 撰写 `public/windows-build/v1.0.1/result.md`
   - 更新 `public/plan.md` 标记 `v1.0.1` 完成
