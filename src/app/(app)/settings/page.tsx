import type { Metadata } from "next";
import { Pencil, Plus } from "lucide-react";
import { ActionButton, ActionForm, CheckboxField, DeleteButton, NumberField, SelectField, TextAreaField, TextField } from "@/components/form";
import { Modal } from "@/components/modal";
import { ThemePicker } from "@/components/theme";
import { Alert, Badge, Card, PageHeader, Tabs } from "@/components/ui";
import type { Partner, Service } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { ITEMS, countOf, hours, money, pct } from "@/lib/format";
import {
  changePassword,
  deleteCategory,
  deleteService,
  deleteUser,
  resetOperationalData,
  saveCategory,
  savePartner,
  saveService,
  saveSettings,
  saveUser,
} from "@/modules/core/actions";
import { getSettings, listPartners, listUsers, partnerOptions } from "@/modules/core/queries";
import { CURRENCIES, DEFAULT_FX, FOREIGN_CURRENCIES } from "@/modules/finance/constants";
import { listCategories } from "@/modules/finance/queries";
import { SERVICE_KINDS } from "@/modules/pricing/model";
import { listServices } from "@/modules/pricing/queries";
import { clearServiceTemplate } from "@/modules/pricing/actions";
import { DEFAULT_SLA_HOURS } from "@/modules/support/sla";
import { publicBaseUrl } from "@/lib/url";

export const metadata: Metadata = { title: "الإعدادات" };

const kindOptions = Object.entries(SERVICE_KINDS).map(([value, label]) => ({ value, label }));

function PartnerForm({ partner }: { partner?: Partner }) {
  return (
    <ActionForm action={savePartner.bind(null, partner?.id ?? null)} className="grid gap-4 sm:grid-cols-2">
      <TextField label="الاسم" name="name" defaultValue={partner?.name} required />
      <TextField label="المسمّى" name="title" defaultValue={partner?.title} placeholder="الشريك التقني" />
      <NumberField label="الساعات المتاحة أسبوعياً" name="weeklyHours" suffix="س" defaultValue={partner?.weeklyHours ?? 15} hint="القيد الحاكم: ما يمكن الالتزام به فعلاً بجانب الوظيفة." />
      <NumberField
        label="السعر الحقيقي لساعته"
        name="hourlyCost"
        suffix="ر.س"
        defaultValue={partner?.hourlyCost ?? 100}
        hint="كم يكلّف من يقوم بعمله في السوق؟ ليس سعر البيع."
      />
      <NumberField label="حصته من المشاريع المشتركة" name="profitSharePct" suffix="٪" defaultValue={partner?.profitSharePct ?? 50} hint="تُقسم نسبةً وتناسباً بين الشركاء الفعّالين." />
      <div className="self-end pb-2">
        <CheckboxField label="شريك فعّال" name="active" defaultChecked={partner?.active ?? true} />
      </div>
    </ActionForm>
  );
}

function ServiceForm({ service }: { service?: Service }) {
  return (
    <ActionForm action={saveService.bind(null, service?.id ?? null)} className="grid gap-4 sm:grid-cols-2">
      <TextField label="الاسم" name="name" defaultValue={service?.name} className="sm:col-span-2" required />
      <SelectField label="النوع" name="kind" options={kindOptions} defaultValue={service?.kind ?? "service"} />
      <NumberField label="الساعات المعتادة" name="typicalHours" suffix="س" defaultValue={service?.typicalHours || undefined} hint="تُقترح عند اختيارها في الحاسبة." />
      <NumberField
        label="قيمة المنتج الجاهز"
        name="baseValue"
        suffix="ر.س"
        defaultValue={service?.baseValue || undefined}
        className="sm:col-span-2"
        hint="«القيمة الأدنى للمنتج» في قاعدتكم: تُضاف فوق سعر الساعات عند البناء على هذا المنتج."
      />
      <TextAreaField label="الوصف" name="description" defaultValue={service?.description} rows={2} className="sm:col-span-2" />
      <div className="sm:col-span-2">
        <CheckboxField label="متاحة في الحاسبة" name="active" defaultChecked={service?.active ?? true} />
      </div>
    </ActionForm>
  );
}

