import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Monitor,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { GlossaryEntry, TranslatorPreferences } from '../types/translator';
import { buildPythonOverlayScript } from '../utils/companionScript';

interface PlatformsViewProps {
  preferences: TranslatorPreferences;
  glossary: GlossaryEntry[];
  onOpenFloatingOverlay: () => void;
}

export const PlatformsView: React.FC<PlatformsViewProps> = ({
  preferences,
  glossary,
  onOpenFloatingOverlay,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const installCmd = 'pip install mss pillow requests keyboard';

  const handleDownloadPythonScript = () => {
    const appUrl =
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const content = buildPythonOverlayScript({
      sourceLang: preferences.sourceLang,
      targetLang: preferences.targetLang,
      tone: preferences.tone,
      honorifics: preferences.honorifics,
      appUrl,
      glossary,
    });
    const blob = new Blob([content], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hibilente_overlay.py';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(installCmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-6 pb-24 sm:px-6 md:pb-12">
      <div className="border-b border-white/[0.08] pb-5">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#EDF2F7]">
          Instalar e Usar em Todas as Plataformas
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#94A3B8]">
          Não é possível empacotar um arquivo APK nativo diretamente pelo navegador, então o HibiLente foi construído como um app instalável (PWA) para celular e computador — acompanhado de um script Python com janela sempre-no-topo para jogar em tela cheia/sem bordas no PC.
        </p>
      </div>

      {/* Primary actions row */}
      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#141B24]/80 p-6">
          <div>
            <div className="flex items-center gap-2 text-[#7FC9F5]">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs font-medium">App Instalável (Android, iOS e Desktop)</span>
            </div>
            <h2 className="font-display mt-3 text-lg font-semibold text-[#EDF2F7]">
              Adicionar à tela inicial como app
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
              Abre sem barra do navegador, mantém seu glossário e histórico salvos localmente e funciona em tela dividida no Android ou lado a lado no iPad, Windows, macOS e Linux.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {isInstalled ? (
              <span className="text-xs font-medium text-[#7FC9F5]">
                HibiLente já está instalado neste dispositivo.
              </span>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={install}
                className="flex min-h-[42px] items-center gap-2 rounded-lg bg-[#4FA3E3] px-4 py-2 text-xs font-semibold text-[#08121E] transition-colors hover:bg-[#6BB5EA]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Instalar App
              </button>
            ) : isIOS ? (
              <button
                type="button"
                onClick={() => setShowIOSGuide((prev) => !prev)}
                className="flex min-h-[42px] items-center gap-2 rounded-lg bg-[#4FA3E3] px-4 py-2 text-xs font-semibold text-[#08121E] transition-colors hover:bg-[#6BB5EA]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Como instalar no iPhone / iPad
              </button>
            ) : (
              <p className="text-xs text-[#CBD5E1]">
                No Chrome ou Edge, clique no ícone de instalação na barra de endereço (ou no menu → Instalar HibiLente).
              </p>
            )}
          </div>

          {showIOSGuide && (
            <div className="mt-4 border-t border-white/[0.08] pt-3 text-xs leading-relaxed text-[#CBD5E1]">
              1. Toque no botão <strong className="text-white">Compartilhar</strong> no Safari.
              <br />
              2. Role até <strong className="text-white">Adicionar à Tela de Início</strong>.
              <br />
              3. Confirme em <strong className="text-white">Adicionar</strong>.
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#141B24]/80 p-6">
          <div>
            <div className="flex items-center gap-2 text-[#7FC9F5]">
              <Terminal className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs font-medium">Script Desktop (Windows, macOS, Linux)</span>
            </div>
            <h2 className="font-display mt-3 text-lg font-semibold text-[#EDF2F7]">
              Encaixe exato com cliques livres no PC
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
              O script inclui seu glossário atual, modo <strong className="text-[#CBD5E1]">Sem Caixa</strong> (texto flutuante contornado sem retângulo preto no Windows), anti-captura (não lê a si mesmo) e cliques livres (<strong className="text-[#CBD5E1]">F10</strong>). Atalhos: <strong className="text-[#CBD5E1]">F8</strong> traduzir, <strong className="text-[#CBD5E1]">F9</strong> automático, <strong className="text-[#CBD5E1]">F11</strong> sem caixa. Já a remoção pixel a pixel do texto original preservando a arte funciona direto no Estúdio web (prints, exemplos e captura).
            </p>
          </div>

          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#0D1117] px-3 py-2">
              <code className="truncate font-mono text-xs text-[#CBD5E1]">
                {installCmd}
              </code>
              <button
                type="button"
                onClick={handleCopyCommand}
                aria-label="Copiar comando pip install"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[#94A3B8] hover:bg-white/[0.06] hover:text-white"
              >
                {copiedCmd ? (
                  <Check className="h-3.5 w-3.5 text-[#7FC9F5]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleDownloadPythonScript}
                className="flex min-h-[42px] items-center gap-2 rounded-lg bg-[#4FA3E3] px-4 py-2 text-xs font-semibold text-[#08121E] transition-colors hover:bg-[#6BB5EA]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Baixar hibilente_overlay.py
              </button>
              <button
                type="button"
                onClick={onOpenFloatingOverlay}
                className="flex min-h-[42px] items-center gap-2 rounded-lg border border-white/[0.12] px-4 py-2 text-xs font-medium text-[#EDF2F7] transition-colors hover:bg-white/[0.06]"
              >
                <Monitor className="h-4 w-4" aria-hidden="true" />
                Testar Janela Flutuante
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Platform playbooks */}
      <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-8 border-t border-white/[0.08] pt-8 sm:grid-cols-2">
        <div>
          <h3 className="font-display text-base font-semibold text-[#EDF2F7]">
            Windows (Steam / SubaHibi)
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
            Coloque o jogo em modo Janela, vá em <strong className="text-[#CBD5E1]">Estúdio → Tela</strong>, selecione a janela do jogo, ajuste a área de recorte para a caixa inferior e clique em <strong className="text-[#CBD5E1]">Janela Flutuante</strong> para ler sobre o jogo. Se preferir atalho global, use o script <code className="font-mono text-xs text-[#CBD5E1]">hibilente_overlay.py</code>.
          </p>
        </div>

        <div>
          <h3 className="font-display text-base font-semibold text-[#EDF2F7]">
            macOS e Linux (Wine / Proton / Steam Deck)
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
            No Chrome ou Edge, a captura de janela e a janela flutuante (Picture-in-Picture) funcionam direto pelo navegador. Em monitores externos ou no Steam Deck, abra o modo leitura em segundo plano ou rode o script Python com <code className="font-mono text-xs text-[#CBD5E1]">mss</code>.
          </p>
        </div>

        <div>
          <h3 className="font-display text-base font-semibold text-[#EDF2F7]">
            Android (App / Tela Dividida / Kirikiroid)
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
            Instale o HibiLente pelo menu do Chrome (<strong className="text-[#CBD5E1]">Adicionar à tela inicial</strong>). Ao jogar no celular, use em tela dividida ou janela pop-up — ou tire um print / use a aba <strong className="text-[#CBD5E1]">Câmera</strong> para traduzir a tela de outro aparelho em segundos.
          </p>
        </div>

        <div>
          <h3 className="font-display text-base font-semibold text-[#EDF2F7]">
            iPhone / iPad
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
            Adicione à tela inicial pelo Safari. No iPad use o Slide Over / Split View ao lado do jogo; no iPhone use a aba <strong className="text-[#CBD5E1]">Câmera</strong> ou envie capturas de tela direto da galeria.
          </p>
        </div>
      </div>
    </div>
  );
};
