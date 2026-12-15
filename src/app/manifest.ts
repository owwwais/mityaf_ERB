import type { MetadataRoute } from "next";

// يجعل النظام قابلاً للتثبيت على الجوال كتطبيق، مع اختصار مباشر لتسجيل مصروف.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "مطياف — نظام إدارة الموارد",
    short_name: "مطياف",
    description: "المالية، التسعير، المشاريع والعملاء في مكان واحد.",
    lang: "ar",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f2f1ef",
    theme_color: "#f2f1ef",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "مصروف جديد", short_name: "مصروف", url: "/?quick=expense", icons: [{ src: "/icons/shortcut-expense-96.png", sizes: "96x96", type: "image/png" }] },
      { name: "عرض سعر جديد", short_name: "عرض سعر", url: "/pricing/new" },
    ],
  };
}
