import type { GlossaryEntry } from '../types/translator';
import { selectRelevantGlossary } from './glossary';

/**
 * Generates a standalone Python desktop overlay script (Windows/macOS/Linux)
 * with exact pixel-aligned text-box overlay, Windows anti-capture affinity
 * (WDA_EXCLUDEFROMCAPTURE) so the overlay never captures itself, click-through
 * passthrough mode, dynamic font auto-fit, and global hotkeys.
 */
export function buildPythonOverlayScript(options: {
  sourceLang: string;
  targetLang: string;
  tone: string;
  honorifics: string;
  appUrl?: string;
  glossary?: GlossaryEntry[];
}): string {
  const apiUrl = options.appUrl
    ? `${options.appUrl.replace(/\/$/, '')}/api/translate`
    : 'http://localhost:3000/api/translate';

  const selected = selectRelevantGlossary(options.glossary || [], '', 120);
  const compactGlossary = selected.map((g) => ({
    source: g.source,
    target: g.target,
    note: g.note || '',
    doNotTranslate: Boolean(g.doNotTranslate || g.category === 'personagem'),
  }));
  const nonTranslateNames = selected
    .filter((g) => g.doNotTranslate || g.category === 'personagem')
    .map((g) => g.target);

  const glossaryJson = JSON.stringify(compactGlossary, null, 2)
    .replace(/\\/g, '\\\\');
  const namesJson = JSON.stringify(Array.from(new Set(nonTranslateNames)), null, 2)
    .replace(/\\/g, '\\\\');

  return `#!/usr/bin/env python3
"""
HibiLente Desktop Overlay v2 — Sobreposição exata e click-through para Visual Novels
Compatível com Windows 10/11 (anti-captura + click-through real), macOS e Linux.

Instalação rápida:
  pip install mss pillow requests keyboard

Uso:
  1. Deixe sua visual novel em modo Janela ou Sem Bordas.
  2. Execute:
       python hibilente_overlay.py
  3. Clique em "Área" na pequena barra de controle e desenhe um retângulo
     exatamente em cima da caixa de diálogo da VN.
  4. A caixa de tradução se encaixa pixel a pixel sobre o texto original!
  5. Atalhos globais:
       F8  -> Traduzir agora
       F9  -> Ligar/desligar tradução automática
       F10 -> Travar/destravar cliques atravessando a tradução
       F11 -> Alternar modo Sem Caixa (texto contornado no Windows)

No Windows 10 (2004+) / 11, usamos SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE):
a tradução fica 100% visível para você e 100% invisível para a captura de tela —
zero piscadas, zero erros de auto-leitura!
"""

import base64
import ctypes
import io
import json
import os
import sys
import threading
import time
import tkinter as tk

import mss
import requests
from PIL import Image, ImageChops, ImageStat

try:
    import keyboard
    HAS_KEYBOARD = True
except Exception:
    HAS_KEYBOARD = False

API_URL = os.environ.get("HIBILENTE_API_URL", "${apiUrl}")
SOURCE_LANG = "${options.sourceLang}"
TARGET_LANG = "${options.targetLang}"
TONE = "${options.tone}"
HONORIFICS = "${options.honorifics}"

# Glossário inteligente e nomes protegidos sincronizados com o HibiLente
GLOSSARY = json.loads(r'''${glossaryJson}''')
NON_TRANSLATE_NAMES = json.loads(r'''${namesJson}''')
UI_SPEAKER_NOISE = {
    "save", "load", "q.save", "q.load", "quick save", "quick load",
    "skip", "auto", "backlog", "log", "config", "settings", "options",
    "menu", "hide", "title", "system", "voice", "replay", "next",
    "prev", "previous", "exit", "quit", "extra", "gallery", "music",
}

# Região inicial da caixa de diálogo (ajuste clicando em "Área" — fica salva!)
REGION = {
    "left": 120,
    "top": 620,
    "width": 1040,
    "height": 220,
}
REGION_FILE = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "hibilente_region.json"
)

DIFF_THRESHOLD = 4.2   # % de diferença visual para detectar nova fala
AUTO_POLL_SEC = 0.85   # intervalo de checagem no modo automático
STABLE_WAIT_SEC = 0.25 # espera o efeito de texto digitando assentar
BG_COLOR = "#0A0F16"
CHROMA_KEY = "#010203" # Cor invisível no Windows para texto flutuante sem caixa preta
OVERLAY_ALPHA = 0.94

IS_WINDOWS = sys.platform.startswith("win")
WDA_EXCLUDEFROMCAPTURE = 0x00000011
GWL_EXSTYLE = -20
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020


def enable_dpi_awareness():
    """Alinha coordenadas reais em telas Windows com escala 125%/150%/4K."""
    if not IS_WINDOWS:
        return
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass


def load_saved_region() -> dict:
    try:
        if os.path.exists(REGION_FILE):
            with open(REGION_FILE, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            if all(isinstance(data.get(k), int) for k in ("left", "top", "width", "height")):
                if data["width"] > 24 and data["height"] > 24:
                    return data
    except Exception:
        pass
    return dict(REGION)


def save_region(region: dict):
    try:
        with open(REGION_FILE, "w", encoding="utf-8") as fh:
            json.dump(region, fh, indent=2)
    except Exception:
        pass


def _get_hwnd(tk_window: tk.Misc) -> int:
    if not IS_WINDOWS:
        return 0
    tk_window.update_idletasks()
    hwnd = ctypes.windll.user32.GetParent(tk_window.winfo_id())
    return hwnd or tk_window.winfo_id()


def exclude_from_capture(tk_window: tk.Misc) -> bool:
    """Impede que a janela de tradução apareça na captura (Windows 10 2004+ / 11)."""
    if not IS_WINDOWS:
        return False
    try:
        hwnd = _get_hwnd(tk_window)
        res = ctypes.windll.user32.SetWindowDisplayAffinity(
            hwnd, WDA_EXCLUDEFROMCAPTURE
        )
        return bool(res)
    except Exception:
        return False


def set_click_through(tk_window: tk.Misc, enabled: bool) -> bool:
    """Permite clicar através da tradução direto na visual novel (Windows)."""
    if not IS_WINDOWS:
        return False
    try:
        hwnd = _get_hwnd(tk_window)
        user32 = ctypes.windll.user32
        style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        if enabled:
            new_style = style | WS_EX_LAYERED | WS_EX_TRANSPARENT
        else:
            new_style = style & ~WS_EX_TRANSPARENT
        user32.SetWindowLongW(hwnd, GWL_EXSTYLE, new_style)
        return True
    except Exception:
        return False


def image_to_base64(img: Image.Image) -> str:
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def frame_diff_percent(prev_img: Image.Image, next_img: Image.Image) -> float:
    """Mede mudanças bruscas típicas de texto novo (ignora piscar de olho/brilho suave)."""
    a = prev_img.resize((128, 42)).convert("L")
    b = next_img.resize((128, 42)).convert("L")
    diff = ImageChops.difference(a, b)
    hist = diff.histogram()
    total = sum(hist) or 1
    sharp_changed = sum(hist[22:])
    return (sharp_changed / total) * 100.0


def normalize_line(text: str) -> str:
    return "".join(ch for ch in (text or "").lower() if ch.isalnum())


def fit_font_size(text: str, width: int, height: int, preferred: int = 20) -> int:
    """Calcula a maior fonte legível para o texto caber inteiro dentro da caixa."""
    length = max(1, len(text))
    avail_w = max(160, width - 38)
    avail_h = max(36, height - 42)
    for size in range(preferred, 10, -1):
        chars_per_line = max(12, int(avail_w / (size * 0.56)))
        lines = (length + chars_per_line - 1) // chars_per_line
        if lines * (size * 1.48) <= avail_h:
            return size
    return 11


class RegionSelector:
    """Seletor visual em tela cheia para marcar exatamente a caixa de texto da VN."""

    def __init__(self, parent: tk.Tk, on_selected):
        self.on_selected = on_selected
        self.top = tk.Toplevel(parent)
        self.top.attributes("-fullscreen", True)
        self.top.attributes("-alpha", 0.32)
        self.top.attributes("-topmost", True)
        self.top.configure(bg="#05080D", cursor="cross")

        self.canvas = tk.Canvas(self.top, bg="#05080D", highlightthickness=0)
        self.canvas.pack(fill="both", expand=True)

        self.start_x = 0
        self.start_y = 0
        self.rect = None

        self.canvas.create_text(
            self.top.winfo_screenwidth() // 2,
            48,
            text="Arraste um retângulo exatamente sobre a caixa de texto da visual novel  (Esc para cancelar)",
            fill="#E0F2FE",
            font=("Segoe UI", 14, "bold"),
        )

        self.canvas.bind("<ButtonPress-1>", self._down)
        self.canvas.bind("<B1-Motion>", self._move)
        self.canvas.bind("<ButtonRelease-1>", self._up)
        self.top.bind("<Escape>", lambda _e: self._cancel())

    def _cancel(self):
        self.top.destroy()
        self.on_selected(None)

    def _down(self, e):
        self.start_x, self.start_y = e.x_root, e.y_root
        self.rect = self.canvas.create_rectangle(
            e.x, e.y, e.x, e.y, outline="#4FA3E3", width=3
        )

    def _move(self, e):
        if self.rect:
            self.canvas.coords(
                self.rect,
                self.start_x - self.top.winfo_rootx(),
                self.start_y - self.top.winfo_rooty(),
                e.x,
                e.y,
            )

    def _up(self, e):
        x1, y1 = min(self.start_x, e.x_root), min(self.start_y, e.y_root)
        x2, y2 = max(self.start_x, e.x_root), max(self.start_y, e.y_root)
        self.top.destroy()
        if x2 - x1 > 24 and y2 - y1 > 24:
            self.on_selected(
                {"left": x1, "top": y1, "width": x2 - x1, "height": y2 - y1}
            )
        else:
            self.on_selected(None)


class HibiLenteOverlay:
    def __init__(self):
        self.root = tk.Tk()
        self.root.title("HibiLente — Controle")
        self.root.attributes("-topmost", True)
        self.root.attributes("-alpha", 0.94)
        self.root.overrideredirect(True)
        self.root.configure(bg="#141B24")

        self.region = load_saved_region()
        self.auto_mode = False
        self.smart_bounds = True
        self.borderless = IS_WINDOWS  # Sem caixa preta no Windows via -transparentcolor
        self.click_through = True
        self.busy = False
        self.anti_capture_ok = False
        self.last_img = None
        self.last_original = ""
        self.last_speaker = ""
        self.last_translated = "Clique em 'Área' na barra acima e marque exatamente a caixa de diálogo da visual novel."
        self.last_text_tone = "light"
        self.last_text_bounds = None
        self.history = []
        self._drag_x = 0
        self._drag_y = 0

        # Janela separada da tradução que se encaixa exatamente na caixa da VN
        self.overlay = tk.Toplevel(self.root)
        self.overlay.title("HibiLente — Tradução")
        self.overlay.attributes("-topmost", True)
        self.overlay.attributes("-alpha", OVERLAY_ALPHA)
        self.overlay.overrideredirect(True)
        self.overlay.configure(bg=BG_COLOR)

        self.canvas = tk.Canvas(
            self.overlay,
            bg=BG_COLOR,
            highlightthickness=0,
            bd=0,
        )
        self.canvas.pack(fill="both", expand=True)

        # Barra compacta de controle (separada para ficar sempre clicável!)
        bar = tk.Frame(self.root, bg="#141B24", padx=10, pady=6)
        bar.pack(fill="x")
        bar.bind("<ButtonPress-1>", self._start_drag)
        bar.bind("<B1-Motion>", self._do_drag)

        grip = tk.Label(
            bar,
            text="⋮⋮ HibiLente",
            bg="#141B24",
            fg="#94A3B8",
            font=("Segoe UI", 9, "bold"),
            cursor="fleur",
        )
        grip.pack(side="left", padx=(0, 8))
        grip.bind("<ButtonPress-1>", self._start_drag)
        grip.bind("<B1-Motion>", self._do_drag)

        btn_style = {
            "bg": "#1E2733",
            "fg": "#EDF2F7",
            "activebackground": "#2A3646",
            "activeforeground": "#FFFFFF",
            "bd": 0,
            "padx": 9,
            "pady": 3,
            "font": ("Segoe UI", 9),
            "cursor": "hand2",
        }
        tk.Button(
            bar,
            text="Traduzir (F8)",
            command=self.translate_once,
            bg="#4FA3E3",
            fg="#08121E",
            activebackground="#6BB5EA",
            bd=0,
            padx=10,
            pady=3,
            font=("Segoe UI", 9, "bold"),
            cursor="hand2",
        ).pack(side="left", padx=(0, 5))
        self.auto_btn = tk.Button(bar, text="Auto (F9): OFF", command=self.toggle_auto, **btn_style)
        self.auto_btn.pack(side="left", padx=(0, 5))
        self.smart_btn = tk.Button(bar, text="Abaixo do Nome: ON", command=self.toggle_smart_bounds, **btn_style)
        self.smart_btn.pack(side="left", padx=(0, 5))
        self.borderless_btn = tk.Button(
            bar,
            text="Sem Caixa: ON" if self.borderless else "Sem Caixa: OFF",
            command=self.toggle_borderless,
            **btn_style,
        )
        self.borderless_btn.pack(side="left", padx=(0, 5))
        tk.Button(bar, text="Área", command=self.pick_region, **btn_style).pack(side="left", padx=(0, 5))
        self.lock_btn = tk.Button(bar, text="Cliques: LIVRE", command=self.toggle_click_through, **btn_style)
        self.lock_btn.pack(side="left", padx=(0, 5))
        tk.Button(bar, text="Fechar", command=self.close_all, **btn_style).pack(side="left")

        # Aplica geometria exata + anti-captura + click-through
        self.snap_to_region()
        self.root.after(120, self._apply_native_flags)

        if HAS_KEYBOARD:
            try:
                keyboard.add_hotkey("f8", lambda: self.root.after(0, self.translate_once))
                keyboard.add_hotkey("f9", lambda: self.root.after(0, self.toggle_auto))
                keyboard.add_hotkey("f10", lambda: self.root.after(0, self.toggle_click_through))
                keyboard.add_hotkey("f11", lambda: self.root.after(0, self.toggle_borderless))
            except Exception:
                pass

        threading.Thread(target=self._watch_loop, daemon=True).start()

    def _apply_native_flags(self):
        ok_overlay = exclude_from_capture(self.overlay)
        exclude_from_capture(self.root)
        self.anti_capture_ok = ok_overlay
        self._apply_surface_style()
        ct_ok = set_click_through(self.overlay, self.click_through)
        if not ct_ok:
            self.lock_btn.config(text="Cliques: N/A")

    def _apply_surface_style(self):
        if IS_WINDOWS and self.borderless:
            try:
                self.overlay.configure(bg=CHROMA_KEY)
                self.canvas.configure(bg=CHROMA_KEY)
                self.overlay.attributes("-transparentcolor", CHROMA_KEY)
                self.overlay.attributes("-alpha", 1.0)
                return
            except Exception:
                pass
        try:
            if IS_WINDOWS:
                self.overlay.attributes("-transparentcolor", "")
        except Exception:
            pass
        self.overlay.configure(bg=BG_COLOR)
        self.canvas.configure(bg=BG_COLOR)
        self.overlay.attributes("-alpha", OVERLAY_ALPHA)

    def toggle_borderless(self):
        if not IS_WINDOWS:
            self.borderless_btn.config(text="Sem Caixa: Win")
            return
        self.borderless = not self.borderless
        self.borderless_btn.config(
            text="Sem Caixa: ON" if self.borderless else "Sem Caixa: OFF"
        )
        self._apply_surface_style()
        self._redraw_canvas()

    def snap_to_region(self):
        r = self.region
        self.overlay.geometry(f"{r['width']}x{r['height']}+{r['left']}+{r['top']}")
        bar_y = max(8, r["top"] - 42)
        self.root.geometry(f"+{r['left']}+{bar_y}")
        self._redraw_canvas()

    def _start_drag(self, event):
        self._drag_x = event.x
        self._drag_y = event.y

    def _do_drag(self, event):
        x = self.root.winfo_x() + event.x - self._drag_x
        y = self.root.winfo_y() + event.y - self._drag_y
        self.root.geometry(f"+{x}+{y}")

    def toggle_click_through(self):
        self.click_through = not self.click_through
        if set_click_through(self.overlay, self.click_through):
            self.lock_btn.config(
                text="Cliques: LIVRE" if self.click_through else "Cliques: BLOQ"
            )

    def toggle_auto(self):
        self.auto_mode = not self.auto_mode
        self.auto_btn.config(text="Auto (F9): ON" if self.auto_mode else "Auto (F9): OFF")

    def toggle_smart_bounds(self):
        self.smart_bounds = not self.smart_bounds
        self.smart_btn.config(
            text="Abaixo do Nome: ON" if self.smart_bounds else "Abaixo do Nome: OFF"
        )
        if not self.smart_bounds:
            self.snap_to_region()

    def _apply_smart_overlay_rect(self, text_bounds):
        r = self.region
        if self.smart_bounds and isinstance(text_bounds, dict):
            try:
                bx = float(text_bounds.get("x", 0))
                by = float(text_bounds.get("y", 0))
                bw = float(text_bounds.get("width", 0))
                bh = float(text_bounds.get("height", 0))
                if bw >= 0.04 and bh >= 0.024:
                    left = int(r["left"] + bx * r["width"])
                    top = int(r["top"] + by * r["height"])
                    width = max(140, int(bw * r["width"]))
                    height = max(34, int(bh * r["height"]))
                    self.overlay.geometry(f"{width}x{height}+{left}+{top}")
                    return width, height
            except Exception:
                pass
        self.snap_to_region()
        return r["width"], r["height"]

    def pick_region(self):
        self.overlay.withdraw()
        self.root.withdraw()

        def done(new_region):
            if new_region:
                self.region = new_region
                save_region(new_region)
                self.last_img = None
                self.snap_to_region()
            self.overlay.deiconify()
            self.root.deiconify()
            self.root.after(80, self._apply_native_flags)

        self.root.after(120, lambda: RegionSelector(self.root, done))

    def capture(self, allow_hide_fallback: bool = True) -> Image.Image:
        need_hide = allow_hide_fallback and not self.anti_capture_ok
        if need_hide:
            self.overlay.withdraw()
            self.overlay.update()
            time.sleep(0.05)
        try:
            with mss.mss() as sct:
                shot = sct.grab(self.region)
                return Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
        finally:
            if need_hide:
                self.overlay.deiconify()
                self.overlay.update()

    def _draw_outlined_text(self, x, y, text, font, fill, outline, width):
        for ox, oy in ((-1, -1), (1, -1), (-1, 1), (1, 1), (0, -1), (0, 1), (-1, 0), (1, 0)):
            self.canvas.create_text(
                x + ox, y + oy, text=text, font=font, fill=outline, anchor="nw", width=width
            )
        self.canvas.create_text(
            x, y, text=text, font=font, fill=fill, anchor="nw", width=width
        )

    def _redraw_canvas(self):
        self.canvas.delete("all")
        w = max(180, self.overlay.winfo_width() or self.region["width"])
        h = max(44, self.overlay.winfo_height() or self.region["height"])
        slim = bool(
            self.smart_bounds
            and isinstance(self.last_text_bounds, dict)
            and float(self.last_text_bounds.get("height", 1)) <= 0.45
        )
        pad_x = 14 if slim else 18
        y = 6 if slim else 10
        avail_w = max(120, w - pad_x * 2)
        size = fit_font_size(self.last_translated, w, h, preferred=20)
        font_main = ("Segoe UI", size, "bold" if (IS_WINDOWS and self.borderless) else "normal")

        if IS_WINDOWS and self.borderless:
            # Em modo sem caixa, alto contraste com contorno limpo (zero retângulo preto!)
            fill = "#0C121D" if self.last_text_tone == "dark" else "#F8FAFC"
            outline = "#F8FAFC" if self.last_text_tone == "dark" else "#05070B"
        else:
            fill = "#F8FAFC"
            outline = "#05070B"

        if not slim and self.last_speaker:
            if IS_WINDOWS and self.borderless:
                self._draw_outlined_text(
                    pad_x, y, self.last_speaker, ("Segoe UI", 11, "bold"), "#7FC9F5", "#05070B", avail_w
                )
            else:
                self.canvas.create_text(
                    pad_x, y, text=self.last_speaker, font=("Segoe UI", 11, "bold"),
                    fill="#7FC9F5", anchor="nw", width=avail_w
                )
            y += 22

        if IS_WINDOWS and self.borderless:
            self._draw_outlined_text(pad_x, y, self.last_translated, font_main, fill, outline, avail_w)
        else:
            self.canvas.create_text(
                pad_x, y, text=self.last_translated, font=font_main,
                fill=fill, anchor="nw", width=avail_w
            )

    def _update_overlay_text(self, speaker: str, translated: str, text_bounds=None, text_tone="light"):
        self.last_speaker = speaker
        self.last_translated = translated
        self.last_text_bounds = text_bounds
        self.last_text_tone = text_tone if text_tone in ("dark", "light") else "light"
        self._apply_smart_overlay_rect(text_bounds)
        self.overlay.update_idletasks()
        self._redraw_canvas()

    def translate_once(self):
        if self.busy:
            return
        img = self.capture(allow_hide_fallback=True)
        self.last_img = img
        threading.Thread(target=self._run_translation, args=(img,), daemon=True).start()

    def _run_translation(self, img: Image.Image):
        self.busy = True
        try:
            payload = {
                "imageBase64": image_to_base64(img),
                "mimeType": "image/jpeg",
                "sourceLang": SOURCE_LANG,
                "targetLang": TARGET_LANG,
                "tone": TONE,
                "honorifics": HONORIFICS,
                "glossary": GLOSSARY,
                "recentContext": self.history[-3:],
            }
            resp = requests.post(API_URL, json=payload, timeout=30)
            try:
                data = resp.json()
            except Exception:
                data = {}
            if not resp.ok:
                err_msg = data.get("error") or f"Erro HTTP {resp.status_code}"
                raise RuntimeError(err_msg)
            # Inteligência de tela: ignora CGs sem diálogo, transições e menus Save/Load!
            if data.get("shouldTranslate") is False:
                return
            speaker = (data.get("speaker") or "").strip()
            if speaker.lower() in UI_SPEAKER_NOISE:
                speaker = ""
            original = (data.get("original") or "").strip()
            translated = (data.get("translated") or "").strip()
            if not original and not translated:
                return
            if self.last_original and normalize_line(original) == normalize_line(self.last_original):
                return
            if speaker and translated.lower().startswith(f"{speaker.lower()}:"):
                translated = translated[len(speaker) + 1:].strip()
            self.last_original = original
            text_bounds = data.get("textBounds")
            text_tone = data.get("textTone") or "light"
            if original and translated:
                self.history.append(
                    {"speaker": speaker, "original": original, "translated": translated}
                )
            self.root.after(
                0,
                lambda s=speaker, t=translated, b=text_bounds, tone=text_tone: self._update_overlay_text(s, t, b, tone),
            )
        except Exception as exc:
            msg = str(exc) or "Falha de conexão com o servidor."
            self.root.after(
                0,
                lambda m=msg: self._update_overlay_text("Erro na tradução", m, None, "light"),
            )
        finally:
            self.busy = False

    def _watch_loop(self):
        while True:
            time.sleep(AUTO_POLL_SEC)
            if not self.auto_mode or self.busy:
                continue
            try:
                # Sem anti-captura (macOS/Linux), não pisca durante polling automático
                current = self.capture(allow_hide_fallback=False)
                if (
                    self.last_img is None
                    or frame_diff_percent(self.last_img, current) >= DIFF_THRESHOLD
                ):
                    # Aguarda o efeito de digitação / transição terminar antes de traduzir
                    prev_check = current
                    for _ in range(4):
                        time.sleep(STABLE_WAIT_SEC)
                        nxt = self.capture(allow_hide_fallback=False)
                        if frame_diff_percent(prev_check, nxt) < max(0.8, DIFF_THRESHOLD * 0.35):
                            current = nxt
                            break
                        prev_check = nxt
                        current = nxt
                    self.last_img = current
                    self._run_translation(current)
            except Exception:
                pass

    def close_all(self):
        try:
            self.overlay.destroy()
        except Exception:
            pass
        self.root.destroy()

    def run(self):
        self.root.mainloop()


if __name__ == "__main__":
    enable_dpi_awareness()
    HibiLenteOverlay().run()
`;
}
