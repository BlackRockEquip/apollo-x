// Demo company, part 2 (2026-11-30): fills every remaining module of the live demo with realistic data, so a visitor sees a
// working business rather than empty screens. Called at the end of seed-demo-company.ts; only ever touches the demo company.
//
// User request, 2026-11-30: "on the demo site, add demo data for the website on all modules and fields, let a person actually
// see what is happening, not just a blank page".
//
// Adds: company logo, twelve months of finished jobs (dashboard charts and reports), inside jobs on a job, job kits, PEX
// exchange units and return jobs, more outwork, general RFQs, a mechanic's picking-slip request, dimension reports, testing
// reports, failure reports with photos and marks, commissions (rates, targets, invoices, fuel, payouts), Tech Training
// (courses, positions, employees, progress, quiz results, certificates, approvals, mentor questions), notifications, a company
// broadcast and a support ticket.
//
// Photos and the logo are files in scripts/demo-assets (drawn illustrations, not real photos), read from disk at seed time.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { RequestContext } from "../src/lib/auth/context-types";
import { prisma } from "../src/lib/prisma";
import { hashPassword } from "../src/lib/security/passwords";
import { createMaster } from "../src/lib/master-data/service";
import { addJobItem, updateJobItem, addOutworkItems, changeJobStatus, closeJob, createJob, markOutworkItemsReceived } from "../src/lib/jobs/service";
import { createJobKit, addJobKitLinesBulk, applyJobKitToJob } from "../src/lib/job-kits/service";
import { allocateJobToPexInventory, createPexReturnJob } from "../src/lib/pex/service";
import { createGeneralRfq } from "../src/lib/rfq/service";
import { createPickSlipRequest } from "../src/lib/inventory/pick-requests";
import { createJobDimensionReport } from "../src/lib/specifications/service";
import { addStarterTestTemplates, completeTestReport, createTestReport, retestTestReport, updateTestReport } from "../src/lib/testing/service";
import type { TestLimit, TestSpec } from "../src/lib/testing/spec";
import { addFailureReportPhoto, createFailureReport, createFailureReportProfile, updateFailureReport, updateFailureReportPhoto } from "../src/lib/failure-reports/service";
import { addCommissionPayout, createCommissionLine, setCommissionFuel, setCommissionRepSetting } from "../src/lib/commissions/service";
import { COMMISSIONS_OPT_IN } from "../src/lib/commissions/access";
import { importCatBundle } from "../src/lib/training/imports";
import { assignCourses, createEmployee, savePosition } from "../src/lib/training/employees";
import { saveSettings, saveSigner } from "../src/lib/training/settings";
import { askMentor, completeLesson, startCourse, startQuiz, submitQuiz } from "../src/lib/training/learner";
import { answerMentor, decideCertificate, recordEffectiveness, signOffPractical } from "../src/lib/training/approvals";
import { checkSaIdNumber } from "../src/lib/training/model";
import { notifyUser, sendCompanyBroadcast } from "../src/lib/notifications/service";
import { createSupportTicket } from "../src/lib/support/service";

export type DemoRefs = {
  ctx: RequestContext;
  companyId: string;
  emailDomain: string;
  password: string;
  users: { admin: string; manager: string; sales: string; stores: string; mechanic: string };
  mechanicIds: Map<string, string>;
  repIds: Map<string, string>;
  customerIds: Map<string, string>;
  supplierIds: Map<string, string>;
  partIds: Map<string, string>;
  jobIds: Map<string, string>;
  step: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
  log: (message: string) => void;
};

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const ASSETS = join(__dirname, "demo-assets");
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const monthKey = (d: Date) => d.toISOString().slice(0, 7);

// A small seeded random generator so every rebuild of the demo gives the same figures.
let seed = 20261130;
function rand() {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}
const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
const between = (min: number, max: number) => Math.round(min + rand() * (max - min));

function asset(name: string) {
  return readFileSync(join(ASSETS, name));
}

