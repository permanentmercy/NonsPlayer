# Windows x64 Release 重新编译与本地安装替换结果报告 (v1.0.3 Result)

## 1. 任务概述

基于包含 `desktop-window-geometry` `v1.0.0`（桌面端窗口隐藏初始化、先恢复位置与尺寸再显示、防最小化/隐藏覆盖及 300ms 尾缘防抖保存）以及 `mobile-render-perf` 最新优化代码，完成 Windows x64 Release 可执行文件的重新编译、双路径覆盖替换及实机验证。

---

## 2. 编译与替换

- **构建命令**：`$env:LIBCLANG_PATH=".local\llvm"; $env:CARGO_BUILD_JOBS="24"; node scripts/tauri.mjs build --no-bundle --ci`
- **构建耗时**：前端 Vite 2.93s（3870 个模块）+ 后端 24 核并行 Release 7m 12s
- **替换目标**：
  - 本地安装目录：`D:\software\nons\Nons.exe`
  - 项目发布归档：`release-packages/Nons-Windows-x64-Release.exe`
- **一致性校验**：
  - 源码产物 `app/src-tauri/target/release/Nons.exe`、本地安装 `D:\software\nons\Nons.exe` 与发布归档 `release-packages/Nons-Windows-x64-Release.exe` 三者大小与修改时间完全一致：
  - **文件大小**：48,508,416 字节 (~48.51 MB)
  - **修改时间**：2026/12/05 20:15:39
  - **SHA-256 校验和**：
    ```
    38D59A0B930236058116A3BB33EB43307EE42028B5554B33D78A8EC0C4B9FBF4
    ```

---

## 3. 实机启动验证

- 启动测试目标：`D:\software\nons\Nons.exe`
- 进程 PID：`10192`
- 主窗口句柄：`MainWindowHandle: 918798`（成功分配并创建窗口）
- 响应状态：`Responding: True`
- 验证完毕后已安全关闭测试进程。

---

## 4. 结论

最新代码对应的 Windows x64 Release 已成功编译、替换并验证通过。
