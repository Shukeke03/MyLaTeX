import {
  BookText,
  CheckCircle2,
  FileText,
  FolderOpen,
  LayoutTemplate,
  Upload,
  XCircle,
} from 'lucide-react';

import { useIdeStore } from '../../store/useIdeStore';

export function WelcomeScreen() {
  const texRuntime = useIdeStore((s) => s.texRuntime);
  const recentProjects = useIdeStore((s) => s.recentProjects);
  const openProjectFolder = useIdeStore((s) => s.openProjectFolder);
  const openFolderViaDialog = useIdeStore((s) => s.openFolderViaDialog);
  const createAndOpenStarter = useIdeStore((s) => s.createAndOpenStarter);
  const importOverleafZipViaDialog = useIdeStore((s) => s.importOverleafZipViaDialog);
  const setTemplateGalleryOpen = useIdeStore((s) => s.setTemplateGalleryOpen);
  const setRuntimeManagerOpen = useIdeStore((s) => s.setRuntimeManagerOpen);

  return (
    <div className="orca-welcome">
      <div className="orca-welcome-inner">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 30, fontWeight: 700, letterSpacing: '-0.03em' }}>
              MyLaTeX
            </h1>
            <p style={{ margin: '6px 0 0', fontSize: 15, color: 'var(--orca-fg-secondary)' }}>
              离线、即开即用、专注纯净的 LaTeX 桌面写作工作室
            </p>
          </div>

          <button
            onClick={() => setRuntimeManagerOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 13px',
              borderRadius: 999,
              border: '1px solid var(--orca-border)',
              background: 'var(--orca-chrome)',
              fontSize: 13,
              fontWeight: 500,
              whiteSpace: 'nowrap',
              flexShrink: 0,
              color: texRuntime?.available ? 'var(--orca-success)' : 'var(--orca-danger)',
            }}
            title={
              texRuntime?.available
                ? `${texRuntime.version} (${texRuntime.binDir}) — 点击管理离线运行时`
                : '未检测到 TeX 环境 — 点击导入离线包'
            }
          >
            {texRuntime?.available ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
            <span>{texRuntime?.available ? 'TeX Live 已就绪' : '配置 TeX 运行时'}</span>
          </button>
        </div>

        <div className="orca-welcome-cards">
          <button className="orca-card-btn" onClick={() => setTemplateGalleryOpen(true)}>
            <div className="orca-card-icon">
              <LayoutTemplate size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14.5 }}>官方顶刊与 CCF-A 模板库</div>
              <div style={{ fontSize: 12.5, color: 'var(--orca-fg-secondary)', marginTop: 4, lineHeight: 1.5 }}>
                原版内置 Springer Nature (sn-jnl)、Science 及 NeurIPS、ICML、ICLR、CVPR、ACL、AAAI、ACM、IEEE 等 12 套官方模板。
              </div>
            </div>
          </button>

          <button className="orca-card-btn" onClick={() => void createAndOpenStarter('neurips')}>
            <div className="orca-card-icon">
              <FileText size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14.5 }}>快速新建 NeurIPS (CCF-A) 论文</div>
              <div style={{ fontSize: 12.5, color: 'var(--orca-fg-secondary)', marginTop: 4, lineHeight: 1.5 }}>
                标准多文件顶会结构，内置公式、算法伪代码、三线表与 BibTeX，离线即编即看。
              </div>
            </div>
          </button>

          <button className="orca-card-btn" onClick={() => void openFolderViaDialog()}>
            <div className="orca-card-icon">
              <FolderOpen size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14.5 }}>打开本地项目文件夹</div>
              <div style={{ fontSize: 12.5, color: 'var(--orca-fg-secondary)', marginTop: 4, lineHeight: 1.5 }}>
                自动识别主文件与编译引擎，隐藏隔离构建目录保持源码干净。
              </div>
            </div>
          </button>

          <button className="orca-card-btn" onClick={() => void importOverleafZipViaDialog()}>
            <div className="orca-card-icon">
              <Upload size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14.5 }}>导入 Overleaf .zip 项目</div>
              <div style={{ fontSize: 12.5, color: 'var(--orca-fg-secondary)', marginTop: 4, lineHeight: 1.5 }}>
                无缝导入从 Overleaf 导出的项目包，并随时导出纯净兼容包。
              </div>
            </div>
          </button>
        </div>

        {recentProjects.length > 0 && (
          <div style={{ marginTop: 28 }}>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--orca-fg-muted)',
                marginBottom: 8,
                paddingLeft: 4,
              }}
            >
              最近打开
            </div>
            <div
              style={{
                borderRadius: 12,
                border: '1px solid var(--orca-border)',
                background: 'var(--orca-chrome)',
                padding: 6,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              {recentProjects.map((rp) => (
                <button
                  key={rp.rootPath}
                  className="orca-menu-item"
                  style={{ padding: '9px 12px', gap: 12 }}
                  onClick={() => void openProjectFolder(rp.rootPath)}
                  title={rp.rootPath}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      fontWeight: 500,
                      flexShrink: 0,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <BookText size={15} color="var(--orca-accent)" />
                    <span>{rp.name}</span>
                  </span>
                  <span
                    style={{
                      fontSize: 12,
                      color: 'var(--orca-fg-muted)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      minWidth: 0,
                    }}
                  >
                    {rp.rootPath}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
