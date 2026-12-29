import { useEffect, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';

import { useIdeStore } from '../../store/useIdeStore';

export function PasteImageModal() {
  const pastedImage = useIdeStore((s) => s.pastedImage);
  const setPastedImage = useIdeStore((s) => s.setPastedImage);
  const confirmPasteImage = useIdeStore((s) => s.confirmPasteImage);

  const [relPath, setRelPath] = useState('');
  const [widthSpec, setWidthSpec] = useState('0.8\\linewidth');
  const [caption, setCaption] = useState('');
  const [label, setLabel] = useState('');

  useEffect(() => {
    if (pastedImage) {
      setRelPath(pastedImage.defaultRelPath);
      const stem = pastedImage.defaultRelPath
        .split(/[/\\]/)
        .pop()
        ?.replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '-');
      setCaption('实验结果示意图');
      setLabel(`fig:${stem || 'image'}`);
    }
  }, [pastedImage]);

  if (!pastedImage) return null;

  return (
    <div className="modal-backdrop" onClick={() => setPastedImage(null)}>
      <div className="modal-box" style={{ width: 520 }} onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 15 }}>
            <ImagePlus size={17} color="var(--orca-accent)" />
            <span>粘贴图片到项目并插入 figure</span>
          </span>
          <button className="orca-icon-btn" onClick={() => setPastedImage(null)}>
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            background: 'var(--orca-chrome)',
            border: '1px solid var(--orca-border)',
            borderRadius: 9,
            padding: 12,
            display: 'flex',
            justifyContent: 'center',
            marginBottom: 14,
          }}
        >
          <img
            src={pastedImage.previewUrl}
            alt="Clipboard preview"
            style={{ maxHeight: 170, maxWidth: '100%', objectFit: 'contain', borderRadius: 4 }}
          />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void confirmPasteImage(relPath, widthSpec, caption, label);
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <div>
            <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)', marginBottom: 4 }}>
              保存路径（自动创建 figures/ 目录）
            </div>
            <input
              className="orca-input"
              autoFocus
              value={relPath}
              onChange={(e) => setRelPath(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)', marginBottom: 4 }}>
                图片宽度
              </div>
              <select
                className="orca-input"
                value={widthSpec}
                onChange={(e) => setWidthSpec(e.target.value)}
              >
                <option value={'0.6\\linewidth'}>0.6\linewidth（紧凑）</option>
                <option value={'0.8\\linewidth'}>0.8\linewidth（推荐）</option>
                <option value={'0.95\\linewidth'}>0.95\linewidth（宽图）</option>
                <option value={'\\linewidth'}>\linewidth（满栏宽）</option>
              </select>
            </div>
            <div>
              <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)', marginBottom: 4 }}>
                交叉引用标签 (\label)
              </div>
              <input
                className="orca-input"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, color: 'var(--orca-fg-muted)', marginBottom: 4 }}>
              图注标题 (\caption)
            </div>
            <input
              className="orca-input"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button
              type="button"
              className="orca-ghost-btn"
              onClick={() => setPastedImage(null)}
            >
              取消
            </button>
            <button type="submit" className="orca-primary-btn">
              保存图片并插入代码
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
