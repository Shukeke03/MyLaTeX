import { useMemo, useState } from 'react';
import katex from 'katex';
import { Plus, Search, Sigma, Trash2, X } from 'lucide-react';

import { useIdeStore } from '../../store/useIdeStore';

interface MathItem {
  code: string;
  preview: string;
  label: string;
  category: 'templates' | 'greek' | 'operators' | 'arrows' | 'accents';
  keywords: string;
}

const MATH_ITEMS: MathItem[] = [
  // Templates
  { code: '\\frac{a}{b}', preview: '\\frac{a}{b}', label: '分数', category: 'templates', keywords: 'frac 分数 除法' },
  { code: '\\sqrt{x}', preview: '\\sqrt{x}', label: '平方根', category: 'templates', keywords: 'sqrt 根号 开方' },
  { code: '\\sum_{i=1}^{n} x_i', preview: '\\sum_{i=1}^{n} x_i', label: '求和', category: 'templates', keywords: 'sum 求和 sigma' },
  { code: '\\prod_{i=1}^{n} x_i', preview: '\\prod_{i=1}^{n} x_i', label: '连乘', category: 'templates', keywords: 'prod 乘积' },
  { code: '\\int_{a}^{b} f(x)\\,dx', preview: '\\int_{a}^{b} f(x)\\,dx', label: '定积分', category: 'templates', keywords: 'int 积分' },
  { code: '\\lim_{x \\to \\infty} f(x)', preview: '\\lim_{x \\to \\infty} f(x)', label: '极限', category: 'templates', keywords: 'lim 极限' },
  { code: '\\frac{\\partial L}{\\partial \\theta}', preview: '\\frac{\\partial L}{\\partial \\theta}', label: '偏导数', category: 'templates', keywords: 'partial 偏导 梯度' },
  { code: '\\arg\\min_{\\theta} \\mathcal{L}(\\theta)', preview: '\\arg\\min_{\\theta} \\mathcal{L}(\\theta)', label: 'Argmin', category: 'templates', keywords: 'argmin 优化 目标函数' },
  { code: '\\mathbb{E}_{x \\sim p}[f(x)]', preview: '\\mathbb{E}_{x \\sim p}[f(x)]', label: '数学期望', category: 'templates', keywords: 'expectation 期望 概率' },
  { code: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}', preview: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}', label: '方括号矩阵', category: 'templates', keywords: 'matrix bmatrix 矩阵' },
  { code: '\\begin{cases} x, & x \\ge 0 \\\\ 0, & x < 0 \\end{cases}', preview: '\\begin{cases} x, & x \\ge 0 \\\\ 0, & x < 0 \\end{cases}', label: '分段函数', category: 'templates', keywords: 'cases 分段函数 relu' },
  { code: '\\left\\| x \\right\\|_2^2', preview: '\\left\\| x \\right\\|_2^2', label: 'L2 范数', category: 'templates', keywords: 'norm 范数 l2' },

  // Greek
  { code: '\\alpha', preview: '\\alpha', label: 'alpha', category: 'greek', keywords: 'alpha 阿尔法' },
  { code: '\\beta', preview: '\\beta', label: 'beta', category: 'greek', keywords: 'beta 贝塔' },
  { code: '\\gamma', preview: '\\gamma', label: 'gamma', category: 'greek', keywords: 'gamma 伽马' },
  { code: '\\delta', preview: '\\delta', label: 'delta', category: 'greek', keywords: 'delta 德尔塔' },
  { code: '\\epsilon', preview: '\\epsilon', label: 'epsilon', category: 'greek', keywords: 'epsilon 误差' },
  { code: '\\varepsilon', preview: '\\varepsilon', label: 'varepsilon', category: 'greek', keywords: 'varepsilon' },
  { code: '\\eta', preview: '\\eta', label: 'eta', category: 'greek', keywords: 'eta 学习率' },
  { code: '\\theta', preview: '\\theta', label: 'theta', category: 'greek', keywords: 'theta 参数' },
  { code: '\\lambda', preview: '\\lambda', label: 'lambda', category: 'greek', keywords: 'lambda 特征值 正则' },
  { code: '\\mu', preview: '\\mu', label: 'mu', category: 'greek', keywords: 'mu 均值' },
  { code: '\\pi', preview: '\\pi', label: 'pi', category: 'greek', keywords: 'pi 圆周率' },
  { code: '\\sigma', preview: '\\sigma', label: 'sigma', category: 'greek', keywords: 'sigma 方差 标准差' },
  { code: '\\tau', preview: '\\tau', label: 'tau', category: 'greek', keywords: 'tau 温度' },
  { code: '\\phi', preview: '\\phi', label: 'phi', category: 'greek', keywords: 'phi 特征映射' },
  { code: '\\omega', preview: '\\omega', label: 'omega', category: 'greek', keywords: 'omega 频率' },
  { code: '\\Delta', preview: '\\Delta', label: 'Delta', category: 'greek', keywords: 'Delta 增量' },
  { code: '\\Theta', preview: '\\Theta', label: 'Theta', category: 'greek', keywords: 'Theta 复杂度' },
  { code: '\\Sigma', preview: '\\Sigma', label: 'Sigma', category: 'greek', keywords: 'Sigma 协方差 求和' },
  { code: '\\Omega', preview: '\\Omega', label: 'Omega', category: 'greek', keywords: 'Omega 样本空间' },

  // Operators & Relations
  { code: '\\pm', preview: '\\pm', label: '正负号', category: 'operators', keywords: 'pm plus minus 正负' },
  { code: '\\times', preview: '\\times', label: '叉乘', category: 'operators', keywords: 'times 乘 叉积' },
  { code: '\\cdot', preview: '\\cdot', label: '点乘', category: 'operators', keywords: 'cdot 点积 内积' },
  { code: '\\otimes', preview: '\\otimes', label: '张量积', category: 'operators', keywords: 'otimes kronecker 外积' },
  { code: '\\odot', preview: '\\odot', label: 'Hadamard 积', category: 'operators', keywords: 'odot 逐元素乘' },
  { code: '\\leq', preview: '\\leq', label: '小于等于', category: 'operators', keywords: 'leq 小于等于' },
  { code: '\\geq', preview: '\\geq', label: '大于等于', category: 'operators', keywords: 'geq 大于等于' },
  { code: '\\neq', preview: '\\neq', label: '不等于', category: 'operators', keywords: 'neq 不等于' },
  { code: '\\approx', preview: '\\approx', label: '约等于', category: 'operators', keywords: 'approx 近似' },
  { code: '\\equiv', preview: '\\equiv', label: '恒等于', category: 'operators', keywords: 'equiv 等价 同余' },
  { code: '\\sim', preview: '\\sim', label: '服从分布', category: 'operators', keywords: 'sim 分布 相似' },
  { code: '\\propto', preview: '\\propto', label: '正比于', category: 'operators', keywords: 'propto 正比' },
  { code: '\\in', preview: '\\in', label: '属于', category: 'operators', keywords: 'in 属于 集合' },
  { code: '\\notin', preview: '\\notin', label: '不属于', category: 'operators', keywords: 'notin 不属于' },
  { code: '\\subseteq', preview: '\\subseteq', label: '子集', category: 'operators', keywords: 'subseteq 子集' },
  { code: '\\cup', preview: '\\cup', label: '并集', category: 'operators', keywords: 'cup 并集' },
  { code: '\\cap', preview: '\\cap', label: '交集', category: 'operators', keywords: 'cap 交集' },
  { code: '\\forall', preview: '\\forall', label: '任意', category: 'operators', keywords: 'forall 任意 量词' },
  { code: '\\exists', preview: '\\exists', label: '存在', category: 'operators', keywords: 'exists 存在' },
  { code: '\\nabla', preview: '\\nabla', label: '梯度算子', category: 'operators', keywords: 'nabla 梯度 散度' },
  { code: '\\infty', preview: '\\infty', label: '无穷大', category: 'operators', keywords: 'infty 无穷' },

  // Arrows & Logic
  { code: '\\rightarrow', preview: '\\rightarrow', label: '右箭头', category: 'arrows', keywords: 'rightarrow 映射' },
  { code: '\\leftarrow', preview: '\\leftarrow', label: '左箭头', category: 'arrows', keywords: 'leftarrow 赋值' },
  { code: '\\Rightarrow', preview: '\\Rightarrow', label: '推出', category: 'arrows', keywords: 'Rightarrow implies 推出' },
  { code: '\\Leftrightarrow', preview: '\\Leftrightarrow', label: '当且仅当', category: 'arrows', keywords: 'Leftrightarrow iff 等价' },
  { code: '\\mapsto', preview: '\\mapsto', label: '元素映射', category: 'arrows', keywords: 'mapsto 映射' },
  { code: '\\top', preview: '\\top', label: '转置 T', category: 'arrows', keywords: 'top transpose 转置' },
  { code: '\\perp', preview: '\\perp', label: '正交/独立', category: 'arrows', keywords: 'perp 垂直 独立' },
  { code: '\\land', preview: '\\land', label: '逻辑与', category: 'arrows', keywords: 'land and 逻辑与' },
  { code: '\\lor', preview: '\\lor', label: '逻辑或', category: 'arrows', keywords: 'lor or 逻辑或' },

  // Fonts & Accents
  { code: '\\mathbb{R}', preview: '\\mathbb{R}', label: '实数集 R', category: 'accents', keywords: 'mathbb 实数 粗黑板' },
  { code: '\\mathcal{L}', preview: '\\mathcal{L}', label: '花体 L', category: 'accents', keywords: 'mathcal 损失函数 集合' },
  { code: '\\mathbf{x}', preview: '\\mathbf{x}', label: '粗体向量', category: 'accents', keywords: 'mathbf 向量 矩阵' },
  { code: '\\hat{y}', preview: '\\hat{y}', label: '估计值 hat', category: 'accents', keywords: 'hat 预测 估计' },
  { code: '\\tilde{x}', preview: '\\tilde{x}', label: '波浪号 tilde', category: 'accents', keywords: 'tilde 波浪' },
  { code: '\\bar{x}', preview: '\\bar{x}', label: '平均值 bar', category: 'accents', keywords: 'bar 均值' },
  { code: '\\vec{v}', preview: '\\vec{v}', label: '箭头向量', category: 'accents', keywords: 'vec 矢量' },
  { code: '\\overline{A}', preview: '\\overline{A}', label: '上划线/补集', category: 'accents', keywords: 'overline 补集 共轭' },
];

