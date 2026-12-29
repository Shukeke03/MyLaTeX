import { useEffect, useMemo, useState } from 'react';
import { FolderOpen, LayoutTemplate, RotateCcw, Sparkles, X } from 'lucide-react';

import { ipc } from '../../lib/ipc';
import { isMacPlatform } from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';

const SAVED_DIR_KEY = 'mylatex_template_parent_dir_v1';

const DEFAULT_FOLDER_BY_TEMPLATE: Record<string, string> = {
  'springer-nature': 'MyLaTeX-Springer-Nature',
  science: 'MyLaTeX-Science-AAAS',
  neurips: 'MyLaTeX-NeurIPS-2025',
  icml: 'MyLaTeX-ICML-2025',
  iclr: 'MyLaTeX-ICLR-2026',
  cvpr: 'MyLaTeX-CVPR',
  acl: 'MyLaTeX-ACL',
  aaai: 'MyLaTeX-AAAI-2026',
  'acm-sigconf': 'MyLaTeX-ACM-SIGCONF',
  'springer-lncs': 'MyLaTeX-Springer-LNCS',
  'ieee-tpami': 'MyLaTeX-IEEE-TPAMI',
  'elsevier-ai': 'MyLaTeX-Elsevier-AIJ',
};

function loadSavedParentDir(): string {
  try {
    return localStorage.getItem(SAVED_DIR_KEY) || '';
  } catch {
    return '';
  }
}

function saveParentDir(dir: string) {
  try {
    if (dir.trim()) {
      localStorage.setItem(SAVED_DIR_KEY, dir.trim());
    } else {
      localStorage.removeItem(SAVED_DIR_KEY);
    }
  } catch {
    // ignore
  }
}

function defaultBaseHint(): string {
  return isMacPlatform() ? '~/Documents/MyLaTeX' : '~\\Documents\\MyLaTeX';
}

function joinTargetPath(parentDir: string, folderName: string): string | undefined {
  const rawParent = parentDir.trim();
  const sep = rawParent.includes('\\') || (!rawParent && !isMacPlatform()) ? '\\' : '/';
  const parent = rawParent.replace(/[/\\]+$/, '');
  const folder = folderName.trim().replace(/^[/\\]+|[/\\]+$/g, '');
  if (!parent && !folder) return undefined;
  if (!parent) {
    return `${defaultBaseHint()}${sep}${folder}`;
  }
  return folder ? `${parent}${sep}${folder}` : parent;
}