const SETTINGS_TABS = [
  { key: "company", label: "الشركة" },
  { key: "pricing", label: "التسعير والكتالوج" },
  { key: "team", label: "الشركاء والمستخدمون" },
  { key: "expenses", label: "المصروفات والعملات" },
  { key: "account", label: "حسابي والمظهر" },
] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number]["key"];

const tabHref = (key: SettingsTab) => (key === "company" ? "/settings" : `/settings?tab=${key}`);

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireUser();
  const { tab: tabParam } = await searchParams;
  const tab: SettingsTab = SETTINGS_TABS.find((t) => t.key === tabParam)?.key ?? "company";
  const [settings, partners, users, categories, services] = await Promise.all([
    getSettings(),
    listPartners({ includeInactive: true }),
    listUsers(),
    listCategories(),
    listServices({ includeInactive: true }),
  ]);
  const isAdmin = me.role === "admin";
  const partnerById = new Map(partners.map((p) => [p.id, p.name]));
  const individualCompany = 100 - settings.finderPct - settings.executorPct;
  const fx = { ...DEFAULT_FX, ...settings.fxRates };
  const sla = { ...DEFAULT_SLA_HOURS, ...settings.slaHours };
  const leadsEnabled = (process.env.LEADS_WEBHOOK_SECRET?.trim().length ?? 0) >= 16;
  const baseUrl = await publicBaseUrl();

  const userForm = (user?: (typeof users)[number]) => (
    <ActionForm action={saveUser.bind(null, user?.id ?? null)} className="grid gap-4 sm:grid-cols-2">
      <TextField label="الاسم" name="name" defaultValue={user?.name} required />
      <TextField label="البريد الإلكتروني" name="email" type="email" dir="ltr" defaultValue={user?.email} required />
      <TextField
        label={user ? "كلمة مرور جديدة" : "كلمة المرور"}
        name="password"
        type="password"
        dir="ltr"
        autoComplete="new-password"
        hint={user ? "اتركها فارغة لإبقاء الحالية." : "8 أحرف على الأقل."}
      />
      <SelectField
        label="الصلاحية"
        name="role"
        defaultValue={user?.role ?? "admin"}
        options={[
          { value: "admin", label: "مدير (كل شيء)" },
          { value: "member", label: "عضو (بلا إعدادات)" },
        ]}
      />
      <SelectField
        label="الشريك المرتبط"
        name="partnerId"
        options={partnerOptions(partners)}
        placeholder="— ليس شريكاً —"
        defaultValue={user?.partnerId ?? ""}
        className="sm:col-span-2"
        hint="يُستخدم كافتراضي لمن دفع المصروف ومن سجّل الساعات."
      />
    </ActionForm>
  );

  return (
    <>
      <PageHeader title="الإعدادات" description="قواعد الشركة المالية والتسعيرية. كل تغيير هنا ينعكس فوراً على الحاسبة والتنبيهات." />
      <Tabs items={SETTINGS_TABS.map((t) => ({ href: tabHref(t.key), label: t.label }))} current={tabHref(tab)} />
      {!isAdmin && (
        <div className="mb-5">
          <Alert level="info">حسابك بصلاحية عضو: تستطيع تغيير كلمة مرورك وإدارة الفئات والخدمات. بقية الإعدادات للمدير.</Alert>
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        {tab === "company" && (
          <>
            <Card title="الشركة والأهداف">
              <ActionForm action={saveSettings.bind(null, "company")} className="grid gap-4 sm:grid-cols-2">
                <TextField label="اسم الشركة" name="companyName" defaultValue={settings.companyName} required />
                <TextField label="رمز العملة" name="currency" defaultValue={settings.currency} required />
                <NumberField label="هدف الإيراد الشهري" name="monthlyRevenueTarget" suffix="ر.س" defaultValue={settings.monthlyRevenueTarget} hint="أدنى إيراد شهري يعني أن الشركة تمشي." />
                <NumberField label="سقف المصروف التشغيلي الشهري" name="monthlyExpenseCap" suffix="ر.س" defaultValue={settings.monthlyExpenseCap} hint="ينبّه النظام عند بلوغ 80٪ منه." />
                <NumberField label="تنبيه تجاوز الساعات المقدّرة" name="hoursOverrunAlertPct" suffix="٪" defaultValue={settings.hoursOverrunAlertPct} />
                <NumberField label="تنبيه تركّز الإيراد في عميل" name="clientConcentrationAlertPct" suffix="٪" defaultValue={settings.clientConcentrationAlertPct} />
              </ActionForm>
            </Card>
            <Card title="موافقة الطرفين" description="ما لا يمضي إلا بموافقة الشريك الآخر">
              <div id="approvals" className="scroll-mt-24" />
              <ActionForm action={saveSettings.bind(null, "governance")} className="grid gap-4">
                <NumberField
                  label="حد موافقة المصروف"
                  name="expenseApprovalThreshold"
                  suffix="ر.س"
                  defaultValue={settings.expenseApprovalThreshold}
                  hint="مصروف بهذا المبلغ أو أكثر يُسجَّل فوراً ويُرسل لشريكك ليراجعه. صفر يوقف موافقة المصروفات."
                />
              </ActionForm>
              <ul className="mt-4 list-disc space-y-1.5 ps-5 text-[13px] leading-relaxed text-ink-2">
                <li>
                  عرض سعر هامشه تحت {pct(settings.minMarginPct)} (الحد الأدنى في{" "}
                  <a href={tabHref("pricing")} className="font-medium text-ink underline">
                    التسعير
                  </a>
                  )، أو يُرسل والجدول ممتلئ: لا يُرسل ولا يُشارك ولا يُقبل قبل موافقة الشريك على سعره الحالي.
                </li>
                <li>يقرر الشريك الآخر، لا صاحب الطلب. أي تعديل في السعر بعد الموافقة يحتاج موافقة جديدة.</li>
                <li>ينبّه النظام إن تجاوز متوسط ساعات شريك في آخر 4 أسابيع 120٪ من ساعاته المعلنة، أو نزل تحت 50٪.</li>
              </ul>
              {users.length < 2 && (
                <div className="mt-4">
                  <Alert level="warning">
                    لا يوجد حساب لشريكك بعد، فتُعتمد الطلبات ذاتياً وتُسجَّل كذلك. أضف حسابه من تبويب{" "}
                    <a href={tabHref("team")} className="font-semibold underline">
                      الفريق
                    </a>
                    .
                  </Alert>
                </div>
              )}
            </Card>
            <Card title="توزيع العوائد" description="يُطبَّق على صافي كل مشروع بعد تكاليفه المباشرة">
              <ActionForm action={saveSettings.bind(null, "distribution")} className="grid gap-4 sm:grid-cols-3">
                <NumberField label="خزينة الشركة" name="treasuryPct" suffix="٪" defaultValue={settings.treasuryPct} hint="من المشاريع المشتركة، قبل التوزيع." />
                <NumberField label="جالب المشروع" name="finderPct" suffix="٪" defaultValue={settings.finderPct} hint="في المشروع الفردي." />
                <NumberField label="المنفّذ" name="executorPct" suffix="٪" defaultValue={settings.executorPct} hint="في المشروع الفردي." />
              </ActionForm>
              <p className="mt-4 text-[13px] leading-relaxed text-ink-3">
                المشروع المشترك: {pct(settings.treasuryPct)} للخزينة والباقي بحصص الشركاء. المشروع الفردي: {pct(settings.finderPct)} للجالب، {pct(settings.executorPct)} للمنفّذ،
                و{pct(individualCompany)} للشركة.
              </p>
            </Card>
          </>
        )}
        {tab === "company" && (
          <>
            <Card title="بيانات الفوترة" description="تُطبع في الفواتير وسندات القبض">
              <div id="billing" className="scroll-mt-24" />
              <ActionForm action={saveSettings.bind(null, "billing")} className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="الرقم الضريبي"
                  name="vatNumber"
                  dir="ltr"
                  inputMode="numeric"
                  defaultValue={settings.vatNumber}
                  placeholder="3xxxxxxxxxxxxx3"
                  hint="15 رقماً من شهادة التسجيل. اتركه فارغاً ما دامت الشركة غير مسجّلة."
                />
                <TextField label="السجل التجاري أو وثيقة العمل الحر" name="crNumber" dir="ltr" defaultValue={settings.crNumber} />
                <TextAreaField label="عنوان الشركة" name="companyAddress" defaultValue={settings.companyAddress} rows={2} className="sm:col-span-2" placeholder="المدينة، الحي، الشارع، الرمز البريدي" />
              </ActionForm>
              <p className="mt-4 text-[13px] leading-relaxed text-ink-3">
                {settings.vatEnabled
                  ? `الضريبة مفعّلة (${pct(settings.vatPct)}): تصدر «فاتورة ضريبية مبسطة» برمز استجابة سريعة، و«فاتورة ضريبية» لمن له رقم ضريبي.`
                  : "الضريبة غير مفعّلة، فتصدر فواتير بلا ضريبة ولا رمز. فعّلها من تبويب «التسعير» بعد التسجيل الضريبي."}{" "}
                هذا يغطي المرحلة الأولى من الفوترة الإلكترونية؛ الربط بمنصة «فاتورة» في المرحلة الثانية خارج النظام.
              </p>
            </Card>

            <Card title="مهل الدعم" description="ساعات حل طلب الدعم حسب أولويته">
              <div id="sla" className="scroll-mt-24" />
              <ActionForm action={saveSettings.bind(null, "support")} className="grid grid-cols-2 gap-4">
                <NumberField label="عاجل" name="slaUrgent" suffix="س" defaultValue={sla.urgent} />
                <NumberField label="مرتفع" name="slaHigh" suffix="س" defaultValue={sla.high} />
                <NumberField label="عادي" name="slaNormal" suffix="س" defaultValue={sla.normal} />
                <NumberField label="منخفض" name="slaLow" suffix="س" defaultValue={sla.low} />
              </ActionForm>
              <p className="mt-4 text-[13px] leading-relaxed text-ink-3">ساعات متصلة من فتح الطلب، وتتوقف ما دام الطلب «بانتظار العميل». 72 ساعة = 3 أيام.</p>
            </Card>

            <Card title="العملاء من نموذج الموقع" description="كل طلب يُرسل من الموقع يصبح عميلاً محتملاً هنا">
              {leadsEnabled ? (
                <Alert level="success">الاستقبال مفعّل.</Alert>
              ) : (
                <Alert level="info">غير مفعّل. أضف المتغير LEADS_WEBHOOK_SECRET (16 حرفاً على الأقل، عشوائي) في إعدادات الاستضافة ثم أعد النشر.</Alert>
              )}
              <dl className="mt-4 space-y-3 text-[13px] leading-relaxed">
                <div>
                  <dt className="font-semibold text-ink">العنوان</dt>
                  <dd className="mt-1 rounded-sm bg-surface-2 px-2.5 py-1.5 font-mono text-xs break-all text-ink-2" dir="ltr">
                    POST {baseUrl}/api/leads
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-ink">التحقق</dt>
                  <dd className="text-ink-2">
                    ترويسة <code dir="ltr">Authorization: Bearer &lt;السر&gt;</code>، أو <code dir="ltr">?key=&lt;السر&gt;</code> للأدوات التي لا تضبط ترويسات.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-ink">الحقول</dt>
                  <dd className="text-ink-2">
                    JSON أو نموذج: <code dir="ltr">company, name, phone, email, service, message</code> أو أسماؤها العربية. بريد أو جوال مسجّل مسبقاً يُضاف للخط الزمني للعميل بدل تكراره.
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-xs leading-relaxed text-ink-3">
                يُرسل من خادم الموقع أو من أداة أتمتة (Make, Zapier, n8n)، لا من كود المتصفح، حتى لا ينكشف السر. إن كانت حماية النشر في Vercel مفعّلة فالعنوان يحتاج نطاقاً خاصاً.
              </p>
            </Card>
          </>
        )}
        {tab === "pricing" && (
          <>
            <Card className="lg:col-span-2" title="التسعير والسعة" description="مدخلات محرك التسعير">
              <ActionForm action={saveSettings.bind(null, "pricing")} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <NumberField label="هامش الربح المستهدف" name="targetMarginPct" suffix="٪" defaultValue={settings.targetMarginPct} hint="الافتراضي في كل عرض جديد." />
                <NumberField label="الحد الأدنى للهامش" name="minMarginPct" suffix="٪" defaultValue={settings.minMarginPct} hint="تحته يتطلب السعر موافقة الطرفين." />
                <NumberField label="هامش المخاطرة الافتراضي" name="defaultRiskPct" suffix="٪" defaultValue={settings.defaultRiskPct} hint="يُضاف على الساعات المقدّرة." />
                <NumberField label="الدفعة المقدمة" name="downPaymentPct" suffix="٪" defaultValue={settings.downPaymentPct} />
                <NumberField label="أسابيع العمل في السنة" name="workingWeeks" defaultValue={settings.workingWeeks} hint="بعد الإجازات والانقطاعات." />
                <NumberField
                  label="نسبة الساعات القابلة للفوترة"
                  name="utilizationPct"
                  suffix="٪"
                  defaultValue={settings.utilizationPct}
                  hint="الباقي يذهب للبيع والإدارة وتطوير المنتجات."
                />
                <NumberField label="فتح العداد (القاعدة الحالية)" name="meterOpeningFee" suffix="ر.س" defaultValue={settings.meterOpeningFee} hint="للمقارنة فقط." />
                <NumberField label="سعر ساعة العداد" name="meterHourlyRate" suffix="ر.س" defaultValue={settings.meterHourlyRate} hint="للمقارنة فقط." />
                <NumberField label="صلاحية عرض السعر" name="quoteValidityDays" suffix="يوم" defaultValue={settings.quoteValidityDays} />
                <NumberField label="نسبة ضريبة القيمة المضافة" name="vatPct" suffix="٪" defaultValue={settings.vatPct} />
                <div className="self-end pb-2 sm:col-span-2">
                  <CheckboxField label="إضافة الضريبة في عروض الأسعار" name="vatEnabled" defaultChecked={settings.vatEnabled} hint="فعّلها بعد التسجيل الضريبي فقط." />
                </div>
                <TextAreaField label="شروط عرض السعر" name="quoteTerms" defaultValue={settings.quoteTerms} rows={3} className="sm:col-span-2 lg:col-span-4" hint="تظهر في نسخة العميل." />
              </ActionForm>
            </Card>
            <Card
              className="lg:col-span-2"
              flush
              title="كتالوج الخدمات والمنتجات"
              description="ما يظهر في حاسبة التسعير"
              actions={
                <Modal trigger={<><Plus size={15} /> خدمة</>} triggerClassName="btn btn-secondary btn-sm" title="خدمة أو منتج جديد" wide>
                  <ServiceForm />
                </Modal>
              }
            >
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>الاسم</th>
                      <th>النوع</th>
                      <th className="cell-num">ساعات معتادة</th>
                      <th className="cell-num">قيمة المنتج</th>
                      <th className="cell-actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {services.map((s) => (
                      <tr key={s.id} className={s.active ? "" : "opacity-55"}>
                        <td className="min-w-56">
                          <span className="font-medium">{s.name}</span>
                          {s.description && <span className="block text-xs text-ink-3">{s.description}</span>}
                          {s.template && (
                            <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
                              <span>
                                قالب: {countOf(s.template.items.length, ITEMS)} من العرض <span dir="ltr">{s.template.savedFrom}</span>
                              </span>
                              <ActionButton action={clearServiceTemplate.bind(null, s.id)} confirm={`حذف قالب «${s.name}»؟ لا يتأثر أي عرض محفوظ.`} className="font-medium text-ink-2 underline-offset-2 hover:underline">
                                حذف القالب
                              </ActionButton>
                            </span>
                          )}
                        </td>
                        <td><Badge tone={s.kind === "product" ? "primary" : s.kind === "consulting" ? "info" : "neutral"}>{SERVICE_KINDS[s.kind]}</Badge></td>
                        <td className="cell-num text-ink-2">{s.typicalHours > 0 ? hours(s.typicalHours) : "—"}</td>
                        <td className="cell-num">{s.baseValue > 0 ? money(s.baseValue, { digits: 0 }) : <span className="text-ink-3">—</span>}</td>
                        <td className="cell-actions">
                          <div className="flex items-center">
                            <Modal trigger={<Pencil size={15} />} triggerClassName="btn btn-ghost btn-icon text-ink-3" triggerLabel="تعديل" title="تعديل خدمة" wide>
                              <ServiceForm service={s} />
                            </Modal>
                            {isAdmin && <DeleteButton action={deleteService.bind(null, s.id)} confirm={`حذف «${s.name}» من الكتالوج؟`} />}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}
        {tab === "team" && (
          <>
            <Card
              flush
              title="الشركاء"
              description="الطاقة وسعر الوقت والحصص"
              actions={
                isAdmin && (
                  <Modal trigger={<><Plus size={15} /> شريك</>} triggerClassName="btn btn-secondary btn-sm" title="شريك جديد" wide>
                    <PartnerForm />
                  </Modal>
                )
              }
            >
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>الشريك</th>
                      <th className="cell-num">ساعات/أسبوع</th>
                      <th className="cell-num">سعر ساعته</th>
                      <th className="cell-num">الحصة</th>
                      <th className="cell-actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {partners.map((p) => (
                      <tr key={p.id} className={p.active ? "" : "opacity-55"}>
                        <td>
                          <span className="font-medium">{p.name}</span>
                          <span className="block text-xs text-ink-3">{p.title || "شريك"}{!p.active && " · غير فعّال"}</span>
                        </td>
                        <td className="cell-num">{hours(p.weeklyHours)}</td>
                        <td className="cell-num">{money(p.hourlyCost, { digits: 0 })}</td>
                        <td className="cell-num">{pct(p.profitSharePct)}</td>
                        <td className="cell-actions">
                          {isAdmin && (
                            <Modal trigger={<Pencil size={15} />} triggerClassName="btn btn-ghost btn-icon text-ink-3" triggerLabel="تعديل" title={`تعديل ${p.name}`} wide>
                              <PartnerForm partner={p} />
                            </Modal>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card
              flush
              title="المستخدمون"
              description="من يدخل النظام"
              actions={
                isAdmin && (
                  <Modal trigger={<><Plus size={15} /> مستخدم</>} triggerClassName="btn btn-secondary btn-sm" title="مستخدم جديد" wide>
                    {userForm()}
                  </Modal>
                )
              }
            >
              <div className="table-wrap">
                <table className="table">
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <span className="font-medium">{u.name}</span>
                          {u.id === me.id && <span className="ms-2"><Badge tone="primary">أنت</Badge></span>}
                          <span className="block text-xs text-ink-3" dir="ltr" style={{ textAlign: "start" }}>{u.email}</span>
                        </td>
                        <td className="text-ink-2">{u.partnerId ? partnerById.get(u.partnerId) : "—"}</td>
                        <td><Badge>{u.role === "admin" ? "مدير" : "عضو"}</Badge></td>
                        <td className="cell-actions">
                          {isAdmin && (
                            <div className="flex items-center">
                              <Modal trigger={<Pencil size={15} />} triggerClassName="btn btn-ghost btn-icon text-ink-3" triggerLabel="تعديل" title={`تعديل ${u.name}`} wide>
                                {userForm(u)}
                              </Modal>
                              {u.id !== me.id && <DeleteButton action={deleteUser.bind(null, u.id)} confirm={`حذف حساب ${u.name}؟`} />}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}
        {tab === "expenses" && (
          <>
            <Card
              title="فئات المصروف"
              actions={
                <Modal trigger={<><Plus size={15} /> فئة</>} triggerClassName="btn btn-secondary btn-sm" title="فئة مصروف جديدة">
                  <ActionForm action={saveCategory.bind(null, null)}>
                    <TextField label="اسم الفئة" name="name" autoFocus required />
                  </ActionForm>
                </Modal>
              }
            >
              <ul className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <li key={c.id} className="flex items-center gap-0.5 rounded-full border border-line py-0.5 ps-3 pe-1 text-[13px]">
                    {c.name}
                    <Modal trigger={<Pencil size={12} />} triggerClassName="btn btn-ghost size-6 rounded-full p-0 text-ink-3" triggerLabel={`تعديل ${c.name}`} title="تعديل فئة">
                      <ActionForm action={saveCategory.bind(null, c.id)} secondary={isAdmin ? <DeleteButton action={deleteCategory.bind(null, c.id)} confirm={`حذف فئة «${c.name}»؟ مصروفاتها تبقى بلا فئة.`} /> : undefined}>
                        <TextField label="اسم الفئة" name="name" defaultValue={c.name} required />
                      </ActionForm>
                    </Modal>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="أسعار الصرف" description="ريالات لكل وحدة؛ تُقترح عند تسجيل مصروف بعملة أخرى">
              <ActionForm action={saveSettings.bind(null, "currency")} className="grid grid-cols-2 gap-4">
                {FOREIGN_CURRENCIES.map((c) => (
                  <NumberField
                    key={c}
                    label={CURRENCIES[c].label}
                    name={`fx${c}`}
                    suffix="ر.س"
                    defaultValue={fx[c]}
                    hint={c === "USD" ? "مربوط رسمياً عند 3.75" : undefined}
                  />
                ))}
              </ActionForm>
              <p className="mt-4 text-[13px] leading-relaxed text-ink-3">المصروف يُحفظ بالريال دائماً، مع مبلغه الأصلي وسعر الصرف الذي استُخدم يومها.</p>
            </Card>
          </>
        )}
        {tab === "account" && (
          <>
            <Card title="المظهر" description="يُحفظ على هذا الجهاز فقط">
              <ThemePicker />
              <p className="mt-3 text-[13px] leading-relaxed text-ink-3">«حسب الجهاز» يتبع إعداد النظام تلقائياً نهاراً وليلاً. نسخ العملاء من عروض الأسعار تبقى فاتحة دائماً.</p>
            </Card>
            <Card title="تسجيل سريع من الجوال" description="أضف النظام إلى الشاشة الرئيسية">
              <ul className="space-y-2.5 text-sm leading-relaxed text-ink-2">
                <li>
                  <span className="font-semibold text-ink">آيفون:</span> افتح النظام في سفاري ← زر المشاركة ← «إضافة إلى الشاشة الرئيسية».
                </li>
                <li>
                  <span className="font-semibold text-ink">أندرويد:</span> افتحه في كروم ← القائمة ⋮ ← «تثبيت التطبيق».
                </li>
                <li>اضغط مطولاً على الأيقونة لتصل مباشرة إلى «مصروف جديد»، أو استخدم زر + أسفل الشاشة من أي صفحة.</li>
              </ul>
            </Card>
            <Card title="كلمة المرور" description="لحسابك الحالي">
              <ActionForm action={changePassword} submitLabel="تغيير كلمة المرور" className="grid gap-4 sm:grid-cols-2">
                <TextField label="الحالية" name="current" type="password" dir="ltr" autoComplete="current-password" required />
                <TextField label="الجديدة" name="next" type="password" dir="ltr" autoComplete="new-password" hint="8 أحرف على الأقل." required />
              </ActionForm>
            </Card>
            {isAdmin && (
              <Card title="النسخة الاحتياطية" description="كل بيانات الشركة في ملف Excel">
                <p className="mb-4 text-sm leading-relaxed text-ink-2">
                  ورقة لكل جدول: الدفعات والمصروفات والفواتير والمشاريع والعملاء وغيرها، تُفتح في Excel أو Google Sheets. لا تحوي كلمات المرور ولا صور الإيصالات. يُسجَّل التنزيل في سجل النشاط.
                </p>
                <a href="/settings/backup" className="btn btn-secondary" download>
                  تنزيل نسخة احتياطية
                </a>
              </Card>
            )}
            {isAdmin && (
              <Card className="border-danger/30 lg:col-span-2" title="تصفير البيانات" description="لحذف البيانات التجريبية والبدء ببيانات حقيقية">
                <p className="mb-4 text-sm leading-relaxed text-ink-2">
                  نزّل نسخة احتياطية قبل التصفير. يحذف نهائياً كل الحركات والسجلات: المصروفات، الإيرادات، الفواتير، الاشتراكات، التحويلات، المشاريع وأقساطها وساعاتها، عروض الأسعار، العملاء وسجل التواصل معهم، طلبات الدعم، التكاليف المتكررة، محاضر الاجتماعات، ومساهمات المؤسسين. تبقى الإعدادات والشركاء
                  والمستخدمون والفئات والكتالوج. <strong>لا يمكن التراجع.</strong>
                </p>
                <ActionForm action={resetOperationalData} submitLabel="حذف كل الحركات" className="max-w-xs">
                  <TextField label="اكتب كلمة «تصفير» للتأكيد" name="confirm" />
                </ActionForm>
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}
