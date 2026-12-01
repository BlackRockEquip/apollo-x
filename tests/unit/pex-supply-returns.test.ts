import { describe, expect, it } from "vitest";
import { jobCardLayout, type JobDocForm, type JobDocJob, type JobDocLabels } from "@/lib/documents/job-specs";

// 2026-12-01: a PEX supply job can have more than one PEX return job (each its own PEX record); the printed Job Card lists them all.
const labels = { jobType: "PEX supply", status: "Complete", pexStatus: "Outstanding" } as unknown as JobDocLabels;
const form: JobDocForm = {};
const supply = (extra: Record<string, unknown>) => ({ type: "PEX_SUPPLY", status: "COMPLETE", partLines: [], outworkItems: [], ...extra }) as unknown as JobDocJob;

describe("Job Card PEX block on a supply job with return jobs", () => {
  it("shows Not linked yet when there is no return job", () => {
    const layout = jobCardLayout(supply({ pexAsSupply: { supplyDate: "2026-11-20T00:00:00Z", returnJob: null }, pexSupplyRecords: [{ returnJob: null }] }), form, labels);
    expect(layout.extra?.rows[0]).toEqual(["Return job", "Not linked yet"]);
  });

  it("shows the one return job", () => {
    const one = { returnJob: { jobNumber: "BRE1020" } };
    const layout = jobCardLayout(supply({ pexAsSupply: { ...one, supplyDate: null }, pexSupplyRecords: [one] }), form, labels);
    expect(layout.extra?.rows[0]).toEqual(["Return job", "BRE1020"]);
  });

  it("lists every return job when there are two", () => {
    const records = [{ returnJob: { jobNumber: "BRE1020" } }, { returnJob: { jobNumber: "BRE1031" } }];
    const layout = jobCardLayout(supply({ pexAsSupply: { ...records[0], supplyDate: null }, pexSupplyRecords: records }), form, labels);
    expect(layout.extra?.rows[0]).toEqual(["Return jobs", "BRE1020, BRE1031"]);
  });

  it("still reads a job that only carries the first record", () => {
    const layout = jobCardLayout(supply({ pexAsSupply: { returnJob: { jobNumber: "BRE1020" }, supplyDate: null } }), form, labels);
    expect(layout.extra?.rows[0]).toEqual(["Return job", "BRE1020"]);
  });
});
