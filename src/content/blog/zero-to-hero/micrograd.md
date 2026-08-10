---
title: 'Zero to Hero 01：手写微型自动微分引擎 micrograd'
description: '从零实现一个微型自动微分引擎（micrograd）：Value 类、表达式图、链式法则与反向传播，并把它应用到神经网络上。'
pubDate: 2026-08-10
tags: ['深度学习', 'Python', '反向传播', 'micrograd', '自动微分']
series: 'zero-to-hero'
seriesOrder: 1
---

```python


class Value:
    def __init__(self, data):
        self.data = data

    def __repr__(self):
        return f"Value(data={self.data})"

    def __add__(self, other):
        return Value(self.data + other.data)

    def __mul__(self, other):
        return Value(self.data * other.data)
        
a = Value(2.0)
b =Value(-3.0)
c= Value(10.0)
d=a * b + c
print(d)
```

    Value(data=4.0)
    

目前为止，数据存储，展示，运算已经全部实现
但是我们需要记录，特定的value如何产生其他的value，以及他们彼此的关系。来了解用到了那些运算，以及运算的顺序。

可以给value增加_children属性来实现，_children 是一个 Value 对象构成的元组，默认为空，其中的对象会直接影响当前 Value 对象。

例如，对于 c = a + b，c 的 _children 元组中会包含 a 和 b。





```python
class Value:
    def __init__(self, data, _children=()):
        self.data = data
        self._prev = set(_children) 

    def __repr__(self):
        return f"Value(data={self.data})"

    def __add__(self, other):
        return Value(self.data + other.data,(self,other)) #将return的值 children 初始化为 self和 other

    def __mul__(self, other):
        return Value(self.data * other.data,(self,other))
```


```python
a = Value(2.0)
b = Value(-3.0)
c = Value(10.0)
d = a * b + c

print(d)        # Value(data=4.0)
print(d._prev)  # {Value(data=-6.0), Value(data=10.0)}
```

    Value(data=4.0)
    {Value(data=10.0), Value(data=-6.0)}
    

现在我们知道了value之前的value，也就是_children，但是不知道他们的运算方式。
为了存储运算方式，所以我们要继续扩展value类

新增两个属性：
- 运算属性 `_op` 表示连接 `_children ` 中各个 value的运算
- 标签属性 label , 供下文生成的图片方便观看，只用于可视化。


```python
class Value:
    def __init__(self, data, _children=(), _op='',label=''):
        self.data = data
        self._prev = set(_children) 
        self._op=_op
        self.label=label

    def __repr__(self):
        return f"Value(data={self.data})"

    def __add__(self, other):
        return Value(self.data + other.data,(self,other),'+') 
    def __mul__(self, other):
        return Value(self.data * other.data,(self,other),'*')
        
```


```python
a = Value(2.0, label='a')
b = Value(-3.0, label='b')
c = Value(10.0, label='c')

e = a*b; e.label='e'
d = e+c; d.label='d'

f = Value(-2.0, label='f')
L = d*f; L.label = 'L'  # L = (a*b+c) * f

print(L)        # Value(data=-8.0)
print(L._prev)  # {Value(data=-2.0), Value(data=4.0)}
print(L._op)    # *
```

    Value(data=-8.0)
    {Value(data=4.0), Value(data=-2.0)}
    *
    

我们现在可以像沿着一棵最终汇聚到结果节点的树一样，追踪每个 Value 由哪些值创建、创建它的运算又是什么。
这棵树可能迅速膨胀。理想情况下，我们希望有办法把这张表达式图可视化。

相关代码看起来有点吓人，不过不用担心：


```python
import os
import shutil
import sys
from pathlib import Path

# Make the Graphviz executable visible to the current Jupyter kernel.
if shutil.which("dot") is None:
    _graphviz_candidates = [
        Path(os.environ.get("CONDA_PREFIX", "")) / "Library" / "bin",
        Path(sys.executable).resolve().parents[1] / "Library" / "bin",
        Path(r"D:\basketball_tool\Library\bin"),
    ]
    for _candidate in _graphviz_candidates:
        if (_candidate / "dot.exe").exists():
            os.environ["PATH"] = str(_candidate) + os.pathsep + os.environ["PATH"]
            break

if shutil.which("dot") is None:
    raise FileNotFoundError("Graphviz dot.exe is not available to this Jupyter kernel")

from graphviz import Digraph
# See https://graphviz.readthedocs.io/en/stable/api.html for more on the graphviz library

# Enumerates all the nodes and edges -> builds a set for them
def trace(root):
    # builds a set of all nodes and edges in a graph
    nodes, edges = set(), set()
    def build(v):
        if v not in nodes:
            nodes.add(v)
            for child in v._prev:
                edges.add((child, v))
                build(child)
    build(root)
    return nodes, edges

# Draw the graph
def draw_dot(root):
    dot = Digraph(format='svg', graph_attr={'rankdir': 'LR'}) # LR = left to right
  
    nodes, edges = trace(root)
    for n in nodes:
        uid = str(id(n))
        # for any value in the graph, create a rectangular ('record') node for it
        dot.node(name = uid, label = "{ %s | data %.4f }" % (n.label, n.data), shape='record')
        if n._op:
          # if this value is a result of some operation, create an op node for it
          dot.node(name = uid + n._op, label = n._op)
          # and connect this node to it
          dot.edge(uid + n._op, uid)

    for n1, n2 in edges:
        # connect n1 to the op node of n2
        dot.edge(str(id(n1)), str(id(n2)) + n2._op)

    return dot
```


