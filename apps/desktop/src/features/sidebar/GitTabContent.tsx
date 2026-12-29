import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FileDiff,
  GitBranch,
  GitCommitHorizontal,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';

import { ipc } from '../../lib/ipc';
import { formatComboDisplay } from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';
import type { FileDiffResult, GitCommitEntry, GitStatusInfo } from '../../types/ide';

export function GitTabContent() {
  const project = useIdeStore((s) => s.project);
  const saveAllDirtyFiles = useIdeStore((s) => s.saveAllDirtyFiles);
  const reloadOpenTabsFromDisk = useIdeStore((s) => s.reloadOpenTabsFromDisk);
  const showToast = useIdeStore((s) => s.showToast);

  const [status, setStatus] = useState<GitStatusInfo | null>(null);
  const [commits, setCommits] = useState<GitCommitEntry[]>([]);
  const [commitMsg, setCommitMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [diffPreview, setDiffPreview] = useState<FileDiffResult | null>(null);

  const refresh = useCallback(async () => {
    if (!project) return;
    try {
      const st = await ipc.gitStatus(project.rootPath);
      setStatus(st);
      if (st.isRepo) {
        const log = await ipc.gitLog(project.rootPath, 15);
        setCommits(log);
      } else {
        setCommits([]);
      }
    } catch (err) {
      showToast(`读取 Git 状态失败: ${String(err)}`, 'error');
    }
  }, [project, showToast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!project) return null;

  const handleInit = async () => {
    setBusy(true);
    try {
      const st = await ipc.gitInit(project.rootPath);
      setStatus(st);
      showToast('已初始化 Git 仓库并自动生成 LaTeX .gitignore', 'success');
      await refresh();
    } catch (err) {
      showToast(String(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStage = async (paths: string[]) => {
    try {
      await saveAllDirtyFiles();
      const st = await ipc.gitStage(project.rootPath, paths);
      setStatus(st);
    } catch (err) {
      showToast(String(err), 'error');
    }
  };

  const handleUnstage = async (paths: string[]) => {
    try {
      const st = await ipc.gitUnstage(project.rootPath, paths);
      setStatus(st);
    } catch (err) {
      showToast(String(err), 'error');
    }
  };

  const handleDiscard = async (relPath: string) => {
    if (!window.confirm(`确认放弃 ${relPath} 的未暂存修改吗？`)) return;
    try {
      const st = await ipc.gitDiscard(project.rootPath, relPath);
      setStatus(st);
      await reloadOpenTabsFromDisk([relPath]);
      showToast(`已还原 ${relPath}`, 'info');
    } catch (err) {
      showToast(String(err), 'error');
    }
  };

  const handleCommit = async () => {
    if (!commitMsg.trim()) {
      showToast('请输入提交信息 (Commit Message)', 'info');
      return;
    }
    setBusy(true);
    try {
      await saveAllDirtyFiles();
      // If user didn't explicitly stage anything, auto-stage all changes for frictionless UX
      const hasStaged = status?.changes.some((c) => c.staged);
      if (!hasStaged && status && status.changes.length > 0) {
        await ipc.gitStage(project.rootPath, []);
      }
      await ipc.gitCommit(project.rootPath, commitMsg.trim());
      setCommitMsg('');
      showToast('Git 提交成功', 'success');
      await refresh();
    } catch (err) {
      showToast(String(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async (action: 'pull' | 'push') => {
    setBusy(true);
    try {
      const msg = await ipc.gitSync(project.rootPath, action);
      showToast(msg, 'success');
      if (action === 'pull') {
        await reloadOpenTabsFromDisk();
      }
      await refresh();
    } catch (err) {
      showToast(String(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const openDiff = async (relPath: string, staged: boolean) => {
    try {
      const diff = await ipc.gitDiffFile(project.rootPath, relPath, staged);
      setDiffPreview(diff);
    } catch (err) {
      showToast(String(err), 'error');
    }
  };

  if (status && !status.isRepo) {
    return (
      <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>尚未启用 Git 版本管理</div>
        <div style={{ fontSize: 12.5, color: 'var(--orca-fg-secondary)', lineHeight: 1.55 }}>
          初始化仓库后可在本机离线管理论文提交、分支与 Diff，并自动创建排除 `.mylatex/` 与 `.aux` 临时文件的 `.gitignore`。
        </div>
        <button
          className="orca-primary-btn"
          style={{ height: 32, justifyContent: 'center' }}
          disabled={busy}
          onClick={() => void handleInit()}
        >
          <GitBranch size={14} />
          <span>初始化 Git 仓库</span>
        </button>
      </div>
    );
  }

  const stagedList = status?.changes.filter((c) => c.staged) ?? [];
  const unstagedList = status?.changes.filter((c) => c.unstaged) ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {/* Branch & Sync Toolbar */}
      <div className="orca-sidebar-toolbar" style={{ paddingBottom: 6 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: 'var(--orca-fg)' }}>
          <GitBranch size={13} color="var(--orca-accent)" />
          <span>{status?.branch || 'main'}</span>
        </span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          {status && status.remotes.length > 0 && (
            <>
              <button
                className="orca-icon-btn"
                style={{ width: 22, height: 22 }}
                disabled={busy}
                title="Git Pull (拉取远端)"
                onClick={() => void handleSync('pull')}
              >
                <ArrowDown size={13} />
              </button>
              <button
                className="orca-icon-btn"
                style={{ width: 22, height: 22 }}
                disabled={busy}
                title="Git Push (推送远端)"
                onClick={() => void handleSync('push')}
              >
                <ArrowUp size={13} />
              </button>
            </>
          )}
          <button
            className="orca-icon-btn"
            style={{ width: 22, height: 22 }}
            title="刷新 Git 状态"
            onClick={() => void refresh()}
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      {/* Commit Box */}
      <div style={{ padding: '0 10px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <input
          className="orca-input"
          value={commitMsg}
          onChange={(e) => setCommitMsg(e.target.value)}
          placeholder={`输入提交说明 (${formatComboDisplay('Mod+Enter')} 提交)...`}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              void handleCommit();
            }
          }}
        />
        <button
          className="orca-primary-btn"
          style={{ height: 28, justifyContent: 'center', fontSize: 12.5 }}
          disabled={busy || !status || status.changes.length === 0}
          onClick={() => void handleCommit()}
        >
          <Check size={13} />
          <span>提交更改 ({status?.changes.length ?? 0})</span>
        </button>
      </div>

      {/* Changes & Recent Commits */}
      <div className="orca-sidebar-scroll">
        {stagedList.length > 0 && (
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--orca-fg-muted)', padding: '2px 8px 4px' }}>
              已暂存 ({stagedList.length})
            </div>
            {stagedList.map((item) => (
              <div key={`st-${item.path}`} className="orca-tree-row">
                <span className="orca-git-badge staged">{item.status}</span>
                <span
                  className="orca-tree-name"
                  title={item.path}
                  onClick={() => void openDiff(item.path, true)}
                >
                  {item.path}
                </span>
                <div className="orca-tree-actions" style={{ display: 'inline-flex' }}>
                  <button
                    className="orca-icon-btn"
                    style={{ width: 20, height: 20 }}
                    title="查看 Diff"
                    onClick={() => void openDiff(item.path, true)}
                  >
                    <FileDiff size={11} />
                  </button>
                  <button
                    className="orca-icon-btn"
                    style={{ width: 20, height: 20 }}
                    title="取消暂存"
                    onClick={() => void handleUnstage([item.path])}
                  >
                    <Minus size={11} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ marginBottom: 12 }}>
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              color: 'var(--orca-fg-muted)',
              padding: '2px 8px 4px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>更改 ({unstagedList.length})</span>
            {unstagedList.length > 0 && (
              <button
                className="orca-mini-pill"
                style={{ height: 20, fontSize: 11, padding: '0 6px' }}
                onClick={() => void handleStage([])}
              >
                全部暂存
              </button>
            )}
          </div>
          {unstagedList.length === 0 ? (
            <div style={{ padding: '4px 10px', fontSize: 12, color: 'var(--orca-fg-muted)' }}>
              工作区干净
            </div>
          ) : (
            unstagedList.map((item) => (
              <div key={`un-${item.path}`} className="orca-tree-row">
                <span className="orca-git-badge unstaged">{item.status}</span>
                <span
                  className="orca-tree-name"
                  title={item.path}
                  onClick={() => void openDiff(item.path, false)}
                >
                  {item.path}
                </span>
                <div className="orca-tree-actions" style={{ display: 'inline-flex' }}>
                  <button
                    className="orca-icon-btn"
                    style={{ width: 20, height: 20 }}
                    title="查看 Diff"
                    onClick={() => void openDiff(item.path, false)}
                  >
                    <FileDiff size={11} />
                  </button>
                  <button
                    className="orca-icon-btn"
                    style={{ width: 20, height: 20 }}
                    title="暂存此文件"
                    onClick={() => void handleStage([item.path])}
                  >
                    <Plus size={11} />
                  </button>
                  <button
                    className="orca-icon-btn"
                    style={{ width: 20, height: 20 }}
                    title="放弃修改"
                    onClick={() => void handleDiscard(item.path)}
                  >
                    <RotateCcw size={11} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Commit History */}
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--orca-fg-muted)', padding: '2px 8px 4px' }}>
            最近提交 ({commits.length})
          </div>
          {commits.map((c) => (
            <div
              key={c.hash}
              style={{
                padding: '6px 8px',
                borderRadius: 7,
                marginBottom: 4,
                border: '1px solid var(--orca-border)',
                background: 'var(--orca-surface)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 500 }}>
                <GitCommitHorizontal size={13} color="var(--orca-accent)" style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.message}
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--orca-fg-muted)', marginTop: 2, display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontFamily: 'var(--font-mono)' }}>{c.shortHash}</span>
                <span>{c.relativeDate}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Inline Git File Diff Modal */}
      {diffPreview && (
        <div className="modal-backdrop" onClick={() => setDiffPreview(null)}>
          <div
            className="modal-box"
            style={{ width: 780, maxWidth: '92vw', maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileDiff size={16} color="var(--orca-accent)" />
                <strong style={{ fontSize: 14.5 }}>Git Diff: {diffPreview.file}</strong>
                <span style={{ fontSize: 12, color: 'var(--orca-success)' }}>+{diffPreview.addedCount}</span>
                <span style={{ fontSize: 12, color: 'var(--orca-danger)' }}>-{diffPreview.removedCount}</span>
              </div>
              <button className="orca-icon-btn" onClick={() => setDiffPreview(null)}>
                <X size={16} />
              </button>
            </div>
            <div
              style={{
                flex: 1,
                overflow: 'auto',
                border: '1px solid var(--orca-border)',
                borderRadius: 8,
                fontFamily: 'var(--font-mono)',
                fontSize: 12.5,
              }}
            >
              <div className="orca-diff-table">
                {diffPreview.lines.map((line, idx) => (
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
