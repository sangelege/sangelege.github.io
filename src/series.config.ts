// 专栏元信息配置 —— 在博客中新增专栏时在这里登记
export interface SeriesMeta {
  title: string;
  description: string;
  // 排序，数字越小越靠前
  order: number;
}

export const seriesConfig: Record<string, SeriesMeta> = {
  'zero-to-hero': {
    title: 'Zero to Hero 神经网络学习笔记',
    description:
      '跟随 Karpathy 的《Neural Networks: Zero to Hero》系列课程，从零手写一个微型自动微分引擎（micrograd），再到构建字符级语言模型（makemore），完整记录每一行代码背后的数学原理。',
    order: 1,
  },
};

export function getSeriesMeta(name: string): SeriesMeta | undefined {
  return seriesConfig[name];
}
