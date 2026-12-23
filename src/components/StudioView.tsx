import React, { useRef } from 'react';
import {
  BookImage,
  Camera,
  Crop,
  Eye,
  EyeOff,
  ImagePlus,
  Languages,
  Monitor,
  Pause,
  Play,
  Square,
  Type,
  Upload,
} from 'lucide-react';
import type {
  CropRegion,
  DemoScene,
  OverlayFont,
  OverlayPosition,
  OverlaySettings,
  OverlayStyleMode,
  SourceMode,
  TranslationEntry,
  TranslatorPreferences,
} from '../types/translator';
import { REGION_PRESETS } from '../utils/frameDiff';
import { StageViewer } from './StageViewer';
import { OverlayBox } from './OverlayBox';

interface StudioViewProps {
  sourceMode: SourceMode;
  onSelectSourceMode: (mode: SourceMode) => void;
  demoScenes: DemoScene[];
  activeDemoId: string;
  onSelectDemo: (id: string) => void;
  uploadedImageUrl: string | null;
  onImageFile: (file: File) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  hasLiveStream: boolean;
  onStartScreenCapture: () => void;
  onStartCameraCapture: () => void;
  onStopStream: () => void;
  cropRegion: CropRegion;
  onCropChange: (region: CropRegion) => void;
  isCropEditing: boolean;
  onToggleCropEditing: (editing: boolean) => void;
  autoMode: boolean;
  onToggleAutoMode: () => void;
  lastDiffPercent: number;
  currentEntry: TranslationEntry | null;
  isTranslating: boolean;
  error: string | null;
  smartNotice?: string | null;
  onTranslateNow: () => void;
  textInput: string;
  onTextInputChange: (val: string) => void;
  overlaySettings: OverlaySettings;
  onOverlaySettingsChange: (patch: Partial<OverlaySettings>) => void;
  onResetOverlaySettings: () => void;
  preferences: TranslatorPreferences;
  onPreferencesChange: (patch: Partial<TranslatorPreferences>) => void;
  onOpenReader: () => void;
  canGoPrev: boolean;
  canGoNext: boolean;
  onPrevLine: () => void;
  onNextLine: () => void;
  showOriginalPreview: boolean;
  onToggleOriginalPreview: () => void;
}

const SOURCE_OPTIONS: Array<{
  id: SourceMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'demo', label: 'Exemplo', icon: BookImage },
  { id: 'screen', label: 'Tela', icon: Monitor },
  { id: 'camera', label: 'Câmera', icon: Camera },
  { id: 'image', label: 'Imagem', icon: ImagePlus },
  { id: 'text', label: 'Texto', icon: Type },
];

