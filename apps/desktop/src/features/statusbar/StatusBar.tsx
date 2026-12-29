import { Calculator, Check, Cpu, Loader2, Zap } from 'lucide-react';

import { formatComboDisplay, modClickLabel } from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';

export function StatusBar() {
  const texRuntime = useIdeStore((s) => s.texRuntime);
  const lspStatus = useIdeStore((s) => s.lspStatus);
  const setRuntimeManagerOpen = useIdeStore((s) => s.setRuntimeManagerOpen);
  const project = useIdeStore((s) => s.project);
  const compileResult = useIdeStore((s) => s.compileResult);
  const isCompiling = useIdeStore((s) => s.isCompiling);
  const compileStage = useIdeStore((s) => s.compileStage);
  const editorCursor = useIdeStore((s) => s.editorCursor);
  const autoCompile = useIdeStore((s) => s.autoCompile);
  const setAutoCompile = useIdeStore((s) => s.setAutoCompile);
  const toggleBottomPanel = useIdeStore((s) => s.toggleBottomPanel);
  const fetchWordCount = useIdeStore((s) => s.fetchWordCount);

  return (
    <footer className="orca-footer">
      <div className="orca-footer-group">
        <button
          className="orca-footer-btn"
          onClick={() => setRuntimeManagerOpen(true)}
          title={texRuntime?.version || '管理 TeX 离线运行时与宏包反查'}
        >
          <Cpu size={12} color={texRuntime?.available ? 'var(--orca-success)' : 'var(--orca-danger)'} />
          <span>
            {texRuntime?.available
              ? texRuntime.isRelocatable
                ? '内置 TeX Live 2026'
                : texRuntime.source
              : '未检测到 TeX'}
          </span>
        </button>

        {project && lspStatus?.running && (
          <button
            className="orca-footer-btn"
            onClick={() => setRuntimeManagerOpen(true)}
            title={`${lspStatus.version} 运行中（${modClickLabel()}/F12 跳定义 · ${formatComboDisplay('Shift+F12')} 查引用 · F2 跨文件重命名）`}
          >
            <span>LSP: texlab</span>
          </button>
        )}

        {project && (
          <button
            className="orca-footer-btn"
            onClick={() => toggleBottomPanel('output')}
            title="查看完整编译日志"
          >
            {isCompiling ? (
              <>
                <Loader2 size={12} className="spin" color="var(--orca-accent)" />
                <span>{compileStage || '正在编译...'}</span>
              </>
            ) : compileResult ? (
              <>
                <Check size={12} color={compileResult.success ? 'var(--orca-success)' : 'var(--orca-danger)'} />
                <span>
                  {compileResult.success
                    ? `已更新 (${(compileResult.elapsedMs / 1000).toFixed(2)}s)`
                    : `编译出错`}
                </span>
              </>
            ) : (
              <span>就绪</span>
            )}
          </button>
        )}
      </div>

      <div className="orca-footer-group">
        {project && (
          <>
            <span className="orca-footer-btn" style={{ cursor: 'default' }}>
              行 {editorCursor.line}, 列 {editorCursor.col}
            </span>
            <button
              className="orca-footer-btn"
              onClick={() => setAutoCompile(!autoCompile)}
              title="点击切换停顿自动编译"
            >
              <Zap size={12} color={autoCompile ? 'var(--orca-accent)' : undefined} />
              <span>自动编译: {autoCompile ? '开' : '关'}</span>
            </button>
            <button
              className="orca-footer-btn"
              onClick={() => void fetchWordCount()}
              title="运行 texcount 统计中英文字数"
            >
              <Calculator size={12} />
              <span>字数统计</span>
            </button>
          </>
        )}
      </div>
    </footer>
  );
}
