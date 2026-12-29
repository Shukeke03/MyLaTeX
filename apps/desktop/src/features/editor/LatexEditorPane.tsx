import { useEffect, useMemo, useRef, useState } from 'react';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, foldGutter, indentOnInput } from '@codemirror/language';
import { linter, type Diagnostic as CmDiagnostic } from '@codemirror/lint';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  hoverTooltip,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import katex from 'katex';
import {
  Bold,
  BookMarked,
  Code2,
  Crosshair,
  FileCode2,
  GitFork,
  Heading2,
  Italic,
  Link2,
  MoreHorizontal,
  PenLine,
  Sigma,
  Sparkles,
  Table2,
  Wand2,
  X,
} from 'lucide-react';

import { ipc } from '../../lib/ipc';
import { formatComboDisplay } from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';
import type { DiagnosticItem } from '../../types/ide';
import { createLatexCompletionSource } from './latexCompletions';
import {
  latexDarkHighlight,
  latexLightHighlight,
  latexStreamLanguage,
} from './latexLanguage';
import { findTableAtLine } from './latexTableUtils';
import { VisualLatexView } from './VisualLatexView';

function buildOrcaEditorTheme(isDark: boolean) {
  return EditorView.theme(
    {
      '&': {
        backgroundColor: 'var(--orca-editor-bg)',
        color: 'var(--orca-fg)',
        height: '100%',
      },
      '.cm-content': {
        caretColor: 'var(--orca-accent)',
        padding: '8px 10px 64px 0px',
      },
      '.cm-line': {
        paddingLeft: '5px',
        paddingRight: '8px',
      },
      '.cm-gutters': {
        backgroundColor: 'var(--orca-editor-bg)',
        color: 'var(--orca-gutter-fg)',
        borderRight: '1px solid var(--orca-border)',
        paddingLeft: '0px',
        paddingRight: '1px',
        userSelect: 'none',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        minWidth: '24px',
        padding: '0 2px 0 6px',
        fontSize: '11.5px',
      },
      '.cm-foldGutter .cm-gutterElement': {
        width: '8px',
        minWidth: '8px',
        padding: '0',
        fontSize: '10px',
        textAlign: 'center',
        opacity: '0.32',
        transition: 'opacity 0.14s ease',
      },
      '.cm-activeLine': {
        backgroundColor: 'var(--orca-active-line)',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'var(--orca-active-line)',
        color: 'var(--orca-gutter-active-fg)',
      },
      '&.cm-focused .cm-selectionBackground, ::selection': {
        backgroundColor: 'var(--orca-selection)',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: 'var(--orca-accent)',
        borderLeftWidth: '1.8px',
      },
      '.cm-tooltip': {
        backgroundColor: 'var(--orca-surface)',
        border: '1px solid var(--orca-border-strong)',
        borderRadius: '8px',
        boxShadow: 'var(--orca-shadow-popover)',
        color: 'var(--orca-fg)',
      },
      '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: 'var(--orca-active)',
        color: 'var(--orca-active-fg)',
      },
    },
    { dark: isDark }
  );
}

