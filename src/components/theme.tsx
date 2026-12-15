"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { THEME_STORAGE_KEY } from "@/lib/theme-script";
import { cx } from "./ui";

export type ThemeChoice = "system" | "light" | "dark";

const EVENT = "mityaf-theme";
const BAR = { light: "#f2f1ef", dark: "#111514" } as const;
const ORDER: ThemeChoice[] = ["system", "light", "dark"];
export const THEME_LABELS: Record<ThemeChoice, string> = { system: "حسب الجهاز", light: "فاتح", dark: "داكن" };
const ICONS = { system: Monitor, light: Sun, dark: Moon } as const;

function read(): ThemeChoice {
  const t = document.documentElement.getAttribute("data-theme");
  return t === "light" || t === "dark" ? t : "system";
}

/** لون شريط المتصفح على الجوال يتبع المظهر المختار، لا مظهر النظام فقط. */
function syncBar(choice: ThemeChoice) {
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const media = m.getAttribute("media") ?? "";
    m.content = choice === "system" ? (media.includes("dark") ? BAR.dark : BAR.light) : BAR[choice];
  });
}

export function setTheme(choice: ThemeChoice) {
  const root = document.documentElement;
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
  try {
    if (choice === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // التخزين قد يكون محجوباً (تصفح خاص): يبقى المظهر لهذه الجلسة فقط.
  }
  syncBar(choice);
  window.dispatchEvent(new Event(EVENT));
}

export function useTheme(): ThemeChoice {
  const choice = useSyncExternalStore(
    (notify) => {
      window.addEventListener(EVENT, notify);
      return () => window.removeEventListener(EVENT, notify);
    },
    read,
    () => "system" as ThemeChoice,
  );
  useEffect(() => syncBar(choice), [choice]);
  return choice;
}

/** زر صغير يدور بين: حسب الجهاز ← فاتح ← داكن. */
export function ThemeToggle({ className }: { className?: string }) {
  const choice = useTheme();
  const next = ORDER[(ORDER.indexOf(choice) + 1) % ORDER.length];
  const Icon = ICONS[choice];
  return (
    <button
      type="button"
      className={cx("btn btn-ghost btn-icon size-9", className)}
      onClick={() => setTheme(next)}
      aria-label={`المظهر: ${THEME_LABELS[choice]}. التبديل إلى ${THEME_LABELS[next]}`}
      title={`المظهر: ${THEME_LABELS[choice]}`}
    >
      <Icon size={17} />
    </button>
  );
}

/** اختيار المظهر في الإعدادات. */
export function ThemePicker() {
  const choice = useTheme();
  return (
    <div role="radiogroup" aria-label="المظهر" className="inline-flex rounded-sm border border-line bg-surface-2 p-1">
      {ORDER.map((c) => {
        const Icon = ICONS[c];
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={choice === c}
            onClick={() => setTheme(c)}
            className={cx("inline-flex h-9 items-center gap-2 rounded-[5px] px-3 text-sm font-medium", choice === c ? "bg-surface text-ink-strong shadow-sm" : "text-ink-2 hover:text-ink")}
          >
            <Icon size={15} aria-hidden />
            {THEME_LABELS[c]}
          </button>
        );
      })}
    </div>
  );
}
