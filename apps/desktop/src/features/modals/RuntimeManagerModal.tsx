import { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  FolderOpen,
  Package,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';

import { ipc } from '../../lib/ipc';
import { useIdeStore } from '../../store/useIdeStore';
import type { PackageLookupResult } from '../../types/ide';

export function RuntimeManagerModal() {
  const open = useIdeStore((s) => s.runtimeManagerOpen);
  const setOpen = useIdeStore((s) => s.setRuntimeManagerOpen);
  const texRuntime = useIdeStore((s) => s.texRuntime);
  const allRuntimes = useIdeStore((s) => s.allRuntimes);
  const lspStatus = useIdeStore((s) => s.lspStatus);
  const refreshRuntimes = useIdeStore((s) => s.refreshRuntimes);
  const switchTexRuntime = useIdeStore((s) => s.switchTexRuntime);
  const importTexpackViaDialog = useIdeStore((s) => s.importTexpackViaDialog);
  const installMissingPackage = useIdeStore((s) => s.installMissingPackage);

  const [pkgQuery, setPkgQuery] = useState('');
  const [pkgResult, setPkgResult] = useState<PackageLookupResult | null>(null);
  const [pkgSearched, setPkgSearched] = useState(false);

  if (!open) return null;

  const handleLookup = async () => {
    if (!pkgQuery.trim()) return;
    const found = await ipc.lookupMissingPackage(pkgQuery.trim());
    setPkgResult(found);
    setPkgSearched(true);
  };

  const handlePickCustomDir = async () => {
    const dir = await ipc.pickFolder('选择自定义 TeX Live bin 目录（含 pdflatex / latexmk）');
    if (dir) {
      await switchTexRuntime(dir);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div
        className="modal-box"
        style={{ width: 660, maxHeight: '84vh', display: 'flex', flexDirection: 'column', gap: 14 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 16 }}>
            <Cpu size={18} color="var(--orca-accent)" />
            <span>TeX 离线运行时 &amp; 宏包管理中心</span>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              className="orca-icon-btn"
              title="重新扫描本机与托管离线 TeX"
              onClick={() => void refreshRuntimes()}
            >
              <RefreshCw size={14} />
            </button>
            <button className="orca-icon-btn" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 10,
            padding: 13,
            borderRadius: 10,
            background: 'var(--orca-chrome)',
            border: '1px solid var(--orca-border)',
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)' }}>当前激活 TeX 引擎</div>
            <div style={{ fontWeight: 600, marginTop: 3 }}>
              {texRuntime?.available ? texRuntime.source : '未检测到 TeX'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)', marginTop: 2 }}>
              {texRuntime?.binDir || '请导入标准离线包 (.texpack.tar.gz)'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)' }}>
              texlab LSP &amp; 离线宏包索引
            </div>
            <div
              style={{
                fontWeight: 600,
                marginTop: 3,
                color: texRuntime?.hasTexlab ? 'var(--orca-success)' : 'var(--orca-warning)',
              }}
            >
              {lspStatus?.running
                ? `${lspStatus.version} (运行中)`
                : texRuntime?.hasTexlab
                  ? 'texlab 已就绪（打开项目自动启用）'
                  : '未检测到 texlab'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)', marginTop: 2 }}>
              内置离线索引：{texRuntime?.tlpdbIndexedFiles.toLocaleString() ?? 0} 个 TeX 文件 / 4,778 宏包
            </div>
          </div>
        </div>

        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 8,
            }}
          >
            <strong style={{ fontSize: 13.5 }}>可用 TeX 运行时</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="orca-ghost-btn" onClick={() => void handlePickCustomDir()}>
                <FolderOpen size={13} />
                <span>指定自定义 bin...</span>
              </button>
              <button className="orca-primary-btn" onClick={() => void importTexpackViaDialog()}>
                <Upload size={13} />
                <span>导入离线 .texpack 包</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 170, overflowY: 'auto' }}>
            {allRuntimes.map((rt) => (
              <div
                key={rt.binDir}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  borderRadius: 9,
                  border: `1px solid ${rt.isActive ? 'var(--orca-accent)' : 'var(--orca-border)'}`,
                  background: rt.isActive ? 'var(--orca-accent-soft)' : 'var(--orca-chrome)',
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    {rt.isActive && <CheckCircle2 size={14} color="var(--orca-accent)" />}
                    <span>{rt.source}</span>
                    {rt.isRelocatable && <span className="orca-pill-tag">离线独立包</span>}
                  </div>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: 'var(--orca-fg-muted)',
                      fontFamily: 'var(--font-mono)',
                      marginTop: 2,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {rt.binDir}
                  </div>
                </div>

                {!rt.isActive ? (
                  <button
                    className="orca-ghost-btn"
                    style={{ border: '1px solid var(--orca-border)' }}
                    onClick={() => void switchTexRuntime(rt.binDir)}
                  >
                    设为当前
                  </button>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--orca-accent)', fontWeight: 600 }}>使用中</span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div style={{ borderTop: '1px solid var(--orca-border)', paddingTop: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5, marginBottom: 8 }}>
            <Package size={15} color="var(--orca-success)" />
            <span>离线宏包反查器（输入报错缺失的 .sty / .cls / .bst 文件名）</span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleLookup();
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              className="orca-input"
              value={pkgQuery}
              onChange={(e) => setPkgQuery(e.target.value)}
              placeholder="例如：siunitx.sty / IEEEtran.cls / gbt7714.bst"
            />
            <button type="submit" className="orca-primary-btn">
              <Search size={13} />
              <span>离线查询</span>
            </button>
          </form>

          {pkgSearched && (
            <div
              style={{
                marginTop: 8,
                padding: '10px 12px',
                borderRadius: 9,
                background: 'var(--orca-chrome)',
                border: '1px solid var(--orca-border)',
                fontSize: 12.5,
              }}
            >
              {pkgResult ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div>
                    <div>
                      文件 <code>{pkgResult.filename}</code> 属于宏包{' '}
                      <strong style={{ color: 'var(--orca-accent)' }}>{pkgResult.packageName}</strong>
                    </div>
                    {pkgResult.description && (
                      <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)', marginTop: 2 }}>
                        {pkgResult.description}
                      </div>
                    )}
                  </div>
                  <button
                    className="orca-primary-btn"
                    onClick={() => void installMissingPackage(pkgResult.packageName)}
                  >
                    tlmgr 安装
                  </button>
                </div>
              ) : (
                <span style={{ color: 'var(--orca-fg-muted)' }}>
                  未在内置 TeX Live 2026 索引中匹配到 `{pkgQuery}`，请检查文件名拼写。
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