const combinedHoverTooltip = hoverTooltip(async (view, pos) => {
  const line = view.state.doc.lineAt(pos);
  const text = line.text;
  const offset = pos - line.from;

  const inlineRegex = /\$([^$]+)\$/g;
  let match: RegExpExecArray | null;
  while ((match = inlineRegex.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    if (offset >= start && offset <= end) {
      const expr = match[1].trim();
      if (!expr) break;
      return {
        pos: line.from + start,
        end: line.from + end,
        above: true,
        create() {
          const dom = document.createElement('div');
          dom.style.padding = '8px 12px';
          dom.style.maxWidth = '420px';
          dom.style.overflowX = 'auto';
          try {
            dom.innerHTML = katex.renderToString(expr, {
              throwOnError: false,
              displayMode: false,
            });
          } catch {
            dom.textContent = expr;
          }
          return { dom };
        },
      };
    }
  }

  const state = useIdeStore.getState();
  if (!state.project || !state.activeTabPath || !state.lspStatus?.running) {
    return null;
  }
  try {
    const hoverText = await ipc.lspHover(state.activeTabPath, line.number, offset + 1);
    if (!hoverText || !hoverText.trim()) return null;
    return {
      pos,
      above: true,
      create() {
        const dom = document.createElement('div');
        dom.style.padding = '8px 12px';
        dom.style.maxWidth = '460px';
        dom.style.maxHeight = '220px';
        dom.style.overflow = 'auto';
        dom.style.whiteSpace = 'pre-wrap';
        dom.style.fontSize = '12.5px';
        dom.style.lineHeight = '1.5';
        dom.textContent = hoverText.trim();
        return { dom };
      },
    };
  } catch {
    return null;
  }
});

function toCodeMirrorDiagnostics(
  doc: EditorState['doc'],
  items: DiagnosticItem[],
  activeFile: string
): CmDiagnostic[] {
  const out: CmDiagnostic[] = [];
  for (const item of items) {
    if (item.file && item.file !== activeFile) continue;
    if (!item.line || item.line < 1 || item.line > doc.lines) continue;
    const lineObj = doc.line(item.line);
    out.push({
      from: lineObj.from,
      to: Math.max(lineObj.from, lineObj.to),
      severity:
        item.severity === 'error'
          ? 'error'
          : item.severity === 'warning'
            ? 'warning'
            : 'info',
      message: item.hint ? `${item.message}\n提示: ${item.hint}` : item.message,
      source: item.category,
    });
  }
  return out;
}

async function handleImageFileToModal(file: File) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const ext =
    file.type === 'image/jpeg'
      ? 'jpg'
      : file.type === 'image/webp'
        ? 'webp'
        : file.type === 'image/gif'
          ? 'gif'
          : 'png';
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  const cleanName =
    file.name && file.name !== 'image.png'
      ? file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      : `fig-${stamp}.${ext}`;
  const previewUrl = URL.createObjectURL(new Blob([bytes], { type: file.type || 'image/png' }));

  useIdeStore.getState().setPastedImage({
    bytes,
    previewUrl,
    defaultRelPath: `figures/${cleanName}`,
    mimeType: file.type || 'image/png',
  });
}

