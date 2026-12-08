# 上游 v1.12.6 与主分支同步结果

## 上游审查

- 从 `upstream/main` 合入 14 个新提交，包含标签 `v1.12.6` 及后续 3 个提交。上游合并点为 `d0a5a5a`，合并提交为 `15d915a`。
- 桌面端在线音频改为 FFmpeg 直连音源，按实际请求读取 Range，并向请求层传递源站请求头、资源租约和取消信号。在线资源重试保留播放进度，每次播放最多重试三次。
- Windows SMTC 移至独立 MTA 线程，设备恢复时保留播放进度。Linux 在应用鼠标穿透前先显示桌面歌词窗口，以确保 GTK 窗口已创建。
- Android 媒体会话、播放服务与前端补充了异常诊断。Android WebAudio 仍使用本地音频端点。
- 锁定版本的 FFmpeg 会产生 `HTTP reconnect timeout`，上游的重试判断遗漏了该错误，已有测试断言也因此无法通过。提交 `f8d0bd9` 补齐该分支，原有断言通过。

## 合并与验证

- 在 `feature/cloud-sync` 完成合并。临时保存 6 个与上游重叠的已修改文件，合并后无冲突恢复，并逐个比对三方合并结果。其余本地改动保留原状。
- FFmpeg Git 下载经代理停滞后，使用直连取得锁文件指定的同一提交并填充 Cargo 缓存。
- Windows 初次编译在 `bindgen 0.73.2` 报 `E0277`。锁文件为 `bindgen` 选用了 `syn 3.0.6`，而它调用的 `prettyplease` 使用 `syn 2.0.119`。提交 `7c4e183` 将该依赖边改为 `syn 2.0.119`，`cargo tree --locked` 校验通过，Windows 重试成功编译 `bindgen`。
- 前端 Node 测试 740 项全部通过。双端 TypeScript 和 Vite 生产构建通过，Vite 报告大分包和重复静态/动态导入提示。
- 已独立运行现有 Rust 播放重试分类测试，结果通过。

## Windows x64 Release

- 执行 `node scripts/tauri.mjs build --no-bundle --ci -- --locked`，生成并归档 [`Nons-1.12.6-Windows-x64-Release.exe`](../../../release-packages/Nons-1.12.6-Windows-x64-Release.exe)。
- PE 文件头确认架构为 x64，产品版本 `1.12.6`。构建日志包含 Rust 未使用代码及链接器输出提示。
- 文件大小 48,398,848 字节，SHA-256 `96A1D63C9CAA854C0D46997F1053D845842B853D4C6F3506A74ED8C394AA36AC`。
- 已将本地安装中的 `Nons.exe` 升级至 `1.12.6`。安装文件与归档产物的 SHA-256 一致。重启后主窗口创建且响应正常，验证完成后应用保持运行。旧版 `1.12.5` 已备份到 `.local/nons-install-backup/20261208-231545/Nons.exe`。

## Android ARM64 Debug

- 执行 `pnpm --dir app build:android`，生成并归档 [`Nons-1.12.6-Android-arm64-debug.apk`](../../../release-packages/Nons-1.12.6-Android-arm64-debug.apk)。
- 包内版本 `1.12.6`，版本代码 `1012006`，架构 `arm64-v8a`。离线前端、原生运行库、v1/v2/v3 签名和 16 KiB 对齐检查通过。
- 文件大小 168,220,313 字节，SHA-256 `5BC69A83D9EDDC7A6666F3053D378F5497B0B0BE1CDDA949D2155C508A80E122`。

构建使用合并并恢复现有本地改动后的工作区。验证范围为自动测试、编译、产物检查和 Windows 启动，实机播放未覆盖。
