import { useEffect, useState } from 'react';
import {
  Keyboard,
  Play,
  Plus,
  Puzzle,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';

import {
  eventToCombo,
  formatComboDisplay,
  KEYBINDING_DEFS,
  type KeybindingActionId,
} from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';
import type { UserPluginManifest } from '../../types/ide';

export function KeybindingsAndPluginsModal() {
  const open = useIdeStore((s) => s.keybindingsModalOpen);
  const setOpen = useIdeStore((s) => s.setKeybindingsModalOpen);
  const keybindings = useIdeStore((s) => s.keybindings);
  const updateKeybinding = useIdeStore((s) => s.updateKeybinding);
  const resetKeybindings = useIdeStore((s) => s.resetKeybindings);
  const plugins = useIdeStore((s) => s.plugins);
  const saveUserPlugin = useIdeStore((s) => s.saveUserPlugin);
  const deleteUserPlugin = useIdeStore((s) => s.deleteUserPlugin);
  const runEnabledPluginTransforms = useIdeStore((s) => s.runEnabledPluginTransforms);
  const insertTextInEditor = useIdeStore((s) => s.insertTextInEditor);
  const showToast = useIdeStore((s) => s.showToast);

  const [tab, setTab] = useState<'keybindings' | 'plugins'>('keybindings');
  const [recordingId, setRecordingId] = useState<KeybindingActionId | null>(null);
  const [creatingPlugin, setCreatingPlugin] = useState(false);

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newTrigger, setNewTrigger] = useState('\\mybox');
  const [newBody, setNewBody] = useState('\\begin{tcolorbox}[title=要点]\n  在此填写内容\n\\end{tcolorbox}');

  useEffect(() => {
    if (!recordingId) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingId(null);
        return;
      }
      const combo = eventToCombo(e);
      if (!combo) return;
      if (!combo.includes('Mod+') && !combo.includes('Alt+')) {
        showToast('快捷键需包含 ⌘ / Ctrl 或 ⌥ 修饰键以避免干扰正常打字', 'info');
        return;
      }
      updateKeybinding(recordingId, combo);
      setRecordingId(null);
      showToast(`已绑定新快捷键：${formatComboDisplay(combo)}`, 'success');
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recordingId, updateKeybinding, showToast]);

  if (!open) return null;

  const handleCreateCustomPlugin = async () => {
    if (!newName.trim() || !newTrigger.trim() || !newBody.trim()) {
      showToast('请填写插件名称、触发命令与模板内容', 'info');
      return;
    }
    const id = `user-${Date.now()}`;
    const manifest: UserPluginManifest = {
      id,
      name: newName.trim(),
      version: '1.0.0',
      author: 'Local User',
      description: newDesc.trim() || '自定义 LaTeX 宏与代码片段扩展插件',
      enabled: true,
      builtin: false,
      snippets: [
        {
          trigger: newTrigger.trim().startsWith('\\') ? newTrigger.trim() : `\\${newTrigger.trim()}`,
          label: newName.trim(),
          description: newDesc.trim() || '自定义宏片段',
          body: newBody,
        },
      ],
      transforms: [],
    };
    await saveUserPlugin(manifest);
    setCreatingPlugin(false);
    setNewName('');
    setNewDesc('');
  };

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div
        className="modal-box"
        style={{
          width: 780,
          maxWidth: '94vw',
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Puzzle size={18} color="var(--orca-accent)" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>快捷键与扩展插件中心</h3>
            <div className="orca-mode-switch">
              <button
                className={`orca-mode-btn ${tab === 'keybindings' ? 'active' : ''}`}
                onClick={() => setTab('keybindings')}
              >
                <Keyboard size={12} style={{ marginRight: 4, verticalAlign: -1 }} />
                自定义快捷键
              </button>
              <button
                className={`orca-mode-btn ${tab === 'plugins' ? 'active' : ''}`}
                onClick={() => setTab('plugins')}
              >
                <Puzzle size={12} style={{ marginRight: 4, verticalAlign: -1 }} />
                扩展插件 ({plugins.filter((p) => p.enabled).length}/{plugins.length})
              </button>
            </div>
          </div>
          <button className="orca-icon-btn" onClick={() => setOpen(false)}>
            <X size={16} />
          </button>
        </div>

        {tab === 'keybindings' ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: 12.5, color: 'var(--orca-fg-secondary)' }}>
                点击任意快捷键胶囊，随后按下新组合键即可实时生效（按 Esc 取消录制）。
              </span>
              <button className="orca-mini-pill" onClick={resetKeybindings}>
                <RotateCcw size={12} /> 恢复默认快捷键
              </button>
            </div>

            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                border: '1px solid var(--orca-border)',
                borderRadius: 10,
                background: 'var(--orca-bg)',
              }}
            >
              {KEYBINDING_DEFS.map((def) => {
                const isRec = recordingId === def.id;
                const combo = keybindings[def.id] || def.defaultCombo;
                return (
                  <div
                    key={def.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '9px 14px',
                      borderBottom: '1px solid var(--orca-border)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 500 }}>{def.label}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)' }}>{def.category}</div>
                    </div>
                    <button
                      className={`orca-mini-pill ${isRec ? 'accent' : ''}`}
                      style={{
                        minWidth: 96,
                        justifyContent: 'center',
                        fontFamily: 'var(--font-mono)',
                        border: isRec
                          ? '1.5px solid var(--orca-accent)'
                          : '1px solid var(--orca-border-strong)',
                      }}
                      onClick={() => setRecordingId(isRec ? null : def.id)}
                    >
                      {isRec ? '请按下组合键...' : formatComboDisplay(combo)}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 12.5, color: 'var(--orca-fg-secondary)' }}>
                所有已启用插件的宏片段会自动注入编辑器补全列表，支持一键运行格式化规则或创建个人 JSON 宏包插件。
              </span>
              <div style={{ display: 'inline-flex', gap: 6 }}>
                <button
                  className="orca-mini-pill accent"
                  onClick={() => {
                    runEnabledPluginTransforms();
                    setOpen(false);
                  }}
                >
                  <Play size={12} /> 运行源码清理插件
                </button>
                <button
                  className="orca-primary-btn"
                  style={{ height: 28, fontSize: 12.5 }}
                  onClick={() => setCreatingPlugin((v) => !v)}
                >
                  <Plus size={13} /> 新建自定义插件
                </button>
              </div>
            </div>

            {creatingPlugin && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  border: '1.5px solid var(--orca-accent)',
                  background: 'var(--orca-chrome)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <input
                    className="orca-input"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="插件名称（例如：我的重点提示框宏包）"
                  />
                  <input
                    className="orca-input"
                    value={newTrigger}
                    onChange={(e) => setNewTrigger(e.target.value)}
                    placeholder="补全触发词（例如：\mybox）"
                  />
                </div>
                <input
                  className="orca-input"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="插件功能简介（可选）"
                />
                <textarea
                  className="orca-vis-textarea"
                  rows={3}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="LaTeX 宏模板代码..."
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                  <button className="orca-mini-pill" onClick={() => setCreatingPlugin(false)}>
                    取消
                  </button>
                  <button
                    className="orca-primary-btn"
                    style={{ height: 28, fontSize: 12.5 }}
                    onClick={() => void handleCreateCustomPlugin()}
                  >
                    保存并启用插件
                  </button>
                </div>
              </div>
            )}

            {plugins.map((plugin) => (
              <div
                key={plugin.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--orca-border)',
                  background: 'var(--orca-chrome)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 14 }}>{plugin.name}</strong>
                      <span className="orca-count-badge">v{plugin.version}</span>
                      {plugin.builtin && (
                        <span style={{ fontSize: 11, color: 'var(--orca-accent)' }}>官方内置</span>
                      )}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--orca-fg-secondary)', marginTop: 3 }}>
                      {plugin.description}
                    </div>
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    {!plugin.builtin && (
                      <button
                        className="orca-icon-btn"
                        title="删除自定义插件"
                        onClick={() => void deleteUserPlugin(plugin.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={plugin.enabled}
                        onChange={(e) =>
                          void saveUserPlugin({ ...plugin, enabled: e.target.checked })
                        }
                      />
                      <span>{plugin.enabled ? '已启用' : '已禁用'}</span>
                    </label>
                  </div>
                </div>

                {plugin.snippets.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {plugin.snippets.map((sn) => (
                      <button
                        key={sn.trigger}
                        className="orca-mini-pill"
                        style={{ background: 'var(--orca-surface)', border: '1px solid var(--orca-border)' }}
                        title={`点击直接插入到编辑器：${sn.description}`}
                        onClick={() => {
                          insertTextInEditor(`\n${sn.body}\n`);
                          showToast(`已插入插件片段：${sn.label}`, 'success');
                          setOpen(false);
                        }}
                      >
                        <code style={{ color: 'var(--orca-accent)' }}>{sn.trigger}</code>
                        <span>{sn.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
