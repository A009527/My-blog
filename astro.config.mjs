// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build
export default defineConfig({
  // GitHub Pages 项目仓库地址
  site: 'https://a009527.github.io',
  base: '/My-blog/',
  markdown: {
    shikiConfig: {
      theme: 'github-dark',
      wrap: true,
    },
  },
});
