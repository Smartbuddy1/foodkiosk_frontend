import { useEffect, useId, useRef, useState } from "react";
import { Delete, Search } from "lucide-react";

const letters = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const devanagari = [
  "अआइईउऊएऐओऔ",
  "कखगघङचछजझञ",
  "टठडढणतथदधन",
  "पफबभमयरलवळ",
  "शषसहऋॲऑॅॉ",
  "ािीुूृेैोौ",
  "ंः्ँ",
];

export default function MenuSearch({
  value,
  onChange,
  label,
  marathi,
  t,
}: {
  marathi: boolean;
  t: (text: string) => string;
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [native, setNative] = useState(marathi);
  const [numbers, setNumbers] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function edit(key: string) {
    const field = input.current;
    if (!field) return;
    let start = field.selectionStart ?? value.length;
    const end = field.selectionEnd ?? start;
    if (key === "Backspace" && start === end) start = Math.max(0, start - 1);
    const insert = key === "Backspace" ? "" : key;
    onChange(value.slice(0, start) + insert + value.slice(end));
    field.focus();
    requestAnimationFrame(() =>
      field.setSelectionRange(start + insert.length, start + insert.length),
    );
  }

  return (
    <div
      ref={root}
      className="menu-search relative w-full sm:max-w-md"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          input.current?.focus();
          setOpen(false);
        }
      }}
    >
      <Search
        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-steel"
        size={20}
      />
      <input
        ref={input}
        value={value}
        inputMode="none"
        autoComplete="off"
        aria-label={label}
        placeholder={label}
        aria-controls={open ? id : undefined}
        className="h-12 w-full rounded-md border border-amber-200 bg-white pl-12 pr-4 text-base sm:h-14 sm:text-lg outline-none focus:border-ember"
        onClick={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") setOpen(false);
        }}
      />
      {open && (
        <div
          className="menu-search-keys"
          role="group"
          aria-label={t("Search keyboard")}
          id={id}
          onMouseDown={(e) => e.preventDefault()}
        >
          {(numbers
            ? ["1234567890", "-&'."]
            : native
              ? devanagari
              : letters
          ).map((row) => (
            <div className="menu-key-row" key={row}>
              {[...row].map((key) => (
                <button type="button" key={key} onClick={() => edit(key)}>
                  {/[\u0900-\u0903\u093e-\u094d]/.test(key)
                    ? "◌" + key
                    : key.toUpperCase()}
                </button>
              ))}
            </div>
          ))}
          <div className="menu-key-row menu-key-actions">
            {marathi && (
              <button
                type="button"
                onClick={() => {
                  setNative(!native);
                  setNumbers(false);
                }}
              >
                {native ? "ABC" : "मराठी"}
              </button>
            )}
            <button type="button" onClick={() => setNumbers(!numbers)}>
              {numbers ? (native ? "कखग" : "ABC") : "123"}
            </button>
            <button type="button" onClick={() => edit(" ")}>
              {t("Space")}
            </button>
            <button
              type="button"
              aria-label={t("Backspace")}
              onClick={() => edit("Backspace")}
            >
              <Delete size={18} />
            </button>
            <button
              type="button"
              onClick={() => {
                input.current?.focus();
                setOpen(false);
              }}
            >
              {t("Done")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
