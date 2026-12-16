# 技术笔记博客

用 [Astro](https://astro.build) 搭建的静态技术笔记站,纯 HTML 输出、零前端框架、加载快。

## 本地开发

```bash
pnpm install
pnpm dev        # http://localhost:4321
```

## 写文章

在 `src/content/posts/` 下新建 `.md` 文件,顶部写 frontmatter:

```markdown
---
title: 文章标题
description: 一句话简介
date: 2026-12-16
tags: [Git, 工具]
draft: false
---

正文……
```

- `draft: true` 的文章不会发布
- `tags` 会自动生成标签页

## 构建

```bash
pnpm build      # 输出到 dist/
pnpm preview    # 预览构建结果
```

## 部署

### 方式零:一键部署到自己的服务器(推荐)

项目自带 `deploy.sh`,一条命令完成「构建 → 备份旧版 → rsync 上传 → 校验」。

```bash
cp deploy.env.example deploy.env   # 首次:填服务器信息
vim deploy.env                     # 改 DEPLOY_HOST / DEPLOY_PATH 等
./deploy.sh                        # 一键部署
./deploy.sh --dry-run              # 先演练,不真正上传
```

`deploy.env` 关键项:

| 变量 | 说明 | 示例 |
| --- | --- | --- |
| `DEPLOY_HOST` | 服务器 IP/域名(必填) | `1.2.3.4` |
| `DEPLOY_USER` | SSH 用户 | `root` |
| `DEPLOY_PORT` | SSH 端口 | `22` |
| `DEPLOY_PATH` | 服务器部署目录 | `/var/www/blog` |
| `DEPLOY_KEY` | SSH 私钥路径(可选) | `/root/.ssh/id_ed25519` |
| `SITE_URL` | 站点地址 | `https://blog.example.com` |
| `BASE_PATH` | 根目录用 `/`,子目录用 `/blog/` | `/` |

> 首次使用需在服务器装好 nginx(或任意静态服务器)并指向 `DEPLOY_PATH`。
> 参考 `nginx.conf.example`。

### 方式一:GitHub Pages(免费,已有部署)

1. 在 GitHub 新建仓库,把本目录推上去(分支 `main`)
2. 仓库 → Settings → Pages → Source 选 **Deploy from a branch**,分支选 `gh-pages`
3. 构建产物推到 `gh-pages` 分支即发布,地址形如 `https://<用户名>.github.io/<仓库名>/`

> 若部署在子路径,把 `astro.config.mjs` 里的 `site` 改成完整地址,
> 并加 `base: '/<仓库名>/'`。

### 方式二:Netlify / Vercel

- Netlify:直接连仓库,构建命令 `pnpm build`,发布目录 `dist`
- Vercel:导入仓库,框架自动识别为 Astro

### 方式三:任意静态托管

`pnpm build` 后把 `dist/` 整个目录上传即可。

> 注意:GitHub Pages 会跑 Jekyll 并忽略 `_astro` 等下划线目录,
> 用分支部署时务必在产物根目录放一个空的 `.nojekyll` 文件(本项目 `public/.nojekyll` 已处理)。

## 目录结构

```
tech-blog/
├── astro.config.mjs
├── src/
│   ├── content/
│   │   ├── config.ts        # 集合与 schema 定义
│   │   └── posts/           # Markdown 文章
│   ├── layouts/Layout.astro # 页面骨架
│   ├── pages/
│   │   ├── index.astro      # 首页列表
│   │   ├── about.astro      # 关于页
│   │   ├── posts/[slug].astro
│   │   └── tags/            # 标签页
│   └── styles/global.css
├── public/robots.txt
├── deploy.sh                # 一键部署脚本
├── deploy.env.example       # 部署配置示例
├── nginx.conf.example       # nginx 配置示例
└── .github/workflows/deploy.yml
```
