export type CompilerEngine = 'pdflatex' | 'xelatex' | 'lualatex' | 'latexdvipdf';

export interface TexRuntimeInfo {
  available: boolean;
  source: string;
  binDir: string;
  version: string;
  isActive: boolean;
  isRelocatable: boolean;
  hasLatexmk: boolean;
  hasPdflatex: boolean;
  hasXelatex: boolean;
  hasLualatex: boolean;
  hasSynctex: boolean;
  hasBiber: boolean;
  hasBibtex: boolean;
  hasTexcount: boolean;
  hasChktex: boolean;
  hasTlmgr: boolean;
  hasTexlab: boolean;
  texlabPath: string | null;
  tlpdbIndexedFiles: number;
}

export interface FileNode {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  extension: string | null;
  children: FileNode[] | null;
}

export interface ProjectInfo {
  rootPath: string;
  name: string;
  mainFile: string | null;
  recommendedEngine: CompilerEngine;
  recommendedReason: string | null;
  files: FileNode[];
}

export interface CompileRequest {
  projectRoot: string;
  mainFile: string;
  engine: CompilerEngine;
  draftMode: boolean;
  stopOnFirstError: boolean;
  shellEscape: boolean;
  cleanBuild: boolean;
}

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface DiagnosticQuickFix {
  label: string;
  original: string;
  replacement: string;
}

export interface DiagnosticItem {
  id: string;
  severity: DiagnosticSeverity;
  file: string | null;
  line: number | null;
  message: string;
  rawExcerpt: string;
  hint: string | null;
  category: string;
  missingPackage: string | null;
  quickFix?: DiagnosticQuickFix | null;
}

export interface CompileResult {
  success: boolean;
  exitCode: number;
  pdfPath: string | null;
  logPath: string | null;
  rawLog: string;
  diagnostics: DiagnosticItem[];
  errorCount: number;
  warningCount: number;
  elapsedMs: number;
  engineUsed: CompilerEngine;
  pdfVersion: number;
}

export interface CompileProgressEvent {
  projectRoot: string;
  stage: string;
  detail: string;
}

