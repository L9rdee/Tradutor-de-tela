import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { OverlaySettings, TranslationEntry } from '../types/translator';
import { OverlayBox } from './OverlayBox';

interface ReaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  entry: TranslationEntry | null;
  settings: OverlaySettings;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  canGoPrev?: boolean;
  canGoNext?: boolean;
  onPrevLine?: () => void;
  onNextLine?: () => void;
}

export const ReaderModal: React.FC<ReaderModalProps> = ({
  isOpen,
  onClose,
  entry,
  settings,
  isLoading,
  error,
  onRetry,
  canGoPrev = false,
  canGoNext = false,
  onPrevLine,
  onNextLine,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && canGoPrev && onPrevLine) {
        e.preventDefault();
        onPrevLine();
      } else if (e.key === 'ArrowRight' && canGoNext && onNextLine) {
        e.preventDefault();
        onNextLine();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, canGoPrev, canGoNext, onPrevLine, onNextLine]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Modo leitura em tela cheia"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex flex-col justify-center bg-[#06090E]/96 p-5 backdrop-blur-md sm:p-10"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar modo leitura"
        className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.12] bg-[#141B24] text-[#CBD5E1] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-[#4FA3E3]"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>

      <div className="mx-auto w-full max-w-4xl">
        <OverlayBox
          entry={entry}
          settings={{
            ...settings,
            styleMode: settings.styleMode === 'seamless' ? 'box' : settings.styleMode,
            fontSize: Math.min(34, settings.fontSize + 6),
          }}
          isLoading={isLoading}
          error={error}
          onRetry={onRetry}
          onToggleFullscreen={onClose}
          isFullscreen
          variant="standalone"
          canGoPrev={canGoPrev}
          canGoNext={canGoNext}
          onPrevLine={onPrevLine}
          onNextLine={onNextLine}
        />
        <p className="mt-4 text-center text-xs text-[#64748B]">
          Pressione Esc para voltar ao estúdio · Setas ← → navegam no histórico
        </p>
      </div>
    </div>
  );
};
