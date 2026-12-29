import { invoke } from '@tauri-apps/api/core';
import { emit, listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open, save } from '@tauri-apps/plugin-dialog';

import type {
  AiChatRequest,
  AiChatResponse,
  AiConfig,
  AiConnectionTestResult,
  AiModelOption,
  AiProvider,
  ArxivExportOptions,
  ArxivExportResult,
  ArxivReadinessReport,
  CompileProgressEvent,
  CompileRequest,
  CompileResult,
  DetachedPdfSyncPayload,
  DiagnosticItem,
  FileDiffResult,
  GitCommitEntry,
  GitStatusInfo,
  HistorySnapshot,
  LspCompletionItem,
  LspLocation,
  LspRenameResult,
  LspStatus,
  PackageLookupResult,
  ProjectIndex,
  ProjectInfo,
  SearchMatch,
  SyncTexForwardResult,
  SyncTexInverseResult,
  TemplateMeta,
  TexRuntimeInfo,
  UserPluginManifest,
  WordCountResult,
  ZoteroEntry,
  ZoteroSourceInfo,
} from '../types/ide';

export const ipc = {
  // TeX Runtime & Offline Package Resolver
  getTexRuntime: () => invoke<TexRuntimeInfo>('get_tex_runtime'),
  listTexRuntimes: () => invoke<TexRuntimeInfo[]>('list_tex_runtimes'),
  setActiveTexRuntime: (binDir: string | null) =>
    invoke<TexRuntimeInfo>('set_active_tex_runtime', { binDir }),
  importTexpackArchive: (archivePath: string) =>
    invoke<TexRuntimeInfo>('import_texpack_archive', { archivePath }),
  lookupMissingPackage: (query: string) =>
    invoke<PackageLookupResult | null>('lookup_missing_package', { query }),
  installTexPackage: (packageName: string) =>
    invoke<string>('install_tex_package', { packageName }),

  // Offline Templates
  listTemplates: () => invoke<TemplateMeta[]>('list_templates'),

  // Project & Files
  openProject: (rootPath: string) => invoke<ProjectInfo>('open_project', { rootPath }),
  createStarterProject: (template: string, targetDir?: string) =>
    invoke<ProjectInfo>('create_starter_project', { template, targetDir: targetDir ?? null }),
  readTextFile: (projectRoot: string, relPath: string) =>
    invoke<string>('read_text_file', { projectRoot, relPath }),
  writeTextFile: (projectRoot: string, relPath: string, content: string) =>
    invoke<void>('write_text_file', { projectRoot, relPath, content }),
  saveProjectBinaryFile: (projectRoot: string, relPath: string, bytes: Uint8Array) =>
    invoke<void>('save_project_binary_file', {
      projectRoot,
      relPath,
      bytes: Array.from(bytes),
    }),
  createFile: (projectRoot: string, relPath: string, initialContent?: string) =>
    invoke<void>('create_file', { projectRoot, relPath, initialContent: initialContent ?? '' }),
  createDir: (projectRoot: string, relPath: string) =>
    invoke<void>('create_dir', { projectRoot, relPath }),
  renamePath: (projectRoot: string, oldRel: string, newRel: string) =>
    invoke<void>('rename_path', { projectRoot, oldRel, newRel }),
  deletePath: (projectRoot: string, relPath: string) =>
    invoke<void>('delete_path', { projectRoot, relPath }),
  indexProject: (projectRoot: string) => invoke<ProjectIndex>('index_project', { projectRoot }),

  // Compiler & Binary Read
  compileProject: (request: CompileRequest) =>
    invoke<CompileResult>('compile_project', { request }),
  cancelCompile: (projectRoot: string) => invoke<boolean>('cancel_compile', { projectRoot }),
  readBinaryFile: async (filePath: string): Promise<Uint8Array> => {
    const buffer = await invoke<ArrayBuffer>('read_binary_file', { filePath });
    return new Uint8Array(buffer);
  },
  readProjectBinaryFile: async (projectRoot: string, relPath: string): Promise<Uint8Array> => {
    const buffer = await invoke<ArrayBuffer>('read_project_binary_file', { projectRoot, relPath });
    return new Uint8Array(buffer);
  },

  // SyncTeX
  synctexForward: (
    projectRoot: string,
    sourceFile: string,
    line: number,
    column: number,
    pdfPath: string
  ) =>
    invoke<SyncTexForwardResult>('synctex_forward', {
      projectRoot,
      sourceFile,
      line,
      column,
      pdfPath,
    }),
  synctexInverse: (projectRoot: string, pdfPath: string, page: number, x: number, y: number) =>
    invoke<SyncTexInverseResult>('synctex_inverse', {
      projectRoot,
      pdfPath,
      page,
      x,
      y,
    }),

  // Overleaf Import/Export & Utilities
  importOverleafZip: (zipPath: string, destinationDir: string) =>
    invoke<ProjectInfo>('import_overleaf_zip', { zipPath, destinationDir }),
  exportOverleafZip: (projectRoot: string, outputZipPath: string) =>
    invoke<number>('export_overleaf_zip', { projectRoot, outputZipPath }),
  exportCompiledPdf: (pdfPath: string, outputPdfPath: string) =>
    invoke<void>('export_compiled_pdf', { pdfPath, outputPdfPath }),
  runWordCount: (projectRoot: string, mainFile: string) =>
    invoke<WordCountResult>('run_word_count', { projectRoot, mainFile }),
  searchInProject: (projectRoot: string, query: string, caseSensitive: boolean) =>
    invoke<SearchMatch[]>('search_in_project', { projectRoot, query, caseSensitive }),

  // texlab LSP
  lspStart: (projectRoot: string) => invoke<LspStatus>('lsp_start', { projectRoot }),
  lspSyncDocument: (projectRoot: string, relPath: string, content: string) =>
    invoke<void>('lsp_sync_document', { projectRoot, relPath, content }),
  lspDefinition: (projectRoot: string, relPath: string, line: number, column: number) =>
    invoke<LspLocation[]>('lsp_definition', { projectRoot, relPath, line, column }),
  lspReferences: (projectRoot: string, relPath: string, line: number, column: number) =>
    invoke<LspLocation[]>('lsp_references', { projectRoot, relPath, line, column }),
  lspHover: (relPath: string, line: number, column: number) =>
    invoke<string | null>('lsp_hover', { relPath, line, column }),
  lspCompletion: (relPath: string, line: number, column: number) =>
    invoke<LspCompletionItem[]>('lsp_completion', { relPath, line, column }),
  lspRename: (
    projectRoot: string,
    relPath: string,
    line: number,
    column: number,
    newName: string
  ) => invoke<LspRenameResult>('lsp_rename', { projectRoot, relPath, line, column, newName }),

  // Phase 3: Local Version History & Diff
  listHistorySnapshots: (projectRoot: string) =>
    invoke<HistorySnapshot[]>('list_history_snapshots', { projectRoot }),
  createHistorySnapshot: (projectRoot: string, label?: string | null) =>
    invoke<HistorySnapshot>('create_history_snapshot', { projectRoot, label: label ?? null }),
  diffHistorySnapshot: (projectRoot: string, snapshotId: string, relFile?: string | null) =>
    invoke<FileDiffResult[]>('diff_history_snapshot', {
      projectRoot,
      snapshotId,
      relFile: relFile ?? null,
    }),
  restoreHistorySnapshot: (projectRoot: string, snapshotId: string, relFile?: string | null) =>
    invoke<string[]>('restore_history_snapshot', {
      projectRoot,
      snapshotId,
      relFile: relFile ?? null,
    }),

  // Phase 3: Built-in Git Panel
  gitStatus: (projectRoot: string) => invoke<GitStatusInfo>('git_status', { projectRoot }),
  gitInit: (projectRoot: string) => invoke<GitStatusInfo>('git_init', { projectRoot }),
  gitStage: (projectRoot: string, paths: string[]) =>
    invoke<GitStatusInfo>('git_stage', { projectRoot, paths }),
  gitUnstage: (projectRoot: string, paths: string[]) =>
    invoke<GitStatusInfo>('git_unstage', { projectRoot, paths }),
  gitDiscard: (projectRoot: string, relPath: string) =>
    invoke<GitStatusInfo>('git_discard', { projectRoot, relPath }),
  gitCommit: (projectRoot: string, message: string) =>
    invoke<GitStatusInfo>('git_commit', { projectRoot, message }),
  gitLog: (projectRoot: string, limit?: number) =>
    invoke<GitCommitEntry[]>('git_log', { projectRoot, limit: limit ?? 20 }),
  gitDiffFile: (projectRoot: string, relPath: string, staged: boolean) =>
    invoke<FileDiffResult>('git_diff_file', { projectRoot, relPath, staged }),
  gitBranches: (projectRoot: string) => invoke<string[]>('git_branches', { projectRoot }),
  gitCheckout: (projectRoot: string, branch: string, create: boolean) =>
    invoke<GitStatusInfo>('git_checkout', { projectRoot, branch, create }),
  gitSync: (projectRoot: string, action: 'pull' | 'push') =>
    invoke<string>('git_sync', { projectRoot, action }),

  // Phase 3: Offline Zotero Integration
  detectZoteroSources: () => invoke<ZoteroSourceInfo[]>('detect_zotero_sources'),
  queryZoteroLibrary: (sourcePath: string, query?: string | null) =>
    invoke<ZoteroEntry[]>('query_zotero_library', { sourcePath, query: query ?? null }),
  syncZoteroEntriesToBib: (projectRoot: string, bibRelPath: string, entries: ZoteroEntry[]) =>
    invoke<number>('sync_zotero_entries_to_bib', { projectRoot, bibRelPath, entries }),

  // Phase 3: ChkTeX + Offline Academic Spellcheck
  lintLatexBuffer: (relPath: string, content: string) =>
    invoke<DiagnosticItem[]>('lint_latex_buffer', { relPath, content }),

  // Phase 4: AI Assistant (OpenAI + Google AI Studio / Gemini Chat)
  getAiConfig: () => invoke<AiConfig>('get_ai_config'),
  saveAiConfig: (config: AiConfig) => invoke<AiConfig>('save_ai_config', { config }),
  runAiChat: (request: AiChatRequest) => invoke<AiChatResponse>('run_ai_chat', { request }),
  testAiConnection: (config: AiConfig, provider: AiProvider) =>
    invoke<AiConnectionTestResult>('test_ai_connection', { config, provider }),
  fetchAiModels: (config: AiConfig, provider: AiProvider) =>
    invoke<AiModelOption[]>('fetch_ai_models', { config, provider }),

  // Phase 4: arXiv Clean Packager
  analyzeArxivReadiness: (projectRoot: string, mainFile: string) =>
    invoke<ArxivReadinessReport>('analyze_arxiv_readiness', { projectRoot, mainFile }),
  buildArxivPackage: (options: ArxivExportOptions) =>
    invoke<ArxivExportResult>('build_arxiv_package', { options }),

  // Phase 4: Extensible User Plugins
  listPlugins: () => invoke<UserPluginManifest[]>('list_plugins'),
  savePlugin: (manifest: UserPluginManifest) =>
    invoke<UserPluginManifest[]>('save_plugin', { manifest }),
  deletePlugin: (pluginId: string) => invoke<UserPluginManifest[]>('delete_plugin', { pluginId }),

  // OS File Association Open Handler (macOS Finder double-click .tex)
  takePendingOpenPaths: () => invoke<string[]>('take_pending_open_paths'),
  resolveExternalTexTarget: (path: string) =>
    invoke<{ rootPath: string; relFile: string | null }>('resolve_external_tex_target', { path }),
  onOpenExternalPath: (cb: (absPath: string) => void): Promise<UnlistenFn> =>
    listen<string>('open:external-path', (e) => cb(e.payload)),

  // Events (Compile progress + Dual-Screen PDF sync)
  onCompileProgress: (cb: (event: CompileProgressEvent) => void): Promise<UnlistenFn> =>
    listen<CompileProgressEvent>('compile:progress', (e) => cb(e.payload)),

  emitDetachedPdfState: (payload: DetachedPdfSyncPayload) =>
    emit('pdf-window:state-sync', payload),
  onDetachedPdfState: (cb: (payload: DetachedPdfSyncPayload) => void): Promise<UnlistenFn> =>
    listen<DetachedPdfSyncPayload>('pdf-window:state-sync', (e) => cb(e.payload)),

  emitDetachedForwardSync: (payload: SyncTexForwardResult & { nonce: number }) =>
    emit('pdf-window:forward-sync', payload),
  onDetachedForwardSync: (
    cb: (payload: SyncTexForwardResult & { nonce: number }) => void
  ): Promise<UnlistenFn> =>
    listen<SyncTexForwardResult & { nonce: number }>('pdf-window:forward-sync', (e) =>
      cb(e.payload)
    ),

  emitDetachedInverseSync: (payload: { page: number; x: number; y: number }) =>
    emit('pdf-window:inverse-sync', payload),
  onDetachedInverseSync: (
    cb: (payload: { page: number; x: number; y: number }) => void
  ): Promise<UnlistenFn> =>
    listen<{ page: number; x: number; y: number }>('pdf-window:inverse-sync', (e) => cb(e.payload)),

  emitDetachedRequestState: () => emit('pdf-window:request-state', {}),
  onDetachedRequestState: (cb: () => void): Promise<UnlistenFn> =>
    listen('pdf-window:request-state', () => cb()),

  // Native File Dialogs
  pickFolder: async (title: string): Promise<string | null> => {
    const selected = await open({ directory: true, multiple: false, title });
    return typeof selected === 'string' ? selected : null;
  },
  pickZipFile: async (): Promise<string | null> => {
    const selected = await open({
      directory: false,
      multiple: false,
      title: '选择 Overleaf 导出的 .zip 项目压缩包',
      filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
    });
    return typeof selected === 'string' ? selected : null;
  },
  pickTexpackFile: async (): Promise<string | null> => {
    const selected = await open({
      directory: false,
      multiple: false,
      title: '选择离线 TeX Live 扩展包 (.texpack.tar.gz / .tar.gz)',
      filters: [{ name: 'TeX Offline Pack', extensions: ['gz', 'tgz', 'texpack'] }],
    });
    return typeof selected === 'string' ? selected : null;
  },
  pickZoteroSourceFile: async (): Promise<string | null> => {
    const selected = await open({
      directory: false,
      multiple: false,
      title: '选择本地 Zotero 数据库或文献文件 (.sqlite / .bib / .ris / .json)',
      filters: [{ name: 'Zotero / Bibliography', extensions: ['sqlite', 'bib', 'ris', 'json'] }],
    });
    return typeof selected === 'string' ? selected : null;
  },
  pickSavePath: async (
    title: string,
    defaultPath: string,
    filterName: string,
    extensions: string[]
  ): Promise<string | null> => {
    const selected = await save({
      title,
      defaultPath,
      filters: [{ name: filterName, extensions }],
    });
    return typeof selected === 'string' ? selected : null;
  },
};
