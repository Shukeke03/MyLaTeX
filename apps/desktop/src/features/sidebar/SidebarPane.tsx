import { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileCode2,
  FileImage,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  LayoutTemplate,
  Pencil,
  Plus,
  RefreshCw,
  Star,
  Trash2,
} from 'lucide-react';

import { ipc } from '../../lib/ipc';
import { useIdeStore } from '../../store/useIdeStore';
import type { ActivityView, FileNode, SearchMatch } from '../../types/ide';
import { GitTabContent } from './GitTabContent';

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'eps']);

function FileIcon({ node, expanded }: { node: FileNode; expanded: boolean }) {
  if (node.isDir) {
    return expanded ? (
      <FolderOpen size={15} color="#d97706" />
    ) : (
      <Folder size={15} color="#d97706" />
    );
  }
  const ext = node.extension?.toLowerCase();
  if (ext === 'tex') return <FileCode2 size={15} color="#0d9488" />;
  if (ext === 'bib') return <BookOpen size={15} color="#2563eb" />;
  if (ext && IMAGE_EXTS.has(ext)) return <FileImage size={15} color="#9333ea" />;
  return <FileText size={15} color="var(--orca-fg-muted)" />;
}

interface TreeItemProps {
  node: FileNode;
  depth: number;
  activePath: string | null;
  mainFile: string | null;
  onOpen: (path: string) => void;
  onSetMain: (path: string) => void;
  onRename: (node: FileNode) => void;
  onDelete: (node: FileNode) => void;
}

