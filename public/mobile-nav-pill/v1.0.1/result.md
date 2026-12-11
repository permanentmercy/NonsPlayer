# mobile-nav-pill v1.0.1 执行结果

## 改动摘要

1. **对齐原生 `.glass-surface` 材质**（[android.css](../../../app/src/styles/android.css)、[glass.css](../../../app/src/styles/glass.css)）
   - `.mobile-navigation` 改为与上方迷你播放条一致的材质配方：
     - `background: color-mix(in oklch, var(--background) 72%, transparent);`
     - `border: 1px solid color-mix(in oklch, var(--foreground) 8%, transparent);`
     - `box-shadow: 0 4px 16px rgb(0 0 0 / 10%);`
     - `-webkit-backdrop-filter: blur(24px); backdrop-filter: blur(24px);`
   - 关闭毛玻璃时（`:root[data-glass-effect='off']`）同步统一回退为 `var(--background)`。

2. **对齐黑白极简前景色体系**（[android.css](../../../app/src/styles/android.css)）
   - 未选中态使用 `var(--muted-foreground)`；
   - 选中态（`.is-selected` / `[aria-current='page']`）改用高对比度单色前景 `color: var(--foreground)` 搭配 `background: color-mix(in oklch, var(--foreground) 8%, transparent)` 内嵌微光胶囊，浅色/深色主题下皆与 NonsPlayer 整体视觉协调一致。

## 验证与产物

| 检查项                 | 命令                                                                                                            | 结果                |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------- |
| 移动端 + 导航按钮测试  | `node --test app/tests/mobile-*.test.mjs app/tests/music-nav-buttons.test.mjs`                                  | 115 / 115 通过      |
| TypeScript 检查        | `pnpm --dir app exec tsc --noEmit`                                                                              | 通过（exit code 0） |
| 代码格式化             | `pnpm --dir app format`                                                                                         | 通过（exit code 0） |
| Android APK 构建与校验 | `pnpm --dir app build:android` & `python scripts/verify-android-apk.py release-packages/Nons-Android-arm64.apk` | 通过                |

- **APK 产物**：`release-packages/Nons-Android-arm64.apk`
  - Size: `325489643` 字节
  - LastWriteTime: `2026-12-05 21:33:34`
  - SHA-256: `E6005B76E22FADAFE711D1C443BF35B68837DCA258A69AC540EBAE882219DE2D`
