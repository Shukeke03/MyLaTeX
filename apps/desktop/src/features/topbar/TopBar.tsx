import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  BookMarked,
  Calculator,
  ChevronDown,
  Clock,
  Cpu,
  Download,
  ExternalLink,
  FolderOpen,
  Home,
  Keyboard,
  LayoutTemplate,
  Loader2,
  Moon,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Play,
  RotateCcw,
  Search,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Upload,
} from 'lucide-react';

import { formatComboDisplay } from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';
import type { CompilerEngine } from '../../types/ide';

export function TopBar() {
  const theme = useIdeStore((s) => s.theme);
  const setTheme = useIdeStore((s) => s.setTheme);
  const project = useIdeStore((s) => s.project);
  const sidebarOpen = useIdeStore((s) => s.sidebarOpen);
  const toggleSidebar = useIdeStore((s) => s.toggleSidebar);
  const bottomPanelOpen = useIdeStore((s) => s.bottomPanelOpen);
  const toggleBottomPanel = useIdeStore((s) => s.toggleBottomPanel);
  const pdfPreviewOpen = useIdeStore((s) => s.pdfPreviewOpen);
  const togglePdfPreview = useIdeStore((s) => s.togglePdfPreview);
  const setQuickOpenVisible = useIdeStore((s) => s.setQuickOpenVisible);
  const setTemplateGalleryOpen = useIdeStore((s) => s.setTemplateGalleryOpen);
  const setRuntimeManagerOpen = useIdeStore((s) => s.setRuntimeManagerOpen);
  const setHistoryModalOpen = useIdeStore((s) => s.setHistoryModalOpen);
  const setZoteroModalOpen = useIdeStore((s) => s.setZoteroModalOpen);
  const openAiAssistant = useIdeStore((s) => s.openAiAssistant);
  const toggleAiSidebar = useIdeStore((s) => s.toggleAiSidebar);
  const aiSidebarOpen = useIdeStore((s) => s.aiSidebarOpen);
  const setArxivModalOpen = useIdeStore((s) => s.setArxivModalOpen);
  const setMathPanelOpen = useIdeStore((s) => s.setMathPanelOpen);
  const setKeybindingsModalOpen = useIdeStore((s) => s.setKeybindingsModalOpen);
  const openDetachedPdfWindow = useIdeStore((s) => s.openDetachedPdfWindow);
  const lintEnabled = useIdeStore((s) => s.lintEnabled);
  const setLintEnabled = useIdeStore((s) => s.setLintEnabled);

  const engine = useIdeStore((s) => s.engine);
  const setEngine = useIdeStore((s) => s.setEngine);
  const editorFontSize = useIdeStore((s) => s.editorFontSize);
  const setEditorFontSize = useIdeStore((s) => s.setEditorFontSize);
  const autoCompile = useIdeStore((s) => s.autoCompile);
  const setAutoCompile = useIdeStore((s) => s.setAutoCompile);
  const draftMode = useIdeStore((s) => s.draftMode);
  const setDraftMode = useIdeStore((s) => s.setDraftMode);
  const stopOnFirstError = useIdeStore((s) => s.stopOnFirstError);
  const setStopOnFirstError = useIdeStore((s) => s.setStopOnFirstError);
  const shellEscape = useIdeStore((s) => s.shellEscape);
  const setShellEscape = useIdeStore((s) => s.setShellEscape);
  const isCompiling = useIdeStore((s) => s.isCompiling);
  const compileResult = useIdeStore((s) => s.compileResult);

  const compileCurrentProject = useIdeStore((s) => s.compileCurrentProject);
  const cancelActiveCompile = useIdeStore((s) => s.cancelActiveCompile);
  const openFolderViaDialog = useIdeStore((s) => s.openFolderViaDialog);
  const importOverleafZipViaDialog = useIdeStore((s) => s.importOverleafZipViaDialog);
  const exportOverleafZipViaDialog = useIdeStore((s) => s.exportOverleafZipViaDialog);
  const exportPdfViaDialog = useIdeStore((s) => s.exportPdfViaDialog);
  const fetchWordCount = useIdeStore((s) => s.fetchWordCount);
  const closeProject = useIdeStore((s) => s.closeProject);

  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const errCount = compileResult?.errorCount ?? 0;
  const warnCount = compileResult?.warningCount ?? 0;

  return (
    <header className="orca-header">
      {/* Left: Sidebar Toggle + Clean Project Menu Pill */}
      <div className="orca-header-left">
        {project && (
          <button
            className={`orca-icon-btn ${sidebarOpen ? 'active' : ''}`}
            onClick={toggleSidebar}
            title={`显示/隐藏侧边栏 (${formatComboDisplay('Mod+b')})`}
          >
            <PanelLeft size={16} />
          </button>
        )}

        <div className="dropdown-anchor" ref={menuRef}>
          <button
            className={`orca-brand-pill ${menuOpen ? 'active' : ''}`}
            onClick={() => setMenuOpen((v) => !v)}
            title="项目与文件菜单"
          >
            <span className="orca-logo-mark" style={{ width: 22, fontFamily: 'Georgia, "Times New Roman", serif', fontSize: 11.5, letterSpacing: '-0.04em' }}>LX</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {project ? project.name : 'MyLaTeX'}
            </span>
            <ChevronDown size={14} opacity={0.6} />
          </button>

          {menuOpen && (
            <div className="orca-popover">
              <button
                className="orca-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  void openFolderViaDialog();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <FolderOpen size={14} /> 打开项目文件夹...
                </span>
              </button>
              <button
                className="orca-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  setTemplateGalleryOpen(true);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <LayoutTemplate size={14} /> 顶刊与 CCF-A 模板库...
                </span>
              </button>
              <button
                className="orca-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  void importOverleafZipViaDialog();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Upload size={14} /> 导入 Overleaf .zip...
                </span>
              </button>
              <div className="orca-divider" />
              <button
                className="orca-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  setRuntimeManagerOpen(true);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Cpu size={14} /> TeX 离线运行时与宏包反查...
                </span>
              </button>
              {project && (
                <>
                  <div className="orca-divider" />
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setArxivModalOpen(true);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Archive size={14} /> arXiv 源码清理与合规打包...
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      void exportOverleafZipViaDialog();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Archive size={14} /> 导出纯净 Overleaf .zip...
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      void exportPdfViaDialog();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Download size={14} /> 导出编译产物 PDF...
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      void openDetachedPdfWindow();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <ExternalLink size={14} /> 双屏独立窗口打开 PDF
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setHistoryModalOpen(true);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Clock size={14} /> 版本历史与 Diff 对比...
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setZoteroModalOpen(true);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <BookMarked size={14} /> 本地 Zotero 离线文献同步...
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      openAiAssistant();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Sparkles size={14} /> AI 写作助手 ({formatComboDisplay('Mod+Shift+a')})
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setMathPanelOpen(true);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Sigma size={14} /> 数学公式与学术符号面板 ({formatComboDisplay('Mod+Shift+m')})
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setKeybindingsModalOpen(true);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Keyboard size={14} /> 自定义快捷键与扩展插件 ({formatComboDisplay('Mod+,')})
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      void fetchWordCount();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Calculator size={14} /> 字数统计 (texcount)
                    </span>
                  </button>
                  <div className="orca-divider" />
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      closeProject();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Home size={14} /> 返回开始页
                    </span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Center: Calm Unified Compile Pill (Engine + Compile + Diagnostics Badge) */}
      <div className="orca-header-center">
        {project && (
          <div className="orca-compile-cluster">
            <select
              className="orca-select-clean"
              value={engine}
              onChange={(e) => setEngine(e.target.value as CompilerEngine)}
              title="选择 TeX 编译引擎"
            >
              <option value="pdflatex">pdfLaTeX</option>
              <option value="xelatex">XeLaTeX</option>
              <option value="lualatex">LuaLaTeX</option>
              <option value="latexdvipdf">LaTeX</option>
            </select>

            {isCompiling ? (
              <button
                className="orca-primary-btn busy"
                onClick={() => void cancelActiveCompile()}
                title="点击停止编译"
              >
                <Loader2 size={13} className="spin" />
                <span>编译中</span>
                <Square size={10} />
              </button>
            ) : (
              <button
                className="orca-primary-btn"
                onClick={() => void compileCurrentProject()}
                title={`保存并编译 LaTeX (${formatComboDisplay('Mod+s')})`}
              >
                <Play size={12} fill="currentColor" />
                <span>编译</span>
              </button>
            )}

            <button
              className={`orca-status-pill ${errCount > 0 ? 'has-error' : warnCount > 0 ? 'has-warn' : ''}`}
              onClick={() => toggleBottomPanel('problems')}
              title={`查看问题、编译日志与引用 (${formatComboDisplay('Mod+j')})`}
            >
              {errCount > 0 ? (
                <>
                  <AlertCircle size={13} />
                  <span>{errCount}</span>
                </>
              ) : warnCount > 0 ? (
                <>
                  <AlertTriangle size={13} />
                  <span>{warnCount}</span>
                </>
              ) : (
                <span>日志</span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Right: Quiet Utilities (Quick Open, Settings, Layout, Theme) */}
      <div className="orca-header-right">
        {project && (
          <>
            <button
              className={`orca-icon-btn ${aiSidebarOpen ? 'active' : ''}`}
              onClick={toggleAiSidebar}
              title={`显示/隐藏右侧 AI 助手侧栏 (OpenAI / Google AI Studio, ${formatComboDisplay('Mod+Shift+a')})`}
            >
              <Sparkles size={16} />
            </button>

            <button
              className="orca-icon-btn"
              onClick={() => setHistoryModalOpen(true)}
              title="本地版本历史与 Diff 对比"
            >
              <Clock size={16} />
            </button>

            <button
              className="orca-icon-btn"
              onClick={() => setQuickOpenVisible(true)}
              title={`快速打开文件 (${formatComboDisplay('Mod+p')})`}
            >
              <Search size={16} />
            </button>

            <span style={{ width: 1, height: 15, background: 'var(--orca-border)', margin: '0 3px' }} />

            <div className="dropdown-anchor" ref={settingsRef}>
              <button
                className={`orca-icon-btn ${settingsOpen ? 'active' : ''}`}
                onClick={() => setSettingsOpen((v) => !v)}
                title="编辑器与编译设置"
              >
                <SlidersHorizontal size={16} />
              </button>

              {settingsOpen && (
                <div className="orca-popover align-right" style={{ minWidth: 270, padding: 12 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10 }}>编辑器与编译设置</div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '4px 2px 8px',
                    }}
                  >
                    <span>编辑器字号 ({formatComboDisplay('Mod++')}/{formatComboDisplay('Mod+-')})</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <button
                        className="orca-icon-btn"
                        style={{ width: 24, height: 24, border: '1px solid var(--orca-border)' }}
                        onClick={() => setEditorFontSize(editorFontSize - 1)}
                        title="减小字号"
                      >
                        -
                      </button>
                      <span style={{ minWidth: 36, textAlign: 'center', fontWeight: 600 }}>
                        {editorFontSize}px
                      </span>
                      <button
                        className="orca-icon-btn"
                        style={{ width: 24, height: 24, border: '1px solid var(--orca-border)' }}
                        onClick={() => setEditorFontSize(editorFontSize + 1)}
                        title="增大字号"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="orca-divider" />

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 2px',
                      cursor: 'pointer',
                    }}
                  >
                    <span>停顿自动编译 (1.4s)</span>
                    <input
                      type="checkbox"
                      checked={autoCompile}
                      onChange={(e) => setAutoCompile(e.target.checked)}
                    />
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 2px',
                      cursor: 'pointer',
                    }}
                  >
                    <span>快速草稿模式 (单轮)</span>
                    <input
                      type="checkbox"
                      checked={draftMode}
                      onChange={(e) => setDraftMode(e.target.checked)}
                    />
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 2px',
                      cursor: 'pointer',
                    }}
                  >
                    <span>遇首错即停</span>
                    <input
                      type="checkbox"
                      checked={stopOnFirstError}
                      onChange={(e) => setStopOnFirstError(e.target.checked)}
                    />
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 2px',
                      cursor: 'pointer',
                    }}
                  >
                    <span>实时 ChkTeX 与拼写检查</span>
                    <input
                      type="checkbox"
                      checked={lintEnabled}
                      onChange={(e) => setLintEnabled(e.target.checked)}
                    />
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 2px',
                      cursor: 'pointer',
                    }}
                  >
                    <span>允许 shell-escape (minted)</span>
                    <input
                      type="checkbox"
                      checked={shellEscape}
                      onChange={(e) => setShellEscape(e.target.checked)}
                    />
                  </label>

                  <div className="orca-divider" />
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setSettingsOpen(false);
                      openAiAssistant({ openSettingsTab: true });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                      <Sparkles size={13} /> 配置 AI API (OpenAI / Gemini)...
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setSettingsOpen(false);
                      setKeybindingsModalOpen(true);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                      <Keyboard size={13} /> 自定义快捷键与插件中心...
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setSettingsOpen(false);
                      void compileCurrentProject({ cleanBuild: true });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                      <RotateCcw size={13} /> 清理缓存并完全重编
                    </span>
                  </button>
                </div>
              )}
            </div>

            <button
              className={`orca-icon-btn ${bottomPanelOpen ? 'active' : ''}`}
              onClick={() => toggleBottomPanel()}
              title={`底部问题与日志抽屉 (${formatComboDisplay('Mod+j')})`}
            >
              <PanelBottom size={16} />
            </button>

            <button
              className={`orca-icon-btn ${pdfPreviewOpen ? 'active' : ''}`}
              onClick={togglePdfPreview}
              title="显示/隐藏右侧 PDF 预览"
            >
              <PanelRight size={16} />
            </button>
          </>
        )}

        <button
          className="orca-icon-btn"
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          title={theme === 'light' ? '切换至深色外观' : '切换至浅色外观'}
        >
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </div>
    </header>
  );
}
