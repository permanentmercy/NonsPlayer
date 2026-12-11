# Windows x64 Release 重新编译与本地安装替换方案 (`v1.0.3`)

## 1. 目标范围

基于包含 `desktop-window-geometry` `v1.0.0`（隐藏初始化、先恢复位置与尺寸再显示、防最小化/隐藏覆盖及 300ms 尾缘防抖保存）的最新代码，重新构建 Windows x64 Release 可执行文件并替换本地安装目录中的 `Nons.exe`。

## 2. 执行步骤

1. **构建 Release 二进制**
   - 在项目根目录使用本地 `.local\llvm` 与 24 线程构建：`node scripts/tauri.mjs build --no-bundle --ci`。
2. **停止旧进程并替换目标文件**
   - 如存在运行中的 `Nons` 进程则先停止，将 `app\src-tauri\target\release\Nons.exe` 覆盖复制到 `D:\software\nons\Nons.exe`，若 `release-packages` 目录存在则同步更新 `release-packages\Nons-Windows-x64-Release.exe`。
3. **一致性校验与实机启动验证**
   - 核对源码产物、安装目录与发布归档目录三者 SHA-256 哈希、文件大小与时间戳完全一致。
   - 启动 `D:\software\nons\Nons.exe`，验证窗口正常显示（`MainWindowHandle != 0` 且 `Responding == True`），验证无“先建默认窗口再拉伸”现象。
4. **文档同步**
   - 生成 `result.md` 并更新 `public/plan.md`，完成 Prettier 格式校验。
