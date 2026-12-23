import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_OVERLAY_SETTINGS,
  DEFAULT_PREFERENCES,
  DEMO_SCENES,
} from './data/demoScenes';
import type {
  AppTab,
  CropRegion,
  DialogueLineBox,
  GlossaryEntry,
  OverlaySettings,
  SourceMode,
  TextAlign,
  TextTone,
  TranslationEntry,
  TranslatorPreferences,
} from './types/translator';
import {
  DEFAULT_VN_REGION,
  computeTextAwareDiffPercent,
  evaluateAutoFrameStep,
  isSameDialogueText,
  projectSubRegionToStage,
  regionToPixelRect,
} from './utils/frameDiff';
import {
  SUBAHIBI_PRESET_GLOSSARY,
  formatGlossaryPayload,
  mergeGlossaryEntries,
} from './utils/glossary';
import {
  appendHistoryEntry,
  buildRecentContext,
  cleanSpeakerAndDialogue,
  formatTimeShort,
} from './utils/translation';
import { TopBar } from './components/TopBar';
import { StudioView } from './components/StudioView';
import { GlossaryView } from './components/GlossaryView';
import { HistoryView } from './components/HistoryView';
import { PlatformsView } from './components/PlatformsView';
import { ReaderModal } from './components/ReaderModal';
import { OfflineIndicator } from './components/OfflineIndicator';