function FileTreeItem({
  node,
  depth,
  activePath,
  mainFile,
  onOpen,
  onSetMain,
  onRename,
  onDelete,
}: TreeItemProps) {
  const [expanded, setExpanded] = useState(depth < 2);
  const isActive = activePath === node.path;
  const isMain = mainFile === node.path;
  const isTex = !node.isDir && node.extension === 'tex';

  return (
    <div>
      <div
        className={`orca-tree-row ${isActive ? 'active' : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={() => {
          if (node.isDir) {
            setExpanded((e) => !e);
          } else {
            onOpen(node.path);
          }
        }}
      >
        {node.isDir ? (
          expanded ? (
            <ChevronDown size={13} opacity={0.65} />
          ) : (
            <ChevronRight size={13} opacity={0.65} />
          )
        ) : (
          <span style={{ width: 13 }} />
        )}

        <FileIcon node={node} expanded={expanded} />
        <span className="orca-tree-name" title={node.path}>
          {node.name}
        </span>

        {isMain && <span className="orca-pill-tag">主文件</span>}

        <div className="orca-tree-actions" onClick={(e) => e.stopPropagation()}>
          {isTex && !isMain && (
            <button
              className="orca-icon-btn"
              style={{ width: 22, height: 22 }}
              title="设为编译主文件"
              onClick={() => onSetMain(node.path)}
            >
              <Star size={12} />
            </button>
          )}
          <button
            className="orca-icon-btn"
            style={{ width: 22, height: 22 }}
            title="重命名"
            onClick={() => onRename(node)}
          >
            <Pencil size={12} />
          </button>
          <button
            className="orca-icon-btn"
            style={{ width: 22, height: 22 }}
            title="删除"
            onClick={() => onDelete(node)}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {node.isDir && expanded && node.children && (
        <div>
          {node.children.map((child) => (
            <FileTreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              activePath={activePath}
              mainFile={mainFile}
              onOpen={onOpen}
              onSetMain={onSetMain}
              onRename={onRename}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SearchTabContent() {
  const project = useIdeStore((s) => s.project);
  const jumpToFileLine = useIdeStore((s) => s.jumpToFileLine);
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [matches, setMatches] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!project || !query.trim()) {
      setMatches([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await ipc.searchInProject(project.rootPath, query, caseSensitive);
        setMatches(res);
      } catch {
        setMatches([]);
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [project, query, caseSensitive]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchMatch[]>();
    for (const m of matches) {
      const list = map.get(m.file) ?? [];
      list.push(m);
      map.set(m.file, list);
    }
    return Array.from(map.entries());
  }, [matches]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div style={{ padding: '4px 10px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', gap: 5 }}>
          <input
            className="orca-input"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索项目 .tex / .bib 内容..."
          />
          <button
            className={`orca-icon-btn ${caseSensitive ? 'active' : ''}`}
            style={{
              width: 30,
              height: 30,
              border: '1px solid var(--orca-border)',
              fontSize: 12,
              fontWeight: 600,
              flexShrink: 0,
            }}
            title="区分大小写 (Aa)"
            onClick={() => setCaseSensitive((v) => !v)}
          >
            Aa
          </button>
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)' }}>
          {searching
            ? '搜索中...'
            : query.trim()
              ? `共 ${matches.length} 处匹配（${grouped.length} 个文件）`
              : '输入关键词实时搜索整个项目'}
        </div>
      </div>

      <div className="orca-sidebar-scroll">
        {grouped.map(([file, items]) => (
          <div key={file} style={{ marginBottom: 8 }}>
            <div
              style={{
                padding: '3px 8px',
                fontSize: 12,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                color: 'var(--orca-fg-secondary)',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {file}
              </span>
              <span className="orca-count-badge">{items.length}</span>
            </div>
            {items.map((m, idx) => (
              <div
                key={`${m.file}-${m.line}-${idx}`}
                className="orca-tree-row"
                style={{ paddingLeft: 12, fontSize: 12.5 }}
                onClick={() => void jumpToFileLine(m.file, m.line, m.column)}
                title={`${m.file}:${m.line}`}
              >
                <span style={{ color: 'var(--orca-fg-muted)', fontSize: 11.5, minWidth: 26 }}>
                  L{m.line}
                </span>
                <span className="orca-tree-name" style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                  {m.lineText}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function BibliographyTabContent() {
  const projectIndex = useIdeStore((s) => s.projectIndex);
  const insertTextInEditor = useIdeStore((s) => s.insertTextInEditor);
  const jumpToFileLine = useIdeStore((s) => s.jumpToFileLine);
  const setZoteroModalOpen = useIdeStore((s) => s.setZoteroModalOpen);
  const [filter, setFilter] = useState('');

  const citations = useMemo(() => {
    const all = projectIndex?.citations ?? [];
    const q = filter.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (c) =>
        c.key.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.author.toLowerCase().includes(q) ||
        c.year.includes(q)
    );
  }, [projectIndex, filter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div style={{ padding: '4px 10px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <input
          className="orca-input"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="筛选 Key / 标题 / 作者 / 年份..."
        />
        <button
          className="orca-mini-pill accent"
          style={{ justifyContent: 'center', height: 28, width: '100%' }}
          onClick={() => setZoteroModalOpen(true)}
          title="从本机 Zotero 离线数据库或 .bib/.ris 导入参考文献"
        >
          <BookMarked size={13} />
          <span>从本地 Zotero 离线同步</span>
        </button>
      </div>
      <div className="orca-sidebar-scroll">
        {citations.length === 0 ? (
          <div style={{ padding: 10, color: 'var(--orca-fg-muted)', fontSize: 12.5 }}>
            暂未检测到 `.bib` 参考文献条目。
          </div>
        ) : (
          citations.map((c) => (
            <div
              key={`${c.file}-${c.key}`}
              style={{
                padding: '9px 10px',
                borderRadius: 8,
                border: '1px solid var(--orca-border)',
                background: 'var(--orca-surface)',
                marginBottom: 7,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <button
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    color: 'var(--orca-accent)',
                    fontWeight: 600,
                    fontFamily: 'var(--font-mono)',
                    fontSize: 12.5,
                    textAlign: 'left',
                  }}
                  onClick={() => void jumpToFileLine(c.file, c.line)}
                  title={`跳转到 ${c.file}:${c.line}`}
                >
                  {c.key}
                </button>
                <button
                  className="orca-mini-pill accent"
                  style={{ height: 22, padding: '0 7px', fontSize: 11.5 }}
                  title={`在编辑器光标处插入 \\cite{${c.key}}`}
                  onClick={() => insertTextInEditor(`\\cite{${c.key}}`)}
                >
                  <Plus size={11} />
                  <span>引用</span>
                </button>
              </div>
              {c.title && (
                <div style={{ fontSize: 12.5, marginTop: 4, lineHeight: 1.45 }}>{c.title}</div>
              )}
              <div style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)', marginTop: 3 }}>
                {[c.author, c.year].filter(Boolean).join(' · ')}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function SidebarPane({ width }: { width: number }) {
  const activityView = useIdeStore((s) => s.activityView);
  const selectActivityView = useIdeStore((s) => s.selectActivityView);
  const project = useIdeStore((s) => s.project);
  const projectIndex = useIdeStore((s) => s.projectIndex);
  const mainFile = useIdeStore((s) => s.mainFile);
  const activeTabPath = useIdeStore((s) => s.activeTabPath);
  const texRuntime = useIdeStore((s) => s.texRuntime);
  const openFileTab = useIdeStore((s) => s.openFileTab);
  const setMainFile = useIdeStore((s) => s.setMainFile);
  const refreshProjectTree = useIdeStore((s) => s.refreshProjectTree);
  const createNewFile = useIdeStore((s) => s.createNewFile);
  const createNewFolder = useIdeStore((s) => s.createNewFolder);
  const renameProjectItem = useIdeStore((s) => s.renameProjectItem);
  const deleteProjectItem = useIdeStore((s) => s.deleteProjectItem);
  const jumpToFileLine = useIdeStore((s) => s.jumpToFileLine);
  const setTemplateGalleryOpen = useIdeStore((s) => s.setTemplateGalleryOpen);
  const setRuntimeManagerOpen = useIdeStore((s) => s.setRuntimeManagerOpen);

  const [promptState, setPromptState] = useState<{
    mode: 'new-file' | 'new-folder' | 'rename';
    initialValue: string;
    oldPath?: string;
  } | null>(null);
  const [inputVal, setInputVal] = useState('');

  if (!project) return null;

  const setTab = (tab: ActivityView) => {
    if (activityView !== tab) {
      selectActivityView(tab);
    }
  };

  const openPrompt = (
    mode: 'new-file' | 'new-folder' | 'rename',
    initialValue: string,
    oldPath?: string
  ) => {
    setPromptState({ mode, initialValue, oldPath });
    setInputVal(initialValue);
  };

  const submitPrompt = async () => {
    if (!promptState || !inputVal.trim()) {
      setPromptState(null);
      return;
    }
    if (promptState.mode === 'new-file') {
      await createNewFile(inputVal.trim());
    } else if (promptState.mode === 'new-folder') {
      await createNewFolder(inputVal.trim());
    } else if (promptState.mode === 'rename' && promptState.oldPath) {
      await renameProjectItem(promptState.oldPath, inputVal.trim());
    }
    setPromptState(null);
  };

  return (
    <aside className="orca-sidebar" style={{ width }}>
      {/* Clean Orca Segmented Tab Switcher (Replaces clunky 50px Activity Bar!) */}
      <div className="orca-segmented-wrap">
        <div className="orca-segmented">
          <button
            className={`orca-seg-btn ${activityView === 'explorer' ? 'active' : ''}`}
            onClick={() => setTab('explorer')}
          >
            文件
          </button>
          <button
            className={`orca-seg-btn ${activityView === 'templates' ? 'active' : ''}`}
            onClick={() => setTab('templates')}
          >
            大纲
          </button>
          <button
            className={`orca-seg-btn ${activityView === 'search' ? 'active' : ''}`}
            onClick={() => setTab('search')}
          >
            搜索
          </button>
          <button
            className={`orca-seg-btn ${activityView === 'bib' ? 'active' : ''}`}
            onClick={() => setTab('bib')}
          >
            文献
          </button>
          <button
            className={`orca-seg-btn ${activityView === 'git' ? 'active' : ''}`}
            onClick={() => setTab('git')}
          >
            Git
          </button>
        </div>
      </div>

      {activityView === 'search' ? (
        <SearchTabContent />
      ) : activityView === 'bib' ? (
        <BibliographyTabContent />
      ) : activityView === 'git' ? (
        <GitTabContent />
      ) : activityView === 'templates' ? (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div className="orca-sidebar-toolbar">
            <span>文档章节大纲</span>
            <span>{projectIndex?.outline.length ?? 0}</span>
          </div>
          <div className="orca-sidebar-scroll">
            {!projectIndex || projectIndex.outline.length === 0 ? (
              <div style={{ padding: '10px 8px', color: 'var(--orca-fg-muted)', fontSize: 12.5 }}>
                暂未检测到 \section / \chapter 结构。
              </div>
            ) : (
              projectIndex.outline.map((item, idx) => (
                <div
                  key={`${item.file}-${item.line}-${idx}`}
                  className="orca-tree-row"
                  style={{ paddingLeft: 10 + Math.max(0, item.level - 1) * 12 }}
                  onClick={() => void jumpToFileLine(item.file, item.line)}
                  title={`${item.file}:${item.line}`}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 999,
                      background: item.level <= 2 ? 'var(--orca-accent)' : 'var(--orca-fg-muted)',
                      flexShrink: 0,
                    }}
                  />
                  <span className="orca-tree-name">{item.title}</span>
                  <span style={{ fontSize: 11, color: 'var(--orca-fg-muted)', flexShrink: 0 }}>
                    L{item.line}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div className="orca-sidebar-toolbar">
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              项目文件
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
              <button
                className="orca-icon-btn"
                style={{ width: 24, height: 24 }}
                title="新建文件"
                onClick={() => openPrompt('new-file', 'sections/new.tex')}
              >
                <FilePlus size={14} />
              </button>
              <button
                className="orca-icon-btn"
                style={{ width: 24, height: 24 }}
                title="新建文件夹"
                onClick={() => openPrompt('new-folder', 'figures')}
              >
                <FolderPlus size={14} />
              </button>
              <button
                className="orca-icon-btn"
                style={{ width: 24, height: 24 }}
                title="刷新目录"
                onClick={() => void refreshProjectTree()}
              >
                <RefreshCw size={13} />
              </button>
            </div>
          </div>

          {promptState && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitPrompt();
              }}
              style={{
                margin: '0 8px 8px',
                padding: '9px',
                borderRadius: 8,
                border: '1px solid var(--orca-border-strong)',
                background: 'var(--orca-surface)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)' }}>
                {promptState.mode === 'new-file'
                  ? '新建文件（支持相对路径）：'
                  : promptState.mode === 'new-folder'
                    ? '新建文件夹：'
                    : '重命名为：'}
              </span>
              <input
                className="orca-input"
                autoFocus
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setPromptState(null);
                }}
              />
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="orca-mini-pill"
                  onClick={() => setPromptState(null)}
                >
                  取消
                </button>
                <button type="submit" className="orca-primary-btn" style={{ height: 24, fontSize: 12 }}>
                  确认
                </button>
              </div>
            </form>
          )}

          <div className="orca-sidebar-scroll">
            {project.files.map((node) => (
              <FileTreeItem
                key={node.path}
                node={node}
                depth={0}
                activePath={activeTabPath}
                mainFile={mainFile}
                onOpen={(path) => void openFileTab(path)}
                onSetMain={setMainFile}
                onRename={(n) => openPrompt('rename', n.path, n.path)}
                onDelete={(n) => {
                  if (window.confirm(`确认删除 ${n.path} 吗？`)) {
                    void deleteProjectItem(n.path);
                  }
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Quiet Bottom Sidebar Shortcuts */}
      <div className="orca-sidebar-footer">
        <button
          className="orca-mini-pill"
          style={{ padding: '0 7px' }}
          onClick={() => setRuntimeManagerOpen(true)}
          title={texRuntime?.version || '管理离线 TeX 运行时'}
        >
          <Cpu size={13} color={texRuntime?.available ? 'var(--orca-success)' : 'var(--orca-danger)'} />
          <span>{texRuntime?.available ? 'TeX 就绪' : '配置 TeX'}</span>
        </button>

        <button
          className="orca-mini-pill"
          style={{ padding: '0 7px' }}
          onClick={() => setTemplateGalleryOpen(true)}
          title="打开离线学术模板画廊"
        >
          <LayoutTemplate size={13} />
          <span>模板库</span>
        </button>
      </div>
    </aside>
  );
}
