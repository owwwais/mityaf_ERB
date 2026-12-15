import {
  BarChart3,
  Calculator,
  CalendarCheck,
  FileText,
  FolderKanban,
  HandCoins,
  History,
  LayoutDashboard,
  LifeBuoy,
  Receipt,
  Repeat2,
  Scale,
  Settings,
  Target,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";

// سجل الوحدات: المصدر الوحيد للتنقل.
// لإضافة وحدة جديدة: أنشئ src/modules/<name>/ وصفحاتها تحت src/app/(app)/<name>/
// ثم أضف سطراً هنا. لا شيء آخر في القالب يحتاج تعديلاً.

export type ModuleGroup = "main" | "finance" | "work" | "system";

export type ModuleDef = {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  group: ModuleGroup;
};

export const GROUP_LABELS: Record<ModuleGroup, string | null> = {
  main: null,
  finance: "المالية",
  work: "الأعمال",
  system: "النظام",
};

export const MODULES: ModuleDef[] = [
  { id: "dashboard", label: "لوحة القيادة", href: "/", icon: LayoutDashboard, group: "main" },
  { id: "meetings", label: "الاجتماع الأسبوعي", href: "/meetings", icon: CalendarCheck, group: "main" },
  { id: "plan", label: "الخطة", href: "/plan", icon: Target, group: "main" },

  { id: "expenses", label: "المصروفات", href: "/expenses", icon: Receipt, group: "finance" },
  { id: "revenue", label: "الإيرادات", href: "/revenue", icon: HandCoins, group: "finance" },
  { id: "invoices", label: "الفواتير", href: "/invoices", icon: FileText, group: "finance" },
  { id: "subscriptions", label: "الاشتراكات", href: "/subscriptions", icon: Repeat2, group: "finance" },
  { id: "partners", label: "الشركاء والخزينة", href: "/partners", icon: Scale, group: "finance" },
  { id: "cash", label: "توقّع السيولة", href: "/cash", icon: TrendingUp, group: "finance" },
  { id: "reports", label: "التقارير", href: "/reports", icon: BarChart3, group: "finance" },

  { id: "pricing", label: "التسعير", href: "/pricing", icon: Calculator, group: "work" },
  { id: "projects", label: "المشاريع", href: "/projects", icon: FolderKanban, group: "work" },
  { id: "clients", label: "العملاء", href: "/clients", icon: Users, group: "work" },
  { id: "support", label: "الدعم", href: "/support", icon: LifeBuoy, group: "work" },

  { id: "activity", label: "سجل النشاط", href: "/activity", icon: History, group: "system" },
  { id: "settings", label: "الإعدادات", href: "/settings", icon: Settings, group: "system" },
];
