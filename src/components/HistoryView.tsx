import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Search,
  Trash2,
} from 'lucide-react';
import type { TranslationEntry } from '../types/translator';
import {
  exportHistoryAsText,
  extractUniqueSpeakers,
  filterHistory,
} from '../utils/translation';

interface HistoryViewProps {
  history: TranslationEntry[];
  onLoadToOverlay: (entry: TranslationEntry) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  onLoadToOverlay,
  onDelete,
  onClearAll,
}) => {
  const [query, setQuery] = useState('');
  const [speaker, setSpeaker] = useState('todos');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  const speakers = useMemo(() => extractUniqueSpeakers(history), [history]);
  const filtered = useMemo(
    () => filterHistory(history, query, speaker),
    [history, query, speaker]
  );

  const handleCopy = async (entry: TranslationEntry) => {
    try {
      await navigator.clipboard.writeText(
        entry.speaker ? `${entry.speaker}: ${entry.translated}` : entry.translated
      );
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleExportTxt = () => {
    const content = exportHistoryAsText(filtered);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hibilente-historico.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(filtered, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hibilente-historico.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearClick = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
      clearTimerRef.current = window.setTimeout(() => {
        setConfirmClear(false);
        clearTimerRef.current = null;
      }, 3500);
      return;
    }
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    setConfirmClear(false);
    onClearAll();
  };

  return (
    <div className="mx-auto max-w-[1040px] px-4 py-6 pb-24 sm:px-6 md:pb-12">
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#EDF2F7]">
            Histórico de Falas
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Revise diálogos anteriores, copie trechos ou exporte sua sessão em TXT ou JSON.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportTxt}
            className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#141B24] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:bg-[#1E2733] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Exportar TXT
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportJson}
            className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#141B24] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:bg-[#1E2733] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            JSON
          </button>
          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleClearClick}
            className={`flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
              confirmClear
                ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                : 'border-white/[0.12] bg-[#141B24] text-[#CBD5E1] hover:text-rose-300'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {confirmClear ? 'Confirmar limpeza' : 'Limpar tudo'}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Buscar no histórico"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar diálogo original ou tradução..."
            className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#141B24] pl-9 pr-3 text-xs text-[#EDF2F7] placeholder:text-[#64748B] focus:border-[#4FA3E3] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="history-speaker" className="text-xs text-[#94A3B8]">
            Personagem
          </label>
          <select
            id="history-speaker"
            value={speaker}
            onChange={(e) => setSpeaker(e.target.value)}
            className="h-9 rounded-lg border border-white/[0.1] bg-[#141B24] px-2.5 text-xs text-[#EDF2F7] focus:border-[#4FA3E3] focus:outline-none"
          >
            <option value="todos">Todos</option>
            {speakers.map((sp) => (
              <option key={sp} value={sp}>
                {sp}
              </option>
            ))}
          </select>
          <span className="font-mono text-xs tabular-nums text-[#64748B]">
            {filtered.length} linha(s)
          </span>
        </div>
      </div>

      {/* Log list */}
      <div className="mt-6 divide-y divide-white/[0.07] border-t border-white/[0.07]">
        {filtered.length === 0 ? (
          <div className="py-14 text-center">
            <p className="text-sm text-[#94A3B8]">
              {history.length === 0
                ? 'Nenhuma fala salva ainda. Suas traduções aparecerão aqui automaticamente.'
                : 'Nenhuma fala corresponde ao filtro atual.'}
            </p>
            {history.length > 0 && (query || speaker !== 'todos') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSpeaker('todos');
                }}
                className="mt-2.5 text-xs font-medium text-[#7FC9F5] underline underline-offset-2 hover:text-white"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          filtered.map((item) => (
            <article key={item.id} className="group py-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#94A3B8]">
                    <span className="font-semibold text-[#7FC9F5]">
                      {item.speaker || 'Narração'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{item.timestamp}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.detectedLanguage || 'Auto'}</span>
                    {item.isDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Exemplo</span>
                      </>
                    )}
                  </div>

                  <p className="font-vn-serif mt-2 text-base leading-relaxed text-[#F1F5F9]">
                    {item.translated}
                  </p>
                  {item.original && (
                    <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">
                      {item.original}
                    </p>
                  )}
                  {item.note && (
                    <p className="mt-1 text-xs text-[#7FC9F5]/80">Nota: {item.note}</p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onLoadToOverlay(item)}
                    aria-label="Mostrar esta fala na sobreposição"
                    className="flex h-8 w-8 items-center justify-center rounded-md text-[#94A3B8] transition-colors hover:bg-white/[0.06] hover:text-[#7FC9F5]"
                  >
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(item)}
                    aria-label="Copiar fala"
                    className="flex h-8 w-8 items-center justify-center rounded-md text-[#94A3B8] transition-colors hover:bg-white/[0.06] hover:text-white"
                  >
                    {copiedId === item.id ? (
                      <Check className="h-4 w-4 text-[#7FC9F5]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label="Excluir fala"
                    className="flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-white/[0.06] hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
};
