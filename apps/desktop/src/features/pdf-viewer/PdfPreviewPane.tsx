import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  FileWarning,
  Loader2,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

import { formatComboDisplay, modClickLabel } from '../../lib/keybindings';
import { useIdeStore } from '../../store/useIdeStore';
import type { SyncTexRect } from '../../types/ide';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  displayScale: number;
  renderScale: number;
  defaultDims: { width: number; height: number };
  pdfVersion: number;
  scrollRootRef: React.RefObject<HTMLDivElement | null>;
  highlightRects: SyncTexRect[];
  highlightNonce: number;
  onInverseSync: (page: number, pdfX: number, pdfY: number) => void;
  registerPageElement: (pageNumber: number, el: HTMLDivElement | null) => void;
}

/**
 * 60fps Two-Stage Zero-Flicker PDF Page Renderer:
 * 1. `displayScale` resizes the CSS box immediately on the GPU (zero lag during pinch/zoom!).
 * 2. `renderScale` (debounced 180ms) rasterizes crisp HiDPI pixels ONLY for visible/nearby pages
 *    into an offscreen canvas and swaps atomically in a single rAF with ZERO white flash!
 */
function PdfPageView({
  pdfDoc,
  pageNumber,
  displayScale,
  renderScale,
  defaultDims,
  pdfVersion,
  scrollRootRef,
  highlightRects,
  highlightNonce,
  onInverseSync,
  registerPageElement,
}: PdfPageCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [baseSize, setBaseSize] = useState(defaultDims);
  const [isNearViewport, setIsNearViewport] = useState(pageNumber <= 3);
  const lastRenderedKeyRef = useRef<string>('');

  useEffect(() => {
    const el = wrapperRef.current;
    registerPageElement(pageNumber, el);
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      return () => registerPageElement(pageNumber, null);
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsNearViewport(true);
          }
        }
      },
      { root: scrollRootRef.current, rootMargin: '900px 0px' }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      registerPageElement(pageNumber, null);
    };
  }, [pageNumber, registerPageElement, scrollRootRef]);

  useEffect(() => {
    if (!isNearViewport) return;
    const renderKey = `${pdfVersion}:${pageNumber}:${renderScale.toFixed(3)}`;
    if (lastRenderedKeyRef.current === renderKey) return;

    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1 });
        if (!cancelled && baseVp.width > 0 && baseVp.height > 0) {
          setBaseSize((prev) =>
            Math.abs(prev.width - baseVp.width) > 0.5 || Math.abs(prev.height - baseVp.height) > 0.5
              ? { width: baseVp.width, height: baseVp.height }
              : prev
          );
        }

        const viewport = page.getViewport({ scale: renderScale });
        // Cap HiDPI backing store safely <= 3600px so 300% zoom stays silky & memory-safe
        const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
        const maxSide = Math.max(viewport.width, viewport.height);
        const dpr = maxSide * rawDpr > 3600 ? Math.max(1, 3600 / maxSide) : rawDpr;

        const offscreen = document.createElement('canvas');
        offscreen.width = Math.max(1, Math.floor(viewport.width * dpr));
        offscreen.height = Math.max(1, Math.floor(viewport.height * dpr));
        const offCtx = offscreen.getContext('2d');
        if (!offCtx) return;

        const transform = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined;
        renderTask = page.render({
          canvasContext: offCtx,
          viewport,
          transform,
        });

        await renderTask.promise;
        if (cancelled) return;

        requestAnimationFrame(() => {
          if (cancelled) return;
          const visible = canvasRef.current;
          if (!visible) return;
          visible.width = offscreen.width;
          visible.height = offscreen.height;
          const ctx = visible.getContext('2d');
          if (ctx) {
            ctx.drawImage(offscreen, 0, 0);
            lastRenderedKeyRef.current = renderKey;
          }
        });
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== 'RenderingCancelledException') {
          console.error('[PdfPageView] render error:', err);
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageNumber, renderScale, pdfVersion, isNearViewport]);

  const cssWidth = Math.max(120, Math.round(baseSize.width * displayScale));
  const cssHeight = Math.max(160, Math.round(baseSize.height * displayScale));

  const triggerInverse = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    onInverseSync(pageNumber, clickX / displayScale, clickY / displayScale);
  };

  return (
    <div
      ref={wrapperRef}
      className="pdf-page-wrapper"
      style={{ width: cssWidth, height: cssHeight }}
      onDoubleClick={triggerInverse}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey) {
          triggerInverse(e);
        }
      }}
      title={`双击（或 ${modClickLabel()}）通过 SyncTeX 反向定位源码行`}
    >
      <canvas ref={canvasRef} className="pdf-page-canvas" />
      {highlightRects.map((r, idx) => (
        <div
          key={`${highlightNonce}-${idx}`}
          className="pdf-synctex-box"
          style={{
            left: Math.max(0, r.x * displayScale - 4),
            top: Math.max(0, r.y * displayScale - 2),
            width: Math.max(24, r.width * displayScale + 8),
            height: Math.max(14, r.height * displayScale + 4),
          }}
        />
      ))}
    </div>
  );
}

