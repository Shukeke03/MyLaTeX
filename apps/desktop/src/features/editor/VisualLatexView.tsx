import { useEffect, useMemo, useState } from 'react';
import katex from 'katex';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  FileCode2,
  Heading2,
  Image as ImageIcon,
  List,
  Pencil,
  Sigma,
  Table2,
} from 'lucide-react';

import { ipc } from '../../lib/ipc';
import { formatComboDisplay } from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';
import { parseLatexBlocks, type LatexDocBlock } from './latexBlockParser';
import { parseLatexTable } from './latexTableUtils';

/**
 * Renders inline LaTeX text (bold, italic, monospace, inline KaTeX `$...$`,
 * `\cite{...}`, `\ref{...}`, `\eqref{...}`) into clean HTML safely.
 */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInlineLatexHtml(text: string): string {
  // Strip trailing comments
  const cleaned = text.replace(/(?<!\\)%[^\n]*/g, '');
  const tokens: string[] = [];
  let i = 0;

  while (i < cleaned.length) {
    // Inline math `$...$`
    if (cleaned[i] === '$' && (i === 0 || cleaned[i - 1] !== '\\')) {
      const end = cleaned.indexOf('$', i + 1);
      if (end > i + 1) {
        const expr = cleaned.slice(i + 1, end).trim();
        try {
          tokens.push(
            `<span class="orca-vis-inline-math">${katex.renderToString(expr, {
              throwOnError: false,
              displayMode: false,
            })}</span>`
          );
        } catch {
          tokens.push(`<code>$${escapeHtml(expr)}$</code>`);
        }
        i = end + 1;
        continue;
      }
    }

    // Inline commands: \textbf{}, \textit{}, \emph{}, \texttt{}, \cite{}, \ref{}, \eqref{}
    if (cleaned[i] === '\\') {
      const rest = cleaned.slice(i);
      const m = rest.match(
        /^\\(textbf|textit|emph|texttt|underline|cite|citep|citet|ref|eqref|autoref|label)(?:\[[^\]]*\])?\{([^{}]*)\}/
      );
      if (m) {
        const cmd = m[1];
        const arg = m[2];
        if (cmd === 'textbf') {
          tokens.push(`<strong>${renderInlineLatexHtml(arg)}</strong>`);
        } else if (cmd === 'textit' || cmd === 'emph') {
          tokens.push(`<em>${renderInlineLatexHtml(arg)}</em>`);
        } else if (cmd === 'texttt') {
          tokens.push(`<code class="orca-vis-code">${escapeHtml(arg)}</code>`);
        } else if (cmd === 'underline') {
          tokens.push(`<u>${renderInlineLatexHtml(arg)}</u>`);
        } else if (cmd.startsWith('cite')) {
          tokens.push(`<span class="orca-vis-chip cite">[${escapeHtml(arg)}]</span>`);
        } else if (cmd === 'label') {
          tokens.push(`<span class="orca-vis-chip label">#${escapeHtml(arg)}</span>`);
        } else {
          tokens.push(`<span class="orca-vis-chip ref">↗ ${escapeHtml(arg)}</span>`);
        }
        i += m[0].length;
        continue;
      }
      if (rest.startsWith('\\LaTeX{}') || rest.startsWith('\\LaTeX')) {
        tokens.push('<span style="font-family:Georgia,serif;font-weight:500;">LaTeX</span>');
        i += rest.startsWith('\\LaTeX{}') ? 8 : 6;
        continue;
      }
      if (rest.startsWith('\\TeX{}') || rest.startsWith('\\TeX')) {
        tokens.push('<span style="font-family:Georgia,serif;font-weight:500;">TeX</span>');
        i += rest.startsWith('\\TeX{}') ? 6 : 4;
        continue;
      }
    }

    if (cleaned[i] === '~') {
      tokens.push('&nbsp;');
      i++;
      continue;
    }

    tokens.push(escapeHtml(cleaned[i]));
    i++;
  }

  return tokens.join('');
}