```python
draw_dot(L)
```




    
![svg](micrograd_files/micrograd_9_0.svg)
    




```python
import math

class Value:
    
    def __init__(self, data, _children=(), _op='', label=''):
        self.data = data
        self.grad = 0.0  # gradient of this value, initially 0.0
        self._prev = set(_children)
        self._op = _op
        self.label = label
    
    # How we want to print this object
    def __repr__(self):
        return f"Value(data={self.data})"
    
    # Addition (a+b == a.__add__(b))
    def __add__(self, other):
        out = Value(self.data + other.data, (self, other), '+')
        return out
    
    # Multiplication (a*b == a.__mul__(b))
    def __mul__(self, other):
        out = Value(self.data * other.data, (self, other), '*')
        return out
    
    # Tanh function (e^(2x)-1)/(e^(2x)+1)
    def tanh(self):
        x = self.data
        t = (math.exp(2*x) - 1)/(math.exp(2*x) + 1)
        return Value(t, (self, ), 'tanh')
```


```python
a = Value(2.0, label='a')
b = Value(-3.0, label='b')
c = Value(10.0, label='c')
e = a*b; e.label='e'
d = e+c; d.label='d'

f = Value(-2.0, label='f')
L = d*f; L.label = 'L'

print(L)       # Value(data=-8.0)
print(L._prev) # {Value(data=-2.0), Value(data=4.0)}
print(L._op)   # *
```

    Value(data=-8.0)
    {Value(data=4.0), Value(data=-2.0)}
    *
    


```python
# Enumerates all the nodes and edges -> builds a set for them
def trace(root):
    # builds a set of all nodes and edges in a graph
    nodes, edges = set(), set()
    def build(v):
        if v not in nodes:
            nodes.add(v)
            for child in v._prev:
                edges.add((child, v))
                build(child)
    build(root)
    return nodes, edges

# Draw the graph
def draw_dot(root):
    dot = Digraph(format='svg', graph_attr={'rankdir': 'LR'}) # LR = left to right
  
    nodes, edges = trace(root)
    for n in nodes:
        uid = str(id(n))
        # for any value in the graph, create a rectangular ('record') node for it
        dot.node(name = uid, label = "{ %s | data %.4f | grad %.4f }" % (n.label, n.data, n.grad), shape='record')
        if n._op:
          # if this value is a result of some operation, create an op node for it
          dot.node(name = uid + n._op, label = n._op)
          # and connect this node to it
          dot.edge(uid + n._op, uid)

    for n1, n2 in edges:
        # connect n1 to the op node of n2
        dot.edge(str(id(n1)), str(id(n2)) + n2._op)

    return dot
```


```python
draw_dot(L)
```




    
![svg](micrograd_files/micrograd_13_0.svg)
    




```python
L.grad =1.0
d.grad =f.data
f.grad =d.data

```

链式法则

