# Tenet Blog

基于 **Next.js 16 + React 19 + Tailwind CSS 4** 的个人博客。内容直接存本地文件系统，通过密码鉴权在线编辑，发布即时生效，无需等待部署。

> 原项目：[2025-blog-public](https://github.com/YYsuni/2025-blog-public)

## 功能

- **博客** `/blog`：Markdown 写作（`/write`），代码高亮（Shiki）、KaTeX 公式、图片上传、分级标题自动生成目录
- **项目 / 分享 / 友链 / 关于**：`/projects`、`/share`、`/bloggers`、`/about`
- **图片** `/pictures`：相册展示、上传压缩
- **首页展示图片** `/config`：只修改 favicon、头像与首页 Art 图（其余站点配置已归档）
- **小工具**：`/snippets`、`/svgs`、`/image-toolbox`、`/music`、`/clock`、`/live2d` 等
- 暗色终端风格 UI：等宽字体、网格背景、自定义光标、页面 glitch 转场、悬浮导航栏
- 全站内容通过前端 UI 在线编辑，密码鉴权即改即生效

## 本地开发

```bash
pnpm install            # 需要 Node.js 18+（推荐用 corepack 启用 pnpm）
cp .env.example .env    # 编辑密码
pnpm run dev            # http://localhost:2025
```

## 部署（自有服务器）

```bash
# 1. 上传项目到服务器
# 2. 服务器上
cp .env.example .env    # 编辑 AUTH_PASSWORD 和 PORT
pnpm install
pnpm run build
pnpm run start          # 或使用宝塔面板 / PM2 守护进程
```

> 包管理器统一使用 pnpm（`pnpm-lock.yaml`）

> 不需要数据库，不需要 GitHub App，不需要等部署。发布即生效。

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `AUTH_PASSWORD` | `admin` | 后台操作密码 |
| `PORT` | `2025` | 服务端口 |

## 目录结构

```
src/
├── app/            # 路由页面
│   ├── (home)/     # 首页
│   ├── write/      # 文章编辑器
│   ├── blog/       # 博客列表与详情
│   ├── api/        # 后端 API（文件读写）
│   └── ...         # 其他页面
├── components/     # 全局组件
├── layout/         # 全局布局
├── hooks/          # 自定义 hooks
├── lib/            # 工具函数
├── config/         # 站点配置
└── styles/         # 全局样式与动画

archive/            # 已废弃模块的独立备份（不参与构建）
└── legacy-config-20261124/  # 旧 config 界面 + /api/site-content
```

## 已归档：旧 config 界面（2026-11-24）

`/config` 原本是一整套站点配置界面（文字、主题色、社交按钮、开关项），继承自本站的祖先项目 [2025-blog-public](https://github.com/YYsuni/2025-blog-public)，实际只使用过其中的“首页展示图片”。

现已：

- 首页入口 `config --open` 改为 `images --edit`，仍指向 `/config`
- `/config` 重建为轻量编辑器，只处理 favicon、头像、首页 Art 图
- 旧页面、旧组件、旧客户端保存逻辑与 `PUT /api/site-content` 整体移入 `archive/legacy-config-20261124/`，不参与构建
- 新增 `PUT /api/display-images`，只改写 `site-content.json` 的 `artImages` / `currentArtImageId`，其余字段原样保留

归档的逐文件清单、删除原因、已知路径 bug 与恢复步骤见：

- [`archive/legacy-config-20261124/MANIFEST.md`](archive/legacy-config-20261124/MANIFEST.md)

## License

MIT
