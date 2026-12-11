# UI 独立抽离方案 (v1.0.0)

## 1. 目标与范围

将 NonsPlayer 前端的基础 UI 组件库与设计系统独立抽离至 `../ui`（`D:\github\ui`），构建为可被其他 React 19 + TypeScript + Vite + Tailwind CSS v4 项目直接引用的独立 UI 包（`@nons/ui`），同时保持 NonsPlayer 原项目代码完全不变。

### 抽离范围
1. **基础 UI 组件（`components/ui/`）**：`button`、`checkbox`、`combobox`、`dialog`、`input`、`input-group`、`kbd`、`panel`、`progress`、`scroll-area`、`select`、`sheet`、`skeleton`、`slider`、`spinner`、`switch`、`tabs`、`textarea`、`toggle-group`。
2. **动效组件与原语（`components/animate-ui/` & `components/magicui/`）**：
   - `animate-ui/components`（`base/dialog`、`base/tabs`、`buttons/button`）
   - `animate-ui/icons`（`icon`、`audio-lines`）
   - `animate-ui/primitives`（`animate/slot`、`base/dialog`、`base/tabs`、`buttons/button`、`effects/auto-height`、`effects/highlight`）
   - `magicui/typing-animation`
3. **通用 Hooks 与工具（`hooks/` & `lib/`）**：
   - `use-auto-height`、`use-controlled-state`、`use-is-in-view`、`use-media-query`
   - `utils`（`cn`）、`get-strict-context`
4. **样式与设计系统（`styles/`）**：
   - `theme.css`（OKLCH 色彩令牌、明暗主题、圆角与侧边栏变量）
   - `base.css`（基础排版、滚动条隐藏、减弱动效支持）
   - `panel.css`（面板切换过渡）
   - `glass.css`（`.glass-surface` 毛玻璃核心样式与 `data-glass-effect="off"` 降级）
   - `globals.css`（统一入口样式，引入 Tailwind v4、tw-animate-css、shadcn/tailwind.css 与上述主题样式）
5. **包工程化与预览示例**：
   - 完整的 `package.json`（`exports`、`peerDependencies`、build/typecheck/dev 脚本）、`tsconfig.json`、`tsconfig.build.json`、`components.json`、`README.md`、`.gitignore`。
   - 独立交互式预览页（`preview/`），用于验证组件渲染、明暗主题切换与毛玻璃效果。

## 2. 约束

- 不修改 `NonsPlayer` 原仓库的业务与 UI 源码。
- `D:\github\ui` 内部组件统一使用相对路径导入，避免与宿主项目的 `@/` 路径别名冲突。
- 确保 TypeScript 声明生成（`tsc`）、库构建（`dist/`）与预览页构建均可无报错通过。
