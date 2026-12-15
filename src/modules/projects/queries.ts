import { asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { sumOf } from "@/db/helpers";
import { clients, expenses, installments, partners, payments, projects, timeLogs, type Installment } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import { PROJECT_STATUSES, type ProjectStatus } from "./constants";
import { scheduleStatus, type ScheduleStatus } from "./installments";

export type ProjectSummary = Awaited<ReturnType<typeof listProjects>>[number];

/** المشاريع مع ما حُصّل وما صُرف وما سُجّل من ساعات. */
export async function listProjects() {
  await requireUser();
  const db = await getDb();
  const [rows, paid, spent, logged] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        clientId: projects.clientId,
        clientName: clients.name,
        quoteId: projects.quoteId,
        type: projects.type,
        billing: projects.billing,
        finderId: projects.finderId,
        executorId: projects.executorId,
        status: projects.status,
        price: projects.price,
        estimatedHours: projects.estimatedHours,
        startDate: projects.startDate,
        dueDate: projects.dueDate,
        deliveredAt: projects.deliveredAt,
        basedOnProduct: projects.basedOnProduct,
        notes: projects.notes,
        createdAt: projects.createdAt,
      })
      .from(projects)
      .leftJoin(clients, eq(projects.clientId, clients.id))
      .orderBy(desc(projects.createdAt)),
    db.select({ id: payments.projectId, total: sumOf(payments.amount) }).from(payments).groupBy(payments.projectId),
    db.select({ id: expenses.projectId, total: sumOf(expenses.amount) }).from(expenses).groupBy(expenses.projectId),
    db.select({ id: timeLogs.projectId, total: sumOf(timeLogs.hours) }).from(timeLogs).groupBy(timeLogs.projectId),
  ]);
  const paidBy = new Map(paid.map((r) => [r.id, r.total]));
  const spentBy = new Map(spent.map((r) => [r.id, r.total]));
  const loggedBy = new Map(logged.map((r) => [r.id, r.total]));
  return rows.map((p) => {
    const collected = paidBy.get(p.id) ?? 0;
    const hoursLogged = loggedBy.get(p.id) ?? 0;
    const open = PROJECT_STATUSES[p.status as ProjectStatus]?.open ?? true;
    return {
      ...p,
      open,
      collected,
      directCost: spentBy.get(p.id) ?? 0,
      hoursLogged,
      // الباقات الشهرية لا «متبقٍ» لها: تُحصَّل شهراً بشهر.
      outstanding: p.billing === "monthly" || p.status === "cancelled" ? 0 : Math.max(p.price - collected, 0),
      overrunPct: p.estimatedHours > 0 ? ((hoursLogged - p.estimatedHours) / p.estimatedHours) * 100 : 0,
      remainingHours: open && p.billing === "one_time" ? Math.max(p.estimatedHours - hoursLogged, 0) : 0,
    };
  });
}

export async function projectOptions(opts: { openOnly?: boolean } = {}) {
  const rows = await listProjects();
  return rows.filter((p) => !opts.openOnly || p.open).map((p) => ({ value: p.id, label: p.name }));
}

export async function getProject(id: string) {
  const all = await listProjects();
  return all.find((p) => p.id === id) ?? null;
}

export async function listTimeLogs(projectId: string) {
  await requireUser();
  const db = await getDb();
  return db
    .select({
      id: timeLogs.id,
      date: timeLogs.date,
      hours: timeLogs.hours,
      note: timeLogs.note,
      partnerId: timeLogs.partnerId,
      partnerName: partners.name,
    })
    .from(timeLogs)
    .leftJoin(partners, eq(timeLogs.partnerId, partners.id))
    .where(eq(timeLogs.projectId, projectId))
    .orderBy(desc(timeLogs.date), desc(timeLogs.createdAt));
}

/** ساعات كل شريك على مجموعة مشاريع: لحساب تكلفة الوقت الفعلية. */
export async function hoursByPartner(projectIds: string[]) {
  if (!projectIds.length) return [];
  const db = await getDb();
  return db
    .select({ projectId: timeLogs.projectId, partnerId: timeLogs.partnerId, hours: sumOf(timeLogs.hours) })
    .from(timeLogs)
    .where(inArray(timeLogs.projectId, projectIds))
    .groupBy(timeLogs.projectId, timeLogs.partnerId);
}

// ───────────────────────── جدول الدفعات ─────────────────────────

export async function getSchedule(project: { id: string; dueDate: string | null; price: number }): Promise<ScheduleStatus<Installment>> {
  await requireUser();
  const db = await getDb();
  const [rows, paid] = await Promise.all([
    db.select().from(installments).where(eq(installments.projectId, project.id)).orderBy(asc(installments.sort), asc(installments.createdAt)),
    db.select({ amount: payments.amount, installmentId: payments.installmentId }).from(payments).where(eq(payments.projectId, project.id)),
  ]);
  return scheduleStatus(rows, paid, { today: todayISO(), projectDueDate: project.dueDate, price: project.price });
}

export type ScheduleOverviewRow = { projectId: string; projectName: string; clientName: string | null; schedule: ScheduleStatus<Installment> };

/** جداول دفعات كل المشاريع غير الملغاة التي لها أقساط: للوحة القيادة والإيرادات. */
export async function scheduleOverview(): Promise<ScheduleOverviewRow[]> {
  await requireUser();
  const db = await getDb();
  const [rows, paid, projectRows] = await Promise.all([
    db.select().from(installments).orderBy(asc(installments.sort), asc(installments.createdAt)),
    db.select({ amount: payments.amount, installmentId: payments.installmentId, projectId: payments.projectId }).from(payments).where(isNotNull(payments.projectId)),
    db
      .select({ id: projects.id, name: projects.name, status: projects.status, dueDate: projects.dueDate, price: projects.price, clientName: clients.name })
      .from(projects)
      .leftJoin(clients, eq(projects.clientId, clients.id)),
  ]);
  const today = todayISO();
  const byProject = new Map<string, typeof rows>();
  for (const r of rows) byProject.set(r.projectId, [...(byProject.get(r.projectId) ?? []), r]);
  return projectRows
    .filter((p) => p.status !== "cancelled" && byProject.has(p.id))
    .map((p) => ({
      projectId: p.id,
      projectName: p.name,
      clientName: p.clientName,
      schedule: scheduleStatus(
        byProject.get(p.id)!,
        paid.filter((x) => x.projectId === p.id),
        { today, projectDueDate: p.dueDate, price: p.price },
      ),
    }));
}
