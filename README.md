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

### 方式一:GitHub Pages(推荐,免费)

1. 在 GitHub 新建仓库,把本目录推上去(分支 `main`)
2. 仓库 → Settings → Pages → Source 选 **GitHub Actions**
3. 推送后自动构建发布,地址形如 `https://<用户名>.github.io/<仓库名>/`

> 若部署在子路径,把 `astro.config.mjs` 里的 `site` 改成完整地址,
> 并加 `base: '/<仓库名>/'`。

### 方式二:Netlify / Vercel

- Netlify:直接连仓库,构建命令 `pnpm build`,发布目录 `dist`
- Vercel:导入仓库,框架自动识别为 Astro

### 方式三:任意静态托管

`pnpm build` 后把 `dist/` 整个目录上传即可。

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
└── .github/workflows/deploy.yml
```
