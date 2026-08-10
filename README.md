# 个人博客

基于 [Astro](https://astro.build) 构建的个人博客，展示**学习笔记**、**项目作品**与**个人简介**，通过 GitHub Actions 自动部署到 **GitHub Pages**。

## 快速开始

```bash
npm install
npm run dev        # 本地开发，默认 http://localhost:4321
npm run build      # 构建到 dist/
npm run preview    # 本地预览构建产物
npm run check      # 类型检查
```

## 写文章 / 加项目

全部内容都是 Markdown，放在 `src/content/` 下：

| 内容 | 目录 | Frontmatter 字段 |
| --- | --- | --- |
| 学习笔记 | `src/content/blog/*.md` | `title` `description` `pubDate` `tags[]` `draft` |
| 项目 | `src/content/projects/*.md` | `title` `description` `status` `tech[]` `repo` `demo` `order` |

在 `src/content/blog/` 新建一个 `.md` 文件即可发布新文章（参考已有的 `hello-world.md` 示例）。

## 个性化配置

所有站点信息集中在 **`src/site.config.ts`**：站点名、作者、简介、头像、社交链接、页脚文案。

样式与配色在 **`src/styles/global.css`**（CSS 变量），支持深色模式（跟随系统）。

## 部署到 GitHub Pages

1. 把项目推送到 GitHub 仓库（如 `yourname/my-blog`）：

   ```bash
   git init
   git add .
   git commit -m "init blog"
   git branch -M main
   git remote add origin https://github.com/yourname/my-blog.git
   git push -u origin main
   ```

2. 修改 `astro.config.mjs`：
   - `site`：改为 `https://yourname.github.io`
   - `base`：如果仓库名**不是** `<username>.github.io`，改为 `/<仓库名>`（如 `/my-blog`）；否则保持 `/`。

3. 在 GitHub 仓库 **Settings → Pages** 中，将 **Source** 选为 **GitHub Actions**。

之后每次 push 到 `main` 分支，GitHub Actions 会自动构建并部署。

## 项目结构

```
├── .github/workflows/deploy.yml  # GitHub Pages 自动部署
├── public/                       # 静态资源（favicon 等）
├── src/
│   ├── components/               # Header / 卡片等组件
│   ├── content/                  # Markdown 内容（blog 文章 + projects 项目）
│   ├── content.config.ts         # 内容集合定义（schema）
│   ├── layouts/                  # 页面布局
│   ├── pages/                    # 页面路由（首页/笔记/项目/关于/404/RSS）
│   ├── site.config.ts            # ⭐ 站点个性化配置
│   └── styles/global.css         # 全局样式（CSS 变量 + 深色模式）
└── astro.config.mjs              # Astro 配置（site / base）
```
