import { useEffect, useState } from 'react';
import { PenLine, X } from 'lucide-react';

import { useIdeStore } from '../../store/useIdeStore';

export function RenameSymbolModal() {
  const open = useIdeStore((s) => s.renameDialogOpen);
  const setOpen = useIdeStore((s) => s.setRenameDialogOpen);
  const performLspRename = useIdeStore((s) => s.performLspRename);

  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (open) setNewName('');
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal-box" style={{ width: 420 }} onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 12,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
            <PenLine size={15} color="var(--orca-accent)" />
            <span>跨文件重命名符号 (texlab F2)</span>
          </span>
          <button className="orca-icon-btn" onClick={() => setOpen(false)}>
            <X size={15} />
          </button>
        </div>

        <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--orca-fg-secondary)', lineHeight: 1.5 }}>
          将同步重命名项目中所有指向当前光标处 <code>\label</code> / <code>\ref</code> / <code>\cite</code> 的跨文件引用。
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) {
              void performLspRename(newName.trim());
            }
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <input
            className="orca-input"
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
            }}
            placeholder="输入新标签/符号名称（例如 sec:methodology）..."
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="orca-ghost-btn" onClick={() => setOpen(false)}>
              取消
            </button>
            <button type="submit" className="orca-primary-btn" disabled={!newName.trim()}>
              应用跨文件重命名
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
