import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crop,
  Image as ImageIcon,
  Maximize2,
} from 'lucide-react';
import type {
  CropRegion,
  DialogueLineBox,
  OverlaySettings,
  SourceMode,
  TextTone,
  TranslationEntry,
} from '../types/translator';
import {
  computeAutoFitFontSize,
  computeContainedRect,
  normalizeRect,
} from '../utils/frameDiff';
import { buildErasedGlyphOverlay, detectTextToneFromPixels } from '../utils/textInpaint';
import { OverlayBox } from './OverlayBox';

interface StageViewerProps {
  sourceMode: SourceMode;
  imageUrl: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cropRegion: CropRegion;
  onCropChange: (region: CropRegion) => void;
  isCropEditing: boolean;
  onToggleCropEditing: (editing: boolean) => void;
  currentEntry: TranslationEntry | null;
  overlaySettings: OverlaySettings;
  isTranslating: boolean;
  error: string | null;
  smartNotice?: string | null;
  onRetry?: () => void;
  onOpenReader: () => void;
  hasLiveStream: boolean;
  onImageFile?: (file: File) => void;
  canGoPrev?: boolean;
  canGoNext?: boolean;
  onPrevLine?: () => void;
  onNextLine?: () => void;
  showOriginalPreview?: boolean;
}

function computeUniformBlockFontPx(
  lines: DialogueLineBox[],
  stageWidthPx: number,
  stageHeightPx: number,
  preferredPx: number,
  isNvl: boolean,
  fontFamily: 'sans' | 'serif'
): number {
  const minPx = 10;
  const maxPx = Math.max(minPx, Math.min(28, preferredPx));
  if (lines.length === 0 || stageWidthPx <= 0 || stageHeightPx <= 0) {
    return Math.max(12, Math.min(22, preferredPx));
  }

  // Average proportional glyph width: slightly wider for geometric sans than Lora serif
  const avgGlyphEm = fontFamily === 'serif' ? 0.49 : 0.53;
  let best = maxPx;

  for (const line of lines) {
    const hPx = line.bounds.height * stageHeightPx;
    const maxByHeight = hPx * 0.72;
    if (maxByHeight < best) best = maxByHeight;

    const maxRightEdge = isNvl ? 0.91 : 0.94;
    const availW = Math.max(
      line.bounds.width * stageWidthPx * 1.15,
      Math.max(0.18, maxRightEdge - line.bounds.x) * stageWidthPx
    );
    const charCount = Math.max(1, line.translated.length);
    const maxByWidth = availW / (charCount * avgGlyphEm);
    if (maxByWidth < best) best = maxByWidth;
  }

  return Math.max(minPx, Math.min(maxPx, Math.round(best * 10) / 10));
}

