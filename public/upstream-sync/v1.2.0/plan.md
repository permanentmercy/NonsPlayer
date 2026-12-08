# 上游 v1.12.6 与主分支同步计划

- [x] 审查当前分支缺少的上游提交，核对桌面直连音频、Android 播放、重试限制和日志。
- [x] 合并 `upstream/main`，恢复与上游重叠的本地未提交修改，并检查合并后的差异。
- [x] 运行前端测试和播放错误分类测试，修复 FFmpeg 重连超时判断及 Windows 依赖编译错误。
- [x] 编译 Windows x64 Release 和 Android ARM64 Debug APK，核对并归档产物。
- [x] 备份本地 Windows 安装中的旧 exe，替换后核对 SHA-256 并验证新版本启动。

审查、合并、测试和构建记录见[结果报告](result.md)。
