import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

import { AiSidebarPane } from './features/ai/AiSidebarPane';
import { DiagnosticsPane } from './features/diagnostics/DiagnosticsPane';
import { LatexEditorPane } from './features/editor/LatexEditorPane';
import { ArxivExportModal } from './features/modals/ArxivExportModal';
import { HistoryModal } from './features/modals/HistoryModal';
import { KeybindingsAndPluginsModal } from './features/modals/KeybindingsAndPluginsModal';
import { MathSymbolModal } from './features/modals/MathSymbolModal';
import { PasteImageModal } from './features/modals/PasteImageModal';
import { RenameSymbolModal } from './features/modals/RenameSymbolModal';
import { RuntimeManagerModal } from './features/modals/RuntimeManagerModal';
import { TableEditorModal } from './features/modals/TableEditorModal';
import { TemplateGalleryModal } from './features/modals/TemplateGalleryModal';
import { ZoteroSyncModal } from './features/modals/ZoteroSyncModal';
import { PdfPreviewPane } from './features/pdf-viewer/PdfPreviewPane';
import { QuickOpenModal } from './features/quickopen/QuickOpenModal';
import { SidebarPane } from './features/sidebar/SidebarPane';
import { StatusBar } from './features/statusbar/StatusBar';
import { TopBar } from './features/topbar/TopBar';
import { WelcomeScreen } from './features/welcome/WelcomeScreen';
import { ipc } from './lib/ipc';
import { matchesCombo } from './lib/keybindings';
import { useIdeStore } from './store/useIdeStore';

