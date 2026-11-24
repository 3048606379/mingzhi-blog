# 旧 config 界面归档

- **归档日期**：2026-11-24
- **归档时基线 commit**：`691bd28`（`content(about): use By Next.js as subtitle`）
- **归档原因**：该 config 界面继承自本站的“祖先项目”（`2025-blog-public`），实际使用中只用它改过首页展示图片；文字 / 主题色 / 社交按钮 / 开关项等从未使用，且对应的写入接口存在路径 bug（见下）。现将其整体移出运行时代码，仅保留首页展示图片编辑器。
- **归档方式**：原文件用 `git mv` 原样移动到本目录，保留 git 历史；`tsconfig.json` 已把 `archive` 加入 `exclude`，这些文件不参与类型检查与构建。

## 目录内容

| 归档路径 | 原路径 | 说明 |
|---|---|---|
| `src/app/config/page.tsx` | `src/app/config/page.tsx` | 旧 config 整页：`网站设置` + `色彩配置` 两个 tab，含保存 / 预览 / 取消 / 登录逻辑 |
| `src/app/(home)/config-dialog/color-config.tsx` | 同左 | 主题色 / 背景色配置面板 |
| `src/app/(home)/config-dialog/site-settings/index.tsx` | 同左 | 网站设置容器，拼装下方各区块 |
| `src/app/(home)/config-dialog/site-settings/site-meta-form.tsx` | 同左 | 站点标题 / 描述 / 用户名 |
| `src/app/(home)/config-dialog/site-settings/social-buttons-section.tsx` | 同左 | 社交按钮增删改与图标上传 |
| `src/app/(home)/config-dialog/site-settings/art-images-section.tsx` | 同左 | 首页 Art 图管理（新页面已重写，见下） |
| `src/app/(home)/config-dialog/site-settings/favicon-avatar-upload.tsx` | 同左 | favicon / 头像上传（新页面已重写，见下） |
| `src/app/(home)/config-dialog/site-settings/section-header.tsx` | 同左 | 终端风小标题 |
| `src/app/(home)/config-dialog/site-settings/types.ts` | 同左 | `FileItem` / 各 Upload 类型 |
| `src/app/(home)/services/push-site-content.ts` | 同左 | 旧客户端保存逻辑，向 `/api/site-content` 提交整包配置 |
| `src/app/api/site-content/route.ts` | 同左 | 旧写入接口：favicon / 头像 / Art 图 / 背景图 / 社交图标 + 整份 `site-content.json` / `card-styles.json` |
| `src/app/(home)/legacy/write-buttons.tsx` | `src/app/(home)/write-buttons.tsx` | 未被任何文件引用的旧入口组件，其中 `...` 按钮原本跳 `/config` |

## 删除的接口与行为

`PUT /api/site-content` 已删除。它原本可以写入：

- `public/favicon.png`
- `public/images/avatar.png`
- `public/images/art/*`、`public/images/background/*`、`public/images/social-buttons/*`
- `public/data/site/site-content.json` 全量字段
- `public/data/site/card-styles.json`

**已知 bug（本次未原样保留）**：`src/lib/server-data.ts` 的 `writeBase64File` 会在最前面拼 `public/data`，而旧接口传入的是绝对路径，导致：

- favicon 实际写到 `public/data/www/wwwroot/mingzhi-blog/public/favicon.png`
- 头像写到 `public/data/images/avatar.png`（页面读的却是 `/images/avatar.png`）
- Art 图 / 背景图 / 社交图标同样落到 `public/data/www/...`

所以归档前，后台更换这些图片刷新后并不会真正生效。归档目录里的 `site-content/route.ts` 保留了该 bug 的历史原貌，**不要直接恢复后使用**，恢复前请先修 `writeBase64File` 的路径拼接。

## 替代实现

| 旧 | 新 |
|---|---|
| `PUT /api/site-content` | `PUT /api/display-images`（`src/app/api/display-images/route.ts`） |
| `push-site-content.ts` | `src/app/config/services/push-display-images.ts` |
| 旧 `/config` 整页 | 新 `/config`：仅 favicon / 头像 / 首页 Art 图（`src/app/config/page.tsx`） |
| `public/favicon.png` | `public/data/images/favicon`，经 `/api/display-images/favicon` 运行时读取，`no-cache` |
| `public/images/avatar.png` | `public/data/images/avatar`，经 `/api/display-images/avatar` 读取，同样 `no-cache` |
| `public/images/art/<hash>` | 新图写入 `public/data/images/art/<hash>.<ext>`；旧图仍从 `/images/art/*` 正常读取 |

新接口只改写 `site-content.json` 的 `artImages` 与 `currentArtImageId`，其余字段（`meta` / `theme` / `socialButtons` / 各类开关）原样保留。`card-styles.json` 不再由任何接口写入。

## 如何恢复

1. 把本目录下 `src/` 里的文件按原路径移回：

   ```bash
   cd archive/legacy-config-20261124
   cp -r src/. ../../src/
   ```

2. 恢复 `tsconfig.json` 中 `exclude` 的 `archive` 项（如果不再需要归档目录）。
3. 删除或改名 `src/app/config/page.tsx`、`src/app/config/services/`、`src/app/api/display-images/`，避免与旧页面冲突。
4. 先修 `src/lib/server-data.ts` 的 `writeBase64File`（见上），否则图片仍会写错目录。
5. `pnpm build` 后重启 `next start`。

> 注意：恢复旧 config 会重新暴露 `/api/site-content` 的全量写入能力，包括修改主题与 `card-styles.json`。只在确实需要时恢复。