const STORAGE_KEYS = {
  glossary: 'hibilente.glossary.v1',
  dictVersion: 'hibilente.dictVersion.v2',
  history: 'hibilente.history.v1',
  overlay: 'hibilente.overlay.v2',
  prefs: 'hibilente.prefs.v1',
  crop: 'hibilente.crop.v1',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function makeInitialDemoEntry(): TranslationEntry {
  const s = DEMO_SCENES[0];
  return {
    id: `demo-${s.id}`,
    timestamp: formatTimeShort(),
    speaker: s.speaker,
    original: s.original,
    translated: s.translated,
    note: s.note,
    detectedLanguage: s.detectedLanguage,
    sourceMode: 'demo',
    isDemo: true,
    screenType: s.screenType || 'dialogue',
    shouldTranslate: true,
    textBounds: s.textBounds,
    textTone: s.textTone,
    textAlign: s.textAlign,
    lines: s.lines,
    ignoredItems: s.ignoredItems,
  };
}

type DocumentPiPWindow = Window;

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('studio');
  const [sourceMode, setSourceMode] = useState<SourceMode>('demo');
  const [activeDemoId, setActiveDemoId] = useState<string>(DEMO_SCENES[0].id);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [textInput, setTextInput] = useState('');

  const [glossary, setGlossary] = useState<GlossaryEntry[]>(() => {
    const saved = readStorage<GlossaryEntry[] | null>(STORAGE_KEYS.glossary, null);
    let hasMigrated = false;
    try {
      hasMigrated = localStorage.getItem(STORAGE_KEYS.dictVersion) === '2';
    } catch {
      hasMigrated = false;
    }
    if (!saved || saved.length === 0) {
      return SUBAHIBI_PRESET_GLOSSARY;
    }
    if (!hasMigrated) {
      try {
        localStorage.setItem(STORAGE_KEYS.dictVersion, '2');
      } catch {
        // ignore quota errors
      }
      return mergeGlossaryEntries(SUBAHIBI_PRESET_GLOSSARY, saved);
    }
    return saved;
  });
  const [history, setHistory] = useState<TranslationEntry[]>(() =>
    readStorage(STORAGE_KEYS.history, [makeInitialDemoEntry()])
  );
  const [overlaySettings, setOverlaySettings] = useState<OverlaySettings>(() => ({
    ...DEFAULT_OVERLAY_SETTINGS,
    ...readStorage<Partial<OverlaySettings>>(STORAGE_KEYS.overlay, {}),
  }));
  const [preferences, setPreferences] = useState<TranslatorPreferences>(() => ({
    ...DEFAULT_PREFERENCES,
    ...readStorage<Partial<TranslatorPreferences>>(STORAGE_KEYS.prefs, {}),
  }));
  const [cropRegion, setCropRegion] = useState<CropRegion>(() =>
    readStorage(STORAGE_KEYS.crop, DEFAULT_VN_REGION)
  );

  const [currentEntry, setCurrentEntry] = useState<TranslationEntry | null>(
    () => makeInitialDemoEntry()
  );
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [smartNotice, setSmartNotice] = useState<string | null>(null);
  const [isCropEditing, setIsCropEditing] = useState(false);
  const [autoMode, setAutoMode] = useState(false);
  const [lastDiffPercent, setLastDiffPercent] = useState(0);
  const [hasLiveStream, setHasLiveStream] = useState(false);
  const [isReaderOpen, setIsReaderOpen] = useState(false);
  const [isFloatingOpen, setIsFloatingOpen] = useState(false);
  const [showOriginalPreview, setShowOriginalPreview] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pipWinRef = useRef<DocumentPiPWindow | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const pendingFrameRef = useRef<Uint8ClampedArray | null>(null);
  const pendingSinceRef = useRef<number>(0);
  const lastAutoTimeRef = useRef<number>(0);
  const busyRef = useRef<boolean>(false);
  const currentEntryRef = useRef<TranslationEntry | null>(currentEntry);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    currentEntryRef.current = currentEntry;
  }, [currentEntry]);

  // Keep localStorage synced
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.glossary, JSON.stringify(glossary));
      localStorage.setItem(STORAGE_KEYS.dictVersion, '2');
    } catch {
      // ignore quota errors
    }
  }, [glossary]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
    } catch {
      // ignore quota errors
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.overlay, JSON.stringify(overlaySettings));
    } catch {
      // ignore quota errors
    }
  }, [overlaySettings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(preferences));
    } catch {
      // ignore quota errors
    }
  }, [preferences]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.crop, JSON.stringify(cropRegion));
    } catch {
      // ignore quota errors
    }
  }, [cropRegion]);

  // Brief non-blocking toast helper (clears previous timer cleanly)
  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  // Re-attach active MediaStream if switching tabs back to studio
  useEffect(() => {
    if (activeTab === 'studio' && videoRef.current && streamRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }
    }
  }, [activeTab, sourceMode, hasLiveStream]);

  // Clean up object URL on unmount or replace
  useEffect(() => {
    return () => {
      if (uploadedImageUrl && uploadedImageUrl.startsWith('blob:')) {
        URL.revokeObjectURL(uploadedImageUrl);
      }
    };
  }, [uploadedImageUrl]);

  // Stop live capture streams on unmount
  const stopStream = useCallback(() => {
    setAutoMode(false);
    prevFrameRef.current = null;
    pendingFrameRef.current = null;
    pendingSinceRef.current = 0;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setHasLiveStream(false);
    setLastDiffPercent(0);
    setSmartNotice(null);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (pipWinRef.current) {
        try {
          pipWinRef.current.close();
        } catch {
          // ignore
        }
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Capture cropped region from active video element as JPEG base64
  const captureVideoFrame = useCallback(
    (quality = 0.84): { base64: string; mimeType: string; signature: Uint8ClampedArray } | null => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return null;
      }

      const { sx, sy, sw, sh } = regionToPixelRect(
        cropRegion,
        video.videoWidth,
        video.videoHeight
      );

      // Compute small luminance signature for frame diff
      const sigCanvas = document.createElement('canvas');
      sigCanvas.width = 96;
      sigCanvas.height = 36;
      const sigCtx = sigCanvas.getContext('2d', { willReadFrequently: true });
      if (!sigCtx) return null;
      sigCtx.drawImage(video, sx, sy, sw, sh, 0, 0, 96, 36);
      const signature = sigCtx.getImageData(0, 0, 96, 36).data;

      // Capture high-clarity cropped image (capped at 1280px wide for speed)
      const scale = Math.min(1, 1280 / sw);
      const outW = Math.max(1, Math.round(sw * scale));
      const outH = Math.max(1, Math.round(sh * scale));

      const outCanvas = document.createElement('canvas');
      outCanvas.width = outW;
      outCanvas.height = outH;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) return null;
      outCtx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);

      const dataUrl = outCanvas.toDataURL('image/jpeg', quality);
      return {
        base64: dataUrl,
        mimeType: 'image/jpeg',
        signature,
      };
    },
    [cropRegion]
  );

  // Capture cropped (or full) region from an image URL
  const captureImageUrlCrop = useCallback(
    async (
      url: string,
      regionOverride?: CropRegion
    ): Promise<{ base64: string; mimeType: string; sentRegion: CropRegion }> => {
      const targetRegion = regionOverride || cropRegion;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Não foi possível carregar a imagem selecionada.'));
        img.src = url;
      });

      const { sx, sy, sw, sh } = regionToPixelRect(
        targetRegion,
        img.naturalWidth,
        img.naturalHeight
      );
      const scale = Math.min(1, 1280 / sw);
      const outW = Math.max(1, Math.round(sw * scale));
      const outH = Math.max(1, Math.round(sh * scale));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas indisponível neste navegador.');
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

      return {
        base64: canvas.toDataURL('image/jpeg', 0.88),
        mimeType: 'image/jpeg',
        sentRegion: targetRegion,
      };
    },
    [cropRegion]
  );

  const performTranslation = useCallback(
    async (overrideFrame?: { base64: string; mimeType: string; sentRegion?: CropRegion }) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setIsTranslating(true);
      setError(null);
      setSmartNotice(null);

      try {
        const activeScene = DEMO_SCENES.find((s) => s.id === activeDemoId) || DEMO_SCENES[0];
        const activeHint =
          sourceMode === 'text'
            ? textInput
            : sourceMode === 'demo'
              ? activeScene.original
              : history
                  .slice(0, 3)
                  .map((h) => `${h.speaker} ${h.original}`)
                  .join(' ');

        const payload: Record<string, unknown> = {
          sourceLang: preferences.sourceLang,
          targetLang: preferences.targetLang,
          tone: preferences.tone,
          honorifics: preferences.honorifics,
          glossary: formatGlossaryPayload(glossary, activeHint, 110),
          recentContext: preferences.sendContext ? buildRecentContext(history, 3) : [],
        };

        let sentRegion: CropRegion | null = null;

        if (overrideFrame) {
          payload.imageBase64 = overrideFrame.base64;
          payload.mimeType = overrideFrame.mimeType;
          sentRegion = overrideFrame.sentRegion || cropRegion;
        } else if (sourceMode === 'text') {
          if (!textInput.trim()) {
            throw new Error('Cole um trecho de texto para traduzir.');
          }
          payload.text = textInput.trim();
        } else if (sourceMode === 'demo') {
          if (activeScene.useVisionOnDemo) {
            // Send the real full-frame SubaHibi image so Vision detects nameplate + ignored logos + textBounds!
            const fullFrame: CropRegion = { x: 0, y: 0, width: 1, height: 1 };
            const shot = await captureImageUrlCrop(activeScene.imageUrl, fullFrame);
            payload.imageBase64 = shot.base64;
            payload.mimeType = shot.mimeType;
            sentRegion = shot.sentRegion;
          } else {
            payload.text = activeScene.original;
          }
        } else if (sourceMode === 'image') {
          if (!uploadedImageUrl) {
            throw new Error('Selecione ou cole uma captura de tela primeiro.');
          }
          const cropped = await captureImageUrlCrop(uploadedImageUrl);
          payload.imageBase64 = cropped.base64;
          payload.mimeType = cropped.mimeType;
          sentRegion = cropped.sentRegion;
        } else if (sourceMode === 'screen' || sourceMode === 'camera') {
          const frame = captureVideoFrame();
          if (!frame) {
            throw new Error('Nenhum frame disponível. Inicie o compartilhamento de tela ou câmera.');
          }
          prevFrameRef.current = frame.signature;
          payload.imageBase64 = frame.base64;
          payload.mimeType = frame.mimeType;
          sentRegion = cropRegion;
        }

        const resp = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = (await resp.json().catch(() => ({}))) as {
          screenType?: TranslationEntry['screenType'];
          shouldTranslate?: boolean;
          skipReason?: string;
          speaker?: string;
          original?: string;
          translated?: string;
          note?: string;
          detectedLanguage?: string;
          textBounds?: CropRegion;
          textTone?: TextTone;
          textAlign?: TextAlign;
          lines?: DialogueLineBox[];
          ignoredItems?: string[];
          latencyMs?: number;
          error?: string;
        };

        if (!resp.ok) {
          throw new Error(data.error || `Erro na tradução (HTTP ${resp.status}).`);
        }

        // Smart non-dialogue gating: keep last valid translation on screen during CGs, fades, or Save/Load menus!
        if (data.shouldTranslate === false) {
          const reason = data.skipReason || 'Nenhum diálogo nesta tela.';
          setSmartNotice(`Ignorado (${reason}) — mantendo a última fala traduzida.`);
          return;
        }

        const cleaned = cleanSpeakerAndDialogue(
          {
            speaker: data.speaker || '',
            original: data.original || '',
            translated: data.translated || '',
          },
          glossary
        );

        // Skip redundant duplicate when a sprite blink triggered OCR on the exact same line
        const latest = currentEntryRef.current;
        if (
          overrideFrame &&
          latest &&
          !latest.isDemo &&
          isSameDialogueText(latest.original, cleaned.original)
        ) {
          return;
        }

        const projectedBounds =
          sentRegion && data.textBounds
            ? projectSubRegionToStage(sentRegion, data.textBounds)
            : undefined;

        const projectedLines =
          sentRegion && Array.isArray(data.lines) && data.lines.length > 0
            ? data.lines
                .filter((l) => l && l.bounds && (l.original || l.translated))
                .map((l) => ({
                  original: l.original,
                  translated: l.translated,
                  bounds: projectSubRegionToStage(sentRegion!, l.bounds),
                }))
            : undefined;

        const newEntry: TranslationEntry = {
          id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: formatTimeShort(),
          speaker: cleaned.speaker,
          original: cleaned.original,
          translated: cleaned.translated,
          note: data.note || '',
          detectedLanguage: data.detectedLanguage || preferences.sourceLang,
          sourceMode,
          latencyMs: data.latencyMs,
          screenType: data.screenType,
          shouldTranslate: true,
          textBounds: projectedBounds,
          textTone: data.textTone || 'dark',
          textAlign: data.textAlign || 'left',
          lines: projectedLines,
          ignoredItems: data.ignoredItems,
        };

        setShowOriginalPreview(false);
        setCurrentEntry(newEntry);
        if (newEntry.translated || newEntry.original) {
          setHistory((prev) => appendHistoryEntry(prev, newEntry));
        } else if (data.note) {
          setError(data.note);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Falha inesperada ao traduzir.';
        setError(message);
      } finally {
        busyRef.current = false;
        setIsTranslating(false);
        lastAutoTimeRef.current = Date.now();
      }
    },
    [
      activeDemoId,
      captureImageUrlCrop,
      captureVideoFrame,
      cropRegion,
      glossary,
      history,
      preferences,
      sourceMode,
      textInput,
      uploadedImageUrl,
    ]
  );

  // Sync content inside the floating Document Picture-in-Picture window
  const renderPiPContent = useCallback(() => {
    const pip = pipWinRef.current;
    if (!pip) return;
    const doc = pip.document;
    const root = doc.getElementById('hibi-pip-root');
    if (!root) return;

    const speakerEl = doc.getElementById('hibi-pip-speaker');
    const textEl = doc.getElementById('hibi-pip-text');
    const noteEl = doc.getElementById('hibi-pip-note');
    const origEl = doc.getElementById('hibi-pip-orig');
    const boxEl = doc.getElementById('hibi-pip-box');

    if (boxEl) {
      boxEl.style.background = `rgba(10, 15, 22, ${overlaySettings.opacity})`;
    }
    if (speakerEl) {
      const showSp = isTranslating || overlaySettings.showSpeaker;
      speakerEl.style.visibility = showSp ? 'visible' : 'hidden';
      speakerEl.textContent = isTranslating
        ? 'Traduzindo...'
        : currentEntry?.speaker || 'Narração';
    }
    if (textEl) {
      textEl.style.fontFamily =
        overlaySettings.fontFamily === 'serif' ? '"Lora", Georgia, serif' : '"DM Sans", sans-serif';
      textEl.style.fontSize = `${Math.max(14, overlaySettings.fontSize)}px`;
      textEl.textContent = error
        ? error
        : currentEntry?.translated || 'Aguardando próxima fala...';
      textEl.style.color = error ? '#FDE68A' : '#F8FAFC';
    }
    if (noteEl) {
      const showNote = !error && overlaySettings.showNote && Boolean(currentEntry?.note);
      noteEl.style.display = showNote ? 'block' : 'none';
      noteEl.textContent = currentEntry?.note ? `Nota: ${currentEntry.note}` : '';
    }
    if (origEl) {
      origEl.style.display =
        overlaySettings.showOriginal && currentEntry?.original ? 'block' : 'none';
      origEl.textContent = currentEntry?.original || '';
    }
  }, [currentEntry, error, isTranslating, overlaySettings]);

  useEffect(() => {
    renderPiPContent();
  }, [renderPiPContent]);

  // Ref for triggering translate from inside PiP window button
  const translateRef = useRef(performTranslation);
  useEffect(() => {
    translateRef.current = performTranslation;
  }, [performTranslation]);

  const handleToggleFloatingOverlay = async () => {
    if (pipWinRef.current) {
      try {
        pipWinRef.current.close();
      } catch {
        // ignore
      }
      pipWinRef.current = null;
      setIsFloatingOpen(false);
      return;
    }

    const pipApi = (
      window as unknown as {
        documentPictureInPicture?: {
          requestWindow?: (opts: { width: number; height: number }) => Promise<DocumentPiPWindow>;
        };
      }
    ).documentPictureInPicture;
    if (pipApi?.requestWindow) {
      try {
        const pipWin = await pipApi.requestWindow({
          width: 760,
          height: 210,
        });
        pipWinRef.current = pipWin;
        setIsFloatingOpen(true);

        const doc = pipWin.document;
        doc.title = 'HibiLente — Sobreposição';
        doc.body.style.cssText =
          'margin:0;background:#090D12;color:#F8FAFC;font-family:"DM Sans",system-ui,sans-serif;overflow:auto;';

        const fontLink = doc.createElement('link');
        fontLink.rel = 'stylesheet';
        fontLink.href =
          'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=Lora:wght@400;500&display=swap';
        doc.head.appendChild(fontLink);

        const root = doc.createElement('div');
        root.id = 'hibi-pip-root';
        root.style.cssText = 'padding:12px;box-sizing:border-box;min-height:100vh;display:flex;align-items:center;';

        const box = doc.createElement('div');
        box.id = 'hibi-pip-box';
        box.style.cssText =
          'width:100%;border:1px solid rgba(255,255,255,0.14);border-radius:12px;padding:14px 18px;box-sizing:border-box;';

        const top = doc.createElement('div');
        top.style.cssText =
          'display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px;';

        const sp = doc.createElement('span');
        sp.id = 'hibi-pip-speaker';
        sp.style.cssText = 'color:#4FA3E3;font-size:12px;font-weight:600;letter-spacing:0.02em;';

        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Traduzir Agora';
        btn.style.cssText =
          'background:#4FA3E3;color:#08121E;border:none;border-radius:6px;padding:5px 12px;font-size:11px;font-weight:600;cursor:pointer;';
        btn.addEventListener('click', () => {
          translateRef.current();
        });

        top.appendChild(sp);
        top.appendChild(btn);

        const txt = doc.createElement('p');
        txt.id = 'hibi-pip-text';
        txt.style.cssText = 'margin:0;line-height:1.55;';

        const note = doc.createElement('p');
        note.id = 'hibi-pip-note';
        note.style.cssText =
          'margin:8px 0 0;font-size:11px;color:#7FC9F5;font-style:italic;line-height:1.45;display:none;';

        const orig = doc.createElement('p');
        orig.id = 'hibi-pip-orig';
        orig.style.cssText =
          'margin:10px 0 0;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);font-size:12px;color:#94A3B8;line-height:1.45;';

        box.appendChild(top);
        box.appendChild(txt);
        box.appendChild(note);
        box.appendChild(orig);
        root.appendChild(box);
        doc.body.appendChild(root);

        pipWin.addEventListener('pagehide', () => {
          pipWinRef.current = null;
          setIsFloatingOpen(false);
        });

        renderPiPContent();
      } catch {
        setIsReaderOpen(true);
        showToast('Janela flutuante bloqueada neste contexto — abrindo Modo Leitura.');
      }
    } else {
      setIsReaderOpen(true);
      showToast('Seu navegador abriu o Modo Leitura. Para janela sempre-no-topo, use Chrome/Edge ou o script Python.');
    }
  };

  // Start Desktop Screen Capture
  const handleStartScreenCapture = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('Captura de tela não disponível neste dispositivo. Use Câmera, Imagem ou Texto.');
      return;
    }
    try {
      stopStream();
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 15, max: 30 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setHasLiveStream(true);
      setSourceMode('screen');

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.addEventListener('ended', () => {
          stopStream();
        });
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      showToast('Tela conectada. Ajuste a área da caixa de diálogo se precisar.');
    } catch {
      setError('Compartilhamento de tela cancelado ou bloqueado pelas permissões.');
    }
  };

  // Start Camera Capture (Android / iOS / Webcam)
  const handleStartCameraCapture = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Acesso à câmera indisponível neste navegador.');
      return;
    }
    try {
      stopStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setHasLiveStream(true);
      setSourceMode('camera');

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setError('Não foi possível acessar a câmera. Verifique as permissões do navegador.');
    }
  };

  // Handle real-time smart auto-change polling with typewriter stability gating
  useEffect(() => {
    if (!autoMode || !hasLiveStream || (sourceMode !== 'screen' && sourceMode !== 'camera')) {
      return;
    }

    const timer = window.setInterval(() => {
      const frame = captureVideoFrame();
      if (!frame) return;

      const prev = prevFrameRef.current;
      const pending = pendingFrameRef.current;
      const diffFromLast = prev
        ? computeTextAwareDiffPercent(prev, frame.signature, 2, 22)
        : 100;
      const diffFromPending = pending
        ? computeTextAwareDiffPercent(pending, frame.signature, 2, 18)
        : 100;
      setLastDiffPercent(diffFromLast);

      if (!preferences.smartAutoGate) {
        if (
          !busyRef.current &&
          diffFromLast >= preferences.diffThreshold &&
          Date.now() - lastAutoTimeRef.current >= preferences.autoIntervalMs
        ) {
          prevFrameRef.current = frame.signature;
          performTranslation({
            base64: frame.base64,
            mimeType: frame.mimeType,
            sentRegion: cropRegion,
          });
        }
        return;
      }

      const now = Date.now();
      const decision = evaluateAutoFrameStep({
        diffFromLastTranslated: diffFromLast,
        diffFromPending,
        thresholdPercent: preferences.diffThreshold,
        stabilityTolerancePercent: Math.max(0.8, preferences.diffThreshold * 0.4),
        pendingElapsedMs: pending ? now - pendingSinceRef.current : 0,
        requiredStableMs: 420,
        elapsedSinceLastTranslateMs: now - lastAutoTimeRef.current,
        minIntervalMs: preferences.autoIntervalMs,
        isBusy: busyRef.current,
        hasPending: Boolean(pending),
      });

      if (decision.action === 'idle') {
        pendingFrameRef.current = null;
        pendingSinceRef.current = 0;
      } else if (decision.action === 'wait_stable') {
        if (!pending || diffFromPending >= Math.max(0.8, preferences.diffThreshold * 0.4)) {
          pendingFrameRef.current = frame.signature;
          pendingSinceRef.current = now;
        }
      } else if (decision.action === 'translate') {
        prevFrameRef.current = frame.signature;
        pendingFrameRef.current = null;
        pendingSinceRef.current = 0;
        performTranslation({
          base64: frame.base64,
          mimeType: frame.mimeType,
          sentRegion: cropRegion,
        });
      }
    }, 450);

    return () => window.clearInterval(timer);
  }, [
    autoMode,
    captureVideoFrame,
    cropRegion,
    hasLiveStream,
    performTranslation,
    preferences.autoIntervalMs,
    preferences.diffThreshold,
    preferences.smartAutoGate,
    sourceMode,
  ]);

  // Global clipboard paste listener for instant screenshot translation
  const handleImageFile = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Envie um arquivo de imagem válido (PNG, JPEG ou WebP).');
      return;
    }
    const url = URL.createObjectURL(file);
    setUploadedImageUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return url;
    });
    setSourceMode('image');
    setError(null);
    setActiveTab('studio');
    showToast('Imagem carregada. Ajuste o recorte e clique em Traduzir Cena.');
  }, [showToast]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleImageFile(file);
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleImageFile]);

  const handleSelectDemo = (id: string) => {
    setActiveDemoId(id);
    setShowOriginalPreview(false);
    const scene = DEMO_SCENES.find((s) => s.id === id);
    if (scene) {
      setError(null);
      setSmartNotice(null);
      setCropRegion(scene.defaultRegion);
      const demoEntry: TranslationEntry = {
        id: `demo-${scene.id}`,
        timestamp: formatTimeShort(),
        speaker: scene.speaker,
        original: scene.original,
        translated: scene.translated,
        note: scene.note,
        detectedLanguage: scene.detectedLanguage,
        sourceMode: 'demo',
        isDemo: true,
        screenType: scene.screenType || 'dialogue',
        shouldTranslate: true,
        textBounds: scene.textBounds,
        textTone: scene.textTone,
        textAlign: scene.textAlign,
        lines: scene.lines,
        ignoredItems: scene.ignoredItems,
      };
      setCurrentEntry(demoEntry);
      setHistory((prev) => appendHistoryEntry(prev, demoEntry));
    }
  };

  const handleSelectSourceMode = (mode: SourceMode) => {
    if (mode !== 'screen' && mode !== 'camera' && hasLiveStream) {
      setAutoMode(false);
    }
    setSourceMode(mode);
    setError(null);
    setShowOriginalPreview(false);
    setIsCropEditing(false);
  };

  // Global keyboard shortcuts (Alt+T/F8 translate, Alt+A/F9 auto, Alt+C crop, Alt+O original, Alt+R reader)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if ((e.altKey && !e.ctrlKey && !e.metaKey && key === 't') || e.key === 'F8') {
        e.preventDefault();
        translateRef.current();
      } else if ((e.altKey && !e.ctrlKey && !e.metaKey && key === 'a') || e.key === 'F9') {
        e.preventDefault();
        if (hasLiveStream && (sourceMode === 'screen' || sourceMode === 'camera')) {
          setAutoMode((prev) => !prev);
        } else {
          showToast('Inicie a captura de tela ou câmera para ativar o modo automático.');
        }
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && key === 'c') {
        e.preventDefault();
        if (sourceMode === 'text') {
          showToast('O ajuste de área está disponível nos modos de imagem, tela ou câmera.');
        } else {
          setActiveTab('studio');
          setIsCropEditing((prev) => !prev);
        }
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && key === 'o') {
        e.preventDefault();
        setShowOriginalPreview((prev) => !prev);
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && key === 'r') {
        e.preventDefault();
        setIsReaderOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasLiveStream, showToast, sourceMode]);

  // Backlog navigation (history is ordered newest-first)
  const currentHistoryIndex = currentEntry
    ? history.findIndex((item) => item.id === currentEntry.id)
    : -1;
  const canGoPrev =
    (currentHistoryIndex >= 0 && currentHistoryIndex < history.length - 1) ||
    (currentHistoryIndex === -1 && history.length > 0);
  const canGoNext = currentHistoryIndex > 0;

  const handlePrevLine = () => {
    setError(null);
    if (currentHistoryIndex >= 0 && currentHistoryIndex < history.length - 1) {
      setCurrentEntry(history[currentHistoryIndex + 1]);
    } else if (currentHistoryIndex === -1 && history.length > 0) {
      setCurrentEntry(history[0]);
    }
  };

  const handleNextLine = () => {
    if (currentHistoryIndex > 0) {
      setError(null);
      setCurrentEntry(history[currentHistoryIndex - 1]);
    }
  };

  const handleResetOverlaySettings = () => {
    setOverlaySettings(DEFAULT_OVERLAY_SETTINGS);
    showToast('Aparência da sobreposição restaurada para o padrão.');
  };

  return (
    <div className="min-h-screen bg-[#0D1117] text-[#EDF2F7]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenFloatingOverlay={handleToggleFloatingOverlay}
        isFloatingOpen={isFloatingOpen}
      />

      <main>
        {activeTab === 'studio' && (
          <StudioView
            sourceMode={sourceMode}
            onSelectSourceMode={handleSelectSourceMode}
            demoScenes={DEMO_SCENES}
            activeDemoId={activeDemoId}
            onSelectDemo={handleSelectDemo}
            uploadedImageUrl={uploadedImageUrl}
            onImageFile={handleImageFile}
            videoRef={videoRef}
            hasLiveStream={hasLiveStream}
            onStartScreenCapture={handleStartScreenCapture}
            onStartCameraCapture={handleStartCameraCapture}
            onStopStream={stopStream}
            cropRegion={cropRegion}
            onCropChange={setCropRegion}
            isCropEditing={isCropEditing}
            onToggleCropEditing={setIsCropEditing}
            autoMode={autoMode}
            onToggleAutoMode={() => setAutoMode((prev) => !prev)}
            lastDiffPercent={lastDiffPercent}
            currentEntry={currentEntry}
            isTranslating={isTranslating}
            error={error}
            smartNotice={smartNotice}
            onTranslateNow={() => performTranslation()}
            textInput={textInput}
            onTextInputChange={setTextInput}
            overlaySettings={overlaySettings}
            onOverlaySettingsChange={(patch) =>
              setOverlaySettings((prev) => ({ ...prev, ...patch }))
            }
            onResetOverlaySettings={handleResetOverlaySettings}
            preferences={preferences}
            onPreferencesChange={(patch) =>
              setPreferences((prev) => ({ ...prev, ...patch }))
            }
            onOpenReader={() => setIsReaderOpen(true)}
            canGoPrev={canGoPrev}
            canGoNext={canGoNext}
            onPrevLine={handlePrevLine}
            onNextLine={handleNextLine}
            showOriginalPreview={showOriginalPreview}
            onToggleOriginalPreview={() => setShowOriginalPreview((prev) => !prev)}
          />
        )}

        {activeTab === 'glossary' && (
          <GlossaryView
            entries={glossary}
            onAddOrUpdate={(entry) =>
              setGlossary((prev) => mergeGlossaryEntries(prev, [entry]))
            }
            onDelete={(id) =>
              setGlossary((prev) => prev.filter((item) => item.id !== id))
            }
            onImport={(imported) =>
              setGlossary((prev) => mergeGlossaryEntries(prev, imported))
            }
            onResetPreset={() => setGlossary(SUBAHIBI_PRESET_GLOSSARY)}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            history={history}
            onLoadToOverlay={(entry) => {
              setError(null);
              setShowOriginalPreview(false);
              if (entry.isDemo && entry.id.startsWith('demo-')) {
                const demoId = entry.id.slice('demo-'.length);
                const scene = DEMO_SCENES.find((s) => s.id === demoId);
                if (scene) {
                  setSourceMode('demo');
                  setActiveDemoId(scene.id);
                  setCropRegion(scene.defaultRegion);
                }
              }
              setCurrentEntry(entry);
              setActiveTab('studio');
            }}
            onDelete={(id) =>
              setHistory((prev) => prev.filter((item) => item.id !== id))
            }
            onClearAll={() => setHistory([])}
          />
        )}

        {activeTab === 'platforms' && (
          <PlatformsView
            preferences={preferences}
            glossary={glossary}
            onOpenFloatingOverlay={handleToggleFloatingOverlay}
          />
        )}
      </main>

      <ReaderModal
        isOpen={isReaderOpen}
        onClose={() => setIsReaderOpen(false)}
        entry={currentEntry}
        settings={overlaySettings}
        isLoading={isTranslating}
        error={error}
        onRetry={() => performTranslation()}
        canGoPrev={canGoPrev}
        canGoNext={canGoNext}
        onPrevLine={handlePrevLine}
        onNextLine={handleNextLine}
      />

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 right-4 z-50 max-w-sm rounded-lg border border-white/[0.12] bg-[#141B24]/95 px-4 py-2.5 text-xs text-[#EDF2F7] shadow-xl backdrop-blur-md md:bottom-5"
        >
          {toastMsg}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
