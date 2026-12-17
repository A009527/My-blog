# 🌊 深蓝手记 · 蓝色海洋主题个人博客系统

一套完整可运行、带真实后台管理的全栈博客系统。深海蓝 + 湖蓝 + 青色微光，玻璃拟态卡片流，双层蓝色主题，点击烟花、鼠标光晕、漂浮气泡与海雪背景，原生 Canvas 绘制，无任何外部 CDN / 在线字体 / 在线图片依赖。

## 一、运行方式

要求 **Node.js ≥ 22.5**（使用内置 `node:sqlite`，无需原生编译）。

```bash
cd blue-ocean-blog
npm install
ADMIN_PASSWORD=你的密码 npm start
```

- 前台：<http://localhost:3000/>
- 后台：<http://localhost:3000/admin>
- 可通过 `PORT=8080` 修改端口

> 若不设置 `ADMIN_PASSWORD`，系统会在启动时生成一个随机临时密码并打印在控制台（不写死在源码中）。生产环境务必通过环境变量设置固定密码。

## 二、目录结构

```
blue-ocean-blog/
├── server.js                 主入口：Express、静态资源、上传接口
├── lib/
│   ├── db.js                 SQLite 建表、默认设置、示例文章、所有 DAO
│   ├── auth.js               会话鉴权、密码校验、Cookie
│   ├── markdown.js           Markdown 渲染（代码块/表格/引用，全程转义）
│   └── sanitize.js           XSS 转义、URL 白名单、slug、标签清洗
├── routes/
│   ├── public.js             前台公开 API
│   └── admin.js              后台管理 API
├── public/
│   ├── index.html            前台页面（Hash 路由 SPA）
│   ├── admin.html            后台页面
│   ├── css/tokens.css        设计令牌 · 双主题（前台后台共用）
│   ├── css/main.css          前台样式 + 响应式
│   ├── css/admin.css         后台样式 + 响应式
│   ├── js/ocean-bg.js        海洋背景动画（光柱/气泡/海雪/波浪）
│   ├── js/effects.js         点击烟花 / 鼠标光晕 / 点击涟漪
│   ├── js/app.js             前台应用逻辑
│   ├── js/admin.js           后台应用逻辑
│   ├── assets/               内置 SVG 图形（舷窗、日落、占位、favicon）
│   └── uploads/              上传的图片 / GIF（运行时生成）
└── data/blog.db              SQLite 数据库（首次启动自动创建并写入示例数据）
```

## 三、常用修改位置

| 需求 | 位置 |
|---|---|
| 添加 / 编辑文章 | 后台 `/admin` →「写文章」或「文章管理」 |
| 修改个人介绍 | 后台 →「站点设置」→ 个人介绍 |
| 修改博客名 / 标语 / 起始时间 | 后台 →「站点设置」→ 站点信息 |
| 开关烟花 / 悬浮特效 / 背景强度 | 后台 →「站点设置」→ 特效开关 |
| 修改配色变量 | `public/css/tokens.css`（`--ocean-*` / `--accent` 等，两套主题） |
| 修改运行时间计算基准 | 后台站点设置的 `siteStartTime`，或 `lib/db.js` 的 `DEFAULT_SETTINGS.site.siteStartTime` |
| 修改示例文章 | `lib/db.js` 顶部的 `samples` 数组（仅首次启动写入；之后在后台编辑） |

## 四、功能一览

**前台**：Hero 舷窗首屏、文章卡片流、搜索 / 分类筛选 / 分页、文章详情（目录结构 / 代码块复制 / 上篇下篇）、个人介绍页、实时运行时间（Asia/Shanghai 日历差值，每秒自增、后台可暂停校正）、阅读进度条、主题切换、返回顶部。

**后台**：会话登录（密码来自环境变量、错误提示、过期跳转、退出）、仪表盘、站点设置、媒体库（PNG/JPG/WebP/GIF 上传、安全重命名、10MB 限制）、分类/标签管理（含引用数提示与防孤立）、JSON 备份导入导出、文章 CRUD / 批量操作 / 置顶 / 发布下架、Markdown + 实时预览编辑器（工具栏 / Emoji / GIF / 代码块语言选择 / 5 秒自动保存 / 桌面手机预览切换 / 未保存提醒）。

**交互与无障碍**：点击烟花（节流、DPR 自适应、移动端降量、隐藏页暂停、可开关）、鼠标光晕、克制的 hover 反馈、移动端点击涟漪替代默认高亮、`::selection` 自定义、保留键盘 `:focus-visible` 焦点、正文与代码可选中复制、尊重 `prefers-reduced-motion`、桌面/平板/手机三档响应式（后台表格在手机转卡片）。

## 五、安全说明

- 所有用户内容经 HTML 转义与白名单过滤；代码块内容仅转义展示，绝不执行。
- 链接协议白名单，拦截 `javascript:` 等危险协议。
- 上传文件校验 MIME、限制大小、随机重命名；图片不解析为 HTML。
- 后台接口全部校验会话 Cookie；密码用 `timingSafeEqual` 常量时间比较。
- 数据全部持久化到 SQLite 与本地文件，刷新 / 重启后保留。

## 六、技术栈

Node.js 22 内置 `node:sqlite` + Express 4 + 原生 HTML/CSS/JavaScript。仅 `express`、`cookie-parser` 两个运行时依赖。
