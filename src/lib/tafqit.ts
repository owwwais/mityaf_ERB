// التفقيط: كتابة المبلغ بالحروف كما يُكتب في سند القبض والفاتورة والشيك.
// يطابق العدد المعدود تذكيراً وتأنيثاً وإفراداً وجمعاً: «ثلاثة ريالات»، «خمس عشرة هللة»، «ألفا ريال».

type Noun = {
  /** واحد: ألف، ريال واحد، هللة واحدة */
  one: string;
  /** اثنان: ألفان، ريالان */
  two: string;
  /** اثنان يليهما معدود (إضافة): ألفا ريال */
  twoConstruct: string;
  /** من 3 إلى 10: آلاف، ريالات */
  plural: string;
  /** مفرد مجرور بعد المئة والألف: مئة ريال */
  genitive: string;
  /** مفرد منصوب بعد 11–99: أحد عشر ريالاً */
  accusative: string;
};

const ONES_M = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة"];
const ONES_F = ["", "واحدة", "اثنتان", "ثلاث", "أربع", "خمس", "ست", "سبع", "ثماني", "تسع"];
const TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const HUNDREDS = ["", "مئة", "مئتان", "ثلاثمئة", "أربعمئة", "خمسمئة", "ستمئة", "سبعمئة", "ثمانمئة", "تسعمئة"];

const SCALES: Noun[] = [
  { one: "ألف", two: "ألفان", twoConstruct: "ألفا", plural: "آلاف", genitive: "ألف", accusative: "ألفاً" },
  { one: "مليون", two: "مليونان", twoConstruct: "مليونا", plural: "ملايين", genitive: "مليون", accusative: "مليوناً" },
  { one: "مليار", two: "ملياران", twoConstruct: "مليارا", plural: "مليارات", genitive: "مليار", accusative: "ملياراً" },
];

// العملة آخر الكلام فلا يليها معدود: صيغة الإضافة للمثنى غير مستعملة فيها.
const RIYAL: Noun = { one: "ريال واحد", two: "ريالان", twoConstruct: "ريالا", plural: "ريالات", genitive: "ريال", accusative: "ريالاً" };
const HALALA: Noun = { one: "هللة واحدة", two: "هللتان", twoConstruct: "هللتا", plural: "هللات", genitive: "هللة", accusative: "هللة" };

/** 1–99. المعدود المؤنث يقلب جنس العدد من 3 إلى 10 وفي المركّب. */
function belowHundred(n: number, feminine: boolean): string {
  if (n === 0) return "";
  if (n < 10) return feminine ? ONES_F[n] : ONES_M[n];
  if (n === 10) return feminine ? "عشر" : "عشرة";
  if (n === 11) return feminine ? "إحدى عشرة" : "أحد عشر";
  if (n === 12) return feminine ? "اثنتا عشرة" : "اثنا عشر";
  const unit = n % 10;
  if (n < 20) return feminine ? `${ONES_F[unit]} عشرة` : `${ONES_M[unit]} عشر`;
  const tens = TENS[Math.floor(n / 10)];
  if (unit === 0) return tens;
  const unitWord = feminine ? (unit === 1 ? "إحدى" : ONES_F[unit]) : ONES_M[unit];
  return `${unitWord} و${tens}`;
}

/** 1–999. construct: المئتان يليها معدود مباشرة فتصير «مئتا». */
function belowThousand(n: number, feminine: boolean, construct: boolean): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const hundreds = h === 2 && rest === 0 && construct ? "مئتا" : HUNDREDS[h];
  return [hundreds, belowHundred(rest, feminine)].filter(Boolean).join(" و");
}

/**
 * عدد ومعدوده: ألف، ألفان، ثلاثة آلاف، أحد عشر ألفاً، مئة ألف، مئة وثلاثة آلاف.
 * beforeNoun: يلي المعدودَ اسمُ العملة مباشرة فيضاف إليه: «ألفا ريال»، «خمسة عشر ألف ريال».
 */
function counted(n: number, noun: Noun, feminine: boolean, beforeNoun: boolean): string {
  if (n === 1) return noun.one;
  if (n === 2) return beforeNoun ? noun.twoConstruct : noun.two;
  if (n <= 10) return `${belowHundred(n, feminine)} ${noun.plural}`;
  const rest = n % 100;
  if (rest === 0) return `${belowThousand(n, feminine, true)} ${noun.genitive}`;
  if (rest <= 2) {
    // 101، 102: «مئة ريال وريال واحد»، «مئة ألف وألفان».
    return `${belowThousand(n - rest, feminine, true)} ${noun.genitive} و${rest === 1 ? noun.one : beforeNoun ? noun.twoConstruct : noun.two}`;
  }
  if (rest <= 10) return `${belowThousand(n, feminine, false)} ${noun.plural}`;
  return `${belowThousand(n, feminine, false)} ${beforeNoun ? noun.genitive : noun.accusative}`;
}

/** العدد الصحيح من الريالات بحروفه مع كلمة الريال. */
function riyalsInWords(n: number): string {
  const groups: number[] = [];
  for (let rest = n; rest > 0; rest = Math.floor(rest / 1000)) groups.push(rest % 1000);
  if (groups.length - 1 > SCALES.length) throw new RangeError("المبلغ أكبر من أن يُفقَّط");
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 1; i--) {
    const g = groups[i];
    if (g === 0) continue;
    const last = groups.slice(0, i).every((x) => x === 0);
    parts.push(counted(g, SCALES[i - 1], false, last));
  }
  if (groups[0] === 0) return `${parts.join(" و")} ${RIYAL.genitive}`;
  parts.push(counted(groups[0], RIYAL, false, false));
  return parts.join(" و");
}

/**
 * المبلغ بالحروف بالريال السعودي، مقرّباً إلى الهللة:
 * 1250.75 → «ألف ومئتان وخمسون ريالاً وخمس وسبعون هللة».
 */
export function tafqit(amount: number): string {
  if (!Number.isFinite(amount)) throw new RangeError("مبلغ غير صالح");
  const totalHalalas = Math.round(Math.abs(amount) * 100);
  const riyals = Math.floor(totalHalalas / 100);
  const halalas = totalHalalas % 100;
  const parts: string[] = [];
  if (riyals > 0) parts.push(riyalsInWords(riyals));
  if (halalas > 0) parts.push(counted(halalas, HALALA, true, false));
  return parts.length ? parts.join(" و") : "صفر ريال";
}
