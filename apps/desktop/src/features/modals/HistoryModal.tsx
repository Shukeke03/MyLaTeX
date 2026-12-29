import { useCallback, useEffect, useState } from 'react';
import { BookmarkPlus, Clock, FileDiff, RotateCcw, X } from 'lucide-react';

import { ipc } from '../../lib/ipc';
import { formatComboDisplay } from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';
import type { FileDiffResult, HistorySnapshot } from '../../types/ide';

function formatTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function HistoryModal() {
  const open = useIdeStore((s) => s.historyModalOpen);
  const setOpen = useIdeStore((s) => s.setHistoryModalOpen);
  const project = useIdeStore((s) => s.project);
  const saveAllDirtyFiles = useIdeStore((s) => s.saveAllDirtyFiles);
  const reloadOpenTabsFromDisk = useIdeStore((s) => s.reloadOpenTabsFromDisk);
  const showToast = useIdeStore((s) => s.showToast);

  const [snapshots, setSnapshots] = useState<HistorySnapshot[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [diffs, setDiffs] = useState<FileDiffResult[]>([]);
  const [activeDiffFile, setActiveDiffFile] = useState<string | null>(null);
  const [labelInput, setLabelInput] = useState('');
  const [loading, setLoading] = useState(false);

  const loadList = useCallback(async () => {
    if (!project) return;
    setLoading(true);
    try {
      const list = await ipc.listHistorySnapshots(project.rootPath);
      setSnapshots(list);
      if (list.length > 0 && (!selectedId || !list.some((s) => s.id === selectedId))) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      showToast(`加载历史快照失败: ${String(err)}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [project, selectedId, showToast]);

  useEffect(() => {
    if (open) {
      void loadList();
    }
  }, [open, loadList]);

  useEffect(() => {
    if (!open || !project || !selectedId) {
      setDiffs([]);
      return;
    }
    ipc
      .diffHistorySnapshot(project.rootPath, selectedId)
      .then((res) => {
        setDiffs(res);
        setActiveDiffFile(res[0]?.file ?? null);
      })
      .catch(() => setDiffs([]));
  }, [open, project, selectedId]);

  if (!open || !project) return null;

  const handleCreateMilestone = async () => {
    try {
      await saveAllDirtyFiles();
      const snap = await ipc.createHistorySnapshot(
        project.rootPath,
        labelInput.trim() || '手动保存里程碑'
      );
      setLabelInput('');
      showToast(`已保存里程碑快照：${snap.label || snap.id}`, 'success');
      setSelectedId(snap.id);
      await loadList();
    } catch (err) {
      showToast(String(err), 'error');
    }
  };

  const handleRestore = async (fileOnly?: string) => {
    if (!selectedId) return;
    const msg = fileOnly
      ? `确认将 ${fileOnly} 恢复到此快照版本吗？（恢复前会自动创建备份快照）`
      : '确认将整个项目回滚到此快照版本吗？（回滚前会自动创建备份快照）';
    if (!window.confirm(msg)) return;
    try {
      const restored = await ipc.restoreHistorySnapshot(project.rootPath, selectedId, fileOnly);
      await reloadOpenTabsFromDisk(restored);
      showToast(`已安全恢复 ${restored.length} 个文件（已自动备份恢复前版本）`, 'success');
      await loadList();
    } catch (err) {
      showToast(`恢复快照失败: ${String(err)}`, 'error');
    }
  };

  const currentDiff = diffs.find((d) => d.file === activeDiffFile) ?? diffs[0] ?? null;

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div
        className="modal-box"
        style={{
          width: 920,
          maxWidth: '94vw',
          height: '82vh',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Clock size={18} color="var(--orca-accent)" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              本地版本历史与 Diff 对比
            </h3>
            <span style={{ fontSize: 12, color: 'var(--orca-fg-muted)' }}>
              （每次成功编译自动去重快照，离线保存在 .mylatex/history）
            </span>
          </div>
          <button className="orca-icon-btn" onClick={() => setOpen(false)}>
            <X size={16} />
          </button>
        </div>

        {/* Create Milestone Strip */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            className="orca-input"
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            placeholder="为当前状态命名一个里程碑快照（例如：投稿初稿 / 导师意见修改前）..."
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreateMilestone();
            }}
          />
          <button
            className="orca-primary-btn"
            style={{ height: 32, padding: '0 14px', flexShrink: 0 }}
            onClick={() => void handleCreateMilestone()}
          >
            <BookmarkPlus size={14} />
            <span>保存里程碑</span>
          </button>
        </div>

        {/* Split View: Snapshot Timeline (left) + Diff Viewer (right) */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'grid',
            gridTemplateColumns: '265px 1fr',
            gap: 12,
          }}
        >
          {/* Left: Timeline */}
          <div
            style={{
              border: '1px solid var(--orca-border)',
              borderRadius: 10,
              background: 'var(--orca-chrome)',
              overflowY: 'auto',
              padding: 6,
            }}
          >
            {loading && snapshots.length === 0 ? (
              <div style={{ padding: 14, fontSize: 12.5, color: 'var(--orca-fg-muted)' }}>
                加载快照列表中...
              </div>
            ) : snapshots.length === 0 ? (
              <div style={{ padding: 14, fontSize: 12.5, color: 'var(--orca-fg-muted)', lineHeight: 1.6 }}>
                暂无历史快照。按 {formatComboDisplay('Mod+s')} 成功编译后会自动记录快照，或点击上方「保存里程碑」。
              </div>
            ) : (
              snapshots.map((snap) => (
                <button
                  key={snap.id}
                  onClick={() => setSelectedId(snap.id)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '9px 10px',
                    borderRadius: 8,
                    marginBottom: 4,
                    border:
                      selectedId === snap.id
                        ? '1px solid var(--orca-accent)'
                        : '1px solid transparent',
                    background: selectedId === snap.id ? 'var(--orca-surface)' : 'transparent',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>
                      {snap.label || (snap.trigger === 'compile' ? '编译自动快照' : '自动快照')}
                    </span>
                    <span className="orca-count-badge">{snap.fileCount} 文件</span>
                  </div>
                  <span style={{ fontSize: 11.5, color: 'var(--orca-fg-muted)', fontVariantNumeric: 'tabular-nums' }}>
                    {formatTime(snap.timestampMs)}
                  </span>
                  {snap.changedFiles.length > 0 && (
                    <span
                      style={{
                        fontSize: 11,
                        color: 'var(--orca-fg-secondary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      变更: {snap.changedFiles.slice(0, 3).join(', ')}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>

          {/* Right: Diff Viewer */}
          <div
            style={{
              border: '1px solid var(--orca-border)',
              borderRadius: 10,
              background: 'var(--orca-bg)',
              display: 'flex',
              flexDirection: 'column',
              minWidth: 0,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '8px 12px',
                borderBottom: '1px solid var(--orca-border)',
                background: 'var(--orca-chrome)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
                <FileDiff size={14} color="var(--orca-accent)" />
                {diffs.map((d) => (
                  <button
                    key={d.file}
                    className={`orca-mini-pill ${activeDiffFile === d.file ? 'accent' : ''}`}
                    onClick={() => setActiveDiffFile(d.file)}
                  >
                    <span>{d.file}</span>
                    {(d.addedCount > 0 || d.removedCount > 0) && (
                      <span style={{ fontSize: 11, opacity: 0.85 }}>
                        +{d.addedCount}/-{d.removedCount}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {selectedId && (
                <div style={{ display: 'inline-flex', gap: 6 }}>
                  {currentDiff && (
                    <button
                      className="orca-mini-pill"
                      onClick={() => void handleRestore(currentDiff.file)}
                    >
                      <RotateCcw size={12} /> 恢复此文件
                    </button>
                  )}
                  <button
                    className="orca-mini-pill accent"
                    onClick={() => void handleRestore()}
                  >
                    <RotateCcw size={12} /> 整项目回滚
                  </button>
                </div>
              )}
            </div>

            <div style={{ flex: 1, overflow: 'auto', fontFamily: 'var(--font-mono)', fontSize: 12.5 }}>
              {!currentDiff ? (
                <div style={{ padding: 20, color: 'var(--orca-fg-muted)', fontFamily: 'var(--font-sans)' }}>
                  选择左侧快照即可对比与当前工作区的逐行差异。
                </div>
              ) : currentDiff.addedCount === 0 && currentDiff.removedCount === 0 ? (
                <div style={{ padding: 20, color: 'var(--orca-success)', fontFamily: 'var(--font-sans)' }}>
                  ✓ 文件 `{currentDiff.file}` 与当前工作区内容完全一致。
                </div>
              ) : (
                <div className="orca-diff-table">
                  {currentDiff.lines.map((line, idx) => (
                    <div key={idx} className={`orca-diff-row ${line.kind}`}>
                      <span className="orca-diff-ln">{line.oldLine ?? ''}</span>
                      <span className="orca-diff-ln">{line.newLine ?? ''}</span>
                      <span className="orca-diff-sign">
                        {line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' '}
                      </span>
                      <span className="orca-diff-text">{line.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
