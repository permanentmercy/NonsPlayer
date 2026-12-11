# 移动端左右子页面快速切换瞬时加载优化方案 (v1.0.1)

## 1. 根因分析

在 Android 端左右快速切换 3 个主标签子页面（`library` 音乐库、`discover` 发现、`local` 本地）时，出现短暂白屏/骨架屏闪现或封面迟迟不加载的问题，由以下 5 个叠加原因导致：

1. **`TabPager` `±1` 滑动挂载窗口延迟销毁/重建页面**：
   - `tab-pager.tsx` 原使用 `windowFor` 仅挂载当前页及相邻 ±1 页，停在首页（`library`）时第 3 页（`local`）未挂载；滑到第 3 页时第 1 页又被卸载。
   - 且 `mountedWindow` 仅在 `scrollend` 或 `120ms` 防抖后触发的 `commit()` 中更新，快速横滑到跨页时页面直到滚动彻底停稳后才开始挂载与请求数据。
2. **`TabRootSlot` 懒加载分包未预热**：
   - `tab-root-slot.tsx` 中的 `LocalPage`、`Discovery`、`MobileMusicLibrary` 均采用 `React.lazy`，首次挂载必须等待异步 chunk 下载解析，触发 `<Suspense>` 骨架屏。
3. **离屏横向分页内的 `Cover` 封面被双层延后加载**：
   - `cover.tsx` 使用 `IntersectionObserver({ rootMargin: '200px' })`（`root` 为 `null` 视口）。因为 `.tab-pager` 是 `overflow-x: auto`，相邻离屏 Tab 内的封面在视口裁剪下相交矩形为空（`isIntersecting: false`），导致滑到新页前封面完全不发起预加载；同时 `<img loading="lazy">` 叠加原生懒加载再次推迟离屏列解码。
4. **`.tab-pager-slot` 未强制提升为独立 GPU 合成层**：
   - `tab-pager.css` 中只有 `contain: layout paint;`，缺少 `transform: translateZ(0);`，快速甩动（fling）时易出现贴图光栅化跟不上。
5. **多余的重复提交与回调重建**：
   - `tab-pager.tsx` 的 `onScrollEnd` 未清除 `settleTimer`，导致 `scrollend` 与防抖定时器可能触发两次 `commit()`；`music-workspace.tsx` 中 `importMusic` 依赖 `view`，导致切页时 `renderTabRoot` 引用变化，引发多余渲染。

## 2. 修复方案

1. **`TabPager` 全量常驻挂载与防重入**：
   - 移除 `mountedWindow` 与 `windowFor` 卸载窗口，3 个 Tab 根页面始终保持挂载，快速跨页无需等待挂载与重拉。
   - `commit()` / `onScrollEnd()` 清理 `settleTimer` 避免双重提交，无 `scrollend` 的 WebView 回退防抖由 `120ms` 缩短至 `80ms`。
2. **并行预加载子页面分包与稳定引用**：
   - 在 `tab-root-slot.tsx` 抽出命名动态加载器并在 Android 初始化时一次性并行预加载 3 个主页面 chunk，并用 `memo` 包裹 `TabRootSlot`。
   - 在 `music-workspace.tsx` 中通过 `viewRef` 读取当前视图，移除 `importMusic` 对 `view` 的依赖，保持 `renderTabRoot` 引用稳定。
3. **以 `.tab-pager-slot` 作为横向分页封面观察根并异步解码**：
   - `cover.tsx` 在观察前查找最近的 `.tab-pager-slot` 作为 `IntersectionObserver` 的 `root`（`rootMargin: '200px'`），让相邻离屏页首屏封面提前就绪、首屏下方仍保持纵向懒加载；同时将 `<img loading="eager" decoding="async" />` 避免二次延后并把解码放到后台线程。
4. **提升 `.tab-pager-slot` 为独立 GPU 合成层**：
   - 在 `tab-pager.css` 的 `.tab-pager-slot` 补充 `transform: translateZ(0);`。

## 3. 验证要求

- 更新并扩展 `mobile-tab-pager.test.mjs` 与 `cover-source.test.mjs`。
- 执行 `pnpm --dir app test`、`pnpm --dir app build`、`pnpm --dir app format:check` 全部通过。
- 回写执行产物至 `public/mobile-render-perf/v1.0.1/result.md` 并更新 `public/plan.md`。
