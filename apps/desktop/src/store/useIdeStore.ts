import { create } from 'zustand';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { ipc } from '../lib/ipc';
import {
  getDefaultKeybindings,
  loadKeybindings,
  saveKeybindings,
  type KeybindingActionId,
  type KeybindingMap,
} from '../lib/keybindings';
import type {
  ActivityView,
  AiAssistantLaunch,
  AiChatThreadItem,
  AiConfig,
  BottomPanelTab,
  CompileResult,
  CompilerEngine,
  DiagnosticItem,
  EditorMode,
  LspLocation,
  LspStatus,
  OpenTab,
  PastedImagePayload,
  ProjectIndex,
  ProjectInfo,
  RecentProject,
  SyncTexForwardResult,
  TableEditorContext,
  TemplateMeta,
  TexRuntimeInfo,
  UserPluginManifest,
  WordCountResult,
} from '../types/ide';

const RECENT_KEY = 'mylatex_recent_projects_v1';
const THEME_KEY = 'mylatex_orca_theme_v3';
const FONT_SIZE_KEY = 'mylatex_editor_font_size_v2';

const BINARY_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp']);

function isImagePath(relPath: string): boolean {
  const ext = relPath.split('.').pop()?.toLowerCase() ?? '';
  return BINARY_IMAGE_EXTS.has(ext);
}

function mimeForExt(relPath: string): string {
  const ext = relPath.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  return 'image/png';
}

function loadEditorFontSize(): number {
  try {
    const val = Number(localStorage.getItem(FONT_SIZE_KEY));
    if (Number.isFinite(val) && val >= 11 && val <= 24) return val;
  } catch {
    // ignore
  }
  return 13.5;
}

function syncNativeWindowTheme(theme: 'light' | 'dark') {
  try {
    void getCurrentWindow().setTheme(theme);
  } catch {
    // ignore outside Tauri
  }
}

