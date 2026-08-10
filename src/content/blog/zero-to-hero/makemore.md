---
title: 'Zero to Hero 02：构建字符级语言模型 makemore'
description: '构建一个字符级语言模型（makemore）：从二元语言模型计数统计，到用神经网络学习字符概率分布，生成新名字。'
pubDate: 2026-08-10
tags: ['深度学习', 'Python', '语言模型', 'makemore', 'PyTorch']
series: 'zero-to-hero'
seriesOrder: 2
---

# 构建 Makemore

[视频](https://www.youtube.com/watch?v=PaCmpygFfXo)<br>
[代码仓库](https://github.com/karpathy/makemore)<br>
[Eureka Labs Discord](https://discord.com/invite/3zy8kqD9Cp)



## 目录

- [目标](#Goal)
- [二元语言模型](#The-Bigram-Language-Model)
    - [可视化二元模型](#Visualizing-the-Bigram-Model)
    - [处理不可能组合](#Addressing-Impossibilities)
    - [构建概率分布](#Building-Probability-Distributions)
    - [从概率分布中采样](#Sampling-from-Probability-Distributions)
    - [生成名称的质量](#Quality-of-Generated-Names)
    - [模型平滑](#Model-Smoothing)
- [神经网络方法：同样的问题，不同的解法](#Neural-Network-Approach---Same-Problem,-Different-Solution)
    - [把数据喂给网络](#Feeding-the-Network)
    - [重新得到概率分布](#Regaining-Normal-Distributions)
    - [回顾](#Recap)
    - [优化](#Optimization)
    - [反向传播](#Backward-Pass)
- [总结](#Summary)

## 目标
复现makemore
makemore 接收一个文本输入(比如，随附的names.txt)
文本文件的每一行都视为一个“训练样本”
Makemore 随后学习生成与文件中样本相似的新样本。

在内部，makemore 是一个**字符级语言模型**。<br>
给定一个不完整的序列，makemore 会尝试学习预测下一个字符。

> 对我们来说关键的是，makemore 是一个用*现代方式*实现的字符级语言模型。

**我们的目标是理解 makemore 的工作原理。**<br>
为此，我们将从零开始完整地构建 makemore。


```python
import torch
import torch.nn.functional as F
import matplotlib.pyplot as plt
%matplotlib inline

device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu") # Use GPU if available (way faster calculations with PyTorch)
```

**我们首先需要读取并准备数据。**<br>
为此，我们可以读取文本文件，并创建一个列表，其中每个元素是文件中的一行（在我们这里就是一个名字）。<br>
在我们的场景中，每一行恰好是一个单词（一个名字），所以这个列表称为 `words`。<br>
有了 `words` 列表后，我们可以做一些基础的数据分析，例如查看名字的数量、列表中最短和最长的名字等。



```python
words = open ('../names.txt').read().splitlines()

```


```python
print ("first 10 names:\t",words[:10])
print("Dataset size:\t", len(words))    # Amount of words in dataset
print("Shortest name:\t", min(len(w) for w in words))   # Smallest word in dataset
print("Longest name:\t", max(len(w) for w in words))    # Longest word in dataset
```

    first 10 names:	 ['emma', 'olivia', 'ava', 'isabella', 'sophia', 'charlotte', 'mia', 'amelia', 'harper', 'evelyn']
    Dataset size:	 32033
    Shortest name:	 2
    Longest name:	 15
    

在**字符级方法**中，`names.txt` 的每个名字都可以解释为一个序列<br>
每个序列包括（字母，数字，空格，标点·····）的排列以及序列长度构成<br>
换句话说，**每个名字是由特定位置的特定字符组成的特定长度的字符序列**

## 二元语言模型

二元（Bigram）语言建模方法每次只处理**恰好两个**相邻字符，以预测序列中的下一个字符。<br>
这种方法只根据*前一个*字符来决定*下一个*字符，实际上忽略了样本中可能存在的其他序列上下文。

**二元方法是入门语言建模的好起点。**

要为给定名字生成二元组，可以把名字切成相邻字符组成的对。<br>
例如，名字 `'emma'` 会被切成 `'em'`、`'mm'`、`'ma'` 这些二元组，就像下面这样：


```python
for w in words[:1]:
    chs = ['<S>'] +list(w) +['<E>']
    for ch1,ch2 in zip (chs, chs[1:]):
        print (ch1,ch2)
```

    <S> e
    e m
    m m
    m a
    a <E>
    

**请注意，我们加入了“特殊字符” `<S>` 和 `<E>`**，用来明确表示名字/序列的开始和结束。<br>
对于名字 `emma`，我们的代码现在会生成二元组 `<S>e, em, mm, ma, a<E>`。

加入“特殊字符”后，每个名字都会产生额外的字符二元组。<br>
模型现在可以学到：`e` 后面很可能跟着 `m`，`a` 很可能结束一个名字，等等。<br>
但这还帮不上太大忙。我们需要以某种方式量化这些二元组，才能基于它们做预测。

从 `names.txt` 中统计“哪个字符跟在哪个字符后面”的最简单方法，就是统计所有*可能的*二元组合出现的次数。<br>
**为此我们会使用一个字典：**


```python
b = {} #计数二元词对

for w in words :
    chs =['<S>'] + list(w) + ['<E>']
    for ch1, ch2 in zip(chs,chs[1:]):
        bigram = (ch1,ch2)  #bigram是词对，是一个形式为(ch1, ch2)的元组
        b[bigram]=b.get(bigram, 0) + 1 
```


```python
# b.items() 返回如下元组: (<'S>', a), 34)
# sorted() 默认是按元组进行排序的，而不是按元组中的数值进行排序
# 若需按数值排序：使用 lambda 函数将排序键替换为负值（即数值本身），这样就能按数值从高到低进行排序了
sorted(b.items(), key = lambda keyvalue: -keyvalue[1])
```




    [(('n', '<E>'), 6763),
     (('a', '<E>'), 6640),
     (('a', 'n'), 5438),
     ... 共 626 行（完整统计见 notebook）...]



在 `names.txt` 中最常出现的组合是 `(('n', '<E>'), 6763)`。<br>
<br>
看完上面的结果，把这份信息保存在二维数组中，似乎比保存在字典里更方便、更容易理解。<br>
之所以可以这样做，是因为字符集是固定的，而且规模相对较小。<br>
使用二维数组表示后，我们可以更方便地访问任意二元组的出现次数，同时保持统一的结构。<br>
此外，二元组统计结果也会更容易可视化，计算上也更高效。

我们构建二维数组/矩阵时，应该让**行代表第一个字符**，**列代表第二个字符**。<br>
每个格子保存这两个字符组成的二元组出现的次数。

我们有 $26$ 个字母和 $2$ 个特殊字符，因此需要构建一个 $28\times 28$ 的数组：


```python
N= torch.zeros((28,28), dtype = torch.int32)   #需要指定类型，否则默认为 torch.float32
#问题： 我们现在只有字符（字母），但是访问矩阵 N 需要用整数坐标
#所以要建立字符到整数的映射
chars = sorted(list(set(''.join(words)))) #set 会删除重复字母。

#创建一个映射字典，将字母s映射到整数i上。
#string to integer
stoi = {s:i for i, s in enumerate(chars)}
stoi['<S>'] = 26
stoi['<E>'] = 27

#遍历每个单词
for w in words:
    chs =  ['<S>'] + list(w) + ['<E>']
    for ch1, ch2 in zip(chs, chs[1:]):               #zip生成相邻字符对
        ix1 = stoi[ch1]   #字符转换成数字
        ix2 = stoi[ch2]   
        N[ix1, ix2] += 1  #更新矩阵，矩阵对应位置加1。

```

如果直接用数字来查看新创建的 `N`，看起来会是一团乱麻。<br>
让我们改用 matplotlib 来展示：


```python
plt.imshow(N);
```


    
![png](makemore_files/makemore_16_0.png)
    


**嗯，这仍然看不出太多信息。**<br>
我们可以做一个漂亮得多的可视化，更清楚地看到并理解 `N` 内部的情况。


```python
itos = {i:s for s, i in stoi.items()} # Basically reversing stoi element order

plt.figure(figsize=(16, 16))
plt.imshow(N, cmap='Blues') # Heatmap basically
for i in range(N.shape[0]):
    for j in range(N.shape[1]):
        chstr = itos[i] + itos[j] # Add text for heat tiles
        plt.text(j, i, chstr, ha="center", va="bottom", color="gray")
        plt.text(j, i, N[i,j].item(), ha="center", va="top", color="gray")
plt.axis('off');
```


    
![png](makemore_files/makemore_18_0.png)
    


如果你渲染上图，会看到有一行和一列会给“特殊字符” `<S>` 和 `<E>` 带来麻烦。<br>
有一列用来统计 `(a, <S>)` 这类组合（倒数第二列），还有一行用来统计 `(<E>, a)` 这类组合（最后一行）。<br>
**这些是不可能出现的组合。**字母永远不会出现在 `<S>` 之前，也永远不会出现在 `<E>` 之后。

> 这相当糟糕。**把不可能的组合纳入统计会扭曲数据。**<br>我们应该修正生成二元组的方式。<br>可以把特殊字符 `<S>` 和 `<E>` 替换成同一个特殊字符 `.`。



```python
N = torch.zeros((27, 27), dtype=torch.int32) # 28x28 -> 27x27

chars = sorted(list(set(''.join(words))))
stoi = {s:i+1 for i,s in enumerate(chars)}
stoi['.'] = 0 # Our single special character now injected at position zero for better looks
itos = {i:s for s,i in stoi.items()}

# Copied from above
for w in words:
    chs = ['.'] + list(w) + ['.']
    for ch1, ch2 in zip(chs, chs[1:]): # Neat two-char 'sliding-window'
        ix1 = stoi[ch1]
        ix2 = stoi[ch2]
        N[ix1, ix2] += 1 # Increment cell in 2D by 1

plt.figure(figsize=(16, 16))
plt.imshow(N, cmap='Blues') # Heatmap, basically
for i in range(N.shape[0]):
    for j in range(N.shape[1]):
        chstr = itos[i] + itos[j] # Add text for heat tiles
        plt.text(j, i, chstr, ha="center", va="bottom", color="gray")
        plt.text(j, i, N[i,j].item(), ha="center", va="top", color="gray")
plt.axis('off');
```


    
![png](makemore_files/makemore_20_0.png)
    


使用单个特殊字符 `.` 消除了之前冗余的行列问题。<br>
实际上，`.` 正确出现在名字的*前后*。<br>
请注意，严格来说 `..` 也是合法表达。<br>
*这个名字只是空的，但格式正确且边界完整。*


每个二元组的出现次数为我们提供了创建概率分布所需的数据。<br>
一对字符出现得越频繁，在给定前一个字符时，采样到该二元组中后续字符的概率就越高。

例如，如果当前字母是 `b`，下一个字母最可能是 `r`（因为 `('b','r')` 是以 `b` 开头的最常见二元组），然后是 `i`（因为 `('r','i')` 是以 `r` 开头的最常见二元组），依此类推。从这个方法可以看出，我们需要的具体是*按行归一化的概率*（每一行内所有列的概率之和为 $1$）。

我们将遵循这些概率，从二维数组中逐行采样。<br>
我们从以 `.` 开头的二元组开始。



```python
print("Raw first row's combination counts:\n", N[0])
print("Row length:\n", N[0].shape)
```

    Raw first row's combination counts:
     tensor([   0, 4410, 1306, 1542, 1690, 1531,  417,  669,  874,  591, 2422, 2963,
            1572, 2538, 1146,  394,  515,   92, 1639, 2055, 1308,   78,  376,  307,
             134,  535,  929], dtype=torch.int32)
    Row length:
     torch.Size([27])
    

假设我们给定的字符是 `.`。<br>
第 `N[0]` 行的元素保存了以 `.` 开头的二元组的计数。

现在要选择跟在 `.` 后面的下一个字符，需要把这些二元组计数转换成概率。<br>
方法是用该行的每个计数除以这一行所有计数的总和。

经过这一步，我们得到了所有可能跟随 `.` 的下一个字符上的概率分布。<br>
这使我们能够从该分布中采样下一个字符。


```python
p = N[0].float()
p = p / p.sum()
print("First Row's distribution:\n", p)
```

    First Row's distribution:
     tensor([0.0000, 0.1377, 0.0408, 0.0481, 0.0528, 0.0478, 0.0130, 0.0209, 0.0273,
            0.0184, 0.0756, 0.0925, 0.0491, 0.0792, 0.0358, 0.0123, 0.0161, 0.0029,
            0.0512, 0.0642, 0.0408, 0.0024, 0.0117, 0.0096, 0.0042, 0.0167, 0.0290])
    


```python
#用pythorch generator 来保证随机性和可重复性
g= torch.Generator().manual_seed(2147483647) #用固定的种子生成
p_tmp = torch.rand(3, generator = g) #生成3个0—1的数据
#归一化
p_tmp = p_tmp / p_tmp.sum()
print(p_tmp)
print(p_tmp.sum())
```

    tensor([0.6064, 0.3033, 0.0903])
    tensor(1.)
    

现在要从分布 `p` 中采样，可以使用 `torch.multinomial()`。<br>
它接收一个概率分布，并根据该分布返回若干采样得到的整数。

> `num_samples` 越大，这些样本越能精确匹配原始分布。

把 `num_samples` 设为 $1$，就可以很方便地只从分布中抽取一个样本，像这样：



```python

#现在的问题是：有了概率以后，怎么让电脑按照这个概率选择下一个字符？

g = torch.Generator().manual_seed(2147483647)

ix = torch.multinomial(
    p, #概率分布。
    num_samples=1, #抽几个样本。1代表抽一个
    replacement = True,  #true是有放回，false：无放回
    generator = g  #使用提前创建好的随机数生成器 g，确保随机性与可复现性
).item()  

#ix是索引，将其映射到对应的字母上
print(itos[ix])
```

    c
    


```python
g = torch.Generator().manual_seed(2147483647)
n=20
for i in range(n):
    ix = 0  #从<S>开始
    out = [] #创建空列表保存名字
    while True:  #一直生成字符。直到遇到<E>
        p= N[ix].float() # 找到当前的字母的那一行，的各个字母的次数
        p = p / p.sum() #转换为概率
        ix = torch.multinomial(p, num_samples=1, replacement=True, generator=g).item()  #根据概率抽取下一个字符
        out.append(itos[ix]) #数字转换为字母，然后加入名字中
        if ix == 0 :
            break
    print(''.join(out)) # 拼接字符，并print
```

    cexze.
    momasurailezitynn.
    konimittain.
    llayn.
    ka.
    da.
    staiyaubrtthrigotai.
    moliellavo.
    ke.
    teda.
    ka.
    emimmsade.
    enkaviyny.
    ftlspihinivenvorhlasu.
    dsor.
    br.
    jol.
    pen.
    aisan.
    ja.
    

虽然名字建议很差劲，但是它*确实能用*。<br>
但是不够高效。**让我们修复这个问题。**
用 `p = N[ix].float()` 时，我们总是先取出一行，再把这行的元素从 `int` 转换为 `float`。<br>
而且每次迭代还要执行 `p = p / p.sum()`。<br>
更干净的做法是预先准备一个专用的、预处理好的矩阵 `P`，用于这些重复计算。<br>
`P` 只是一个预先计算好概率的矩阵。

让我们用预先计算好的矩阵 `P` 实现这次性能升级：


```python
P = N.float()
#把次数变为概率：用除法
P /= P.sum(1, keepdims=True)  #P.sum(1)表示沿着第1维求和，也就是每一行求和。keepdims=True：保持维度
#得到了概率矩阵

g = torch.Generator().manual_seed(2147483647)
n = 20

for i in range(n):
    ix = 0  
    out = []
    while True:
        p = P[ix] 
        ix = torch.multinomial(p, num_samples=1, replacement=True, generator=g).item()
        out.append(itos[ix])
        if ix == 0:
            break
    print(''.join(out))

```

    cexze.
    momasurailezitynn.
    konimittain.
    llayn.
    ka.
    da.
    staiyaubrtthrigotai.
    moliellavo.
    ke.
    teda.
    ka.
    emimmsade.
    enkaviyny.
    ftlspihinivenvorhlasu.
    dsor.
    br.
    jol.
    pen.
    aisan.
    ja.
    


```python

```
