# 移动端左右子页面快速切换瞬时加载产物报告 (v1.0.1)

## 1. 修复内容与改造细节

1. **`TabPager` 全量常驻保活与防重入（[tab-pager.tsx](../../../app/src/features/mobile/tab-pager.tsx)）**
   - 移除 `mountedWindow` 状态与 `windowFor` `±1` 卸载窗口，所有支持的 Tab 根页面（`library`、`discover`、`local`）保持常驻挂载，快速连续跨页滑动不再等待重新挂载与首次数据请求。
   - 在 `commit()` 中统一清理 `settleTimer`，消除 `scrollend` 与回退定时器双重触发 `commit()` 的问题；无 `scrollend` 事件的 WebView 回退防抖由 `120ms` 缩短为 `80ms`。

2. **并行预热子页面 Chunk 与稳定回调引用（[tab-root-slot.tsx](../../../app/src/features/mobile/tab-root-slot.tsx)、[music-workspace.tsx](../../../app/src/features/workspace/music-workspace.tsx)）**
   - 在 `tab-root-slot.tsx` 提取命名动态加载器（`loadLocalPage`、`loadDiscovery`、`loadMobileMusicLibrary`、`loadMusicLibrary`），并在 Android 端通过 `preloadMobileTabRoots()` 在首次挂载时一次性并行预加载 3 个主页面 chunk，消除切页触发 `<Suspense>` 骨架屏等待。
   - 使用 `memo` 包裹 `TabRootSlot`，并在 `music-workspace.tsx` 中用 `viewRef` 替代 `importMusic` 对 `view` 的依赖，确保 `renderTabRoot` 引用在切页期间保持稳定，避免兄弟页不必要重渲染。

3. **解决离屏横向分页内的封面延迟加载（[cover.tsx](../../../app/src/components/music/cover.tsx)）**
   - `IntersectionObserver` 通过 `host.current.closest?.('.tab-pager-slot') ?? null` 自动以所在分页槽位 `.tab-pager-slot` 为观察根（`rootMargin: '200px'`）。离屏 Tab 内的首屏封面在挂载后立即命中槽位可视区并提前开始预加载，首屏下方的长列表封面仍维持纵向按需加载。
   - 将受 `IntersectionObserver` 控管的 `<img ...>` 改为 `loading="eager"` 与 `decoding="async"`，消除 Chromium 对横向离屏列的二次懒加载推迟，并将图像解码移至后台异步执行。

4. **GPU 合成层提升（[tab-pager.css](../../../app/src/styles/tab-pager.css)）**
   - 为 `:root[data-platform='android'] .tab-pager-slot` 添加 `transform: translateZ(0);`，配合 `contain: layout paint;`，使各标签页槽位各自持有独立合成层，减少快速横滑甩动时的白块与重光栅化。

## 2. 测试与构建验证

- **单元测试适配与新增**：
  - [mobile-tab-pager.test.mjs](../../../app/tests/mobile-tab-pager.test.mjs)：验证 3 个 Tab 全量常驻挂载、各槽位作用域隔离，以及 `scroll` + `scrollend` 清除回退定时器仅提交一次导航。
  - [cover-source.test.mjs](../../../app/tests/cover-source.test.mjs)：验证位于 `.tab-pager-slot` 内的 `Cover` 将 `IntersectionObserver` 的 `root` 绑定到所属槽位并输出 `loading="eager"` 与 `decoding="async"`。
- **执行校验**：
  - `pnpm --dir app test`：**通过**（`tests 736`，`pass 736`，`fail 0`）。
  - `pnpm --dir app build`：**通过**（`tsc && vite build` 零错误完成）。
  - `pnpm --dir app format:check`：通过 Prettier 与 `cargo fmt --check`。

## 3. Android ARM64 APK 打包与校验产物

- **构建命令**：`pnpm --dir app build:android`
- **发布归档路径**：`release-packages/Nons-Android-arm64.apk`
- **其他产物位置**：
  - Gradle 输出：`app/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk`
  - 本地归档：`.local/android/Nons-1.12.5-android-arm64-debug.apk`
- **产物规格**：
  - 文件大小：`168,049,162` 字节（~160.26 MB）
  - 更新时间：`2026/11/26 21:58:39`
  - SHA-256：`F9D5AA587B29872710965E2E0E794CDAEEC0CE447C0D2C352FD4A8A27A1092AF`
- **校验结果**：
  - `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk` -> `Verified ARM64 runtime and offline frontend`（v2 & v3 签名及 16KB 对齐校验通过）。