export const StageViewer: React.FC<StageViewerProps> = ({
  sourceMode,
  imageUrl,
  videoRef,
  cropRegion,
  onCropChange,
  isCropEditing,
  onToggleCropEditing,
  currentEntry,
  overlaySettings,
  isTranslating,
  error,
  smartNotice,
  onRetry,
  onOpenReader,
  hasLiveStream,
  onImageFile,
  canGoPrev,
  canGoNext,
  onPrevLine,
  onNextLine,
  showOriginalPreview = false,
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const eraseCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoadTick, setImgLoadTick] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({ w: 960, h: 600 });
  const [mediaNatural, setMediaNatural] = useState<{ w: number; h: number }>({ w: 1280, h: 960 });
  const [inpaintState, setInpaintState] = useState<{
    ready: boolean;
    tainted: boolean;
    tone: TextTone;
  }>({ ready: false, tainted: false, tone: 'dark' });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  useEffect(() => {
    const el = outerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setContainerSize({ w: rect.width, h: rect.height });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const isVideoSource = sourceMode === 'screen' || sourceMode === 'camera';
  useEffect(() => {
    if (!isVideoSource || !hasLiveStream) return;
    const sync = () => {
      const v = videoRef.current;
      if (v && v.videoWidth > 0 && v.videoHeight > 0) {
        setMediaNatural((prev) =>
          prev.w === v.videoWidth && prev.h === v.videoHeight
            ? prev
            : { w: v.videoWidth, h: v.videoHeight }
        );
      }
    };
    sync();
    const timer = window.setInterval(sync, 750);
    return () => window.clearInterval(timer);
  }, [hasLiveStream, isVideoSource, videoRef]);

  const showEmptyStream = isVideoSource && !hasLiveStream;
  const hasRealMedia = !showEmptyStream && (isVideoSource || (Boolean(imageUrl) && !imgFailed));

  const contentRect = hasRealMedia
    ? computeContainedRect(containerSize.w, containerSize.h, mediaNatural.w, mediaNatural.h)
    : { left: 0, top: 0, width: containerSize.w, height: containerSize.h };

  const useSmartBounds = Boolean(
    overlaySettings.smartBounds &&
      currentEntry?.textBounds &&
      currentEntry.textBounds.width >= 0.06 &&
      currentEntry.textBounds.height >= 0.024 &&
      !error
  );
  const targetRegion: CropRegion = useSmartBounds
    ? currentEntry!.textBounds!
    : cropRegion;
  const slimBelowName = Boolean(useSmartBounds && targetRegion.height <= 0.22);

  const activeLines = useMemo(() => {
    if (!currentEntry?.lines || currentEntry.lines.length === 0) return [];
    return currentEntry.lines.filter(
      (l) => l.bounds && l.bounds.width >= 0.04 && l.bounds.height >= 0.02
    );
  }, [currentEntry?.lines]);

  const eraseRegions = useMemo(() => {
    if (activeLines.length > 0) return activeLines.map((l) => l.bounds);
    if (currentEntry?.textBounds && currentEntry.textBounds.width >= 0.06) {
      return [currentEntry.textBounds];
    }
    return [];
  }, [activeLines, currentEntry?.textBounds]);

  // Real Seamless In-Place Glyph Erasure:
  // Erases ONLY original text strokes from the artwork and composites cleanly with alpha=0 elsewhere!
  const isSeamlessActive =
    !showOriginalPreview &&
    overlaySettings.styleMode === 'seamless' &&
    !isCropEditing &&
    !error &&
    hasRealMedia &&
    Boolean(currentEntry?.translated) &&
    eraseRegions.length > 0;

  useEffect(() => {
    const canvas = eraseCanvasRef.current;
    if (!canvas) return;

    if (!isSeamlessActive) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      setInpaintState({ ready: false, tainted: false, tone: currentEntry?.textTone || 'dark' });
      return;
    }

    const mediaEl: HTMLImageElement | HTMLVideoElement | null = isVideoSource
      ? videoRef.current
      : imgRef.current;
    if (!mediaEl) return;

    const srcW = isVideoSource
      ? (mediaEl as HTMLVideoElement).videoWidth
      : (mediaEl as HTMLImageElement).naturalWidth;
    const srcH = isVideoSource
      ? (mediaEl as HTMLVideoElement).videoHeight
      : (mediaEl as HTMLImageElement).naturalHeight;
    if (!srcW || !srcH) return;

    // Cap working canvas at 1024px wide for instant crisp erasure (<15ms)
    const scale = Math.min(1, 1024 / srcW);
    const workW = Math.max(1, Math.round(srcW * scale));
    const workH = Math.max(1, Math.round(srcH * scale));

    try {
      const workCanvas = document.createElement('canvas');
      workCanvas.width = workW;
      workCanvas.height = workH;
      const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
      if (!workCtx) return;
      workCtx.drawImage(mediaEl, 0, 0, workW, workH);
      const imageData = workCtx.getImageData(0, 0, workW, workH);

      const detectedTone =
        currentEntry?.textTone || detectTextToneFromPixels(imageData, eraseRegions[0]);
      const paddedRegions = eraseRegions.map((r) => ({
        x: Math.max(0, r.x - 0.008),
        y: r.y,
        width: Math.min(1 - Math.max(0, r.x - 0.008), r.width + 0.018),
        height: r.height,
      }));
      const erased = buildErasedGlyphOverlay(imageData, paddedRegions, detectedTone, {
        dilateRadius: workW >= 800 ? 2 : 1,
        maxPasses: 10,
        padPx: workW >= 800 ? 5 : 4,
      });

      canvas.width = workW;
      canvas.height = workH;
      const outCtx = canvas.getContext('2d');
      if (!outCtx) return;
      const outImg = new ImageData(new Uint8ClampedArray(erased.data), workW, workH);
      outCtx.putImageData(outImg, 0, 0);

      setInpaintState({ ready: true, tainted: false, tone: detectedTone });
    } catch {
      // Cross-origin tainted media fallback: soft light/dark veil instead of crashing
      setInpaintState({
        ready: false,
        tainted: true,
        tone: currentEntry?.textTone || 'dark',
      });
    }
  }, [
    currentEntry?.id,
    currentEntry?.textTone,
    eraseRegions,
    imageUrl,
    imgLoadTick,
    isSeamlessActive,
    isVideoSource,
    videoRef,
  ]);

  const getNormalizedPoint = (clientX: number, clientY: number) => {
    const el = frameRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isCropEditing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    setDragStart(pt);
    onCropChange(normalizeRect(pt.x, pt.y, pt.x + 0.08, pt.y + 0.08));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isCropEditing || !dragStart) return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    onCropChange(normalizeRect(dragStart.x, dragStart.y, pt.x, pt.y));
  };

  const handlePointerUp = () => {
    if (!dragStart) return;
    setDragStart(null);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!onImageFile || isCropEditing) return;
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDragOver(true);
    }
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    setIsDragOver(false);
    if (!onImageFile || isCropEditing) return;
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      e.preventDefault();
      onImageFile(file);
    }
  };

  const handleCopySeamless = async () => {
    if (!currentEntry?.translated) return;
    try {
      const txt = currentEntry.speaker
        ? `${currentEntry.speaker}: ${currentEntry.translated}`
        : currentEntry.translated;
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const positionClass =
    overlaySettings.position === 'top'
      ? 'top-4 bottom-auto'
      : overlaySettings.position === 'center'
        ? 'top-1/2 -translate-y-1/2 bottom-auto'
        : 'bottom-4';

  const hasIgnoredNote =
    currentEntry?.ignoredItems && currentEntry.ignoredItems.length > 0;

  const effectiveTone: TextTone = currentEntry?.textTone || inpaintState.tone || 'dark';
  const isNvl = currentEntry?.screenType === 'nvl';
  const seamlessFontClass = overlaySettings.fontFamily === 'serif' ? 'font-vn-serif' : 'font-sans';
  const seamlessTextStyle: React.CSSProperties =
    effectiveTone === 'dark'
      ? {
          color: '#0C121D',
          textShadow:
            '0 0 2px rgba(255,255,255,0.96), 0 0 5px rgba(255,255,255,0.88), 0 1px 1px rgba(255,255,255,0.92)',
        }
      : {
          color: '#F8FAFC',
          textShadow:
            '0 1px 3px rgba(0,0,0,0.96), 0 0 6px rgba(0,0,0,0.86), 0 0 2px rgba(0,0,0,0.95)',
        };

  const uniformLineFontPx = useMemo(
    () =>
      computeUniformBlockFontPx(
        activeLines,
        contentRect.width,
        contentRect.height,
        overlaySettings.fontSize,
        isNvl,
        overlaySettings.fontFamily
      ),
    [
      activeLines,
      contentRect.height,
      contentRect.width,
      isNvl,
      overlaySettings.fontFamily,
      overlaySettings.fontSize,
    ]
  );

  // Use seamless rendering on desktop/tablet when styleMode === 'seamless' and we have target bounds
  const renderSeamlessLayer = Boolean(
    isSeamlessActive && (inpaintState.ready || inpaintState.tainted || isTranslating)
  );
  // When seamless mode falls back to a panel (e.g. Terraço JP with no detected ink lines),
  // automatically pick dark box for light text or frosted light panel for dark text
  const seamlessFallbackStyleMode = effectiveTone === 'dark' ? 'frosted' : 'box';

  return (
    <div className="space-y-2">
      <div
        ref={outerRef}
        data-testid="vn-stage"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative flex aspect-[4/3] sm:aspect-[16/10] sm:max-h-[64vh] w-full items-center justify-center overflow-hidden rounded-xl border bg-[#070A0F] select-none transition-colors ${
          isDragOver ? 'border-[#4FA3E3] ring-2 ring-[#4FA3E3]/40' : 'border-white/[0.1]'
        }`}
      >
        {/* Background media layer using object-contain so 4:3 SubaHibi is NEVER cropped */}
        {isVideoSource ? (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-contain transition-opacity ${
                hasLiveStream ? 'opacity-100' : 'opacity-0'
              }`}
            />
            {showEmptyStream && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.1] bg-[#141B24] text-[#7FC9F5]">
                  <Crop className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="max-w-sm text-sm text-[#CBD5E1]">
                  {sourceMode === 'screen'
                    ? 'Clique em "Compartilhar Tela" abaixo e escolha a janela da sua visual novel.'
                    : 'Clique em "Ativar Câmera" abaixo para apontar para a tela do jogo.'}
                </p>
              </div>
            )}
          </>
        ) : imageUrl && !imgFailed ? (
          <img
            ref={imgRef}
            src={imageUrl}
            crossOrigin="anonymous"
            alt="Cena da visual novel para leitura e tradução integrada"
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setMediaNatural({ w: img.naturalWidth, h: img.naturalHeight });
                setImgLoadTick((t) => t + 1);
              }
            }}
            onError={() => setImgFailed(true)}
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#101A28] to-[#0B1017] text-[#94A3B8]">
            <ImageIcon className="h-8 w-8 opacity-60" aria-hidden="true" />
            <p className="text-sm">Envie ou cole um print da sua visual novel.</p>
          </div>
        )}

        {/* Exact media-locked coordinate frame (1:1 alignment on 4:3, 16:10, and 16:9) */}
        <div
          ref={frameRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className={`absolute ${isCropEditing ? 'cursor-crosshair touch-none z-20' : 'pointer-events-none'}`}
          style={{
            left: `${contentRect.left}px`,
            top: `${contentRect.top}px`,
            width: `${contentRect.width}px`,
            height: `${contentRect.height}px`,
          }}
        >
          {/* Seamless glyph-erasure canvas (transparent everywhere except erased ink strokes!) */}
          <canvas
            ref={eraseCanvasRef}
            data-testid="seamless-erase-canvas"
            aria-hidden="true"
            className={`pointer-events-none hidden sm:block absolute inset-0 h-full w-full transition-opacity duration-150 ${
              isSeamlessActive && inpaintState.ready ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Interactive Crop Region Frame */}
          {isCropEditing && (
            <>
              <div className="pointer-events-none absolute inset-0 bg-black/45" />
              <div
                data-testid="crop-region-box"
                className="pointer-events-none absolute rounded-md border-2 border-[#4FA3E3] bg-[#4FA3E3]/10"
                style={{
                  left: `${cropRegion.x * 100}%`,
                  top: `${cropRegion.y * 100}%`,
                  width: `${cropRegion.width * 100}%`,
                  height: `${cropRegion.height * 100}%`,
                }}
              >
                <div className="flex items-center justify-between px-2 py-1 text-[11px] font-medium text-[#E0F2FE]">
                  <span>Área de leitura</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(cropRegion.width * 100)}% × {Math.round(cropRegion.height * 100)}%
                  </span>
                </div>
              </div>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCropEditing(false);
                }}
                className="pointer-events-auto absolute right-3 top-3 z-30 rounded-lg bg-[#4FA3E3] px-3 py-1.5 text-xs font-semibold text-[#08121E] shadow-md hover:bg-[#6BB5EA]"
              >
                Confirmar área
              </button>
            </>
          )}

          {/* Subtle capture guide when live source is active */}
          {!isCropEditing && !showEmptyStream && sourceMode !== 'demo' && !useSmartBounds && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute rounded border border-dashed border-[#4FA3E3]/45"
              style={{
                left: `${cropRegion.x * 100}%`,
                top: `${cropRegion.y * 100}%`,
                width: `${cropRegion.width * 100}%`,
                height: `${cropRegion.height * 100}%`,
              }}
            />
          )}

          {/* MODE 1: Seamless in-place translated typography (ZERO black box!) */}
          {renderSeamlessLayer && currentEntry && (
            <div
              data-testid="seamless-text-layer"
              className="group pointer-events-auto hidden sm:block absolute inset-0 z-10"
            >
              {/* Soft fallback tint ONLY if image canvas was cross-origin tainted */}
              {inpaintState.tainted && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute rounded"
                  style={{
                    left: `${targetRegion.x * 100}%`,
                    top: `${targetRegion.y * 100}%`,
                    width: `${targetRegion.width * 100}%`,
                    height: `${targetRegion.height * 100}%`,
                    backgroundColor:
                      effectiveTone === 'dark'
                        ? 'rgba(232, 238, 246, 0.84)'
                        : 'rgba(10, 15, 22, 0.72)',
                    backdropFilter: 'blur(6px)',
                  }}
                />
              )}

              {activeLines.length > 0 ? (
                activeLines.map((line, idx) => (
                  <div
                    key={`${currentEntry.id}-line-${idx}`}
                    data-testid="seamless-line"
                    className={`pointer-events-none absolute flex items-center ${seamlessFontClass} font-medium leading-[1.18] tracking-[-0.005em] ${
                      currentEntry.textAlign === 'center' ? 'justify-center text-center' : 'justify-start text-left'
                    }`}
                    style={{
                      left: `${line.bounds.x * 100}%`,
                      top: `${line.bounds.y * 100}%`,
                      maxWidth: `${Math.min(96, (isNvl ? 92 : 95) - line.bounds.x * 100)}%`,
                      minWidth: `${line.bounds.width * 100}%`,
                      height: `${line.bounds.height * 100}%`,
                      fontSize: `${uniformLineFontPx}px`,
                      whiteSpace: 'nowrap',
                      ...seamlessTextStyle,
                    }}
                  >
                    {isTranslating ? (
                      <span className="opacity-45">…</span>
                    ) : (
                      <span>{line.translated}</span>
                    )}
                  </div>
                ))
              ) : (
                <div
                  className={`pointer-events-none absolute flex items-start ${seamlessFontClass} font-medium leading-[1.34] ${
                    currentEntry.textAlign === 'center' ? 'justify-center text-center' : 'justify-start text-left'
                  }`}
                  style={{
                    left: `${targetRegion.x * 100}%`,
                    top: `${targetRegion.y * 100}%`,
                    width: `${targetRegion.width * 100}%`,
                    height: `${targetRegion.height * 100}%`,
                    fontSize: `${computeAutoFitFontSize({
                      textLength: currentEntry.translated.length,
                      boxWidthPx: targetRegion.width * contentRect.width,
                      boxHeightPx: targetRegion.height * contentRect.height,
                      preferredPx: overlaySettings.fontSize,
                      hasExtraLines: false,
                    })}px`,
                    ...seamlessTextStyle,
                  }}
                >
                  {isTranslating ? (
                    <span className="opacity-50">Traduzindo...</span>
                  ) : (
                    <span>{currentEntry.translated}</span>
                  )}
                </div>
              )}

              {/* Optional original/note subtle card only when user enables toggles */}
              {(overlaySettings.showOriginal && currentEntry.original) ||
              (overlaySettings.showNote && currentEntry.note) ? (
                <div
                  className="pointer-events-none absolute left-[6%] right-[6%] rounded-md px-3 py-1.5 text-[11px] leading-snug backdrop-blur-md"
                  style={{
                    top: `${Math.min(84, (targetRegion.y + targetRegion.height) * 100 + 2)}%`,
                    backgroundColor: 'rgba(10, 15, 22, 0.78)',
                    color: '#E2E8F0',
                  }}
                >
                  {overlaySettings.showOriginal && currentEntry.original && (
                    <p className="line-clamp-2 opacity-85">{currentEntry.original}</p>
                  )}
                  {overlaySettings.showNote && currentEntry.note && (
                    <p className="line-clamp-2 text-[#7FC9F5]">{currentEntry.note}</p>
                  )}
                </div>
              ) : null}

              {/* Quiet hover-only action buttons (invisible at rest so art stays pristine) */}
              <div
                className="pointer-events-auto absolute z-20 flex items-center gap-0.5 rounded-md bg-[#0A0F16]/80 px-1 py-0.5 opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 focus-within:opacity-100"
                style={{
                  right: '4%',
                  top: `${Math.max(2, targetRegion.y * 100 - 1)}%`,
                }}
              >
                {(onPrevLine || onNextLine) && (canGoPrev || canGoNext) && (
                  <>
                    <button
                      type="button"
                      onClick={onPrevLine}
                      disabled={!canGoPrev}
                      aria-label="Fala anterior"
                      className="flex h-6 w-6 items-center justify-center rounded text-[#CBD5E1] hover:bg-white/[0.12] hover:text-white disabled:opacity-30"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={onNextLine}
                      disabled={!canGoNext}
                      aria-label="Próxima fala"
                      className="flex h-6 w-6 items-center justify-center rounded text-[#CBD5E1] hover:bg-white/[0.12] hover:text-white disabled:opacity-30"
                    >
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleCopySeamless}
                  aria-label="Copiar tradução"
                  className="flex h-6 w-6 items-center justify-center rounded text-[#CBD5E1] hover:bg-white/[0.12] hover:text-white"
                >
                  {copied ? (
                    <Check className="h-3 w-3 text-[#7FC9F5]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onOpenReader}
                  aria-label="Abrir em modo leitura"
                  className="flex h-6 w-6 items-center justify-center rounded text-[#CBD5E1] hover:bg-white/[0.12] hover:text-white"
                >
                  <Maximize2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* MODE 2 & 3: Frosted or Classic Box (also used when seamless has no image bounds yet or error) */}
          {!showOriginalPreview && !isCropEditing && !renderSeamlessLayer && (overlaySettings.alignToCrop || useSmartBounds) ? (
            <div
              data-testid="aligned-overlay-frame"
              className="pointer-events-auto hidden sm:block absolute z-10 transition-all duration-200"
              style={{
                left: `${targetRegion.x * 100}%`,
                top: `${targetRegion.y * 100}%`,
                width: `${targetRegion.width * 100}%`,
                height: `${targetRegion.height * 100}%`,
                minHeight: slimBelowName ? '42px' : undefined,
              }}
            >
              <OverlayBox
                entry={currentEntry}
                settings={{
                  ...overlaySettings,
                  styleMode: overlaySettings.styleMode === 'seamless' ? seamlessFallbackStyleMode : overlaySettings.styleMode,
                }}
                isLoading={isTranslating}
                error={error}
                onRetry={onRetry}
                onToggleFullscreen={onOpenReader}
                fillParent
                slimBelowName={slimBelowName}
                canGoPrev={canGoPrev}
                canGoNext={canGoNext}
                onPrevLine={onPrevLine}
                onNextLine={onNextLine}
                effectiveFontSize={computeAutoFitFontSize({
                  textLength: currentEntry?.translated.length || 0,
                  boxWidthPx: targetRegion.width * contentRect.width,
                  boxHeightPx: targetRegion.height * contentRect.height,
                  preferredPx: overlaySettings.fontSize,
                  hasExtraLines: Boolean(
                    !slimBelowName ||
                      (overlaySettings.showOriginal && currentEntry?.original) ||
                      (overlaySettings.showNote && currentEntry?.note)
                  ),
                })}
              />
            </div>
          ) : (
            !showOriginalPreview &&
            !isCropEditing &&
            !renderSeamlessLayer && (
              <div className={`pointer-events-auto hidden sm:block absolute inset-x-4 z-10 ${positionClass}`}>
                <OverlayBox
                  entry={currentEntry}
                  settings={{
                    ...overlaySettings,
                    styleMode: overlaySettings.styleMode === 'seamless' ? seamlessFallbackStyleMode : overlaySettings.styleMode,
                  }}
                  isLoading={isTranslating}
                  error={error}
                  onRetry={onRetry}
                  onToggleFullscreen={onOpenReader}
                  canGoPrev={canGoPrev}
                  canGoNext={canGoNext}
                  onPrevLine={onPrevLine}
                  onNextLine={onNextLine}
                />
              </div>
            )
          )}
        </div>

        {/* Drag-and-drop visual feedback */}
        {isDragOver && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#08121E]/75 backdrop-blur-sm">
            <p className="rounded-lg border border-[#4FA3E3] bg-[#0D1117]/90 px-5 py-2.5 text-sm font-medium text-[#E0F2FE]">
              Solte o print aqui para traduzir
            </p>
          </div>
        )}
      </div>

      {/* Quiet smart detection caption OUTSIDE the game art */}
      {(showOriginalPreview || smartNotice || (useSmartBounds && (hasIgnoredNote || currentEntry?.screenType === 'nvl' || !currentEntry?.speaker))) && (
        <div className="hidden sm:flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#94A3B8]">
          <span>
            {showOriginalPreview
              ? 'Exibindo captura original sem tradução (Alt+O para voltar)'
              : smartNotice
                ? smartNotice
                : currentEntry?.screenType === 'nvl'
                  ? `Modo NVL (${activeLines.length || 1} linhas) · Texto integrado sem caixa${hasIgnoredNote ? ` · Ignorado: ${currentEntry!.ignoredItems!.join(', ')}` : ''}`
                  : currentEntry?.speaker
                    ? `Abaixo de ${currentEntry.speaker}${overlaySettings.styleMode === 'seamless' ? ' · Sem caixa preta' : ''}${hasIgnoredNote ? ` · Ignorado: ${currentEntry!.ignoredItems!.join(', ')}` : ''}`
                    : `Narração sem nome${overlaySettings.styleMode === 'seamless' ? ' · Sem caixa preta' : ''}${hasIgnoredNote ? ` · Ignorado: ${currentEntry!.ignoredItems!.join(', ')}` : ''}`}
          </span>
          {!smartNotice && !showOriginalPreview && (
            <span className="font-mono tabular-nums text-[#64748B]">
              {Math.round(mediaNatural.w)}×{Math.round(mediaNatural.h)}
            </span>
          )}
        </div>
      )}

      {/* Mobile stacked dialogue box (zero clipping, full readability) */}
      {!isCropEditing && (
        <div className="sm:hidden">
          <OverlayBox
            entry={currentEntry}
            settings={{
              ...overlaySettings,
              styleMode: 'box',
              showOriginal: true,
              fontSize: Math.min(22, overlaySettings.fontSize),
            }}
            isLoading={isTranslating}
            error={error}
            onRetry={onRetry}
            onToggleFullscreen={onOpenReader}
            variant="standalone"
            canGoPrev={canGoPrev}
            canGoNext={canGoNext}
            onPrevLine={onPrevLine}
            onNextLine={onNextLine}
          />
        </div>
      )}
    </div>
  );
};
