// 站点全局配置 —— 修改这里即可定制整个博客
export const siteConfig = {
  // 站点名称（显示在导航栏和页脚）
  title: '我的个人博客',
  // 站点描述（用于 SEO / 分享卡片）
  description: '记录学习与成长 —— 学习笔记、项目作品与个人思考。',
  // 作者
  author: 'sangelege',
  // 作者简介（显示在首页和关于页）
  bio: '一名热爱学习与折腾的开发者，正在用代码探索世界。',
  // 头像路径（放在 public/ 下，如 /avatar.png），不想用可设为 null
  avatar: null,
  // 社交链接（可选，留空数组则不显示）
  socials: [
    { label: 'GitHub', href: 'https://github.com/sangelege' },
    { label: 'Email', href: 'mailto:sangelege@gmail.com' },
  ],
  // 页脚文案
  footerText: '© 2025 个人博客 · 用 Astro 构建',
} as const;