export function App() {
  const initApp = useIdeStore((s) => s.initApp);
  const project = useIdeStore((s) => s.project);
  const sidebarOpen = useIdeStore((s) => s.sidebarOpen);
  const bottomPanelOpen = useIdeStore((s) => s.bottomPanelOpen);
  const pdfPreviewOpen = useIdeStore((s) => s.pdfPreviewOpen);
  const aiSidebarOpen = useIdeStore((s) => s.aiSidebarOpen);
  const setCompileStage = useIdeStore((s) => s.setCompileStage);
  const toastMessage = useIdeStore((s) => s.toastMessage);
  const clearToast = useIdeStore((s) => s.clearToast);
  const wordCount = useIdeStore((s) => s.wordCount);
  const wordCountOpen = useIdeStore((s) => s.wordCountOpen);
  const closeWordCount = useIdeStore((s) => s.closeWordCount);

  const [sidebarWidth, setSidebarWidth] = useState(226);
  const [aiSidebarWidth, setAiSidebarWidth] = useState(340);
  const [pdfPaneRatio, setPdfPaneRatio] = useState(0.48);
  const [bottomPanelHeight, setBottomPanelHeight] = useState(210);
  const [dragging, setDragging] = useState<'sidebar' | 'ai-sidebar' | 'split' | 'bottom' | null>(null);
  const workbenchRef = useRef<HTMLDivElement | null>(null);
  const mainAreaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let unlistenProgress: (() => void) | null = null;
    let unlistenInv: (() => void) | null = null;
    let unlistenReq: (() => void) | null = null;
    let unlistenOpenExt: (() => void) | null = null;

    void initApp().then(async () => {
      try {
        const pending = await ipc.takePendingOpenPaths();
        if (pending && pending.length > 0) {
          await useIdeStore.getState().openExternalPath(pending[pending.length - 1]);
        }
      } catch {
        // ignore in browser preview mode
      }
    });

    ipc
      .onOpenExternalPath((absPath) => {
        void useIdeStore.getState().openExternalPath(absPath);
      })
      .then((fn) => {
        unlistenOpenExt = fn;
      })
      .catch(() => {});

    ipc
      .onCompileProgress((ev) => {
        if (ev.projectRoot === useIdeStore.getState().project?.rootPath) {
          setCompileStage(ev.detail);
        }
      })
      .then((fn) => {
        unlistenProgress = fn;
      })
      .catch(() => {});

    ipc
      .onDetachedInverseSync(({ page, x, y }) => {
        void useIdeStore.getState().handleInverseSync(page, x, y);
      })
      .then((fn) => {
        unlistenInv = fn;
      })
      .catch(() => {});

    ipc
      .onDetachedRequestState(() => {
        useIdeStore.getState().broadcastDetachedPdfState();
      })
      .then((fn) => {
        unlistenReq = fn;
      })
      .catch(() => {});

    return () => {
      if (unlistenProgress) unlistenProgress();
      if (unlistenInv) unlistenInv();
      if (unlistenReq) unlistenReq();
      if (unlistenOpenExt) unlistenOpenExt();
    };
  }, [initApp, setCompileStage]);

  // Customizable dynamic keyboard shortcuts (Phase 4 keybindings)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const state = useIdeStore.getState();
      const kb = state.keybindings;

      if (matchesCombo(e, kb.openKeybindings)) {
        e.preventDefault();
        state.setKeybindingsModalOpen(!state.keybindingsModalOpen);
        return;
      }

      if (!state.project) return;

      if (matchesCombo(e, kb.quickOpen)) {
        e.preventDefault();
        state.setQuickOpenVisible(!state.quickOpenVisible);
      } else if (matchesCombo(e, kb.toggleSidebar)) {
        e.preventDefault();
        state.toggleSidebar();
      } else if (matchesCombo(e, kb.toggleBottomPanel)) {
        e.preventDefault();
        state.toggleBottomPanel();
      } else if (matchesCombo(e, kb.globalSearch)) {
        e.preventDefault();
        if (state.activityView !== 'search' || !state.sidebarOpen) {
          state.selectActivityView('search');
        }
      } else if (matchesCombo(e, kb.toggleVisualMode)) {
        e.preventDefault();
        state.setEditorMode(state.editorMode === 'code' ? 'visual' : 'code');
      } else if (matchesCombo(e, kb.openAiAssistant)) {
        e.preventDefault();
        state.toggleAiSidebar();
      } else if (matchesCombo(e, kb.openMathPanel)) {
        e.preventDefault();
        state.setMathPanelOpen(!state.mathPanelOpen);
      } else if (matchesCombo(e, kb.openTableEditor)) {
        e.preventDefault();
        state.openTableEditor({});
      } else if (matchesCombo(e, kb.openHistory)) {
        e.preventDefault();
        state.setHistoryModalOpen(!state.historyModalOpen);
      } else if (matchesCombo(e, kb.openArxivExport)) {
        e.preventDefault();
        state.setArxivModalOpen(!state.arxivModalOpen);
      } else if (matchesCombo(e, kb.zoomInFont)) {
        e.preventDefault();
        state.setEditorFontSize(state.editorFontSize + 1);
      } else if (matchesCombo(e, kb.zoomOutFont)) {
        e.preventDefault();
        state.setEditorFontSize(state.editorFontSize - 1);
      } else if (matchesCombo(e, kb.resetFont)) {
        e.preventDefault();
        state.setEditorFontSize(13.5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      if (dragging === 'sidebar') {
        const wb = workbenchRef.current;
        if (!wb) return;
        const rect = wb.getBoundingClientRect();
        const next = Math.max(200, Math.min(400, e.clientX - rect.left));
        setSidebarWidth(next);
      } else if (dragging === 'ai-sidebar') {
        const wb = workbenchRef.current;
        if (!wb) return;
        const rect = wb.getBoundingClientRect();
        const next = Math.max(290, Math.min(560, rect.right - e.clientX));
        setAiSidebarWidth(next);
      } else if (dragging === 'split') {
        const main = mainAreaRef.current;
        if (!main) return;
        const rect = main.getBoundingClientRect();
        const rightWidth = rect.right - e.clientX;
        const ratio = Math.max(0.26, Math.min(0.72, rightWidth / Math.max(400, rect.width)));
        setPdfPaneRatio(ratio);
      } else if (dragging === 'bottom') {
        const main = mainAreaRef.current;
        if (!main) return;
        const rect = main.getBoundingClientRect();
        const nextH = Math.max(130, Math.min(rect.height * 0.5, rect.bottom - e.clientY));
        setBottomPanelHeight(nextH);
      }
    };
    const onUp = () => setDragging(null);

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = dragging === 'bottom' ? 'row-resize' : 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [dragging]);

  return (
    <div className="orca-root">
      <TopBar />

      {!project ? (
        <WelcomeScreen />
      ) : (
        <div ref={workbenchRef} className="orca-workbench">
          {sidebarOpen && (
            <>
              <SidebarPane width={sidebarWidth} />
              <div
                className={`orca-sash-v ${dragging === 'sidebar' ? 'dragging' : ''}`}
                onMouseDown={() => setDragging('sidebar')}
              />
            </>
          )}

          <div ref={mainAreaRef} className="orca-main">
            <div className="orca-split-row">
              <LatexEditorPane />

              {pdfPreviewOpen && (
                <>
                  <div
                    className={`orca-sash-v ${dragging === 'split' ? 'dragging' : ''}`}
                    onMouseDown={() => setDragging('split')}
                  />
                  <section
                    className="orca-pdf-pane"
                    style={{ width: `${pdfPaneRatio * 100}%`, flexShrink: 0 }}
                  >
                    <PdfPreviewPane />
                  </section>
                </>
              )}
            </div>

            {bottomPanelOpen && (
              <>
                <div
                  className={`orca-sash-h ${dragging === 'bottom' ? 'dragging' : ''}`}
                  onMouseDown={() => setDragging('bottom')}
                />
                <DiagnosticsPane height={bottomPanelHeight} />
              </>
            )}
          </div>

          {aiSidebarOpen && (
            <>
              <div
                className={`orca-sash-v ${dragging === 'ai-sidebar' ? 'dragging' : ''}`}
                onMouseDown={() => setDragging('ai-sidebar')}
              />
              <AiSidebarPane width={aiSidebarWidth} />
            </>
          )}
        </div>
      )}

      <StatusBar />
      <QuickOpenModal />
      <TemplateGalleryModal />
      <RuntimeManagerModal />
      <PasteImageModal />
      <RenameSymbolModal />
      <TableEditorModal />
      <HistoryModal />
      <ZoteroSyncModal />
      <ArxivExportModal />
      <MathSymbolModal />
      <KeybindingsAndPluginsModal />

      {/* Word Count Modal */}
      {wordCountOpen && wordCount && (
        <div className="modal-backdrop" onClick={closeWordCount}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 14,
              }}
            >
              <strong style={{ fontSize: 15 }}>文档字数统计 (texcount)</strong>
              <button className="orca-icon-btn" onClick={closeWordCount}>
                <X size={16} />
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div style={{ padding: 12, background: 'var(--orca-chrome)', borderRadius: 8 }}>
                <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)' }}>正文字数 / 词数</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--orca-accent)' }}>
                  {wordCount.wordsText}
                </div>
              </div>
              <div style={{ padding: 12, background: 'var(--orca-chrome)', borderRadius: 8 }}>
                <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)' }}>标题字数</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{wordCount.wordsHeaders}</div>
              </div>
              <div style={{ padding: 12, background: 'var(--orca-chrome)', borderRadius: 8 }}>
                <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)' }}>图表说明字数</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{wordCount.wordsCaptions}</div>
              </div>
              <div style={{ padding: 12, background: 'var(--orca-chrome)', borderRadius: 8 }}>
                <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)' }}>公式数 (行内 / 行间)</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>
                  {wordCount.mathInlines} / {wordCount.mathDisplays}
                </div>
              </div>
            </div>
            <pre
              style={{
                fontSize: 12,
                fontFamily: 'var(--font-mono)',
                background: 'var(--orca-chrome)',
                padding: 10,
                borderRadius: 8,
                border: '1px solid var(--orca-border)',
                maxHeight: 150,
                overflow: 'auto',
                margin: 0,
              }}
            >
              {wordCount.rawOutput}
            </pre>
          </div>
        </div>
      )}

      {toastMessage && (
        <div className={`toast-banner ${toastMessage.tone}`} onClick={clearToast}>
          <span>{toastMessage.text}</span>
        </div>
      )}
    </div>
  );
}
