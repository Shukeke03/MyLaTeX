import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Loader2,
  PackageCheck,
  RefreshCw,
  X,
} from 'lucide-react';

import { ipc } from '../../lib/ipc';
import { useIdeStore } from '../../store/useIdeStore';
import type { ArxivExportResult, ArxivReadinessReport } from '../../types/ide';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ArxivExportModal() {
  const open = useIdeStore((s) => s.arxivModalOpen);
  const setOpen = useIdeStore((s) => s.setArxivModalOpen);
  const project = useIdeStore((s) => s.project);
  const mainFile = useIdeStore((s) => s.mainFile);
  const saveAllDirtyFiles = useIdeStore((s) => s.saveAllDirtyFiles);
  const showToast = useIdeStore((s) => s.showToast);

  const [report, setReport] = useState<ArxivReadinessReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lastResult, setLastResult] = useState<ArxivExportResult | null>(null);

  const [stripComments, setStripComments] = useState(true);
  const [includeBbl, setIncludeBbl] = useState(true);
  const [injectPdfoutput, setInjectPdfoutput] = useState(true);
  const [onlyReferenced, setOnlyReferenced] = useState(true);
  const [format, setFormat] = useState<'tar.gz' | 'zip'>('tar.gz');

  const runAnalysis = async () => {
    if (!project || !mainFile) return;
    setLoading(true);
    try {
      await saveAllDirtyFiles();
      const rep = await ipc.analyzeArxivReadiness(project.rootPath, mainFile);
      setReport(rep);
      setInjectPdfoutput(rep.needsPdfoutput);
    } catch (err) {
      showToast(`arXiv 预检失败: ${String(err)}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setLastResult(null);
      void runAnalysis();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open || !project || !mainFile) return null;

  const handleExport = async () => {
    const ext = format === 'tar.gz' ? 'tar.gz' : 'zip';
    const defaultName = `${project.name}-arxiv.${ext}`;
    const outPath = await ipc.pickSavePath(
      '保存 arXiv 投稿清理打包文件',
      defaultName,
      format === 'tar.gz' ? 'arXiv Tarball (.tar.gz)' : 'ZIP Archive (.zip)',
      format === 'tar.gz' ? ['gz'] : ['zip']
    );
    if (!outPath) return;

    setExporting(true);
    try {
      await saveAllDirtyFiles();
      const res = await ipc.buildArxivPackage({
        projectRoot: project.rootPath,
        mainFile,
        outputPath: outPath,
        stripComments,
        includeBbl,
        injectPdfoutput,
        onlyReferencedFiles: onlyReferenced,
        format,
      });
      setLastResult(res);
      showToast(
        `arXiv 投稿包已生成（${res.fileCount} 个文件，${formatBytes(res.archiveSizeBytes)}）`,
        'success'
      );
    } catch (err) {
      showToast(`arXiv 打包失败: ${String(err)}`, 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div
        className="modal-box"
        style={{ width: 680, maxWidth: '94vw', maxHeight: '86vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Archive size={18} color="var(--orca-accent)" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>arXiv 源码自动清理与合规打包器</h3>
          </div>
          <div style={{ display: 'inline-flex', gap: 4 }}>
            <button className="orca-icon-btn" onClick={() => void runAnalysis()} title="重新体检">
              <RefreshCw size={15} />
            </button>
            <button className="orca-icon-btn" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {loading ? (
            <div style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--orca-fg-muted)' }}>
              <Loader2 size={16} className="spin" />
              <span>正在分析项目引用树、.bbl 状态与注释行...</span>
            </div>
          ) : report ? (
            <>
              {/* Summary Metrics */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                <div style={{ padding: 10, borderRadius: 9, background: 'var(--orca-chrome)', border: '1px solid var(--orca-border)' }}>
                  <div style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)' }}>有效引用文件</div>
                  <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>
                    {report.referencedFiles.length} / {report.totalFiles}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 9, background: 'var(--orca-chrome)', border: '1px solid var(--orca-border)' }}>
                  <div style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)' }}>未引用冗余文件</div>
                  <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2, color: report.unusedFiles.length > 0 ? 'var(--orca-warning)' : 'var(--orca-success)' }}>
                    {report.unusedFiles.length}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 9, background: 'var(--orca-chrome)', border: '1px solid var(--orca-border)' }}>
                  <div style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)' }}>可清理注释行</div>
                  <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>
                    {report.commentLineCount}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 9, background: 'var(--orca-chrome)', border: '1px solid var(--orca-border)' }}>
                  <div style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)' }}>预估体积 (≤50MB)</div>
                  <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2, color: 'var(--orca-accent)' }}>
                    {formatBytes(report.totalSizeBytes)}
                  </div>
                </div>
              </div>

              {/* Warnings */}
              {report.warnings.length > 0 ? (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 9,
                    border: '1px solid var(--orca-warning)',
                    background: 'var(--orca-warning-soft)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  {report.warnings.map((w, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 7, fontSize: 12.5, lineHeight: 1.5 }}>
                      <AlertTriangle size={14} color="var(--orca-warning)" style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 9,
                    border: '1px solid var(--orca-border)',
                    background: 'var(--orca-chrome)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 13,
                    color: 'var(--orca-success)',
                  }}
                >
                  <CheckCircle2 size={15} />
                  <span>项目通过全部 arXiv 投稿合规体检！</span>
                </div>
              )}

              {/* Packaging Options */}
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  border: '1px solid var(--orca-border)',
                  background: 'var(--orca-chrome)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 9,
                  fontSize: 13,
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                  <span>自动剥离 `%` 隐私注释行（安全保留 `\%` 与 `% !TEX` 头部指令）</span>
                  <input type="checkbox" checked={stripComments} onChange={(e) => setStripComments(e.target.checked)} />
                </label>

                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                  <span>
                    自动携带编译好的 `.bbl` 参考文献文件{' '}
                    <span style={{ fontSize: 11.5, color: report.bblFound ? 'var(--orca-success)' : 'var(--orca-fg-muted)' }}>
                      ({report.bblFound ? '已就绪' : '未检测到 .bbl'})
                    </span>
                  </span>
                  <input type="checkbox" checked={includeBbl} onChange={(e) => setIncludeBbl(e.target.checked)} />
                </label>

                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                  <span>仅打包被引用的源码、宏包与图片（自动剔除 {report.unusedFiles.length} 个未用文件）</span>
                  <input type="checkbox" checked={onlyReferenced} onChange={(e) => setOnlyReferenced(e.target.checked)} />
                </label>

                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                  <span>在主文件顶部自动注入 `\pdfoutput=1`（arXiv pdfLaTeX 推荐规范）</span>
                  <input type="checkbox" checked={injectPdfoutput} onChange={(e) => setInjectPdfoutput(e.target.checked)} />
                </label>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 }}>
                  <span>归档格式</span>
                  <div className="orca-mode-switch">
                    <button
                      className={`orca-mode-btn ${format === 'tar.gz' ? 'active' : ''}`}
                      onClick={() => setFormat('tar.gz')}
                    >
                      .tar.gz（arXiv 官方推荐）
                    </button>
                    <button
                      className={`orca-mode-btn ${format === 'zip' ? 'active' : ''}`}
                      onClick={() => setFormat('zip')}
                    >
                      .zip
                    </button>
                  </div>
                </div>
              </div>

              {report.unusedFiles.length > 0 && (
                <details style={{ fontSize: 12.5 }}>
                  <summary style={{ cursor: 'pointer', color: 'var(--orca-fg-secondary)' }}>
                    查看 {report.unusedFiles.length} 个将被自动剔除的未引用文件
                  </summary>
                  <div
                    style={{
                      marginTop: 6,
                      padding: 8,
                      borderRadius: 8,
                      border: '1px solid var(--orca-border)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 12,
                      color: 'var(--orca-fg-muted)',
                    }}
                  >
                    {report.unusedFiles.join('\n')}
                  </div>
                </details>
              )}

              {lastResult && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 9,
                    border: '1px solid var(--orca-success)',
                    background: 'var(--orca-chrome)',
                    fontSize: 12.5,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <PackageCheck size={16} color="var(--orca-success)" style={{ flexShrink: 0 }} />
                  <span>
                    已生成：{lastResult.outputPath}（{lastResult.fileCount} 文件 · {formatBytes(lastResult.archiveSizeBytes)} · 清理 {lastResult.strippedCommentLines} 行注释 · 剔除 {lastResult.prunedFileCount} 个冗余文件）
                  </span>
                </div>
              )}
            </>
          ) : null}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button className="orca-mini-pill" style={{ height: 32, padding: '0 14px' }} onClick={() => setOpen(false)}>
            关闭
          </button>
          <button
            className="orca-primary-btn"
            style={{ height: 32, padding: '0 16px' }}
            disabled={exporting || loading || !report}
            onClick={() => void handleExport()}
          >
            {exporting ? <Loader2 size={14} className="spin" /> : <Archive size={14} />}
            <span>生成 arXiv 提交包 (.{format})</span>
          </button>
        </div>
      </div>
    </div>
  );
}
