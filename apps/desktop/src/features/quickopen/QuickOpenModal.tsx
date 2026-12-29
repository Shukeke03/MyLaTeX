import { useEffect, useMemo, useState } from 'react';
import { FileCode2, Search } from 'lucide-react';

import { useIdeStore } from '../../store/useIdeStore';
import type { FileNode } from '../../types/ide';

function flattenFiles(nodes: FileNode[]): FileNode[] {
  const out: FileNode[] = [];
  for (const n of nodes) {
    if (n.isDir && n.children) {
      out.push(...flattenFiles(n.children));
    } else if (!n.isDir) {
      out.push(n);
    }
  }
  return out;
}

export function QuickOpenModal() {
  const project = useIdeStore((s) => s.project);
  const visible = useIdeStore((s) => s.quickOpenVisible);
  const setVisible = useIdeStore((s) => s.setQuickOpenVisible);
  const openFileTab = useIdeStore((s) => s.openFileTab);

  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  const allFiles = useMemo(() => (project ? flattenFiles(project.files) : []), [project]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allFiles.slice(0, 40);
    return allFiles
      .filter((f) => f.path.toLowerCase().includes(q) || f.name.toLowerCase().includes(q))
      .slice(0, 40);
  }, [allFiles, query]);

  useEffect(() => {
    if (visible) {
      setQuery('');
      setSelectedIdx(0);
    }
  }, [visible]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!visible || !project) return null;

  const choose = (node: FileNode) => {
    setVisible(false);
    void openFileTab(node.path);
  };

  return (
    <div className="orca-quickopen-backdrop" onClick={() => setVisible(false)}>
      <div className="orca-quickopen-box" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            padding: '10px 14px',
            borderBottom: '1px solid var(--orca-border)',
          }}
        >
          <Search size={15} color="var(--orca-fg-muted)" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="快速跳转到项目文件（Enter 打开，Esc 关闭）..."
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: 14,
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setVisible(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[selectedIdx]) {
                e.preventDefault();
                choose(filtered[selectedIdx]);
              }
            }}
          />
        </div>
        <div className="orca-quickopen-list">
          {filtered.length === 0 ? (
            <div style={{ padding: '12px 10px', color: 'var(--orca-fg-muted)', fontSize: 13 }}>
              未匹配到文件
            </div>
          ) : (
            filtered.map((f, idx) => (
              <button
                key={f.path}
                className={`orca-quickopen-item ${idx === selectedIdx ? 'selected' : ''}`}
                style={{ gap: 12 }}
                onClick={() => choose(f)}
                onMouseEnter={() => setSelectedIdx(idx)}
                title={f.path}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    minWidth: 0,
                    overflow: 'hidden',
                    flex: '1 1 auto',
                  }}
                >
                  <FileCode2
                    size={14}
                    style={{ flexShrink: 0 }}
                    color={f.extension === 'tex' ? '#0d9488' : '#2563eb'}
                  />
                  <span
                    style={{
                      fontWeight: 500,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {f.name}
                  </span>
                </span>
                <span
                  style={{
                    fontSize: 12,
                    opacity: 0.65,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    maxWidth: '45%',
                    flexShrink: 0,
                  }}
                >
                  {f.path}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
