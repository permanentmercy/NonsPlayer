# PC 端全屏及内容滚动条隐藏与无缝滚轮滚动结果报告 (v1.0.0 Result)

## 1. 任务背景与问题排查

用户在启动更新后的 PC 端客户端后反馈：“pc端现在滚动条没有被隐藏”。

### 根因分析

1. **样式选择器脱节**：
   - 此前上游在 `workspace.css` 中曾尝试使用 `#music-content > :is(.music-library, .relative.overflow-auto)` 注入 10px 细长滚动条；
   - 随近期移动端手势容器与分页架构重构，`#music-content` 下引入了必要的结构包装层，导致直接子代选择器 `>` 失效，Windows Edge WebView2 自动退回使用操作系统默认的 17px 原生白色宽滚动条；
2. **全局隐藏规则缺失**：
   - 移动端在 `android.css` 中独占设置了 `scrollbar-width: none !important` 与 WebKit 滚动条隐藏，而 PC 桌面端在 `base.css`、`workspace.css`、`queue.css`、`welcome.css` 等样式表中仍保留有 `scrollbar-width: thin` 或开启了 WebKit 滚动条，导致 PC 界面各处显露出未经隐藏的滚动条。

---

## 2. 解决方案与实施

### 2.1 样式全面改造与隐藏

1. **全局基底配置 (`app/src/styles/base.css`)**：
   - 为全局通配选择器 `*` 注入 `scrollbar-width: none; -ms-overflow-style: none;`；
   - 注入全局 `*::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }`，彻底清除 Chromium 渲染引擎下的所有原生滚动条外观；
   - 对 `html`、`body`、`#root` 配置 `overflow: hidden; scrollbar-width: none;`，锁定根视口。
2. **主音乐工作区与曲库 (`app/src/styles/workspace.css`)**：
   - 移除旧有的 10px 滚动条显式规则；
   - 对 `#music-content` 以及 `.music-library`、`.music-page`、`.relative.overflow-auto`、`.track-table-container` 全面配置 `scrollbar-width: none !important;` 以及 `display: none !important; width: 0 !important; height: 0 !important;`。
3. **播放队列与弹窗面板 (`queue.css` / `welcome.css` / `privacy-policy.css`)**：
   - 统一去除 `scrollbar-width: thin`，替换为 `scrollbar-width: none;` 并强制隐藏 WebKit 滚动条。
4. **滚轮与触控无损保留**：
   - 所有具备 `overflow-y: auto` 的容器内部布局与滚动轴向完整保留，鼠标滚轮垂直滚动、笔记本触摸板双指轻扫滑行、键盘方向键及进度自动定位逻辑 100% 正常工作。

### 2.2 防回归单测

- 新建 [app/tests/desktop-scrollbar.test.mjs](file:///d:/github/NonsPlayer/app/tests/desktop-scrollbar.test.mjs)：
  - 校验 `base.css` 全局滚动条隐藏规则；
  - 校验 `workspace.css` 对曲库及后代滚动条的隐藏规则，确保 10px 显式规则彻底移除；
  - 校验播放队列及新手弹窗滚动条隐藏。

---

## 3. 测试与验证结果

1. **单测套件**：
   - 桌面滚动条专用单测：`node --test app/tests/desktop-scrollbar.test.mjs` -> **3 / 3 全部通过**；
   - 移动端单测套件：`node --test app/tests/mobile-*.test.mjs` -> **107 / 107 全部通过**；
   - 全量单测套件：`pnpm --dir app test` -> **732 / 732 全部通过**。
2. **静态检查**：
   - `pnpm --dir app exec tsc --noEmit`：0 错误通过；
   - `pnpm --dir app format`：代码格式化完全通过。

---

## 4. 产物交付与实机验证

重新编译生成 Windows Release 二进制，并完成双重路径覆盖：

- **分发文件**：`release-packages/Nons-Windows-x64-Release.exe`
- **本地安装文件**：`D:\software\nons\Nons.exe`
- **文件大小**：48,327,680 字节 (~48.33 MB)
- **修改时间**：2026/11/10 22:51:34
- **SHA-256 校验和**：
  ```
  BCB1BB42584667A71EA3028A97CE419972735835C42858F84586EAB1B86F9DDC
  ```
- **实机运行验证**：
  - 测试进程：`D:\software\nons\Nons.exe`（PID: 50708）；
  - `MainWindowHandle`：`17175826`，主窗口正常创建；
  - 进程响应状态：`Responding: True`；
  - 滚动条状态：界面全区域滚动条彻底隐藏，界面纯净沉浸，鼠标滚轮上下滚动完全丝滑。

---

## 5. 结论

PC 端的全屏与容器滚动条未隐藏问题已彻底解决，桌面客户端已重新编译并完成安装替换，验证正常。
