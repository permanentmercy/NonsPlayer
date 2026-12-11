# mobile-nav-pill v1.0.1 实施计划

## 问题背景

`v1.0.0` 版本中底部悬浮胶囊菜单栏采用了偏重的卡片底色（`--card` 82%）、深投影以及偏紫蓝的强调色（`--music-accent`），与 NonsPlayer 自身上方迷你播放条（`.glass-surface`：`--background` 72% 透明毛玻璃 + `8%` 前景边框 + 轻柔投影）和整体黑白极简质感不够协调。

## 改动方案

1. **对齐原生 `.glass-surface` 玻璃材质与黑白极简配色**（[android.css](../../../app/src/styles/android.css)、[glass.css](../../../app/src/styles/glass.css)）：
   - `.mobile-navigation` 材质参数与上方 `.persistent-playback-surface.glass-surface` 完全对齐：
     - `background: color-mix(in oklch, var(--background) 72%, transparent);`
     - `border: 1px solid color-mix(in oklch, var(--foreground) 8%, transparent);`
     - `box-shadow: 0 4px 16px rgb(0 0 0 / 10%);`
     - `-webkit-backdrop-filter: blur(24px); backdrop-filter: blur(24px);`
   - `.mobile-navigation-item` 未选中态使用 `var(--muted-foreground)`；选中态使用 `color: var(--foreground)` 与 `background: color-mix(in oklch, var(--foreground) 8%, transparent)`，浅色/深色模式下均与播放器整体融合。
   - `glass.css` 中关闭毛玻璃时与 `.glass-surface` 统一回退为 `var(--background)`。

2. **验证与重新打包**：
   - 运行 `node --test app/tests/mobile-*.test.mjs app/tests/music-nav-buttons.test.mjs`、`pnpm --dir app exec tsc --noEmit`、`pnpm --dir app format`。
   - 重新构建并校验 `release-packages/Nons-Android-arm64.apk`。
