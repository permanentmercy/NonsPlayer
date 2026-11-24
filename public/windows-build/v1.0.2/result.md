# Windows & Android v1.12.5 重新编译与安装替换结果报告 (v1.0.2 Result)

## 1. 任务概述

在完成上游 `v1.12.5` 合并后，对 PC 端（Windows x64 Release）与移动端（Android ARM64）均完成了全量重新编译、产物归档与本地安装替换。

---

## 2. PC 端编译与替换

- **构建命令**：`$env:LIBCLANG_PATH="D:\github\NonsPlayer\.local\llvm"; $env:CARGO_BUILD_JOBS="24"; node scripts/tauri.mjs build --no-bundle --ci`
- **构建耗时**：前端 2.47s（3872 个模块）+ 后端 7m 15s
- **替换目标**：
  - 发布归档：`release-packages/Nons-Windows-x64-Release.exe`
  - 本地安装：`D:\software\nons\Nons.exe`
- **产物规格**：
  - 文件大小：48,334,848 字节 (~48.33 MB)
  - 更新时间：2026/11/24 15:53:14
  - SHA-256 校验和：`4244BD76CB9D07ED3E9C3F7C14AC4E2217ADE69A150C7835E7D80931A7537A0F`
- **实机启动验证**：
  - 进程 PID：`39132`
  - 窗口句柄：`MainWindowHandle: 331172`
  - 响应状态：`Responding: True`

---

## 3. Android 端编译与替换

- **构建命令**：`pnpm --dir app build:android`
- **替换目标**：`release-packages/Nons-Android-arm64.apk`
- **产物规格**：
  - 文件大小：168,000,012 字节 (~160.22 MB)
  - 更新时间：2026/11/24 15:56:52
  - SHA-256 校验和：`A8905EE06BA8490A58CFBCA4EA9D3389CBC6EB36587A15B4414E40E782479A43`
- **校验结果**：
  - `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk` -> `Verified ARM64 runtime and offline frontend`（v2 & v3 签名验证通过）

---

## 4. 结论

`v1.12.5` 双端产物均已成功编译、校验并完成替换归档，可立即投入使用。