function VisualFigureImage({ relPath }: { relPath?: string }) {
  const project = useIdeStore((s) => s.project);
  const projectIndex = useIdeStore((s) => s.projectIndex);
  const [url, setUrl] = useState<string | null>(null);

  const resolvedPath = useMemo(() => {
    if (!relPath) return null;
    const trimmed = relPath.replace(/^\.\//, '');
    if (projectIndex?.images.includes(trimmed)) return trimmed;
    const withExt = projectIndex?.images.find((p) => p.startsWith(`${trimmed}.`));
    return withExt ?? trimmed;
  }, [relPath, projectIndex]);

  useEffect(() => {
    if (!project || !resolvedPath) {
      setUrl(null);
      return;
    }
    let alive = true;
    let objUrl: string | null = null;
    ipc
      .readProjectBinaryFile(project.rootPath, resolvedPath)
      .then((bytes) => {
        if (!alive) return;
        const ext = resolvedPath.split('.').pop()?.toLowerCase() ?? 'png';
        const mime =
          ext === 'svg'
            ? 'image/svg+xml'
            : ext === 'jpg' || ext === 'jpeg'
              ? 'image/jpeg'
              : ext === 'webp'
                ? 'image/webp'
                : 'image/png';
        objUrl = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: mime }));
        setUrl(objUrl);
      })
      .catch(() => {
        if (alive) setUrl(null);
      });
    return () => {
      alive = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [project, resolvedPath]);

  if (url) {
    return (
      <img
        src={url}
        alt={relPath || 'figure'}
        style={{
          maxWidth: '100%',
          maxHeight: 260,
          objectFit: 'contain',
          borderRadius: 6,
          background: '#fff',
        }}
      />
    );
  }
  return (
    <div
      style={{
        padding: '18px 24px',
        borderRadius: 8,
        border: '1px dashed var(--orca-border-strong)',
        color: 'var(--orca-fg-muted)',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        fontSize: 13,
      }}
    >
      <ImageIcon size={16} />
      <span>{relPath || '未指定图片路径'}</span>
    </div>
  );
}

interface VisualBlockItemProps {
  block: LatexDocBlock;
  docTitle?: string;
  docAuthor?: string;
  isEditing: boolean;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onCommit: (nextRaw: string) => void;
  onJumpToCode: (line: number) => void;
  onEditTable: (block: LatexDocBlock) => void;
}

