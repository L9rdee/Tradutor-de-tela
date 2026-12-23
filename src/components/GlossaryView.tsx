import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { GlossaryEntry } from '../types/translator';
import {
  SUBAHIBI_PRESET_GLOSSARY,
  filterGlossary,
  parseGlossaryJson,
  type GlossaryFilterCategory,
} from '../utils/glossary';

interface GlossaryViewProps {
  entries: GlossaryEntry[];
  onAddOrUpdate: (entry: Omit<GlossaryEntry, 'id'>) => void;
  onDelete: (id: string) => void;
  onImport: (entries: GlossaryEntry[]) => void;
  onResetPreset: () => void;
}

const PAGE_SIZE = 60;

const CATEGORY_LABELS: Record<GlossaryFilterCategory, string> = {
  todos: 'Todos',
  nao_traduzir: 'Não traduzir',
  personagem: 'Personagens',
  termo: 'Termos',
  expressao: 'Expressões',
};

const CATEGORY_ROW_LABELS: Record<GlossaryEntry['category'], string> = {
  personagem: 'Personagem',
  termo: 'Termo',
  expressao: 'Expressão',
};

export const GlossaryView: React.FC<GlossaryViewProps> = ({
  entries,
  onAddOrUpdate,
  onDelete,
  onImport,
  onResetPreset,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GlossaryFilterCategory>('todos');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const [newCategory, setNewCategory] = useState<GlossaryEntry['category']>('personagem');
  const [doNotTranslate, setDoNotTranslate] = useState(true);
  const [editingSource, setEditingSource] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lastDeleted, setLastDeleted] = useState<GlossaryEntry | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const targetInputRef = useRef<HTMLInputElement | null>(null);

  const lockedCount = useMemo(
    () => entries.filter((e) => e.doNotTranslate || e.category === 'personagem').length,
    [entries]
  );

  const filtered = useMemo(
    () => filterGlossary(entries, query, category),
    [entries, query, category]
  );

  const visibleEntries = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );

  const clearForm = () => {
    setSource('');
    setTarget('');
    setNote('');
    setNewCategory('personagem');
    setDoNotTranslate(true);
    setEditingSource(null);
  };

  const handleStartEdit = (item: GlossaryEntry) => {
    setSource(item.source);
    setTarget(item.target);
    setNote(item.note);
    setNewCategory(item.category);
    setDoNotTranslate(Boolean(item.doNotTranslate || item.category === 'personagem'));
    setEditingSource(item.source);
    setLastDeleted(null);
    setFeedback(`Editando "${item.target}" — altere os campos acima e salve.`);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    window.setTimeout(() => targetInputRef.current?.focus(), 180);
  };

  const handleDeleteRow = (item: GlossaryEntry) => {
    if (editingSource && editingSource.toLowerCase() === item.source.toLowerCase()) {
      clearForm();
    }
    setLastDeleted(item);
    setFeedback(`Termo "${item.target}" removido.`);
    onDelete(item.id);
  };

  const handleUndoDelete = () => {
    if (!lastDeleted) return;
    onAddOrUpdate({
      source: lastDeleted.source,
      target: lastDeleted.target,
      note: lastDeleted.note,
      category: lastDeleted.category,
      doNotTranslate: lastDeleted.doNotTranslate,
    });
    setFeedback(`Termo "${lastDeleted.target}" restaurado.`);
    setLastDeleted(null);
  };

  const handleCategoryChange = (next: GlossaryEntry['category']) => {
    setNewCategory(next);
    if (next === 'personagem') {
      setDoNotTranslate(true);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!source.trim() || !target.trim()) {
      setFeedback('Preencha o termo original e a tradução desejada.');
      return;
    }
    const wasEditing = Boolean(editingSource);
    const savedTarget = target.trim();
    onAddOrUpdate({
      source: source.trim(),
      target: savedTarget,
      note: note.trim(),
      category: newCategory,
      doNotTranslate,
    });
    clearForm();
    setFeedback(
      wasEditing
        ? `Termo "${savedTarget}" atualizado no dicionário.`
        : `Termo "${savedTarget}" salvo no dicionário.`
    );
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hibilente-dicionario-subahibi.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseGlossaryJson(text);
      onImport(parsed);
      setFeedback(`${parsed.length} termo(s) importado(s) com sucesso.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Falha ao ler JSON.');
    }
  };

  const handleFilterChange = (next: GlossaryFilterCategory) => {
    setCategory(next);
    setVisibleCount(PAGE_SIZE);
  };

  const handleQueryChange = (val: string) => {
    setQuery(val);
    setVisibleCount(PAGE_SIZE);
  };

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-6 pb-24 sm:px-6 md:pb-12">
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#EDF2F7]">
            Dicionário &amp; Glossário SubaHibi
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            {entries.length.toLocaleString('pt-BR')} termos em inglês/japonês ·{' '}
            {lockedCount.toLocaleString('pt-BR')} protegidos como{' '}
            <span className="text-[#CBD5E1]">não traduzir</span> (nomes da faixa superior e botões de interface da VN).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap lg:shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#141B24] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:bg-[#1E2733]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Importar JSON
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#141B24] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:bg-[#1E2733]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Exportar JSON
          </button>
          <button
            type="button"
            onClick={() => {
              onResetPreset();
              setVisibleCount(PAGE_SIZE);
              setFeedback(
                `Dicionário SubaHibi restaurado (${SUBAHIBI_PRESET_GLOSSARY.length.toLocaleString('pt-BR')} termos).`
              );
            }}
            className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#141B24] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:bg-[#1E2733]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Restaurar SubaHibi
          </button>
        </div>
      </div>

      {/* Add / Edit form */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="mt-6 space-y-3 border-b border-white/[0.08] pb-6"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-3">
            <label htmlFor="glossary-source" className="mb-1 block text-xs text-[#94A3B8]">
              Original (EN/JP)
            </label>
            <input
              id="glossary-source"
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="Ex.: Minakami Yuki"
              className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#141B24] px-3 text-sm text-[#EDF2F7] placeholder:text-[#64748B] focus:border-[#4FA3E3] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="glossary-target" className="mb-1 block text-xs text-[#94A3B8]">
              Manter ou traduzir como
            </label>
            <input
              ref={targetInputRef}
              id="glossary-target"
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="Ex.: Minakami Yuki"
              className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#141B24] px-3 text-sm text-[#EDF2F7] placeholder:text-[#64748B] focus:border-[#4FA3E3] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="glossary-cat" className="mb-1 block text-xs text-[#94A3B8]">
              Tipo
            </label>
            <select
              id="glossary-cat"
              value={newCategory}
              onChange={(e) => handleCategoryChange(e.target.value as GlossaryEntry['category'])}
              className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#141B24] px-2.5 text-sm text-[#EDF2F7] focus:border-[#4FA3E3] focus:outline-none"
            >
              <option value="personagem">Personagem</option>
              <option value="termo">Termo</option>
              <option value="expressao">Expressão</option>
            </select>
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="glossary-note" className="mb-1 block text-xs text-[#94A3B8]">
              Nota (opcional)
            </label>
            <input
              id="glossary-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contexto breve ou motivo para manter original"
              className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#141B24] px-3 text-sm text-[#EDF2F7] placeholder:text-[#64748B] focus:border-[#4FA3E3] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#CBD5E1]">
            <input
              type="checkbox"
              checked={doNotTranslate}
              onChange={(e) => setDoNotTranslate(e.target.checked)}
              className="h-4 w-4 accent-[#4FA3E3]"
            />
            <span>
              Não traduzir (proteger nome próprio na faixa superior ou rótulo de interface da VN)
            </span>
          </label>

          <div className="flex items-center gap-2">
            {editingSource && (
              <button
                type="button"
                onClick={clearForm}
                className="h-9 shrink-0 rounded-lg border border-white/[0.12] px-3.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-white/[0.06]"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              className="flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#4FA3E3] px-4 text-xs font-semibold text-[#08121E] transition-colors hover:bg-[#6BB5EA]"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{editingSource ? 'Salvar alterações' : 'Adicionar termo'}</span>
            </button>
          </div>
        </div>
      </form>

      {feedback && (
        <div role="status" className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#7FC9F5]">
          <span>{feedback}</span>
          {lastDeleted && (
            <button
              type="button"
              onClick={handleUndoDelete}
              className="font-semibold underline underline-offset-2 hover:text-white"
            >
              Desfazer
            </button>
          )}
        </div>
      )}

      {/* Search & Filter */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Buscar no dicionário"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="Buscar palavra, nome ou termo..."
            className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#141B24] pl-9 pr-3 text-xs text-[#EDF2F7] placeholder:text-[#64748B] focus:border-[#4FA3E3] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {(['todos', 'nao_traduzir', 'personagem', 'termo', 'expressao'] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleFilterChange(cat)}
                className={`border-b pb-1 whitespace-nowrap transition-colors ${
                  category === cat
                    ? 'border-[#4FA3E3] font-medium text-[#EDF2F7]'
                    : 'border-transparent text-[#94A3B8] hover:text-[#EDF2F7]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            )
          )}
          <span className="font-mono tabular-nums text-[#64748B]">
            · {filtered.length.toLocaleString('pt-BR')}
          </span>
        </div>
      </div>

      {/* Table / Rows */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-white/[0.08]">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] bg-[#141B24] text-xs font-medium text-[#94A3B8]">
              <th className="px-4 py-3">Original</th>
              <th className="px-4 py-3">Saída / Regra</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Nota</th>
              <th className="w-[100px] px-4 py-3 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {visibleEntries.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-sm text-[#94A3B8]">
                  <p>Nenhum termo encontrado para o filtro atual.</p>
                  {(query || category !== 'todos') && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setCategory('todos');
                        setVisibleCount(PAGE_SIZE);
                      }}
                      className="mt-2.5 text-xs font-medium text-[#7FC9F5] underline underline-offset-2 hover:text-white"
                    >
                      Limpar filtros
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              visibleEntries.map((item) => {
                const locked = Boolean(item.doNotTranslate || item.category === 'personagem');
                return (
                  <tr key={item.id} className="transition-colors hover:bg-white/[0.025]">
                    <td className="px-4 py-2.5 font-medium text-[#EDF2F7]">{item.source}</td>
                    <td className="px-4 py-2.5 text-[#7FC9F5]">
                      <span className="inline-flex items-center gap-1.5">
                        {locked && (
                          <Lock
                            className="h-3 w-3 shrink-0 text-[#94A3B8]"
                            aria-label="Não traduzir"
                          />
                        )}
                        <span>{item.target}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#94A3B8]">
                      {CATEGORY_ROW_LABELS[item.category]}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#94A3B8]">
                      {item.note || (locked ? 'Manter original' : '—')}
                    </td>
                    <td className="w-[100px] px-4 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        aria-label={`Editar ${item.target}`}
                        className="mr-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-[#94A3B8] transition-colors hover:bg-white/[0.06] hover:text-[#7FC9F5]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(item)}
                        aria-label={`Remover ${item.target}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-white/[0.06] hover:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination bar */}
      {filtered.length > PAGE_SIZE && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#94A3B8]">
          <span className="font-mono tabular-nums">
            Mostrando {visibleEntries.length.toLocaleString('pt-BR')} de{' '}
            {filtered.length.toLocaleString('pt-BR')} termos
          </span>
          {visibleEntries.length < filtered.length && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="min-h-[36px] rounded-lg border border-white/[0.12] bg-[#141B24] px-3.5 py-1.5 text-xs font-medium text-[#EDF2F7] hover:bg-[#1E2733]"
              >
                Mostrar mais {Math.min(PAGE_SIZE, filtered.length - visibleEntries.length)}
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(filtered.length)}
                className="min-h-[36px] px-2 text-xs text-[#94A3B8] hover:text-[#7FC9F5]"
              >
                Ver todos
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
