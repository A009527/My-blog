// @ts-check
import { defineConfig } from 'astro/config';

// 可在构建时通过环境变量覆盖,方便部署到不同环境:
//   SITE_URL   站点完整地址,如 https://blog.example.com
//   BASE_PATH  子路径前缀,如 /My-blog/ ;部署在域名根目录时设为 /
const site = process.env.SITE_URL || 'https://a009527.github.io';
const base = process.env.BASE_PATH ?? '/My-blog/';

// https://astro.build
export default defineConfig({
  site,
  base,
  markdown: {
    shikiConfig: {
      theme: 'github-dark',
      wrap: true,
    },
  },
});
