import type { Metadata } from "next";
import { PageHeader, Tabs } from "@/components/ui";
import { todayISO } from "@/lib/format";
import { StatementImport } from "@/modules/finance/components/statement-import";
import { EXPENSE_TABS } from "@/modules/finance/constants";
import { listCategories } from "@/modules/finance/queries";
import { projectOptions } from "@/modules/projects/queries";

export const metadata: Metadata = { title: "استيراد كشف البنك" };

export default async function StatementImportPage() {
  const [categoryRows, projects] = await Promise.all([listCategories(), projectOptions()]);
  return (
    <>
      <PageHeader
        title="المصروفات"
        description="ارفع كشف حساب الشركة، فيطابق النظام كل حركة بما سُجّل، ويقترح تسجيل الناقص بفئته بضغطة واحدة."
      />
      <Tabs items={EXPENSE_TABS} current="/expenses/import" />
      <StatementImport categories={categoryRows.map((c) => ({ value: c.id, label: c.name }))} projects={projects} today={todayISO()} />
    </>
  );
}
