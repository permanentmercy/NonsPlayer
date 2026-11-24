# Windows & Android v1.12.5 重新编译与安装替换方案 (v1.0.2 Plan)

## 1. 目标与背景

已完成上游 `v1.12.5` 合并，现在需要针对最新代码重新编译双端产物并完成本地安装替换：

1. **PC 端（Windows x64 Release）**：
   - 使用 24 核并行优化通过 Tauri v2 工具链完整构建 `Nons.exe`；
   - 同步替换至分发归档路径 `release-packages/Nons-Windows-x64-Release.exe` 与本地安装目录 `D:\software\nons\Nons.exe`；
   - 实机启动验证主窗口句柄与响应状态。
2. **移动端（Android ARM64 APK）**：
   - 通过 `pnpm --dir app build:android` 重新编译生成 `v1.12.5` 版本 APK；
   - 同步替换至 `release-packages/Nons-Android-arm64.apk` 并运行 `scripts/verify-android-apk.py` 完整性校验。

---

## 2. 实施步骤

1. 检查并确保本地无运行中的 `Nons.exe` 进程占用文件；
2. 执行 `$env:LIBCLANG_PATH="D:\github\NonsPlayer\.local\llvm"; $env:CARGO_BUILD_JOBS="24"; node scripts/tauri.mjs build --no-bundle --ci` 编译 PC Release；
3. 覆盖 `release-packages/Nons-Windows-x64-Release.exe` 与 `D:\software\nons\Nons.exe`，并实机验证启动句柄；
4. 执行 `pnpm --dir app build:android` 编译 Android APK，覆盖至 `release-packages/Nons-Android-arm64.apk` 并校验签名与 SHA-256；
5. 撰写 `result.md`、更新 `public/plan.md` 并提交文档。
