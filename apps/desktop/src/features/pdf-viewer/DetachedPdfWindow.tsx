import { useEffect } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { PdfPreviewPane } from './PdfPreviewPane';
import { ipc } from '../../lib/ipc';
import { useIdeStore } from '../../store/useIdeStore';

/**
 * Dedicated standalone window (`index.html?window=pdf-preview`) for Dual-Screen writing!
 * Synchronizes live with the main editor window via Tauri cross-window events:
 * - Receives zero-flicker PDF updates whenever the main window compiles
 * - Receives SyncTeX Forward Highlight rectangles from main window `Cmd+Enter`
 * - Sends SyncTeX Inverse Search double-clicks right back to the main editor window!
 */
export function DetachedPdfWindow() {
  useEffect(() => {
    let unlistenState: (() => void) | null = null;
    let unlistenFwd: (() => void) | null = null;

    const setup = async () => {
      unlistenState = await ipc.onDetachedPdfState(async (payload) => {
        document.documentElement.dataset.theme = payload.theme;
        try {
          void getCurrentWindow().setTheme(payload.theme);
          if (payload.mainFile) {
            void getCurrentWindow().setTitle(
              `${payload.mainFile.replace(/\.tex$/i, '.pdf')} — MyLaTeX 双屏预览`
            );
          }
        } catch {
          // ignore
        }

        let nextPdfData = useIdeStore.getState().pdfData;
        const prevVersion = useIdeStore.getState().pdfVersion;
        if (payload.pdfPath && payload.pdfVersion !== prevVersion) {
          try {
            nextPdfData = await ipc.readBinaryFile(payload.pdfPath);
          } catch {
            // keep previous rendered buffer on transient read failure
          }
        }

        useIdeStore.setState({
          theme: payload.theme,
          mainFile: payload.mainFile,
          isCompiling: payload.isCompiling,
          compileStage: payload.compileStage,
          pdfData: nextPdfData,
          pdfVersion: payload.pdfVersion,
        });
      });

      unlistenFwd = await ipc.onDetachedForwardSync((target) => {
        useIdeStore.setState({ forwardSyncTarget: target });
      });

      // Request initial snapshot from main editor window immediately on mount
      void ipc.emitDetachedRequestState();
    };

    void setup();

    return () => {
      if (unlistenState) unlistenState();
      if (unlistenFwd) unlistenFwd();
    };
  }, []);

  return (
    <div className="orca-root">
      <PdfPreviewPane
        detachedMode
        onDetachedInverseSync={(page, x, y) => {
          void ipc.emitDetachedInverseSync({ page, x, y });
        }}
      />
    </div>
  );
}