const CATEGORIES: { id: MathItem['category']; label: string }[] = [
  { id: 'templates', label: '常用公式模板' },
  { id: 'greek', label: '希腊字母' },
  { id: 'operators', label: '运算与集合' },
  { id: 'arrows', label: '箭头与逻辑' },
  { id: 'accents', label: '字体与修饰' },
];

function renderKatexSafe(tex: string, displayMode = false): string {
  try {
    return katex.renderToString(tex, { throwOnError: false, displayMode });
  } catch {
    return tex;
  }
}

export function MathSymbolModal() {
  const open = useIdeStore((s) => s.mathPanelOpen);
  const setOpen = useIdeStore((s) => s.setMathPanelOpen);
  const insertTextInEditor = useIdeStore((s) => s.insertTextInEditor);
  const showToast = useIdeStore((s) => s.showToast);

  const [category, setCategory] = useState<MathItem['category']>('templates');
  const [query, setQuery] = useState('');
  const [sandbox, setSandbox] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return MATH_ITEMS.filter(
        (m) =>
          m.label.toLowerCase().includes(q) ||
          m.code.toLowerCase().includes(q) ||
          m.keywords.toLowerCase().includes(q)
      );
    }
    return MATH_ITEMS.filter((m) => m.category === category);
  }, [category, query]);

  const sandboxHtml = useMemo(
    () => (sandbox.trim() ? renderKatexSafe(sandbox, true) : ''),
    [sandbox]
  );

  if (!open) return null;

  const appendToSandbox = (code: string) => {
    setSandbox((prev) => (prev ? `${prev} ${code}` : code));
  };

  const insertDirectly = (code: string, asDisplay = false) => {
    const snippet = asDisplay
      ? `\n\\begin{equation}\n  ${code.trim()}\n\\end{equation}\n`
      : code.trim();
    insertTextInEditor(snippet);
    showToast('已插入公式到编辑器', 'success');
    setOpen(false);
  };

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div
        className="modal-box"
        style={{
          width: 820,
          maxWidth: '94vw',
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sigma size={18} color="var(--orca-accent)" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>离线数学公式与学术符号面板</h3>
            <span style={{ fontSize: 12, color: 'var(--orca-fg-muted)' }}>
              （单击拼装预览，双击直接插入源码）
            </span>
          </div>
          <button className="orca-icon-btn" onClick={() => setOpen(false)}>
            <X size={16} />
          </button>
        </div>

        {/* Category Tabs + Search */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                className={`orca-mini-pill ${!query && category === c.id ? 'accent' : ''}`}
                style={{ height: 27, padding: '0 10px' }}
                onClick={() => {
                  setQuery('');
                  setCategory(c.id);
                }}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', width: 220 }}>
            <Search size={13} color="var(--orca-fg-muted)" style={{ position: 'absolute', left: 9, pointerEvents: 'none' }} />
            <input
              className="orca-input"
              style={{ paddingLeft: 28, height: 28, fontSize: 12.5 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜符号（如 积分 / 矩阵 / alpha）"
            />
          </div>
        </div>

        {/* Symbol Grid */}
        <div
          style={{
            flex: 1,
            minHeight: 190,
            overflowY: 'auto',
            display: 'grid',
            gridTemplateColumns:
              category === 'templates' && !query
                ? 'repeat(3, minmax(0, 1fr))'
                : 'repeat(5, minmax(0, 1fr))',
            gap: 8,
            padding: 2,
          }}
        >
          {filtered.map((item) => (
            <button
              key={item.code}
              className="orca-math-tile"
              onClick={() => appendToSandbox(item.code)}
              onDoubleClick={() => insertDirectly(item.code, false)}
              title={`${item.label}：${item.code}（单击加入公式编辑区，双击立即插入）`}
            >
              <div
                className="orca-math-tile-katex"
                dangerouslySetInnerHTML={{ __html: renderKatexSafe(item.preview, false) }}
              />
              <div style={{ fontSize: 11, color: 'var(--orca-fg-muted)', marginTop: 4 }}>
                {item.label}
              </div>
            </button>
          ))}
        </div>

        {/* Interactive Formula Composer & Live KaTeX Preview */}
        <div
          style={{
            marginTop: 12,
            padding: 12,
            borderRadius: 10,
            border: '1px solid var(--orca-border)',
            background: 'var(--orca-chrome)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--orca-fg-secondary)' }}>
              公式实时拼装沙盒（KaTeX 离线渲染）
            </span>
            {sandbox && (
              <button className="orca-mini-pill" onClick={() => setSandbox('')}>
                <Trash2 size={11} /> 清空
              </button>
            )}
          </div>

          <input
            className="orca-input"
            style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}
            value={sandbox}
            onChange={(e) => setSandbox(e.target.value)}
            placeholder="点击上方符号拼装，或直接输入 LaTeX 数学表达式（如 \sum_{i=1}^n x_i）..."
          />

          {sandboxHtml && (
            <div
              className="orca-vis-math-preview"
              style={{ marginTop: 0, background: 'var(--orca-surface)' }}
              dangerouslySetInnerHTML={{ __html: sandboxHtml }}
            />
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              className="orca-mini-pill"
              style={{
                height: 30,
                padding: '0 12px',
                border: '1px solid var(--orca-border-strong)',
                background: 'var(--orca-surface)',
                color: 'var(--orca-fg)',
              }}
              disabled={!sandbox.trim()}
              onClick={() => insertDirectly(`$${sandbox.trim()}$`, false)}
            >
              插入行内公式 $...$
            </button>
            <button
              className="orca-primary-btn"
              style={{ height: 30, padding: '0 14px' }}
              disabled={!sandbox.trim()}
              onClick={() => insertDirectly(sandbox, true)}
            >
              <Plus size={13} />
              <span>插入行间公式块 (equation)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
