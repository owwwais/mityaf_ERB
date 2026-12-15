"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import {
  Calculator,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  HandCoins,
  LifeBuoy,
  LoaderCircle,
  MessageSquarePlus,
  Monitor,
  Moon,
  PiggyBank,
  Receipt,
  Repeat,
  Repeat2,
  Search,
  Settings,
  Sun,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { normalizeArabic } from "@/lib/arabic";
import { searchEverything, type SearchHit } from "@/modules/core/search-actions";
import { MODULES } from "@/modules/registry";
import { openQuickModal } from "./modal";
import { setTheme } from "./theme";
import { cx } from "./ui";

const OPEN_EVENT = "mityaf:palette";

/** يفتح لوحة الأوامر من أي زر. */
export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

type Command = {
  id: string;
  label: string;
  group: "actions" | "pages";
  icon: LucideIcon;
  keywords?: string;
  /** صفحة يُنتقل إليها، أو نافذة تُفتح فيها (quick)، أو فعل مباشر. */
  href?: string;
  quick?: string;
  run?: () => void;
};

const COMMANDS: Command[] = [
  { id: "new-expense", label: "تسجيل مصروف", group: "actions", icon: Receipt, keywords: "مصروف جديد اضافه فاتوره دفع", href: "/", quick: "expense" },
  { id: "new-quote", label: "عرض سعر جديد", group: "actions", icon: Calculator, keywords: "تسعير حاسبه عرض", href: "/pricing/new" },
  { id: "new-payment", label: "تسجيل دفعة مستلمة", group: "actions", icon: HandCoins, keywords: "ايراد مقبوض تحصيل", href: "/revenue", quick: "payment" },
  { id: "new-client", label: "عميل جديد", group: "actions", icon: UserPlus, keywords: "عميل محتمل crm", href: "/clients", quick: "client" },
  { id: "new-project", label: "مشروع جديد", group: "actions", icon: FolderKanban, keywords: "مشروع", href: "/projects", quick: "project" },
  { id: "new-ticket", label: "طلب دعم جديد", group: "actions", icon: LifeBuoy, keywords: "دعم مشكله عطل بلاغ", href: "/support", quick: "ticket" },
  { id: "new-interview", label: "سجّل مقابلة اكتشاف", group: "actions", icon: MessageSquarePlus, keywords: "مقابله عميل فرضيه الم فاتوره", href: "/plan", quick: "interview" },
  { id: "new-invoice", label: "فاتورة جديدة", group: "actions", icon: FileText, keywords: "فاتوره ضريبيه مبسطه اصدار", href: "/invoices", quick: "invoice" },
  { id: "import-clients", label: "استيراد العملاء من Notion", group: "actions", icon: FileSpreadsheet, keywords: "notion csv عملاء", href: "/clients/import" },
  { id: "page-pipeline", label: "مسار المبيعات", group: "pages", icon: Users, keywords: "كانبان لوحه مراحل", href: "/clients?view=board" },
  { id: "new-subscription", label: "اشتراك جديد", group: "actions", icon: Repeat2, keywords: "اشتراك باقه شهري", href: "/subscriptions", quick: "subscription" },
  { id: "import-statement", label: "استيراد كشف البنك", group: "actions", icon: FileSpreadsheet, keywords: "csv بنك كشف حساب", href: "/expenses/import" },
  { id: "theme-dark", label: "المظهر الداكن", group: "actions", icon: Moon, keywords: "ليلي غامق dark", run: () => setTheme("dark") },
  { id: "theme-light", label: "المظهر الفاتح", group: "actions", icon: Sun, keywords: "نهاري فاتح light", run: () => setTheme("light") },
  { id: "theme-system", label: "المظهر حسب الجهاز", group: "actions", icon: Monitor, keywords: "تلقائي system", run: () => setTheme("system") },
  ...MODULES.map((m) => ({ id: `page-${m.id}`, label: m.label, group: "pages" as const, icon: m.icon, href: m.href })),
  { id: "page-recurring", label: "التكاليف المتكررة", group: "pages", icon: Repeat, keywords: "تشغيليه شهريه استضافه", href: "/expenses/recurring" },
  { id: "page-contributions", label: "مساهمات المؤسسين", group: "pages", icon: PiggyBank, keywords: "راس مال قرض", href: "/partners/contributions" },
  { id: "page-settings-pricing", label: "إعدادات التسعير والكتالوج", group: "pages", icon: Settings, keywords: "هامش خدمات", href: "/settings?tab=pricing" },
  { id: "page-settings-team", label: "الشركاء والمستخدمون", group: "pages", icon: Users, keywords: "ساعات حصص حساب", href: "/settings?tab=team" },
  { id: "page-settings-fx", label: "أسعار الصرف وفئات المصروف", group: "pages", icon: Settings, keywords: "دولار عمله فئه", href: "/settings?tab=expenses" },
  { id: "page-settings-account", label: "كلمة المرور والمظهر", group: "pages", icon: Settings, keywords: "حسابي", href: "/settings?tab=account" },
];

