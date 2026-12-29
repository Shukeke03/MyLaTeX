import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  GitFork,
  Info,
  PackagePlus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';

import { formatComboDisplay } from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';

export function DiagnosticsPane({ height }: { height: number }) {
  const compileResult = useIdeStore((s) => s.compileResult);
  const lintDiagnostics = useIdeStore((s) => s.lintDiagnostics);
  const lspReferences = useIdeStore((s) => s.lspReferences);
  const bottomPanelTab = useIdeStore((s) => s.bottomPanelTab);
  const setBottomPanelTab = useIdeStore((s) => s.setBottomPanelTab);
  const setBottomPanelOpen = useIdeStore((s) => s.setBottomPanelOpen);
  const jumpToFileLine = useIdeStore((s) => s.jumpToFileLine);
  const installMissingPackage = useIdeStore((s) => s.installMissingPackage);
  const applyQuickFix = useIdeStore((s) => s.applyQuickFix);
  const diagnoseErrorWithAi = useIdeStore((s) => s.diagnoseErrorWithAi);

  const [filter, setFilter] = useState<'all' | 'error' | 'warning' | 'lint'>('all');
  const [logQuery, setLogQuery] = useState('');

  const allDiagnostics = useMemo(
    () => [...(compileResult?.diagnostics ?? []), ...lintDiagnostics],
    [compileResult, lintDiagnostics]
  );

  const items = useMemo(() => {
    if (filter === 'all') return allDiagnostics;
    if (filter === 'lint') {
      return allDiagnostics.filter((d) => d.category === 'ChkTeX' || d.category === 'Spellcheck');
    }
    return allDiagnostics.filter((d) => d.severity === filter);
  }, [allDiagnostics, filter]);

  const filteredRawLog = useMemo(() => {
    const raw = compileResult?.rawLog ?? '';
    if (!logQuery.trim()) return raw;
    const q = logQuery.toLowerCase();
    return raw
      .split('\n')
      .filter((line) => line.toLowerCase().includes(q))
      .join('\n');
  }, [compileResult, logQuery]);

  const totalProblems = allDiagnostics.length;

  return (
    <section className="orca-bottom-drawer" style={{ height }}>
      <div className="orca-drawer-header">
        <div className="orca-drawer-tabs">
          <button
            className={`orca-drawer-tab ${bottomPanelTab === 'problems' ? 'active' : ''}`}
            onClick={() => setBottomPanelTab('problems')}
          >
            <span>问题</span>
            <span
              className={`orca-count-badge ${(compileResult?.errorCount ?? 0) > 0 ? 'error' : ''}`}
            >
              {totalProblems}
            </span>
          </button>

          <button
            className={`orca-drawer-tab ${bottomPanelTab === 'output' ? 'active' : ''}`}
            onClick={() => setBottomPanelTab('output')}
          >
            <span>编译日志</span>
          </button>

          <button
            className={`orca-drawer-tab ${bottomPanelTab === 'references' ? 'active' : ''}`}
            onClick={() => setBottomPanelTab('references')}
          >
            <span>符号引用</span>
            {lspReferences.length > 0 && (
              <span className="orca-count-badge">{lspReferences.length}</span>
            )}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {bottomPanelTab === 'problems' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              {(['all', 'error', 'warning', 'lint'] as const).map((k) => (
                <button
                  key={k}
                  className="orca-mini-pill"
                  style={{
                    background: filter === k ? 'var(--orca-surface)' : undefined,
                    color: filter === k ? 'var(--orca-fg)' : undefined,
                  }}
                  onClick={() => setFilter(k)}
                >
                  {k === 'all'
                    ? `全部 (${allDiagnostics.length})`
                    : k === 'error'
                      ? `错误 (${compileResult?.errorCount ?? 0})`
                      : k === 'warning'
                        ? `警告 (${compileResult?.warningCount ?? 0})`
                        : `ChkTeX·拼写 (${lintDiagnostics.length})`}
                </button>
              ))}
            </div>
          ) : bottomPanelTab === 'output' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Search size={13} color="var(--orca-fg-muted)" />
              <input
                className="orca-input"
                style={{ width: 170, height: 26, fontSize: 12 }}
                value={logQuery}
                onChange={(e) => setLogQuery(e.target.value)}
                placeholder="筛选日志..."
              />
            </div>
          ) : null}

          <button
            className="orca-icon-btn"
            style={{ width: 26, height: 26 }}
            onClick={() => setBottomPanelOpen(false)}
            title={`关闭抽屉 (${formatComboDisplay('Mod+j')})`}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {bottomPanelTab === 'problems' ? (
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {!compileResult && lintDiagnostics.length === 0 ? (
            <div style={{ padding: '14px 16px', color: 'var(--orca-fg-muted)', fontSize: 13 }}>
              按 {formatComboDisplay('Mod+s')} 触发编译或编辑文档后将在此显示所有错误、ChkTeX 排版建议与拼写检查结果。
            </div>
          ) : items.length === 0 ? (
            <div
              style={{
                padding: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: 'var(--orca-success)',
                fontSize: 13,
              }}
            >
              <CheckCircle2 size={15} />
              <span>
                当前无待处理问题
                {compileResult
                  ? `（${compileResult.engineUsed} · ${(compileResult.elapsedMs / 1000).toFixed(2)}s）`
                  : ''}
                。
              </span>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="orca-problem-row"
                onClick={() => {
                  if (item.file && item.line) {
                    void jumpToFileLine(item.file, item.line);
                  }
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {item.severity === 'error' ? (
                    <AlertCircle size={14} color="var(--orca-danger)" style={{ flexShrink: 0 }} />
                  ) : item.severity === 'warning' ? (
                    <AlertTriangle size={14} color="var(--orca-warning)" style={{ flexShrink: 0 }} />
                  ) : (
                    <Info size={14} color="var(--orca-accent)" style={{ flexShrink: 0 }} />
                  )}
                  <span style={{ fontSize: 13, flex: 1 }}>{item.message}</span>
                  {item.severity !== 'info' && (
                    <button
                      className="orca-mini-pill"
                      style={{ height: 24, fontSize: 11.5, padding: '0 8px' }}
                      title="使用 OpenAI / Google AI Studio 解释此报错并给出修复方案"
                      onClick={(e) => {
                        e.stopPropagation();
                        diagnoseErrorWithAi(item);
                      }}
                    >
                      <Sparkles size={11} color="var(--orca-accent)" />
                      <span>AI 诊断</span>
                    </button>
                  )}
                  {item.quickFix && (
                    <button
                      className="orca-mini-pill accent"
                      style={{ height: 24, fontSize: 11.5, padding: '0 8px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        void applyQuickFix(item);
                      }}
                    >
                      <Sparkles size={11} />
                      <span>{item.quickFix.label}</span>
                    </button>
                  )}
                  {item.missingPackage && (
                    <button
                      className="orca-primary-btn"
                      style={{ height: 24, fontSize: 12, padding: '0 9px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        void installMissingPackage(item.missingPackage!);
                      }}
                    >
                      <PackagePlus size={12} />
                      <span>安装 {item.missingPackage}</span>
                    </button>
                  )}
                  <span
                    style={{
                      fontSize: 11.5,
                      color: 'var(--orca-fg-muted)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    {item.file
                      ? `${item.file}${item.line ? `:${item.line}` : ''}`
                      : item.category}
                  </span>
                </div>
                {item.hint && (
                  <div style={{ paddingLeft: 22, fontSize: 12, color: 'var(--orca-success)' }}>
                    💡 {item.hint}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : bottomPanelTab === 'references' ? (
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {lspReferences.length === 0 ? (
            <div style={{ padding: '14px 16px', color: 'var(--orca-fg-muted)', fontSize: 13 }}>
              将光标置于 <code>\label</code> / <code>\ref</code> / <code>\cite</code> 上并按{' '}
              <code>⇧F12</code>，即可在此查看跨文件全部引用。
            </div>
          ) : (
            lspReferences.map((loc, idx) => (
              <div
                key={`${loc.file}-${loc.line}-${idx}`}
                className="orca-problem-row"
                onClick={() => void jumpToFileLine(loc.file, loc.line, loc.column)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <GitFork size={13} color="var(--orca-accent)" />
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, flex: 1 }}>
                    {loc.preview || '(空行)'}
                  </span>
                  <span style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)', fontFamily: 'var(--font-mono)' }}>
                    {loc.file}:{loc.line}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <pre className="orca-raw-log">{filteredRawLog || '暂无编译输出日志'}</pre>
      )}
    </section>
  );
}
