# 项目总体开发与演进计划 (Plan)

## 1. 项目概述

NonsPlayer 是一款基于 Tauri v2 (Rust + React) 的高音质流媒体与本地音乐播放器。支持桌面端（Windows/Linux/macOS）以及移动端（Android ARM64）。

## 2. 当前阶段目标

1. 解决跨平台（特别是 B 站独占二创音频）多端同步痛点，开发配套部署于路由器/私有服务器（`sync.example.com:17777`）的极轻量歌单同步服务。
2. 规范数据协议，支持无损同步包含 B 站专属音频的全平台聚合歌单。

## 3. 功能模块规划与进度追踪

| 功能模块            | 版本     | 目标与范围                                                                                                    |    状态    | 文档路径                                                             | 结果产物                                                                 |
| :------------------ | :------- | :------------------------------------------------------------------------------------------------------------ | :--------: | :------------------------------------------------------------------- | :----------------------------------------------------------------------- |
| `bilibili-adapter`  | `v1.0.0` | 预编译 B 站适配器资产引入、Android 原生资源随包物化挂载、环境构建与 APK 打包                                  | **已完成** | [bilibili-adapter/v1.0.0/plan.md](bilibili-adapter/v1.0.0/plan.md)   | [bilibili-adapter/v1.0.0/result.md](bilibili-adapter/v1.0.0/result.md)   |
| `bilibili-adapter`  | `v1.0.1` | 同步上游契约（WIT 1.1.0 / Contract v2）、修复 `音乐服务不可用` 运行时链接错误并重构建                         | **已完成** | [bilibili-adapter/v1.0.1/plan.md](bilibili-adapter/v1.0.1/plan.md)   | [bilibili-adapter/v1.0.1/result.md](bilibili-adapter/v1.0.1/result.md)   |
| `cloud-sync`        | `v1.0.0` | 路由器专用轻量级歌单同步服务（Python/Go/Docker）及接口协议、部署配置规范                                      | **已完成** | [cloud-sync/v1.0.0/plan.md](cloud-sync/v1.0.0/plan.md)               | [cloud-sync/v1.0.0/result.md](cloud-sync/v1.0.0/result.md)               |
| `cloud-sync`        | `v1.1.0` | 客户端云端双向同步引擎（PC & Android）、启动自动静默对齐、设置控制面板集成与 APK 打包                         | **已完成** | [cloud-sync/v1.1.0/plan.md](cloud-sync/v1.1.0/plan.md)               | [cloud-sync/v1.1.0/result.md](cloud-sync/v1.1.0/result.md)               |
| `cloud-sync`        | `v1.2.0` | 跨端歌单双向增量合并修复（歌曲去重合并、真实更新时间戳、多端 ID 漂移归一与服务端去重）                        | **已完成** | [cloud-sync/v1.2.0/plan.md](cloud-sync/v1.2.0/plan.md)               | [cloud-sync/v1.2.0/result.md](cloud-sync/v1.2.0/result.md)               |
| `windows-build`     | `v1.0.0` | Windows Release 构建与打包修复（24核全开、Tauri工具链完整打包、替换验证与统一分发）                           | **已完成** | [windows-build/v1.0.0/plan.md](windows-build/v1.0.0/plan.md)         | [windows-build/v1.0.0/result.md](windows-build/v1.0.0/result.md)         |
| `mobile-drawer`     | `v1.0.0` | YouTube 风格移动端跟手抽屉动画（手势跟手驱动 CSS 变量、背景内容缩放后退、程序化与双向滑动接线及单测）         | **已完成** | [mobile-drawer/v1.0.0/plan.md](mobile-drawer/v1.0.0/plan.md)         | [mobile-drawer/v1.0.0/result.md](mobile-drawer/v1.0.0/result.md)         |
| `mobile-drawer`     | `v1.1.0` | 抽屉拉出性能调优（GPU纯合成动画、Portal预挂载、连续位移无突跳）与视口锁定/滚动条彻底根除                      | **已完成** | [mobile-drawer/v1.1.0/plan.md](mobile-drawer/v1.1.0/plan.md)         | [mobile-drawer/v1.1.0/result.md](mobile-drawer/v1.1.0/result.md)         |
| `mobile-drawer`     | `v1.2.0` | 连续切页与抽屉唤出无缝衔接优化（切页动画未结束时右滑直接承接唤出抽屉，杜绝手势吞没）                          | **已完成** | [mobile-drawer/v1.2.0/plan.md](mobile-drawer/v1.2.0/plan.md)         | [mobile-drawer/v1.2.0/result.md](mobile-drawer/v1.2.0/result.md)         |
| `mobile-drawer`     | `v1.3.0` | 设置二级子页面返回设置抽屉流转优化，及抽屉拉出后不松手反向推回掉帧卡顿彻底根治                                | **已完成** | [mobile-drawer/v1.3.0/plan.md](mobile-drawer/v1.3.0/plan.md)         | [mobile-drawer/v1.3.0/result.md](mobile-drawer/v1.3.0/result.md)         |
| `mobile-drawer`     | `v1.4.0` | 彻底修复移动端设置独立子界面退出后设置抽屉意外退出问题（跨卸载生命周期请求追踪消费、插件配置物理返回拦截）    | **已完成** | [mobile-drawer/v1.4.0/plan.md](mobile-drawer/v1.4.0/plan.md)         | [mobile-drawer/v1.4.0/result.md](mobile-drawer/v1.4.0/result.md)         |
| `mobile-drawer`     | `v1.5.0` | 移动端设置抽屉快速唤出响应度与纯合成丝滑度深度优化（关闭态触控穿透隔离、快速轻扫速度判定、纯GPU合成背景缩放） | **已完成** | [mobile-drawer/v1.5.0/plan.md](mobile-drawer/v1.5.0/plan.md)         | [mobile-drawer/v1.5.0/result.md](mobile-drawer/v1.5.0/result.md)         |
| `mobile-drawer`     | `v1.6.0` | 移动端设置按钮预按外围光晕与伪焦点彻底根除（finalFocus解绑、无序失焦、Android标题栏焦点与粘性Hover样式重置）  | **已完成** | [mobile-drawer/v1.6.0/plan.md](mobile-drawer/v1.6.0/plan.md)         | [mobile-drawer/v1.6.0/result.md](mobile-drawer/v1.6.0/result.md)         |
| `upstream-sync`     | `v1.0.0` | 上游原仓库最新发布（1.12.3 & 1.12.4）审查与合并（批量操作工具栏、Checkbox统一、下载重构、启动竞态修复集成）   | **已完成** | [upstream-sync/v1.0.0/plan.md](upstream-sync/v1.0.0/plan.md)         | [upstream-sync/v1.0.0/result.md](upstream-sync/v1.0.0/result.md)         |
| `windows-build`     | `v1.0.1` | 同步上游 1.12.4 及批量操作/下载管理重构后的 Windows Release 重新编译与安装替换                                | **已完成** | [windows-build/v1.0.1/plan.md](windows-build/v1.0.1/plan.md)         | [windows-build/v1.0.1/result.md](windows-build/v1.0.1/result.md)         |
| `desktop-scrollbar` | `v1.0.0` | PC 端全局及内容区域滚动条彻底隐藏与无缝滚轮/触控板平滑滚动优化                                                | **已完成** | [desktop-scrollbar/v1.0.0/plan.md](desktop-scrollbar/v1.0.0/plan.md) | [desktop-scrollbar/v1.0.0/result.md](desktop-scrollbar/v1.0.0/result.md) |
| `upstream-sync`     | `v1.1.0` | 上游原仓库最新发布（1.12.5）审查与合并（在线音频失效重试、桌面歌词右键菜单修复、本地歌单扫描表结构修复）      | **已完成** | [upstream-sync/v1.1.0/plan.md](upstream-sync/v1.1.0/plan.md)         | [upstream-sync/v1.1.0/result.md](upstream-sync/v1.1.0/result.md)         |
| `windows-build`     | `v1.0.2` | 合并上游 v1.12.5 后的 PC 端 Windows Release 与 Android ARM64 APK 双端重新编译与替换验证                       | **已完成** | [windows-build/v1.0.2/plan.md](windows-build/v1.0.2/plan.md)         | [windows-build/v1.0.2/result.md](windows-build/v1.0.2/result.md)         |
| `upstream-sync` | `v1.2.0` | 审查并合并上游 v1.12.6 和后续主分支提交，验证 Windows x64 和 Android ARM64 构建 | **已完成** | [计划](upstream-sync/v1.2.0/plan.md) | [结果](upstream-sync/v1.2.0/result.md) |
| `upstream-sync` | `v1.3.0` | 审查并合并上游 v1.12.7 和 v1.12.8，验证合并结果 | **已完成** | [计划](upstream-sync/v1.3.0/plan.md) | [结果](upstream-sync/v1.3.0/result.md) |

---

_注：本项目开发计划与各版本执行产物依据团队规范持续同步更新于 `public/` 目录下。_
