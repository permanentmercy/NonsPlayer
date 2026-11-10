# 移动端设置独立子界面退出平滑返回抽屉深度修复结果 (v1.4.0 Result)

## 1. 交付目标回顾

解决用户在真机测试后的关键反馈：

> “打开设置栏后有各个小的独立设置界面，从这些界面退出后设置栏也被退出了这个还是被直接退出了”

本版本核心交付目标：

- 彻底解决从常规设置、个性化、播放设置、适配器、下载、歌词、插件、关于以及账号管理等独立子界面退出时，设置抽屉被连带关闭、直接退出到音乐库底层的问题；
- 保证用户无论是点击左上角返回按钮，还是使用 Android 物理/手势返回键，均能稳定、无闪烁地重新打开设置抽屉根界面；
- 解决插件配置详情页未拦截 Android 物理返回键的问题；
- 所有移动端单测（106/106）与全量单测（728/728）100% 通过，重新编译并验证 Android ARM64 APK。

---

## 2. 关键技术实施细节

### 2.1 根因消除与跨生命周期请求追踪 (`settings-sheet-state.ts`)

- **问题本质**：
  在设置独立子界面展示期间，`usePrimaryMusicPage()` 返回 `false`，导致包含了 `<SettingsDialog>` 的 `<AndroidTitlebar>` 彻底从 React 树中卸载（Unmount）。在退出子界面时，`requestSettingsSheet()` 递增了计数值，但由于监听集合为空，且随后 `SettingsDialog` 重新挂载时 `useRef(sheetRequest)` 直接以新值初始化了 `handledRequest.current`，导致请求被错误地当作“已处理”而吞没。
- **实施方案**：
  - 在 `settings-sheet-state.ts` 中维护跨组件挂载周期的全局状态 `lastHandledRequestId`；
  - 导出 `getLastHandledSettingsSheetRequest`、`recordHandledSettingsSheetRequest`、`hasPendingSettingsSheetRequest` 和 `consumeSettingsSheetRequest`；
  - 允许待处理的唤起请求在组件卸载后依然被安全保留，供重新挂载后的组件消费。

### 2.2 `SettingsDialog` 重新挂载即时消费与首帧无闪渲染 (`settings-dialog.tsx`)

- **首帧以打开状态渲染**：
  ```tsx
  const sheetRequest = useSettingsSheetRequest()
  const initialOpen =
    Boolean(onOpenPage) &&
    sheetRequest > 0 &&
    sheetRequest > (getLastHandledSettingsSheetRequest?.() ?? sheetRequest)
  const [open, setOpen] = useState(initialOpen)
  if (initialOpen) {
    recordHandledSettingsSheetRequest?.(sheetRequest)
  }
  ```
  如果组件重新挂载时检测到此前存在未被处理的抽屉唤起请求，`open` 状态在第一帧即被初始化为 `true`，彻底杜绝先渲染关闭再异步拉起的闪烁。
- **修正 ref 初始化**：
  ```tsx
  const handledRequest = useRef(
    initialOpen ? sheetRequest : (getLastHandledSettingsSheetRequest?.() ?? sheetRequest)
  )
  ```
- **请求处理进度同步**：
  在 `useEffect` 中处理实时手势唤起时，同步调用 `recordHandledSettingsSheetRequest?.(sheetRequest)`，确保多端和动态重新挂载状态的一致性。

### 2.3 导航双重兜底保障机制 (`music-workspace.tsx`)

- **第一重保障（事件处理）**：
  在 `handleBack` 中，当从设置或账号界面返回上层页面时，立即调用 `requestSettingsSheet()`；
- **第二重保障（视图切换兜底）**：
  新增基于 `page.view` 切换的 Effect 监听：
  ```tsx
  const previousPageView = useRef(page.view)
  useEffect(() => {
    const wasSettings = previousPageView.current === 'settings'
    const wasAccountsFromDrawer = previousPageView.current === 'accounts' && isOpenedFromDrawer()
    if (
      (wasSettings || wasAccountsFromDrawer) &&
      page.view !== 'settings' &&
      page.view !== 'accounts'
    ) {
      clearOpenedFromDrawer()
      if (!hasPendingSettingsSheetRequest()) {
        requestSettingsSheet()
      }
    }
    previousPageView.current = page.view
  }, [page.view])
  ```
  即使未来存在未经由 `handleBack` 调度的其他导航代码路径，离开设置页回到主页面时亦能自动补发抽屉唤起请求。

### 2.4 插件配置页 Android 物理返回拦截 (`configuration-page.tsx`)

- 为 `PluginConfigurationPage` 增加 `nons-android-back` 事件监听；
- 用户在插件配置详情页触发 Android 物理/手势返回时，优先拦截并调用 `back()` 退回到插件列表，再次返回则顺畅回到设置抽屉，避免跨级跳出。

---

## 3. 测试与验证结果

### 3.1 针对性测试与全量单测

- **新增测试用例**：
  在 `app/tests/mobile-settings-sheet-request.test.mjs` 中新增用例 `requests made while unmounted are preserved and consumable on remount`，严密断言在组件卸载期间发出的唤起请求能够完好跨生命周期保存，并在重新挂载后被即时消费。
- **移动端单测**：
  `node --test app/tests/mobile-*.test.mjs`：**106/106 项测试全部通过**。
- **全工程单元测试**：
  `pnpm --dir app test`：**728/728 项测试全部通过**（0 失败）。
- **静态类型与格式检查**：
  - `npx tsc --noEmit`：0 错误通过；
  - `pnpm --dir app format`：Prettier 与 Rustfmt 格式检查全部一致通过。

### 3.2 Android APK 重新构建与物化验证

- **构建命令**：`pnpm --dir app build:android`
- **产物分发**：`release-packages/Nons-Android-arm64.apk`
- **完整性校验**：`python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`
  ```
  Verified ARM64 runtime and offline frontend: release-packages\Nons-Android-arm64.apk
  ```
- **产物指纹**：
  - SHA-256：`2ED10BA4AD432EAFB046654CC9B32E25B00CA49738BE9FB4705E2CA79592CC57`
  - 签名方案：APK Signature Scheme v2 & v3 签名验证通过。

---

## 4. 结论与状态更新

- 设置独立子界面（常规设置、个性化、播放设置、适配器、下载、歌词、插件、关于、账号等）退出后直接回到设置抽屉根界面的问题已彻底解决；
- 插件配置页物理返回手势体验已优化闭环；
- `v1.4.0` 版本全部目标达成，代码已格式化，测试与 APK 验证全量通过。
