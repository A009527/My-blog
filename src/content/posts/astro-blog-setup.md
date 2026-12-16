---
title: 用 Astro 搭建静态博客
description: 从零开始用 Astro 搭一个纯静态技术笔记站,写 Markdown 就能发文章。
date: 2026-12-16
tags: [Astro, 建站]
draft: false
---

## 为什么选 Astro

Astro 的核心卖点是**默认零 JavaScript**——只有你显式声明的交互组件才会打包 JS,其余全部是静态 HTML。对博客这种以阅读为主的场景,页面几乎秒开。

## 初始化项目

```bash
pnpm create astro@latest my-blog
cd my-blog
pnpm install
```

选一个空白模板即可。项目结构大概是:

```
my-blog/
├── astro.config.mjs
├── package.json
└── src/
    ├── pages/
    └── content/
```

## 用 Content Collections 管理文章

Astro 5 用 `glob` loader 加载 Markdown 集合。在 `src/content/config.ts` 里定义:

```ts
import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
  }),
});

export const collections = { posts };
```

这样每篇文章顶部写上 frontmatter,类型和校验就都有了,写错了编辑器会直接报错。

## 首页列表

`getCollection` 拿到全部文章,按日期倒序渲染:

```astro
---
import { getCollection } from 'astro:content';
const posts = (await getCollection('posts', ({ data }) => !data.draft))
  .sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
---
```

`draft: true` 的文章自动被过滤,草稿不会发布。

## 本地预览与构建

```bash
pnpm dev      # 本地开发,热更新
pnpm build    # 输出静态文件到 dist/
pnpm preview  # 预览构建结果
```

`dist/` 目录就是完整的静态站点,丢到任何静态托管都能跑。

## 小结

Astro 把「博客」这件事做得很轻:Markdown 写内容、Content Collections 管元数据、零 JS 出页面。对技术笔记站来说够用且好维护。
