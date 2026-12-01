import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestContext } from "@/lib/auth/context-types";

// 2026-12-01, user report: BRE1020 was sent straight to PEX Inventory (a standalone PEX record), then found to be the return job of
// supply job BRE969 (whose own record sat at "Awaiting core"). Typing BRE969 in BRE1020's Previous job number did nothing.
type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  records: [] as Row[],
  jobs: [] as Row[],
  jobUpdates: [] as Row[],
  activities: [] as Row[],
}));

vi.mock("@prisma/client", () => ({ Prisma: {} }));
vi.mock("@/lib/audit/service", () => ({ recordAudit: vi.fn() }));
vi.mock("@/lib/master-data/service", () => ({ allocateDocumentNumberTx: vi.fn() }));

function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && "not" in (v as Row)) {
      const not = (v as Row).not;
      return not === null ? row[k] !== null && row[k] !== undefined : row[k] !== not;
    }
    return (row[k] ?? null) === (v ?? null);
  });
}

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { syncPexReturnFromPreviousJob } from "@/lib/pex/service";

const tx = {
  pexRecord: {
    findFirst: async ({ where }: { where: Row }) => h.records.find((r) => matches(r, where)) ?? null,
    update: async ({ where, data }: { where: Row; data: Row }) => { Object.assign(h.records.find((r) => r.id === where.id)!, data); },
    delete: async ({ where }: { where: Row }) => { h.records.splice(h.records.findIndex((r) => r.id === where.id), 1); },
    create: async ({ data }: { data: Row }) => { h.records.push({ id: `new${h.records.length}`, ...data }); },
  },
  job: {
    findFirst: async ({ where }: { where: Row }) => h.jobs.find((j) => matches(j, where)) ?? null,
    update: async ({ where, data }: { where: Row; data: Row }) => { h.jobUpdates.push({ where, data }); Object.assign(h.jobs.find((j) => j.id === where.id)!, data); },
  },
  jobActivity: { create: async ({ data }: { data: Row }) => { h.activities.push(data); } },
};

const ctx = { userId: "u1", companyId: "c1" } as unknown as RequestContext;

describe("linking a return job that was already sent to PEX Inventory", () => {
  beforeEach(() => {
    h.records.length = 0; h.jobs.length = 0; h.jobUpdates.length = 0; h.activities.length = 0;
    h.jobs.push(
      { id: "s969", companyId: "c1", type: "PEX_SUPPLY", status: "COMPLETE", jobNumber: "BRE969", customerId: "cust", component: "Gearbox", deliveryDate: null, dateReceived: null, createdAt: new Date("2026-10-01") },
      { id: "r1020", companyId: "c1", type: "PEX_RETURN", status: "ASSEMBLY", jobNumber: "BRE1020", customerId: "cust", component: "Gearbox", previousJobNumber: "BRE969" },
    );
    h.records.push(
      { id: "waiting", companyId: "c1", supplyJobId: "s969", returnJobId: null, status: "AWAIT_CORE", supplyDate: new Date("2026-10-20"), notes: null, consumedByJobId: null },
      { id: "direct", companyId: "c1", supplyJobId: null, returnJobId: "r1020", status: "COMPLETED", supplyDate: null, returnDate: new Date("2026-11-20"), notes: "Core checked in", customerId: "cust", consumedByJobId: null },
    );
  });

  it("adopts the standalone record and folds in the supply job's awaiting-core record", async () => {
    await syncPexReturnFromPreviousJob(tx as never, ctx, "c1", { id: "r1020", type: "PEX_RETURN", previousJobNumber: "BRE969" });
    expect(h.records).toHaveLength(1);
    expect(h.records[0]).toMatchObject({ id: "direct", supplyJobId: "s969", returnJobId: "r1020", status: "COMPLETED", notes: "Core checked in" });
    expect(h.records[0].supplyDate).toEqual(new Date("2026-10-20"));
    expect(h.activities.map((a) => a.type)).toEqual(["PEX_RETURN_LINKED", "PEX_RETURN_LINKED"]);
  });

  it("keeps the supply job's record notes too", async () => {
    h.records[0].notes = "Sent on pallet 4";
    await syncPexReturnFromPreviousJob(tx as never, ctx, "c1", { id: "r1020", type: "PEX_RETURN", previousJobNumber: "BRE969" });
    expect(h.records[0].notes).toBe("Core checked in\nSent on pallet 4");
  });

  it("does nothing when the return job is already chained to a supply job", async () => {
    h.records[1].supplyJobId = "other";
    await syncPexReturnFromPreviousJob(tx as never, ctx, "c1", { id: "r1020", type: "PEX_RETURN", previousJobNumber: "BRE969" });
    expect(h.records).toHaveLength(2);
    expect(h.records[1].supplyJobId).toBe("other");
  });
});