function loadRecentProjects(): RecentProject[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function persistRecentProject(rootPath: string, name: string): RecentProject[] {
  const existing = loadRecentProjects().filter((p) => p.rootPath !== rootPath);
  const updated: RecentProject[] = [{ rootPath, name, lastOpenedAt: Date.now() }, ...existing].slice(
    0,
    8
  );
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export interface EditorJumpTarget {
  file: string;
  line: number;
  column?: number;
  nonce: number;
}

export interface PendingSnippetInsert {
  text: string;
  nonce: number;
}

interface IdeState {
  // VS Code Workbench State
  theme: 'light' | 'dark';
  editorFontSize: number;
  texRuntime: TexRuntimeInfo | null;
  allRuntimes: TexRuntimeInfo[];
  templates: TemplateMeta[];
  lspStatus: LspStatus | null;
  lspReferences: LspLocation[];
  recentProjects: RecentProject[];
  activityView: ActivityView;
  sidebarOpen: boolean;
  bottomPanelOpen: boolean;
  bottomPanelTab: BottomPanelTab;
  pdfPreviewOpen: boolean;
  detachedPdfOpen: boolean;
  quickOpenVisible: boolean;
  templateGalleryOpen: boolean;
  runtimeManagerOpen: boolean;
  pastedImage: PastedImagePayload | null;
  renameDialogOpen: boolean;
  // Phase 3 Workbench State
  editorMode: EditorMode;
  tableEditorContext: TableEditorContext | null;
  historyModalOpen: boolean;
  zoteroModalOpen: boolean;
  lintEnabled: boolean;
  lintDiagnostics: DiagnosticItem[];
  // Phase 4 Workbench State
  aiConfig: AiConfig | null;
  aiSidebarOpen: boolean;
  aiAssistantLaunch: AiAssistantLaunch | null;
  aiChatMessages: AiChatThreadItem[];
  arxivModalOpen: boolean;
  mathPanelOpen: boolean;
  keybindingsModalOpen: boolean;
  keybindings: KeybindingMap;
  plugins: UserPluginManifest[];
  editorSelection: { text: string; from: number; to: number } | null;
  pendingReplaceRange: { from: number; to: number; text: string; nonce: number } | null;
  toastMessage: { text: string; tone: 'info' | 'success' | 'error' } | null;

  // Project & Files
  project: ProjectInfo | null;
  projectIndex: ProjectIndex | null;
  mainFile: string | null;
  tabs: OpenTab[];
  activeTabPath: string | null;
  editorCursor: { line: number; col: number };
  editorJump: EditorJumpTarget | null;
  pendingInsert: PendingSnippetInsert | null;

  // Compiler Settings & State
  engine: CompilerEngine;
  autoCompile: boolean;
  draftMode: boolean;
  stopOnFirstError: boolean;
  shellEscape: boolean;
  isCompiling: boolean;
  compileStage: string;
  compileResult: CompileResult | null;
  pdfData: Uint8Array | null;
  pdfVersion: number;

  // SyncTeX & Word Count
  forwardSyncTarget: (SyncTexForwardResult & { nonce: number }) | null;
  wordCount: WordCountResult | null;
  wordCountOpen: boolean;

  // Actions
  initApp: () => Promise<void>;
  refreshRuntimes: () => Promise<void>;
  switchTexRuntime: (binDir: string | null) => Promise<void>;
  importTexpackViaDialog: () => Promise<void>;
  installMissingPackage: (packageName: string) => Promise<void>;
  setTheme: (theme: 'light' | 'dark') => void;
  setEditorFontSize: (size: number) => void;
  selectActivityView: (view: ActivityView) => void;
  toggleSidebar: () => void;
  toggleBottomPanel: (tab?: BottomPanelTab) => void;
  setBottomPanelTab: (tab: BottomPanelTab) => void;
  setBottomPanelOpen: (open: boolean) => void;
  togglePdfPreview: () => void;
  openDetachedPdfWindow: () => Promise<void>;
  broadcastDetachedPdfState: () => void;
  setQuickOpenVisible: (visible: boolean) => void;
  setTemplateGalleryOpen: (open: boolean) => void;
  setRuntimeManagerOpen: (open: boolean) => void;
  setPastedImage: (payload: PastedImagePayload | null) => void;
  confirmPasteImage: (relPath: string, widthSpec: string, caption: string, label: string) => Promise<void>;
  setRenameDialogOpen: (open: boolean) => void;
  setEditorMode: (mode: EditorMode) => void;
  openTableEditor: (ctx?: TableEditorContext) => void;
  closeTableEditor: () => void;
  setHistoryModalOpen: (open: boolean) => void;
  setZoteroModalOpen: (open: boolean) => void;
  setLintEnabled: (enabled: boolean) => void;
  runLintOnActiveFile: () => Promise<void>;
  applyQuickFix: (item: DiagnosticItem) => Promise<void>;
  replaceLinesInActiveTab: (startLine: number, endLine: number, replacement: string) => void;
  reloadOpenTabsFromDisk: (onlyPaths?: string[]) => Promise<void>;
  // Phase 4 Actions
  setEditorSelection: (sel: { text: string; from: number; to: number } | null) => void;
  replaceRangeInEditor: (from: number, to: number, text: string) => void;
  openAiAssistant: (launch?: AiAssistantLaunch) => void;
  toggleAiSidebar: () => void;
  closeAiAssistant: () => void;
  setAiChatMessages: (
    next: AiChatThreadItem[] | ((prev: AiChatThreadItem[]) => AiChatThreadItem[])
  ) => void;
  clearAiChatMessages: () => void;
  saveAiConfigState: (cfg: AiConfig) => Promise<void>;
  diagnoseErrorWithAi: (diag: DiagnosticItem) => void;
  setArxivModalOpen: (open: boolean) => void;
  setMathPanelOpen: (open: boolean) => void;
  setKeybindingsModalOpen: (open: boolean) => void;
  updateKeybinding: (id: KeybindingActionId, combo: string) => void;
  resetKeybindings: () => void;
  refreshPlugins: () => Promise<void>;
  saveUserPlugin: (manifest: UserPluginManifest) => Promise<void>;
  deleteUserPlugin: (pluginId: string) => Promise<void>;
  runEnabledPluginTransforms: () => void;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
  clearToast: () => void;

  openProjectFolder: (rootPath: string) => Promise<void>;
  openExternalPath: (absPath: string) => Promise<void>;
  openFolderViaDialog: () => Promise<void>;
  createAndOpenStarter: (template: string, targetDir?: string) => Promise<void>;
  importOverleafZipViaDialog: () => Promise<void>;
  exportOverleafZipViaDialog: () => Promise<void>;
  exportPdfViaDialog: () => Promise<void>;
  closeProject: () => void;
  refreshProjectTree: () => Promise<void>;

  openFileTab: (relPath: string, jumpLine?: number) => Promise<void>;
  closeTab: (relPath: string) => void;
  updateActiveTabContent: (relPath: string, nextContent: string) => void;
  saveFile: (relPath: string) => Promise<void>;
  saveAllDirtyFiles: () => Promise<void>;
  setMainFile: (relPath: string) => void;
  setEditorCursor: (line: number, col: number) => void;
  jumpToFileLine: (relPath: string, line: number, column?: number) => Promise<void>;
  insertTextInEditor: (text: string) => void;

  // LSP Actions
  triggerLspDefinition: (line?: number, col?: number) => Promise<void>;
  triggerLspReferences: (line?: number, col?: number) => Promise<void>;
  performLspRename: (newName: string) => Promise<void>;

  createNewFile: (relPath: string) => Promise<void>;
  createNewFolder: (relPath: string) => Promise<void>;
  renameProjectItem: (oldRel: string, newRel: string) => Promise<void>;
  deleteProjectItem: (relPath: string) => Promise<void>;

  setEngine: (engine: CompilerEngine) => void;
  setAutoCompile: (enabled: boolean) => void;
  setDraftMode: (enabled: boolean) => void;
  setStopOnFirstError: (enabled: boolean) => void;
  setShellEscape: (enabled: boolean) => void;
  setCompileStage: (stage: string) => void;

  compileCurrentProject: (opts?: { cleanBuild?: boolean }) => Promise<void>;
  cancelActiveCompile: () => Promise<void>;
  triggerForwardSync: () => Promise<void>;
  handleInverseSync: (page: number, x: number, y: number) => Promise<void>;
  fetchWordCount: () => Promise<void>;
  closeWordCount: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useIdeStore = create<IdeState>((set, get) => ({
  theme: (localStorage.getItem(THEME_KEY) as 'light' | 'dark') || 'light',
  editorFontSize: loadEditorFontSize(),
  texRuntime: null,
  allRuntimes: [],
  templates: [],
  lspStatus: null,
  lspReferences: [],
  recentProjects: loadRecentProjects(),
  activityView: 'explorer',
  sidebarOpen: true,
  bottomPanelOpen: false,
  bottomPanelTab: 'problems',
  pdfPreviewOpen: true,
  detachedPdfOpen: false,
  quickOpenVisible: false,
  templateGalleryOpen: false,
  runtimeManagerOpen: false,
  pastedImage: null,
  renameDialogOpen: false,
  editorMode: 'code',
  tableEditorContext: null,
  historyModalOpen: false,
  zoteroModalOpen: false,
  lintEnabled: true,
  lintDiagnostics: [],
  aiConfig: null,
  aiSidebarOpen: false,
  aiAssistantLaunch: null,
  aiChatMessages: [],
  arxivModalOpen: false,
  mathPanelOpen: false,
  keybindingsModalOpen: false,
  keybindings: loadKeybindings(),
  plugins: [],
  editorSelection: null,
  pendingReplaceRange: null,
  toastMessage: null,

  project: null,
  projectIndex: null,
  mainFile: null,
  tabs: [],
  activeTabPath: null,
  editorCursor: { line: 1, col: 1 },
  editorJump: null,
  pendingInsert: null,

  engine: 'pdflatex',
  autoCompile: true,
  draftMode: false,
  stopOnFirstError: false,
  shellEscape: false,
  isCompiling: false,
  compileStage: '',
  compileResult: null,
  pdfData: null,
  pdfVersion: 0,

  forwardSyncTarget: null,
  wordCount: null,
  wordCountOpen: false,

  initApp: async () => {
    const theme = get().theme;
    document.documentElement.dataset.theme = theme;
    syncNativeWindowTheme(theme);
    try {
      const [runtime, runtimes, templates, aiConfig, plugins] = await Promise.all([
        ipc.getTexRuntime(),
        ipc.listTexRuntimes().catch(() => []),
        ipc.listTemplates().catch(() => []),
        ipc.getAiConfig().catch(() => null),
        ipc.listPlugins().catch(() => []),
      ]);
      set({ texRuntime: runtime, allRuntimes: runtimes, templates, aiConfig, plugins });
    } catch (err) {
      get().showToast(`检测 TeX 环境失败: ${String(err)}`, 'error');
    }
  },

  refreshRuntimes: async () => {
    try {
      const [runtime, runtimes] = await Promise.all([
        ipc.getTexRuntime(),
        ipc.listTexRuntimes(),
      ]);
      set({ texRuntime: runtime, allRuntimes: runtimes });
    } catch (err) {
      get().showToast(`刷新 TeX 运行时失败: ${String(err)}`, 'error');
    }
  },

  switchTexRuntime: async (binDir) => {
    try {
      const rt = await ipc.setActiveTexRuntime(binDir);
      const all = await ipc.listTexRuntimes();
      set({ texRuntime: rt, allRuntimes: all });
      get().showToast(`已切换 TeX 运行时至 ${rt.source} (${rt.binDir})`, 'success');
    } catch (err) {
      get().showToast(`切换运行时失败: ${String(err)}`, 'error');
    }
  },

  importTexpackViaDialog: async () => {
    try {
      const archive = await ipc.pickTexpackFile();
      if (!archive) return;
      get().showToast('正在解压并校验离线 TeX Live 扩展包，请稍候...', 'info');
      const rt = await ipc.importTexpackArchive(archive);
      const all = await ipc.listTexRuntimes();
      set({ texRuntime: rt, allRuntimes: all });
      get().showToast(`离线 TeX 运行时已导入并激活：${rt.source}`, 'success');
    } catch (err) {
      get().showToast(`导入离线包失败: ${String(err)}`, 'error');
    }
  },

  installMissingPackage: async (packageName) => {
    try {
      get().showToast(`正在通过 tlmgr 安装宏包 ${packageName}...`, 'info');
      const msg = await ipc.installTexPackage(packageName);
      get().showToast(msg.split('\n')[0] || `宏包 ${packageName} 安装成功`, 'success');
      if (get().project) {
        void get().compileCurrentProject();
      }
    } catch (err) {
      get().showToast(String(err), 'error');
    }
  },

  setTheme: (theme) => {
    document.documentElement.dataset.theme = theme;
    syncNativeWindowTheme(theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
    set({ theme });
    get().broadcastDetachedPdfState();
  },

  setEditorFontSize: (size) => {
    const clamped = Math.max(11, Math.min(24, Math.round(size * 2) / 2));
    try {
      localStorage.setItem(FONT_SIZE_KEY, String(clamped));
    } catch {
      // ignore
    }
    set({ editorFontSize: clamped });
  },

  selectActivityView: (view) => {
    const { activityView, sidebarOpen } = get();
    if (activityView === view && sidebarOpen) {
      set({ sidebarOpen: false });
    } else {
      set({ activityView: view, sidebarOpen: true });
    }
  },

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  toggleBottomPanel: (tab) => {
    const { bottomPanelOpen, bottomPanelTab } = get();
    if (tab) {
      if (bottomPanelOpen && bottomPanelTab === tab) {
        set({ bottomPanelOpen: false });
      } else {
        set({ bottomPanelOpen: true, bottomPanelTab: tab });
      }
    } else {
      set({ bottomPanelOpen: !bottomPanelOpen });
    }
  },

  setBottomPanelTab: (bottomPanelTab) => set({ bottomPanelTab, bottomPanelOpen: true }),
  setBottomPanelOpen: (bottomPanelOpen) => set({ bottomPanelOpen }),
  togglePdfPreview: () => set((s) => ({ pdfPreviewOpen: !s.pdfPreviewOpen })),

  broadcastDetachedPdfState: () => {
    const { project, mainFile, compileResult, pdfVersion, theme, isCompiling, compileStage } =
      get();
    if (!project) return;
    void ipc
      .emitDetachedPdfState({
        projectRoot: project.rootPath,
        mainFile,
        pdfPath: compileResult?.pdfPath ?? null,
        pdfVersion,
        theme,
        isCompiling,
        compileStage,
      })
      .catch(() => {});
  },

  openDetachedPdfWindow: async () => {
    const { project, mainFile } = get();
    if (!project) return;
    try {
      const existing = await WebviewWindow.getByLabel('pdf-preview');
      if (existing) {
        await existing.setFocus();
        set({ detachedPdfOpen: true });
        get().broadcastDetachedPdfState();
        return;
      }

      const win = new WebviewWindow('pdf-preview', {
        url: 'index.html?window=pdf-preview',
        title: `${mainFile ? mainFile.replace(/\.tex$/i, '.pdf') : 'PDF 预览'} — MyLaTeX 双屏预览`,
        width: 820,
        height: 960,
        minWidth: 420,
        minHeight: 480,
        resizable: true,
      });

      win.once('tauri://created', () => {
        set({ detachedPdfOpen: true, pdfPreviewOpen: false });
        setTimeout(() => get().broadcastDetachedPdfState(), 350);
      });
      win.once('tauri://destroyed', () => {
        set({ detachedPdfOpen: false, pdfPreviewOpen: true });
      });
      win.once('tauri://error', (e) => {
        get().showToast(`打开独立预览窗失败: ${String(e.payload)}`, 'error');
      });
    } catch (err) {
      get().showToast(`双屏窗口需要在桌面客户端中打开 (${String(err)})`, 'info');
    }
  },

  setQuickOpenVisible: (quickOpenVisible) => set({ quickOpenVisible }),
  setTemplateGalleryOpen: (templateGalleryOpen) => set({ templateGalleryOpen }),
  setRuntimeManagerOpen: (runtimeManagerOpen) => {
    if (runtimeManagerOpen) {
      void get().refreshRuntimes();
    }
    set({ runtimeManagerOpen });
  },

  setPastedImage: (payload) => {
    const prev = get().pastedImage;
    if (prev && prev.previewUrl !== payload?.previewUrl) {
      URL.revokeObjectURL(prev.previewUrl);
    }
    set({ pastedImage: payload });
  },

  confirmPasteImage: async (relPath, widthSpec, caption, label) => {
    const { project, pastedImage } = get();
    if (!project || !pastedImage) return;
    try {
      const cleanedPath = relPath.trim().replace(/^\/+/, '');
      if (!cleanedPath) return;
      await ipc.saveProjectBinaryFile(project.rootPath, cleanedPath, pastedImage.bytes);

      const safeLabel = label.trim() || `fig:${Date.now().toString().slice(-4)}`;
      const safeCaption = caption.trim() || '图片说明';
      const snippet = [
        '',
        '\\begin{figure}[htbp]',
        '  \\centering',
        `  \\includegraphics[width=${widthSpec}]{${cleanedPath}}`,
        `  \\caption{${safeCaption}}`,
        `  \\label{${safeLabel}}`,
        '\\end{figure}',
        '',
      ].join('\n');

      get().insertTextInEditor(snippet);
      get().setPastedImage(null);
      await get().refreshProjectTree();
      get().showToast(`已保存图片至 ${cleanedPath} 并插入 figure 代码`, 'success');
    } catch (err) {
      get().showToast(`保存图片失败: ${String(err)}`, 'error');
    }
  },

  setRenameDialogOpen: (renameDialogOpen) => set({ renameDialogOpen }),

  showToast: (text, tone = 'info') => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toastMessage: { text, tone } });
    toastTimer = setTimeout(() => {
      set({ toastMessage: null });
    }, 3600);
  },

  clearToast: () => set({ toastMessage: null }),

  openProjectFolder: async (rootPath) => {
    try {
      for (const tab of get().tabs) {
        if (tab.binaryUrl) URL.revokeObjectURL(tab.binaryUrl);
      }
      const info = await ipc.openProject(rootPath);
      const recentProjects = persistRecentProject(info.rootPath, info.name);

      set({
        project: info,
        mainFile: info.mainFile,
        engine: info.recommendedEngine,
        tabs: [],
        activeTabPath: null,
        compileResult: null,
        pdfData: null,
        pdfVersion: 0,
        pdfPreviewOpen: !get().detachedPdfOpen,
        bottomPanelOpen: false,
        activityView: 'explorer',
        sidebarOpen: true,
        recentProjects,
        forwardSyncTarget: null,
        lspReferences: [],
        templateGalleryOpen: false,
      });

      if (info.recommendedReason) {
        get().showToast(info.recommendedReason, 'info');
      }

      // Start texlab LSP for cross-file Go-to-Def / References / Rename
      ipc
        .lspStart(info.rootPath)
        .then((status) => set({ lspStatus: status }))
        .catch(() => set({ lspStatus: null }));

      ipc
        .indexProject(info.rootPath)
        .then((idx) => set({ projectIndex: idx }))
        .catch(() => {});

      if (info.mainFile) {
        await get().openFileTab(info.mainFile);
        void get().compileCurrentProject();
      }
    } catch (err) {
      get().showToast(`打开项目失败: ${String(err)}`, 'error');
    }
  },

  openExternalPath: async (absPath) => {
    try {
      const target = await ipc.resolveExternalTexTarget(absPath);
      const curRoot = get().project?.rootPath;
      if (curRoot !== target.rootPath) {
        await get().openProjectFolder(target.rootPath);
      }
      if (target.relFile) {
        await get().openFileTab(target.relFile);
        const openedTab = get().tabs.find((t) => t.path === target.relFile);
        if (
          openedTab &&
          !openedTab.isBinary &&
          target.relFile.toLowerCase().endsWith('.tex') &&
          openedTab.content.includes('\\documentclass') &&
          get().mainFile !== target.relFile
        ) {
          get().setMainFile(target.relFile);
        }
      }
    } catch (err) {
      get().showToast(`无法打开外部文件: ${String(err)}`, 'error');
    }
  },

  openFolderViaDialog: async () => {
    const dir = await ipc.pickFolder('选择 LaTeX 项目文件夹');
    if (dir) {
      await get().openProjectFolder(dir);
    }
  },

  createAndOpenStarter: async (template, targetDir) => {
    try {
      const info = await ipc.createStarterProject(template, targetDir);
      await get().openProjectFolder(info.rootPath);
    } catch (err) {
      get().showToast(`创建模板项目失败: ${String(err)}`, 'error');
    }
  },

  importOverleafZipViaDialog: async () => {
    try {
      const zipPath = await ipc.pickZipFile();
      if (!zipPath) return;
      const destParent = await ipc.pickFolder('选择解压存放目录');
      if (!destParent) return;
      const baseName =
        zipPath
          .split(/[/\\]/)
          .pop()
          ?.replace(/\.zip$/i, '') || 'Overleaf-Project';
      const sep = destParent.includes('\\') ? '\\' : '/';
      const destinationDir = `${destParent.replace(/[/\\]+$/, '')}${sep}${baseName}`;
      const info = await ipc.importOverleafZip(zipPath, destinationDir);
      get().showToast(`已导入 Overleaf 项目: ${info.name}`, 'success');
      await get().openProjectFolder(info.rootPath);
    } catch (err) {
      get().showToast(`导入 Overleaf 压缩包失败: ${String(err)}`, 'error');
    }
  },

  exportOverleafZipViaDialog: async () => {
    const { project } = get();
    if (!project) return;
    try {
      await get().saveAllDirtyFiles();
      const out = await ipc.pickSavePath(
        '导出纯净 Overleaf 兼容 .zip',
        `${project.name}-overleaf.zip`,
        'ZIP Archive',
        ['zip']
      );
      if (!out) return;
      const count = await ipc.exportOverleafZip(project.rootPath, out);
      get().showToast(`已导出 Overleaf 兼容包（共 ${count} 个源文件）`, 'success');
    } catch (err) {
      get().showToast(`导出 ZIP 失败: ${String(err)}`, 'error');
    }
  },

  exportPdfViaDialog: async () => {
    const { project, compileResult, mainFile } = get();
    if (!project || !compileResult?.pdfPath) {
      get().showToast('请先成功编译生成 PDF 后再导出', 'error');
      return;
    }
    try {
      const stem = (mainFile || project.name).replace(/\.tex$/i, '');
      const out = await ipc.pickSavePath('导出编译产物 PDF', `${stem}.pdf`, 'PDF Document', [
        'pdf',
      ]);
      if (!out) return;
      await ipc.exportCompiledPdf(compileResult.pdfPath, out);
      get().showToast('PDF 导出成功', 'success');
    } catch (err) {
      get().showToast(`导出 PDF 失败: ${String(err)}`, 'error');
    }
  },

  closeProject: () => {
    for (const tab of get().tabs) {
      if (tab.binaryUrl) URL.revokeObjectURL(tab.binaryUrl);
    }
    set({
      project: null,
      projectIndex: null,
      mainFile: null,
      tabs: [],
      activeTabPath: null,
      compileResult: null,
      pdfData: null,
      forwardSyncTarget: null,
      bottomPanelOpen: false,
      lspReferences: [],
      lintDiagnostics: [],
      editorMode: 'code',
      tableEditorContext: null,
      historyModalOpen: false,
      zoteroModalOpen: false,
    });
  },

  refreshProjectTree: async () => {
    const { project } = get();
    if (!project) return;
    try {
      const refreshed = await ipc.openProject(project.rootPath);
      set({
        project: {
          ...project,
          files: refreshed.files,
        },
      });
      const idx = await ipc.indexProject(project.rootPath);
      set({ projectIndex: idx });
    } catch {
      // ignore
    }
  },

  openFileTab: async (relPath, jumpLine) => {
    const { project, tabs } = get();
    if (!project) return;

    const existing = tabs.find((t) => t.path === relPath);
    if (existing) {
      set({ activeTabPath: relPath });
      if (jumpLine) {
        set({
          editorJump: { file: relPath, line: jumpLine, nonce: Date.now() },
        });
      }
      return;
    }

    const name = relPath.split(/[/\\]/).pop() || relPath;
    if (isImagePath(relPath)) {
      try {
        const bytes = await ipc.readProjectBinaryFile(project.rootPath, relPath);
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeForExt(relPath) });
        const binaryUrl = URL.createObjectURL(blob);
        const newTab: OpenTab = {
          path: relPath,
          name,
          content: '',
          savedContent: '',
          isDirty: false,
          isBinary: true,
          binaryUrl,
        };
        set({ tabs: [...tabs, newTab], activeTabPath: relPath });
      } catch (err) {
        get().showToast(`读取图片失败: ${String(err)}`, 'error');
      }
      return;
    }

    try {
      const content = await ipc.readTextFile(project.rootPath, relPath);
      const newTab: OpenTab = {
        path: relPath,
        name,
        content,
        savedContent: content,
        isDirty: false,
        isBinary: false,
      };
      set({
        tabs: [...get().tabs.filter((t) => t.path !== relPath), newTab],
        activeTabPath: relPath,
      });
      // Sync newly opened file to texlab LSP
      void ipc.lspSyncDocument(project.rootPath, relPath, content).catch(() => {});
      void get().runLintOnActiveFile();
      if (jumpLine) {
        set({
          editorJump: { file: relPath, line: jumpLine, nonce: Date.now() },
        });
      }
    } catch (err) {
      get().showToast(`无法打开文件 ${relPath}: ${String(err)}`, 'error');
    }
  },

  closeTab: (relPath) => {
    const { tabs, activeTabPath } = get();
    const target = tabs.find((t) => t.path === relPath);
    if (target?.binaryUrl) URL.revokeObjectURL(target.binaryUrl);
    const nextTabs = tabs.filter((t) => t.path !== relPath);
    let nextActive = activeTabPath;
    if (activeTabPath === relPath) {
      const idx = tabs.findIndex((t) => t.path === relPath);
      nextActive = nextTabs[Math.min(idx, nextTabs.length - 1)]?.path ?? null;
    }
    set({ tabs: nextTabs, activeTabPath: nextActive });
  },

  updateActiveTabContent: (relPath, nextContent) => {
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.path === relPath
          ? { ...t, content: nextContent, isDirty: nextContent !== t.savedContent }
          : t
      ),
    }));
  },

  saveFile: async (relPath) => {
    const { project, tabs } = get();
    if (!project) return;
    const tab = tabs.find((t) => t.path === relPath);
    if (!tab || tab.isBinary || !tab.isDirty) return;
    await ipc.writeTextFile(project.rootPath, relPath, tab.content);
    void ipc.lspSyncDocument(project.rootPath, relPath, tab.content).catch(() => {});
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.path === relPath ? { ...t, savedContent: t.content, isDirty: false } : t
      ),
    }));
  },

  saveAllDirtyFiles: async () => {
    const { project, tabs } = get();
    if (!project) return;
    const dirtyTabs = tabs.filter((t) => !t.isBinary && t.isDirty);
    for (const tab of dirtyTabs) {
      await ipc.writeTextFile(project.rootPath, tab.path, tab.content);
      void ipc.lspSyncDocument(project.rootPath, tab.path, tab.content).catch(() => {});
    }
    if (dirtyTabs.length > 0) {
      set((state) => ({
        tabs: state.tabs.map((t) =>
          !t.isBinary && t.isDirty ? { ...t, savedContent: t.content, isDirty: false } : t
        ),
      }));
      ipc
        .indexProject(project.rootPath)
        .then((idx) => set({ projectIndex: idx }))
        .catch(() => {});
    }
  },

  setMainFile: (relPath) => {
    set({ mainFile: relPath });
    get().showToast(`主入口文件已设为 ${relPath}`, 'info');
  },

  setEditorCursor: (line, col) => set({ editorCursor: { line, col } }),

  jumpToFileLine: async (relPath, line, column) => {
    await get().openFileTab(relPath, line);
    set({
      editorJump: { file: relPath, line, column, nonce: Date.now() },
    });
  },

  insertTextInEditor: (text) => {
    set({ pendingInsert: { text, nonce: Date.now() } });
  },

  triggerLspDefinition: async (line, col) => {
    const { project, activeTabPath, editorCursor } = get();
    if (!project || !activeTabPath) return;
    const targetLine = line ?? editorCursor.line;
    const targetCol = col ?? editorCursor.col;
    try {
      await get().saveAllDirtyFiles();
      const defs = await ipc.lspDefinition(project.rootPath, activeTabPath, targetLine, targetCol);
      if (defs.length === 0) {
        get().showToast('未找到定义位置（请将光标置于 \\ref、\\cite、\\input 或自定义宏上）', 'info');
        return;
      }
      const first = defs[0];
      await get().jumpToFileLine(first.file, first.line, first.column);
    } catch (err) {
      get().showToast(`跳转定义失败: ${String(err)}`, 'info');
    }
  },

  triggerLspReferences: async (line, col) => {
    const { project, activeTabPath, editorCursor } = get();
    if (!project || !activeTabPath) return;
    const targetLine = line ?? editorCursor.line;
    const targetCol = col ?? editorCursor.col;
    try {
      await get().saveAllDirtyFiles();
      const refs = await ipc.lspReferences(project.rootPath, activeTabPath, targetLine, targetCol);
      set({
        lspReferences: refs,
        bottomPanelOpen: true,
        bottomPanelTab: 'references',
      });
      if (refs.length === 0) {
        get().showToast('未找到相关引用', 'info');
      }
    } catch (err) {
      get().showToast(`查找引用失败: ${String(err)}`, 'info');
    }
  },

  performLspRename: async (newName) => {
    const { project, activeTabPath, editorCursor, tabs } = get();
    if (!project || !activeTabPath || !newName.trim()) return;
    try {
      await get().saveAllDirtyFiles();
      const res = await ipc.lspRename(
        project.rootPath,
        activeTabPath,
        editorCursor.line,
        editorCursor.col,
        newName.trim()
      );
      // Reload any open tabs modified by cross-file rename
      const reloadedTabs = await Promise.all(
        tabs.map(async (t) => {
          if (!t.isBinary && res.modifiedFiles.includes(t.path)) {
            const fresh = await ipc.readTextFile(project.rootPath, t.path);
            return { ...t, content: fresh, savedContent: fresh, isDirty: false };
          }
          return t;
        })
      );
      set({ tabs: reloadedTabs, renameDialogOpen: false });
      ipc
        .indexProject(project.rootPath)
        .then((idx) => set({ projectIndex: idx }))
        .catch(() => {});
      get().showToast(
        `已完成跨文件重命名：更新 ${res.modifiedFiles.length} 个文件，共 ${res.totalEdits} 处引用`,
        'success'
      );
    } catch (err) {
      get().showToast(String(err), 'error');
    }
  },

  createNewFile: async (relPath) => {
    const { project } = get();
    if (!project) return;
    try {
      const cleaned = relPath.trim().replace(/^\/+/, '');
      if (!cleaned) return;
      await ipc.createFile(project.rootPath, cleaned, '');
      await get().refreshProjectTree();
      await get().openFileTab(cleaned);
    } catch (err) {
      get().showToast(String(err), 'error');
    }
  },

  createNewFolder: async (relPath) => {
    const { project } = get();
    if (!project) return;
    try {
      const cleaned = relPath.trim().replace(/^\/+/, '');
      if (!cleaned) return;
      await ipc.createDir(project.rootPath, cleaned);
      await get().refreshProjectTree();
    } catch (err) {
      get().showToast(String(err), 'error');
    }
  },

  renameProjectItem: async (oldRel, newRel) => {
    const { project, tabs, activeTabPath, mainFile } = get();
    if (!project) return;
    try {
      await ipc.renamePath(project.rootPath, oldRel, newRel);
      const newName = newRel.split(/[/\\]/).pop() || newRel;
      set({
        tabs: tabs.map((t) => (t.path === oldRel ? { ...t, path: newRel, name: newName } : t)),
        activeTabPath: activeTabPath === oldRel ? newRel : activeTabPath,
        mainFile: mainFile === oldRel ? newRel : mainFile,
      });
      await get().refreshProjectTree();
    } catch (err) {
      get().showToast(String(err), 'error');
    }
  },

  deleteProjectItem: async (relPath) => {
    const { project } = get();
    if (!project) return;
    try {
      await ipc.deletePath(project.rootPath, relPath);
      get().closeTab(relPath);
      await get().refreshProjectTree();
    } catch (err) {
      get().showToast(String(err), 'error');
    }
  },

  setEngine: (engine) => set({ engine }),
  setAutoCompile: (autoCompile) => set({ autoCompile }),
  setDraftMode: (draftMode) => set({ draftMode }),
  setStopOnFirstError: (stopOnFirstError) => set({ stopOnFirstError }),
  setShellEscape: (shellEscape) => set({ shellEscape }),
  setCompileStage: (compileStage) => {
    set({ compileStage });
    get().broadcastDetachedPdfState();
  },

  compileCurrentProject: async (opts) => {
    const { project, mainFile, engine, draftMode, stopOnFirstError, shellEscape } = get();
    if (!project || !mainFile) {
      get().showToast('请先指定一个 .tex 主入口文件', 'error');
      return;
    }

    try {
      await get().saveAllDirtyFiles();
      set({ isCompiling: true, compileStage: '正在准备编译...' });
      get().broadcastDetachedPdfState();

      const result = await ipc.compileProject({
        projectRoot: project.rootPath,
        mainFile,
        engine,
        draftMode,
        stopOnFirstError,
        shellEscape,
        cleanBuild: opts?.cleanBuild ?? false,
      });

      let nextPdfData = get().pdfData;
      let nextPdfVersion = get().pdfVersion;

      if (result.pdfPath) {
        try {
          nextPdfData = await ipc.readBinaryFile(result.pdfPath);
          nextPdfVersion = result.pdfVersion;
        } catch (pdfErr) {
          get().showToast(`读取编译产出的 PDF 失败: ${String(pdfErr)}`, 'error');
        }
      }

      set({
        isCompiling: false,
        compileStage: '',
        compileResult: result,
        pdfData: nextPdfData,
        pdfVersion: nextPdfVersion,
        bottomPanelOpen: result.errorCount > 0 ? true : get().bottomPanelOpen,
        bottomPanelTab: result.errorCount > 0 ? 'problems' : get().bottomPanelTab,
      });
      get().broadcastDetachedPdfState();
    } catch (err) {
      set({ isCompiling: false, compileStage: '' });
      get().broadcastDetachedPdfState();
      get().showToast(`编译失败: ${String(err)}`, 'error');
    }
  },

  cancelActiveCompile: async () => {
    const { project } = get();
    if (!project) return;
    await ipc.cancelCompile(project.rootPath);
    set({ isCompiling: false, compileStage: '' });
    get().broadcastDetachedPdfState();
    get().showToast('已中止当前编译任务', 'info');
  },

  triggerForwardSync: async () => {
    const { project, activeTabPath, editorCursor, compileResult, detachedPdfOpen } = get();
    if (!project || !activeTabPath || !compileResult?.pdfPath) {
      get().showToast('请先编译生成 PDF 后再使用 SyncTeX 正向跳转', 'info');
      return;
    }
    try {
      const res = await ipc.synctexForward(
        project.rootPath,
        activeTabPath,
        editorCursor.line,
        editorCursor.col,
        compileResult.pdfPath
      );
      const payload = { ...res, nonce: Date.now() };
      if (detachedPdfOpen) {
        void ipc.emitDetachedForwardSync(payload).catch(() => {});
      } else {
        set({ pdfPreviewOpen: true, forwardSyncTarget: payload });
      }
    } catch (err) {
      get().showToast(String(err), 'info');
    }
  },

  handleInverseSync: async (page, x, y) => {
    const { project, compileResult } = get();
    if (!project || !compileResult?.pdfPath) return;
    try {
      const res = await ipc.synctexInverse(project.rootPath, compileResult.pdfPath, page, x, y);
      await get().jumpToFileLine(res.file, res.line, res.column);
    } catch (err) {
      get().showToast(String(err), 'info');
    }
  },

  fetchWordCount: async () => {
    const { project, mainFile } = get();
    if (!project || !mainFile) return;
    try {
      await get().saveAllDirtyFiles();
      const wc = await ipc.runWordCount(project.rootPath, mainFile);
      set({ wordCount: wc, wordCountOpen: true });
    } catch (err) {
      get().showToast(`字数统计失败: ${String(err)}`, 'error');
    }
  },

  closeWordCount: () => set({ wordCountOpen: false }),

  // === Phase 3 Actions ===
  setEditorMode: (editorMode) => set({ editorMode }),
  openTableEditor: (ctx) => set({ tableEditorContext: ctx ?? {} }),
  closeTableEditor: () => set({ tableEditorContext: null }),
  setHistoryModalOpen: (historyModalOpen) => set({ historyModalOpen }),
  setZoteroModalOpen: (zoteroModalOpen) => set({ zoteroModalOpen }),
  setLintEnabled: (lintEnabled) => {
    set({ lintEnabled, lintDiagnostics: lintEnabled ? get().lintDiagnostics : [] });
    if (lintEnabled) {
      void get().runLintOnActiveFile();
    }
  },

  runLintOnActiveFile: async () => {
    const { lintEnabled, tabs, activeTabPath } = get();
    if (!lintEnabled || !activeTabPath || !activeTabPath.endsWith('.tex')) {
      set({ lintDiagnostics: [] });
      return;
    }
    const tab = tabs.find((t) => t.path === activeTabPath);
    if (!tab || tab.isBinary) return;
    try {
      const items = await ipc.lintLatexBuffer(tab.path, tab.content);
      if (get().activeTabPath === tab.path) {
        set({ lintDiagnostics: items });
      }
    } catch {
      // ignore if chktex unavailable
    }
  },

  applyQuickFix: async (item) => {
    if (!item.quickFix || !item.file || !item.line) return;
    await get().openFileTab(item.file, item.line);
    const tab = get().tabs.find((t) => t.path === item.file);
    if (!tab || tab.isBinary) return;
    const lines = tab.content.split('\n');
    const idx = item.line - 1;
    if (idx < 0 || idx >= lines.length) return;
    if (!lines[idx].includes(item.quickFix.original)) {
      get().showToast('该行内容已变更，未能自动应用快速修复', 'info');
      return;
    }
    lines[idx] = lines[idx].replace(item.quickFix.original, item.quickFix.replacement);
    get().updateActiveTabContent(tab.path, lines.join('\n'));
    get().showToast(`已应用修复：${item.quickFix.label}`, 'success');
    void get().runLintOnActiveFile();
  },

  replaceLinesInActiveTab: (startLine, endLine, replacement) => {
    const { activeTabPath, tabs } = get();
    if (!activeTabPath) return;
    const tab = tabs.find((t) => t.path === activeTabPath);
    if (!tab || tab.isBinary) return;
    const lines = tab.content.split('\n');
    const s = Math.max(0, startLine - 1);
    const e = Math.min(lines.length, endLine);
    const repLines = replacement.replace(/\r\n/g, '\n').split('\n');
    lines.splice(s, Math.max(0, e - s), ...repLines);
    get().updateActiveTabContent(tab.path, lines.join('\n'));
  },

  reloadOpenTabsFromDisk: async (onlyPaths) => {
    const { project, tabs } = get();
    if (!project) return;
    const updated = await Promise.all(
      tabs.map(async (t) => {
        if (t.isBinary) return t;
        if (onlyPaths && !onlyPaths.includes(t.path)) return t;
        try {
          const fresh = await ipc.readTextFile(project.rootPath, t.path);
          return { ...t, content: fresh, savedContent: fresh, isDirty: false };
        } catch {
          return t;
        }
      })
    );
    set({ tabs: updated });
    await get().refreshProjectTree();
    void get().runLintOnActiveFile();
  },

  // === Phase 4 Actions ===
  setEditorSelection: (editorSelection) => set({ editorSelection }),

  replaceRangeInEditor: (from, to, text) =>
    set({ pendingReplaceRange: { from, to, text, nonce: Date.now() } }),

  openAiAssistant: (launch) => {
    set({
      aiSidebarOpen: true,
      aiAssistantLaunch: {
        prompt: launch?.prompt,
        openSettingsTab: launch?.openSettingsTab ?? false,
        autoSend: launch?.autoSend ?? false,
        nonce: Date.now(),
      },
    });
  },

  toggleAiSidebar: () => {
    const isOpen = get().aiSidebarOpen;
    if (isOpen) {
      set({ aiSidebarOpen: false });
    } else {
      get().openAiAssistant();
    }
  },

  setAiChatMessages: (next) =>
    set((s) => ({
      aiChatMessages: typeof next === 'function' ? next(s.aiChatMessages) : next,
    })),

  clearAiChatMessages: () => set({ aiChatMessages: [] }),

  closeAiAssistant: () => set({ aiSidebarOpen: false }),

  saveAiConfigState: async (cfg) => {
    const saved = await ipc.saveAiConfig(cfg);
    set({ aiConfig: saved });
    get().showToast(
      `AI 配置已保存（当前：${saved.activeProvider === 'openai' ? 'OpenAI' : 'Google AI Studio'}）`,
      'success'
    );
  },

  diagnoseErrorWithAi: (diag) => {
    const prompt = `请诊断并修复这条 LaTeX 报错（${diag.file || '当前文档'}${diag.line ? ` 第 ${diag.line} 行` : ''}）：\n${diag.message}${diag.rawExcerpt ? `\n${diag.rawExcerpt}` : ''}`;
    set({
      aiSidebarOpen: true,
      aiAssistantLaunch: {
        prompt,
        openSettingsTab: false,
        autoSend: true,
        nonce: Date.now(),
      },
    });
  },

  setArxivModalOpen: (arxivModalOpen) => set({ arxivModalOpen }),
  setMathPanelOpen: (mathPanelOpen) => set({ mathPanelOpen }),
  setKeybindingsModalOpen: (keybindingsModalOpen) => set({ keybindingsModalOpen }),

  updateKeybinding: (id, combo) => {
    const next = { ...get().keybindings, [id]: combo };
    saveKeybindings(next);
    set({ keybindings: next });
  },

  resetKeybindings: () => {
    const defaults = getDefaultKeybindings();
    saveKeybindings(defaults);
    set({ keybindings: defaults });
    get().showToast('已恢复全部默认快捷键', 'info');
  },

  refreshPlugins: async () => {
    try {
      const plugins = await ipc.listPlugins();
      set({ plugins });
    } catch {
      // ignore
    }
  },

  saveUserPlugin: async (manifest) => {
    try {
      const plugins = await ipc.savePlugin(manifest);
      set({ plugins });
      get().showToast(`已更新插件「${manifest.name}」`, 'success');
    } catch (err) {
      get().showToast(String(err), 'error');
    }
  },

  deleteUserPlugin: async (pluginId) => {
    try {
      const plugins = await ipc.deletePlugin(pluginId);
      set({ plugins });
      get().showToast('已删除自定义插件', 'info');
    } catch (err) {
      get().showToast(String(err), 'error');
    }
  },

  runEnabledPluginTransforms: () => {
    const { activeTabPath, tabs, plugins } = get();
    if (!activeTabPath) return;
    const tab = tabs.find((t) => t.path === activeTabPath);
    if (!tab || tab.isBinary) return;

    let next = tab.content;
    let appliedRules = 0;
    for (const p of plugins) {
      if (!p.enabled) continue;
      for (const rule of p.transforms) {
        try {
          const flags = rule.pattern.startsWith('(?m)') ? 'gm' : 'g';
          const cleanPat = rule.pattern.replace(/^\(\?m\)/, '');
          const re = new RegExp(cleanPat, flags);
          const replaced = next.replace(re, rule.replacement);
          if (replaced !== next) {
            next = replaced;
            appliedRules++;
          }
        } catch {
          // ignore malformed regex
        }
      }
    }

    if (next !== tab.content) {
      get().updateActiveTabContent(tab.path, next);
      get().showToast(`插件格式化完成：已应用 ${appliedRules} 条清理规则`, 'success');
    } else {
      get().showToast('当前文档已经非常整洁，无需格式化调整', 'info');
    }
  },
}));
