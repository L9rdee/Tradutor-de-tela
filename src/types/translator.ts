export type TranslationTone = 'literario' | 'natural' | 'literal';
export type HonorificMode = 'manter' | 'adaptar' | 'omitir';
export type SourceMode = 'demo' | 'screen' | 'camera' | 'image' | 'text';
export type AppTab = 'studio' | 'glossary' | 'history' | 'platforms';
export type OverlayFont = 'serif' | 'sans';
export type OverlayPosition = 'bottom' | 'center' | 'top';
export type OverlayStyleMode = 'seamless' | 'frosted' | 'box';
export type TextTone = 'dark' | 'light';
export type TextAlign = 'left' | 'center';
export type VNScreenType =
  | 'dialogue'
  | 'choice'
  | 'nvl'
  | 'title_or_chapter'
  | 'non_dialogue';

export interface CropRegion {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  width: number; // 0.05..1 normalized
  height: number; // 0.05..1 normalized
}

export interface DialogueLineBox {
  original: string;
  translated: string;
  bounds: CropRegion;
}

export interface GlossaryEntry {
  id: string;
  source: string;
  target: string;
  note: string;
  category: 'personagem' | 'termo' | 'expressao';
  doNotTranslate?: boolean;
}

export interface TranslationEntry {
  id: string;
  timestamp: string;
  speaker: string;
  original: string;
  translated: string;
  note: string;
  detectedLanguage: string;
  sourceMode: SourceMode;
  latencyMs?: number;
  isDemo?: boolean;
  screenType?: VNScreenType;
  shouldTranslate?: boolean;
  skipReason?: string;
  /** Exact normalized [0..1] stage bounds covering ONLY the dialogue text below the nameplate */
  textBounds?: CropRegion;
  /** Detected ink tone of the original VN text ('dark' for dark-on-frosted like SubaHibi) */
  textTone?: TextTone;
  /** Detected alignment of the original VN text */
  textAlign?: TextAlign;
  /** Per-line boxes for preserving multi-line shape and NVL/formula rhythm */
  lines?: DialogueLineBox[];
  /** Text intentionally ignored on screen (nameplate, logos, HUD buttons) */
  ignoredItems?: string[];
}

export interface OverlaySettings {
  styleMode: OverlayStyleMode; // 'seamless' erases original glyphs with no black box
  opacity: number; // 0.35..0.96
  blurPx: number; // 0..20
  fontSize: number; // 15..28
  fontFamily: OverlayFont;
  position: OverlayPosition;
  alignToCrop: boolean;
  smartBounds: boolean; // Auto-snap overlay strictly below character nameplate using detected textBounds
  showOriginal: boolean;
  showNote: boolean;
  showSpeaker: boolean;
  compactHeader: boolean;
  accentColor: string;
}

export interface TranslatorPreferences {
  sourceLang: string;
  targetLang: string;
  tone: TranslationTone;
  honorifics: HonorificMode;
  autoIntervalMs: number;
  diffThreshold: number; // percentage 1..30
  sendContext: boolean;
  smartAutoGate: boolean; // Wait for text stability & skip non-dialogue frames automatically
}

export interface DemoScene {
  id: string;
  title: string;
  chapterLabel: string;
  imageUrl: string;
  speaker: string;
  original: string;
  translated: string;
  note: string;
  detectedLanguage: string;
  defaultRegion: CropRegion;
  screenType?: VNScreenType;
  textBounds?: CropRegion;
  textTone?: TextTone;
  textAlign?: TextAlign;
  lines?: DialogueLineBox[];
  ignoredItems?: string[];
  /** Send actual image to Gemini Vision when user clicks Traduzir Cena in demo mode */
  useVisionOnDemo?: boolean;
}
