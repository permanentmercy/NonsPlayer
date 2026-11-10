# PC 端全屏及内容滚动条隐藏与无缝滚轮滚动方案 (v1.0.0 Plan)

## 1. 目标与背景

用户反馈：在 PC 端启动最新编译的客户端后，“pc端现在滚动条没有被隐藏”。

### 问题分析

1. **历史背景**：
   - 此前上游提交（`c64616e`）曾尝试在 `workspace.css` 中定制 10px 细长滚动条样式，使用了直接子选择器 `#music-content > :is(.music-library, .relative.overflow-auto)`；
   - 在移动端手势重构中，为支持 TabPager 与视口保护，在 `#music-content` 下引入了结构包装容器，导致该直接子代选择器在桌面端失效，触发 Chromium / WebView2 自动降级展示默认的 Windows 原生宽滚动条（浅白带箭头底色，严重破坏 UI 视觉一致性）；
   - 与此同时，移动端通过 `android.css` 全面实现了 `scrollbar-width: none !important` 与 `::-webkit-scrollbar { display: none !important }`，彻底隐藏了滚动条，呈现沉浸式无边框界面；但在 PC 端尚未将全局滚动条静默隐藏。
2. **目标**：
   - 在 PC 端（包括 Windows/Linux/macOS 桌面平台）全面隐藏页面和容器滚动条；
   - 彻底隐藏主工作区（`#music-content`、`.music-library`、各类歌单/专辑/艺术家/本地/设置/队列页面）以及根容器（`html`、`body`、`#root`、`.app-shell`）的滚动条；
   - 完整保留鼠标滚轮（Wheel）、触摸板手势（Trackpad）及键盘方向键的全部滚动功能与平滑滚动体验；
   - 增加自动化单测确保桌面滚动条规则不被回归破坏；
   - 重新编译 PC Release 二进制，并替换至发布包与本地运行目录 `D:\software\nons\Nons.exe`，完成实机验证。

---

## 2. 实施计划

1. **全局与工作区样式改造**：
   - `app/src/styles/base.css`：为全局根节点及所有元素配置 `scrollbar-width: none`，并添加全局 `*::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }`；
   - `app/src/styles/workspace.css`：移除旧有 10px 显式显示滚动条的规则，改为彻底隐藏 `#music-content` 及其所有后代容器的滚动条；
   - `app/src/styles/queue.css`、`app/src/styles/welcome.css`：将原有的 `scrollbar-width: thin` 统一调整为 `scrollbar-width: none` 并隐藏 WebKit 滚动条。
2. **编写桌面滚动条回归单测**：
   - 新增 `app/tests/desktop-scrollbar.test.mjs`，验证样式文件中桌面滚动条隐藏规则完备且持续生效。
3. **单测套件验证**：
   - 运行 `node --test app/tests/desktop-scrollbar.test.mjs`；
   - 运行全部移动端与全量应用单测，确保测试 100% 通过。
4. **PC 端 Release 重新编译与双重替换**：
   - 执行 `node scripts/tauri.mjs build --no-bundle --ci`（24 核并行优化）；
   - 将新编译出的 `Nons.exe` 覆盖至：
     - `release-packages/Nons-Windows-x64-Release.exe`
     - `D:\software\nons\Nons.exe`
5. **实机启动验证与归档**：
   - 启动 `D:\software\nons\Nons.exe` 校验窗口句柄与进程运行状态；
   - 编写 `public/desktop-scrollbar/v1.0.0/result.md` 并更新 `public/plan.md`。