const GROUP_TITLES: Record<string, string> = {
  actions: "إجراءات",
  pages: "انتقال",
  clients: "العملاء",
  projects: "المشاريع",
  quotes: "عروض الأسعار",
  expenses: "المصروفات",
};

type Item = { key: string; group: string; label: string; meta?: string; icon: LucideIcon; command?: Command; hit?: SearchHit };

const HIT_ICONS: Record<SearchHit["group"], LucideIcon> = { clients: Users, projects: FolderKanban, quotes: Calculator, expenses: Receipt };

function matchesAll(text: string, terms: string[]): boolean {
  const hay = normalizeArabic(text);
  return terms.every((t) => hay.includes(t));
}

/** يُبرز الصف المقصود بعد الانتقال (pushState لا يفعّل ‎:target‎). */
function reveal(hash: string) {
  const id = decodeURIComponent(hash.replace(/^#/, ""));
  if (!id) return;
  const started = Date.now();
  const tick = () => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ block: "center" });
      el.setAttribute("data-highlight", "");
      setTimeout(() => el.removeAttribute("data-highlight"), 2600);
    } else if (Date.now() - started < 4000) {
      requestAnimationFrame(tick);
    }
  };
  requestAnimationFrame(tick);
}

export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [hits, setHits] = useState<{ q: string; rows: SearchHit[] }>({ q: "", rows: [] });
  const [searching, startSearch] = useTransition();
  const seq = useRef(0);

  // Ctrl+K / ⌘K من أي مكان، وأزرار الفتح في الشريط الجانبي والعلوي.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "k" || e.key === "K" || e.code === "KeyK")) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const trimmed = query.trim();
  const terms = useMemo(() => normalizeArabic(trimmed).split(/\s+/).filter(Boolean), [trimmed]);

  // البحث في البيانات بعد توقف الكتابة قليلاً؛ الرد المتأخر عن استعلام أقدم يُهمل.
  useEffect(() => {
    if (normalizeArabic(trimmed).length < 2) return;
    const n = ++seq.current;
    const timer = setTimeout(() => {
      startSearch(async () => {
        const rows = await searchEverything(trimmed).catch(() => []);
        if (n === seq.current) setHits({ q: trimmed, rows });
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [trimmed]);

  const items: Item[] = useMemo(() => {
    const commands = terms.length ? COMMANDS.filter((c) => matchesAll(`${c.label} ${c.keywords ?? ""}`, terms)) : COMMANDS.filter((c) => c.group === "actions").slice(0, 6).concat(COMMANDS.filter((c) => c.group === "pages"));
    const out: Item[] = commands.map((c) => ({ key: c.id, group: c.group, label: c.label, icon: c.icon, command: c }));
    if (terms.length && hits.q === trimmed) {
      for (const h of hits.rows) out.push({ key: `${h.group}-${h.id}`, group: h.group, label: h.title, meta: h.meta, icon: HIT_ICONS[h.group], hit: h });
    }
    return out;
  }, [terms, trimmed, hits]);

  const current = Math.min(active, Math.max(items.length - 1, 0));

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
  }, []);

  const go = useCallback(
    (href: string) => {
      const [path, hash] = href.split("#");
      router.push(path);
      if (hash) reveal(hash);
    },
    [router],
  );

  const runItem = (item: Item) => {
    close();
    if (item.hit) return go(item.hit.href);
    const c = item.command;
    if (!c) return;
    if (c.run) return c.run();
    if (c.quick) {
      // نافذة «مصروف» في القالب متاحة من كل صفحة؛ غيرها يُفتح في صفحته.
      if (c.quick === "expense" || pathname === c.href) return openQuickModal(c.quick);
      return router.push(`${c.href}?quick=${c.quick}`);
    }
    if (c.href) go(c.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!items.length) return;
      const delta = e.key === "ArrowDown" ? 1 : -1;
      setActive((current + delta + items.length) % items.length);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      const item = items[current];
      if (item) runItem(item);
    }
  };

  const loading = searching || (terms.length > 0 && normalizeArabic(trimmed).length >= 2 && hits.q !== trimmed);
  let lastGroup = "";

  return (
    <dialog
      ref={ref}
      className="palette"
      aria-label="بحث وأوامر"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="flex shrink-0 items-center gap-3 border-b border-line px-4">
        {loading ? <LoaderCircle size={18} className="shrink-0 animate-spin text-ink-3" aria-hidden /> : <Search size={18} className="shrink-0 text-ink-3" aria-hidden />}
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-ink-strong outline-none placeholder:text-ink-3"
          placeholder="ابحث عن عميل أو مشروع أو مصروف، أو اكتب أمراً…"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={items[current] ? `${listId}-${current}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
        />
        <kbd className="hidden shrink-0 rounded-[4px] border border-line px-1.5 py-0.5 text-[11px] text-ink-3 sm:block">Esc</kbd>
      </div>
      <ul ref={listRef} id={listId} role="listbox" aria-label="النتائج" className="min-h-0 flex-1 overflow-y-auto p-2">
        {items.map((item, i) => {
          const header = item.group !== lastGroup ? GROUP_TITLES[item.group] : null;
          lastGroup = item.group;
          const Icon = item.icon;
          return (
            <li key={item.key} role="presentation">
              {header && <p className="eyebrow px-3 pt-3 pb-1.5">{header}</p>}
              <div
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={i === current}
                onMouseMove={() => i !== current && setActive(i)}
                onClick={() => runItem(item)}
                className={cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-3 py-2", i === current ? "bg-primary-soft text-ink-strong" : "text-ink")}
              >
                <Icon size={17} strokeWidth={1.8} className="shrink-0 text-ink-3" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-medium">{item.label}</span>
                  {item.meta && <span className="block truncate text-xs text-ink-3">{item.meta}</span>}
                </span>
              </div>
            </li>
          );
        })}
        {!items.length && !loading && <li className="px-3 py-8 text-center text-sm text-ink-3">لا نتائج لـ«{trimmed}».</li>}
      </ul>
      <div className="hidden shrink-0 items-center gap-4 border-t border-line px-4 py-2 text-[11.5px] text-ink-3 sm:flex">
        <span>
          <kbd className="font-sans">↑ ↓</kbd> للتنقل
        </span>
        <span>
          <kbd className="font-sans">Enter</kbd> للفتح
        </span>
        <span className="ms-auto">ابحث بالاسم أو الجوال أو رقم العرض</span>
      </div>
    </dialog>
  );
}

/** زر البحث في الشريط الجانبي: يبدو كحقل، ويذكّر بالاختصار. */
export function PaletteTrigger({ compact }: { compact?: boolean }) {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)), []);
  if (compact) {
    return (
      <button type="button" className="btn btn-ghost btn-icon ms-auto -me-1.5 size-10" onClick={openCommandPalette} aria-label="بحث وأوامر">
        <Search size={19} />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      className="flex h-10 w-full items-center gap-2.5 rounded-sm border border-line bg-surface-2/60 px-3 text-sm text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2"
    >
      <Search size={16} aria-hidden />
      <span className="flex-1 text-start">بحث وأوامر</span>
      <kbd className="rounded-[4px] border border-line px-1.5 text-[11px] font-sans" dir="ltr">
        {mac ? "⌘K" : "Ctrl K"}
      </kbd>
    </button>
  );
}