链式法则如下：<br>
![](https://wikimedia.org/api/rest_v1/media/math/render/svg/e1a610aa8446be002e2e30d7121f6a87273d4caa)

它说明，函数 $f$ 关于 $x$ 的导数，可以通过函数 $f$ 关于中间变量 $u$ 的导数乘以 $u$ 关于 $x$ 的导数来计算。<br>
这正适用于当前情形。我们可以用它把局部导数的信息与已知的 $L$ 关于 $d$ 的偏导数组合起来，求出 $L$ 关于 $c$ 和 $e$ 的偏导数。

有趣的是，$\frac{\partial d}{\partial c}$ 只是 $1.0$，所以它不会改变最终结果 $\frac{\partial L}{\partial c}$。<br>
$\frac{\partial d}{\partial e}$ 对 $\frac{\partial L}{\partial e}$ 的影响也是如此。

> 由于相加的 $c$ 和 $e$ 的*局部导数*都是 $1.0$，可以看到，加法运算会把目前累积的梯度等量传递给被相加的各个值。换句话说，**加法会把累积到当前节点的梯度原样分配给各个加数。**

最终，可以得到 $c$ 和 $e$ 相对于 $L$ 的偏导数：<br>
$\frac{\partial L}{\partial c} = \frac{\partial L}{\partial d} \times \frac{\partial d}{\partial c} = -2.0 \times 1.0 = \frac{\partial L}{\partial d} = \underline{\underline{-2.0}}$<br>
$\frac{\partial L}{\partial e} = \frac{\partial L}{\partial d} \times \frac{\partial d}{\partial e} = -2.0 \times 1.0 = \frac{\partial L}{\partial d} = \underline{\underline{-2.0}}$



```python
c.grad=d.grad*1
e.grad=d.grad*1

a.grad =e.grad * b.data
b.grad =e.grad * a.data
draw_dot(L)
```




    
![svg](micrograd_files/micrograd_16_0.svg)
    



## 神经网络

到目前为止，我们为简单函数构建了表达式图，并讲解了如何通过反向传播为图中所有参与计算的值求梯度，也就是如何应用局部导数和偏导数的概念，并用链式法则把它们联系起来。<br>
**现在，把前向传播和反向传播这些概念应用到神经网络中。**<br>
**在让 Micrograd 自动计算梯度之前，我们还会再手动做一次。**

最终，我们希望构建出类似下面这个非常简单的、能够工作的神经网络（NN）：<br>
![](https://cs231n.github.io/assets/nn1/neural_net2.jpeg)

首先，应该了解一下定义神经网络中单个神经元的数学模型：<br>
![](https://cs231n.github.io/assets/nn1/neuron_model.jpeg)

**图中出现了“激活函数（activation function）”这个术语。**<br>
激活函数也称为非线性函数，它会应用于神经元输入的加权和。<br>
激活后的数值随后作为本神经元的输出，经由带权连接传给下一层作为输入。<br>
激活函数有很多种，各有不同性质。例如，上图使用的函数叫做 `tanh`。<br>
更一般地说，**为神经网络的神经元引入 `tanh` 这样的激活函数，可以让网络从输入数据中学习或优化更复杂的*非线性*关系。**<br>
为此，激活函数实际上会把输入的加权和映射到另一个数值范围。<br>
<br>
作为参考，下面是 `tanh` 和 `sigmoid` 两种激活函数的形状：

`tanh` 函数把数值输入映射到 $[-1,1]$ 范围，而 `sigmoid` 函数的输出范围是 $[0,1]$。<br>
在本例中，我们将使用 `tanh` 作为神经元的激活函数。

下面实现 $n=2$ 个输入时的 $\text{tanh}(\sum_{i=1}^{n} w_ix_i + b)$，从而构建一个微型 MLP：


```python
# Inputs x1, x2
x1 = Value(2.0, label='x1')
x2 = Value(0.0, label='x2')

# Weights w1, w2
w1 = Value(-3.0, label='w1')
w2 = Value(1.0, label='w2')

# Bias b
# Making sure backprop numbers come out nice later on
b = Value(6.8813735870195432, label='b')

# Neuron value m: x1w1+x2w2 + b
x1w1 = x1*w1; x1w1.label='x1*w1'
x2w2 = x2*w2; x2w2.label='x2*w2'
x1w1x2w2 = x1w1 + x2w2; x1w1x2w2.label='x1*w1 + x2*w2'
m = x1w1x2w2 + b; m.label='m'

# Squashed activation o: tanh(m)
o = m.tanh(); o.label='o'
```


```python
draw_dot(o)
```




    
![svg](micrograd_files/micrograd_21_0.svg)
    



现在对这个神经元执行手动反向传播：从 `o` 开始向后遍历，找出所有参与变量的梯度。

> 最后，我们将能够回答 `o` 分别关于 `x1`、`w1`、`x2` 或 `w2` 的导数是多少。

正如前一个示例所示，激活后的根节点 `o` 关于自身的梯度始终是 $1.0$。<br>
但是，`o` 关于加权和 `m` 的梯度，即 $\frac{\partial o}{\partial m}$，又是多少？<br>
这里需要反向穿过激活函数 `tanh`。

**`tanh` 的局部导数定义为 $1 - \text{tanh}^2(m)$。**<br>
有了它，终于可以开始反向传播：


```python
# Q: o = tanh(m), what is do/dm?
# A: do/dm = 1 - tanh(m)**2, with o = tanh(m) from the forward pass

o.grad = 1.0

m.grad = (1- o.grad**2) *o.grad #*o.grad仅仅为了展示链式法则

x1w1x2w2.grad = 1.0 * m.grad 
b.grad = 1.0 * m.grad

# Q: x1w1x2w2 = x1w1 + x2w2, what are do/dx1w1 and do/dx2w2?
# A: Once again, addition splits the gradient from x1w1x2w2 via chain rule; we can just pass it on
x1w1.grad = 1.0 * x1w1x2w2.grad
x2w2.grad = 1.0 * x1w1x2w2.grad

# Q: x1w1 = x1*w1, what are do/dx1 and do/dw1?
# A: Multiplication is that little bit more complex, we apply the product rule
#    as w1 * x1, w1 is the local derivative for x1, and x1 is the local derivative for w1
#    We link the local derivatives to x1w1's gradient through the chain rule
x1.grad = w1.data * x1w1.grad
w1.grad = x1.data * x1w1.grad

# Q: x2w2 = x2*w2, what are do/dx2 and do/dw2?
# A: Again, same application of the product rule as above for x1, w1
#    And again, we link the local derivatives to x2w2's gradient accordingly
x2.grad = w2.data * x2w2.grad
w2.grad = x2.data * x2w2.grad # This will become 0; Changing w2 has no effect, as x2 is 0 and multiplying with w2
```

手动执行反向传播太低级了
现在，把它自动化
为此，需要大幅重写并扩展 `Value` 类。<br>
具体来说，要为 `Value` 对象增加 `_backward` 属性；可以把它实现为一个初始值为 `None` 的 [lambda 表达式](https://www.bomberbot.com/python/lambda-expressions-in-python-a-comprehensive-guide/)。<br>
对于每一种运算，都用一个具体的梯度计算步骤填充 `_backward`。

下面修订后的 `Value` 类非常漂亮地实现了这个概念：


```python
class Value:
    
    def __init__(self, data, _children=(), _op='', label=''):
        self.data = data
        self.grad = 0.0  # gradient of this value, initially 0.0
        self._backward =lambda: None
        self._prev = set(_children)
        self._op = _op
        self.label = label
    
    # How we want to print this object
    def __repr__(self):
        return f"Value(data={self.data})"
    
    # Addition (a+b == a.__add__(b))
    def __add__(self, other):
        out = Value(self.data + other.data, (self, other), '+')

        def  _backward():
            #把外部的梯度路由到self和other
            #加法，对双方的局部导数为1
            #通过链式法则将局部导数和外部的梯度联系起来

            self.grad =1.0*out.grad
            other.grad =1.0*out.grad
            
        out._backward = _backward
        return out
    
    # Multiplication (a*b == a.__mul__(b))
    def __mul__(self, other):
        out = Value(self.data * other.data, (self, other), '*')

        def _backward():

            self.grad =other.data*out.grad
            other.grad =self.data*out.grad

        out._backward =_backward
        return out
    
    # Tanh function (e^(2x)-1)/(e^(2x)+1)
    def tanh(self):
        x = self.data
        t = (math.exp(2*x) - 1)/(math.exp(2*x) + 1)
        out = Value(t, (self, ), 'tanh')
        
        
        def _backward():
            # Local tanh derivative times gradient coming in from child Value
            self.grad = (1 - t**2) * out.grad
        
        out._backward = _backward
        
        
        return out
```


```python
# Inputs
x1 = Value(2.0, label='x1')
x2 = Value(0.0, label='x2')

# Weights
w1 = Value(-3.0, label='w1')
w2 = Value(1.0, label='w2')

# Bias
b = Value(6.8813735870195432, label='b') # Making sure backprop numbers come out nice later on

## Forward Pass 
# Goal: Find the value of the single output neuron 'm'
# Neuron value m = x1*w1+x2*w2 + b
x1w1 = x1*w1; x1w1.label='x1*w1'
x2w2 = x2*w2; x2w2.label='x2*w2'
x1w1x2w2 = x1w1 + x2w2; x1w1x2w2.label='x1*w1 + x2*w2'
m = x1w1x2w2 + b; m.label='m'

# Squashed activation: tanh(m)
o = m.tanh(); o.label='o'

draw_dot(o)
```




    
![svg](micrograd_files/micrograd_26_0.svg)
    




```python
o.grad = 1.0  # Base case for backprop multiplication to work
o._backward()
m._backward()
# b._backward()  # Bias term b doesn't propagate to any higher Value, it's just a leaf node, so no need to run this
x1w1x2w2._backward()
x2w2._backward()
x1w1._backward()
# x1._backward() # Don't need to run these, same reason as for b above
# w1._backward()
# x2._backward()
# w2._backward()

draw_dot(o)
```




    
![svg](micrograd_files/micrograd_27_0.svg)
    



现在还有最后一件事要解决：不再以 `Value` 计算出现顺序的反向顺序，手动而繁琐地逐个调用 `_backward()`。

沿表达式图向后遍历意味着：对图中每个节点进行计算时，它之后的所有节点都必须已经计算完成。<br>
*这需要确定顺序。* **为了给图中的节点建立顺序，可以使用拓扑排序**。<br><br>
拓扑排序会排列依赖图中的节点，使边始终指向*同一个总体方向*：<br>
![](https://assets.leetcode.com/users/images/63bd7ad6-403c-42f1-b8bb-2ea41e42af9a_1613794080.8115625.png)

拓扑排序产生的顺序可以确保梯度的计算和传播避免重复计算，并最大限度地提高计算并行度。<br>
这样一来，梯度便能更顺畅地流经网络，从而提升效率，加快处理与收敛速度。[进一步了解拓扑排序……](https://www.geeksforgeeks.org/topological-sorting/)

  


```python
import math

class Value:
    
    def __init__(self, data, _children=(), _op='', label=''):
        self.data = data
        self.grad = 0.0                # 当前节点的梯度，初始为0.0
        self._backward = lambda: None  # 反向传播函数占位，叶子节点默认是空操作匿名函数
        self._prev = set(_children)    # 记录生成当前节点的所有前驱子节点，转为集合去重
        self._op = _op                 # 生成该节点的运算符号（+/*/tanh等）
        self.label = label             # 绘图可视化用的节点标签
        
    def __repr__(self):
        return f"Value(data={self.data})"
    
    # 加法重载：a + b 等价调用 a.__add__(b)
    def __add__(self, other):
        out = Value(self.data + other.data, (self, other), '+')
        
        def _backward():
            # 加法求导：对两个输入变量的偏导都等于1，链式法则乘上游梯度out.grad
            self.grad = 1.0 * out.grad
            other.grad = 1.0 * out.grad
        
        out._backward = _backward
        return out
    
    # 乘法重载：a * b 等价调用 a.__mul__(b)
    def __mul__(self, other):
        out = Value(self.data * other.data, (self, other), '*')
        
        def _backward():
            # 乘法求导：df/dself = other.data  df/dother = self.data，乘上游梯度
            self.grad = out.grad * other.data
            other.grad = out.grad * self.data
        
        out._backward = _backward
        return out
    
    # tanh激活函数
    def tanh(self):
        x = self.data
        t = (math.exp(2*x) - 1)/(math.exp(2*x) + 1)
        out = Value(t, (self, ), 'tanh')
        
        def _backward():
            # tanh导数公式：d(tanh(x))/dx = 1 - tanh(x)²，链式法则乘上游梯度
            self.grad = (1 - t**2) * out.grad
        
        out._backward = _backward
        return out
    
    def backward(self):
        # topo 列表：存储计算图的拓扑排序结果，保证计算顺序：先算所有子节点，再算父节点
        topo = []
        # visited 集合：记录已经递归访问过的节点，防止循环重复遍历（避免死递归）
        visited = set()

        # 深度优先递归函数：构建拓扑序列
        def build_topo(v):
            # 分支：如果当前节点v还没有被访问过
            if v not in visited:
                # 1. 先把当前节点标记为已访问，避免其他分支重复处理
                visited.add(v)
                # 2. 递归遍历当前节点所有的前驱子节点（先处理所有依赖）
                for child in v._prev:
                    build_topo(child)
                # 3. 关键逻辑：所有子节点全部递归处理完毕后，才把当前节点加入拓扑列表
                # 保证顺序：子节点在前，父节点在后，满足拓扑排序定义
                topo.append(v)
        
        # 从当前根节点（损失/输出节点）出发，递归遍历整张计算图，生成完整拓扑序列
        build_topo(self)
        
        # 根节点梯度初始化：d(root)/d(root) = 1，反向传播起点
        self.grad = 1.0
        
        # 倒序遍历拓扑序列：从输出根节点往输入叶子节点走，符合反向传播顺序
        # 原拓扑顺序：输入叶子 → 中间运算节点 → 输出根节点
        # reversed反转后：输出根节点 → 中间运算节点 → 输入叶子节点
        for node in reversed(topo):
            # 执行当前节点的_backward函数，用链式法则更新该节点所有前驱子节点的grad
            # 根节点先执行_backward，把梯度传递给中间节点；中间节点再传递给最原始输入变量
            node._backward()
```


```python
# Inputs x1, x2
x1 = Value(2.0, label='x1')
x2 = Value(0.0, label='x2')

# Weights w1, w2
w1 = Value(-3.0, label='w1')
w2 = Value(1.0, label='w2')

# Bias b
b = Value(6.8813735870195432, label='b') # Making sure backprop numbers come out nice later on

# Forward Pass
# Neuron value m: x1w1+x2w2 + b
x1w1 = x1*w1; x1w1.label='x1*w1'
x2w2 = x2*w2; x2w2.label='x2*w2'
x1w1x2w2 = x1w1 + x2w2; x1w1x2w2.label='x1*w1 + x2*w2'
m = x1w1x2w2 + b; m.label='m'

# Squashed activation o: tanh(m)
o = m.tanh(); o.label='o'

draw_dot(o)
```




    
![svg](micrograd_files/micrograd_30_0.svg)
    



现在只需调用 `o.backward()`，就能为这个简单 MLP 自动执行完整的反向传播过程，<br>
完全不必再操心运算顺序：


```python
o.backward()
draw_dot(o)
```




    
![svg](micrograd_files/micrograd_32_0.svg)
    



我们刚刚构建出了反向传播，至少在只有*一个*神经元 `o` 的简单场景下是这样。<br>**但是仍然存在一个相当严重的缺陷。**

下面这个简单示例会触发该缺陷：


```python
a = Value(3.0, label='a')
b = a + a; b.label = 'b'
b.backward()
draw_dot(b)
```




    
![svg](micrograd_files/micrograd_34_0.svg)
    



尽管执行的是加法，梯度也应该是 $2$，因为 `a + a` 等同于 `2 * a`。<br>
**下面的代码中也存在同样的错误行为：**


```python
a = Value(-2.0, label='a')
b = Value(3.0, label='b')
d = a * b; d.label='d'
e = a + b; e.label='e'
f = d * e; f.label='f'

f.backward()
draw_dot(f)
```




    
![svg](micrograd_files/micrograd_36_0.svg)
    



当一个value被多次使用，会出现一致性问题，
> **实际上，我们需要在 `_backward` 函数中*累加*梯度（`+=`），而不是*设置或覆盖*梯度（`=`）。**
另外，*既然已经做到这里*，不妨继续扩展 `Value` 类。<br>
例如，目前还不能执行 `a = Value(2.0) + 1.0` 或 `a = Value(2.0) * 2.0`。<br>
此外，我们现在也把除法以及 `tanh` 背后的详细运算整合进来。

修复并扩展后的 `Value` 类如下（请查看反向函数中使用 `+=` 修复缺陷的部分）：


```python
class Value:
    
    def __init__(self, data, _children=(), _op='', label=''):
        self.data = data
        self.grad = 0.0
        self._backward = lambda: None # Does nothing by default
        self._prev = set(_children)
        self._op = _op
        self.label = label
            
    def __repr__(self):
        return f"Value(data={self.data})"
    
    # Addition (a+b == a.__add__(b))
    def __add__(self, other):
        other = other if isinstance(other, Value) else Value(other) # Extension
        out = Value(self.data + other.data, (self, other), '+')
        
        def _backward():
            self.grad += 1.0 * out.grad  # Bugfix
            other.grad += 1.0 * out.grad # Bugfix
        
        out._backward = _backward
        return out
 
    # Multiplication (a*b == a.__mul__(b))
    def __mul__(self, other):
        other = other if isinstance(other, Value) else Value(other) # Extension
        out = Value(self.data * other.data, (self, other), '*')
        
        def _backward():
            self.grad += out.grad * other.data # Bugfix
            other.grad += out.grad * self.data # Bugfix
        
        out._backward = _backward
        return out
    
    # Negation (treat as special multiplication)
    def __neg__(self): # -self
        return -1 * self
    
    # Subtraction (treat as special addition)
    def __sub__(self, other): # self - other
        return self + (-other)

    # Power (treat as special multiplication)
    def __pow__(self, other):
        assert isinstance(other, (int, float)), "only supporting int/float powers (for now)"
        out = Value(self.data ** other, (self,), f'**{other}')
        
        def _backward():
            self.grad += other * (self.data ** (other - 1)) * out.grad
        
        out._backward = _backward
        return out
    
    # Called if self is on right side of *
    def __rmul__(self, other): # other * self
        return self * other
    
    # Called if self is on right side of +
    def __radd__(self, other): # other + self
        return self + other
    
    # True division (treat as special multiplication)
    def __truediv__(self, other): # self / other
        return self * other**-1
    
    # Tanh activation function
    def tanh(self):
        x = self.data
        t = (math.exp(2*x) - 1)/(math.exp(2*x) + 1)
        out = Value(t, (self, ), 'tanh')
        
        def _backward():
            self.grad += (1 - t**2) * out.grad # Bugfix
        
        out._backward = _backward
        return out
    
    # Exponential function
    def exp(self):
        x = self.data
        out = Value(math.exp(x), (self, ), 'exp')
    
        def _backward():
            self.grad += out.data * out.grad
        
        out._backward = _backward
        return out
    
    def backward(self):
        topo = []
        visited = set()

        def build_topo(v):
            if v not in visited:
                visited.add(v)
                for child in v._prev:
                    build_topo(child)
                topo.append(v) # Only add node if all nodes were processed first
        build_topo(self)
        
        self.grad = 1.0 # Seed gradient always 1.0
        
        for node in reversed(topo):
            node._backward()
```


```python
a = Value(-2.0, label='a')
b = Value(3.0, label='b')
d = a * b; d.label='d'
e = a + b; e.label='e'
f = d * e; f.label='f'

f.backward()
draw_dot(f)
```




    
![svg](micrograd_files/micrograd_39_0.svg)
    



**为什么刚才要这么做？**<br><br>
本质上，我们在这次实现中改变了抽象层级。<br><br>
究竟只实现一个 `tanh`，还是继续用 `Value` 对象显式实现该函数的各个原子步骤，取决于我们自己。<br>
到这里应该已经非常清楚：<br><br>
构建这个简单自动求导引擎，主要是在练习如何处理算术运算，<br><br>
如何随着实现的演进在不同抽象层级之间切换，<br><br>
以及最终如何以一定的健壮性正确求出反向传播所需的梯度。<br>
**我们已经搭建好了训练神经网络的基础！**

## 使用 PyTorch API 完成完全相同的工作
micograd 的语法大致仿照pytorch
但是他的核心逻辑也可以使用pytorch实现
接下来介绍的 PyTorch 原生方法起初可能显得有些繁琐，因为它要求把数值存储在 PyTorch 的 Tensor 对象中。


```python
x1 = torch.Tensor([2.0]).double();  x1.requires_grad = True  # single element tensors
x2 = torch.Tensor([0.0]).double();  x2.requires_grad = True  # tensor datatype is now double
w1 = torch.Tensor([-3.0]).double(); w1.requires_grad = True  # default dtype was float32
w2 = torch.Tensor([1.0]).double();  w2.requires_grad = True  # now its float64 aka double
b = torch.Tensor([6.8813735870195432]).double(); b.requires_grad = True

m= x1 *w1 +x2*w2+b
o = torch.tanh(m)

print (o.data.item)
o.backward()
print('---') # These values below are directly comparable to micrograd's x1.grad, w1.grad, etc.
print('x2', x2.grad.item())
print('w2', w2.grad.item())
print('x1', x1.grad.item())
print('w1', w1.grad.item())
```


```python
o.item()
```

使用 PyTorch 的关键优势在于，凭借底层大量优化，它能让计算**显著提高效率**。<br>在实践中，真实应用一般都应该使用 PyTorch。不过，*理解反向传播的底层逻辑仍然非常重要*，而这正是我们目前借助 Micrograd 和 `Value` 类探索的内容。

## 回到神经网络

现在已经拥有了不少用于表达复杂数学公式的工具，我们可以构建*分层神经网络*。<br>
我们会逐步完成它，最终得到一个两层的多层感知机（MLP）。

为完整起见，下面再次给出 MLP 的结构示意图：<br>
<br>
![](https://cs231n.github.io/assets/nn1/neural_net2.jpeg)



```python
class Neuron :
    def __init__(self,nin):
        #nin: 输入到这个神经元的输入的数量
        self.w =[Value(np.random.uniform(-1,1))for _in range(nin)]
        #每个输入都有随机的权重
        self.b =Value(np.random,uniform(-1,1))

    def __call__(self,x): #运行neuron(x) ->__call__被触发
        #zip() 创建一个迭代器，该迭代器遍历两个迭代器中的元组    zip把 w 和 x 两两对应起来
        act = sum((wi*xi for wi, xi in zip(self.w, x)), self.b)
        out = act.tanh()
        return out

     def parameters(self): #用于获取神经元参数列表的便捷代码
        return self.w + [self.b]


#构成（隐藏/输入/输出）NN层的神经元集合
#例如。 n = Layer(2, 3) -> 3 个 2 维神经元
class Layer:
    # nout -> 这个层应该有多少个神经元/输出
    # nin -> 一个神经元预期有多少输入
    def __init__(self, nin, nout):
        # 根据需要，实际创建一个神经元列表
        self.neurons = [Neuron(nin) for _ in range(nout)]
    
    def __call__(self, x): # 运行 layer(x) -> __call__ 触发
        # 返回所有层的神经元激活
        outs = [n(x) for n in self.neurons]
        return outs[0] if len(outs) == 1 else outs
    
    # 用于收集层中所有神经元参数的便捷代码
    def parameters(self):
        return [p for neuron in self.neurons for p in neuron.parameters()]


    #  MLP -> 多层感知器 -> 神经网络
class MLP:
    # nin -> number of inputs to the NN
    # nouts -> list of numbers, defines sizes of all wanted layers
    def __init__(self, nin, nouts):
        sz = [nin] + nouts
        self.layers = [Layer(sz[i], sz[i+1]) for i in range(len(nouts))]

    def __call__(self, x): # mlp(x) -> call all layer(x)s values in NN
        for layer in self.layers:
            # Neat forward pass implementation
            x = layer(x)
        return x
    
    # Convenience code to gather all parameters of all layer's neurons
    def parameters(self):
        return [p for layer in self.layers for p in layer.parameters()]
```


```python
x = [2.0, 3.0, -1.0]  # 输入的值
n = MLP(3, [4, 4, 1]) # 3个输入值输入到 2层，每层四个神经元，最后一个输出层
print(n(x))

```


```python
draw_dot(n(x))
```

有了 Micrograd，现在可以轻松地反向传播穿过这一团复杂结构。<br>
**让我们在训练场景中实际做一次。**<br><br>首先，定义一组包含特征和标签的示例训练集：



```python
# 输入
xs = [
  [2.0, 3.0, -1.0],
  [3.0, -1.0, 0.5],
  [0.5, 1.0, 1.0],
  [1.0, 1.0, -1.0],
]

# 目标值
ys = [1.0, -1.0, -1.0, 1.0]

# 获取神经网络当前的输出值
ypred = [n(x) for x in xs]

for i in range(len(ypred)):
    print(f'{ypred[i]}\t --> {ys[i]}')
```

**此时神经网络的表现并不好，因为它还没有经过训练。**<br>
我们需要衡量神经网络的表现有多好或多差，才能逐步提升它的性能。

为了衡量预测结果究竟有多好或多差，**需要一个损失函数**。



```python
loss = sum((yout - ygt)**2 for ygt, yout in zip(ys, ypred))
print('loss:', loss.data)
```

随着训练推进，这个损失函数输出的损失需要尽可能降低。<br>
损失越低，说明预测值与真实标签之间的差异越小。



```python
loss.backward()
```


```python
# 示例神经元权重，现已计算出的梯度
print(n.layers[0].neurons[0].w[0].grad) # 第一层第一个神经元的第一个权重的梯度
print(n.layers[0].neurons[0].w[0].data) # 第一层的第一个神经元的第一个权重的值
```


```python
# 使用反向传播的梯度进行权重更新
for p in n.parameters(): 
    p.data += -0.01 * p.grad # 在梯度相反的方向上移动一点，以避免过度拟合这个单一示例
```


```python
# 展示新数据
print(n.layers[0].neurons[0].w[0].data)
```

好了。现在已经有了衡量神经网络表现的损失函数。<br>
`loss` 项与参数直接相连，也就是与 MLP 各层中被激活的权重和偏置直接相连。<br>
如果计算梯度，就能确定为了让损失*最大化*，所有这些权重和偏置需要改变的强度与方向。

没错，是*最大化*。

而这恰恰不是我们想要的。<br>
我们希望*最小化*损失。为此，不能加上梯度，而要先用 $0.01$ 这个系数缩放梯度，再将它减去。<br>
让每个参数朝其梯度的反方向移动一小步，就能稍微降低损失。<br>
沿梯度方向移动的步幅保持较小，可以防止模型对任何单个训练样本反应过度。

这个过程称为**梯度下降**，它是神经网络训练最核心的过程。



**还有一件事。**

通常，在训练过程中，网络不会只接触一次数据集。
相反，训练会让网络多次遇到每个数据点。<br>
完整遍历一次训练数据集称为一个 **epoch（轮次）**。

现在可以训练网络 $5$ 个 epoch：


```python
# 5个 epoch并展示
for t in range(5):
    ypred = [n(x) for x in xs]
    loss = sum((yout - ygt)**2 for ygt, yout in zip(ys, ypred))
    print(f'Epoch {t}\t - Loss: {loss.data}\t - Predictions: {[y.data for y in ypred]}')

    loss.backward()
    for p in n.parameters(): 
        p.data += -0.01 * p.grad
```
