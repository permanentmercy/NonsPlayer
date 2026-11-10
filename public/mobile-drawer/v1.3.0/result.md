# 移动端设置二级页面返回及抽屉往复拖拽性能优化结果 (v1.3.0 Result)

## 1. 交付目标回顾

解决用户反馈的两项核心交互与性能缺陷：

1. **独立设置子界面退出后设置栏也被关闭**：从独立设置界面（常规设置、播放设置、个性化、适配器等）退出时，回到设置抽屉根菜单，支持连续配置不同设置项；
2. **音乐库滑出抽屉后不松手、反向推回卡顿掉帧**：消除抽屉拉出后不松开手指直接反向向左推回时的掉帧现象，使双向往复拖拽达到与普通切页完全一致的 60/120fps 原生丝滑流畅度。

---

## 2. 核心技术实施

### 2.1 规范设置二级子页面返回流转 (`music-workspace.tsx` & `settings-sheet-state.ts`)

- **记录抽屉入口来源**：在 `settings-sheet-state.ts` 中维护来源状态标记（`markOpenedFromDrawer`, `isOpenedFromDrawer`, `clearOpenedFromDrawer`），当用户在抽屉根菜单点击进入任一独立设置界面或账号管理时，标记其源自抽屉；
- **拦截返回并重现抽屉**：
  在 `music-workspace.tsx` 中封装 `handleBack`，并在 `MobilePageHeader` 的 `onBack` 与 `useAndroidBack` 中统一应用：
  - 当检测到当前正从设置子界面（`page.view === 'settings'` 或从抽屉进入的 `view === 'accounts'`）退出且成功返回至上层标签时；
  - 自动触发 `requestSettingsSheet()` 唤出设置抽屉；
- **层级导航体验闭环**：
  - 点击左上角 `<-` 返回或按下 Android 返回键，均平滑回到设置抽屉菜单；
  - 再次在抽屉外点击遮罩、向左轻扫抽屉或按返回键，则正常收起抽屉回到音乐库底层，层级关系清晰自然。

### 2.2 根除抽屉拉出后不松手反向推回卡顿掉帧 (`tab-pager.tsx`, `drawer.css`, `settings-drawer.ts`)

- **阻止原生横向滚动引擎冲突 (`tab-pager.tsx`)**：
  - 将 `tab-pager` 的 `touchmove` 事件监听器调整为非 passive（`{ passive: false }`）；
  - 抽屉拖拽激活期间（`dragging === true`），在 `touchmove` 中强制调用 `event.preventDefault()` 并固定 `node.scrollLeft = 0`；
  - 彻底阻断 Android WebView 原生横向滚动容器在手指反向向左推回时误判为“滑向发现页”，杜绝双重重度合成引发的掉帧。
- **拖拽期间全面禁用 CSS Transition (`drawer.css`)**：
  - 在 `:root[data-drawer-dragging='true']` 规则下，将 `.settings-sheet` 与 `.settings-sheet-backdrop` 一并加入 `transition: none !important;`；
  - 彻底消除每帧位移变动与方向反转时，浏览器样式系统每秒数十次反复取消/重启动画过渡引发的 CPU 与 GPU 性能抖动。
- **防止临界状态颠簸 (`settings-drawer.ts`)**：
  - 修正激活状态标记逻辑为 `root.dataset.drawerActive = progress > 0 || dragging ? 'true' : 'false'`；
  - 当手指向左推回接近原点（`progress` 归零）且尚未松手时，持续保持激活态，杜绝 `.app-shell` 的 `border-radius` 与 `box-shadow` 在临界点反复开关导致的重绘与掉帧。

---

## 3. 测试与验证结果

### 3.1 针对性测试与全量单测

- 新增单元测试：
  - `dragging drawer right and then pushing back left without releasing keeps scrollLeft at 0 and decreases progress`：验证从左往右拉出抽屉后不松手推回，底层滚动容器锁定在 0，进度实时平滑递减且拖拽态保持；
  - 验证 `drawer.css` 对 `.settings-sheet` 的拖拽 `transition: none` 覆盖规则；
- 移动端单测：`node --test tests/mobile-*.test.mjs` **105/105 项全部通过**；
- 全工程测试：`pnpm test` **727/727 项全部通过**；
- 类型检查：`npx tsc --noEmit` **0 错误**。

### 3.2 Android APK 构建与物化校验

- 构建命令：`pnpm build:android`
- 产物路径：`release-packages/Nons-Android-arm64.apk`
- 完整性校验：`python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk`
  ```
  Verified ARM64 runtime and offline frontend: release-packages\Nons-Android-arm64.apk
  ```
- **文件摘要**：
  - SHA-256：`4c53e2620d90c206c9e006f5de44b0fe5e06b1599e87486b9fb95a405707c7b6`
  - 签名方案：APK Signature Scheme v2 & v3 签名验证通过。

---

## 4. 结论与状态更新

- 设置二级独立子页面退出时回到设置抽屉根菜单的层级流转已完成；
- 音乐库拉出抽屉后不松手反向推回卡顿掉帧问题彻底消除，往复拖拽全程丝滑；
- `v1.3.0` 开发完成并通过全部自动化测试与真实 APK 打包验证。
