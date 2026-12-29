import { useCallback, useEffect, useState } from 'react';
import { BookMarked, Check, Database, FolderOpen, RefreshCw, Search, X } from 'lucide-react';

import { ipc } from '../../lib/ipc';
import { useIdeStore } from '../../store/useIdeStore';
import type { ZoteroEntry, ZoteroSourceInfo } from '../../types/ide';

export function ZoteroSyncModal() {
  const open = useIdeStore((s) => s.zoteroModalOpen);
  const setOpen = useIdeStore((s) => s.setZoteroModalOpen);
  const project = useIdeStore((s) => s.project);
  const reloadOpenTabsFromDisk = useIdeStore((s) => s.reloadOpenTabsFromDisk);
  const showToast = useIdeStore((s) => s.showToast);

  const [sources, setSources] = useState<ZoteroSourceInfo[]>([]);
  const [activePath, setActivePath] = useState<string>('');
  const [query, setQuery] = useState('');
  const [entries, setEntries] = useState<ZoteroEntry[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [targetBib, setTargetBib] = useState('references.bib');
  const [loading, setLoading] = useState(false);

  const loadLibrary = useCallback(
    async (srcPath: string, q: string) => {
      if (!srcPath) return;
      setLoading(true);
      try {
        const res = await ipc.queryZoteroLibrary(srcPath, q || null);
        setEntries(res);
      } catch (err) {
        showToast(String(err), 'error');
        setEntries([]);
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (!open) return;
    ipc
      .detectZoteroSources()
      .then((found) => {
        setSources(found);
        if (found.length > 0 && !activePath) {
          setActivePath(found[0].path);
        }
      })
      .catch(() => {});
  }, [open, activePath]);

  useEffect(() => {
    if (!open || !activePath) return;
    const timer = setTimeout(() => {
      void loadLibrary(activePath, query);
    }, 180);
    return () => clearTimeout(timer);
  }, [open, activePath, query, loadLibrary]);

  if (!open || !project) return null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBrowseSource = async () => {
    const picked = await ipc.pickZoteroSourceFile();
    if (picked) {
      setActivePath(picked);
      setSelectedIds(new Set());
    }
  };

  const handleSync = async () => {
    const chosen = entries.filter((e) => selectedIds.has(e.id));
    if (chosen.length === 0) {
      showToast('请先勾选至少一条参考文献', 'info');
      return;
    }
    try {
      const added = await ipc.syncZoteroEntriesToBib(project.rootPath, targetBib.trim() || 'references.bib', chosen);
      await reloadOpenTabsFromDisk([targetBib.trim() || 'references.bib']);
      showToast(
        added > 0
          ? `已离线同步 ${added} 条文献至 ${targetBib}（自动跳过重复 Key）`
          : `所选条目均已存在于 ${targetBib} 中`,
        'success'
      );
      setSelectedIds(new Set());
      setOpen(false);
    } catch (err) {
      showToast(`同步文献失败: ${String(err)}`, 'error');
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div
        className="modal-box"
        style={{
          width: 820,
          maxWidth: '94vw',
          height: '82vh',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookMarked size={18} color="var(--orca-accent)" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              本地 Zotero 离线文献同步
            </h3>
            <span style={{ fontSize: 12, color: 'var(--orca-fg-muted)' }}>
              （直接只读访问本机 zotero.sqlite / .bib / .ris / CSL JSON，无需联网）
            </span>
          </div>
          <button className="orca-icon-btn" onClick={() => setOpen(false)}>
            <X size={16} />
          </button>
        </div>

        {/* Source Selector Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 10,
            padding: '8px 10px',
            borderRadius: 9,
            border: '1px solid var(--orca-border)',
            background: 'var(--orca-chrome)',
          }}
        >
          <Database size={15} color="var(--orca-success)" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>
              {sources.find((s) => s.path === activePath)?.label ||
                (activePath ? '已选外部文献库文件' : '未检测到默认 ~/Zotero/zotero.sqlite')}
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: 'var(--orca-fg-muted)',
                fontFamily: 'var(--font-mono)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {activePath || '点击右侧选择本地 zotero.sqlite / Better BibTeX .bib / .ris / .json'}
            </div>
          </div>
          <button className="orca-mini-pill" onClick={() => void handleBrowseSource()}>
            <FolderOpen size={13} /> 选择文献库...
          </button>
          {activePath && (
            <button
              className="orca-icon-btn"
              style={{ width: 26, height: 26 }}
              title="重新读取文献库"
              onClick={() => void loadLibrary(activePath, query)}
            >
              <RefreshCw size={13} />
            </button>
          )}
        </div>

        {/* Search & Target .bib Bar */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <div style={{ flex: 1, position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search
              size={14}
              color="var(--orca-fg-muted)"
              style={{ position: 'absolute', left: 10, pointerEvents: 'none' }}
            />
            <input
              className="orca-input"
              style={{ paddingLeft: 30 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索论文标题、作者、年份、会议/期刊或 CiteKey..."
            />
          </div>
          <input
            className="orca-input"
            style={{ width: 170 }}
            value={targetBib}
            onChange={(e) => setTargetBib(e.target.value)}
            title="目标项目 .bib 文件路径"
            placeholder="references.bib"
          />
        </div>

        {/* Entries List */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            border: '1px solid var(--orca-border)',
            borderRadius: 10,
            background: 'var(--orca-bg)',
            padding: 8,
          }}
        >
          {loading ? (
            <div style={{ padding: 20, color: 'var(--orca-fg-muted)', fontSize: 13 }}>
              正在离线读取文献库...
            </div>
          ) : entries.length === 0 ? (
            <div style={{ padding: 20, color: 'var(--orca-fg-muted)', fontSize: 13 }}>
              {activePath
                ? '未匹配到文献条目，请尝试调整搜索词。'
                : '请选择本地 Zotero 数据库 (zotero.sqlite) 或导出的 .bib / .ris / .json 文件。'}
            </div>
          ) : (
            entries.map((entry) => {
              const checked = selectedIds.has(entry.id);
              return (
                <div
                  key={entry.id}
                  onClick={() => toggleSelect(entry.id)}
                  style={{
                    padding: '9px 11px',
                    borderRadius: 8,
                    marginBottom: 6,
                    cursor: 'pointer',
                    border: checked
                      ? '1px solid var(--orca-accent)'
                      : '1px solid var(--orca-border)',
                    background: checked ? 'var(--orca-active)' : 'var(--orca-surface)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {}}
                    style={{ marginTop: 3, flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, fontSize: 13.5 }}>{entry.title}</span>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11.5,
                          padding: '1px 6px',
                          borderRadius: 5,
                          background: 'var(--orca-chrome)',
                          color: 'var(--orca-accent)',
                        }}
                      >
                        {entry.citeKey}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--orca-fg-secondary)', marginTop: 3 }}>
                      {[entry.authors, entry.venue, entry.year].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: 12,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--orca-fg-muted)' }}>
            <span>共 {entries.length} 条 · 已选 {selectedIds.size} 条</span>
            {entries.length > 0 && (
              <button
                className="orca-mini-pill"
                onClick={() => {
                  if (selectedIds.size === entries.length) {
                    setSelectedIds(new Set());
                  } else {
                    setSelectedIds(new Set(entries.map((e) => e.id)));
                  }
                }}
              >
                {selectedIds.size === entries.length ? '取消全选' : '全选当前列表'}
              </button>
            )}
          </div>

          <div style={{ display: 'inline-flex', gap: 8 }}>
            <button className="orca-mini-pill" style={{ height: 32, padding: '0 14px' }} onClick={() => setOpen(false)}>
              取消
            </button>
            <button
              className="orca-primary-btn"
              style={{ height: 32, padding: '0 16px' }}
              disabled={selectedIds.size === 0}
              onClick={() => void handleSync()}
            >
              <Check size={14} />
              <span>同步 {selectedIds.size} 条到 {targetBib}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
