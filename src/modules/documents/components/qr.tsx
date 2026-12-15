import QRCode from "qrcode";

/** رمز الاستجابة السريعة مرسوماً على الخادم (SVG)، فيظهر في الطباعة وملف PDF بلا سكربت. */
export async function QrCode({ value, size = 132, label }: { value: string; size?: number; label: string }) {
  const svg = await QRCode.toString(value, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#000000", light: "#ffffff" } });
  return (
    <div
      role="img"
      aria-label={label}
      className="shrink-0 bg-white p-1.5 [&>svg]:block [&>svg]:size-full"
      style={{ width: size, height: size }}
      // SVG تولّده مكتبة الرموز من حمولة نصية نحسبها نحن؛ لا مدخلات خام من المستخدم.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