function VisualBlockCard({
  block,
  docTitle,
  docAuthor,
  isEditing,
  onStartEdit,
  onCancelEdit,
  onCommit,
  onJumpToCode,
  onEditTable,
}: VisualBlockItemProps) {
  const [draft, setDraft] = useState(block.raw);
  const [preambleOpen, setPreambleOpen] = useState(false);

  useEffect(() => {
    setDraft(block.raw);
  }, [block.raw, isEditing]);

  // 1. Collapsible Preamble Card
  if (block.kind === 'preamble') {
    return (
      <div className="orca-vis-preamble">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer',
          }}
          onClick={() => setPreambleOpen((v) => !v)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 500 }}>
            {preambleOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span>导言区 (Preamble)</span>
            {block.meta?.docClass && (
              <span className="orca-vis-chip">{block.meta.docClass}</span>
            )}
            {block.meta?.packages && block.meta.packages.length > 0 && (
              <span style={{ color: 'var(--orca-fg-muted)', fontWeight: 400 }}>
                · {block.meta.packages.length} 个宏包
              </span>
            )}
          </span>
          <button
            className="orca-mini-pill"
            onClick={(e) => {
              e.stopPropagation();
              onJumpToCode(1);
            }}
          >
            <Code2 size={12} /> 源码查看
          </button>
        </div>

        {preambleOpen && (
          <div style={{ marginTop: 10 }}>
            <textarea
              className="orca-vis-textarea"
              rows={Math.min(14, block.raw.split('\n').length + 1)}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 6 }}>
              <button className="orca-mini-pill" onClick={() => setPreambleOpen(false)}>
                收起
              </button>
              <button
                className="orca-primary-btn"
                style={{ height: 26, fontSize: 12 }}
                onClick={() => {
                  onCommit(draft);
                  setPreambleOpen(false);
                }}
              >
                应用导言区修改
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 2. Title Block (\maketitle)
  if (block.kind === 'titleblock') {
    const cleanTitle = (docTitle || '学术文档标题').replace(/\\textbf\{([^}]*)\}/g, '$1');
    return (
      <div className="orca-vis-titleblock" onDoubleClick={() => onJumpToCode(block.startLine)}>
        <div
          className="orca-vis-doc-title"
          dangerouslySetInnerHTML={{ __html: renderInlineLatexHtml(cleanTitle) }}
        />
        {docAuthor && (
          <div
            className="orca-vis-doc-author"
            dangerouslySetInnerHTML={{ __html: renderInlineLatexHtml(docAuthor) }}
          />
        )}
      </div>
    );
  }

  // Inline Source Editor Mode (for Heading / Math / Paragraph / List / Figure / Raw)
  if (isEditing) {
    const liveMathHtml =
      block.kind === 'math'
        ? (() => {
            const inner = draft
              .replace(/^\s*\\begin\{[a-zA-Z0-9*]+\}/, '')
              .replace(/\\end\{[a-zA-Z0-9*]+\}\s*$/, '')
              .replace(/^\\\[/, '')
              .replace(/\\\]$/, '')
              .replace(/^\$\$/, '')
              .replace(/\$\$$/, '')
              .replace(/\\label\{[^}]+\}/g, '')
              .trim();
            try {
              return katex.renderToString(inner, { throwOnError: false, displayMode: true });
            } catch {
              return '';
            }
          })()
        : null;

    return (
      <div className="orca-vis-editing-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--orca-fg-muted)' }}>
            无损编辑 L{block.startLine}–L{block.endLine}（{formatComboDisplay('Mod+Enter')} 保存 · Esc 取消）
          </span>
          <button className="orca-mini-pill" onClick={() => onJumpToCode(block.startLine)}>
            <Code2 size={12} /> 切回源码行
          </button>
        </div>

        <textarea
          className="orca-vis-textarea"
          autoFocus
          rows={Math.max(3, Math.min(14, draft.split('\n').length + 1))}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              onCommit(draft);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onCancelEdit();
            }
          }}
        />

        {liveMathHtml && (
          <div
            className="orca-vis-math-preview"
            dangerouslySetInnerHTML={{ __html: liveMathHtml }}
          />
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 8 }}>
          <button className="orca-mini-pill" onClick={onCancelEdit}>
            取消
          </button>
          <button
            className="orca-primary-btn"
            style={{ height: 26, fontSize: 12 }}
            onClick={() => onCommit(draft)}
          >
            保存块更改
          </button>
        </div>
      </div>
    );
  }

  // 3. Heading Block
  if (block.kind === 'heading') {
    const size = block.level === 1 ? 23 : block.level === 2 ? 19 : block.level === 3 ? 16.5 : 15;
    return (
      <div className="orca-vis-block" onClick={onStartEdit}>
        <div className="orca-vis-block-tools" onClick={(e) => e.stopPropagation()}>
          <button className="orca-mini-pill" onClick={onStartEdit}>
            <Pencil size={11} /> 编辑
          </button>
          <button className="orca-mini-pill" onClick={() => onJumpToCode(block.startLine)}>
            L{block.startLine}
          </button>
        </div>
        <div
          style={{
            fontSize: size,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            lineHeight: 1.35,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span dangerouslySetInnerHTML={{ __html: renderInlineLatexHtml(block.title || '') }} />
          {block.label && <span className="orca-vis-chip label">#{block.label}</span>}
        </div>
      </div>
    );
  }

  // 4. Display Math Block (Live KaTeX!)
  if (block.kind === 'math') {
    let rendered = '';
    try {
      rendered = katex.renderToString(block.mathExpr || '', {
        throwOnError: false,
        displayMode: true,
      });
    } catch {
      rendered = escapeHtml(block.mathExpr || '');
    }
    return (
      <div className="orca-vis-block math" onClick={onStartEdit}>
        <div className="orca-vis-block-tools" onClick={(e) => e.stopPropagation()}>
          <button className="orca-mini-pill" onClick={onStartEdit}>
            <Sigma size={11} /> 编辑公式
          </button>
          <button className="orca-mini-pill" onClick={() => onJumpToCode(block.startLine)}>
            L{block.startLine}
          </button>
        </div>
        <div style={{ overflowX: 'auto', padding: '6px 0' }} dangerouslySetInnerHTML={{ __html: rendered }} />
        {block.label && (
          <div style={{ textAlign: 'right', marginTop: 2 }}>
            <span className="orca-vis-chip label">#{block.label}</span>
          </div>
        )}
      </div>
    );
  }

  // 5. Table Block (Live Academic Table + 1-Click Visual Table Editor!)
  if (block.kind === 'table') {
    const parsed = parseLatexTable(block.raw);
    return (
      <div className="orca-vis-block table">
        <div className="orca-vis-block-tools">
          <button className="orca-mini-pill accent" onClick={() => onEditTable(block)}>
            <Table2 size={12} /> 可视化编辑表格
          </button>
          <button className="orca-mini-pill" onClick={onStartEdit}>
            源码编辑
          </button>
          <button className="orca-mini-pill" onClick={() => onJumpToCode(block.startLine)}>
            L{block.startLine}
          </button>
        </div>
        {parsed.caption && (
          <div style={{ textAlign: 'center', fontWeight: 600, fontSize: 13.5, marginBottom: 8 }}>
            <span dangerouslySetInnerHTML={{ __html: renderInlineLatexHtml(parsed.caption) }} />
            {parsed.label && (
              <span className="orca-vis-chip label" style={{ marginLeft: 8 }}>
                #{parsed.label}
              </span>
            )}
          </div>
        )}
        <div style={{ overflowX: 'auto' }}>
          <table className={`orca-vis-table ${parsed.booktabs ? 'booktabs' : 'grid'}`}>
            <tbody>
              {parsed.rows.map((row, rIdx) => (
                <tr key={rIdx} className={rIdx === 0 ? 'head-row' : ''}>
                  {row.map((cell, cIdx) => {
                    const align =
                      parsed.alignments[cIdx] === 'r'
                        ? 'right'
                        : parsed.alignments[cIdx] === 'c'
                          ? 'center'
                          : 'left';
                    const CellTag = rIdx === 0 ? 'th' : 'td';
                    return (
                      <CellTag
                        key={cIdx}
                        style={{ textAlign: align }}
                        dangerouslySetInnerHTML={{ __html: renderInlineLatexHtml(cell) }}
                      />
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 6. Figure Block
  if (block.kind === 'figure') {
    return (
      <div className="orca-vis-block figure" onClick={onStartEdit}>
        <div className="orca-vis-block-tools" onClick={(e) => e.stopPropagation()}>
          <button className="orca-mini-pill" onClick={onStartEdit}>
            <Pencil size={11} /> 编辑插图代码
          </button>
          <button className="orca-mini-pill" onClick={() => onJumpToCode(block.startLine)}>
            L{block.startLine}
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <VisualFigureImage relPath={block.imagePath} />
          {block.caption && (
            <div style={{ fontSize: 13, color: 'var(--orca-fg-secondary)', textAlign: 'center' }}>
              图：{block.caption}{' '}
              {block.label && <span className="orca-vis-chip label">#{block.label}</span>}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 7. List Block
  if (block.kind === 'list') {
    const ListTag = block.listOrdered ? 'ol' : 'ul';
    return (
      <div className="orca-vis-block" onClick={onStartEdit}>
        <div className="orca-vis-block-tools" onClick={(e) => e.stopPropagation()}>
          <button className="orca-mini-pill" onClick={onStartEdit}>
            <Pencil size={11} /> 编辑列表
          </button>
          <button className="orca-mini-pill" onClick={() => onJumpToCode(block.startLine)}>
            L{block.startLine}
          </button>
        </div>
        <ListTag style={{ margin: '4px 0', paddingLeft: 22, lineHeight: 1.75 }}>
          {(block.listItems || []).map((item, idx) => (
            <li
              key={idx}
              style={{ marginBottom: 4 }}
              dangerouslySetInnerHTML={{ __html: renderInlineLatexHtml(item) }}
            />
          ))}
        </ListTag>
      </div>
    );
  }

  // 8. Preserved Raw LaTeX / Custom Env / Comment Block (100% lossless!)
  if (block.kind === 'raw-env') {
    return (
      <div className="orca-vis-raw-card" onClick={onStartEdit}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--orca-fg-muted)' }}>
            <FileCode2 size={12} />
            <span>保留原样 LaTeX 块 ({block.envName || 'raw'}) · L{block.startLine}</span>
          </span>
          <button
            className="orca-mini-pill"
            onClick={(e) => {
              e.stopPropagation();
              onStartEdit();
            }}
          >
            编辑
          </button>
        </div>
        <pre className="orca-vis-raw-pre">{block.raw}</pre>
      </div>
    );
  }

  // 9. Prose Paragraph or Abstract
  const isAbstract = block.envName === 'abstract';
  const proseText = isAbstract ? block.title || '' : block.raw;
  return (
    <div className={`orca-vis-block ${isAbstract ? 'abstract' : ''}`} onClick={onStartEdit}>
      <div className="orca-vis-block-tools" onClick={(e) => e.stopPropagation()}>
        <button className="orca-mini-pill" onClick={onStartEdit}>
          <Pencil size={11} /> 编辑段落
        </button>
        <button className="orca-mini-pill" onClick={() => onJumpToCode(block.startLine)}>
          L{block.startLine}
        </button>
      </div>
      {isAbstract && (
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--orca-fg-muted)', marginBottom: 6 }}>
          摘要 (Abstract)
        </div>
      )}
      <p
        style={{ margin: 0, lineHeight: 1.85, fontSize: 15 }}
        dangerouslySetInnerHTML={{ __html: renderInlineLatexHtml(proseText) }}
      />
    </div>
  );
}

export function VisualLatexView() {
  const tabs = useIdeStore((s) => s.tabs);
  const activeTabPath = useIdeStore((s) => s.activeTabPath);
  const updateActiveTabContent = useIdeStore((s) => s.updateActiveTabContent);
  const replaceLinesInActiveTab = useIdeStore((s) => s.replaceLinesInActiveTab);
  const setEditorMode = useIdeStore((s) => s.setEditorMode);
  const jumpToFileLine = useIdeStore((s) => s.jumpToFileLine);
  const openTableEditor = useIdeStore((s) => s.openTableEditor);

  const [editingId, setEditingId] = useState<string | null>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.path === activeTabPath) ?? null,
    [tabs, activeTabPath]
  );

  const blocks = useMemo(
    () => (activeTab && !activeTab.isBinary ? parseLatexBlocks(activeTab.content) : []),
    [activeTab]
  );

  const preambleMeta = useMemo(
    () => blocks.find((b) => b.kind === 'preamble')?.meta,
    [blocks]
  );

  if (!activeTab) return null;

  const insertBlockBeforeEndDoc = (snippet: string) => {
    const content = activeTab.content;
    const endIdx = content.lastIndexOf('\\end{document}');
    let next: string;
    if (endIdx >= 0) {
      next = `${content.slice(0, endIdx).trimEnd()}\n\n${snippet}\n\n${content.slice(endIdx)}`;
    } else {
      next = `${content.trimEnd()}\n\n${snippet}\n`;
    }
    updateActiveTabContent(activeTab.path, next);
  };

  return (
    <div className="orca-vis-container">
      {/* Calm Visual Quick-Insert Strip */}
      <div className="orca-vis-toolbar">
        <span style={{ fontSize: 12, color: 'var(--orca-fg-muted)', marginRight: 4 }}>
          无损可视化编辑 · 点击任意块直接修改
        </span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
          <button
            className="orca-mini-pill"
            onClick={() => insertBlockBeforeEndDoc('\\section{新章节}\n在这里输入正文内容。')}
          >
            <Heading2 size={12} /> 章节
          </button>
          <button
            className="orca-mini-pill"
            onClick={() =>
              insertBlockBeforeEndDoc('\\begin{equation}\n  E = mc^2\n\\end{equation}')
            }
          >
            <Sigma size={12} /> 公式
          </button>
          <button
            className="orca-mini-pill"
            onClick={() => openTableEditor({})}
          >
            <Table2 size={12} /> 可视化表格
          </button>
          <button
            className="orca-mini-pill"
            onClick={() =>
              insertBlockBeforeEndDoc('\\begin{itemize}\n  \\item 要点一\n  \\item 要点二\n\\end{itemize}')
            }
          >
            <List size={12} /> 列表
          </button>
        </div>
      </div>

      {/* Document Canvas */}
      <div className="orca-vis-scroll">
        <div className="orca-vis-paper">
          {blocks.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--orca-fg-muted)', fontSize: 13.5 }}>
              当前文档为空，点击上方工具栏插入章节、公式或表格，或切换至「源码」编辑。
            </div>
          ) : (
            blocks.map((block) => (
              <VisualBlockCard
                key={block.id}
                block={block}
                docTitle={preambleMeta?.docTitle}
                docAuthor={preambleMeta?.docAuthor}
                isEditing={editingId === block.id}
                onStartEdit={() => setEditingId(block.id)}
                onCancelEdit={() => setEditingId(null)}
                onCommit={(nextRaw) => {
                  replaceLinesInActiveTab(block.startLine, block.endLine, nextRaw);
                  setEditingId(null);
                }}
                onJumpToCode={(line) => {
                  setEditorMode('code');
                  void jumpToFileLine(activeTab.path, line, 1);
                }}
                onEditTable={(tblBlock) => {
                  openTableEditor({
                    initialTex: tblBlock.raw,
                    replaceRange: {
                      startLine: tblBlock.startLine,
                      endLine: tblBlock.endLine,
                    },
                  });
                }}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
