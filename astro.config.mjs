// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

// https://astro.build/config
export default defineConfig({
  // 部署到 GitHub Pages 时请修改以下两项：
  // site  : 你的 GitHub Pages 地址，如 https://username.github.io
  // base  : 如果你的仓库名不是 <username>.github.io（比如是 my-blog），
  //         请设置为 '/' + 仓库名，例如 '/my-blog'；否则保持默认 '/' 即可。
  site: 'https://sangelege.github.io',
  base: '/',
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [rehypeKatex],
    }),
  },
  integrations: [sitemap()],
});
