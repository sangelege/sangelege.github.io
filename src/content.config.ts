import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

// ============ 学习笔记 / 文章 ============
const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string().default(''),
    // 发布日期，如 2025-01-01
    pubDate: z.coerce.date(),
    // 最后更新日期（可选）
    updatedDate: z.coerce.date().optional(),
    // 标签，如 ['JavaScript', '算法']
    tags: z.array(z.string()).default([]),
    // 所属专栏（可选），如 'zero-to-hero'
    series: z.string().optional(),
    // 在专栏内的顺序（可选），数字越小越靠前
    seriesOrder: z.number().optional(),
    // 是否草稿（草稿不会出现在列表中）
    draft: z.boolean().default(false),
  }),
});

// ============ 项目展示 ============
const projects = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    description: z.string().default(''),
    // 项目状态：进行中 / 已完成 / 已归档
    status: z.enum(['active', 'done', 'archived']).default('done'),
    // 使用到的技术栈
    tech: z.array(z.string()).default([]),
    // 项目链接（可选）
    repo: z.url().optional(),
    demo: z.url().optional(),
    // 排序权重，越大越靠前
    order: z.number().default(0),
  }),
});

export const collections = { blog, projects };