interface PendingZoomAnchor {
  prevScale: number;
  prevScrollLeft: number;
  prevScrollTop: number;
  ax: number;
  ay: number;
}

export function PdfPreviewPane({
  detachedMode = false,
  onDetachedInverseSync,
}: {
  detachedMode?: boolean;
  onDetachedInverseSync?: (page: number, x: number, y: number) => void;
} = {}) {
  const mainFile = useIdeStore((s) => s.mainFile);
  const pdfData = useIdeStore((s) => s.pdfData);
  const pdfVersion = useIdeStore((s) => s.pdfVersion);
  const isCompiling = useIdeStore((s) => s.isCompiling);
  const compileStage = useIdeStore((s) => s.compileStage);
  const forwardSyncTarget = useIdeStore((s) => s.forwardSyncTarget);
  const handleInverseSync = useIdeStore((s) => s.handleInverseSync);
  const exportPdfViaDialog = useIdeStore((s) => s.exportPdfViaDialog);
  const openDetachedPdfWindow = useIdeStore((s) => s.openDetachedPdfWindow);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [fitWidth, setFitWidth] = useState(true);
  const [manualScale, setManualScale] = useState(1.0);
  const [containerWidth, setContainerWidth] = useState(640);
  const [baseDims, setBaseDims] = useState({ width: 595.28, height: 841.89 });
  const [loadError, setLoadError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const activeDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const pendingAnchorRef = useRef<PendingZoomAnchor | null>(null);

  const displayScale = useMemo(() => {
    if (fitWidth) {
      return Math.max(0.45, Math.min(2.6, Math.round((containerWidth / baseDims.width) * 1000) / 1000));
    }
    return manualScale;
  }, [fitWidth, containerWidth, baseDims.width, manualScale]);

  // Keep latest scale in a ref for smooth 60fps wheel/gesture listeners without re-binding
  const displayScaleRef = useRef(displayScale);
  displayScaleRef.current = displayScale;

  // Synchronous pre-paint scroll anchor adjustment: ZERO 1-frame jump during zoom!
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    if (!anchor) return;
    pendingAnchorRef.current = null;

    const el = scrollRef.current;
    if (!el || anchor.prevScale <= 0) return;

    const ratio = displayScale / anchor.prevScale;
    const maxScrollX = Math.max(0, el.scrollWidth - el.clientWidth);
    const maxScrollY = Math.max(0, el.scrollHeight - el.clientHeight);
    el.scrollLeft = Math.max(0, Math.min(maxScrollX, (anchor.prevScrollLeft + anchor.ax) * ratio - anchor.ax));
    el.scrollTop = Math.max(0, Math.min(maxScrollY, (anchor.prevScrollTop + anchor.ay) * ratio - anchor.ay));
  }, [displayScale]);

  // Stage 2: Debounced crisp HiDPI rasterization scale (zero stutter during active zoom!)
  const [renderScale, setRenderScale] = useState(displayScale);
  useEffect(() => {
    const diff = Math.abs(displayScale - renderScale) / Math.max(0.1, renderScale);
    if (diff < 0.005) return;
    const timer = setTimeout(() => {
      setRenderScale(displayScale);
    }, 180);
    return () => clearTimeout(timer);
  }, [displayScale, renderScale]);

  const registerPageElement = useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    if (el) {
      pageElementsRef.current.set(pageNumber, el);
    } else {
      pageElementsRef.current.delete(pageNumber);
    }
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(240, entry.contentRect.width - 48);
        setContainerWidth(w);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Anchor-preserving smooth zoom setter (coalesces multiple events before React paint!)
  const applyZoomAnchored = useCallback(
    (nextScaleRaw: number, anchorX?: number, anchorY?: number) => {
      const prevScale = displayScaleRef.current;
      const nextScale = Math.max(0.4, Math.min(3.2, Math.round(nextScaleRaw * 1000) / 1000));
      if (Math.abs(nextScale - prevScale) < 0.0015) return;

      const el = scrollRef.current;
      if (el && !pendingAnchorRef.current) {
        pendingAnchorRef.current = {
          prevScale,
          prevScrollLeft: el.scrollLeft,
          prevScrollTop: el.scrollTop,
          ax: anchorX ?? el.clientWidth / 2,
          ay: anchorY ?? el.clientHeight / 2,
        };
      }

      displayScaleRef.current = nextScale;
      setFitWidth(false);
      setManualScale(nextScale);
    },
    []
  );

  // Gentle ±10% button zoom steps
  const stepZoom = useCallback(
    (delta: number) => {
      applyZoomAnchored(displayScaleRef.current + delta);
    },
    [applyZoomAnchored]
  );

  // Native `{ passive: false }` wheel & macOS WKWebView gesture handlers:
  // Gentle proportional sensitivity matching macOS Preview — never jumpy, never blocks 60fps!
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let gestureActive = false;
    let gestureBaseScale = 1.0;

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (gestureActive) return;

      // Normalize line-based mouse wheel vs pixel-based trackpad pinch, clamp spikes
      const rawDelta = e.deltaMode === 1 ? e.deltaY * 14 : e.deltaY;
      const clamped = Math.max(-24, Math.min(24, rawDelta));
      // Gentle logarithmic curve: ~0.6%-1.1% per trackpad pinch tick, ~7% per mouse wheel notch
      const factor = Math.exp(-clamped * 0.0028);
      const nextScale = displayScaleRef.current * factor;

      const rect = el.getBoundingClientRect();
      applyZoomAnchored(nextScale, e.clientX - rect.left, e.clientY - rect.top);
    };

    // macOS Safari / WKWebView native trackpad pinch gestures
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureActive = true;
      gestureBaseScale = displayScaleRef.current;
    };

    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const ge = e as Event & { scale?: number; clientX?: number; clientY?: number };
      const rawScale = typeof ge.scale === 'number' && ge.scale > 0 ? ge.scale : 1;
      // Softly dampened pinch ratio (exponent 0.68) so trackpad pinch feels calm and controllable
      const dampedScale = gestureBaseScale * Math.pow(rawScale, 0.68);
      const rect = el.getBoundingClientRect();
      const ax = typeof ge.clientX === 'number' ? ge.clientX - rect.left : rect.width / 2;
      const ay = typeof ge.clientY === 'number' ? ge.clientY - rect.top : rect.height / 2;
      applyZoomAnchored(dampedScale, ax, ay);
    };

    const onGestureEnd = (e: Event) => {
      e.preventDefault();
      gestureActive = false;
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', onGestureStart, { passive: false });
    el.addEventListener('gesturechange', onGestureChange, { passive: false });
    el.addEventListener('gestureend', onGestureEnd, { passive: false });

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
      el.removeEventListener('gestureend', onGestureEnd);
    };
  }, [applyZoomAnchored]);

  useEffect(() => {
    if (!pdfData || pdfData.byteLength === 0) {
      if (activeDocRef.current) {
        void activeDocRef.current.destroy();
        activeDocRef.current = null;
      }
      setPdfDoc(null);
      setNumPages(0);
      setCurrentPage(1);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    const clonedBytes = new Uint8Array(pdfData);

    const loadingTask = pdfjsLib.getDocument({
      data: clonedBytes,
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/pdfjs/standard_fonts/',
      useSystemFonts: true,
    });

    loadingTask.promise
      .then(async (doc) => {
        if (cancelled) {
          void doc.destroy();
          return;
        }
        try {
          const firstPage = await doc.getPage(1);
          const vp = firstPage.getViewport({ scale: 1 });
          if (!cancelled && vp.width > 0 && vp.height > 0) {
            setBaseDims({ width: vp.width, height: vp.height });
          }
        } catch {
          // ignore
        }

        const prevDoc = activeDocRef.current;
        activeDocRef.current = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setLoadError(null);
        // Ensure first render starts immediately at current displayScale
        setRenderScale(displayScaleRef.current);

        if (prevDoc && prevDoc !== doc) {
          setTimeout(() => {
            void prevDoc.destroy();
          }, 1500);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(String(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pdfData, pdfVersion]);

  useEffect(() => {
    return () => {
      if (activeDocRef.current) {
        void activeDocRef.current.destroy();
        activeDocRef.current = null;
      }
    };
  }, []);

  const handleScroll = useCallback(() => {
    const container = scrollRef.current;
    if (!container || numPages === 0) return;
    const containerTop = container.getBoundingClientRect().top;
    let bestPage = 1;
    let bestDist = Infinity;
    pageElementsRef.current.forEach((el, pageNum) => {
      const dist = Math.abs(el.getBoundingClientRect().top - containerTop - 24);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = pageNum;
      }
    });
    setCurrentPage(bestPage);
  }, [numPages]);

  const scrollToPage = (pageNum: number) => {
    const clamped = Math.max(1, Math.min(numPages, pageNum));
    const el = pageElementsRef.current.get(clamped);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setCurrentPage(clamped);
    }
  };

  useEffect(() => {
    if (!forwardSyncTarget) return;
    const el = pageElementsRef.current.get(forwardSyncTarget.page);
    const container = scrollRef.current;
    if (el && container) {
      const targetOffsetInPage = forwardSyncTarget.y * displayScaleRef.current;
      const top = Math.max(0, el.offsetTop + targetOffsetInPage - container.clientHeight * 0.35);
      container.scrollTo({ top, behavior: 'smooth' });
      setCurrentPage(forwardSyncTarget.page);
    }
  }, [forwardSyncTarget]);

  const pageNumbers = useMemo(
    () => Array.from({ length: numPages }, (_, idx) => idx + 1),
    [numPages]
  );

  const pdfDisplayName = mainFile ? mainFile.replace(/\.tex$/i, '.pdf') : 'preview.pdf';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Single Clean Orca PDF Header (40px — aligned with Editor header!) */}
      <div className="orca-pane-header">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            minWidth: 58,
            overflow: 'hidden',
            paddingLeft: 4,
          }}
          title={pdfDisplayName}
        >
          <FileText size={14} color="var(--orca-danger)" style={{ flexShrink: 0 }} />
          <span
            style={{
              fontSize: 13,
              fontWeight: 500,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {pdfDisplayName}
          </span>
        </div>

        <div className="orca-mini-actions" style={{ gap: 1 }}>
          <button
            className="orca-icon-btn"
            style={{ width: 24, height: 24 }}
            disabled={currentPage <= 1}
            onClick={() => scrollToPage(currentPage - 1)}
            title="上一页"
          >
            <ChevronLeft size={14} />
          </button>
          <span
            style={{
              fontSize: 12,
              minWidth: 32,
              textAlign: 'center',
              color: 'var(--orca-fg-secondary)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {numPages > 0 ? `${currentPage}/${numPages}` : '0/0'}
          </span>
          <button
            className="orca-icon-btn"
            style={{ width: 24, height: 24 }}
            disabled={currentPage >= numPages}
            onClick={() => scrollToPage(currentPage + 1)}
            title="下一页"
          >
            <ChevronRight size={14} />
          </button>

          <span style={{ width: 1, height: 14, background: 'var(--orca-border)', margin: '0 2px' }} />

          <button
            className="orca-icon-btn"
            style={{ width: 24, height: 24 }}
            title="缩小 (-10%)"
            onClick={() => stepZoom(-0.1)}
          >
            <ZoomOut size={14} />
          </button>
          <button
            className="orca-icon-btn"
            style={{
              width: 'auto',
              minWidth: 40,
              height: 24,
              padding: '0 4px',
              fontSize: 12,
              color: 'var(--orca-fg-secondary)',
              fontVariantNumeric: 'tabular-nums',
            }}
            onClick={() => applyZoomAnchored(1.0)}
            title="点击重置为 100%"
          >
            {Math.round(displayScale * 100)}%
          </button>
          <button
            className="orca-icon-btn"
            style={{ width: 24, height: 24 }}
            title="放大 (+10%)"
            onClick={() => stepZoom(0.1)}
          >
            <ZoomIn size={14} />
          </button>
          <button
            className={`orca-icon-btn ${fitWidth ? 'active' : ''}`}
            style={{ width: 24, height: 24 }}
            onClick={() => {
              if (!fitWidth) {
                setFitWidth(true);
              } else {
                setManualScale(Math.round(displayScale * 100) / 100);
                setFitWidth(false);
              }
            }}
            title="适应宽度"
          >
            <Maximize2 size={13} />
          </button>

          {!detachedMode && (
            <>
              <span style={{ width: 1, height: 14, background: 'var(--orca-border)', margin: '0 2px' }} />
              <button
                className="orca-icon-btn"
                style={{ width: 24, height: 24 }}
                onClick={() => void openDetachedPdfWindow()}
                title="在独立双屏窗口中弹出 PDF 预览"
              >
                <ExternalLink size={13} />
              </button>
              <button
                className="orca-icon-btn"
                style={{ width: 24, height: 24 }}
                onClick={() => void exportPdfViaDialog()}
                title="导出 PDF 文件"
              >
                <Download size={13} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* 60fps Two-Stage Smooth Scrollable PDF Canvas */}
      <div
        ref={scrollRef}
        className="orca-pdf-scroll"
        data-display-scale={displayScale.toFixed(4)}
        data-render-scale={renderScale.toFixed(4)}
        onScroll={handleScroll}
      >
        <div className="orca-pdf-pages-inner">
          {isCompiling && (
            <div
              style={{
                position: 'sticky',
                top: 6,
                zIndex: 20,
                background: 'var(--orca-surface)',
                border: '1px solid var(--orca-border-strong)',
                color: 'var(--orca-fg)',
                padding: '5px 14px',
                borderRadius: 999,
                fontSize: 12.5,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: 'var(--orca-shadow-popover)',
              }}
            >
              <Loader2 size={13} className="spin" color="var(--orca-accent)" />
              <span>{compileStage || '正在编译更新 PDF...'}</span>
            </div>
          )}

          {loadError && (
            <div
              style={{
                background: 'var(--orca-surface)',
                color: 'var(--orca-danger)',
                padding: '12px 16px',
                borderRadius: 8,
                border: '1px solid var(--orca-border)',
                maxWidth: 460,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <FileWarning size={16} />
              <span>PDF 渲染异常：{loadError}</span>
            </div>
          )}

          {!pdfDoc && !isCompiling && !loadError && (
            <div
              style={{
                margin: 'auto',
                color: 'var(--orca-fg-muted)',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <span style={{ fontSize: 14, fontWeight: 600 }}>尚无 PDF 预览</span>
              <span style={{ fontSize: 12.5 }}>按 {formatComboDisplay('Mod+s')} 或点击顶部“编译”生成预览</span>
            </div>
          )}

          {pdfDoc &&
            pageNumbers.map((pageNum) => (
              <PdfPageView
                key={pageNum}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                displayScale={displayScale}
                renderScale={renderScale}
                defaultDims={baseDims}
                pdfVersion={pdfVersion}
                scrollRootRef={scrollRef}
                highlightRects={
                  forwardSyncTarget?.page === pageNum ? forwardSyncTarget.rects : []
                }
                highlightNonce={forwardSyncTarget?.nonce ?? 0}
                onInverseSync={(p, x, y) => {
                  if (detachedMode && onDetachedInverseSync) {
                    onDetachedInverseSync(p, x, y);
                  } else {
                    void handleInverseSync(p, x, y);
                  }
                }}
                registerPageElement={registerPageElement}
              />
            ))}
        </div>
      </div>
    </div>
  );
}
