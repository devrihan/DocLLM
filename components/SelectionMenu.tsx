"use client";

import { useEffect, useRef, useState } from "react";

const LANGUAGES = ["English", "Hindi", "Kannada", "Tamil", "Telugu", "Malayalam", "Marathi", "Bengali", "Urdu", "Arabic", "Spanish", "French", "German", "Japanese", "Chinese"];
const MAX_QUOTE = 3000;

type Selected = { text: string; x: number; top: number; bottom: number };

/** Offers actions on whatever text is selected inside `children`. */
export function SelectionMenu({ children, onAsk, onQuote }: {
  children: React.ReactNode;
  onAsk: (question: string, quote: string) => void;
  onQuote: (quote: string) => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [language, setLanguage] = useState("English");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let pressed = false;
    const read = () => {
      // Opening the language list moves focus here; keep the menu up.
      if (menu.current?.contains(document.activeElement)) return;
      const selection = getSelection();
      const text = selection?.toString().replace(/\s+/g, " ").trim() ?? "";
      if (!selection || selection.rangeCount === 0 || text.length < 2 || !area.current?.contains(selection.anchorNode)) {
        return setSelected(null);
      }
      const box = selection.getRangeAt(0).getBoundingClientRect();
      setSelected({
        text: text.slice(0, MAX_QUOTE),
        x: Math.min(Math.max(box.left + box.width / 2, 175), innerWidth - 175),
        top: box.top,
        bottom: box.bottom,
      });
    };
    const later = () => {
      clearTimeout(timer);
      if (!pressed) timer = setTimeout(read, 180);
    };
    const down = (e: PointerEvent) => { pressed = !menu.current?.contains(e.target as Node); };
    const up = () => { pressed = false; later(); };
    const hide = (e: Event) => { if (area.current?.contains(e.target as Node)) setSelected(null); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setSelected(null); };
    document.addEventListener("selectionchange", later);
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
    document.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", escape);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", later);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
      document.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  function act(run: (quote: string) => void) {
    if (!selected) return;
    run(selected.text);
    setSelected(null);
    getSelection()?.removeAllRanges();
  }

  const button = "rounded px-3 py-2 font-semibold hover:bg-panel";
  return (
    <div ref={area} className="h-full">
      {children}
      {selected && (
        <div
          ref={menu}
          role="toolbar"
          aria-label="Ask about the selected text"
          className="fixed z-20 flex w-max max-w-[22rem] -translate-x-1/2 flex-wrap items-center justify-center rounded-lg bg-white p-1 text-[0.95rem] text-ink shadow-[0_8px_28px_-4px_rgb(6_24_18/0.55)]"
          style={
            selected.top > 160
              ? { left: selected.x, bottom: innerHeight - selected.top + 10 }
              : { left: selected.x, top: Math.min(selected.bottom + 10, innerHeight - 110) }
          }
        >
          <button className={button} onClick={() => act((q) => onAsk("Explain this", q))}>Explain</button>
          <button className={button} onClick={() => act((q) => onAsk("Say this in simpler words", q))}>Simplify</button>
          <button className={button} onClick={() => act(onQuote)}>Ask about it</button>
          <span className="flex items-center">
            <button className={button} onClick={() => act((q) => onAsk(`Translate this into ${language}`, q))}>Translate to</button>
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => { setLanguage(e.target.value); e.target.blur(); }}
              className="rounded bg-panel px-2 py-2"
            >
              {LANGUAGES.map((l) => <option key={l}>{l}</option>)}
            </select>
          </span>
        </div>
      )}
    </div>
  );
}
