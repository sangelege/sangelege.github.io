---
title: '个人博客站点'
description: '基于 Astro 构建的静态博客，支持学习笔记与项目展示，通过 GitHub Actions 自动部署到 GitHub Pages。'
status: done
tech: ['Astro', 'TypeScript', 'CSS', 'GitHub Pages']
repo: 'https://github.com/yourname/your-blog-repo'
demo: 'https://yourname.github.io/'
order: 10
---

这是你正在看的这个项目本身。它展示了：

- 使用 **Astro 内容集合（Content Collections）** 管理文章与项目数据
- 静态站点生成，加载速度快，无 JavaScript 运行时开销
- 通过 GitHub Actions 推送到 `main` 分支后自动部署

## 使用说明

照葫芦画瓢，把下面这段 Frontmatter 复制到 `src/content/projects/` 下的新 `.md` 文件里即可添加新项目：

```yaml
---
title: '项目名称'
description: '一句话介绍这个项目'
status: done            # active | done | archived
tech: ['技术栈A', '技术栈B']
repo: 'https://github.com/you/project'
demo: 'https://demo.example.com'
order: 5                # 数字越大越靠前
---
```

**注意**：正文部分（`---` 之后）是可选的，只写 Frontmatter 也能正常展示。