export const StudioView: React.FC<StudioViewProps> = ({
  sourceMode,
  onSelectSourceMode,
  demoScenes,
  activeDemoId,
  onSelectDemo,
  uploadedImageUrl,
  onImageFile,
  videoRef,
  hasLiveStream,
  onStartScreenCapture,
  onStartCameraCapture,
  onStopStream,
  cropRegion,
  onCropChange,
  isCropEditing,
  onToggleCropEditing,
  autoMode,
  onToggleAutoMode,
  lastDiffPercent,
  currentEntry,
  isTranslating,
  error,
  smartNotice,
  onTranslateNow,
  textInput,
  onTextInputChange,
  overlaySettings,
  onOverlaySettingsChange,
  onResetOverlaySettings,
  preferences,
  onPreferencesChange,
  onOpenReader,
  canGoPrev,
  canGoNext,
  onPrevLine,
  onNextLine,
  showOriginalPreview,
  onToggleOriginalPreview,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeDemo = demoScenes.find((s) => s.id === activeDemoId) || demoScenes[0];
  const stageImageUrl = sourceMode === 'demo' ? activeDemo.imageUrl : uploadedImageUrl;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImageFile(file);
    }
    e.target.value = '';
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-4 pb-24 sm:px-6 sm:py-5 md:pb-8">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_316px] xl:gap-8">
        {/* Primary stage column */}
        <section className="min-w-0 space-y-3.5">
          {/* Source bar + scene switcher */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Fonte de captura"
              className="inline-flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-[#141B24] p-1 border border-white/[0.08]"
            >
              {SOURCE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = sourceMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => onSelectSourceMode(opt.id)}
                    className={`flex min-h-[36px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#4FA3E3] ${
                      active
                        ? 'bg-[#222E3D] text-[#EDF2F7]'
                        : 'text-[#94A3B8] hover:text-[#EDF2F7]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {sourceMode === 'demo' && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                {demoScenes.map((scene) => {
                  const selected = scene.id === activeDemoId;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => onSelectDemo(scene.id)}
                      className={`whitespace-nowrap shrink-0 border-b pb-1 transition-colors ${
                        selected
                          ? 'border-[#4FA3E3] font-medium text-[#EDF2F7]'
                          : 'border-transparent text-[#94A3B8] hover:text-[#EDF2F7]'
                      }`}
                    >
                      {scene.title}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Stage or Direct Text workspace */}
          {sourceMode === 'text' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/[0.1] bg-[#141B24] p-4 sm:p-5">
                <label
                  htmlFor="direct-vn-text"
                  className="mb-2 block text-xs font-medium text-[#CBD5E1]"
                >
                  Cole a fala original (ideal para uso com Textractor, LunaTranslator ou área de transferência)
                </label>
                <textarea
                  id="direct-vn-text"
                  rows={5}
                  value={textInput}
                  onChange={(e) => onTextInputChange(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      onTranslateNow();
                    }
                  }}
                  placeholder="Ex.: 「ねえ、空の向こうに本当に世界が終わる場所なんてあるのかな。」"
                  className="w-full resize-y rounded-lg border border-white/[0.1] bg-[#0D1117] px-3.5 py-3 text-sm leading-relaxed text-[#EDF2F7] placeholder:text-[#64748B] focus:border-[#4FA3E3] focus:outline-none"
                />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#94A3B8]">
                  <span>Atalho: Ctrl + Enter para traduzir · Alt+R leitura</span>
                  <button
                    type="button"
                    onClick={onTranslateNow}
                    disabled={isTranslating || !textInput.trim()}
                    className="min-h-[40px] rounded-lg bg-[#4FA3E3] px-5 py-2 text-xs font-semibold text-[#08121E] transition-colors hover:bg-[#6BB5EA] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {isTranslating ? 'Traduzindo...' : 'Traduzir Texto'}
                  </button>
                </div>
              </div>

              <OverlayBox
                entry={currentEntry}
                settings={{
                  ...overlaySettings,
                  styleMode: overlaySettings.styleMode === 'seamless' ? 'box' : overlaySettings.styleMode,
                }}
                isLoading={isTranslating}
                error={error}
                onRetry={onTranslateNow}
                onToggleFullscreen={onOpenReader}
                variant="standalone"
                canGoPrev={canGoPrev}
                canGoNext={canGoNext}
                onPrevLine={onPrevLine}
                onNextLine={onNextLine}
              />
            </div>
          ) : (
            <StageViewer
              sourceMode={sourceMode}
              imageUrl={stageImageUrl}
              videoRef={videoRef}
              cropRegion={cropRegion}
              onCropChange={onCropChange}
              isCropEditing={isCropEditing}
              onToggleCropEditing={onToggleCropEditing}
              currentEntry={currentEntry}
              overlaySettings={overlaySettings}
              isTranslating={isTranslating}
              error={error}
              smartNotice={smartNotice}
              onRetry={onTranslateNow}
              onOpenReader={onOpenReader}
              hasLiveStream={hasLiveStream}
              onImageFile={onImageFile}
              canGoPrev={canGoPrev}
              canGoNext={canGoNext}
              onPrevLine={onPrevLine}
              onNextLine={onNextLine}
              showOriginalPreview={showOriginalPreview}
            />
          )}

          {/* Action toolbar below stage */}
          {sourceMode !== 'text' && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
              <div className="flex flex-wrap items-center gap-2.5">
                {sourceMode === 'screen' && !hasLiveStream && (
                  <button
                    type="button"
                    onClick={onStartScreenCapture}
                    className="flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#4FA3E3] px-4 py-2 text-xs font-semibold text-[#08121E] transition-colors hover:bg-[#6BB5EA]"
                  >
                    <Monitor className="h-4 w-4" aria-hidden="true" />
                    Compartilhar Tela
                  </button>
                )}

                {sourceMode === 'camera' && !hasLiveStream && (
                  <button
                    type="button"
                    onClick={onStartCameraCapture}
                    className="flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#4FA3E3] px-4 py-2 text-xs font-semibold text-[#08121E] transition-colors hover:bg-[#6BB5EA]"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    Ativar Câmera
                  </button>
                )}

                {sourceMode === 'image' && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg border border-white/[0.14] bg-[#141B24] px-4 py-2 text-xs font-medium text-[#EDF2F7] transition-colors hover:bg-[#1E2733]"
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      Escolher Print
                    </button>
                  </>
                )}

                {((sourceMode !== 'screen' && sourceMode !== 'camera') || hasLiveStream) && (
                  <button
                    type="button"
                    onClick={onTranslateNow}
                    disabled={isTranslating || (sourceMode === 'image' && !uploadedImageUrl)}
                    className="flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#4FA3E3] px-4 py-2 text-xs font-semibold text-[#08121E] transition-colors hover:bg-[#6BB5EA] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Languages className="h-4 w-4" aria-hidden="true" />
                    {isTranslating ? 'Traduzindo...' : 'Traduzir Cena'}
                  </button>
                )}

                {hasLiveStream && (sourceMode === 'screen' || sourceMode === 'camera') && (
                  <>
                    <button
                      type="button"
                      onClick={onToggleAutoMode}
                      className={`flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                        autoMode
                          ? 'border-[#4FA3E3]/60 bg-[#4FA3E3]/15 text-[#7FC9F5]'
                          : 'border-white/[0.12] bg-[#141B24] text-[#CBD5E1] hover:bg-[#1E2733]'
                      }`}
                    >
                      {autoMode ? (
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{autoMode ? 'Pausar Auto' : 'Auto Tempo Real'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={onStopStream}
                      aria-label="Parar captura"
                      className="flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#141B24] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-[#1E2733]"
                    >
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Parar</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => onToggleCropEditing(!isCropEditing)}
                  className={`flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                    isCropEditing
                      ? 'border-[#4FA3E3] bg-[#4FA3E3]/15 text-[#7FC9F5]'
                      : 'border-white/[0.12] bg-[#141B24] text-[#CBD5E1] hover:bg-[#1E2733]'
                  }`}
                >
                  <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isCropEditing ? 'Editando Área' : 'Ajustar Área'}</span>
                </button>

                {currentEntry?.translated && (sourceMode === 'demo' || uploadedImageUrl || hasLiveStream) && (
                  <button
                    type="button"
                    aria-pressed={showOriginalPreview}
                    onClick={onToggleOriginalPreview}
                    className={`hidden sm:flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      showOriginalPreview
                        ? 'border-[#4FA3E3] bg-[#4FA3E3]/15 text-[#7FC9F5]'
                        : 'border-white/[0.12] bg-[#141B24] text-[#CBD5E1] hover:bg-[#1E2733]'
                    }`}
                  >
                    {showOriginalPreview ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{showOriginalPreview ? 'Ver Traduzido' : 'Ver Original'}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                {hasLiveStream && (
                  <span className="font-mono tabular-nums">
                    Δ {lastDiffPercent.toFixed(1)}%
                  </span>
                )}
                {sourceMode === 'demo' && (
                  <span>
                    {activeDemo.chapterLabel}
                    <span className="hidden sm:inline"> · Ctrl+V cola um print</span>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Region presets row */}
          {sourceMode !== 'text' && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="text-[#94A3B8]">Recorte rápido:</span>
                {REGION_PRESETS.map((preset) => {
                  const isActive =
                    Math.abs(cropRegion.x - preset.region.x) < 0.01 &&
                    Math.abs(cropRegion.y - preset.region.y) < 0.01 &&
                    Math.abs(cropRegion.width - preset.region.width) < 0.01 &&
                    Math.abs(cropRegion.height - preset.region.height) < 0.01;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onCropChange(preset.region);
                        if (sourceMode === 'demo') return;
                        onToggleCropEditing(true);
                      }}
                      className={`whitespace-nowrap border-b pb-0.5 transition-colors ${
                        isActive
                          ? 'border-[#4FA3E3] font-medium text-[#7FC9F5]'
                          : 'border-transparent text-[#CBD5E1] hover:text-[#7FC9F5]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <span className="hidden text-[11px] text-[#64748B] xl:inline whitespace-nowrap">
                Alt+T traduzir · Alt+O original · Alt+A auto · Alt+R leitura
              </span>
            </div>
          )}
        </section>

        {/* Right Controls Inspector (single-level, hairline dividers, no nested cards) */}
        <aside className="space-y-4 rounded-xl border border-white/[0.08] bg-[#141B24]/70 p-4 sm:p-5">
          {/* Overlay Appearance */}
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display whitespace-nowrap text-sm font-semibold text-[#EDF2F7]">
                Aparência da Sobreposição
              </h2>
              <button
                type="button"
                aria-label="Restaurar aparência padrão"
                onClick={onResetOverlaySettings}
                className="whitespace-nowrap shrink-0 text-[11px] font-medium text-[#94A3B8] transition-colors hover:text-[#7FC9F5]"
              >
                Padrão
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#CBD5E1]">Estilo da sobreposição</span>
                {overlaySettings.styleMode === 'seamless' && (
                  <span className="text-[11px] text-[#7FC9F5]">Arte intacta</span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0D1117] p-1 border border-white/[0.06]">
                {([
                  { id: 'seamless', label: 'Sem caixa' },
                  { id: 'frosted', label: 'Vidro' },
                  { id: 'box', label: 'Escuro' },
                ] as Array<{ id: OverlayStyleMode; label: string }>).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={overlaySettings.styleMode === mode.id}
                    onClick={() => onOverlaySettingsChange({ styleMode: mode.id })}
                    className={`min-h-[34px] rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      overlaySettings.styleMode === mode.id
                        ? 'bg-[#222E3D] text-[#EDF2F7]'
                        : 'text-[#94A3B8] hover:text-[#EDF2F7]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`space-y-1.5 ${overlaySettings.styleMode === 'seamless' ? 'opacity-45' : ''}`}>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-opacity" className="text-[#CBD5E1]">
                  Opacidade
                </label>
                <span className="font-mono tabular-nums text-[#94A3B8]">
                  {Math.round(overlaySettings.opacity * 100)}%
                </span>
              </div>
              <input
                id="slider-opacity"
                type="range"
                min={0.35}
                max={0.96}
                step={0.01}
                disabled={overlaySettings.styleMode === 'seamless'}
                value={overlaySettings.opacity}
                onChange={(e) =>
                  onOverlaySettingsChange({ opacity: parseFloat(e.target.value) })
                }
                className="hibi-slider w-full disabled:cursor-not-allowed"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-fontsize" className="text-[#CBD5E1]">
                  Tamanho da fonte
                </label>
                <span className="font-mono tabular-nums text-[#94A3B8]">
                  {overlaySettings.fontSize}px
                </span>
              </div>
              <input
                id="slider-fontsize"
                type="range"
                min={14}
                max={28}
                step={1}
                value={overlaySettings.fontSize}
                onChange={(e) =>
                  onOverlaySettingsChange({ fontSize: parseInt(e.target.value, 10) })
                }
                className="hibi-slider w-full"
              />
            </div>

            <div className={`space-y-1.5 ${overlaySettings.styleMode === 'seamless' ? 'opacity-45' : ''}`}>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-blur" className="text-[#CBD5E1]">
                  Desfoque de fundo
                </label>
                <span className="font-mono tabular-nums text-[#94A3B8]">
                  {overlaySettings.blurPx}px
                </span>
              </div>
              <input
                id="slider-blur"
                type="range"
                min={0}
                max={20}
                step={1}
                disabled={overlaySettings.styleMode === 'seamless'}
                value={overlaySettings.blurPx}
                onChange={(e) =>
                  onOverlaySettingsChange({ blurPx: parseInt(e.target.value, 10) })
                }
                className="hibi-slider w-full disabled:cursor-not-allowed"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#CBD5E1]">Posição na tela</span>
                {overlaySettings.alignToCrop && (
                  <span className="text-[11px] text-[#7FC9F5]">Presa à área</span>
                )}
              </div>
              <div
                className={`grid grid-cols-3 gap-1 rounded-lg bg-[#0D1117] p-1 border border-white/[0.06] ${
                  overlaySettings.alignToCrop ? 'opacity-45' : ''
                }`}
              >
                {([
                  { id: 'bottom', label: 'Base' },
                  { id: 'center', label: 'Centro' },
                  { id: 'top', label: 'Topo' },
                ] as Array<{ id: OverlayPosition; label: string }>).map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    disabled={overlaySettings.alignToCrop}
                    onClick={() => onOverlaySettingsChange({ position: pos.id })}
                    className={`min-h-[34px] rounded-md text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                      overlaySettings.position === pos.id
                        ? 'bg-[#222E3D] text-[#EDF2F7]'
                        : 'text-[#94A3B8] hover:text-[#EDF2F7]'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs text-[#CBD5E1]">Tipografia</span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0D1117] p-1 border border-white/[0.06]">
                {([
                  { id: 'serif', label: 'Serifada' },
                  { id: 'sans', label: 'Sem Serifa' },
                ] as Array<{ id: OverlayFont; label: string }>).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onOverlaySettingsChange({ fontFamily: f.id })}
                    className={`min-h-[34px] rounded-md text-xs font-medium transition-colors ${
                      overlaySettings.fontFamily === f.id
                        ? 'bg-[#222E3D] text-[#EDF2F7]'
                        : 'text-[#94A3B8] hover:text-[#EDF2F7]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#CBD5E1]">
                <span>Auto-posicionar abaixo do nome</span>
                <input
                  type="checkbox"
                  checked={overlaySettings.smartBounds}
                  onChange={(e) =>
                    onOverlaySettingsChange({ smartBounds: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#4FA3E3]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#CBD5E1]">
                <span>Encaixar exatamente na área</span>
                <input
                  type="checkbox"
                  checked={overlaySettings.alignToCrop}
                  onChange={(e) =>
                    onOverlaySettingsChange({ alignToCrop: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#4FA3E3]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#CBD5E1]">
                <span>Mostrar texto original</span>
                <input
                  type="checkbox"
                  checked={overlaySettings.showOriginal}
                  onChange={(e) =>
                    onOverlaySettingsChange({ showOriginal: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#4FA3E3]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#CBD5E1]">
                <span>Mostrar nome do personagem</span>
                <input
                  type="checkbox"
                  checked={overlaySettings.showSpeaker}
                  onChange={(e) =>
                    onOverlaySettingsChange({ showSpeaker: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#4FA3E3]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#CBD5E1]">
                <span>Mostrar notas literárias</span>
                <input
                  type="checkbox"
                  checked={overlaySettings.showNote}
                  onChange={(e) =>
                    onOverlaySettingsChange({ showNote: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#4FA3E3]"
                />
              </label>
            </div>
          </div>

          {/* Translation Preferences */}
          <div className="space-y-4 border-t border-white/[0.08] pt-5">
            <h2 className="font-display text-sm font-semibold text-[#EDF2F7]">
              Tradução &amp; Leitura
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="select-source" className="mb-1 block text-xs text-[#94A3B8]">
                  Origem
                </label>
                <select
                  id="select-source"
                  value={preferences.sourceLang}
                  onChange={(e) => onPreferencesChange({ sourceLang: e.target.value })}
                  className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#0D1117] px-2.5 text-xs text-[#EDF2F7] focus:border-[#4FA3E3] focus:outline-none"
                >
                  <option value="Auto">Auto</option>
                  <option value="Japonês">Japonês</option>
                  <option value="Inglês">Inglês</option>
                  <option value="Chinês">Chinês</option>
                  <option value="Coreano">Coreano</option>
                </select>
              </div>
              <div>
                <label htmlFor="select-target" className="mb-1 block text-xs text-[#94A3B8]">
                  Destino
                </label>
                <select
                  id="select-target"
                  value={preferences.targetLang}
                  onChange={(e) => onPreferencesChange({ targetLang: e.target.value })}
                  className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#0D1117] px-2.5 text-xs text-[#EDF2F7] focus:border-[#4FA3E3] focus:outline-none"
                >
                  <option value="Português (BR)">Português (BR)</option>
                  <option value="Português (PT)">Português (PT)</option>
                  <option value="Inglês">Inglês</option>
                  <option value="Espanhol">Espanhol</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="select-tone" className="mb-1 block text-xs text-[#94A3B8]">
                  Tom
                </label>
                <select
                  id="select-tone"
                  value={preferences.tone}
                  onChange={(e) =>
                    onPreferencesChange({
                      tone: e.target.value as TranslatorPreferences['tone'],
                    })
                  }
                  className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#0D1117] px-2.5 text-xs text-[#EDF2F7] focus:border-[#4FA3E3] focus:outline-none"
                >
                  <option value="literario">Literário</option>
                  <option value="natural">Natural</option>
                  <option value="literal">Literal</option>
                </select>
              </div>
              <div>
                <label htmlFor="select-honorifics" className="mb-1 block text-xs text-[#94A3B8]">
                  Honoríficos
                </label>
                <select
                  id="select-honorifics"
                  value={preferences.honorifics}
                  onChange={(e) =>
                    onPreferencesChange({
                      honorifics: e.target.value as TranslatorPreferences['honorifics'],
                    })
                  }
                  className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#0D1117] px-2.5 text-xs text-[#EDF2F7] focus:border-[#4FA3E3] focus:outline-none"
                >
                  <option value="manter">Manter (-san)</option>
                  <option value="adaptar">Adaptar</option>
                  <option value="omitir">Omitir</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-diff" className="text-[#CBD5E1]">
                  Sensibilidade do Auto
                </label>
                <span className="font-mono tabular-nums text-[#94A3B8]">
                  {preferences.diffThreshold}%
                </span>
              </div>
              <input
                id="slider-diff"
                type="range"
                min={2}
                max={20}
                step={1}
                value={preferences.diffThreshold}
                onChange={(e) =>
                  onPreferencesChange({ diffThreshold: parseInt(e.target.value, 10) })
                }
                className="hibi-slider w-full"
              />
            </div>

            <div className="space-y-2.5">
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#CBD5E1]">
                <span>Esperar fala estabilizar e pular menus</span>
                <input
                  type="checkbox"
                  checked={preferences.smartAutoGate}
                  onChange={(e) =>
                    onPreferencesChange({ smartAutoGate: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#4FA3E3]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#CBD5E1]">
                <span>Usar contexto das falas anteriores</span>
                <input
                  type="checkbox"
                  checked={preferences.sendContext}
                  onChange={(e) =>
                    onPreferencesChange({ sendContext: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#4FA3E3]"
                />
              </label>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