/** Learner/staff context: same company and rights as the seed's admin context, acting as another user. */
function actingAs(ctx: RequestContext, userId: string, displayName: string, role: RequestContext["tenantRole"] = ctx.tenantRole): RequestContext {
  return { ...ctx, userId, displayName, tenantRole: role };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Finished jobs across the last twelve months (dashboard charts, reports, commissions)
// ---------------------------------------------------------------------------------------------------------------------------
const HISTORY_UNITS: Array<{ make: string; model: string; component: string; work: string }> = [
  { make: "Caterpillar", model: "336D", component: "Main hydraulic pump", work: "Hydraulic pump rebuild with new pistons, shoes and bearings." },
  { make: "Caterpillar", model: "988H", component: "Transmission", work: "Transmission overhaul: clutch packs, seals and bearings replaced." },
  { make: "Caterpillar", model: "D8T", component: "Final drive", work: "Final drive reseal, bearings and duo-cone seals replaced." },
  { make: "Komatsu", model: "PC450-8", component: "Swing motor", work: "Swing motor overhaul and swing brake reseal." },
  { make: "Komatsu", model: "WA600-6", component: "Torque converter", work: "Torque converter rebuild and stall test." },
  { make: "Komatsu", model: "HD785-7", component: "Wet brake pack", work: "Wet brake pack rebuild with new friction discs." },
  { make: "Volvo Construction Equipment", model: "A40G", component: "Front axle", work: "Front axle differential and hub rebuild." },
  { make: "Volvo Construction Equipment", model: "EC480D", component: "Boom cylinder", work: "Boom cylinder rod re-chrome and reseal." },
  { make: "Hitachi", model: "ZX670LC-5", component: "Travel motor", work: "Travel motor and reduction gearbox overhaul." },
  { make: "Hitachi", model: "EX1200-6", component: "Slew ring", work: "Slew ring bearing inspection and replacement." },
  { make: "Cummins", model: "QSK60", component: "Engine", work: "In-frame engine overhaul: liners, pistons and bearings." },
  { make: "Cummins", model: "QSX15", component: "Fuel injectors", work: "Injector replacement and overhead set." },
  { make: "Perkins", model: "1106D", component: "Cylinder head", work: "Cylinder head skim, valve grind and pressure test." },
];
const INVOICE_PREFIX = "RPS-INV-";
const historyIds = new Set<string>();

async function seedHistory(r: DemoRefs) {
  const { ctx, companyId, step } = r;
  const customers = [...r.customerIds.entries()];
  const reps = [...r.repIds.entries()];
  const mechanics = [...r.mechanicIds.values()];
  const made: Array<{ id: string; jobNumber: string; rep: string; repId: string; received: Date; delivered: Date; value: number }> = [];
  let invoiceNo = 4100;
  // Busier months recently, quieter mid-year; three to five finished jobs a month.
  const perMonth = [3, 3, 4, 3, 4, 4, 5, 4, 5, 5, 4, 3];
  for (let m = 11; m >= 0; m--) {
    for (let k = 0; k < perMonth[11 - m]; k++) {
      const unit = pick(HISTORY_UNITS);
      const [customerName, customerId] = pick(customers);
      const [repName, repId] = pick(reps);
      const received = daysAgo(m * 30 + between(14, 40));
      const delivered = new Date(received.getTime() + between(9, 26) * DAY);
      if (delivered.getTime() > Date.now() - 2 * DAY) continue;
      const warranty = rand() < 0.14;
      const value = between(28, 240) * 1000;
      invoiceNo += between(3, 9);
      const job = await step(`history job ${customerName}`, async () => {
        const created = (await createJob(ctx, {
          customerId,
          type: warranty ? "WARRANTY" : "STANDARD_REPAIR",
          machineMake: unit.make,
          machineModel: unit.model,
          machineSerial: `${unit.model.replace(/[^A-Z0-9]/gi, "").toUpperCase()}-${between(10000, 99999)}`,
          component: unit.component,
          description: unit.work,
          customerPo: warranty ? null : `PO-${between(10000, 99999)}`,
          dateReceived: isoDate(received),
          deliveryDate: isoDate(delivered),
          // Most jobs go out on or before the promised date; a few run late (the Reports on-time figure).
          etaDate: isoDate(new Date(delivered.getTime() + (rand() < 0.8 ? between(0, 4) : -between(2, 6)) * DAY)),
          invoiceNumber: warranty ? null : `${INVOICE_PREFIX}${invoiceNo}`,
          invoiceDate: warranty ? null : isoDate(delivered),
          isWarranty: warranty,
          stripMechanicId: pick(mechanics),
          buildMechanicId: pick(mechanics),
          salesRepresentativeId: repId,
        } as never)) as Any;
        await changeJobStatus(ctx, created.id, { status: "COMPLETE" } as never);
        const closing = delivered.getTime() < Date.now() - 20 * DAY;
        if (closing) await closeJob(ctx, created.id, { outcome: "Completed", closingNote: warranty ? "Warranty repair done; claim accepted by the supplier." : "Delivered and invoiced. Customer signed off." } as never);
        // Put the job back in time: created on the day it came in, finished on the delivery date.
        await prisma.job.update({ where: { id: created.id }, data: { createdAt: received, ...(closing ? { closedAt: new Date(delivered.getTime() + 2 * DAY) } : {}) } });
        await prisma.$executeRawUnsafe(`UPDATE "Job" SET "updatedAt" = $1 WHERE "id" = $2`, new Date(delivered.getTime() + 2 * DAY), created.id);
        historyIds.add(created.id);
        await prisma.$executeRawUnsafe(`UPDATE "JobActivity" SET "createdAt" = $1 WHERE "jobId" = $2`, delivered, created.id);
        await prisma.$executeRawUnsafe(`UPDATE "JobActivity" SET "createdAt" = $1 WHERE "jobId" = $2 AND "type"::text IN ('JOB_CREATED','CREATED')`, received, created.id);
        return prisma.job.findUniqueOrThrow({ where: { id: created.id }, select: { id: true, jobNumber: true, draftNumber: true } });
      });
      if (job && !warranty) made.push({ id: job.id, jobNumber: job.jobNumber ?? job.draftNumber ?? "", rep: repName, repId, received, delivered, value });
    }
  }
  return made;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Commissions
// ---------------------------------------------------------------------------------------------------------------------------
async function seedCommissions(r: DemoRefs, history: Awaited<ReturnType<typeof seedHistory>>) {
  const { ctx, companyId, step } = r;
  // Commissions is opt-in per Company Admin; switch it on for the demo admin.
  const membership = await prisma.companyMembership.findFirst({ where: { companyId, userId: r.users.admin } });
  if (membership) await prisma.membershipPermission.upsert({ where: { membershipId_permission: { membershipId: membership.id, permission: COMMISSIONS_OPT_IN } }, create: { membershipId: membership.id, permission: COMMISSIONS_OPT_IN, allowed: true }, update: { allowed: true } });

  const settings: Record<string, { rate: number; target: number }> = {
    "Ruan Smit": { rate: 10, target: 45000 },
    "Priya Naidoo": { rate: 8, target: 30000 },
    "Johan Botha": { rate: 5, target: 0 },
  };
  for (const [name, s] of Object.entries(settings)) {
    const id = r.repIds.get(name);
    if (id) await step(`commission rate ${name}`, () => setCommissionRepSetting(ctx, id, { ratePercent: s.rate, monthlyTarget: s.target, listUncapturedJobs: true }));
  }
  // Commission lines for every job invoiced this year (last year's are history).
  const since = Date.UTC(new Date().getUTCFullYear(), 0, 1);
  const recent = history.filter((h) => h.delivered.getTime() >= since);
  let n = 0;
  for (const h of recent) {
    n++;
    if (n % 6 === 0) continue; // a few jobs left uncaptured, so the "not captured yet" list has something in it
    const deposit = n % 4 === 0;
    const paidDays = between(18, 45);
    const paidOn = h.delivered.getTime() + paidDays * DAY < Date.now() ? isoDate(new Date(h.delivered.getTime() + paidDays * DAY)) : null;
    const invoices = deposit
      ? [
          { invoiceNumber: `${INVOICE_PREFIX}${h.jobNumber.replace(/\D/g, "")}A`, invoicedOn: isoDate(new Date(h.received.getTime() + 2 * DAY)), amountExVat: Math.round(h.value * 0.5), clientPaidOn: isoDate(new Date(h.received.getTime() + 9 * DAY)) },
          { invoiceNumber: `${INVOICE_PREFIX}${h.jobNumber.replace(/\D/g, "")}B`, invoicedOn: isoDate(h.delivered), amountExVat: h.value - Math.round(h.value * 0.5), clientPaidOn: paidOn },
        ]
      : [{ invoiceNumber: `${INVOICE_PREFIX}${h.jobNumber.replace(/\D/g, "")}`, invoicedOn: isoDate(h.delivered), amountExVat: h.value, clientPaidOn: paidOn }];
    const parts = Math.round(h.value * (0.32 + rand() * 0.18));
    const labour = Math.round(h.value * (0.12 + rand() * 0.08));
    await step(`commission line ${h.jobNumber}`, () =>
      createCommissionLine(ctx, {
        salesRepresentativeId: h.repId,
        jobId: h.id,
        jobReference: h.jobNumber || "Job",
        description: "Component repair",
        fuelCharge: between(0, 4) * 250,
        otherExpenses: n % 5 === 0 ? 1850 : 0,
        otherExpensesNote: n % 5 === 0 ? "Courier and crane hire" : null,
        agreedCommission: n % 9 === 0 ? 2500 : null,
        notes: n % 7 === 0 ? "Customer negotiated a 5% discount on labour." : null,
        invoices,
        costs: [
          { description: "Parts", amount: parts },
          { description: "Labour", amount: labour },
          ...(n % 3 === 0 ? [{ description: "Outwork (machining)", amount: Math.round(h.value * 0.06) }] : []),
        ],
      }),
    );
  }
  // Fuel used by each rep per month, and payouts for the months already settled.
  for (const [name, repId] of r.repIds) {
    for (let m = 0; m <= new Date().getUTCMonth(); m++) {
      const month = monthKey(new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - m, 15)));
      await step(`fuel ${name} ${month}`, () => setCommissionFuel(ctx, { salesRepresentativeId: repId, month, amount: between(18, 42) * 100 }));
      if (m >= 2) {
        const paidOn = isoDate(new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - m + 2, 0)));
        await step(`payout ${name} ${month}`, () => addCommissionPayout(ctx, { salesRepresentativeId: repId, month, amount: between(30, 95) * 100, paidOn, note: "Paid with the month-end salary run" }));
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Testing reports
// ---------------------------------------------------------------------------------------------------------------------------
function readingFor(limit: TestLimit | null, good: boolean, first: number | null = null): string | null {
  if (!limit || limit.type === "NA") return null;
  const jitter = () => (rand() - 0.5);
  switch (limit.type) {
    case "PLUS_MINUS": return String(Math.round((limit.nominal + (good ? jitter() * limit.tol : limit.tol * 1.6)) * 10) / 10);
    case "MIN": return String(Math.round((good ? limit.min * (1.05 + rand() * 0.2) : limit.min * 0.8) * 100) / 100);
    case "MAX": return String(Math.round((good ? limit.max * (0.6 + rand() * 0.3) : limit.max * 1.2) * 100) / 100);
    case "RANGE": return String(Math.round((good ? limit.min + (limit.max - limit.min) * (0.3 + rand() * 0.4) : limit.max * 1.15) * 10) / 10);
    case "BELOW_FIRST": return first === null ? null : String(Math.round(first - limit.amount - (good ? 5 + rand() * 15 : -20)));
    case "RECORD": return String(between(40, 95));
  }
  return null;
}

function buildReadings(spec: TestSpec, opts: { failRows?: number; fillShare?: number }) {
  const params: Record<string, { actual: string }> = {};
  const clutches: Record<string, { a?: { actual: string }; b?: { actual: string }; cells?: Record<string, { actual: string }> }> = {};
  let failLeft = opts.failRows ?? 0;
  const share = opts.fillShare ?? 1;
  const nextGood = () => { if (failLeft > 0 && rand() < 0.35) { failLeft--; return false; } return true; };
  for (const row of spec.parameters) {
    if (rand() > share) continue;
    const v = readingFor(row.limit, nextGood());
    if (v !== null) params[row.id] = { actual: v };
  }
  for (const row of spec.clutchRows) {
    if (rand() > share) continue;
    const cell: (typeof clutches)[string] = {};
    const a = readingFor(row.a, nextGood());
    if (a !== null) cell.a = { actual: a };
    const b = readingFor(row.b, nextGood(), a !== null ? Number(a) : null);
    if (b !== null) cell.b = { actual: b };
    for (const c of row.cells ?? []) {
      const v = readingFor(c.limit, nextGood());
      if (v !== null) (cell.cells ??= {})[c.id] = { actual: v };
    }
    if (cell.a || cell.b || cell.cells) clutches[row.id] = cell;
  }
  return { params, clutches };
}

async function seedTesting(r: DemoRefs) {
  const { ctx, companyId, step } = r;
  await step("starter test templates", () => addStarterTestTemplates(ctx));
  const templates = await prisma.testSpecTemplate.findMany({ where: { companyId }, orderBy: { createdAt: "asc" } });
  const testers = ["Bongani Nkosi", "Thabo Mokoena"];
  const jobsFor = [r.jobIds.get("transmission"), r.jobIds.get("cylinder"), r.jobIds.get("done")];
  const plan: Array<{ outcome: "PASS" | "FAIL_RETEST" | "PASS_NOTE" | "DRAFT"; daysAgo: number }> = [
    { outcome: "PASS", daysAgo: 40 },
    { outcome: "FAIL_RETEST", daysAgo: 12 },
    { outcome: "PASS_NOTE", daysAgo: 6 },
    { outcome: "DRAFT", daysAgo: 0 },
  ];
  let t = 0;
  for (const template of templates) {
    for (const p of plan) {
      t++;
      await step(`test report ${template.name} ${p.outcome}`, async () => {
        const jobId = t % 3 === 0 ? jobsFor[t % jobsFor.length] ?? null : null;
        const models = (template as Any).machineModels as string[];
        await createTestReport(ctx, { templateId: template.id, jobId, machineModel: models?.[0] || "777D", serialNumber: `SN${between(100000, 999999)}`, testDate: isoDate(daysAgo(p.daysAgo)), testType: p.outcome === "DRAFT" ? "After repair" : pick(["After repair", "Pre-delivery", "Customer witness"]) } as never);
        const row = await prisma.testReport.findFirstOrThrow({ where: { companyId }, orderBy: { createdAt: "desc" } });
        const spec = row.spec as unknown as TestSpec;
        const readings = buildReadings(spec, { failRows: p.outcome === "PASS" ? 0 : p.outcome === "DRAFT" ? 0 : 2, fillShare: p.outcome === "DRAFT" ? 0.55 : 1 });
        const comments =
          p.outcome === "PASS_NOTE" ? "Lube pressure slightly low at idle; within the OEM's field tolerance. Customer informed and accepted." :
          p.outcome === "FAIL_RETEST" ? "Out of spec on the first run. Modulating valve shimmed and retested." :
          p.outcome === "PASS" ? "All readings within specification." : "";
        await updateTestReport(ctx, row.id, { readings, testers, comments } as never);
        if (p.outcome === "DRAFT") return;
        await completeTestReport(ctx, row.id, { passOnComments: p.outcome === "PASS_NOTE" });
        if (p.outcome === "FAIL_RETEST") {
          await retestTestReport(ctx, row.id);
          const retest = await prisma.testReport.findFirstOrThrow({ where: { companyId }, orderBy: { createdAt: "desc" } });
          await updateTestReport(ctx, retest.id, { readings: buildReadings(spec, { failRows: 0 }), testers, comments: "Retest after adjustment: all readings within specification." } as never);
          await completeTestReport(ctx, retest.id);
        }
      });
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Failure reports
// ---------------------------------------------------------------------------------------------------------------------------
const REPORTS: Array<{
  job: string; photos: Array<{ file: string; caption: string; role?: "cover" | "intro" | "page"; marks?: unknown[] }>;
  ago: number; intro: string; comments: string; replace: string[]; repair: string[]; missing: string[]; warranty: "na" | "granted" | "declined"; site: string; plant: string;
}> = [
  {
    job: "pump", ago: 2, site: "Karoo North pit", plant: "EX-14", warranty: "na",
    intro: "The main hydraulic pump was received for inspection after the operator reported slow multi-function operation. The pump was stripped, cleaned and every part measured against the OEM limits.",
    comments: "The front bearing has spalled on the outer race, which allowed the rotating group to run off-centre and score the valve plate. Contamination found in the case drain. Recommend flushing the hydraulic system and replacing the case drain filter before refitting.",
    replace: ["Front and rear shaft bearings", "Valve plate", "Piston and shoe set (9)", "Complete seal kit"], repair: ["Swash plate lapped", "Housing bores honed"], missing: ["Case drain banjo bolt"],
    photos: [
      { file: "pump-housing.jpg", caption: "Pump as received", role: "cover" },
      { file: "bearing-spalled.jpg", caption: "Front bearing: spalling on the outer race", role: "intro", marks: [{ t: "ellipse", x1: 0.6, y1: 0.28, x2: 0.73, y2: 0.45, c: "#FF3B30", th: 3 }, { t: "text", x1: 0.62, y1: 0.18, text: "Spalling", c: "#FFE600" }] },
      { file: "gear-teeth.jpg", caption: "Charge pump gear: two damaged teeth", marks: [{ t: "arrow", x1: 0.8, y1: 0.1, x2: 0.7, y2: 0.2, c: "#FFE600", th: 2 }] },
      { file: "seal-kit.jpg", caption: "New seal kit laid out for the rebuild" },
    ],
  },
  {
    job: "cylinder", ago: 6, site: "Gqeberha yard", plant: "HX-07", warranty: "na",
    intro: "Stick cylinder received leaking past the rod seal. The rod was checked for straightness and the chrome inspected under magnification.",
    comments: "Deep axial scoring on the rod caused by a damaged wiper letting grit in. The rod is straight within 0.05 mm, so it will be ground and re-chromed rather than replaced.",
    replace: ["Rod seal, buffer seal and wiper", "Piston seals and wear rings"], repair: ["Rod ground and hard-chromed to size", "Gland bore polished"], missing: [],
    photos: [
      { file: "rod-scored.jpg", caption: "Scoring along the rod", role: "cover", marks: [{ t: "box", x1: 0.42, y1: 0.37, x2: 0.58, y2: 0.63, c: "#FF3B30", th: 3 }, { t: "text", x1: 0.43, y1: 0.31, text: "Scored area", c: "#FFE600" }] },
      { file: "seal-kit.jpg", caption: "Seals removed: wiper lip torn" },
    ],
  },
  {
    job: "turbo", ago: 15, site: "East London depot", plant: "DZ-03", warranty: "declined",
    intro: "Turbocharger removed after a loss of power and blue smoke under load.",
    comments: "Compressor wheel blades damaged by a foreign object entering through a split intake hose. Not a manufacturing fault, so the warranty claim was declined by the supplier.",
    replace: ["Turbocharger (exchange unit)", "Intake hose and clamps"], repair: [], missing: [],
    photos: [{ file: "turbo-wheel.jpg", caption: "Compressor wheel: impact damage on two blades", role: "cover", marks: [{ t: "arrow", x1: 0.78, y1: 0.12, x2: 0.66, y2: 0.22 }, { t: "arrow", x1: 0.22, y1: 0.78, x2: 0.33, y2: 0.66 }] }],
  },
  {
    job: "warranty", ago: 4, site: "Coastline main site", plant: "HX-22", warranty: "granted",
    intro: "Swing bearing failed 1 400 hours after being fitted by Ridgeline. Unit stripped for a warranty assessment with the supplier present.",
    comments: "Race damage consistent with a hardening defect in the bearing. Supplier accepted the claim and supplied a replacement bearing free of charge.",
    replace: ["Swing bearing", "Mounting bolts (36)"], repair: ["Mounting faces skimmed"], missing: [],
    photos: [
      { file: "final-drive.jpg", caption: "Bearing housing as stripped", role: "cover" },
      { file: "bearing-spalled.jpg", caption: "Race damage", marks: [{ t: "ellipse", x1: 0.6, y1: 0.28, x2: 0.73, y2: 0.45, c: "#FF3B30", th: 3 }] },
    ],
  },
  {
    job: "injectors", ago: 8, site: "Steelpoort plant", plant: "HT-31", warranty: "na",
    intro: "Engine removed for injector replacement after high fuel consumption and black smoke.",
    comments: "Two injectors were found with eroded tips and carbon build-up, causing poor atomisation. All six replaced as a set; cylinder head sent out for machining.",
    replace: ["Injectors (6)", "Injector sleeves (6)", "Head gasket set"], repair: ["Cylinder head skimmed and pressure tested"], missing: [],
    photos: [{ file: "injector-tips.jpg", caption: "Injectors as removed: numbers 3 and 5 eroded", role: "cover", marks: [{ t: "ellipse", x1: 0.4, y1: 0.55, x2: 0.46, y2: 0.66 }, { t: "ellipse", x1: 0.69, y1: 0.55, x2: 0.75, y2: 0.66 }] }],
  },
];

async function seedFailureReports(r: DemoRefs) {
  const { ctx, step } = r;
  const logo = `data:image/png;base64,${asset("ridgeline-logo.png").toString("base64")}`;
  await step("failure report profile", () =>
    createFailureReportProfile(ctx, {
      name: "Ridgeline Plant Services", legalName: "Ridgeline Plant Services (Pty) Ltd", logoData: logo, logoAspect: 3.6, accent: "#0F766E", dark: "#1F2933", headerStyle: "light",
      details: { address: "14 Industria Road, Germiston, 1401", phone: "011 555 0100", email: `workshop@${r.emailDomain}`, website: "www.ridgelineplant.example", coreg: "2020/123456/07", vat: "4123456789" },
      footer: "Ridgeline Plant Services - component rebuilds you can trust", showDetails: true, isDefault: true,
    }),
  );
  for (const rep of REPORTS) {
    const jobId = r.jobIds.get(rep.job);
    if (!jobId) continue;
    await step(`failure report ${rep.job}`, async () => {
      const report = (await createFailureReport(ctx, { jobId })) as Any;
      const id = report.id ?? report.report?.id;
      await updateFailureReport(ctx, id, {
        fields: { date_report: isoDate(daysAgo(rep.ago)), site: rep.site, plant: rep.plant, artisan: pick(["Bongani Nkosi", "Thabo Mokoena", "Sipho Dlamini"]), doc_no: "RPS/QC/FR/02", intro: rep.intro, comments: rep.comments, notes: "Measurements recorded on the job's dimension report." },
        warranty: rep.warranty, perPage: 2, replace: rep.replace, repair: rep.repair, missing: rep.missing,
      });
      const when = daysAgo(rep.ago);
      for (const photo of rep.photos) {
        const before = await prisma.failureReportPhoto.findMany({ where: { reportId: id }, select: { id: true } });
        await addFailureReportPhoto(ctx, id, { fileName: photo.file, mimeType: "image/jpeg", contentBase64: asset(photo.file).toString("base64"), width: 1200, height: 900, caption: photo.caption, role: photo.role ?? "page" });
        if (photo.marks) {
          const added = await prisma.failureReportPhoto.findFirst({ where: { reportId: id, id: { notIn: before.map((b) => b.id) } } });
          if (added) await updateFailureReportPhoto(ctx, id, added.id, { marks: photo.marks });
        }
      }
      await prisma.$executeRawUnsafe(`UPDATE "FailureReport" SET "createdAt" = $1, "updatedAt" = $2 WHERE "id" = $3`, new Date(when.getTime() - DAY), when, id);
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Tech Training
// ---------------------------------------------------------------------------------------------------------------------------
function saId(birth: string, seq: number): string {
  const base = `${birth}${String(5000 + seq).padStart(4, "0")}08`;
  for (let d = 0; d <= 9; d++) if (checkSaIdNumber(`${base}${d}`).valid) return `${base}${d}`;
  throw new Error("No valid ID check digit");
}

// Certificates the learners earned that the seed then approves (the rest stay waiting for approval).
const approveList: string[] = [];

type Plan = { certified?: number; awaiting?: number; failed?: number; inProgress?: number; mentor?: boolean };
const PEOPLE: Array<{ first: string; last: string; birth: string; position: string; no: string; loginKey?: "mechanic" | "manager" | "admin"; plan: Plan }> = [
  { first: "Bongani", last: "Nkosi", birth: "880412", position: "Diesel Mechanic", no: "RPS-014", loginKey: "mechanic", plan: { certified: 2, awaiting: 1, inProgress: 1 } },
  { first: "Thabo", last: "Mokoena", birth: "910923", position: "Diesel Mechanic", no: "RPS-021", plan: { certified: 1, failed: 1 } },
  { first: "Pieter", last: "Venter", birth: "850117", position: "Hydraulic Fitter", no: "RPS-009", plan: { certified: 2, awaiting: 2 } },
  { first: "Sipho", last: "Dlamini", birth: "930305", position: "Hydraulic Fitter", no: "RPS-027", plan: { inProgress: 2, mentor: true } },
  { first: "Lindiwe", last: "Mahlangu", birth: "990811", position: "Apprentice", no: "RPS-033", plan: { certified: 1, inProgress: 1, mentor: true } },
  { first: "Kagiso", last: "Molefe", birth: "010220", position: "Apprentice", no: "RPS-035", plan: { awaiting: 1 } },
  { first: "Jaco", last: "Pretorius", birth: "870630", position: "Auto Electrician", no: "RPS-018", plan: { certified: 3 } },
  { first: "Ayanda", last: "Zungu", birth: "950104", position: "Auto Electrician", no: "RPS-029", plan: { failed: 1, inProgress: 1 } },
  { first: "Marius", last: "Coetzee", birth: "790915", position: "Workshop Foreman", no: "RPS-003", plan: { certified: 2 } },
  { first: "Nomvula", last: "Sithole", birth: "000507", position: "Apprentice", no: "RPS-036", plan: {} },
  // The demo's own logins, so "My training" and revision cards show something for the admin and the manager as well.
  { first: "Werner", last: "du Plessis", birth: "780322", position: "Workshop Foreman", no: "RPS-002", loginKey: "manager", plan: { certified: 2, inProgress: 1 } },
  { first: "Nadia", last: "Fourie", birth: "840719", position: "Workshop Foreman", no: "RPS-001", loginKey: "admin", plan: { certified: 1, awaiting: 1, inProgress: 1 } },
];

async function seedTraining(r: DemoRefs) {
  const { ctx, companyId, step, log } = r;
  await step("training settings", () => saveSettings(ctx, { certificatePrefix: "RPS", defaultPassMark: 80, defaultMaxAttempts: 3, escalationDays: 5, effectivenessDays: 30, retentionYears: 10 }));
  await step("training signer", () => saveSigner(ctx, { title: "Training Manager", signature: null }));
  log("  importing the Cat Basics courses...");
  await step("import courses", () => importCatBundle(ctx, {}));
  const courses = await prisma.trainingCourse.findMany({ where: { companyId, status: "PUBLISHED" }, orderBy: { code: "asc" }, select: { id: true, code: true, title: true, liveRevisionId: true, completionMode: true } });
  if (!courses.length) return;
  const byPrefix = (...prefixes: string[]) => courses.filter((c) => prefixes.some((p) => c.code.startsWith(p))).map((c) => c.id);
  const positions: Record<string, string[]> = {
    "Diesel Mechanic": byPrefix("FDE", "DRIVETRAIN", "ELEC-A"),
    "Hydraulic Fitter": byPrefix("HYD", "FDE"),
    "Auto Electrician": byPrefix("ELEC"),
    "Apprentice": byPrefix("FDE", "HYD-1"),
    "Workshop Foreman": courses.slice(0, 4).map((c) => c.id),
  };
  const positionIds = new Map<string, string>();
  for (const [name, ids] of Object.entries(positions)) {
    const row = await step(`position ${name}`, () => savePosition(ctx, null, { name, requiredCourseIds: ids.length ? ids : courses.slice(0, 2).map((c) => c.id) }));
    if (row) positionIds.set(name, row.id);
  }

  // Employees. Each gets a (USER) login so their own progress can be driven through the learner screens; the mechanic demo login
  // is linked to Bongani so "Mechanic" in the demo banner sees his own training.
  const passwordHash = await hashPassword(r.password);
  const manager = { id: r.users.manager, name: "Werner du Plessis" };
  let seq = 0;
  for (const p of PEOPLE) {
    seq++;
    const positionId = positionIds.get(p.position);
    if (!positionId) continue;
    const email = `${p.first}.${p.last}`.toLowerCase().replace(/\s+/g, "") + `@${r.emailDomain}`;
    let userId = p.loginKey ? r.users[p.loginKey] : null;
    if (!userId) {
      const user = await prisma.userIdentity.upsert({ where: { email }, create: { email, displayName: `${p.first} ${p.last}`, passwordHash, active: true }, update: { displayName: `${p.first} ${p.last}`, active: true } });
      await prisma.companyMembership.create({ data: { userId: user.id, companyId, role: "USER" } }).catch(() => undefined);
      userId = user.id;
    }
    const emp = await step(`employee ${p.first}`, () =>
      // The manager reports to the admin; everyone else to the manager.
      createEmployee(ctx, { firstName: p.first, surname: p.last, idNumber: saId(p.birth, seq), email, positionId, employeeNo: p.no, managerUserId: p.loginKey === "manager" ? r.users.admin : p.loginKey === "admin" ? null : manager.id, userId, enrolRequired: true, dueDays: 45, courseAccess: "ALL" }),
    );
    if (!emp) continue;
    const employeeId = (emp as Any).id as string;
    // Spread the start of everyone's training over the last few months.
    await prisma.trainingEnrolment.updateMany({ where: { employeeId }, data: { createdAt: daysAgo(between(40, 120)) } }).catch(() => undefined);
    const required = (positions[p.position] ?? []).slice();
    const others = courses.map((c) => c.id).filter((id) => !required.includes(id));
    // An extra course with a due date in the past for some, so the compliance screen shows overdue work.
    if (seq % 3 === 0 && others.length) await step(`assign overdue ${p.first}`, () => assignCourses(ctx, { employeeIds: [employeeId], courseIds: [others[seq % others.length]], dueDate: isoDate(daysAgo(between(3, 20))) }));
    await driveLearner(r, actingAs(ctx, userId, `${p.first} ${p.last}`, "USER"), employeeId, [...required, ...others], p.plan);
  }

  // Approvals by the manager and admin: approve most certificates, send one back, leave the rest waiting.
  const pending = await prisma.trainingCertificate.findMany({ where: { companyId, status: "PENDING" }, include: { employee: true }, orderBy: { requestedAt: "asc" } });
  const toApprove = new Set<string>(approveList);
  const managerCtx = actingAs(ctx, manager.id, manager.name, "MANAGER");
  let sentBack = false;
  for (const cert of pending) {
    if (!toApprove.has(cert.id)) continue;
    if (!sentBack && cert.employee.firstName === "Thabo") {
      sentBack = true;
      await step("send back certificate", () => decideCertificate(managerCtx, cert.id, { decision: "REJECT", comment: "Please redo the practical on the clutch pack with Marius before this is signed." }));
      continue;
    }
    const decider = cert.employee.userId === manager.id ? ctx : cert.employee.userId === r.users.admin ? managerCtx : rand() < 0.5 ? managerCtx : ctx;
    await step(`approve ${cert.certNo}`, () => decideCertificate(decider, cert.id, { decision: "APPROVE", comment: "Competent. Observed on the job.", checklist: { lessons: true, quiz: true, practical: true } }));
  }
  // An effectiveness review on some of the approved certificates.
  const valid = await prisma.trainingCertificate.findMany({ where: { companyId, status: "VALID" }, orderBy: { requestedAt: "asc" } });
  for (const [i, cert] of valid.entries()) {
    if (i % 2 === 1) await step("effectiveness review", () => recordEffectiveness(ctx, cert.id, { competent: true, comment: "Applied the procedure correctly on the next three jobs without help." }));
  }
  // Practical tasks signed off where a course has them.
  const practical = await prisma.trainingLesson.findMany({ where: { revisionId: { in: courses.map((c) => c.liveRevisionId!).filter(Boolean) }, practicalTask: { not: "" } }, select: { stableKey: true, revisionId: true }, take: 20 });
  const enrolments = await prisma.trainingEnrolment.findMany({ where: { companyId, status: { in: ["CERTIFIED", "AWAITING_APPROVAL"] } }, select: { id: true, revisionId: true }, take: 12 });
  for (const en of enrolments) {
    const task = practical.find((l) => l.revisionId === en.revisionId);
    if (task) await step("practical sign-off", () => signOffPractical(ctx, { enrolmentId: en.id, lessonKey: task.stableKey, jobRef: pick(["DEMO-0004", "DEMO-0005", "DEMO-0001"]), comment: "Done on a customer unit under supervision." }));
  }
  // Answer one of the mentor questions; leave the other waiting.
  const question = await prisma.trainingMentorQuestion.findFirst({ where: { companyId }, orderBy: { createdAt: "asc" } });
  if (question) await step("answer mentor", () => answerMentor(managerCtx, question.id, { answer: "Good question. Always release the stored pressure first: shut down, lower the attachments, then cycle the controls with the key on. Come and find me and we'll do it together on the 349F in bay 2." }));
}

async function driveLearner(r: DemoRefs, learner: RequestContext, employeeId: string, courseIds: string[], plan: Plan) {
  const { companyId, step } = r;
  const queue = courseIds.slice();
  const take = () => queue.shift();
  const quizCourses = await prisma.trainingCourse.findMany({ where: { id: { in: courseIds } }, select: { id: true, liveRevisionId: true, completionMode: true } });
  const mode = new Map(quizCourses.map((c) => [c.id, c]));

  const doLessons = async (courseId: string, share = 1) => {
    await startCourse(learner, courseId);
    const course = mode.get(courseId);
    if (!course?.liveRevisionId) return;
    const lessons = await prisma.trainingLesson.findMany({ where: { revisionId: course.liveRevisionId }, orderBy: [{ chapterKey: "asc" }, { stableKey: "asc" }], select: { stableKey: true } });
    const count = Math.max(1, Math.round(lessons.length * share));
    for (const l of lessons.slice(0, count)) await completeLesson(learner, courseId, l.stableKey, { safetyConfirmed: true });
    const enrolment = await prisma.trainingEnrolment.findFirst({ where: { companyId, employeeId, courseId } });
    if (enrolment) await prisma.trainingEnrolment.update({ where: { id: enrolment.id }, data: { activeSeconds: between(1800, 9000), lastSeenAt: daysAgo(between(1, 12)) } });
    return lessons;
  };
  const doQuiz = async (courseId: string, pass: boolean) => {
    const quiz = (await startQuiz(learner, courseId, { kind: "FINAL" })) as Any;
    const questions = await prisma.trainingQuestion.findMany({ where: { id: { in: quiz.questions.map((q: Any) => q.id) } }, select: { id: true, answer: true, options: true } });
    const answers: Record<string, number[]> = {};
    questions.forEach((q, idx) => {
      const right = q.answer as number[];
      const wrongPick = [((right[0] ?? 0) + 1) % Math.max(2, (q.options as unknown[]).length)];
      // Passing: one or two slips. Failing: about half wrong.
      answers[q.id] = pass ? (idx === 3 ? wrongPick : right) : (idx % 2 === 0 ? wrongPick : right);
    });
    return submitQuiz(learner, quiz.attemptId, { answers });
  };
  const finish = async (label: string, pass: boolean, approve: boolean) => {
    for (let guard = 0; guard < 6; guard++) {
      const courseId = take();
      if (!courseId) return;
      const course = mode.get(courseId);
      if (course?.completionMode !== "QUIZ_CERTIFICATE") continue;
      const ok = await step(label, async () => {
        await doLessons(courseId);
        await doQuiz(courseId, pass);
        return true;
      });
      if (ok && approve) {
        const cert = await prisma.trainingCertificate.findFirst({ where: { companyId, employeeId, courseId, status: "PENDING" } });
        if (cert) approveList.push(cert.id);
      }
      return;
    }
  };
  for (let k = 0; k < (plan.certified ?? 0); k++) await finish("certified course", true, true);
  for (let k = 0; k < (plan.awaiting ?? 0); k++) await finish("awaiting approval", true, false);
  for (let k = 0; k < (plan.failed ?? 0); k++) await finish("failed attempt", false, false);
  for (let k = 0; k < (plan.inProgress ?? 0); k++) {
    const courseId = take();
    if (!courseId) break;
    const lessons = await step("course in progress", () => doLessons(courseId, 0.3 + rand() * 0.4));
    if (plan.mentor && k === 0 && lessons && lessons.length) {
      await step("mentor question", () => askMentor(learner, courseId, lessons[Math.min(1, lessons.length - 1)].stableKey, { question: "When we bleed down the accumulator before opening a line, how do we confirm that all the stored pressure is gone?" }));
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Workshop extras: inside jobs, kits, PEX, outwork, RFQs, pick request, dimension reports
// ---------------------------------------------------------------------------------------------------------------------------
async function seedWorkshop(r: DemoRefs) {
  const { ctx, companyId, step } = r;
  // Inside jobs ("jobs within a job") on the injector job: the head and the boom cylinder are tracked separately.
  const injectors = r.jobIds.get("injectors");
  if (injectors) {
    await step("job item head", () => addJobItem(ctx, injectors, { component: "Cylinder head", componentModel: "QSK19", componentSerial: "HD-55210", workRequested: "Skim, pressure test and recut valve seats.", conditionOnReceipt: "Head gasket blown between cylinders 3 and 4.", machineMake: "Cummins", machineModel: "QSK19" }));
    await step("job item cylinder", () => addJobItem(ctx, injectors, { type: "PARTIAL_REPAIR", component: "Boom cylinder", componentModel: "PC1250 boom", componentSerial: "BC-88124", workRequested: "Reseal only. Rod in good condition.", conditionOnReceipt: "Leaking at the gland." }));
    // New inside jobs start at the first stage, and a job with inside jobs follows them; move them along with the job.
    const items = await prisma.jobItem.findMany({ where: { companyId, jobId: injectors }, orderBy: { sequence: "asc" }, select: { id: true, component: true } });
    for (const item of items) {
      const status = item.component === "Boom cylinder" ? "TESTING" : "ASSEMBLY";
      await step(`job item status ${item.component}`, () => updateJobItem(ctx, injectors, item.id, { status }));
    }
  }

  // Job kits.
  const kits: Array<{ name: string; description: string; make: string; model: string; lines: string; applyTo?: string }> = [
    { name: "349F main pump rebuild", description: "Everything needed for a standard rebuild of the 349F main hydraulic pump.", make: "Caterpillar", model: "349F", lines: "HP-SK349, 2\nDT-BRG-22220, 2\nDT-OILSEAL-90, 4\nHP-FILT-HY, 1" },
    { name: "2000 hour service - Komatsu dozer", description: "Filters and consumables for the 2000 hour service.", make: "Komatsu", model: "D65PX-16", lines: "EN-OIL-FILT, 2\nEN-FUEL-FILT, 2\nHP-FILT-HY, 1\nMS-GREASE-CART, 2" },
    { name: "Undercarriage refresh - PC300", description: "Rollers, idlers and sprockets for a PC300 undercarriage.", make: "Komatsu", model: "PC300LC-8", lines: "UC-ROLLER-T, 10\nUC-IDLER, 2\nUC-SPROCKET, 2" },
    { name: "QSK19 top end", description: "Injectors and gaskets for a QSK19 top-end overhaul.", make: "Cummins", model: "QSK19", lines: "EN-INJ-QSK, 6\nEN-GASKET-SET, 1\nEN-OIL-FILT, 2", applyTo: "enquiry" },
  ];
  for (const k of kits) {
    await step(`job kit ${k.name}`, async () => {
      const kit = (await createJobKit(ctx, { name: k.name, description: k.description, machineMake: k.make, machineModel: k.model })) as Any;
      await addJobKitLinesBulk(ctx, kit.id, { bulkLines: k.lines });
      const jobId = k.applyTo ? r.jobIds.get(k.applyTo) : null;
      if (jobId) await applyJobKitToJob(ctx, jobId, kit.id);
    });
  }

  // PEX: two more exchange units supplied, a return job for the first supply, and units in the exchange pool.
  const pool = await step("pex pool customer", async () => (await createMaster(ctx, "customers", { name: "Ridgeline Exchange Pool", accountCode: "RPS-PEX", currencyCode: "ZAR", mainTelephone: "011 555 0100" })) as Any);
  const pexSupplies: Array<{ customer: string; model: string; component: string; status: string; ago: number }> = [
    { customer: "Northern Aggregate Mining", model: "966H", component: "966H transmission (PEX exchange)", status: "DELIVERED_AWAITING_PAYMENT", ago: 26 },
    { customer: "Platinum Ridge Mining", model: "QSK19", component: "QSK19 cylinder head (PEX exchange)", status: "COMPLETE", ago: 44 },
  ];
  for (const s of pexSupplies) {
    const customerId = r.customerIds.get(s.customer);
    if (!customerId) continue;
    await step(`pex supply ${s.model}`, async () => {
      const job = (await createJob(ctx, { customerId, type: "PEX_SUPPLY", machineMake: s.model === "QSK19" ? "Cummins" : "Caterpillar", machineModel: s.model, component: s.component, description: `Supply an exchange ${s.component.replace(" (PEX exchange)", "")}; the customer's unit comes back as the core.`, dateReceived: isoDate(daysAgo(s.ago)), customerPo: `PO-${between(10000, 99999)}`, deliveryDate: isoDate(daysAgo(s.ago - 3)) } as never)) as Any;
      await changeJobStatus(ctx, job.id, { status: s.status } as never);
      await prisma.job.update({ where: { id: job.id }, data: { createdAt: daysAgo(s.ago) } });
      // Completing a supply can already open its return job; only create one when there is none yet.
      const record = await prisma.pexRecord.findFirst({ where: { companyId, supplyJobId: job.id }, select: { returnJobId: true } });
      const returnJobId = record?.returnJobId ?? ((await createPexReturnJob(ctx, job.id)) as Any)?.id;
      if (returnJobId && s.status === "COMPLETE") await changeJobStatus(ctx, returnJobId, { status: "STRIPPING" } as never).catch(() => undefined);
    });
  }
  const firstSupply = r.jobIds.get("pexsupply");
  if (firstSupply) await step("pex return job", () => createPexReturnJob(ctx, firstSupply));
  if (pool?.id) {
    const units: Array<{ model: string; component: string; status: string }> = [
      { model: "349F", component: "Main hydraulic pump (exchange unit)", status: "COMPLETE" },
      { model: "966H", component: "Torque converter (exchange unit)", status: "COMPLETE" },
      { model: "D6R", component: "Turbocharger (exchange unit)", status: "ASSEMBLY" },
      { model: "PC300LC-8", component: "Final drive (exchange unit)", status: "STRIPPING" },
    ];
    for (const u of units) {
      await step(`pex unit ${u.model}`, async () => {
        const job = (await createJob(ctx, { customerId: pool.id, type: "STANDARD_REPAIR", machineMake: u.model.startsWith("PC") ? "Komatsu" : "Caterpillar", machineModel: u.model, component: u.component, description: `Rebuild ${u.component.toLowerCase()} for the exchange pool.`, dateReceived: isoDate(daysAgo(between(10, 60))) } as never)) as Any;
        await changeJobStatus(ctx, job.id, { status: u.status } as never);
        await allocateJobToPexInventory(ctx, job.id);
      });
    }
  }

  // Outwork: more work at outside machine shops, one already back.
  const pump = r.jobIds.get("pump");
  const cylinder = r.jobIds.get("cylinder");
  const hydraulics = r.supplierIds.get("Highveld Hydraulics");
  const machining = r.supplierIds.get("Northern Machining Works");
  if (pump && hydraulics) await step("outwork pump", () => addOutworkItems(ctx, pump, { supplierId: hydraulics, dateSentOut: isoDate(daysAgo(3)), lines: [{ description: "Pump test bench: flow and pressure test after rebuild", quantity: 1 }] }));
  if (cylinder && machining) {
    await step("outwork cylinder", async () => {
      await addOutworkItems(ctx, cylinder, { supplierId: machining, dateSentOut: isoDate(daysAgo(11)), lines: [{ description: "Stick cylinder rod: grind and hard-chrome", quantity: 1 }, { description: "Gland: machine new seal grooves", quantity: 1 }] });
      const items = await prisma.outworkItem.findMany({ where: { companyId, jobId: cylinder }, select: { id: true } });
      if (items.length) await markOutworkItemsReceived(ctx, cylinder, { itemIds: items.map((i) => i.id), receivedDate: isoDate(daysAgo(4)) });
    });
  }

  // General RFQs (not tied to a job).
  const rfqs: Array<{ supplier: string; text: string; qty: number; status: "SENT" | "RECEIVED" | "SKIPPED"; notes: string }> = [
    { supplier: "Cape Bearing & Seal", text: "Price and lead time: SKF 22220 E spherical roller bearings x 10 for stock.", qty: 10, status: "SENT", notes: "Asked for delivery to Germiston." },
    { supplier: "Transvaal Engine Parts", text: "QSK19 injector sets x 2 and gasket sets x 2.", qty: 4, status: "RECEIVED", notes: "Quote received: R 142 300 ex VAT, 5 working days." },
    { supplier: "Highveld Hydraulics", text: "Rexroth A8V107 rotating groups x 2.", qty: 2, status: "SKIPPED", notes: "Bought from Iron Range instead - better lead time." },
  ];
  for (const q of rfqs) {
    const supplierId = r.supplierIds.get(q.supplier);
    if (supplierId) await step(`general rfq ${q.supplier}`, () => createGeneralRfq(ctx, { supplierId, partsDescription: q.text, quantityOutstanding: q.qty, status: q.status, notes: q.notes }));
  }

  // A mechanic asking the stores for parts.
  const mechanicCtx = actingAs(ctx, r.users.mechanic, "Bongani Nkosi", "USER");
  const grease = r.partIds.get("MS-GREASE-CART");
  const filter = r.partIds.get("EN-OIL-FILT");
  if (pump && grease && filter) await step("pick request", () => createPickSlipRequest(mechanicCtx, { jobId: pump, lines: [{ partId: grease, quantity: 2 }, { partId: filter, quantity: 1 }], note: "For the test run on Friday." }));

  // Dimension reports.
  if (cylinder) {
    await step("dimension report cylinder", () =>
      createJobDimensionReport(ctx, cylinder, {
        reportDate: isoDate(daysAgo(9)), drawingNumber: "HIT-ZX350-STK-01", machine: "Hitachi ZX350LC-5", component: "Stick cylinder", measuredBy: "Pieter Venter", operator: "Bongani Nkosi", instrument: "Mitutoyo 0-150 mm micrometer, bore gauge", notes: "Rod measured at three points along its length.",
        lines: [
          { phase: "ARRIVED", partNumber: "ROD-350", description: "Piston rod", outerDiameter: "99.82", innerDiameter: "", length: "1820", tolerance: "100.00 -0.05", additionalMeasured: "Scored 120 mm from the eye", accepted: false },
          { phase: "ARRIVED", partNumber: "TUBE-350", description: "Barrel bore", outerDiameter: "", innerDiameter: "140.06", length: "1790", tolerance: "140.00 +0.10", additionalMeasured: "", accepted: true },
          { phase: "AFTER_MACHINING", partNumber: "ROD-350", description: "Piston rod after chrome", outerDiameter: "99.98", innerDiameter: "", length: "1820", tolerance: "100.00 -0.05", additionalMeasured: "Straight within 0.04 mm", accepted: true },
        ],
      }),
    );
  }
  if (pump) {
    await step("dimension report pump", () =>
      createJobDimensionReport(ctx, pump, {
        reportDate: isoDate(daysAgo(5)), drawingNumber: "A8V107-SHAFT", machine: "Caterpillar 349F", component: "Main hydraulic pump", measuredBy: "Bongani Nkosi", operator: "", instrument: "Outside micrometer", notes: "",
        lines: [
          { phase: "ARRIVED", partNumber: "SHAFT-A8V", description: "Drive shaft bearing journal", outerDiameter: "54.97", innerDiameter: "", length: "", tolerance: "55.00 -0.02", additionalMeasured: "Fretting on the journal", accepted: false },
          { phase: "ARRIVED", partNumber: "VP-A8V", description: "Valve plate thickness", outerDiameter: "", innerDiameter: "", length: "17.86", tolerance: "18.00 -0.10", additionalMeasured: "Scored", accepted: false },
        ],
      }),
    );
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Timeline: everything above was made "now"; spread it back over the days and weeks it would really have taken, so lists,
// day counters and the dashboard read like a working business (ETAs due and overdue, parts waiting, a job or two stuck).
// ---------------------------------------------------------------------------------------------------------------------------
async function seedTimeline(r: DemoRefs) {
  const { companyId, step } = r;
  const sql = (query: string, ...values: unknown[]) => prisma.$executeRawUnsafe(query, ...values);
  // All dates are worked out here and passed in, so the database server's time zone never matters.
  const mainJobs = new Set(r.jobIds.values());
  const active = await prisma.job.findMany({ where: { companyId, id: { notIn: [...historyIds] } }, select: { id: true, createdAt: true, dateReceived: true } });
  for (const job of active) {
    const fresh = job.createdAt.getTime() > Date.now() - 10 * 60_000; // made by this seed run and not dated yet
    const start = !fresh ? job.createdAt : job.dateReceived ?? daysAgo(between(1, 4));
    const next = new Date(start.getTime() + DAY);
    // The jobs people are working on now were touched in the last day or so, so they lead the Jobs & WIP list (sorted by update).
    const touched = mainJobs.has(job.id) ? new Date(Date.now() - between(1, 30) * 3_600_000) : new Date(Math.min(Date.now() - 2 * 3_600_000, start.getTime() + 2 * DAY));
    await step("timeline job", async () => {
      await sql(`UPDATE "Job" SET "createdAt" = $1, "updatedAt" = $2 WHERE "id" = $3`, start, touched, job.id);
      await sql(`UPDATE "JobActivity" SET "createdAt" = $1 WHERE "jobId" = $2`, next, job.id);
      await sql(`UPDATE "JobActivity" SET "createdAt" = $1 WHERE "jobId" = $2 AND "type"::text IN ('JOB_CREATED','CREATED')`, start, job.id);
      await sql(`UPDATE "JobPartLine" SET "createdAt" = $1 WHERE "jobId" = $2`, next, job.id);
      await sql(`UPDATE "OutworkItem" SET "createdAt" = GREATEST("createdAt" - interval '0 day', $1) WHERE "jobId" = $2 AND "createdAt" > $1`, next, job.id).catch(() => undefined);
    });
  }
  // Two jobs waiting on the customer for over two weeks: the dashboard's "stuck" card.
  for (const [key, days] of [["swing", 16], ["warranty", 15]] as const) {
    const id = r.jobIds.get(key);
    if (id) {
      await sql(`UPDATE "Job" SET "createdAt" = $1 WHERE "id" = $2`, daysAgo(days + 2), id);
      await sql(`UPDATE "JobActivity" SET "createdAt" = $1 WHERE "jobId" = $2`, daysAgo(days), id);
      await sql(`UPDATE "JobPartLine" SET "createdAt" = $1 WHERE "jobId" = $2`, daysAgo(days), id);
    }
  }
  // Mechanic ETAs: two jobs past their ETA, a few due this week.
  const etas: Array<[string, number]> = [["injectors", -3], ["cylinder", -1], ["pump", 4], ["waitingparts", 2], ["undercarriage", 6], ["field1", 1], ["transmission", 0]];
  for (const [key, days] of etas) {
    const id = r.jobIds.get(key);
    if (id) await sql(`UPDATE "Job" SET "mechanicEtaDate" = $1 WHERE "id" = $2`, new Date(Date.now() + days * DAY), id).catch(() => undefined);
  }
  // PEX units, RFQs, tests: dated over the last weeks.
  const pex = await prisma.pexRecord.findMany({ where: { companyId }, select: { id: true, returnJobId: true, supplyJobId: true } });
  for (const rec of pex) {
    const jobId = rec.returnJobId ?? rec.supplyJobId;
    const job = jobId ? await prisma.job.findUnique({ where: { id: jobId }, select: { createdAt: true, dateReceived: true } }) : null;
    const when = job?.dateReceived ?? job?.createdAt ?? daysAgo(between(5, 30));
    await sql(`UPDATE "PexRecord" SET "createdAt" = $1 WHERE "id" = $2`, when, rec.id).catch(() => undefined);
    await sql(`UPDATE "PexRecord" SET "returnDate" = $1 WHERE "id" = $2 AND "returnDate" IS NOT NULL`, when, rec.id).catch(() => undefined);
  }
  const spread = async (table: string, minDays: number, maxDays: number) => {
    const rows = await prisma.$queryRawUnsafe<Array<{ id: string }>>(`SELECT "id" FROM "${table}" WHERE "companyId" = $1`, companyId).catch(() => []);
    for (const row of rows) await sql(`UPDATE "${table}" SET "createdAt" = $1 WHERE "id" = $2`, new Date(Date.now() - (minDays + rand() * (maxDays - minDays)) * DAY), row.id).catch(() => undefined);
  };
  await spread("GeneralRfqRequest", 1, 10);
  await sql(`UPDATE "TestReport" SET "createdAt" = "testDate" + interval '8 hours', "updatedAt" = "testDate" + interval '15 hours' WHERE "companyId" = $1`, companyId).catch(() => undefined);
  await sql(`UPDATE "TestReport" SET "completedAt" = "testDate" + interval '15 hours' WHERE "companyId" = $1 AND "completedAt" IS NOT NULL`, companyId).catch(() => undefined);
  await spread("PickSlipRequest", 0.1, 0.2);
  await spread("CommissionLine", 1, 60);

  // Training: courses started over the last months, quizzes that took twenty minutes or so, certificates asked for and decided
  // on the days after.
  const enrolments = await prisma.trainingEnrolment.findMany({ where: { companyId }, select: { id: true, status: true, startedAt: true, completedAt: true } });
  for (const en of enrolments) {
    const finished = en.completedAt ? daysAgo(en.status === "AWAITING_APPROVAL" ? between(1, 6) : between(14, 150)) : null;
    const started = finished ? new Date(finished.getTime() - between(5, 25) * DAY) : en.startedAt ? daysAgo(between(2, 30)) : null;
    await step("timeline enrolment", async () => {
      await prisma.trainingEnrolment.update({ where: { id: en.id }, data: { createdAt: started ? new Date(started.getTime() - between(1, 10) * DAY) : daysAgo(between(5, 40)), startedAt: started, completedAt: finished, lastSeenAt: finished ?? (started ? daysAgo(between(0, 2)) : null) } as never });
      if (started) await sql(`UPDATE "TrainingProgress" SET "completedAt" = $1 WHERE "enrolmentId" = $2 AND "completedAt" IS NOT NULL`, new Date((finished ?? new Date()).getTime() - between(1, 3) * DAY), en.id).catch(() => undefined);
      const attempts = await prisma.trainingQuizAttempt.findMany({ where: { enrolmentId: en.id }, orderBy: { attemptNo: "asc" } });
      for (const [i, a] of attempts.entries()) {
        const handedIn = new Date((finished ?? daysAgo(1)).getTime() - (attempts.length - 1 - i) * 2 * DAY);
        const seconds = between(14, 38) * 60;
        await prisma.trainingQuizAttempt.update({ where: { id: a.id }, data: { startedAt: new Date(handedIn.getTime() - seconds * 1000), submittedAt: a.submittedAt ? handedIn : null, durationSeconds: a.submittedAt ? seconds : null } as never });
      }
      const cert = await prisma.trainingCertificate.findFirst({ where: { enrolmentId: en.id } });
      if (cert && finished) {
        const decided = cert.decidedAt ? new Date(finished.getTime() + between(1, 3) * DAY) : null;
        await prisma.trainingCertificate.update({ where: { id: cert.id }, data: { requestedAt: finished, decidedAt: decided, reviewDueAt: decided ? new Date(decided.getTime() + 30 * DAY) : cert.reviewDueAt } as never });
      }
    });
  }
  await spread("TrainingMentorQuestion", 1, 3);
  // Some revision cards due today, so "Revision cards" has a session ready.
  const cards = await prisma.trainingCardReview.findMany({ where: { companyId }, select: { id: true } });
  for (const [i, card] of cards.entries()) if (i % 2 === 0) await prisma.trainingCardReview.update({ where: { id: card.id }, data: { dueAt: daysAgo(between(0, 3)) } }).catch(() => undefined);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Notifications, broadcast, support
// ---------------------------------------------------------------------------------------------------------------------------
async function seedMessages(r: DemoRefs) {
  const { ctx, companyId, step, users } = r;
  const notes: Array<[string, string, string, string, string | null]> = [
    [users.admin, "PICK_SLIP_REQUESTED", "Picking slip requested", "Bongani Nkosi asked for 2 parts on the Karoo Quarries pump job.", "/inventory"],
    [users.manager, "PICK_SLIP_REQUESTED", "Picking slip requested", "Bongani Nkosi asked for 2 parts on the Karoo Quarries pump job.", "/inventory"],
    [users.stores, "PICK_SLIP_REQUESTED", "Picking slip requested", "Bongani Nkosi asked for 2 parts on the Karoo Quarries pump job.", "/inventory"],
    [users.manager, "JOB_PARTS_ADDED_BY_MECHANIC", "Parts added by a mechanic", "Thabo Mokoena added 2 parts to the Sunrise Civils loader breakdown.", "/jobs"],
    [users.admin, "PARTS_LIST_IMPORTED", "Parts list imported", "A parts list of 4 lines was imported on the Bushveld undercarriage job.", "/jobs"],
    [users.sales, "PARTS_LIST_IMPORTED", "Quote ready to send", "Both supplier quotes for the Bushveld undercarriage job are in. Compare quotes to choose.", "/jobs"],
    [users.mechanic, "PICK_SLIP_REQUEST_HANDLED", "Parts ready", "Your earlier request for seal kits has been picked. Collect them from the stores counter.", "/inventory"],
  ];
  for (const [userId, type, title, message, link] of notes) await step(`notify ${title}`, () => notifyUser(companyId, userId, type as never, title, message, link));
  await step("broadcast", () => sendCompanyBroadcast(ctx, { title: "Workshop safety day - Friday", message: "Toolbox talk at 07:00 in bay 1, then the quarterly fire-extinguisher check. Please wear full PPE all day.", recipients: "all" }));
  // Some of them already read.
  await prisma.notification.updateMany({ where: { companyId, type: { in: ["PARTS_LIST_IMPORTED"] } }, data: { readAt: daysAgo(1) } as never }).catch(() => undefined);
  await step("support ticket", () => createSupportTicket(ctx, { subject: "How do I add a second company profile to failure reports?", description: "We also trade as Ridgeline Hydraulics and want that logo on some reports. Is a second company profile the right way?", category: "How do I", priority: "LOW", moduleKey: "FAILURE_REPORTS" }));
}

// ---------------------------------------------------------------------------------------------------------------------------
/**
 * Twelve months of finished jobs. Called by seed-demo-company.ts BEFORE the live workshop jobs are made, so the history takes
 * the older job numbers and the jobs in the workshop now carry the newest ones (top of Jobs & WIP).
 */
let historyRows: Awaited<ReturnType<typeof seedHistory>> = [];
export async function seedDemoHistory(r: DemoRefs) {
  r.log("Adding twelve months of finished jobs...");
  historyRows = (await r.step("history", () => seedHistory(r))) ?? [];
}

export async function seedDemoExtras(r: DemoRefs) {
  const { companyId, log, step } = r;
  log("Adding the company logo...");
  await step("company logo", async () => {
    const logo = asset("ridgeline-logo.png");
    await prisma.companySettings.update({ where: { companyId }, data: { logoData: logo, logoMimeType: "image/png", logoFileName: "ridgeline-logo.png", logoSizeBytes: logo.length, logoUpdatedAt: new Date() } as never });
  });
  await step("company address", () =>
    prisma.companyAddress.create({ data: { companyId, type: "PHYSICAL" as never, label: "Workshop", line1: "14 Industria Road", line2: "Driehoek", city: "Germiston", province: "Gauteng", postalCode: "1401", countryCode: "ZA", isPrimary: true } }),
  );
  await step("finished jobs dated", async () => {
    // The finished jobs of the main seed also get a delivery date and an invoice, so they count on the dashboard.
    for (const [key, ago] of [["done", 8], ["closed", 30], ["turbo", 5]] as const) {
      const id = r.jobIds.get(key);
      if (id) await prisma.job.update({ where: { id }, data: { deliveryDate: daysAgo(ago), invoiceNumber: `${INVOICE_PREFIX}${4000 + ago}`, invoiceDate: daysAgo(ago) } }).catch(() => undefined);
    }
    await prisma.job.updateMany({ where: { companyId, status: "CLOSED", closedAt: null }, data: { closedAt: daysAgo(28) } });
  });
  const history = historyRows;
  log("Adding inside jobs, job kits, PEX units, outwork, RFQs and dimension reports...");
  await step("workshop", () => seedWorkshop(r));
  log("Adding testing reports...");
  await step("testing", () => seedTesting(r));
  log("Adding failure reports with photos...");
  await step("failure reports", () => seedFailureReports(r));
  log("Adding commissions...");
  await step("commissions", () => seedCommissions(r, history));
  log("Adding Tech Training (courses, staff, progress, certificates)...");
  await step("training", () => seedTraining(r));
  log("Spreading dates over the past weeks...");
  await step("timeline", () => seedTimeline(r));
  log("Adding notifications, a broadcast and a support ticket...");
  await step("messages", () => seedMessages(r));
}