export interface SyncTexRect {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SyncTexForwardResult {
  page: number;
  x: number;
  y: number;
  rects: SyncTexRect[];
}

export interface SyncTexInverseResult {
  file: string;
  line: number;
  column: number;
}

export interface OutlineItem {
  level: number;
  command: string;
  title: string;
  file: string;
  line: number;
}

export interface LabelItem {
  label: string;
  file: string;
  line: number;
  context: string;
}

export interface BibItem {
  key: string;
  entryType: string;
  title: string;
  author: string;
  year: string;
  file: string;
  line: number;
}

export interface ProjectIndex {
  outline: OutlineItem[];
  labels: LabelItem[];
  citations: BibItem[];
  images: string[];
  texFiles: string[];
}

export interface WordCountResult {
  wordsText: number;
  wordsHeaders: number;
  wordsCaptions: number;
  mathInlines: number;
  mathDisplays: number;
  rawOutput: string;
}

export interface SearchMatch {
  file: string;
  line: number;
  column: number;
  lineText: string;
}

export interface PackageLookupResult {
  filename: string;
  packageName: string;
  description: string;
}

export interface TemplateMeta {
  id: string;
  name: string;
  category: string;
  engine: CompilerEngine;
  description: string;
  tags: string[];
  accent: string;
}

export interface LspStatus {
  available: boolean;
  running: boolean;
  binaryPath: string;
  version: string;
}

export interface LspLocation {
  file: string;
  line: number;
  column: number;
  preview: string;
}

export interface LspCompletionItem {
  label: string;
  insertText: string;
  detail: string;
  documentation: string;
}

export interface LspRenameResult {
  modifiedFiles: string[];
  totalEdits: number;
}

export interface PastedImagePayload {
  bytes: Uint8Array;
  previewUrl: string;
  defaultRelPath: string;
  mimeType: string;
}

export interface DetachedPdfSyncPayload {
  projectRoot: string;
  mainFile: string | null;
  pdfPath: string | null;
  pdfVersion: number;
  theme: 'light' | 'dark';
  isCompiling: boolean;
  compileStage: string;
}

// === Phase 3 Types ===

export type EditorMode = 'code' | 'visual';
export type ActivityView = 'explorer' | 'search' | 'bib' | 'templates' | 'git';
export type BottomPanelTab = 'problems' | 'output' | 'references';

export interface TableEditorContext {
  initialTex?: string;
  replaceRange?: { startLine: number; endLine: number };
}

export interface HistorySnapshot {
  id: string;
  timestampMs: number;
  label: string | null;
  trigger: string;
  fileCount: number;
  changedFiles: string[];
  contentHash: string;
}

export interface DiffLine {
  kind: 'context' | 'added' | 'removed';
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

export interface FileDiffResult {
  file: string;
  addedCount: number;
  removedCount: number;
  lines: DiffLine[];
}

export interface GitFileChange {
  path: string;
  status: string;
  staged: boolean;
  unstaged: boolean;
}

export interface GitStatusInfo {
  gitAvailable: boolean;
  isRepo: boolean;
  branch: string;
  ahead: number;
  behind: number;
  remotes: string[];
  changes: GitFileChange[];
}

export interface GitCommitEntry {
  hash: string;
  shortHash: string;
  author: string;
  relativeDate: string;
  message: string;
}

export interface ZoteroSourceInfo {
  kind: string;
  label: string;
  path: string;
  itemCount: number;
}

export interface ZoteroEntry {
  id: string;
  citeKey: string;
  entryType: string;
  title: string;
  authors: string;
  year: string;
  venue: string;
  doi: string;
  url: string;
  bibtex: string;
}

// === Phase 4 Types ===

export type AiProvider = 'openai' | 'gemini';
export type OpenAiReasoningEffort = 'auto' | 'low' | 'medium' | 'high' | 'xhigh';
export type GeminiThinkingLevel = 'auto' | 'minimal' | 'low' | 'medium' | 'high';

export interface AiConfig {
  activeProvider: AiProvider;
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiModel: string;
  openaiFastMode: boolean;
  openaiReasoningEffort: OpenAiReasoningEffort;
  geminiApiKey: string;
  geminiBaseUrl: string;
  geminiModel: string;
  geminiThinkingLevel: GeminiThinkingLevel;
  temperature: number;
}

export interface AiModelOption {
  id: string;
  label: string;
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiChatThreadItem extends AiChatMessage {
  id: string;
  selectionRange?: { from: number; to: number };
  model?: string;
  fastMode?: boolean;
}

export interface AiChatRequest {
  messages: AiChatMessage[];
  contextFile?: string | null;
  contextSelection?: string | null;
  contextDocument?: string | null;
  providerOverride?: AiProvider | null;
  modelOverride?: string | null;
  openaiFastModeOverride?: boolean | null;
  openaiReasoningEffortOverride?: OpenAiReasoningEffort | null;
  geminiThinkingLevelOverride?: GeminiThinkingLevel | null;
}

export interface AiChatResponse {
  provider: string;
  model: string;
  fastMode?: boolean;
  content: string;
  usageTokens?: number | null;
}

export interface AiConnectionTestResult {
  ok: boolean;
  provider: string;
  latencyMs: number;
  message: string;
}

export interface AiAssistantLaunch {
  prompt?: string;
  openSettingsTab?: boolean;
  autoSend?: boolean;
  nonce?: number;
}

export interface ArxivReadinessReport {
  mainFile: string;
  totalFiles: number;
  referencedFiles: string[];
  unusedFiles: string[];
  totalSizeBytes: number;
  bblFound: boolean;
  bblPath: string | null;
  usesBibliography: boolean;
  commentLineCount: number;
  needsPdfoutput: boolean;
  warnings: string[];
}

export interface ArxivExportOptions {
  projectRoot: string;
  mainFile: string;
  outputPath: string;
  stripComments: boolean;
  includeBbl: boolean;
  injectPdfoutput: boolean;
  onlyReferencedFiles: boolean;
  format: 'tar.gz' | 'zip';
}

export interface ArxivExportResult {
  outputPath: string;
  fileCount: number;
  archiveSizeBytes: number;
  includedBbl: boolean;
  strippedCommentLines: number;
  prunedFileCount: number;
}

export interface PluginSnippet {
  trigger: string;
  label: string;
  description: string;
  body: string;
}

export interface PluginTransformRule {
  name: string;
  pattern: string;
  replacement: string;
}

export interface UserPluginManifest {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  enabled: boolean;
  builtin: boolean;
  snippets: PluginSnippet[];
  transforms: PluginTransformRule[];
}

export interface OpenTab {
  path: string;
  name: string;
  content: string;
  savedContent: string;
  isDirty: boolean;
  isBinary: boolean;
  binaryUrl?: string;
}

export interface RecentProject {
  rootPath: string;
  name: string;
  lastOpenedAt: number;
}
