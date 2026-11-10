# 移动端设置独立子界面退出平滑返回抽屉深度修复方案 (v1.4.0 Plan)

## 1. 目标与背景

在 v1.3.0 中，我们优化了抽屉往复拖拽性能，并初步规划了设置二级页面退出的流转。但用户在 Android 真机测试后反馈：

> “打开设置栏后有各个小的独立设置界面，从这些界面退出后设置栏也被退出了这个还是被直接退出了”

本版本目标：

- 彻底根除设置独立子界面退出后设置抽屉被关闭的缺陷；
- 确保用户从常规设置、个性化、播放设置、适配器、下载、歌词、插件、网络与服务、关于及账号设置退出时，100% 稳定无缝重开或保留在设置抽屉根界面；
- 优化插件配置子界面的 Android 物理/手势返回拦截体验。

---

## 2. 根因深度剖析

通过对组件挂载生命周期与 React 状态流转的严密追踪，发现导致真机上“依旧直接退出”的根本原因链条如下：

### 2.1 `AndroidTitlebar` 在非主页面彻底卸载 (Unmount)

- 在 `app/src/features/workspace/android-titlebar.tsx` 中：
  ```tsx
  export function AndroidTitlebar({ playerMode = false }: { playerMode?: boolean }) {
    const primaryPage = usePrimaryMusicPage()
    if (playerMode || !primaryPage) return null
  ```
- 当用户进入任意设置子页面时（`page.view === 'settings'` 或 `accounts`），`usePrimaryMusicPage()` 返回 `false`；
- 因此 `AndroidTitlebar` 返回 `null` 并从 DOM 中**彻底卸载**；
- 因为移动端的 `<SettingsDialog>` 仅挂载在 `AndroidTitlebar` 内部，导致**在用户处于设置子页面的全过程中，`SettingsDialog` 处于未挂载状态**。

### 2.2 返回操作时订阅监听集合为空

- 用户在子页面中点击返回按钮或触发返回键时，`handleBack` 依次执行：
  ```tsx
  const result = back() // 调度 React 导航状态变更（异步）
  requestSettingsSheet() // 同步执行递增计数并通知监听器
  ```
- 在 `requestSettingsSheet()` 触发的瞬时，`SettingsDialog` 尚未重新挂载，`listeners` 集合为空，通知被完全丢弃。

### 2.3 `useRef(sheetRequest)` 在重新挂载时将待处理请求直接吞没

- 当 React 重新渲染并把当前页面切回 `library` 时，`AndroidTitlebar` 重新挂载，`<SettingsDialog>` 重新挂载。
- 在 `SettingsDialog` 内部：
  ```tsx
  const sheetRequest = useSettingsSheetRequest()
  const handledRequest = useRef(sheetRequest)
  useEffect(() => {
    if (!openPage.current) return
    if (sheetRequest === handledRequest.current) return
    handledRequest.current = sheetRequest
    setOpen(true)
  }, [sheetRequest])
  ```
- 在重新挂载的那一刻，`useSettingsSheetRequest()` 读到的正是刚刚在 `handleBack` 中递增后的新计数值（例如从 1 变成 2）；
- 然而，`const handledRequest = useRef(sheetRequest)` 在初始化 ref 时，**直接把 `handledRequest.current` 初始化成了这个已经递增的新计数值（2）**！
- 随后执行 `useEffect`：`sheetRequest === handledRequest.current` 判定为 `true`（2 === 2），直接 `return` 退出，**`setOpen(true)` 永远不会被调用**！
- 结果就是：设置抽屉永远保持关闭状态，用户直接落到底层音乐库。

### 2.4 插件配置详情页缺少 Android 物理返回拦截

- 在 `PluginConfigurationPage` 中，用户可以通过界面上的“返回插件列表”按钮返回；
- 但如果用户按下 Android 硬件/手势返回键，由于该页面未监听 `nons-android-back`，事件直接冒泡至全局导航，导致直接跨级退出整个插件设置。

---

## 3. 详细解决方案

### 步骤 1：模块级追踪与请求消费状态机制 (`settings-sheet-state.ts`)

- 引入跨组件生命周期的未决请求状态追踪：
  - `lastHandledRequestId`：记录最近一次已被消费/处理的请求 ID；
  - `hasPendingSettingsSheetRequest()`：判断当前是否存在未处理的唤起请求；
  - `getLastHandledSettingsSheetRequest()` / `recordHandledSettingsSheetRequest(id)`；
  - `consumeSettingsSheetRequest()`：原子判定并消费未决请求。

### 步骤 2：优化 `SettingsDialog` 初始化与重新挂载逻辑 (`settings-dialog.tsx`)

- 在 `useState` 初始化阶段判定是否有未决请求：
  ```tsx
  const [open, setOpen] = useState(
    () =>
      Boolean(onOpenPage) && sheetRequest > (getLastHandledSettingsSheetRequest?.() ?? sheetRequest)
  )
  ```
  保证在重新挂载的第一帧直接以 `open = true` 渲染，避免白屏或闪烁。
- 修正 `handledRequest` 的初始化：
  ```tsx
  const handledRequest = useRef(
    open ? sheetRequest : (getLastHandledSettingsSheetRequest?.() ?? sheetRequest)
  )
  ```
- 在 `useEffect` 中记录处理进度：
  ```tsx
  useEffect(() => {
    if (!openPage.current) return
    if (sheetRequest === handledRequest.current) return
    handledRequest.current = sheetRequest
    recordHandledSettingsSheetRequest?.(sheetRequest)
    setOpen(true)
  }, [sheetRequest])
  ```

### 步骤 3：多重保障的返回流转机制 (`music-workspace.tsx`)

- 保留 `handleBack` 中对 `shouldReopenDrawer` 的同步触发：
  当从 `settings` 或由抽屉发起的 `accounts` 退出时，立即调用 `requestSettingsSheet()`；
- 增加视图切换兜底监听：
  当页面从 `settings` 迁移到主标签页（如 `library`）时，检测若尚有未决请求且未被触发，自动补发请求，杜绝任何导航边界漏洞。

### 步骤 4：插件配置页 Android 物理返回拦截 (`configuration-page.tsx`)

- 为 `PluginConfigurationPage` 增加 `nons-android-back` 监听，拦截返回手势并优先调用 `back()` 返回插件列表。

### 步骤 5：单测与构建验证

- 补充针对跨挂载生命周期消费请求的单元测试；
- 运行全部移动端单测、类型检查以及全量单元测试；
- 打包 Android ARM64 APK 并执行完整性验证。