export function LatexEditorPane() {
  const theme = useIdeStore((s) => s.theme);
  const editorFontSize = useIdeStore((s) => s.editorFontSize);
  const tabs = useIdeStore((s) => s.tabs);
  const activeTabPath = useIdeStore((s) => s.activeTabPath);
  const openFileTab = useIdeStore((s) => s.openFileTab);
  const closeTab = useIdeStore((s) => s.closeTab);
  const updateActiveTabContent = useIdeStore((s) => s.updateActiveTabContent);
  const compileCurrentProject = useIdeStore((s) => s.compileCurrentProject);
  const triggerForwardSync = useIdeStore((s) => s.triggerForwardSync);
  const triggerLspDefinition = useIdeStore((s) => s.triggerLspDefinition);
  const triggerLspReferences = useIdeStore((s) => s.triggerLspReferences);
  const setRenameDialogOpen = useIdeStore((s) => s.setRenameDialogOpen);
  const setEditorCursor = useIdeStore((s) => s.setEditorCursor);
  const setEditorSelection = useIdeStore((s) => s.setEditorSelection);
  const editorJump = useIdeStore((s) => s.editorJump);
  const pendingInsert = useIdeStore((s) => s.pendingInsert);
  const pendingReplaceRange = useIdeStore((s) => s.pendingReplaceRange);
  const compileResult = useIdeStore((s) => s.compileResult);
  const lintDiagnostics = useIdeStore((s) => s.lintDiagnostics);
  const editorMode = useIdeStore((s) => s.editorMode);
  const setEditorMode = useIdeStore((s) => s.setEditorMode);
  const openTableEditor = useIdeStore((s) => s.openTableEditor);
  const openAiAssistant = useIdeStore((s) => s.openAiAssistant);
  const setMathPanelOpen = useIdeStore((s) => s.setMathPanelOpen);
  const runEnabledPluginTransforms = useIdeStore((s) => s.runEnabledPluginTransforms);
  const editorCursor = useIdeStore((s) => s.editorCursor);

  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const activeTab = useMemo(
    () => tabs.find((t) => t.path === activeTabPath) ?? null,
    [tabs, activeTabPath]
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const themeCompartmentRef = useRef(new Compartment());
  const lintCompartmentRef = useRef(new Compartment());
  const activePathRef = useRef<string | null>(activeTabPath);
  const autoCompileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lspSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  activePathRef.current = activeTabPath;

  const scheduleLint = () => {
    if (lintTimerRef.current) clearTimeout(lintTimerRef.current);
    lintTimerRef.current = setTimeout(() => {
      void useIdeStore.getState().runLintOnActiveFile();
    }, 900);
  };

  const scheduleAutoCompile = () => {
    if (autoCompileTimerRef.current) clearTimeout(autoCompileTimerRef.current);
    if (!useIdeStore.getState().autoCompile) return;
    autoCompileTimerRef.current = setTimeout(() => {
      if (!useIdeStore.getState().isCompiling) {
        void useIdeStore.getState().compileCurrentProject();
      }
    }, 1400);
  };

  const scheduleLspSync = (relPath: string, content: string) => {
    if (lspSyncTimerRef.current) clearTimeout(lspSyncTimerRef.current);
    lspSyncTimerRef.current = setTimeout(() => {
      const root = useIdeStore.getState().project?.rootPath;
      if (root) {
        void ipc.lspSyncDocument(root, relPath, content).catch(() => {});
      }
    }, 350);
  };

  useEffect(() => {
    const host = containerRef.current;
    if (!host || !activeTab || activeTab.isBinary) return;

    const isDark = useIdeStore.getState().theme === 'dark';

    const saveAndCompileCommand = () => {
      if (autoCompileTimerRef.current) clearTimeout(autoCompileTimerRef.current);
      void compileCurrentProject();
      return true;
    };

    const forwardSyncCommand = () => {
      void triggerForwardSync();
      return true;
    };

    const domEventHandlers = EditorView.domEventHandlers({
      paste(event) {
        const items = event.clipboardData?.items;
        if (!items) return false;
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              event.preventDefault();
              void handleImageFileToModal(file);
              return true;
            }
          }
        }
        return false;
      },
      drop(event) {
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        for (const file of Array.from(files)) {
          if (file.type.startsWith('image/')) {
            event.preventDefault();
            void handleImageFileToModal(file);
            return true;
          }
        }
        return false;
      },
      mousedown(event, view) {
        if ((event.metaKey || event.ctrlKey) && event.button === 0) {
          const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
          if (pos != null) {
            const line = view.state.doc.lineAt(pos);
            const col = pos - line.from + 1;
            event.preventDefault();
            void triggerLspDefinition(line.number, col);
            return true;
          }
        }
        return false;
      },
    });

    const state = EditorState.create({
      doc: activeTab.content,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        foldGutter(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        highlightSelectionMatches(),
        latexStreamLanguage,
        autocompletion({
          override: [
            createLatexCompletionSource(
              () => useIdeStore.getState().projectIndex,
              () => useIdeStore.getState().plugins
            ),
          ],
          activateOnTyping: true,
        }),
        combinedHoverTooltip,
        domEventHandlers,
        themeCompartmentRef.current.of([
          buildOrcaEditorTheme(isDark),
          isDark ? latexDarkHighlight : latexLightHighlight,
        ]),
        lintCompartmentRef.current.of(
          linter((view) => {
            const path = activePathRef.current;
            const st = useIdeStore.getState();
            if (!path) return [];
            const combined = [
              ...(st.compileResult?.diagnostics ?? []),
              ...st.lintDiagnostics,
            ];
            return toCodeMirrorDiagnostics(view.state.doc, combined, path);
          })
        ),
        EditorView.lineWrapping,
        keymap.of([
          { key: 'Mod-s', run: saveAndCompileCommand },
          { key: 'Mod-Enter', run: forwardSyncCommand },
          {
            key: 'F12',
            run: () => {
              void triggerLspDefinition();
              return true;
            },
          },
          {
            key: 'Shift-F12',
            run: () => {
              void triggerLspReferences();
              return true;
            },
          },
          {
            key: 'F2',
            run: () => {
              setRenameDialogOpen(true);
              return true;
            },
          },
          indentWithTab,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...completionKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          const currentPath = activePathRef.current;
          if (!currentPath) return;

          if (update.selectionSet) {
            const sel = update.state.selection.main;
            const line = update.state.doc.lineAt(sel.head);
            setEditorCursor(line.number, sel.head - line.from + 1);
            if (!sel.empty) {
              setEditorSelection({
                text: update.state.sliceDoc(sel.from, sel.to),
                from: sel.from,
                to: sel.to,
              });
            } else {
              setEditorSelection(null);
            }
          }

          if (update.docChanged) {
            const nextDoc = update.state.doc.toString();
            updateActiveTabContent(currentPath, nextDoc);
            scheduleAutoCompile();
            scheduleLspSync(currentPath, nextDoc);
            scheduleLint();
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;

    return () => {
      if (autoCompileTimerRef.current) clearTimeout(autoCompileTimerRef.current);
      if (lspSyncTimerRef.current) clearTimeout(lspSyncTimerRef.current);
      if (lintTimerRef.current) clearTimeout(lintTimerRef.current);
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab?.path, activeTab?.isBinary]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeTab || activeTab.isBinary) return;
    const currentText = view.state.doc.toString();
    if (currentText !== activeTab.content) {
      view.dispatch({
        changes: { from: 0, to: currentText.length, insert: activeTab.content },
      });
    }
  }, [activeTab?.content, activeTab?.isBinary]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const isDark = theme === 'dark';
    view.dispatch({
      effects: themeCompartmentRef.current.reconfigure([
        buildOrcaEditorTheme(isDark),
        isDark ? latexDarkHighlight : latexLightHighlight,
      ]),
    });
  }, [theme]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeTabPath) return;
    const combined = [...(compileResult?.diagnostics ?? []), ...lintDiagnostics];
    view.dispatch({
      effects: lintCompartmentRef.current.reconfigure(
        linter((v) => toCodeMirrorDiagnostics(v.state.doc, combined, activeTabPath))
      ),
    });
  }, [compileResult, lintDiagnostics, activeTabPath]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !editorJump || editorJump.file !== activeTabPath) return;
    const targetLine = Math.max(1, Math.min(editorJump.line, view.state.doc.lines));
    const lineInfo = view.state.doc.line(targetLine);
    const colOffset = Math.max(0, (editorJump.column ?? 1) - 1);
    const pos = Math.min(lineInfo.from + colOffset, lineInfo.to);
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'center' }),
    });
    view.focus();
  }, [editorJump, activeTabPath]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !pendingInsert) return;
    const sel = view.state.selection.main;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: pendingInsert.text },
      selection: { anchor: sel.from + pendingInsert.text.length },
    });
    view.focus();
  }, [pendingInsert]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !pendingReplaceRange) return;
    const len = view.state.doc.length;
    const from = Math.max(0, Math.min(pendingReplaceRange.from, len));
    const to = Math.max(from, Math.min(pendingReplaceRange.to, len));
    view.dispatch({
      changes: { from, to, insert: pendingReplaceRange.text },
      selection: { anchor: from + pendingReplaceRange.text.length },
    });
    view.focus();
  }, [pendingReplaceRange]);

  const wrapSelection = (before: string, after: string, placeholder: string) => {
    const view = viewRef.current;
    if (!view) return;
    const sel = view.state.selection.main;
    const selectedText = view.state.sliceDoc(sel.from, sel.to) || placeholder;
    const replacement = `${before}${selectedText}${after}`;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: replacement },
      selection: {
        anchor: sel.from + before.length,
        head: sel.from + before.length + selectedText.length,
      },
    });
    view.focus();
  };

  return (
    <div className="orca-editor-pane">
      {/* Single Clean Unified Editor Header (40px — no double tabs+breadcrumb stack!) */}
      <div className="orca-pane-header">
        <div className="orca-tabs-strip">
          {tabs.map((tab) => {
            const isActive = tab.path === activeTabPath;
            return (
              <div
                key={tab.path}
                className={`orca-tab-pill ${isActive ? 'active' : ''}`}
                onClick={() => void openFileTab(tab.path)}
                title={tab.path}
              >
                <FileCode2 size={13} color={tab.name.endsWith('.tex') ? '#0d9488' : '#2563eb'} style={{ flexShrink: 0 }} />
                <span className="orca-tab-name">{tab.name}</span>
                <button
                  className="orca-tab-close"
                  style={{ flexShrink: 0 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.path);
                  }}
                  title={tab.isDirty ? '有未保存更改 — 点击关闭' : '关闭标签'}
                >
                  {tab.isDirty ? <span className="orca-dirty-dot" /> : <X size={12} />}
                </button>
              </div>
            );
          })}
        </div>

        {activeTab && !activeTab.isBinary && (
          <div className="orca-mini-actions">
            {activeTab.name.endsWith('.tex') && (
              <div className="orca-mode-switch" title="无损切换源码与可视化编辑">
                <button
                  className={`orca-mode-btn ${editorMode === 'code' ? 'active' : ''}`}
                  onClick={() => setEditorMode('code')}
                >
                  源码
                </button>
                <button
                  className={`orca-mode-btn ${editorMode === 'visual' ? 'active' : ''}`}
                  onClick={() => setEditorMode('visual')}
                >
                  可视化
                </button>
              </div>
            )}

            <button
              className="orca-mini-pill"
              style={{ border: '1px solid var(--orca-border)' }}
              title={`SyncTeX 正向跳转：高亮当前行在右侧 PDF 中的位置 (${formatComboDisplay('Mod+Enter')})`}
              onClick={() => void triggerForwardSync()}
            >
              <Crosshair size={13} color="var(--orca-accent)" />
              <span>SyncTeX</span>
            </button>

            <div className="dropdown-anchor" ref={moreRef}>
              <button
                className={`orca-icon-btn ${moreOpen ? 'active' : ''}`}
                style={{ width: 28, height: 28 }}
                title="插入格式与 texlab 语言工具"
                onClick={() => setMoreOpen((v) => !v)}
              >
                <MoreHorizontal size={15} />
              </button>

              {moreOpen && (
                <div className="orca-popover align-right" style={{ minWidth: 210 }}>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      wrapSelection('\\textbf{', '}', '文本');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Bold size={13} /> 加粗 \textbf
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      wrapSelection('\\textit{', '}', '文本');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Italic size={13} /> 斜体 \textit
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      wrapSelection('\\section{', '}\n', '章节标题');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Heading2 size={13} /> 章节 \section
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      wrapSelection('$', '$', 'x^2');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Sigma size={13} /> 行内公式 $...$
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      wrapSelection('\n\\begin{equation}\n  ', '\n\\end{equation}\n', 'E = mc^2');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Code2 size={13} /> 行间公式块
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      wrapSelection('\\cite{', '}', '');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <BookMarked size={13} /> 文献引用 \cite
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      wrapSelection('\\ref{', '}', '');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Link2 size={13} /> 交叉引用 \ref
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      openAiAssistant();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Sparkles size={13} color="var(--orca-accent)" /> AI 润色选中段落 ({formatComboDisplay('Mod+Shift+a')})
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      setMathPanelOpen(true);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Sigma size={13} /> 数学公式与符号面板 ({formatComboDisplay('Mod+Shift+m')})
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      const found = findTableAtLine(activeTab.content, editorCursor.line);
                      if (found) {
                        openTableEditor({
                          initialTex: found.raw,
                          replaceRange: { startLine: found.startLine, endLine: found.endLine },
                        });
                      } else {
                        openTableEditor({});
                      }
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Table2 size={13} /> 可视化表格编辑器...
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      runEnabledPluginTransforms();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Wand2 size={13} /> 插件智能清理格式化
                    </span>
                  </button>
                  <div className="orca-divider" />
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      void triggerLspReferences();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <GitFork size={13} /> 查找全部引用 (⇧F12)
                    </span>
                  </button>
                  <button
                    className="orca-menu-item"
                    onClick={() => {
                      setMoreOpen(false);
                      setRenameDialogOpen(true);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <PenLine size={13} /> 跨文件重命名 (F2)
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Editor Surface or Binary Image Viewer */}
      {!activeTab ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--orca-fg-muted)',
            flexDirection: 'column',
            gap: 8,
            fontSize: 13.5,
          }}
        >
          <span>在左侧选择一个 `.tex` 文件，或按 {formatComboDisplay('Mod+p')} 快速打开</span>
        </div>
      ) : activeTab.isBinary ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: 'var(--orca-bg)',
            overflow: 'auto',
          }}
        >
          {activeTab.binaryUrl && (
            <img
              src={activeTab.binaryUrl}
              alt={activeTab.name}
              style={{
                maxWidth: '90%',
                maxHeight: '75vh',
                borderRadius: 8,
                boxShadow: 'var(--orca-shadow-popover)',
                background: '#fff',
              }}
            />
          )}
          <div style={{ marginTop: 12, color: 'var(--orca-fg-muted)', fontSize: 12.5 }}>
            {activeTab.path}
          </div>
        </div>
      ) : (
        <>
          {editorMode === 'visual' && activeTab.name.endsWith('.tex') && <VisualLatexView />}
          <div
            ref={containerRef}
            className="orca-editor-host"
            style={{
              ['--editor-font-size' as string]: `${editorFontSize}px`,
              display: editorMode === 'visual' && activeTab.name.endsWith('.tex') ? 'none' : 'block',
            }}
          />
        </>
      )}
    </div>
  );
}
