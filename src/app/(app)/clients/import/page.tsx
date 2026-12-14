import type { Metadata } from "next";
import { PageHeader, Tabs } from "@/components/ui";
import { ClientImport } from "@/modules/crm/components/client-import";
import { CLIENT_TABS } from "@/modules/crm/constants";
import { importContext } from "@/modules/crm/queries";

export const metadata: Metadata = { title: "استيراد العملاء" };

export default async function ClientImportPage() {
  const { existing, partners } = await importContext();
  return (
    <>
      <PageHeader title="العملاء" description="انقلوا قاعدة العملاء من Notion مرة واحدة، أو أضيفوا دفعة جديدة من أي جدول." />
      <Tabs items={CLIENT_TABS} current="/clients/import" />
      <ClientImport existing={existing} partners={partners} />
    </>
  );
}
