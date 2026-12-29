import { useEffect, useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ClipboardPaste,
  Columns3,
  Plus,
  Rows3,
  Table2,
  Trash2,
  X,
} from 'lucide-react';

import { useIdeStore } from '../../store/useIdeStore';
import {
  createDefaultTable,
  parseLatexTable,
  parseSpreadsheetPaste,
  serializeLatexTable,
  type ColAlign,
  type ParsedLatexTable,
} from '../editor/latexTableUtils';

export function TableEditorModal() {
  const ctx = useIdeStore((s) => s.tableEditorContext);
  const closeTableEditor = useIdeStore((s) => s.closeTableEditor);
  const insertTextInEditor = useIdeStore((s) => s.insertTextInEditor);
  const replaceLinesInActiveTab = useIdeStore((s) => s.replaceLinesInActiveTab);
  const activeTabPath = useIdeStore((s) => s.activeTabPath);
  const tabs = useIdeStore((s) => s.tabs);
  const editorMode = useIdeStore((s) => s.editorMode);
  const updateActiveTabContent = useIdeStore((s) => s.updateActiveTabContent);
  const showToast = useIdeStore((s) => s.showToast);

  const [table, setTable] = useState<ParsedLatexTable>(createDefaultTable);
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');

  useEffect(() => {
    if (!ctx) return;
    if (ctx.initialTex) {
      setTable(parseLatexTable(ctx.initialTex));
    } else {
      setTable(createDefaultTable());
    }
    setPasteBoxOpen(false);
    setPasteText('');
  }, [ctx]);

  const generatedTex = useMemo(() => serializeLatexTable(table), [table]);

  if (!ctx) return null;

  const updateCell = (r: number, c: number, value: string) => {
    setTable((prev) => ({
      ...prev,
      rows: prev.rows.map((row, rIdx) =>
        rIdx === r ? row.map((cell, cIdx) => (cIdx === c ? value : cell)) : row
      ),
    }));
  };

  const addRow = () => {
    setTable((prev) => ({
      ...prev,
      rows: [...prev.rows, Array(prev.alignments.length).fill('')],
    }));
  };

  const removeRow = (rIdx: number) => {
    if (table.rows.length <= 1) return;
    setTable((prev) => ({
      ...prev,
      rows: prev.rows.filter((_, idx) => idx !== rIdx),
    }));
  };

  const addColumn = () => {
    setTable((prev) => ({
      ...prev,
      alignments: [...prev.alignments, 'c'],
      rows: prev.rows.map((row) => [...row, '']),
    }));
  };

  const removeColumn = (cIdx: number) => {
    if (table.alignments.length <= 1) return;
    setTable((prev) => ({
      ...prev,
      alignments: prev.alignments.filter((_, idx) => idx !== cIdx),
      rows: prev.rows.map((row) => row.filter((_, idx) => idx !== cIdx)),
    }));
  };

  const cycleAlign = (cIdx: number) => {
    const order: ColAlign[] = ['l', 'c', 'r'];
    setTable((prev) => ({
      ...prev,
      alignments: prev.alignments.map((a, idx) =>
        idx === cIdx ? order[(order.indexOf(a) + 1) % order.length] : a
      ),
    }));
  };

  const applyPaste = () => {
    const grid = parseSpreadsheetPaste(pasteText);
    if (grid.length === 0) return;
    const cols = grid[0].length;
    setTable((prev) => ({
      ...prev,
      rows: grid,
      alignments: Array.from({ length: cols }, (_, idx) => (idx === 0 ? 'l' : 'c')),
    }));
    setPasteBoxOpen(false);
    setPasteText('');
    showToast(`已从剪贴板导入 ${grid.length} 行 × ${cols} 列数据`, 'success');
  };

  const handleApply = () => {
    if (ctx.replaceRange) {
      replaceLinesInActiveTab(ctx.replaceRange.startLine, ctx.replaceRange.endLine, generatedTex);
      showToast('已更新 LaTeX 表格源码', 'success');
    } else if (editorMode === 'visual' && activeTabPath) {
      const tab = tabs.find((t) => t.path === activeTabPath);
      if (tab && !tab.isBinary) {
        const endIdx = tab.content.lastIndexOf('\\end{document}');
        const next =
          endIdx >= 0
            ? `${tab.content.slice(0, endIdx).trimEnd()}\n\n${generatedTex}\n\n${tab.content.slice(endIdx)}`
            : `${tab.content.trimEnd()}\n\n${generatedTex}\n`;
        updateActiveTabContent(tab.path, next);
      }
      showToast('已插入可视化表格到文档', 'success');
    } else {
      insertTextInEditor(`\n${generatedTex}\n`);
      showToast('已插入 LaTeX 表格代码', 'success');
    }
    closeTableEditor();
  };

  return (
    <div className="modal-backdrop" onClick={closeTableEditor}>
      <div
        className="modal-box"
        style={{ width: 820, maxWidth: '94vw', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Table2 size={18} color="var(--orca-accent)" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              可视化 LaTeX 表格编辑器
            </h3>
          </div>
          <button className="orca-icon-btn" onClick={closeTableEditor}>
            <X size={16} />
          </button>
        </div>

        {/* Style & Action Toolbar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button className="orca-mini-pill" onClick={addRow}>
              <Rows3 size={13} /> + 添加行
            </button>
            <button className="orca-mini-pill" onClick={addColumn}>
              <Columns3 size={13} /> + 添加列
            </button>
            <button
              className={`orca-mini-pill ${pasteBoxOpen ? 'accent' : ''}`}
              onClick={() => setPasteBoxOpen((v) => !v)}
            >
              <ClipboardPaste size={13} /> 从 Excel / CSV 粘贴
            </button>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={table.booktabs}
                onChange={(e) => setTable((p) => ({ ...p, booktabs: e.target.checked }))}
              />
              <span>学术三线表 (booktabs)</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={table.wrapInTableEnv}
                onChange={(e) => setTable((p) => ({ ...p, wrapInTableEnv: e.target.checked }))}
              />
              <span>包裹 table 浮动体</span>
            </label>
          </div>
        </div>

        {pasteBoxOpen && (
          <div
            style={{
              marginBottom: 12,
              padding: 10,
              borderRadius: 9,
              border: '1px solid var(--orca-border-strong)',
              background: 'var(--orca-chrome)',
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--orca-fg-secondary)', marginBottom: 6 }}>
              直接从 Excel / Numbers 复制单元格，或粘贴逗号分隔的 CSV 数据：
            </div>
            <textarea
              className="orca-vis-textarea"
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'Model\tAcc(%)\tF1\nResNet-50\t88.1\t0.87\nOurs\t93.4\t0.93'}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 6 }}>
              <button className="orca-mini-pill" onClick={() => setPasteBoxOpen(false)}>
                取消
              </button>
              <button className="orca-primary-btn" style={{ height: 26, fontSize: 12 }} onClick={applyPaste}>
                解析并填充表格
              </button>
            </div>
          </div>
        )}

        {/* Caption & Label Inputs */}
        {table.wrapInTableEnv && (
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10, marginBottom: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--orca-fg-secondary)', marginBottom: 4 }}>
                表注标题 (\caption)
              </label>
              <input
                className="orca-input"
                value={table.caption}
                onChange={(e) => setTable((p) => ({ ...p, caption: e.target.value }))}
                placeholder="实验结果性能对比"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--orca-fg-secondary)', marginBottom: 4 }}>
                交叉引用标签 (\label)
              </label>
              <input
                className="orca-input"
                value={table.label}
                onChange={(e) => setTable((p) => ({ ...p, label: e.target.value }))}
                placeholder="tab:results"
              />
            </div>
          </div>
        )}

        {/* Interactive Editable Spreadsheet Grid */}
        <div
          style={{
            flex: 1,
            minHeight: 160,
            overflow: 'auto',
            borderRadius: 10,
            border: '1px solid var(--orca-border)',
            background: 'var(--orca-bg)',
            padding: 10,
          }}
        >
          <table className="orca-table-editor-grid">
            <thead>
              <tr>
                <th style={{ width: 32 }} />
                {table.alignments.map((align, cIdx) => (
                  <th key={cIdx}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                      <button
                        className="orca-mini-pill"
                        style={{ height: 22, padding: '0 6px', fontSize: 11 }}
                        onClick={() => cycleAlign(cIdx)}
                        title="点击切换列对齐方式（左/中/右）"
                      >
                        {align === 'l' ? (
                          <AlignLeft size={12} />
                        ) : align === 'c' ? (
                          <AlignCenter size={12} />
                        ) : (
                          <AlignRight size={12} />
                        )}
                        <span>{align === 'l' ? '左' : align === 'c' ? '中' : '右'}</span>
                      </button>
                      {table.alignments.length > 1 && (
                        <button
                          className="orca-icon-btn"
                          style={{ width: 20, height: 20 }}
                          onClick={() => removeColumn(cIdx)}
                          title="删除此列"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  <td style={{ textAlign: 'center', color: 'var(--orca-fg-muted)', fontSize: 11.5 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
                      <span>{rIdx === 0 ? '头' : rIdx}</span>
                      {table.rows.length > 1 && (
                        <button
                          className="orca-icon-btn"
                          style={{ width: 18, height: 18 }}
                          onClick={() => removeRow(rIdx)}
                          title="删除此行"
                        >
                          <Trash2 size={10} />
                        </button>
                      )}
                    </div>
                  </td>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx}>
                      <input
                        className="orca-table-cell-input"
                        style={{
                          fontWeight: rIdx === 0 ? 600 : 400,
                          textAlign:
                            table.alignments[cIdx] === 'r'
                              ? 'right'
                              : table.alignments[cIdx] === 'c'
                                ? 'center'
                                : 'left',
                        }}
                        value={cell}
                        onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                        onPaste={(e) => {
                          const txt = e.clipboardData.getData('text/plain');
                          if (txt.includes('\t') || txt.includes('\n')) {
                            e.preventDefault();
                            const grid = parseSpreadsheetPaste(txt);
                            if (grid.length > 0) {
                              setTable((prev) => ({
                                ...prev,
                                rows: grid,
                                alignments: Array.from(
                                  { length: grid[0].length },
                                  (_, idx) => (idx === 0 ? 'l' : 'c')
                                ),
                              }));
                            }
                          }
                        }}
                        placeholder={rIdx === 0 ? `列 ${cIdx + 1}` : ''}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Live LaTeX Preview */}
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: 'pointer', fontSize: 12.5, color: 'var(--orca-fg-secondary)' }}>
            查看生成的 LaTeX 表格源码
          </summary>
          <pre
            className="orca-raw-log"
            style={{
              marginTop: 6,
              maxHeight: 150,
              borderRadius: 8,
              border: '1px solid var(--orca-border)',
              background: 'var(--orca-chrome)',
            }}
          >
            {generatedTex}
          </pre>
        </details>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button className="orca-mini-pill" style={{ height: 32, padding: '0 14px' }} onClick={closeTableEditor}>
            取消
          </button>
          <button
            className="orca-primary-btn"
            style={{ height: 32, padding: '0 16px' }}
            onClick={handleApply}
          >
            <Plus size={14} />
            <span>{ctx.replaceRange ? '更新表格源码' : '插入到文档'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
