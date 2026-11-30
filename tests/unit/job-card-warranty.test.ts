import { describe, expect, it } from "vitest";
import { jobCardLayout, jobHistoryLayout, type JobDocForm, type JobDocJob, type JobDocLabels } from "@/lib/documents/job-specs";

// 2026-11-30: the printed Job Card and Job History follow the "Is warranty" tickbox (warranty is no longer a job type), including on
// PEX supply / return jobs, where the card prints one block holding both the warranty and the PEX details.
const labels = { jobType: "Standard repair", status: "Work in progress", pexStatus: "Outstanding" } as unknown as JobDocLabels;
const job = (extra: Record<string, unknown>) => ({ status: "WORK_IN_PROGRESS", partLines: [], outworkItems: [], ...extra }) as unknown as JobDocJob;
const form = (extra: Record<string, string> = {}): JobDocForm => ({ warrantyStatus: "GRANTED", warrantyNotes: "Seal failed", warrantyHistorical: "", ...extra });

describe("Job Card and Job History for warranty jobs", () => {
  it("shows no warranty tag or block on an ordinary job", () => {
    const layout = jobCardLayout(job({ type: "STANDARD_REPAIR" }), form({ isWarranty: "" }), labels);
    expect(layout.extraTags).toEqual([]);
    expect(layout.extra).toBeNull();
    expect(layout.findingsHeading).toBe("Mechanic notes");
  });

  it("follows the tickbox on a repair job (it is no longer the Warranty job type)", () => {
    const layout = jobCardLayout(job({ type: "STANDARD_REPAIR" }), form({ isWarranty: "true" }), labels);
    expect(layout.extraTags).toEqual(["Warranty: Granted"]);
    expect(layout.findingsHeading).toBe("Cause of failure / findings");
    expect(layout.extra?.title).toBe("Warranty");
    expect(layout.extra?.rows).toEqual([["Warranty status", "Granted"], ["Warranty notes", "Seal failed"]]);
  });

  it("uses the saved job's flag when the form does not carry one, and still honours the old Warranty type", () => {
    expect(jobCardLayout(job({ type: "FIELD_SERVICE", isWarranty: true }), { warrantyStatus: "PENDING" }, labels).extraTags).toEqual(["Warranty: Pending"]);
    expect(jobCardLayout(job({ type: "WARRANTY" }), form(), labels).extraTags).toEqual(["Warranty: Granted"]);
  });

  it("joins the Warranty and PEX details into one block on a warranty PEX supply job", () => {
    const supply = job({ type: "PEX_SUPPLY", pexAsSupply: { returnJob: { jobNumber: "BRE2001" }, supplyDate: "2026-11-20T00:00:00Z" } });
    const layout = jobCardLayout(supply, form({ isWarranty: "true" }), labels);
    expect(layout.extraTags).toEqual(["Warranty: Granted", "PEX: Outstanding"]);
    expect(layout.extra?.title).toBe("Warranty and PEX");
    expect(layout.extra?.rows.map(([label]) => label)).toEqual(["Warranty status", "Warranty notes", "Return job", "Supply date"]);
  });

  it("keeps the PEX block alone on a PEX job that is not warranty", () => {
    const ret = job({ type: "PEX_RETURN", pexAsReturn: { supplyJob: { jobNumber: "BRE2000" }, status: "OUTSTANDING" } });
    const layout = jobCardLayout(ret, form({ isWarranty: "" }), labels);
    expect(layout.extra?.title).toBe("PEX");
    expect(layout.extra?.rows.map(([label]) => label)).toEqual(["Supply job", "Core received"]);
  });

  it("lists the Warranty and PEX blocks separately in Job History, without the write-in Core received line", () => {
    const ret = job({ type: "PEX_RETURN", pexAsReturn: { supplyJob: { jobNumber: "BRE2000" }, status: "OUTSTANDING" } });
    const history = jobHistoryLayout(ret, form({ isWarranty: "true" }), labels);
    expect(history.extras.map((extra) => extra.title)).toEqual(["Warranty", "PEX"]);
    expect(history.extras[1].rows).toEqual([["Supply job", "BRE2000"]]);
  });
});
