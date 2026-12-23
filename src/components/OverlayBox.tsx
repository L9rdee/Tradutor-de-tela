import React, { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Maximize2, RotateCcw } from 'lucide-react';
import type { OverlaySettings, TranslationEntry } from '../types/translator';

interface OverlayBoxProps {
  entry: TranslationEntry | null;
  settings: OverlaySettings;
  isLoading: boolean;
  error: string | null;
  onRetry?: () => void;
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  variant?: 'embedded' | 'standalone';
  fillParent?: boolean;
  /** Ultra-clean strip used when overlay sits strictly below the game's own visible character nameplate */
  slimBelowName?: boolean;
  effectiveFontSize?: number;
  canGoPrev?: boolean;
  canGoNext?: boolean;
  onPrevLine?: () => void;
  onNextLine?: () => void;
}

export const OverlayBox: React.FC<OverlayBoxProps> = ({
  entry,
  settings,
  isLoading,
  error,
  onRetry,
  onToggleFullscreen,
  isFullscreen = false,
  variant = 'embedded',
  fillParent = false,
  slimBelowName = false,
  effectiveFontSize,
  canGoPrev = false,
  canGoNext = false,
  onPrevLine,
  onNextLine,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!entry?.translated) return;
    try {
      const text = entry.speaker
        ? `${entry.speaker}: ${entry.translated}`
        : entry.translated;
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const isFrosted = settings.styleMode === 'frosted' && !error;
  const bgColor = isFrosted
    ? `rgba(229, 236, 245, ${Math.min(0.84, Math.max(0.55, settings.opacity * 0.86))})`
    : `rgba(10, 15, 22, ${settings.opacity})`;
  const backdropFilter = settings.blurPx > 0 ? `blur(${settings.blurPx}px)` : 'none';
  const fontClass = settings.fontFamily === 'serif' ? 'font-vn-serif' : 'font-sans';
  const resolvedFontSize = effectiveFontSize ?? settings.fontSize;
  const textColorClass = isFrosted ? 'text-[#0C121D]' : 'text-[#F8FAFC]';
  const borderClass = isFrosted ? 'border-white/55' : 'border-white/[0.14]';
  const shadowClass = isFrosted
    ? 'shadow-[0_4px_20px_rgba(0,0,0,0.12)]'
    : 'shadow-[0_14px_40px_rgba(0,0,0,0.45)]';

  return (
    <div
      data-testid="translation-overlay-box"
      className={`group relative w-full border ${borderClass} ${textColorClass} ${shadowClass} transition-all duration-200 ${
        fillParent
          ? slimBelowName
            ? 'flex h-full flex-col justify-center overflow-y-auto rounded-lg px-3.5 py-2 sm:px-4'
            : 'flex h-full flex-col overflow-y-auto rounded-xl px-4 py-3 sm:px-5 sm:py-3'
          : variant === 'standalone'
            ? 'rounded-xl p-5'
            : 'rounded-xl px-4 py-3.5 sm:px-6 sm:py-4'
      }`}
      style={{
        backgroundColor: bgColor,
        backdropFilter,
        WebkitBackdropFilter: backdropFilter,
      }}
    >
      {/* Slim strip mode: hide redundant header because the VN's own nameplate (e.g. "Yuki") is visible right above! */}
      {slimBelowName && !error ? (
        <>
          <div className="absolute right-1.5 top-1.5 z-10 flex items-center gap-0.5 rounded-md bg-[#0A0F16]/85 px-0.5 py-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            {(onPrevLine || onNextLine) && (canGoPrev || canGoNext) && (
              <>
                <button
                  type="button"
                  onClick={onPrevLine}
                  disabled={!canGoPrev}
                  aria-label="Fala anterior"
                  className="flex h-6 w-6 items-center justify-center rounded text-[#94A3B8] hover:bg-white/[0.1] hover:text-white disabled:opacity-30"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onNextLine}
                  disabled={!canGoNext}
                  aria-label="Próxima fala"
                  className="flex h-6 w-6 items-center justify-center rounded text-[#94A3B8] hover:bg-white/[0.1] hover:text-white disabled:opacity-30"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </>
            )}
            {entry?.translated && (
              <button
                type="button"
                onClick={handleCopy}
                aria-label="Copiar tradução"
                className="flex h-6 w-6 items-center justify-center rounded text-[#94A3B8] hover:bg-white/[0.1] hover:text-white"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-[#7FC9F5]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden="true" />
                )}
              </button>
            )}
            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Sair do modo leitura' : 'Abrir em modo leitura'}
                className="flex h-6 w-6 items-center justify-center rounded text-[#94A3B8] hover:bg-white/[0.1] hover:text-white"
              >
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>

          {isLoading ? (
            <div className="space-y-1.5" aria-busy="true">
              <div
                className={`h-4 w-4/5 animate-pulse rounded ${
                  isFrosted ? 'bg-slate-900/15' : 'bg-white/[0.14]'
                }`}
              />
            </div>
          ) : entry?.translated ? (
            <div className="pr-2">
              <p
                className={`${fontClass} leading-[1.35] tracking-[0.005em] ${isFrosted ? 'text-[#0C121D] font-medium' : 'text-[#F8FAFC]'}`}
                style={{ fontSize: `${resolvedFontSize}px` }}
              >
                {entry.translated}
              </p>
              {settings.showOriginal && entry.original && (
                <p className={`mt-1 truncate text-[11px] ${isFrosted ? 'text-[#334155]' : 'text-[#94A3B8]'}`}>
                  {entry.original}
                </p>
              )}
              {settings.showNote && entry.note && (
                <p className={`mt-0.5 truncate text-[11px] ${isFrosted ? 'text-[#0E5A9C]' : 'text-[#7FC9F5]/85'}`}>
                  {entry.note}
                </p>
              )}
            </div>
          ) : (
            <p className={`text-xs ${isFrosted ? 'text-[#475569]' : 'text-[#94A3B8]'}`}>
              Aguardando fala abaixo do nome...
            </p>
          )}
        </>
      ) : (
        <>
          {/* Standard metadata header */}
          <div className="mb-2 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              {settings.showSpeaker && (
                <span
                  className={`truncate font-semibold tracking-wide ${
                    isFrosted ? 'text-[#0C4A7E]' : ''
                  }`}
                  style={isFrosted ? undefined : { color: settings.accentColor }}
                >
                  {entry?.speaker || (isLoading ? 'Traduzindo...' : 'Narração')}
                </span>
              )}
              {!settings.compactHeader && entry && (
                <span
                  className={`hidden truncate sm:inline ${
                    isFrosted ? 'text-[#475569]' : 'text-[#94A3B8]'
                  }`}
                >
                  {entry.detectedLanguage ? `${entry.detectedLanguage}` : ''}
                  {entry.isDemo ? ' · Exemplo' : ''}
                  {entry.latencyMs ? ` · ${(entry.latencyMs / 1000).toFixed(1)}s` : ''}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {(onPrevLine || onNextLine) && (canGoPrev || canGoNext) && (
                <div
                  className={`mr-1 flex items-center gap-0.5 border-r pr-1.5 ${
                    isFrosted ? 'border-slate-900/15' : 'border-white/[0.1]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={onPrevLine}
                    disabled={!canGoPrev}
                    aria-label="Fala anterior"
                    className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:opacity-30 disabled:hover:bg-transparent ${
                      isFrosted
                        ? 'text-[#334155] hover:bg-slate-900/10 hover:text-[#0C121D]'
                        : 'text-[#94A3B8] hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onNextLine}
                    disabled={!canGoNext}
                    aria-label="Próxima fala"
                    className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:opacity-30 disabled:hover:bg-transparent ${
                      isFrosted
                        ? 'text-[#334155] hover:bg-slate-900/10 hover:text-[#0C121D]'
                        : 'text-[#94A3B8] hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
              {entry?.translated && (
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label="Copiar tradução"
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#4FA3E3] ${
                    isFrosted
                      ? 'text-[#334155] hover:bg-slate-900/10 hover:text-[#0C121D]'
                      : 'text-[#94A3B8] hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  {copied ? (
                    <Check
                      className={`h-3.5 w-3.5 ${isFrosted ? 'text-[#0C4A7E]' : 'text-[#7FC9F5]'}`}
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  aria-label={isFullscreen ? 'Sair do modo leitura' : 'Abrir em modo leitura'}
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#4FA3E3] ${
                    isFrosted
                      ? 'text-[#334155] hover:bg-slate-900/10 hover:text-[#0C121D]'
                      : 'text-[#94A3B8] hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Main content area */}
          {error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 py-1">
              <p className="text-sm text-amber-200">{error}</p>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-md border border-white/[0.14] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.08]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Tentar novamente
                </button>
              )}
            </div>
          ) : isLoading ? (
            <div className="space-y-2 py-1" aria-busy="true">
              <div
                className={`h-4 w-5/6 animate-pulse rounded ${
                  isFrosted ? 'bg-slate-900/15' : 'bg-white/[0.12]'
                }`}
              />
              <div
                className={`h-4 w-2/3 animate-pulse rounded ${
                  isFrosted ? 'bg-slate-900/10' : 'bg-white/[0.08]'
                }`}
              />
            </div>
          ) : entry?.translated ? (
            <div>
              <p
                className={`${fontClass} whitespace-pre-line leading-[1.46] tracking-[0.005em] ${isFrosted ? 'text-[#0C121D] font-medium' : 'text-[#F8FAFC]'}`}
                style={{ fontSize: `${resolvedFontSize}px` }}
              >
                {entry.translated}
              </p>

              {settings.showOriginal && entry.original && (
                <p className={`mt-2.5 whitespace-pre-line border-t pt-2 text-[13px] leading-relaxed ${isFrosted ? 'border-slate-900/15 text-[#334155]' : 'border-white/[0.08] text-[#A3B3C6]'}`}>
                  {entry.original}
                </p>
              )}

              {settings.showNote && entry.note && (
                <p className={`mt-1.5 text-xs leading-relaxed ${isFrosted ? 'text-[#0E5A9C]' : 'text-[#7FC9F5]/85'}`}>
                  Nota: {entry.note}
                </p>
              )}
            </div>
          ) : (
            <p className={`py-1 text-sm ${isFrosted ? 'text-[#475569]' : 'text-[#94A3B8]'}`}>
              Nenhuma fala traduzida ainda. Compartilhe a tela, envie um print ou clique em Traduzir Cena.
            </p>
          )}
        </>
      )}
    </div>
  );
};