export function TemplateGalleryModal() {
  const open = useIdeStore((s) => s.templateGalleryOpen);
  const setOpen = useIdeStore((s) => s.setTemplateGalleryOpen);
  const templates = useIdeStore((s) => s.templates);
  const createAndOpenStarter = useIdeStore((s) => s.createAndOpenStarter);

  const [category, setCategory] = useState<string>('全部');
  const [query, setQuery] = useState('');
  const [parentDir, setParentDir] = useState<string>(() => loadSavedParentDir());
  const [selectedId, setSelectedId] = useState<string>('');
  const [folderName, setFolderName] = useState<string>('');

  useEffect(() => {
    if (open && templates.length > 0 && !selectedId) {
      const first = templates[0].id;
      setSelectedId(first);
      setFolderName(DEFAULT_FOLDER_BY_TEMPLATE[first] || `MyLaTeX-${first}`);
    }
  }, [open, templates, selectedId]);

  const categories = useMemo(() => {
    const set = new Set<string>(['全部']);
    for (const t of templates) set.add(t.category);
    return Array.from(set);
  }, [templates]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return templates.filter((t) => {
      if (category !== '全部' && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [templates, category, query]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedId) ?? filtered[0] ?? null,
    [templates, selectedId, filtered]
  );

  if (!open) return null;

  const handleSelectTemplate = (tplId: string) => {
    setSelectedId(tplId);
    setFolderName(DEFAULT_FOLDER_BY_TEMPLATE[tplId] || `MyLaTeX-${tplId}`);
  };

  const handleBrowseParentDir = async () => {
    try {
      const picked = await ipc.pickFolder('选择 LaTeX 模板项目的生成目录');
      if (picked) {
        setParentDir(picked);
        saveParentDir(picked);
      }
    } catch {
      // ignore cancelled dialog
    }
  };

  const handleCreate = (tplId: string, customFolder?: string) => {
    const effectiveFolder =
      customFolder ?? (folderName.trim() || DEFAULT_FOLDER_BY_TEMPLATE[tplId] || `MyLaTeX-${tplId}`);
    const hasCustomDir = parentDir.trim().length > 0;
    const isCustomFolderName =
      effectiveFolder !== (DEFAULT_FOLDER_BY_TEMPLATE[tplId] || `MyLaTeX-${tplId}`);
    const targetDir =
      hasCustomDir || isCustomFolderName
        ? joinTargetPath(parentDir, effectiveFolder)
        : undefined;

    saveParentDir(parentDir);
    setOpen(false);
    void createAndOpenStarter(tplId, targetDir);
  };

  const previewPath = selectedTemplate
    ? joinTargetPath(
        parentDir,
        folderName.trim() ||
          DEFAULT_FOLDER_BY_TEMPLATE[selectedTemplate.id] ||
          `MyLaTeX-${selectedTemplate.id}`
      ) || `${defaultBaseHint()}${isMacPlatform() ? '/' : '\\'}${DEFAULT_FOLDER_BY_TEMPLATE[selectedTemplate.id] || selectedTemplate.id}`
    : '';

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div
        className="modal-box"
        style={{ width: 840, maxHeight: '86vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 12,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 16 }}>
            <LayoutTemplate size={18} color="var(--orca-accent)" />
            <span>官方顶刊与 CCF-A 期刊会议模板库</span>
          </span>
          <button className="orca-icon-btn" onClick={() => setOpen(false)}>
            <X size={16} />
          </button>
        </div>

        {/* Category Tabs + Search */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {categories.map((cat) => (
              <button
                key={cat}
                className="orca-mini-pill"
                style={{
                  height: 28,
                  padding: '0 11px',
                  border: '1px solid var(--orca-border)',
                  background: category === cat ? 'var(--orca-primary-btn-bg)' : 'var(--orca-chrome)',
                  color: category === cat ? 'var(--orca-primary-btn-fg)' : 'var(--orca-fg)',
                }}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
          <input
            className="orca-input"
            style={{ width: 256 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索 Nature / Science / NeurIPS..."
          />
        </div>

        {/* Template Grid */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 10,
            paddingRight: 2,
          }}
        >
          {filtered.map((tpl) => {
            const isSelected = selectedTemplate?.id === tpl.id;
            return (
              <button
                key={tpl.id}
                className="orca-card-btn"
                style={{
                  flexDirection: 'column',
                  gap: 7,
                  padding: 13,
                  borderLeft: `3.5px solid ${tpl.accent}`,
                  borderColor: isSelected ? 'var(--orca-accent)' : undefined,
                  background: isSelected ? 'var(--orca-surface-subtle)' : undefined,
                }}
                onClick={() => handleSelectTemplate(tpl.id)}
                onDoubleClick={() =>
                  handleCreate(tpl.id, DEFAULT_FOLDER_BY_TEMPLATE[tpl.id] || `MyLaTeX-${tpl.id}`)
                }
                title="单击选中并自定义保存路径，双击直接按当前目录创建"
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    gap: 8,
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 13.5 }}>{tpl.name}</span>
                  <span className="orca-pill-tag">{tpl.engine}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--orca-fg-secondary)', lineHeight: 1.48 }}>
                  {tpl.description}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginTop: 2 }}>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {tpl.tags.map((tag) => (
                      <span
                        key={tag}
                        style={{
                          fontSize: 11,
                          padding: '1px 7px',
                          borderRadius: 999,
                          background: 'var(--orca-surface)',
                          border: '1px solid var(--orca-border)',
                          color: 'var(--orca-fg-muted)',
                        }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  {isSelected && (
                    <span style={{ fontSize: 11.5, color: 'var(--orca-accent)', fontWeight: 600, flexShrink: 0 }}>
                      已选中
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Custom Output Directory & Folder Name Bar */}
        {selectedTemplate && (
          <div
            style={{
              marginTop: 12,
              padding: '11px 12px',
              borderRadius: 10,
              border: '1px solid var(--orca-border)',
              background: 'var(--orca-chrome)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 220px', gap: 8 }}>
              <div>
                <label className="orca-ai-label">生成位置（留空默认 {defaultBaseHint()}）</label>
                <div style={{ display: 'flex', gap: 5 }}>
                  <input
                    className="orca-input"
                    aria-label="模板生成位置"
                    value={parentDir}
                    onChange={(e) => {
                      setParentDir(e.target.value);
                      saveParentDir(e.target.value);
                    }}
                    placeholder={defaultBaseHint()}
                  />
                  <button
                    type="button"
                    className="orca-mini-pill"
                    style={{
                      height: 30,
                      padding: '0 10px',
                      border: '1px solid var(--orca-border-strong)',
                      background: 'var(--orca-surface)',
                      color: 'var(--orca-fg)',
                      flexShrink: 0,
                    }}
                    onClick={() => void handleBrowseParentDir()}
                  >
                    <FolderOpen size={13} />
                    <span>选择目录...</span>
                  </button>
                  {parentDir.trim() && (
                    <button
                      type="button"
                      className="orca-icon-btn"
                      style={{ width: 30, height: 30, border: '1px solid var(--orca-border)', flexShrink: 0 }}
                      onClick={() => {
                        setParentDir('');
                        saveParentDir('');
                      }}
                      title="恢复默认目录"
                    >
                      <RotateCcw size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="orca-ai-label">项目文件夹名称</label>
                <input
                  className="orca-input"
                  aria-label="项目文件夹名称"
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder="例如 Nature-2026-Paper"
                />
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span
                style={{
                  fontSize: 11.5,
                  color: 'var(--orca-fg-muted)',
                  fontFamily: 'var(--font-mono)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  minWidth: 0,
                }}
                title={previewPath}
              >
                将生成至: {previewPath}
              </span>
              <button
                className="orca-primary-btn"
                style={{ height: 30, padding: '0 14px', flexShrink: 0 }}
                onClick={() => handleCreate(selectedTemplate.id)}
              >
                <Sparkles size={13} />
                <span>创建并打开</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
