"use client";

import { useRememberedListUrl } from "@/components/RememberListUrl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cloneElement, isValidElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FocusEvent, ReactElement, ReactNode } from "react";
import type { ModuleKey } from "@prisma/client";
import { AlertTriangle, ArrowLeft, Camera, CheckCircle2, ClipboardList, Columns3, Download, FileText, Info as InfoIcon, Loader2, Mail, Pencil, Plus, Printer, RefreshCw, Save, Search, StickyNote, Trash2, Truck, Unlink, X, XCircle } from "lucide-react";
import { ActionMenu, type ActionMenuItem } from "./job-screen/ActionMenu";
import { JobFactsStrip } from "./job-screen/JobFactsStrip";
import { JobTabBar } from "./job-screen/JobTabBar";
import { buildJobTabs, hashForTab, resolveActiveTab, tabFromHash, type JobTabKey } from "./job-screen/job-tabs";
import { buildFacts, formatFactDate } from "./job-screen/job-facts";
import { TabletSheet } from "./job-screen/TabletSheet";
import { TabletStatusTrack } from "./job-screen/TabletStatusTrack";
import { TabletPartCard } from "./job-screen/TabletPartCard";
import { QtyStepper } from "./job-screen/QtyStepper";
import { buildTabletCard, buildTabletFacts, formatQty, latestNote, outstandingHeadline, tabletSegments } from "./job-screen/tablet-model";
import { countParts, matchesPartFilter, partTone, summaryParts, type PartFilter } from "./job-screen/parts-summary";
import { QuoteEntryDialog, type EntryLine, type EntrySupplier } from "./quote-compare/QuoteEntryDialog";
import { NamedPicker, type NamedOption } from "./NamedPicker";
import { JobItemsEditor } from "./job-items/JobItemsEditor";
import { JobItemsPanel, typeColor } from "./job-items/JobItemsPanel";
import { ItemsStepper } from "./job-items/ItemsStepper";
import { ItemHeader } from "./job-items/ItemHeader";
import { ItemMachineFields } from "./job-items/ItemMachineFields";
import { ItemCommercialFields } from "./job-items/ItemCommercialFields";
import { PrintTagsDialog } from "./job-items/PrintTagsDialog";
import { ItemsStatusBadge, itemsAreMixed } from "./job-items/ItemsStatusBadge";
import { JobDeliveryNotes, type JobDeliveryNoteRow } from "./job-items/JobDeliveryNotes";
import { blankDraft, draftToPayload, isBlankDraft, type ItemDraft, type ItemRow } from "./job-items/item-draft";
import { DELIVERED_STATUS, activityMatchesItemFilter, isItemJobType, itemEffectiveType, jobTypeAllowsItems, itemMachinists, machinistSummary, stepperDisplayStatus, countItemLinks, deliveryNoteSuffix, itemDeliveryLine, itemTag, itemsToMarkDelivered, itemIdsOnNotes, itemsOfferedForDelivery, defaultDeliveryPicks, matchesItemFilter, normalizeItemFilter, withItemTag, type ItemLinkKind } from "@/lib/jobs/item-model";
import { ItemChip, ItemField, ItemFilterBar, ItemLinkControl, ItemSelect } from "./job-items/ItemLink";
import { QuotePickDialog, type PickLine, type PickSupplier } from "./quote-compare/QuotePickDialog";
import { buildQuoteComparisonRows, quoteComparisonWidths, type ExportQuote } from "@/lib/jobs/quote-comparison-export";
import { buildXlsx, type XlsxCell } from "@/lib/files/xlsx-lite";
import { followupErrorOutcome, followupOutcome, type FollowupOutcome } from "@/lib/jobs/followup-outcome";
import { jobHref } from "@/lib/jobs/job-href";
import { ViewFolderButton } from "@/components/StorageFolderBrowser";
import { JobFileUploader, type StagedUpload } from "./job-files/JobFileUploader";
import { AttachmentTagChip } from "./job-files/AttachmentTagChip";
import { fileBadge, formatFileSize } from "@/lib/jobs/attachment-tags";
import { canBeWarranty, jobIsWarranty } from "@/lib/jobs/warranty";
import { RELATION_PAYLOAD_KEYS, createSerialRunner, diffPayload, jobPayloadFromForm, mergeServerForm, nextBaseline, pickFormKeys, type JobFormValues } from "@/lib/jobs/job-autosave";
import { quoteLineToCell } from "./quote-compare/compare-model";
import { JOB_STATUS_LABELS, JOB_TYPE_LABELS, canMarkReturnedUnrepaired, statusStepsForJobType, jobStatusLabelsFor, jobTypeLabelsFor, machinistFieldLabels, needsDocumentCheck, DOCUMENT_CHECK_CONFIRM, isEtaFinished } from "@/lib/jobs/ui";
import { StatusStepper } from "@/components/StatusStepper";
import { PexPreviousJobsTable } from "@/components/PexPreviousJobs";
import { PickSlipStateBadge } from "@/components/PickSlipStateBadge";
import { PexAllocatedPill, PexStatusPill, pexStatusLabel, StatusPill, WarrantyStatusPill, warrantyStatusLabel, ReturnUnrepairedPill, BreakdownPill } from "@/components/StatusPill";
import { useTenantPermissions } from "@/components/AppShell";
import { JobDimensionReports } from "@/components/JobDimensionReports";
import { JobTestingCard } from "@/components/testing/JobTestingCard";
import { JobFailureReportsCard } from "@/components/failure-reports/JobFailureReportsCard";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { TableColumnFilters } from "@/components/TableColumnFilters";
import { partLineQuantities } from "@/lib/jobs/part-line-quantities";
import { DEFAULT_DOCUMENT_TITLES, type DocumentKind, type DocumentTitles } from "@/lib/documents/titles";
import type { DocSpec } from "@/lib/documents/pdf";
import { buildFieldReportSpec, buildJobCardSpec, jobCardItemsTable, jobCardLayout, jobHistoryLayout, numberAndDate, buildJobDeliveryNoteSpec, buildJobHistorySpec, buildOutworkDeliveryNoteSpec, buildPartsListSpec, partLinesForScope, type PartsListScope, buildPickSlipSpec, type JobDocJob } from "@/lib/documents/job-specs";
import { withPoweredBy } from "@/lib/documents/powered-by";

type Row = Record<string, unknown> & { id: string };
type CustomerSelection = Row & { name: string; tradingName?: string | null; accountCode?: string | null };
type SupplierOption = Row & { name: string; matchesBrand?: boolean };
// "Mechanic Strip"/"Mechanic Assemble" (2026-09-19 user request) — the
// company's own staff list, for assigning who stripped/assembled a job.
type MechanicOption = { id: string; label: string };
type SalesRepresentativeOption = { id: string; label: string };
// Parts list — replaces the old requirement/allocation summary types above
// (see schema.prisma's JobPartLine comment). Each row carries its own
// direct status, no derived summary needed.
// 2026-10-13 — what the "save this document?" question after a Print returns.
type FileSystemFileHandleLike = { name?: string; createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }> };
type SaveChoice = { folder: boolean; computer: boolean; pickerHandle?: FileSystemFileHandleLike | null };
type SaveFilePickerWindow = Window & { showSaveFilePicker?: (options: { suggestedName?: string; types?: Array<{ description: string; accept: Record<string, string[]> }> }) => Promise<FileSystemFileHandleLike> };

type PartLineRow = Row & {
  partNumber?: string | null;
  description?: string | null;
  quantity?: unknown;
  status?: string | null;
  receivedQuantity?: unknown;
  // 2026-09-29 — how much has been issued from shelf stock via a picking
  // slip so far (see PartLineStatus's PICKED value, schema.prisma), kept
  // separate from receivedQuantity above — see the Status column below.
  pickedQuantity?: unknown;
  // 2026-10-05 — how many units are being ordered from a supplier (null =
  // not set) and how many have actually been taken off the shelf so far;
  // both worked through partLineQuantities (src/lib/jobs/part-line-quantities.ts).
  orderedQuantity?: unknown;
  stockIssuedQuantity?: unknown;
  previousStatus?: string | null;
  orderNumber?: string | null;
  // 2026-10-12 — free-text note per part line (Notes column).
  notes?: string | null;
  orderedFromSupplier?: Row & { name?: string | null };
  // 2026-10-29: the item of a multi-item job this line is for (null = the whole job).
  itemId?: string | null;
  part?: (Row & { partNumber?: string | null; description?: string | null; unitOfMeasure?: string | null; stockBalances?: Array<{ quantityOnHand?: unknown; quantityReserved?: unknown }> }) | null;
};
// Outwork — new (see schema.prisma's OutworkItem comment). batchId groups
// every item from the same "Record outwork" submission — added 2026-09-09
// so a historical delivery note can show the whole batch, not just the one
// item that was clicked (see openDeliveryNoteForItem below).
type OutworkItemRow = Row & {
  description?: string | null;
  quantity?: unknown;
  status?: string | null;
  dateSentOut?: string | null;
  dateReceived?: string | null;
  batchId?: string | null;
  notes?: string | null;
  // 2026-10-29: the item of a multi-item job this line is for (null = the whole job).
  itemId?: string | null;
  // vatNumber/addresses added 2026-09-16 so the delivery note (see
  // printDeliveryNote) can print the supplier's full block, not just its
  // name — see the matching include added in jobs/service.ts.
  supplier?: Row & { name?: string | null; vatNumber?: string | null; addresses?: Array<Row & { line1?: string | null; line2?: string | null; city?: string | null; province?: string | null; postalCode?: string | null }> };
};
// RFQ (request for quote) — see schema.prisma's JobRfqRequest comment.
// status is one of REQUESTED (legacy)/SENT/FAILED/SKIPPED/QUOTED — SENT
// means a real email went out, SKIPPED means it was added to the
// comparison list with no email attempt (no address, or SMTP isn't set up
// under Settings yet), FAILED means a send was attempted and didn't work
// (see lastSendError).
type RfqQuoteLineRow = Row & {
  partLineId: string;
  unitPrice?: unknown;
  available?: boolean;
  notes?: string | null;
  // The supplier's lead time for the part ("In stock", "7 days"...), shown as Availability in Compare quotes.
  leadTime?: string | null;
  preferred?: boolean;
};
type RfqQuoteRow = Row & {
  fileName?: string | null;
  mimeType?: string | null;
  sizeBytes?: unknown;
  notes?: string | null;
  receivedAt?: string | null;
  lines: RfqQuoteLineRow[];
};
type RfqRequestRow = Row & {
  supplier: Row & { name: string; mainEmail?: string | null };
  status?: string | null;
  lastSendError?: string | null;
  requestedAt?: string | null;
  partsSummary?: string | null;
  quote?: RfqQuoteRow | null;
  // Outbound attachment metadata (the file sent WITH the RFQ, e.g. a
  // drawing or spec sheet) — added 2026-09-14. Bytes fetched on demand via
  // viewRfqAttachment below, same pattern as the quote file.
  attachmentFileName?: string | null;
};
type JobKitOption = Row & { name: string; machineMake?: string | null; machineModel?: string | null; componentType?: string | null; lineCount?: unknown; active?: boolean };
// PexRecord — replaces the old PexStockUnit/PexSupplyLink pair entirely (see
// schema.prisma's PexRecord comment). A single record now carries the whole
// supply -> return -> redeployment cycle for one unit, matching ModApp's own
// PexRecord model field-for-field.
type PexJobRef = Row & { id: string; jobNumber?: string | null; draftNumber?: string | null; status?: string | null; customer?: Row & { name?: string | null; tradingName?: string | null } };
type PexRecordSummary = Row & {
  status: string;
  unitDescription?: string | null;
  supplyDate?: string | null;
  returnDate?: string | null;
  notes?: string | null;
  consumedAt?: string | null;
  supplyJob?: PexJobRef | null;
  returnJob?: PexJobRef | null;
  consumedByJob?: PexJobRef | null;
};
// getPexRecordHistory's actual (flat) return shape — see pex/service.ts.
type PexHistoryEntry = { id: string; type: string; description: string; userName: string | null; createdAt: string };
type PexHistoryJob = { jobId: string; jobNumber: string | null; kind: "SUPPLY" | "RETURN" | "JOB"; deliveredAt: string | null; status: string; purchaseOrderNumber: string | null; current?: boolean };
type PexHistoryCycle = { supplyJobNumber: string | null; supplyJobId: string | null; supplyDate: string | null; returnJobNumber: string | null; returnJobId: string | null; returnDate: string | null };
type PexHistoryResponse = {
  id: string;
  unitDescription: string | null;
  status: string;
  notes: string | null;
  supplyJobNumber: string | null;
  supplyJobId: string | null;
  supplyDate: string | null;
  returnJobNumber: string | null;
  returnJobId: string | null;
  returnDate: string | null;
  consumedByJobNumber: string | null;
  consumedByJobId: string | null;
  consumedAt: string | null;
  entries: PexHistoryEntry[];
  previousCycles: PexHistoryCycle[];
  previousJobs: PexHistoryJob[];
  chainJobs: PexHistoryJob[];
};
type JobComponentRow = Row & { component?: string | null; componentType?: string | null; componentPartNumber?: string | null; componentSerial?: string | null };
// Attachments — new (see schema.prisma's JobAttachment comment). Metadata
// only, same as RfqQuoteRow above — the file's bytes are fetched on demand
// by the dedicated download route (see viewAttachment below).
type JobAttachmentRow = Row & {
  fileName: string;
  mimeType?: string | null;
  sizeBytes?: unknown;
  notes?: string | null;
  tag?: string | null;
  // 2026-10-27: true for a file added through the Photos section; everything else is an Attachment.
  isPhoto?: boolean | null;
  // 2026-10-29: the item of a multi-item job this file is for (null = the whole job).
  itemId?: string | null;
  createdAt?: string | null;
  createdBy?: Row & { displayName?: string | null };
};
type JobDetail = Row & {
  jobNumber?: string | null;
  previousJobNumber?: string | null;
  draftNumber: string;
  status: keyof typeof JOB_STATUS_LABELS;
  // 2026-10-01 — see Job.returnedUnrepaired's own comment in
  // schema.prisma: an independent flag alongside `status` above, not a
  // status value of its own.
  returnedUnrepaired?: boolean;
  returnedUnrepairedReason?: string | null;
  returnedUnrepairedAt?: string | null;
  // 2026-10-20 - see Job.breakdown in schema.prisma: the red "Breakdown" pill switched on by the button above the status stepper.
  breakdown?: boolean;
  type: keyof typeof JOB_TYPE_LABELS;
  // 2026-11-11: the "Is warranty" tickbox (warranty is no longer a job type of its own).
  isWarranty?: boolean;
  customerId: string;
  customer: CustomerSelection & { contacts?: Row[]; addresses?: Row[]; branches?: Row[] };
  company?: Row & { legalName?: string | null; tradingName?: string | null };
  notes?: string | null;
  activities: Array<Row & { actor?: { displayName?: string | null } | null }>;
  fieldServiceReport?: Row | null;
  warranty?: Row | null;
  components: JobComponentRow[];
  // 2026-10-29, Engineering multi-item jobs: the items on this job (none for an ordinary one-item job).
  jobItems?: ItemRow[];
  // Only the item of each specification report, so the item list and tabs can show how many reports each item has.
  dimensionReports?: Array<{ id: string; itemId: string | null }>;
  pexAsSupply?: PexRecordSummary | null;
  // 2026-12-01: every PEX record of a supply job (one per return job).
  pexSupplyRecords?: PexRecordSummary[];
  pexAsReturn?: PexRecordSummary | null;
  pexConsumedBy?: PexRecordSummary | null;
  // Resolved server-side from this (supply) job's "Previous job number" — see getJobById.
  previousPexJob?: { id: string; jobNumber?: string | null } | null;
  partLines: PartLineRow[];
  outworkItems: OutworkItemRow[];
  rfqRequests: RfqRequestRow[];
  attachments: JobAttachmentRow[];
  // Company-wide — whether SMTP is set up under Settings. Gates the "Send
  // RFQ email" / "Send follow-up" actions; when false they fall back to
  // record-only (SKIPPED) instead of silently failing.
  emailConfigured?: boolean;
};

const EMAIL_NOT_SET_UP_MESSAGE = "Email isn't set up for this company yet, so no follow-up was sent.";
const EMAIL_NOT_SET_UP_DETAIL = "Add the SMTP email details under Settings > Company / Branding first, then try again.";

const JOB_TYPES = Object.entries(JOB_TYPE_LABELS);

// 2026-10-16, industry builds step C: how a part line's status reads. With
// Stock levels off there is no stock check, so a line is simply "To be
// ordered" until a supplier or order number is entered, then "Ordered".
function partStatusLabel(status: string, stockOn: boolean): string {
  if (!stockOn) {
    if (status === "PENDING") return "To be ordered";
    if (status === "ON_ORDER") return "Ordered";
  }
  return status.replaceAll("_", " ");
}
// Form keys autosaved by runFieldReportAutosave (the field-service report fields).
const FIELD_REPORT_KEYS = ["fieldTechnician", "fieldVehicle", "fieldReport", "fieldScheduledDate", "fieldHoursNormal", "fieldHoursOvertime", "fieldHoursTravelled", "fieldFindings", "fieldWorkDone", "fieldRecommendations", "fieldFollowUp", "fieldFollowUpDate"];
const DELIVERY_TYPES = ["INTERNAL_BAKKIE", "INTERNAL_TRUCK", "INTERNAL_COURIER", "EXTERNAL_BAKKIE", "EXTERNAL_TRUCK", "EXTERNAL_COURIER"];
const PURCHASE_ORDER_STATUSES = ["TBA", "AWAIT_PAYMENT", "PARTIALLY_PAID", "PAID", "NOT_APPLICABLE"];
// Registerable/changeable/reopenable status options are a function of the
// job's type (flow family) — see statusStepsForJobType in @/lib/jobs/ui.
// The hardcoded arrays that used to live here only ever matched the main
// workshop flow, so a FIELD_SERVICE job would offer nonsensical options.

function text(value: unknown) {
  return value == null || value === "" ? "—" : String(value);
}

function decimalText(value: unknown) {
  if (value == null || value === "") return "0";
  return String(value);
}

// 2026-09-29, user request: "when in a job, adding a part checks the stock
// but does not show qty on hand." A pasted/imported part line already gets
// auto-linked to the matching catalog Part (JobPartLine.partId — see that
// model's schema comment) but nothing showed its current stock, so summed
// here from the per-location balances jobs/service.ts now includes (same
// sum-across-locations Stock Levels itself does) and rendered under the
// part number below. null (not 0) when the line isn't linked to a real
// Part at all, so "not in the catalog" reads differently from "in the
// catalog with zero on hand".
function partStockOnHand(part: PartLineRow["part"]): number | null {
  if (!part || !Array.isArray(part.stockBalances)) return null;
  return part.stockBalances.reduce((sum, b) => sum + Number(b.quantityOnHand ?? 0), 0);
}

// 2026-10-08, user request: show how many of the part are reserved next to
// the In stock figure. Total reserved across every job (the units on hand that
// are already spoken for), summed from the same per-location balances.
function partStockReserved(part: PartLineRow["part"]): number | null {
  if (!part || !Array.isArray(part.stockBalances)) return null;
  return part.stockBalances.reduce((sum, b) => sum + Number(b.quantityReserved ?? 0), 0);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

// 2026-09-15 — fixes "once added, a user can not view the file, it says
// blocked" (job attachments; the exact same bug also affected RFQ quote
// files and RFQ attachments below, which used the identical pattern).
// Root cause: `window.open(\`data:${mime};base64,...\`, "_blank")` — modern
// Chrome refuses to navigate a top-level frame straight to a data: URL
// ("Not allowed to navigate top frame to data URL") and shows exactly a
// blocked page instead of the file. Fix: decode the base64 into a Blob and
// open an object URL (blob:) instead — Chrome allows top-level navigation
// to those. The object URL is revoked after a delay long enough for the
// new tab to finish loading it.
function openFileInNewTab(mimeType: string, base64: string): boolean {
  const byteChars = atob(base64);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) byteNumbers[i] = byteChars.charCodeAt(i);
  const blob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (!win) { URL.revokeObjectURL(url); return false; }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

// Days outstanding — added 2026-09-10 at the user's request ("Days
// outstanding which counts the days the outwork is out"). Counted from the
// date it went out to the date it came back, or to today while it's still
// out; no dateSentOut recorded means there's nothing to count from.
function outworkDaysOutstanding(item: { dateSentOut?: string | null; dateReceived?: string | null }): string {
  if (!item.dateSentOut) return "—";
  const start = new Date(String(item.dateSentOut));
  if (Number.isNaN(start.getTime())) return "—";
  const end = item.dateReceived ? new Date(String(item.dateReceived)) : new Date();
  const days = Math.max(0, Math.floor((end.getTime() - start.getTime()) / 86400000));
  return String(days);
}

// Cheapest quoted+available price for a part line across all suppliers who
// have submitted a quote — mirrors ModApp's QuoteComparisonSection
// cheapestFor(). Independent of the manual "preferred" flag.
function cheapestRfqQuoteId(partLineId: string, requests: RfqRequestRow[]): string | null {
  let min: number | null = null;
  let cheapestQuoteId: string | null = null;
  for (const request of requests) {
    const quote = request.quote;
    if (!quote) continue;
    const line = quote.lines.find((l) => l.partLineId === partLineId);
    if (!line || line.available === false || line.unitPrice == null || line.unitPrice === "") continue;
    const price = Number(line.unitPrice);
    if (Number.isNaN(price)) continue;
    if (min === null || price < min) { min = price; cheapestQuoteId = String(quote.id); }
  }
  return cheapestQuoteId;
}

// Sum of unitPrice × quantity across every quoted+available line on one
// supplier's quote — "if we bought the whole parts list from this one
// supplier" — used for the comparison table's per-supplier footer total.
// Mirrors ModApp's QuoteComparisonSection totalFor().
function rfqQuoteTotal(quote: RfqQuoteRow, partLines: PartLineRow[]): number {
  let total = 0;
  for (const line of quote.lines) {
    if (line.available === false || line.unitPrice == null || line.unitPrice === "") continue;
    const price = Number(line.unitPrice);
    if (Number.isNaN(price)) continue;
    const partLine = partLines.find((p) => String(p.id) === line.partLineId);
    const qty = Number(partLine?.quantity ?? 0);
    total += price * (Number.isNaN(qty) ? 0 : qty);
  }
  return total;
}

function csvEscapeField(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

// Blob + UTF-8 BOM download, same approach as ModApp's handleExportCsv —
// keeps currency symbols/special characters intact when opened in Excel.
function downloadCsv(fileName: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((cell) => csvEscapeField(cell)).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const RFQ_STATUS_LABELS: Record<string, string> = {
  REQUESTED: "Added (legacy)",
  SENT: "Emailed",
  FAILED: "Send failed",
  SKIPPED: "No email sent",
  QUOTED: "Quoted",
};

type JobViewer = { userId: string; name: string; initials: string; you: boolean };

// Soft, distinct colours for the initials circles, picked from the user id so a
// person keeps the same colour for everyone.
const VIEWER_COLOURS = ["#2f6f9f", "#7a5ca8", "#2e8b6e", "#b5651d", "#a04668", "#4b6a88", "#8a7a1f", "#3f7f8f"];
function viewerColour(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i += 1) h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  return VIEWER_COLOURS[h % VIEWER_COLOURS.length];
}

export function JobWorkspace({ mode, jobId }: { mode: "create" | "detail"; jobId?: string }) {
  const router = useRouter();
  // 2026-10-01 — user request ("User type: User/Mechanic — inside a job,
  // customer details section to be hidden from user" / "Users are not
  // allowed to edit fields except the following: Notes, Parts List
  // section, Outwork", clarified to also lock the status stepper and the
  // Warranty panel). canViewCustomer is permission-based (so it tracks
  // CUSTOMERS_VIEW for any role, not just this one). mechanicFieldsLocked
  // is deliberately role-specific rather than permission-based: the
  // restriction is finer-grained than JOBS_EDIT itself (which this role
  // still needs, for Notes/Parts/Outwork) — there's no separate permission
  // today for "can edit a job's other fields", so this names the role the
  // user actually described. See jobs/service.ts's requireNotMechanicRestricted
  // and updateJob for the matching server-side enforcement.
  const { tenantRole, tenantPermissions, moduleAccess, industryBuild } = useTenantPermissions();
  // 2026-10-16, Engineering Business: the build's own status wording, job type wording and staff-field names.
  const statusLabels = jobStatusLabelsFor(industryBuild);
  const typeLabels = jobTypeLabelsFor(industryBuild);
  const machinist = machinistFieldLabels(industryBuild);
  // 2026-10-16, industry builds step C: which optional modules this company has. A module that is off
  // hides its section (and its buttons); if the job already holds records from it they stay visible but
  // read-only. The server refuses the writes either way.
  const accessOf = (key: ModuleKey) => moduleAccess.get(key) ?? "DENIED";
  const stockOn = accessOf("INVENTORY") !== "DENIED";
  const partsAccess = accessOf("JOB_PARTS");
  const pickSlipsAccess = accessOf("PICK_SLIPS");
  const rfqAccess = accessOf("PROCUREMENT");
  const outworkAccess = accessOf("OUTWORK");
  const fieldAccess = accessOf("FIELD_SERVICE");
  const pexAccess = accessOf("PEX_STOCK");
  // Job types that belong to an optional module are only offered when that module is on (a job that already has such a type keeps it).
  // 2026-11-11: Warranty is no longer a job type (it is the "Is warranty" tickbox), so it is only listed for a job still saved with it.
  function jobTypeOptions(current: string) {
    const options = JOB_TYPES.map(([value]) => [value, typeLabels[value as keyof typeof typeLabels]] as [string, string]).filter(([value]) => value === current || (value === "WARRANTY" ? false : value === "FIELD_SERVICE" ? fieldAccess === "FULL" : value === "PEX_SUPPLY" || value === "PEX_RETURN" ? pexAccess === "FULL" : true));
    // Engineering lists its job types in its own order: Outright sale, Standard repair, Partial repair, Warranty repair.
    if (industryBuild === "ENGINEERING") {
      const order = ["OUTRIGHT_SALE", "STANDARD_REPAIR", "PARTIAL_REPAIR", "WARRANTY"];
      const rank = (value: string) => { const i = order.indexOf(value); return i === -1 ? order.length : i; };
      return [...options].sort((a, b) => rank(a[0]) - rank(b[0]));
    }
    return options;
  }
  const canViewCustomer = tenantPermissions.has("CUSTOMERS_VIEW");
  // 2026-10-16: "WIP View (View Only)" users see the whole job but every field, the stepper, parts, notes and outwork are locked (the server refuses writes as well).
  const viewOnly = tenantRole === "WIP_VIEWER";
  const mechanicFieldsLocked = tenantRole === "USER" || viewOnly;
  // 2026-10-28, user request: the parts list bulk bar's "Send to Outwork" - same rule as the Outwork section itself (full access, not view-only).
  const canSendToOutwork = outworkAccess === "FULL" && !viewOnly;
  // 2026-10-01, user request (system-wide): replaces every window.confirm()
  // in this file with the shared coloured confirm dialog — see
  // ConfirmDialog.tsx's own header comment. `dialog` is rendered once near
  // the bottom of this component's JSX.
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [jobViewers, setJobViewers] = useState<JobViewer[]>([]);
  // 2026-10-05 — "Send to PEX Inventory" is available at any status once the
  // unit has arrived (mirrors PEX_ALLOCATE_BLOCKED_STATUSES in pex/service.ts)
  // and only to holders of PEX_STOCK_TRANSFER_IN (Admin/Manager by default).
  const canSendToPex = tenantPermissions.has("PEX_STOCK_TRANSFER_IN") && pexAccess === "FULL" && !!job && !["TO_BE_COLLECTED", "CANCELLED"].includes(String(job.status));
  // 2026-10-05 — true while this job is sitting in PEX Inventory by way of
  // "Send to PEX Inventory" (a return record with no supply job, not
  // scrapped): drives the header "Pex" pill and the undo button.
  const pexAllocatedDirect = !!job?.pexAsReturn && !job.pexAsReturn.supplyJob && job.pexAsReturn.status !== "SCRAPPED";
  // 2026-10-05, user request: the "Pex" pill also goes on PEX Return jobs
  // still in the repair process or not yet reallocated. Shown whenever the
  // job's unit is in PEX Stock: a non-scrapped return record that hasn't
  // been redeployed to another job, on a job that has arrived — the same
  // base filter as listPexInventory. Covers direct allocations too (the pill
  // now clears once the unit is redeployed).
  const pexInStock = !!job?.pexAsReturn && job.pexAsReturn.status !== "SCRAPPED" && !job.pexAsReturn.consumedByJob && (job.status !== "TO_BE_RECEIVED" || !job.pexAsReturn.supplyJob);
  const [loading, setLoading] = useState(mode === "detail");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerOptions, setCustomerOptions] = useState<CustomerSelection[]>([]);
  const [showCustomerOptions, setShowCustomerOptions] = useState(false);
  // Inline "create a new customer" from the customer search field itself —
  // added at the user's request ("when selecting a client when adding a job
  // or changing client name in a job, add a way to create a new client if
  // not listed"), same "New supplier" pattern already used by the RFQ panel
  // further down this file (addNewSupplierAndRequestRfq), just creating a
  // plain customer via the existing master-data endpoint rather than a
  // job-scoped one — this has to work in "create" mode too, before a job
  // (and therefore a jobId) exists yet, so it can't reuse postAction/
  // putAction's "reload this job afterward" behavior the way the RFQ
  // version does.
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerAccountCode, setNewCustomerAccountCode] = useState("");
  // Extra details asked for in the New customer pop-up (all optional).
  const [newCustomerDetails, setNewCustomerDetails] = useState({ tradingName: "", telephone: "", email: "", contactFirstName: "", contactLastName: "", addressType: "BILLING", addressLine1: "", addressLine2: "", city: "", province: "", postalCode: "" });
  const [newCustomerError, setNewCustomerError] = useState("");
  const [addingCustomer, setAddingCustomer] = useState(false);
  // Machine make autofill — suggests from the company's Manufacturers
  // master-data list (Inventory sidebar), same source used for supplier
  // brand matching elsewhere. Still a free-text field underneath (not a
  // hard foreign key), so typing a make not yet in the list is still fine.
  const [machineMakeOptions, setMachineMakeOptions] = useState<SupplierOption[]>([]);
  const [showMachineMakeOptions, setShowMachineMakeOptions] = useState(false);
  // 2026-10-22, user request: "Machine Make - if a manufacturer is not listed it adds to list". See commitMachineMake.
  const [machineMakeLookupOk, setMachineMakeLookupOk] = useState(false);
  const [addedMakes, setAddedMakes] = useState<string[]>([]);
  // "Mechanic Strip"/"Mechanic Assemble" — the company's staff list, loaded
  // once on mount (small, fixed list, not a search-as-you-type field like
  // machine make above).
  const [mechanics, setMechanics] = useState<MechanicOption[]>([]);
  // 2026-10-05 — Document titles (Org Admin > Configuration > Document
  // titles) are the headings of the print views and the names of the PDFs
  // saved into the job's folder ("<JOB NUMBER> - <title>.pdf").
  const [documentTitles, setDocumentTitles] = useState<DocumentTitles>(DEFAULT_DOCUMENT_TITLES);
  const [savingDocumentKey, setSavingDocumentKey] = useState<string | null>(null);
  // 2026-10-13, user request: "when asking to save documents, can it ask the
  // user to save to local harddrive as well?" The question shown after a Print
  // (see offerToSave): save to the job folder, to this computer, both or neither.
  const [saveOffer, setSaveOffer] = useState<{ fileName: string; folder: boolean; computer: boolean; busy: boolean; choose: (choice: SaveChoice | null) => void } | null>(null);
  const [documentNotice, setDocumentNotice] = useState("");
  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/company-settings/document-titles", { cache: "no-store" })
      .then((response) => response.json())
      .then((body) => { if (!cancelled && body && !body.error) setDocumentTitles({ ...DEFAULT_DOCUMENT_TITLES, ...body }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);
  // "Sales representative" — 2026-09-22 user request: "add Sales
  // Representative same as mechanic field." Same admin-managed named-list
  // pattern as mechanics above, loaded once on mount the same way.
  const [salesRepresentatives, setSalesRepresentatives] = useState<SalesRepresentativeOption[]>([]);
  const [bulkPartLines, setBulkPartLines] = useState("");
  // Hides the "add parts" UI (job kit / typed or pasted list) behind an
  // explicit "Add parts to Job" toggle instead of showing it by default —
  // at the user's request, so the parts table itself leads on a job that
  // already has parts on it.
  const [showAddParts, setShowAddParts] = useState(false);
  // "Create picking slip" — 2026-09-16 user request: pick this job's own
  // outstanding parts against warehouse stock right from the Parts list,
  // instead of going to Stock Levels and searching for the job there. See
  // createPickSlipForJob's comment (inventory/service.ts) for why this
  // updates the job's existing part lines in place rather than creating
  // new ones the way Stock Levels' own pick flow does.
  const [creatingPickSlip, setCreatingPickSlip] = useState(false);
  // 2026-10-08 — parts the picking slip cannot list in full because other
  // jobs hold the stock; shown in a window before anything is created, each
  // with a tick to override that reservation. See previewPickSlipForJob.
  type PickSlipConflict = { lineId: string; partNumber: string; description: string | null; needed: string; availableNow: string; heldBack: string; onHand: string; reservedForThisJob: string; reservedByOthers: { reference: string; quantity: string }[] };
  const [pickSlipConflicts, setPickSlipConflicts] = useState<PickSlipConflict[] | null>(null);
  const [pickSlipOverrides, setPickSlipOverrides] = useState<string[]>([]);
  const [pickSlipError, setPickSlipError] = useState("");
  const [pickSlipResult, setPickSlipResult] = useState<{ pickedCount: number; outstandingCount: number; skipped?: { partNumber: string; reason: string }[]; pickSlip: { id: string; jobNumber: string | null; lines: { partNumber: string; supersededNumbers?: string; description: string | null; quantity: string; binLocationLabel: string | null }[] } | null } | null>(null);
  // 2026-09-29 — "Cancel"/"Delete" on a pick slip (user request: "need a
  // way to cancel picking slip if a error was made", later "add a delete
  // slip button and allocate stock back") — see cancelJobPickSlip below
  // and cancelPickSlip in inventory/service.ts. Keyed by pick slip id
  // (rather than a single boolean) since it now also gates each row of
  // jobPickSlips below, not just the just-created banner.
  const [cancellingPickSlipId, setCancellingPickSlipId] = useState<string | null>(null);
  // 2026-09-29 — user request: "make viewing already created pickslips
  // visible within the job self." Persistent list of every picking slip
  // ever created for this job (via either "Create picking slip" button
  // above, scoped by createPickSlipForJob, or Stock Levels' own separate
  // pick flow against this same job — listPickSlips returns both), so a
  // slip created in an earlier visit/session is still visible here, not
  // just the ephemeral pickSlipResult banner from just now.
  type JobPickSlipData = {
    id: string;
    createdAt: string;
    status: string;
    cancelledAt: string | null;
    cancelReason: string | null;
    jobNumber: string | null;
    // 2026-11-06: Awaiting picking / Partly picked / Picked, worked out by the server from the slip's part lines.
    pickState?: string;
    pickedLines?: number;
    lines: { partNumber: string; supersededNumbers?: string; description: string | null; quantity: string; binLocationLabel: string | null }[];
  };
  const [jobPickSlips, setJobPickSlips] = useState<JobPickSlipData[]>([]);
  const [jobPickSlipsLoading, setJobPickSlipsLoading] = useState(false);
  const [jobPickSlipsError, setJobPickSlipsError] = useState("");
  // RFQ moved into a popup, triggered by a button next to the parts
  // list/"Add / cross-check with stock" area — matches ModApp's RfqPanel
  // (its own request-quotes button opens a modal rather than showing the
  // comparison UI inline on the page at all times).
  const [showRfqPopup, setShowRfqPopup] = useState(false);
  const [receivingLineId, setReceivingLineId] = useState("");
  // 2026-11-10, user request: change a part line's quantity after it was added. The line being edited and the typed value.
  const [qtyEditLineId, setQtyEditLineId] = useState("");
  const [qtyEditValue, setQtyEditValue] = useState("");
  const [receiveQty, setReceiveQty] = useState("");
  // 2026-10-05 — for a line that is part from stock, part ordered: where the
  // units being received came from (see jobPartLineReceiveInput.source).
  const [receiveSource, setReceiveSource] = useState<"AUTO" | "STOCK" | "ORDER">("AUTO");
  // 2026-09-15 — orderEditLineId now marks which part-line row's supplier
  // typeahead is currently focused/open (see the "Supplier" column below),
  // not "which row is in a Save/Cancel edit form" — the "Change supplier"
  // button and the old combined order+supplier edit form it opened are
  // gone (user request: "make that the supplier field is also editable
  // without clicking the change supplier button").
  const [orderEditLineId, setOrderEditLineId] = useState("");
  const [orderSupplierQuery, setOrderSupplierQuery] = useState("");
  const [orderSupplierOptions, setOrderSupplierOptions] = useState<SupplierOption[]>([]);
  // 2026-10-05, user report: "typing into a supplier name field that is blank
  // does not pickup existing suppliers via dropdown ... Is the dropdown not
  // hidden behind a field?" The parts table sits inside .data-table-wrap
  // (overflow:auto, max-height), which CLIPS anything absolutely positioned
  // that pokes out of it, so the suggestions rendered but were cut off (and
  // only "appeared" when Tab happened to select the first one). The list is
  // now position:fixed at the input's on-screen rectangle, which no
  // overflow:auto ancestor can clip. Rect is re-measured on scroll/resize.
  const supplierBoxRef = useRef<HTMLDivElement | null>(null);
  const [supplierDropPos, setSupplierDropPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const [orderSupplierId, setOrderSupplierId] = useState("");
  // Bulk update — 2026-09-15, user request: "Parts list table, make it
  // that bulk update can be done on the parts to add supplier and order
  // number, instead of one at a time." A lightweight toolbar (not a new
  // backend endpoint): selected line ids get the same PATCH
  // /api/v1/jobs/[id]/parts/[lineId] call the single-row inline edits
  // already use, fired once per selected line.
  const [bulkEditMode, setBulkEditMode] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<Set<string>>(new Set());
  const [bulkOrderNumber, setBulkOrderNumber] = useState("");
  const [bulkSupplierId, setBulkSupplierId] = useState("");
  const [bulkSupplierQuery, setBulkSupplierQuery] = useState("");
  // 2026-09-22, user request: "Inside a job, at the part list section, add
  // a search bar to search for part number." Client-side filter over
  // job.partLines — a job's parts list is small enough that this doesn't
  // need a server round trip. Matches on part number OR description, since
  // a mechanic searching by memory may only recall one or the other.
  const [partSearchQuery, setPartSearchQuery] = useState("");
  const [bulkSupplierOptions, setBulkSupplierOptions] = useState<SupplierOption[]>([]);
  const [bulkSupplierPickerOpen, setBulkSupplierPickerOpen] = useState(false);
  const [bulkApplying, setBulkApplying] = useState(false);
  const [outworkSupplierQuery, setOutworkSupplierQuery] = useState("");
  const [outworkSupplierOptions, setOutworkSupplierOptions] = useState<SupplierOption[]>([]);
  const [outworkSupplierId, setOutworkSupplierId] = useState("");
  // 2026-09-15 — fixes "on parts table, when clicking a supplier, there is
  // a glitch as i have to click twice before it actually selects the
  // supplier, also when adding outwork": see openFileInNewTab's neighbour
  // fix note above for a different bug — this one is separate. Selecting a
  // supplier sets the query to that supplier's full name; since these
  // search effects only gated on "query long enough", the query CHANGING
  // (even to the just-picked name) re-armed the 200ms debounce and
  // re-fetched, which almost always matches that same supplier and
  // re-opens the dropdown a moment after the first click closed it — so
  // the selection had actually already registered, but it looked like
  // nothing happened until a second click closed the reopened dropdown for
  // good (a second click doesn't change the query, so nothing re-fires).
  // Fix: gate each debounce effect on an explicit "picker is open" flag
  // that a selection turns off directly, instead of inferring "closed"
  // from an empty options array that a stale in-flight fetch can refill.
  const [outworkSupplierPickerOpen, setOutworkSupplierPickerOpen] = useState(false);
  // 2026-09-16 — "if not on list create new supplier to allow outwork form
  // to work": tracks the inline create-supplier POST below (createSupplierInline)
  // so the option can show "Creating…" and disable itself mid-request.
  const [outworkCreatingSupplier, setOutworkCreatingSupplier] = useState(false);
  const [outworkDateSentOut, setOutworkDateSentOut] = useState("");
  const [outworkLines, setOutworkLines] = useState<Array<{ id: string; description: string; quantity: string; itemId?: string }>>([{ id: "row-1", description: "", quantity: "1", itemId: "" }]);
  // 2026-10-29, "link parts, specs, photos etc" to an item: the item picked for new parts / photos / files, the item filter on the
  // job's lists, and the item shown while an outwork line is being edited. Empty / "all" on a job with no items.
  const [itemFilter, setItemFilter] = useState("all");
  // Where the selected item's detail card is drawn: inside the Details tab (the item list itself sits above the tabs).
  const [selectedItemSlot, setSelectedItemSlot] = useState<HTMLElement | null>(null);
  // 2026-12-02, option A: where the list of jobs is drawn (left column) when a job holds several jobs.
  const [railSlot, setRailSlot] = useState<HTMLElement | null>(null);
  // 2026-12-02, user request: a job with several jobs opens on its first job (there is no Overview button in the job list). Done once per
  // job, so choosing "All" in a Parts / Outwork filter afterwards sticks.
  const defaultedJobId = useRef<string | null>(null);
  const firstJobItemId = job?.jobItems?.[0]?.id ?? null;
  useEffect(() => {
    if (mode !== "detail" || !job || !firstJobItemId || defaultedJobId.current === job.id) return;
    defaultedJobId.current = job.id;
    const insideJobs = !(industryBuild === "ENGINEERING" && String(job.type) !== "FIELD_SERVICE");
    if (insideJobs && tenantRole !== "USER") setItemFilter(firstJobItemId);
  }, [mode, job, firstJobItemId, industryBuild, tenantRole]);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [partItemId, setPartItemId] = useState("");
  const [photoItemId, setPhotoItemId] = useState("");
  const [attachmentItemId, setAttachmentItemId] = useState("");
  const [editOutworkItemId, setEditOutworkItemId] = useState("");
  const [editingOutworkId, setEditingOutworkId] = useState("");
  const [editOutworkSupplierQuery, setEditOutworkSupplierQuery] = useState("");
  const [editOutworkSupplierOptions, setEditOutworkSupplierOptions] = useState<SupplierOption[]>([]);
  const [editOutworkSupplierId, setEditOutworkSupplierId] = useState("");
  const [editOutworkSupplierPickerOpen, setEditOutworkSupplierPickerOpen] = useState(false);
  const [editOutworkCreatingSupplier, setEditOutworkCreatingSupplier] = useState(false);
  const [editOutworkDescription, setEditOutworkDescription] = useState("");
  const [editOutworkQuantity, setEditOutworkQuantity] = useState("1");
  const [editOutworkDateSentOut, setEditOutworkDateSentOut] = useState("");
  // 2026-10-01, user request ("be able to edit receive date like sent
  // date") — see editOutworkItem's comment in @/lib/jobs/service for how
  // this now also keeps `status` in sync (giving a date marks it
  // received, clearing it un-receives, same as the dedicated Mark
  // received/Undo receive actions).
  const [editOutworkDateReceived, setEditOutworkDateReceived] = useState("");
  const [editOutworkNotes, setEditOutworkNotes] = useState("");
  // Outwork's "record a new batch" form (supplier/date/items) moved into a
  // popup — 2026-09-10, user request: "make the outwork section a popup
  // screen for filling in supplier and outwork details" — matches the RFQ
  // panel's own showRfqPopup pattern below. The items table itself stays
  // inline, only the add-form is a modal now.
  const [showOutworkPopup, setShowOutworkPopup] = useState(false);
  // Attachments — new (see schema.prisma's JobAttachment comment).
  // 2026-10-27, user request (Mechanic view): Photos and Attachments are separate sections, each with its own upload form.
  // 2026-11-03: the files being added (and their tags / notes) now live inside JobFileUploader; only the busy flags stay here.
  const [photoUploading, setPhotoUploading] = useState(false);
  // 2026-10-06 — field jobs: which of Parts list / Pick slips / Follow-up is open.
  // 2026-10-27, job screen redesign: the open tab lives in the URL hash (#tab=parts) so a refresh or a shared link lands on the same tab.
  // Read after mount (not in the initial state) so the server and first client render agree.
  const [requestedTab, setRequestedTab] = useState<JobTabKey>("overview");
  useEffect(() => {
    const fromHash = tabFromHash(window.location.hash);
    if (fromHash) setRequestedTab(fromHash);
  }, []);
  const selectTab = useCallback((key: JobTabKey) => {
    setRequestedTab(key);
    try { window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${hashForTab(key)}`); } catch { /* the tab still switches without the URL update */ }
  }, []);
  const [partFilter, setPartFilter] = useState<PartFilter>("all");
  // Mechanic tablet layout (design C): which popup is open, which part line's details are open, and whether the search box is showing.
  const [tabletSheet, setTabletSheet] = useState<"addparts" | "pickslips" | "photos" | "notes" | "outwork" | null>(null);
  const [tabletLineId, setTabletLineId] = useState("");
  const [tabletSearchOpen, setTabletSearchOpen] = useState(false);
  // "in 3 days" style notes need the current day; set after mount so the server render and the browser agree.
  const [today, setToday] = useState<Date | null>(null);
  useEffect(() => { setToday(new Date()); }, []);
  const [attachmentUploading, setAttachmentUploading] = useState(false);
  // 2026-09-15, user request: "once a note is added [to an attachment],
  // allow a user to edit it as well." (Job notes themselves later moved
  // to a single autosaving field on 2026-09-16 and no longer use this
  // inline-edit pattern — attachments still do.)
  const [editingAttachmentId, setEditingAttachmentId] = useState("");
  const [editingAttachmentNotes, setEditingAttachmentNotes] = useState("");
  const [savingAttachmentNotes, setSavingAttachmentNotes] = useState(false);
  // Activity history hidden behind a toggle instead of shown by default —
  // 2026-09-10, user request ("Active history also only to be visible on
  // click, not visible from beginning").
  const [showActivityHistory, setShowActivityHistory] = useState(true);
  // supplierAddressLines/supplierVat added 2026-09-16 — user request: print
  // the supplier's full block (name bold, address lines stacked, VAT
  // number) instead of a bare "Supplier: {name}" line. dateSentOut renamed
  // dateCaptured to match the same request's relabeled/repositioned date
  // field on the printed note (same underlying date, just relabeled).
  const [deliveryNote, setDeliveryNote] = useState<{ jobNumber: string; supplierName: string; supplierAddressLines: string[]; supplierVat: string | null; dateCaptured: string | null; make: string; model: string; serial: string; items: Array<{ description: string; quantity: number }> } | null>(null);
  // Print Delivery Note (the job's own delivery note): the line items and notes are edited here first, so what is printed and what is saved as a PDF are the same.
  // 2026-10-29, Engineering multi-item jobs: a line can belong to an item (itemId); deliveryDate is the date on this note and
  // markDelivered moves the ticked ready items to Delivered once it is printed.
  // 2026-10-29, Engineering delivery note register: bumped after a note is recorded so the job's list of notes reloads.
  const [dnRefresh, setDnRefresh] = useState(0);
  // 2026-11-26, New Job: Commercial & logistics starts collapsed (optional, can be filled in any time after creating).
  const [commercialOpen, setCommercialOpen] = useState(false);
  const [jobDnDraft, setJobDnDraft] = useState<{ items: Array<{ description: string; quantity: string; itemId?: string }>; notes: string; deliveryDate?: string; markDelivered?: boolean; onNoteIds?: string[] } | null>(null);
  // Job header switched from position:sticky to position:fixed — 2026-09-10,
  // user request: sticky's small "catch up" scroll (it only locks in place
  // once its normal-flow position reaches the pinned offset) still visibly
  // moved on scroll, and the user wanted it stationary from the moment the
  // page loads. Fixed elements are pulled out of document flow entirely, so
  // a spacer with the header's live measured height is rendered right after
  // it (see the JSX below) to stop the rest of the job page from sliding
  // up underneath it. ResizeObserver keeps the spacer in sync as the
  // header's own height changes (Job status panel and inline error appear
  // only conditionally, and the header-action buttons can wrap).
  //
  // A callback ref (not useRef + an empty-deps effect) on purpose: this
  // component early-returns a plain "Loading job…" placeholder while
  // `loading` is true (see below), so .job-sticky-header doesn't exist in
  // the DOM at all on that first render. A useRef-based effect with `[]`
  // deps ran once against that still-null ref and then never ran again —
  // once loading finished and the real header mounted, nothing was left
  // watching it, so the spacer stayed frozen at its initial 0px and every
  // section below it (starting with Customer details) rendered hidden
  // behind the fixed header instead of below it. A callback ref re-fires
  // (and so does this effect, via stickyHeaderNode in its deps) the moment
  // React actually attaches the DOM node, whenever that happens to be.
  const [stickyHeaderNode, setStickyHeaderNode] = useState<HTMLDivElement | null>(null);
  const [stickyHeaderHeight, setStickyHeaderHeight] = useState(0);
  useEffect(() => {
    if (!stickyHeaderNode) return;
    const update = () => setStickyHeaderHeight(stickyHeaderNode.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stickyHeaderNode);
    return () => observer.disconnect();
  }, [stickyHeaderNode]);
  const [rfqSupplierQuery, setRfqSupplierQuery] = useState("");
  const [rfqSupplierOptions, setRfqSupplierOptions] = useState<SupplierOption[]>([]);
  const [rfqSupplierId, setRfqSupplierId] = useState("");
  const [rfqBrandLabel, setRfqBrandLabel] = useState("");
  const [rfqSupplierPickerOpen, setRfqSupplierPickerOpen] = useState(false);
  const [rfqSendEmail, setRfqSendEmail] = useState(true);
  // 2026-09-29, user report: "on RFQ form inside a job, when resending an
  // email (Clicking retry) no confirmation or notification is displayed, a
  // user wont know what is happening." resendRfq used to go through the
  // generic postAction helper, which only ever surfaces a message on
  // failure (via the shared `error` banner) and reloads silently on
  // success — so a successful retry looked identical to doing nothing at
  // all, unless you happened to notice the status pill change. rfqResendId
  // drives a per-row spinner on the exact button clicked (not the whole
  // page's generic `saving` flag, so other rows stay usable); rfqResendResult
  // is a banner right above the table, same "feedback next to the action
  // that produced it" convention as the pick-slip/logo-upload banners
  // elsewhere in this app.
  const [rfqResendId, setRfqResendId] = useState("");
  const [rfqResendResult, setRfqResendResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [showRfqNewSupplierForm, setShowRfqNewSupplierForm] = useState(false);
  const [rfqNewSupplierName, setRfqNewSupplierName] = useState("");
  const [rfqNewSupplierEmail, setRfqNewSupplierEmail] = useState("");
  const [rfqNewSupplierSendEmail, setRfqNewSupplierSendEmail] = useState(true);
  // Outbound RFQ attachment (a drawing, spec sheet or photo sent WITH the
  // request) — added 2026-09-14. One file input shared by both the
  // "existing supplier" and "new supplier" request-quote actions below,
  // since only one of those is used per click.
  const [rfqAttachmentFile, setRfqAttachmentFile] = useState<File | null>(null);
  // 2026-09-29 — user request: "move the import quote section to its own
  // place... add a 'Compare quotes' button next to bulk update button
  // which lets the user view the suppliers requested from in table form
  // next to each other, allow user to import quote received for the
  // respective supplier or fill in amounts next to part number." Replaces
  // the old single-supplier-at-a-time "Record quote" drawer (which lived
  // inside the Request quotes (RFQ) popup, one supplier hidden behind the
  // next) with a dedicated dialog of its own, opened from the main Parts
  // list toolbar, where every requested supplier is its own editable
  // column in one table, so prices can be imported or typed in for any
  // supplier without leaving the others out of view.
  type QuoteDraftLine = { unitPrice: string; available: boolean; notes: string; leadTime: string };
  const [showQuoteComparePopup, setShowQuoteComparePopup] = useState(false);
  const [quoteDrafts, setQuoteDrafts] = useState<Record<string, Record<string, QuoteDraftLine>>>({});
  const [quoteNotesByRequest, setQuoteNotesByRequest] = useState<Record<string, string>>({});
  const [quoteFiles, setQuoteFiles] = useState<Record<string, File | null>>({});
  const [quoteAnalyzingId, setQuoteAnalyzingId] = useState("");
  const [quoteGuessCounts, setQuoteGuessCounts] = useState<Record<string, number>>({});
  // How many lines an imported file left ticked N/A for each supplier (see analyzeQuoteFileForRequest).
  const [quoteNaCounts, setQuoteNaCounts] = useState<Record<string, number>>({});
  // 2026-10-12 — one-line result of the last file import per supplier column (what was read, what was set to N/A).
  const [quoteImportNotes, setQuoteImportNotes] = useState<Record<string, string>>({});
  const [quoteSavingId, setQuoteSavingId] = useState("");
  // 2026-09-29 — follow-up polish on the Compare quotes dialog: the
  // read-only "Saved quotes" comparison is now tucked behind its own
  // "Compare Prices" button instead of always showing (user request:
  // "move the saved quotes section behind a button that says 'Compare
  // Prices'"), and the whole dialog can be expanded to use most of the
  // screen (user request: "make the dialog be able to maximize the
  // screen as to get a better view"). Follow-up same day: "when clicking
  // the compare Prices button, make that it opens its own dialog" — this
  // flag now gates a second, separate popup (stacked on top of the
  // Compare quotes dialog) instead of an inline expand/collapse section,
  // so it gets its own header and close button rather than sharing space
  // and scroll with the entry table above it.
  const [showSavedQuotesCompare, setShowSavedQuotesCompare] = useState(false);
  const [quoteCompareMaximized, setQuoteCompareMaximized] = useState(false);
  // 2026-10-08, user request: "the compare pricing window, add a ok and cancel
  // button at the bottom right, same with the saved quotes window". Stars
  // clicked in the Saved quotes dialog are now staged here (partLineId ->
  // chosen rfqQuoteId, or null = cleared) and only written when OK is
  // pressed; Cancel / X just drops them.
  const [pendingPreferred, setPendingPreferred] = useState<Record<string, string | null>>({});
  const [applyingPreferred, setApplyingPreferred] = useState(false);
  const [savingAllQuotes, setSavingAllQuotes] = useState(false);
  // 2026-10-29: the follow-up result (sent / not sent / error) opens in its own small window.
  const [followupDialog, setFollowupDialog] = useState<FollowupOutcome | null>(null);
  const [jobKitQuery, setJobKitQuery] = useState("");
  const [jobKitOptions, setJobKitOptions] = useState<JobKitOption[]>([]);
  const [jobKitId, setJobKitId] = useState("");
  // PexRecord linking — search for an unlinked PEX_RETURN job to attach to
  // this PEX_SUPPLY job (matches ModApp's LinkPexReturnJobForm combobox).
  const [pexReturnJobQuery, setPexReturnJobQuery] = useState("");
  const [pexReturnJobOptions, setPexReturnJobOptions] = useState<PexJobRef[]>([]);
  const [selectedPexReturnJobId, setSelectedPexReturnJobId] = useState("");
  const [pexLinkOpen, setPexLinkOpen] = useState(false);
  // Shape matches getPexRecordHistory's actual (flat, not nested) return
  // value in pex/service.ts — see PexHistoryEntry/PexHistoryCycle above.
  const [pexHistory, setPexHistory] = useState<PexHistoryResponse | null>(null);
  const [pexHistoryLoading, setPexHistoryLoading] = useState(false);
  const [dialog, setDialog] = useState<null | "close" | "reopen" | "returned-unrepaired" | "pex-scrap">(null);
  // Full autosave (2026-09-14, user request: "make it that it autosaves
  // all changes without having to click save button" — the Save button is
  // removed entirely in detail/edit mode, see header-actions below).
  // "idle"/"saving"/"error" mirrors whether the debounced PATCH below is
  // caught up, in flight, or the last attempt failed; the Back-link click
  // handler (handleBackClick) only interrupts navigation for the latter
  // two, per the user's own scoping of when the "unsaved changes" popup
  // should fire.
  const [autosaveState, setAutosaveState] = useState<"idle" | "saving" | "error">("idle");
  // 2026-11-05, user request (saving on the job screen is slow, and typing in one field then the next could lose the next field):
  //  - baselineRef: the job fields as the server last confirmed them. A save sends only what differs from it, and a reload of the job
  //    keeps anything typed that differs from it (mergeServerForm), so a reload can never put an old value over what is being typed;
  //  - saver: one save at a time (a request during a save asks for one follow-up, not a second save in parallel);
  //  - saveEpoch: bumped whenever a save is confirmed. A reload that started before that is stale and is dropped (and retried shortly);
  //  - formRef: the latest form values for timers and event handlers that must not read a stale render.
  // This replaces skipNextAutosave, which swallowed the first edit after a save when the reload changed no field value.
  const baselineRef = useRef<JobFormValues | null>(null);
  const formRef = useRef<JobFormValues>({});
  const saveEpoch = useRef(0);
  const inFlightChanges = useRef<Record<string, unknown> | null>(null);
  const leaveSent = useRef<Record<string, unknown> | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadRef = useRef<(silent?: boolean) => Promise<void>>(async () => {});
  const [saver] = useState(() => createSerialRunner());
  // 2026-10-06 — the field-service report fields (technician ... follow-up)
  // autosave like every other field (runFieldReportAutosave below). While any of
  // them has unsaved typing, a background reload of the job (e.g. after an
  // attachment upload) must not overwrite what is being typed; the version
  // counter lets a save that finished while the person kept typing leave the
  // newer typing marked as unsaved.
  const fieldReportDirty = useRef(false);
  const fieldReportVersion = useRef(0);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 2026-09-15 bug fix — "parts table, when changing supplier it refuses,
  // always goes back to previous one." saveOrderNumberInline and
  // saveSupplierInline both PATCH the same part-line endpoint and both have
  // to resend the *other* field's current value alongside the one they're
  // actually changing (the API resets whichever field is omitted to null),
  // so each used to read that other value off the `line` object captured at
  // render time. That's fine on its own, but the two saves fire from two
  // different inputs in the same row (typing a PO number then tabbing to
  // the supplier field is the common case) and neither waited for the
  // other — if the order-number request (carrying the *old*, not-yet-
  // -changed supplier id, correctly, since it fired before the pick) simply
  // resolved after the supplier request, it silently overwrote the fresh
  // supplier back to the old one. jobRef mirrors `job` synchronously
  // (state updates land a render later, which is too slow here) so both
  // saves can look up the other field's value fresh at the moment they
  // actually run, and partLineSaveQueue below serializes same-row saves so
  // they always apply in the order the user triggered them rather than
  // whatever order the network happens to resolve them in.
  const jobRef = useRef<JobDetail | null>(null);
  const partLineSaveQueue = useRef<Record<string, Promise<void>>>({});
  function queueRowSave(lineId: string, run: () => Promise<void>) {
    const prior = partLineSaveQueue.current[lineId] || Promise.resolve();
    const next = prior.then(run, run);
    partLineSaveQueue.current[lineId] = next;
    return next;
  }

  // 2026-10-02 — user request: "When clicking in fields that have dropdowns,
  // and i click onto another field, the dropdown does not go away." Every
  // typeahead in this file (Machine make, Customer, Apply job kit, bulk
  // Supplier, the parts-table Supplier column, RFQ supplier, Outwork
  // supplier x2, link an unlinked PEX return job) opens its own
  // .selector-results dropdown purely based on "do we currently have
  // options" — nothing ever closed it again once focus moved on, so
  // clicking straight from one of these fields into another left the
  // previous dropdown hanging open on screen. Attached as onBlur on each
  // dropdown's own wrapping element (the <label>/<td> containing both the
  // input and its .selector-results), this closes it as soon as focus moves
  // OUTSIDE that wrapper — but NOT when focus moves to one of the
  // dropdown's own option buttons (checked via relatedTarget, which the
  // browser sets to whatever element focus is moving TO), so clicking an
  // actual option still works exactly as before this fix.
  function closeDropdownUnlessWithin(close: () => void) {
    return (e: FocusEvent<HTMLElement>) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      close();
    };
  }

  // 2026-10-29, Engineering multi-item jobs: the items typed on the New Job screen (see JobItemsEditor).
  const [newItems, setNewItems] = useState<ItemDraft[]>(() => [blankDraft()]);
  // 2026-11-25, "multiple jobs within a job": a Workshop company's New Job screen stays an ordinary single job until "Add another job to
  // this job" is pressed, which turns the machine / component card into the list of jobs (Engineering always shows the list).
  const [createMulti, setCreateMulti] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({
    customerId: "",
    dateReceived: "",
    customerReference: "",
    customerPo: "",
    machineMake: "",
    machineModel: "",
    machineSerial: "",
    component: "",
    componentModel: "",
    componentType: "",
    componentSerial: "",
    componentPartNumber: "",
    description: "",
    type: "STANDARD_REPAIR",
    isWarranty: "",
    etaDate: "",
    mechanicEtaDate: "",
    stripMechanicId: "",
    buildMechanicId: "",
    relationshipNotes: "",
    quoteNumber: "",
    quoteDate: "",
    salesOrderNumber: "",
    salesOrderDate: "",
    invoiceNumber: "",
    invoiceDate: "",
    purchaseOrderNumber: "",
    purchaseOrderDate: "",
    purchaseOrderStatus: "TBA",
    deliveryDate: "",
    deliveryType: "",
    receivingTransport: "",
    kmsTravelled: "",
    paymentDateReceived: "",
    paymentNotApplicable: "",
    machineHours: "",
    plantNumber: "",
    reportNumber: "",
    importTrackingNumber: "",
    previousJobNumber: "",
    salesRepresentativeId: "",
    closingOutcome: "",
    closingNote: "",
    reopenStatus: "TO_BE_RECEIVED",
    reopenReason: "",
    returnedUnrepairedReason: "",
    notes: "",
    fieldSite: "",
    fieldTechnician: "",
    fieldVehicle: "",
    fieldHours: "",
    fieldReport: "",
    siteContactName: "",
    siteContactPhone: "",
    siteAddress: "",
    accessNotes: "",
    fieldScheduledDate: "",
    fieldHoursNormal: "",
    fieldHoursOvertime: "",
    fieldHoursTravelled: "",
    fieldFindings: "",
    fieldWorkDone: "",
    fieldRecommendations: "",
    fieldFollowUp: "",
    fieldFollowUpDate: "",
    warrantyStatus: "PENDING",
    warrantyNotes: "",
    warrantyHistorical: "",
    pexScrapReason: "",
    pexNotes: "",
  });

  // Reloads the job once saving has gone quiet (no save running, nothing waiting to be saved).
  const scheduleRefresh = useCallback((delay: number) => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    const wait = (ms: number) => {
      refreshTimer.current = setTimeout(() => {
        refreshTimer.current = null;
        if (saver.isRunning() || autosaveTimer.current) wait(1000);
        else void loadRef.current(true);
      }, ms);
    };
    wait(delay);
  }, [saver]);

  const load = useCallback(async (silent?: boolean) => {
    if (!jobId) return;
    if (!silent) setLoading(true);
    setError("");
    const epochAtStart = saveEpoch.current;
    try {
      const response = await fetch(`/api/v1/jobs/${jobId}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message || "Unable to load job.");
      // A background reload that started before a save was confirmed (or is landing mid-save) holds older values than the server now
      // has. Applying it would put them back over newer typing, so it is dropped and tried again once saving is quiet.
      if (silent && (epochAtStart !== saveEpoch.current || saver.isRunning())) { scheduleRefresh(400); return; }
      setJob(body);
      // See jobRef's own comment above — kept in sync right here (not via
      // a useEffect keyed on `job`) so it's already current by the time a
      // queued row save reads it, with zero extra render lag.
      jobRef.current = body;
      const serverFields: Record<string, string> = {
        customerId: body.customerId || "",
        dateReceived: body.dateReceived ? String(body.dateReceived).slice(0, 10) : "",
        customerReference: body.customerReference || "",
        customerPo: body.customerPo || "",
        machineMake: body.machineMake || "",
        machineModel: body.machineModel || "",
        machineSerial: body.machineSerial || "",
        component: body.component || "",
        componentModel: body.componentModel || "",
        componentType: body.componentType || "",
        componentSerial: body.componentSerial || "",
        componentPartNumber: body.componentPartNumber || "",
        description: body.description || "",
        notes: body.notes || "",
        type: body.type || "STANDARD_REPAIR",
        isWarranty: jobIsWarranty(body) ? "true" : "",
        etaDate: body.etaDate ? String(body.etaDate).slice(0, 10) : "",
        mechanicEtaDate: body.mechanicEtaDate ? String(body.mechanicEtaDate).slice(0, 10) : "",
        stripMechanicId: body.stripMechanicId || "",
        buildMechanicId: body.buildMechanicId || "",
        relationshipNotes: body.relationshipNotes || "",
        quoteNumber: body.quoteNumber || "",
        quoteDate: body.quoteDate ? String(body.quoteDate).slice(0, 10) : "",
        salesOrderNumber: body.salesOrderNumber || "",
        salesOrderDate: body.salesOrderDate ? String(body.salesOrderDate).slice(0, 10) : "",
        invoiceNumber: body.invoiceNumber || "",
        invoiceDate: body.invoiceDate ? String(body.invoiceDate).slice(0, 10) : "",
        purchaseOrderNumber: body.purchaseOrderNumber || body.customerPo || "",
        purchaseOrderDate: body.purchaseOrderDate ? String(body.purchaseOrderDate).slice(0, 10) : "",
        purchaseOrderStatus: body.purchaseOrderStatus || "TBA",
        deliveryDate: body.deliveryDate ? String(body.deliveryDate).slice(0, 10) : "",
        deliveryType: body.deliveryType || "",
        receivingTransport: body.receivingTransport || "",
        kmsTravelled: body.kmsTravelled != null ? String(body.kmsTravelled) : "",
        paymentDateReceived: body.paymentDateReceived ? String(body.paymentDateReceived).slice(0, 10) : "",
        paymentNotApplicable: body.paymentNotApplicable ? "true" : "",
        machineHours: body.machineHours != null ? String(body.machineHours) : "",
        plantNumber: body.plantNumber || "",
        reportNumber: body.reportNumber || "",
        importTrackingNumber: body.importTrackingNumber || "",
        previousJobNumber: body.previousJobNumber || "",
        salesRepresentativeId: body.salesRepresentativeId || "",
        reopenStatus: statusStepsForJobType(body.type, industryBuild)[0],
        fieldSite: body.fieldServiceReport?.site ? String(body.fieldServiceReport.site) : "",
        fieldTechnician: body.fieldServiceReport?.technician ? String(body.fieldServiceReport.technician) : "",
        fieldVehicle: body.fieldServiceReport?.vehicle ? String(body.fieldServiceReport.vehicle) : "",
        fieldHours: body.fieldServiceReport?.hours ? String(body.fieldServiceReport.hours) : "",
        // 2026-10-06 — user request: Report and Findings are the same thing, so field jobs
        // show ONE "Report" box. Anything previously typed in Findings is appended to the
        // Report text here (display only; it is written back, and Findings cleared, the next
        // time the report is edited and autosaved).
        fieldReport: [body.fieldServiceReport?.report, body.fieldServiceReport?.findings].filter(Boolean).map(String).join("\n\n"),
        siteContactName: body.siteContactName || "",
        siteContactPhone: body.siteContactPhone || "",
        siteAddress: body.siteAddress || "",
        accessNotes: body.accessNotes || "",
        fieldScheduledDate: body.fieldServiceReport?.scheduledDate ? String(body.fieldServiceReport.scheduledDate).slice(0, 10) : "",
        fieldHoursNormal: body.fieldServiceReport?.hoursNormal != null ? String(body.fieldServiceReport.hoursNormal) : "",
        fieldHoursOvertime: body.fieldServiceReport?.hoursOvertime != null ? String(body.fieldServiceReport.hoursOvertime) : "",
        fieldHoursTravelled: body.fieldServiceReport?.hoursTravelled != null ? String(body.fieldServiceReport.hoursTravelled) : "",
        fieldFindings: "",
        fieldWorkDone: body.fieldServiceReport?.workDone ? String(body.fieldServiceReport.workDone) : "",
        fieldRecommendations: body.fieldServiceReport?.recommendations ? String(body.fieldServiceReport.recommendations) : "",
        fieldFollowUp: body.fieldServiceReport?.followUpRequired ? "true" : "",
        fieldFollowUpDate: body.fieldServiceReport?.followUpDate ? String(body.fieldServiceReport.followUpDate).slice(0, 10) : "",
        warrantyStatus: body.warranty?.status ? String(body.warranty.status) : "PENDING",
        warrantyNotes: body.warranty?.notes ? String(body.warranty.notes) : "",
        warrantyHistorical: body.warranty?.historicalSourceStatus ? String(body.warranty.historicalSourceStatus) : "",
        pexNotes: String((body.pexAsSupply?.notes ?? body.pexAsReturn?.notes) || ""),
      };
      // Keep whatever has been typed that the server has not confirmed yet (see baselineRef above).
      const merged = mergeServerForm(formRef.current, serverFields, baselineRef.current);
      baselineRef.current = nextBaseline(serverFields, merged);
      formRef.current = { ...formRef.current, ...merged };
      setForm((current) => ({
        ...current,
        ...merged,
        // Keep unsaved field-report typing (see fieldReportDirty above).
        ...(fieldReportDirty.current ? Object.fromEntries(FIELD_REPORT_KEYS.map((key) => [key, current[key]])) : {}),
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load job.");
    } finally {
      setLoading(false);
    }
  }, [jobId, saver, scheduleRefresh]);

  /* eslint-disable react-hooks/set-state-in-effect -- async resource loading and search result synchronization are intentional here */
  useEffect(() => { void load(); }, [load]);

  // 2026-10-08, user request: small profile circles showing who has this job
  // open. A heartbeat every 3 seconds (paused while this tab is hidden, so a
  // forgotten tab drops out) returns everyone currently in the job; leaving
  // the page removes the person straight away.
  useEffect(() => {
    if (mode !== "detail" || !jobId) return;
    let stopped = false;
    const beat = async () => {
      if (stopped || document.hidden) return;
      try {
        const res = await fetch(`/api/v1/jobs/${jobId}/presence`, { method: "POST", cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json() as { viewers?: JobViewer[] };
        if (!stopped) setJobViewers(data.viewers ?? []);
      } catch { /* presence is a nicety, never an error banner */ }
    };
    void beat();
    const timer = window.setInterval(() => { void beat(); }, 3000);
    const onVisible = () => { if (!document.hidden) void beat(); };
    document.addEventListener("visibilitychange", onVisible);
    const leave = () => { try { void fetch(`/api/v1/jobs/${jobId}/presence`, { method: "DELETE", keepalive: true }); } catch { /* ignore */ } };
    window.addEventListener("pagehide", leave);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [mode, jobId]);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/v1/jobs/mechanics", { cache: "no-store" });
        const b = await r.json();
        if (r.ok) setMechanics(b.items || []);
      } catch {
        // Convenience list for picking an existing staff member — the
        // fields underneath still save/load fine if this fails, same
        // "options are a convenience" approach used elsewhere on this page.
      }
    })();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/v1/jobs/sales-representatives", { cache: "no-store" });
        const b = await r.json();
        if (r.ok) setSalesRepresentatives(b.items || []);
      } catch {
        // Convenience list, same "options are a convenience" approach as
        // the mechanics load above.
      }
    })();
  }, []);

  useEffect(() => {
    const q = customerQuery.trim();
    if (q.length < 2) { setCustomerOptions([]); return; }
    const timer = setTimeout(async () => {
      const r = await fetch(`/api/v1/selections/customers?q=${encodeURIComponent(q)}`, { cache: "no-store" });
      const b = await r.json();
      setCustomerOptions(b.items || []);
    }, 200);
    return () => clearTimeout(timer);
  }, [customerQuery]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      const r = await fetch(`/api/v1/master-data/manufacturers?q=${encodeURIComponent(form.machineMake.trim())}&status=active&pageSize=20`, { cache: "no-store" });
      const b = await r.json();
      setMachineMakeLookupOk(r.ok);
      setMachineMakeOptions(b.items || []);
    }, 200);
    return () => clearTimeout(timer);
  }, [form.machineMake]);

  useEffect(() => {
    if (!orderEditLineId) { setSupplierDropPos(null); return; }
    const measure = () => {
      const el = supplierBoxRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const width = Math.max(r.width, 240);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      if (below < 180 && above > below) setSupplierDropPos({ left, width, bottom: window.innerHeight - r.top + 2, maxHeight: Math.min(280, above) });
      else setSupplierDropPos({ left, width, top: r.bottom + 2, maxHeight: Math.min(280, Math.max(below, 120)) });
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => { window.removeEventListener("scroll", measure, true); window.removeEventListener("resize", measure); };
  }, [orderEditLineId, orderSupplierOptions.length]);

  useEffect(() => {
    if (!orderEditLineId) { setOrderSupplierOptions([]); return; }
    const q = orderSupplierQuery.trim();
    if (q.length < 2) { setOrderSupplierOptions([]); return; }
    const timer = setTimeout(async () => {
      const r = await fetch(`/api/v1/master-data/suppliers?q=${encodeURIComponent(q)}&status=active&pageSize=20`, { cache: "no-store" });
      const b = await r.json();
      setOrderSupplierOptions(b.items || []);
    }, 200);
    return () => clearTimeout(timer);
  }, [orderSupplierQuery, orderEditLineId]);

  useEffect(() => {
    if (!outworkSupplierPickerOpen) { setOutworkSupplierOptions([]); return; }
    const q = outworkSupplierQuery.trim();
    if (q.length < 2) { setOutworkSupplierOptions([]); return; }
    const timer = setTimeout(async () => {
      const r = await fetch(`/api/v1/master-data/suppliers?q=${encodeURIComponent(q)}&status=active&pageSize=20`, { cache: "no-store" });
      const b = await r.json();
      setOutworkSupplierOptions(b.items || []);
    }, 200);
    return () => clearTimeout(timer);
  }, [outworkSupplierQuery, outworkSupplierPickerOpen]);

  useEffect(() => {
    if (!editingOutworkId || !editOutworkSupplierPickerOpen) { setEditOutworkSupplierOptions([]); return; }
    const q = editOutworkSupplierQuery.trim();
    if (q.length < 2) { setEditOutworkSupplierOptions([]); return; }
    const timer = setTimeout(async () => {
      const r = await fetch(`/api/v1/master-data/suppliers?q=${encodeURIComponent(q)}&status=active&pageSize=20`, { cache: "no-store" });
      const b = await r.json();
      setEditOutworkSupplierOptions(b.items || []);
    }, 200);
    return () => clearTimeout(timer);
  }, [editOutworkSupplierQuery, editingOutworkId, editOutworkSupplierPickerOpen]);

  // 2026-09-29, user request: "adding a supplier field must be searchable
  // and scrollable" on the Request quote form — this used to show nothing
  // at all until 2+ characters were typed, so there was no way to just
  // browse the supplier list. /api/v1/master-data/suppliers already
  // returns every active supplier (alphabetical) when `q` is empty — see
  // listMaster's "suppliers" case in master-data/service.ts, which only
  // adds the name/code/description filter `q.q &&` — so opening the picker
  // with nothing typed now loads that first page straight away, and typing
  // narrows it the same as before. The dropdown itself (.selector-results)
  // already scrolls at 280px max-height.
  useEffect(() => {
    if (!rfqSupplierPickerOpen) { setRfqSupplierOptions([]); return; }
    const q = rfqSupplierQuery.trim();
    const timer = setTimeout(async () => {
      // 2026-10-08: served by the job's own RFQ endpoint so suppliers that deal
      // in the job's machine make come first (matchesBrand).
      const r = await fetch(`/api/v1/jobs/${jobId}/rfq?suppliers=1${q ? `&q=${encodeURIComponent(q)}` : ""}`, { cache: "no-store" });
      const b = await r.json();
      setRfqSupplierOptions(b.items || []);
      setRfqBrandLabel(b.brand || "");
    }, 200);
    return () => clearTimeout(timer);
  }, [rfqSupplierQuery, rfqSupplierPickerOpen, jobId]);

  // Bulk part-line update — see bulkEditMode's declaration above.
  useEffect(() => {
    if (!bulkSupplierPickerOpen) { setBulkSupplierOptions([]); return; }
    const q = bulkSupplierQuery.trim();
    if (q.length < 2) { setBulkSupplierOptions([]); return; }
    const timer = setTimeout(async () => {
      const r = await fetch(`/api/v1/master-data/suppliers?q=${encodeURIComponent(q)}&status=active&pageSize=20`, { cache: "no-store" });
      const b = await r.json();
      setBulkSupplierOptions(b.items || []);
    }, 200);
    return () => clearTimeout(timer);
  }, [bulkSupplierQuery, bulkSupplierPickerOpen]);

  // 2026-09-19, user request: "when selecting a kit in a job parts section,
  // the search kit dropdown is visible before even typing." This effect ran
  // on mount with jobKitQuery still empty ("") and fetched
  // /api/v1/job-kits?q=&status=active — an empty q matches every active
  // kit, not none — so jobKitOptions was already populated (and the
  // dropdown, which just renders whenever jobKitOptions.length > 0, already
  // visible) before the user typed anything. Every other search-as-you-type
  // picker in this file (bulk supplier, parts, etc.) already guards on a
  // minimum query length before fetching — this one just never had it.
  useEffect(() => {
    if (!jobId) return;
    const q = jobKitQuery.trim();
    if (q.length < 2) { setJobKitOptions([]); return; }
    const timer = setTimeout(async () => {
      const r = await fetch(`/api/v1/job-kits?q=${encodeURIComponent(q)}&status=active&pageSize=20`, { cache: "no-store" });
      const b = await r.json();
      setJobKitOptions((b.items || []).filter((item: JobKitOption) => item.active !== false));
    }, 200);
    return () => clearTimeout(timer);
  }, [jobId, jobKitQuery]);

  // Only relevant on a PEX_SUPPLY job that doesn't have a return job linked
  // yet — searches unlinked, active PEX_RETURN jobs (mirrors ModApp's
  // LinkPexReturnJobForm combobox, adapted to Apollo's own job vocabulary).
  useEffect(() => {
    // 2026-12-01: also while "Link another PEX return" is open on a supply job that already has a return job.
    if (job?.type !== "PEX_SUPPLY" || (job.pexAsSupply?.returnJob && !pexLinkOpen)) { setPexReturnJobOptions([]); return; }
    const q = pexReturnJobQuery.trim();
    const timer = setTimeout(async () => {
      const r = await fetch(`/api/v1/pex-tracking/unlinked-return-jobs?q=${encodeURIComponent(q)}`, { cache: "no-store" });
      const b = await r.json();
      setPexReturnJobOptions((b.items || []) as PexJobRef[]);
    }, 200);
    return () => clearTimeout(timer);
  }, [job?.type, job?.pexAsSupply?.returnJob, pexLinkOpen, pexReturnJobQuery]);

  const title = useMemo(() => job?.jobNumber || job?.draftNumber || "New job", [job]);

  // 2026-10-22, user request: "Machine Make (make this field so that if a manufacturer is not listed it adds to the list)".
  // A new job adds the typed make to the manufacturers list when it is created (server side, createJob). On an existing job the
  // form autosaves while you type, so the make is added once you leave the field (not on every pause mid-word).
  const makeTyped = form.machineMake.trim();
  const makeListed = !makeTyped || addedMakes.includes(makeTyped.toLowerCase()) || machineMakeOptions.some((m) => m.name.trim().toLowerCase() === makeTyped.toLowerCase());
  const newMakeHint = makeTyped.length >= 2 && machineMakeLookupOk && !makeListed
    ? (mode === "create" ? "Not in the manufacturers list yet - it will be added when the job is saved." : "Not in the manufacturers list yet - it will be added when you leave this field.")
    : "";
  async function commitMachineMake() {
    if (mode !== "detail" || !jobId || !machineMakeLookupOk || makeTyped.length < 2 || makeListed) return;
    try {
      const r = await fetch("/api/v1/jobs/machine-make", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: makeTyped }) });
      if (r.ok) setAddedMakes((prev) => [...prev, makeTyped.toLowerCase()]);
    } catch { /* best effort - the make is still saved on the job */ }
  }

  // 2026-10-30, user request: a machinist / sales rep typed on a job that is not in the dropdown is added to the list (the one Settings >
  // Users > User Setup manages). The new name is selected by the caller.
  async function createStaffOption(kind: "mechanic" | "salesRep", name: string): Promise<NamedOption> {
    const url = kind === "mechanic" ? "/api/v1/jobs/mechanics" : "/api/v1/jobs/sales-representatives";
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b?.error?.message || "Unable to add that name.");
    const option: NamedOption = { id: String(b.id), label: String(b.label) };
    const add = (list: NamedOption[]) => (list.some((o) => o.id === option.id) ? list : [...list, option].sort((a, c) => a.label.localeCompare(c.label)));
    if (kind === "mechanic") setMechanics(add); else setSalesRepresentatives(add);
    return option;
  }

  function updateField(key: string, value: string) {
    if (FIELD_REPORT_KEYS.includes(key)) { fieldReportDirty.current = true; fieldReportVersion.current += 1; }
    // A job type that cannot be warranty (PEX, Outright sale) clears the "Is warranty" tickbox with it.
    const patch: Record<string, string> = key === "type" && !canBeWarranty(value) ? { [key]: value, isWarranty: "" } : { [key]: value };
    formRef.current = { ...formRef.current, ...patch };
    setForm((current) => ({ ...current, ...patch }));
  }

  // Every scalar Job field the edit form itself can set — factored out of
  // submitDraft (2026-09-14) so the new autosave path below can build the
  // exact same payload shape without a second, drifting copy of this list.
  // 2026-10-29, Engineering multi-item jobs: every Engineering job (except field service) takes its machine / component details as
  // a list of items. One item is an ordinary job; several are saved on the one job.
  // 2026-11-25: now any job except PEX can hold several jobs, each with its own job type (Workshop too, once "Add another job" is pressed).
  // A row counts when it has anything typed, or when a different job type was picked for it (an empty field job is still a job).
  function rowFilled(draft: ItemDraft, index: number) {
    return !isBlankDraft(draft) || (index > 0 && !!draft.type && draft.type !== form.type);
  }
  function startCreateMulti() {
    // The machine / component details typed so far become job 1; job 2 starts as the other usual kind (field <-> repair).
    const first: ItemDraft = {
      ...blankDraft(),
      component: form.component, componentModel: form.componentModel, componentSerial: form.componentSerial, componentPartNumber: form.componentPartNumber,
      machineMake: form.machineMake, machineModel: form.machineModel, machineSerial: form.machineSerial, plantNumber: form.plantNumber, machineHours: form.machineHours,
      workRequested: form.description, etaDate: form.etaDate, mechanicEtaDate: form.mechanicEtaDate,
    };
    const fieldOk = fieldAccess === "FULL";
    const otherType = form.type === "FIELD_SERVICE" || !fieldOk ? "STANDARD_REPAIR" : "FIELD_SERVICE";
    setNewItems([first, { ...blankDraft(), type: otherType }]);
    setCreateMulti(true);
  }
  function itemsBuildOn() { return jobTypeAllowsItems(form.type) && (industryBuild === "ENGINEERING" || createMulti); }

  function buildJobPayload() {
    const base = buildBaseJobPayload();
    if (mode !== "create" || !itemsBuildOn()) return base;
    // Each row works as its own job type; a row with none follows the job's type (row 1 IS the job's type).
    const items = newItems.filter(rowFilled).map((draft) => ({ ...draftToPayload(draft), type: draft.type || form.type }));
    return items.length > 0 ? { ...base, items } : base;
  }

  // The job-edit grid's fields as the API takes them (shared with the autosave in lib/jobs/job-autosave.ts).
  function buildBaseJobPayload() {
    return jobPayloadFromForm(form);
  }

  async function submitDraft(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // In detail mode the job-edit-grid's fields autosave on their own (see
    // the effect below) and the Save button is gone — this handler stays
    // wired to the <form>'s onSubmit only so that pressing Enter inside a
    // text field harmlessly does nothing instead of falling through to the
    // browser's default form submission.
    if (mode !== "create") return;
    setSaving(true); setError("");
    try {
      const r = await fetch("/api/v1/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(buildJobPayload()),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to save job.");
      // The server creates the job numbered and at the first stage of its flow.
      router.push(jobHref(b));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save job.");
    } finally {
      setSaving(false);
    }
  }

  // Debounced autosave for the job-edit-grid fields (2026-09-14, user request: "autosaves all changes without having to click save").
  // Deliberately does NOT check the shared `saving` flag before firing: gating on it risked a real edit's autosave getting silently
  // dropped instead of retried. Reworked 2026-11-05 (see baselineRef / saver above): changes-only saves, one at a time.
  // 2026-11-05: one autosave attempt. Sends ONLY the fields that differ from what the server last confirmed (baselineRef), so a save is
  // small, and two people editing different fields of a job no longer overwrite each other. Returns false when the save failed.
  // `skip` leaves out changes that are already on their way to the server (a save in flight).
  function pendingChanges(skip: Record<string, unknown> | null = null) {
    const baseline = baselineRef.current;
    const snapshot = formRef.current;
    if (!baseline || !snapshot.customerId) return null;
    const changes = diffPayload(jobPayloadFromForm(snapshot), jobPayloadFromForm({ ...snapshot, ...baseline }));
    if (skip) for (const key of Object.keys(changes)) if (skip[key] === changes[key]) delete changes[key];
    return Object.keys(changes).length > 0 ? changes : null;
  }

  async function autosaveOnce(): Promise<boolean> {
    if (!jobId) return true;
    const snapshot = formRef.current;
    // Anything already sent while the page was being left (see the pagehide handler below) is not sent a second time.
    const changes = pendingChanges(leaveSent.current);
    if (!changes) { setAutosaveState((state) => (state === "error" ? "idle" : state)); return true; }
    setAutosaveState("saving");
    setError("");
    inFlightChanges.current = changes;
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(changes),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to save job.");
      // The server now holds what was just sent. Anything typed since stays "unsaved" because it differs from this.
      saveEpoch.current += 1;
      baselineRef.current = { ...(baselineRef.current || {}), ...pickFormKeys(snapshot) };
      // The save returns the job's own fields, so the screen's copy is brought up to date without waiting for a full reload.
      setJob((current) => (current ? ({ ...current, ...b } as typeof current) : current));
      if (jobRef.current) jobRef.current = { ...jobRef.current, ...b } as JobDetail;
      setAutosaveState("idle");
      // Names / people shown elsewhere on the screen come from the full job, so reload it soon after those change; otherwise wait for a quiet moment.
      scheduleRefresh(Object.keys(changes).some((key) => RELATION_PAYLOAD_KEYS.includes(key)) ? 300 : 2500);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save job.");
      setAutosaveState("error");
      return false;
    } finally {
      inFlightChanges.current = null;
    }
  }

  function runAutosave() { return saver.run(autosaveOnce); }

  // Saves right now instead of waiting for the typing pause - used when the person leaves a field or the tab.
  function flushAutosave() {
    if (!autosaveTimer.current) return;
    clearTimeout(autosaveTimer.current);
    autosaveTimer.current = null;
    void saver.run(autosaveOnce);
  }

  // Keeps the refs above pointing at the latest render (read by timers, the save queue and the leave-the-page handlers).
  useEffect(() => {
    formRef.current = form;
    loadRef.current = load;
  });

  useEffect(() => {
    if (mode !== "detail" || !jobId) return;
    if (!form.customerId) return;
    // Nothing differs from what the server has (for example right after a reload): nothing to schedule.
    if (!pendingChanges()) return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => { autosaveTimer.current = null; void saver.run(autosaveOnce); }, 1000);
    return () => { if (autosaveTimer.current) { clearTimeout(autosaveTimer.current); autosaveTimer.current = null; } };
    // Deliberately only the job-edit grid's own fields (matches
    // jobPayloadFromForm) — note/dialog/field-service/warranty/pex
    // fields on the same `form` object have their own explicit save
    // actions and must not trigger this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mode, jobId, form.customerId, form.dateReceived, form.customerReference, form.machineMake, form.machineModel,
    form.machineSerial, form.component, form.componentModel, form.componentType, form.componentSerial, form.componentPartNumber,
    form.description, form.notes, form.type, form.etaDate, form.mechanicEtaDate, form.stripMechanicId, form.buildMechanicId, form.relationshipNotes, form.quoteNumber,
    form.quoteDate, form.salesOrderNumber, form.salesOrderDate, form.invoiceNumber, form.invoiceDate,
    form.purchaseOrderNumber, form.purchaseOrderDate, form.purchaseOrderStatus, form.deliveryDate, form.deliveryType,
    form.receivingTransport, form.kmsTravelled, form.paymentDateReceived, form.paymentNotApplicable, form.machineHours,
    form.plantNumber, form.reportNumber, form.importTrackingNumber, form.previousJobNumber, form.salesRepresentativeId,
    form.siteContactName, form.siteContactPhone, form.siteAddress, form.accessNotes, form.isWarranty,
  ]);

  // Switching to another tab saves at once; leaving the page (closing the tab, or moving to another screen) sends whatever is still
  // waiting so a last edit is not lost to the typing pause. keepalive lets that request finish after the page is gone.
  useEffect(() => {
    if (mode !== "detail" || !jobId) return;
    const sendLeft = () => {
      const changes = pendingChanges({ ...inFlightChanges.current, ...leaveSent.current });
      if (!changes) return;
      // The tab can be hidden, closed and unmounted in quick succession: each change is sent once.
      leaveSent.current = { ...leaveSent.current, ...changes };
      void fetch(`/api/v1/jobs/${jobId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(changes), keepalive: true }).catch(() => {});
    };
    const onHidden = () => { if (document.visibilityState === "hidden") flushAutosave(); };
    window.addEventListener("pagehide", sendLeft);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("pagehide", sendLeft);
      document.removeEventListener("visibilitychange", onHidden);
      sendLeft();
      if (refreshTimer.current) { clearTimeout(refreshTimer.current); refreshTimer.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- these helpers only read refs, so the first render's copies are always current.
  }, [mode, jobId]);

  // Autosave for the field-service report fields — same debounce, same
  // header indicator and same retry as the job fields above, but PUT to the
  // field-service endpoint. Kms travelled is deliberately not sent here: it
  // is a job field and autosaves with the rest of the job. No reload after
  // the save — what was typed is already what is saved.
  async function runFieldReportAutosave() {
    if (!jobId || !(jobRef.current?.type === "FIELD_SERVICE" || (jobRef.current?.jobItems ?? []).some((row) => row.type === "FIELD_SERVICE")) || !fieldReportDirty.current) return;
    const version = fieldReportVersion.current;
    setAutosaveState("saving");
    setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/field-service`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          technician: form.fieldTechnician || null,
          vehicle: form.fieldVehicle || null,
          report: form.fieldReport || null,
          scheduledDate: form.fieldScheduledDate || null,
          hoursNormal: form.fieldHoursNormal !== "" ? Number(form.fieldHoursNormal) : null,
          hoursOvertime: form.fieldHoursOvertime !== "" ? Number(form.fieldHoursOvertime) : null,
          hoursTravelled: form.fieldHoursTravelled !== "" ? Number(form.fieldHoursTravelled) : null,
          findings: form.fieldFindings || null,
          workDone: form.fieldWorkDone || null,
          recommendations: form.fieldRecommendations || null,
          followUpRequired: form.fieldFollowUp === "true",
          followUpDate: form.fieldFollowUp === "true" ? form.fieldFollowUpDate || null : null,
        }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to save field service details.");
      if (version === fieldReportVersion.current) fieldReportDirty.current = false;
      setAutosaveState("idle");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save field service details.");
      setAutosaveState("error");
    }
  }

  useEffect(() => {
    if (mode !== "detail" || !jobId || !fieldReportDirty.current) return;
    const timer = setTimeout(() => { void runFieldReportAutosave(); }, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runFieldReportAutosave reads the latest form on every render; only the field-report values should re-arm the timer.
  }, [
    mode, jobId, form.fieldTechnician, form.fieldVehicle, form.fieldReport, form.fieldScheduledDate, form.fieldHoursNormal,
    form.fieldHoursOvertime, form.fieldHoursTravelled, form.fieldFindings, form.fieldWorkDone, form.fieldRecommendations,
    form.fieldFollowUp, form.fieldFollowUpDate,
  ]);

  // Backs up the "Save failed — retrying" wording in the header (above)
  // with an actual retry — otherwise a save that failed once (e.g. a
  // dropped connection) would just sit there until the person happened to
  // touch a field again.
  useEffect(() => {
    if (autosaveState !== "error") return;
    const timer = setTimeout(() => { void runAutosave(); if (fieldReportDirty.current) void runFieldReportAutosave(); }, 5000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runAutosave closes over the latest `form`/`jobId` on every render; only autosaveState should re-arm this timer.
  }, [autosaveState]);

  // Back-link guard (2026-09-14, user request: "make a popup if any
  // unsaved info will be lost"). Narrowed to autosave's own in-flight/
  // failed states rather than a general dirty-check, per the user's
  // explicit choice ("Full autosave, Save button removed") — with
  // autosave on, "unsaved changes" should only be a real possibility while
  // a save is actually in the air or just failed.
  // 2026-10-01 — switched from window.confirm (synchronous — the browser
  // blocks right there until the person answers) to the async coloured
  // confirm dialog, which can't block like that. So this now always
  // prevents the Link's own navigation up front whenever a confirmation is
  // needed, shows the dialog, and — only on "yes" — navigates there itself
  // via the router. When no confirmation is needed (the common case,
  // autosaveState idle) nothing changes: the Link navigates normally.
  const backHref = useRememberedListUrl("jobs", "/jobs");
  function handleBackClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (mode !== "detail") return;
    if (autosaveState !== "saving" && autosaveState !== "error") return;
    e.preventDefault();
    const message = autosaveState === "saving" ? "Your changes are still saving. Leave this job anyway?" : "Your last change failed to save. Leave anyway and lose it?";
    void confirm({ message, tone: "warning", confirmLabel: "Leave anyway" }).then((ok) => { if (ok) router.push(backHref); });
  }

  // 2026-10-05 — user request: confirm before "Send to PEX Inventory", and
  // a way to undo it if it was clicked by accident.
  async function sendToPexInventory() {
    if (!job) return;
    if (!(await confirm({ message: "Send this job's unit to PEX Inventory? It will show as Pex and appear on the PEX Stock page. You can undo this afterwards if it was a mistake.", tone: "warning", confirmLabel: "Send to PEX" }))) return;
    await postAction(`/api/v1/jobs/${job.id}/pex/allocate`, {});
  }
  async function undoSendToPexInventory() {
    if (!job) return;
    if (!(await confirm({ message: "Take this job's unit back out of PEX Inventory? The Pex pill will be removed and it will disappear from PEX Stock.", tone: "warning", confirmLabel: "Undo" }))) return;
    await postAction(`/api/v1/jobs/${job.id}/pex/undo-allocate`, {});
  }

  async function postAction(path: string, payload: Record<string, unknown>) {
    setSaving(true); setError("");
    try {
      const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Action failed.");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setSaving(false);
    }
  }

  // Pre-fills the new-customer form's name from whatever's already typed
  // into the customer search box, so clicking "Add ... as a new customer"
  // from the results dropdown doesn't make someone retype what they just
  // searched for.
  function openNewCustomerForm() {
    setNewCustomerName(customerQuery.trim());
    setNewCustomerAccountCode("");
    setNewCustomerDetails({ tradingName: "", telephone: "", email: "", contactFirstName: "", contactLastName: "", addressType: "BILLING", addressLine1: "", addressLine2: "", city: "", province: "", postalCode: "" });
    setNewCustomerError("");
    setShowNewCustomerForm(true);
  }

  // Creates a plain customer via the same master-data endpoint the
  // Customers screen's own "New customer" form posts to (name is the only
  // required field there — see customerCreateInput in
  // master-data/validation.ts), then immediately selects it as this job's
  // customer, same as clicking an existing search result would. Deliberately
  // not postAction/putAction (see the state declarations above) — this
  // needs to work in "create" mode, before there's a job to reload.
  async function addNewCustomer() {
    const name = newCustomerName.trim();
    if (name.length < 2) {
      setNewCustomerError("Customer name needs at least 2 characters.");
      return;
    }
    const d = newCustomerDetails;
    if (d.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) {
      setNewCustomerError("That email address does not look right.");
      return;
    }
    setAddingCustomer(true);
    setNewCustomerError("");
    try {
      const payload: Record<string, unknown> = { name };
      if (newCustomerAccountCode.trim()) payload.accountCode = newCustomerAccountCode.trim();
      if (d.tradingName.trim()) payload.tradingName = d.tradingName.trim();
      if (d.telephone.trim()) payload.mainTelephone = d.telephone.trim();
      if (d.email.trim()) payload.mainEmail = d.email.trim();
      if (d.addressLine1.trim() || d.addressLine2.trim() || d.city.trim() || d.province.trim() || d.postalCode.trim()) {
        payload.address = { type: d.addressType, line1: d.addressLine1.trim(), line2: d.addressLine2.trim() || null, city: d.city.trim() || null, province: d.province.trim() || null, postalCode: d.postalCode.trim() || null, countryCode: "ZA" };
      }
      if (d.contactFirstName.trim()) payload.contacts = [{ firstName: d.contactFirstName.trim(), lastName: d.contactLastName.trim() || null, telephone: d.telephone.trim() || null, email: d.email.trim() || null, isPrimary: true }];
      const r = await fetch("/api/v1/master-data/customers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to add that customer.");
      const created = b as CustomerSelection;
      updateField("customerId", created.id);
      setCustomerQuery(created.name);
      setCustomerOptions((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      setShowCustomerOptions(false);
      setShowNewCustomerForm(false);
      setNewCustomerName("");
      setNewCustomerAccountCode("");
    } catch (e) {
      setNewCustomerError(e instanceof Error ? e.message : "Unable to add that customer.");
    } finally {
      setAddingCustomer(false);
    }
  }

  async function putAction(path: string, payload: Record<string, unknown>): Promise<boolean> {
    setSaving(true); setError("");
    try {
      const r = await fetch(path, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Action failed.");
      await load(true);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  // Parts list — the typed or pasted box, one part per line. 2026-10-27, user request: parts are added by typing or
  // pasting only (no file import, so no spreadsheet columns or headings to get right). The server reads each line
  // leniently (see lib/jobs/parts-paste.ts: commas, tabs, spaces, "x2", no quantity = 1, a pasted heading row is
  // ignored). A line it cannot use (no part number, a zero quantity) is left in the box with a note, so nothing
  // typed is lost, and the section stays open.
  async function addPartLines(): Promise<boolean> {
    if (!jobId || !bulkPartLines.trim()) return false;
    setSaving(true); setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/parts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bulkLines: bulkPartLines, ...(partItemId ? { itemId: partItemId } : {}) }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to add part lines.");
      const skipped = Array.isArray(b.skipped) ? (b.skipped as unknown[]).map(String) : [];
      const added = Number(b.addedFromPaste || 0);
      setBulkPartLines(skipped.join("\n"));
      await load(true);
      if (skipped.length > 0) {
        setError(`${added > 0 ? `Added ${added} part${added === 1 ? "" : "s"}. ` : ""}${skipped.length} line${skipped.length === 1 ? " was" : "s were"} not added (each needs a part number and a quantity above zero) and ${skipped.length === 1 ? "is" : "are"} left in the box.`);
        return false;
      }
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to add part lines.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  // "Save to folder" — renders the same document the Print button shows as a
  // PDF on the server (company letterhead + logo), files it in the job's
  // folder as "<JOB NUMBER> - <document title>.pdf" and lists it under the
  // job's Attachments. Printing itself never saves anything.
  async function saveDocumentToFolder(key: string, kind: DocumentKind, spec: DocSpec, nameSuffix?: string) {
    if (!jobId || savingDocumentKey) return;
    setSavingDocumentKey(key);
    setDocumentNotice("");
    setError("");
    try {
      const response = await fetch(`/api/v1/jobs/${jobId}/documents`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, nameSuffix: nameSuffix || undefined, spec }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message || "Unable to save the document.");
      setDocumentNotice(`Saved as ${body.fileName} in the job folder.`);
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save the document.");
    } finally {
      setSavingDocumentKey(null);
    }
  }

  // Printing and saving are asked in that order: clicking a Print button
  // prints, and only then asks whether to also keep a PDF copy in the job's
  // folder (named "<JOB NUMBER> - <document title>.pdf"). Nothing is saved
  // unless the person answers yes, and nothing is asked if the print window
  // could not open.
  async function offerToSave(printed: boolean | Promise<boolean>, kind: DocumentKind, buildSpec: () => DocSpec | null, nameSuffix?: string) {
    if (!(await printed) || !jobId || savingDocumentKey) return;
    const spec = buildSpec();
    if (!spec) return;
    const fileName = `${jobDocLabel} - ${documentTitles[kind]}${nameSuffix ? ` - ${nameSuffix}` : ""}.pdf`;
    const choice = await new Promise<SaveChoice | null>((resolve) =>
      setSaveOffer({ fileName, folder: true, computer: false, busy: false, choose: resolve }),
    );
    setSaveOffer(null);
    if (!choice || (!choice.folder && !choice.computer)) return;
    if (choice.computer) await saveDocumentToComputer(kind, spec, nameSuffix, fileName, choice.pickerHandle);
    if (choice.folder) await saveDocumentToFolder(kind, kind, spec, nameSuffix);
  }

  // Saves the PDF on the user's own computer. Where the browser supports it
  // (Chrome, Edge) the person picks the folder and name in the normal Save
  // dialog; elsewhere the browser's normal download takes over. The picker is
  // opened first, straight from the click, because browsers only allow it
  // right after a click, not after the PDF has been built.
  async function saveDocumentToComputer(kind: DocumentKind, spec: DocSpec, nameSuffix: string | undefined, suggestedName: string, handle: FileSystemFileHandleLike | null | undefined) {
    if (!jobId) return;
    setDocumentNotice("");
    setError("");
    try {
      const response = await fetch("/api/v1/jobs/document-pdf", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId, kind, nameSuffix: nameSuffix || undefined, spec }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message || "Unable to prepare the PDF.");
      const bytes = Uint8Array.from(atob(String(body.contentBase64)), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: "application/pdf" });
      if (handle) {
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        setDocumentNotice(`Saved ${handle.name || suggestedName} on this computer.`);
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = String(body.fileName || suggestedName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setDocumentNotice(`Downloaded ${body.fileName || suggestedName} to this computer.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save the PDF on this computer.");
    }
  }

  // 2026-10-06 — Field Report: the printout for a field service job. Same look
  // as the Job History print (logo, company details, grey label tables) but
  // showing what was saved on the job — customer and site, machine, who
  // attended, hours and kms, and the work performed. The same data goes into
  // the saved PDF (buildFieldReportSpec in lib/documents/job-specs.ts).
  async function printFieldReport(): Promise<boolean> {
    if (!job) return false;
    const win = window.open("", "_blank");
    if (!win) { setError("Enable pop-ups to print the field report."); return false; }
    const fmt = (value: string) => value ? new Date(value).toLocaleDateString("en-ZA") : "—";
    const jobLabel = job.jobNumber || job.draftNumber || "";
    const logoSrc = companyLogoImgSrc();
    const orgDetails = await fetchCompanyOrgDetails();
    const orgDetailsHtml = orgDetails ? `<div class="org-details">
        <p class="org-name">${escapeHtml(orgDetails.name)}</p>
        ${orgDetails.addressLines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}
        ${orgDetails.registrationNumber ? `<p>Reg: ${escapeHtml(orgDetails.registrationNumber)}</p>` : ""}
        ${orgDetails.vatNumber ? `<p>VAT: ${escapeHtml(orgDetails.vatNumber)}</p>` : ""}
        ${orgDetails.contact ? `<p>${escapeHtml(orgDetails.contact)}</p>` : ""}
        ${orgDetails.email ? `<p>${escapeHtml(orgDetails.email)}</p>` : ""}
      </div>` : "";
    const rows = (pairs: Array<[string, string]>) => pairs.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value || "—")}</td></tr>`).join("");
    const block = (label: string, value: string) => `<h2>${escapeHtml(label)}</h2><div class="box">${escapeHtml(value || "—")}</div>`;
    win.document.write(withPoweredBy(`<!doctype html><html><head><title>${escapeHtml(`${jobLabel} - ${documentTitles.FIELD_REPORT}`)}</title><meta charset="utf-8" /><style>
      @page{size:A4;margin:12mm}
      body{font-family:Arial,Helvetica,sans-serif;padding:0;margin:0 auto;max-width:780px;color:#111;font-size:11px}
      .note-head{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;margin-bottom:10px}
      h1{font-size:17px;margin:0 0 4px}
      h2{font-size:10.5px;margin:10px 0 4px;text-transform:uppercase;letter-spacing:.04em;color:#555;page-break-after:avoid}
      .note-left{display:flex;flex-direction:column;align-items:flex-start}
      .note-right{text-align:right}
      .logo{max-height:50px;max-width:170px;object-fit:contain;margin-bottom:5px;display:block}
      .org-details{text-align:right}
      .org-details .org-name{font-weight:bold;font-size:11px;color:#111;margin:0 0 2px}
      .org-details p{font-size:9.5px;color:#444;margin:0;line-height:1.4}
      .job-number{font-size:15px;font-weight:bold}
      table{width:100%;border-collapse:collapse;page-break-inside:avoid}
      th,td{border:1px solid #ccc;padding:4px 7px;text-align:left;font-size:11px;vertical-align:top}
      th{width:36%;background:#f6f6f6;font-weight:600}
      .box{border:1px solid #ccc;padding:5px 7px;min-height:26px;white-space:pre-wrap;font-size:10.5px;page-break-inside:avoid}
      .two-col{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start;page-break-inside:avoid}
      .scheduled{font-size:10.5px;color:#444;margin-top:2px}
    </style></head><body>
      <div class="note-head">
        <div class="note-left">
          <img class="logo" src="${logoSrc}" alt="" onerror="this.style.display='none'" />
          ${orgDetailsHtml}
        </div>
        <div class="note-right">
          <h1>${escapeHtml(documentTitles.FIELD_REPORT)}</h1>
          <div class="job-number">Job ${escapeHtml(String(jobLabel))}</div>
          ${form.fieldScheduledDate ? `<div class="scheduled">Scheduled: ${fmt(form.fieldScheduledDate)}</div>` : ""}
        </div>
      </div>
      <div class="two-col">
        <div>
          <h2>Customer</h2>
          <table>${rows([
            ["Customer", String(job.customer?.name || "")],
            ["Date in", fmt(form.dateReceived)],
            ["Customer reference", form.customerReference],
            ["Report number", form.reportNumber],
            ["Sales representative", String(salesRepresentatives.find((s) => s.id === form.salesRepresentativeId)?.label || "—")],
          ])}</table>
        </div>
        <div>
          <h2>Site</h2>
          <table>${rows([
            ["Site contact", [form.siteContactName, form.siteContactPhone].filter(Boolean).join(" · ")],
            ["Site address", form.siteAddress],
            ["Access / induction", form.accessNotes],
          ])}</table>
        </div>
      </div>
      <div class="two-col">
        <div>
          <h2>Machine / component details</h2>
          <table>${rows([
            ["Machine make", form.machineMake],
            ["Machine model", form.machineModel],
            ["Machine serial", form.machineSerial],
            ["Component model", form.componentModel],
            ["Component", form.component],
            ["Component serial", form.componentSerial],
            ["Plant number", form.plantNumber],
            ["Machine hours", form.machineHours],
          ])}</table>
        </div>
        <div>
          <h2>Job details</h2>
          <table>${rows([
            ["Job type", typeLabels[job.type]],
            ["Technician", form.fieldTechnician],
            ["Vehicle", form.fieldVehicle],
            ["Scheduled date", fmt(form.fieldScheduledDate)],
            ["Purchase order", form.purchaseOrderNumber],
            ["Quote / Sales order", [form.quoteNumber, form.salesOrderNumber].filter(Boolean).join(" / ")],
            ["Invoice number", form.invoiceNumber],
          ])}</table>
        </div>
      </div>
      ${block("Job description", form.description)}
      <h2>Time &amp; travel</h2>
      <table>${rows([
        ["Normal time (h)", form.fieldHoursNormal],
        ["Overtime (h)", form.fieldHoursOvertime],
        ["Travel (h)", form.fieldHoursTravelled],
        ["Total hours", fieldHoursTotal],
        ["Kms travelled", form.kmsTravelled],
      ])}</table>
      ${block("Report", form.fieldReport)}
      ${block("Work done", form.fieldWorkDone)}
      ${block("Recommendations", form.fieldRecommendations)}
      <h2>Follow-up visit</h2>
      <table>${rows([
        ["Follow-up needed", form.fieldFollowUp === "true" ? "Yes" : "No"],
        ["Follow-up date", form.fieldFollowUp === "true" ? fmt(form.fieldFollowUpDate) : ""],
      ])}</table>
      <script>window.onload = function () { window.print(); };</script>
    </body></html>`));
    win.document.close();
    win.focus();
    return true;
  }

  const jobDocLabel = job ? job.jobNumber || job.draftNumber || "" : "";
  // 2026-10-30: who works on an item (its own machinists, else the job's), for the item tables on the printed job card and its PDF.
  const itemMachinistText = (item: Record<string, unknown>) => {
    const m = itemMachinists(item as { stripMechanicId?: string | null; buildMechanicId?: string | null }, { stripMechanicId: (job?.stripMechanicId as string | null) ?? form.stripMechanicId, buildMechanicId: (job?.buildMechanicId as string | null) ?? form.buildMechanicId });
    return machinistSummary(mechanics.find((x) => x.id === m.strip)?.label, mechanics.find((x) => x.id === m.build)?.label);
  };
  const jobDocLabels = () => ({
    itemMachinists: itemMachinistText,
    jobType: job ? String(typeLabels[job.type] || "") : "",
    status: job ? String(statusLabels[job.status] || "") : "",
    stripLabel: machinist.strip,
    etaLabel: machinist.etaShort,
    buildLabel: machinist.build,
    salesRepresentative: String(salesRepresentatives.find((s) => s.id === form.salesRepresentativeId)?.label || "—"),
    stripMechanic: String(mechanics.find((m) => m.id === form.stripMechanicId)?.label || "—"),
    buildMechanic: String(mechanics.find((m) => m.id === form.buildMechanicId)?.label || "—"),
    pexStatus: (() => {
      const rec = job as unknown as { pexAsSupply?: { status?: string } | null; pexAsReturn?: { status?: string } | null } | null;
      const status = rec ? (job?.type === "PEX_SUPPLY" ? rec.pexAsSupply?.status : rec.pexAsReturn?.status) : undefined;
      return status ? pexStatusLabel(String(status)) : "";
    })(),
  });
  const jobCardSpec = () => (job ? buildJobCardSpec({ title: documentTitles.JOB_CARD, jobLabel: jobDocLabel, job: job as unknown as JobDocJob, form, labels: jobDocLabels() }) : null);
  const fieldReportSpec = () => (job ? buildFieldReportSpec({ title: documentTitles.FIELD_REPORT, jobLabel: jobDocLabel, job: job as unknown as JobDocJob, form, labels: jobDocLabels() }) : null);
  const jobHistorySpec = () => (job ? buildJobHistorySpec({ title: documentTitles.JOB_HISTORY, jobLabel: jobDocLabel, job: job as unknown as JobDocJob, form, labels: jobDocLabels() }) : null);
  const jobDeliveryNoteSpec = (draft?: { items: Array<{ description: string; quantity: string }>; notes: string; deliveryDate?: string }, noteNumber?: string) => (job ? buildJobDeliveryNoteSpec({ title: documentTitles.JOB_DELIVERY_NOTE, jobLabel: jobDocLabel, job: job as unknown as JobDocJob, form, items: draft?.items, notes: draft?.notes, ...(draft?.deliveryDate ? { deliveryDate: draft.deliveryDate } : {}), ...(noteNumber ? { noteNumber } : {}) }) : null);
  const partsListSpec = (scope?: PartsListScope) => (job ? buildPartsListSpec({ title: documentTitles.PARTS_LIST, jobLabel: jobDocLabel, job: job as unknown as JobDocJob, scope }) : null);
  const pickSlipSpec = (slip: { lines: { partNumber: string; supersededNumbers?: string; description: string | null; quantity: string; binLocationLabel: string | null }[] }) =>
    buildPickSlipSpec({ title: documentTitles.PICK_SLIP, jobLabel: jobDocLabel, lines: slip.lines });

  function printJobPickSlip(result: NonNullable<typeof pickSlipResult>["pickSlip"]): boolean {
    if (!result) return false;
    const w = window.open("", "_blank", "width=800,height=900");
    if (!w) return false; // popup blocked — nothing more we can do here
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
    const rows = result.lines
      .map((l) => `<tr><td>${esc(l.partNumber)}</td><td>${esc(l.supersededNumbers || "—")}</td><td>${esc(l.description || "")}</td><td class="qty">${esc(l.quantity)}</td><td class="qty"></td><td>${esc(l.binLocationLabel || "—")}</td></tr>`)
      .join("");
    const html = `<!doctype html><html><head><title>${esc(`${result.jobNumber || jobDocLabel} - ${documentTitles.PICK_SLIP}`)}</title><meta charset="utf-8" /><style>
      body{font-family:Arial,Helvetica,sans-serif;padding:28px;color:#111827}
      h1{font-size:20px;margin:0 0 4px;color:#7a5c14;border-bottom:3px solid #7a5c14;padding-bottom:10px}
      table{width:100%;border-collapse:collapse;font-size:13px;margin-top:18px}
      th,td{border:1px solid #d1d5db;padding:8px 10px;text-align:left}
      th{background:#f9fafb;border-bottom:2px solid #7a5c14}
      td.qty{text-align:center;font-weight:600}
      .sign-row{display:flex;gap:32px;margin-top:48px;page-break-inside:avoid}
      .sign-row div{flex:1;border-bottom:1px solid #111;padding-bottom:4px;font-size:12px;color:#374151}
      .sign-row div.narrow{flex:0.7}
    </style></head><body>
      <h1>${esc(documentTitles.PICK_SLIP)} — Job ${esc(result.jobNumber || "")}</h1>
      <table><thead><tr><th>Part number</th><th>Superseded no.</th><th>Description</th><th>Qty</th><th>Qty picked</th><th>Bin location</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="sign-row"><div>Picked by</div><div class="narrow">Date</div><div>Signature</div></div>
    </body></html>`;
    w.document.write(withPoweredBy(html));
    w.document.close();
    const doPrint = () => { try { w.focus(); w.print(); } catch { /* window may already be closed */ } };
    w.onload = doPrint;
    setTimeout(doPrint, 400);
    return true;
  }

  // 2026-10-29: a record tied to an item of a multi-item job prints that item's tag in front of its description ("[BRE1122-2] ...").
  function describeForItem(itemId: unknown, description: unknown): string {
    const item = itemId ? (job?.jobItems ?? []).find((entry) => entry.id === itemId) : undefined;
    return withItemTag(item ? itemTag(job?.jobNumber ?? job?.draftNumber, item.sequence) : "", String(description || ""));
  }

  // 2026-09-16 — user request: "Add a Print Parts List button which
  // prints the complete parts lists table, with all headings." Mirrors
  // printJobPickSlip's own print-window pattern, but for the whole Parts
  // list table as it stands on screen (same columns/headings: Part
  // number, Description, Qty, Received, Order number, Supplier, Status)
  // rather than just what a pick slip picked.
  function printPartsList(scope: PartsListScope = "ALL"): boolean {
    if (!job) return false;
    const w = window.open("", "_blank", "width=900,height=900");
    if (!w) return false; // popup blocked — nothing more we can do here
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
    const jobLabel = job.jobNumber || job.draftNumber || "";
    const rows = partLinesForScope(job.partLines, scope)
      .map((line) => {
        const quantity = decimalText(line.quantity);
        const received = decimalText(line.receivedQuantity ?? 0);
        const status = partStatusLabel(String(line.status || ""), stockOn);
        return `<tr>
          <td>${esc(String(line.partNumber || ""))}</td>
          <td>${esc(describeForItem(line.itemId, line.description))}</td>
          <td class="qty">${esc(quantity)}</td>
          <td class="qty">${esc(received)}</td>
          <td>${esc(String(line.orderNumber || ""))}</td>
          <td>${esc(String(line.orderedFromSupplier?.name || ""))}</td>
          <td>${esc(status)}</td>
          <td>${esc(String(line.notes || ""))}</td>
        </tr>`;
      })
      .join("");
    const html = `<!doctype html><html><head><title>${esc(`${jobLabel} - ${documentTitles.PARTS_LIST}`)}</title><meta charset="utf-8" /><style>
      body{font-family:Arial,Helvetica,sans-serif;padding:28px;color:#111827}
      h1{font-size:20px;margin:0 0 4px;color:#7a5c14;border-bottom:3px solid #7a5c14;padding-bottom:10px}
      table{width:100%;border-collapse:collapse;font-size:12px;margin-top:18px}
      th,td{border:1px solid #d1d5db;padding:7px 9px;text-align:left}
      th{background:#f9fafb;border-bottom:2px solid #7a5c14}
      td.qty{text-align:center;font-weight:600}
      .printed{margin:8px 0 0;font-size:12px;color:#4b5563;text-align:right}
    </style></head><body>
      <h1>${esc(documentTitles.PARTS_LIST)}${scope === "OUTSTANDING" ? " (outstanding parts)" : ""} — Job ${esc(jobLabel)}</h1>
      <p class="printed">Printed: ${esc(new Date().toLocaleDateString("en-ZA"))}</p>
      <table><thead><tr><th>Part number</th><th>Description</th><th>Qty</th><th>Received</th><th>Order number</th><th>Supplier</th><th>Status</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table>
    </body></html>`;
    w.document.write(withPoweredBy(html));
    w.document.close();
    const doPrint = () => { try { w.focus(); w.print(); } catch { /* window may already be closed */ } };
    w.onload = doPrint;
    setTimeout(doPrint, 400);
    return true;
  }

  // 2026-10-21, user request: "on button Print Parts List add an option for the user to print complete parts list or
  // outstanding parts (Excel or pdf)". The button opens a small window: choose Complete or Outstanding, then Print / save
  // as PDF (the existing print window + save offer) or Download Excel (same columns as the print, plus an Outstanding
  // quantity column). Outstanding = not yet fully received.
  const [partsListDialog, setPartsListDialog] = useState(false);
  const [partsListScope, setPartsListScope] = useState<PartsListScope>("ALL");

  async function exportPartsListExcel(scope: PartsListScope) {
    if (!job) return;
    const lines = partLinesForScope(job.partLines, scope);
    if (lines.length === 0) return;
    const header = ["Part number", "Description", "Qty", "Received", "Outstanding", "Order number", "Supplier", "Status", "Notes"];
    const rows = lines.map((line) => [
      String(line.partNumber || ""),
      describeForItem(line.itemId, line.description),
      Number(line.quantity ?? 0),
      Number(line.receivedQuantity ?? 0),
      Math.max(0, Number(line.quantity ?? 0) - Number(line.receivedQuantity ?? 0)),
      String(line.orderNumber || ""),
      String(line.orderedFromSupplier?.name || ""),
      partStatusLabel(String(line.status || ""), stockOn),
      String(line.notes || ""),
    ]);
    const XLSX = await import("xlsx");
    const worksheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
    worksheet["!cols"] = [{ wch: 20 }, { wch: 42 }, { wch: 8 }, { wch: 10 }, { wch: 12 }, { wch: 16 }, { wch: 24 }, { wch: 18 }, { wch: 30 }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, scope === "OUTSTANDING" ? "Outstanding parts" : "Parts list");
    XLSX.writeFile(workbook, `${jobDocLabel} - ${documentTitles.PARTS_LIST}${scope === "OUTSTANDING" ? " - Outstanding" : ""}.xlsx`);
  }

  // 2026-09-29 — the persistent "Picking slips for this job" list (see
  // jobPickSlips' own comment above) — separate from load()/job's own GET
  // since PickSlip isn't part of the Job model's own nested includes.
  const loadJobPickSlips = useCallback(async (silent = false) => {
    if (!jobId || pickSlipsAccess === "DENIED") return;
    // `silent`: a refresh after the parts changed - keep the list on screen instead of flashing "Loading…".
    if (!silent) setJobPickSlipsLoading(true);
    setJobPickSlipsError("");
    try {
      const r = await fetch(`/api/v1/inventory/pick-slips?jobId=${jobId}&pageSize=50`, { cache: "no-store" });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to load picking slips.");
      setJobPickSlips(b.items || []);
    } catch (e) {
      setJobPickSlipsError(e instanceof Error ? e.message : "Unable to load picking slips.");
    } finally {
      setJobPickSlipsLoading(false);
    }
  }, [jobId, pickSlipsAccess]);
  useEffect(() => { void loadJobPickSlips(); }, [loadJobPickSlips]);
  // 2026-11-06: a slip's Awaiting picking / Picked status follows the parts being marked received, so read the slips again whenever a part line changes.
  const partLinesSignature = job ? job.partLines.map((l) => `${l.id}:${String(l.status ?? "")}:${String(l.stockIssuedQuantity ?? "")}`).join("|") : "";
  const lastPartLinesSignature = useRef("");
  useEffect(() => {
    const previous = lastPartLinesSignature.current;
    lastPartLinesSignature.current = partLinesSignature;
    if (previous && previous !== partLinesSignature) void loadJobPickSlips(true);
  }, [partLinesSignature, loadJobPickSlips]);

  async function createJobPickSlip(overrideLineIds?: string[]) {
    if (!jobId) return;
    setCreatingPickSlip(true); setPickSlipError(""); setPickSlipResult(null);
    try {
      // First pass (no choice made yet): ask which parts are held back by
      // other jobs' reservations. If there are any, stop and show the window;
      // OK there calls this again with the lines to override.
      if (!overrideLineIds) {
        const pr = await fetch(`/api/v1/jobs/${jobId}/pick-slip`, { cache: "no-store" });
        const pb = await pr.json();
        if (pr.ok && Array.isArray(pb.conflicts) && pb.conflicts.length > 0) {
          setPickSlipConflicts(pb.conflicts);
          setPickSlipOverrides([]);
          return;
        }
      }
      setPickSlipConflicts(null);
      const r = await fetch(`/api/v1/jobs/${jobId}/pick-slip`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ overrideLineIds: overrideLineIds ?? [] }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to create picking slip.");
      setPickSlipResult(b);
      await load(true);
      await loadJobPickSlips();
    } catch (e) {
      setPickSlipError(e instanceof Error ? e.message : "Unable to create picking slip.");
    } finally {
      setCreatingPickSlip(false);
    }
  }

  // 2026-09-29 — reverses a pick slip (the one just created above, via the
  // banner's own Cancel button, or an older one listed below via its row's
  // Cancel/Delete button): restores the stock it took and, where the part
  // line hasn't moved on since (see cancelPickSlip's own comment for the
  // "already marked received" case), rolls its Picked status back too.
  // Clears pickSlipResult on success if it was the one just cancelled, so
  // a stale banner (with now-dead Print/Cancel buttons) doesn't linger.
  // 2026-09-29 — user request: "deleted pickslips must delete completely
  // from the system." This permanently removes the pick slip (see
  // cancelPickSlip's own comment in inventory/service.ts) after restoring
  // the stock it took, so a confirm() guards it the same way Stock
  // Levels' own Delete button does — there's no "cancelled" state to fall
  // back into any more if this is clicked by mistake.
  async function cancelJobPickSlip(pickSlipId: string) {
    if (!(await confirm({ message: "Permanently delete this picking slip? It will be removed for good. (A slip only lists what to fetch — stock is taken when a part is marked received — so nothing moves unless the slip is an older one that already took stock, which is put back on the shelf.)", tone: "danger", confirmLabel: "Delete" }))) return;
    setCancellingPickSlipId(pickSlipId); setPickSlipError(""); setJobPickSlipsError("");
    try {
      const r = await fetch(`/api/v1/inventory/pick-slips/${pickSlipId}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to delete picking slip.");
      if (pickSlipResult?.pickSlip?.id === pickSlipId) setPickSlipResult(null);
      await load(true);
      await loadJobPickSlips();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unable to delete picking slip.";
      setPickSlipError(message);
      setJobPickSlipsError(message);
    } finally {
      setCancellingPickSlipId(null);
    }
  }

  // 2026-10-27, user request: the "import parts list" file option (and its template download) is gone from adding
  // parts. The box takes typed or pasted parts only. The section closes once the parts were added; if any line was
  // not usable (see addPartLines) it stays open with those lines still in the box.
  async function addParts() {
    const ok = await addPartLines();
    if (ok) { setShowAddParts(false); setTabletSheet(null); }
  }

  async function receivePartLine(lineId: string) {
    if (!jobId || !receiveQty) return;
    setSaving(true); setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/parts/${lineId}/receive`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ receivedQty: Number(receiveQty), source: receiveSource }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to record received quantity.");
      setReceivingLineId(""); setReceiveQty(""); setReceiveSource("AUTO");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to record received quantity.");
    } finally {
      setSaving(false);
    }
  }

  // Changes the quantity of one part line (the server keeps the stock held for the job, the status and the history in step, and
  // refuses a quantity below what is already received, taken from stock or on a pick slip). Returns whether it saved.
  async function savePartQuantity(lineId: string, value: string): Promise<boolean> {
    if (!jobId) return false;
    const quantity = Number(value.trim().replace(",", "."));
    if (!Number.isFinite(quantity) || quantity <= 0) { setError("Enter a quantity greater than 0."); return false; }
    setSaving(true); setError("");
    try {
      const r = await fetch("/api/v1/jobs/part-quantity", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobId, lineId, quantity }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to change the quantity.");
      await load(true);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to change the quantity.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function unreceivePartLine(lineId: string) {
    if (!jobId) return;
    await postAction(`/api/v1/jobs/${jobId}/parts/${lineId}/unreceive`, {});
  }

  async function removePartLineRow(lineId: string) {
    if (!jobId) return;
    await deleteAction(`/api/v1/jobs/${jobId}/parts/${lineId}`, {});
  }

  async function saveDescription(lineId: string) {
    if (!jobId) return;
    const description = window.prompt("Description")?.trim();
    if (!description) return;
    await patchAction(`/api/v1/jobs/${jobId}/parts/${lineId}`, { description });
  }

  // Editing the Order # cell directly in the table — matches ModApp's
  // PartLineOrderNumberField (always an editable input, no separate "edit
  // mode" click needed first). Keeps the currently-assigned supplier as-is
  // (the API resets orderedFromSupplierId to null whenever it isn't passed,
  // so it's always sent back unchanged here) — read fresh off jobRef at
  // save time, not passed in by the caller, so a supplier change queued
  // just ahead of this one (see queueRowSave) is picked up instead of a
  // stale value from whenever this save was scheduled.
  async function saveOrderNumberInline(lineId: string, value: string) {
    if (!jobId) return;
    setSaving(true); setError("");
    try {
      const currentLine = jobRef.current?.partLines.find((l) => String(l.id) === lineId);
      const currentSupplierId = currentLine?.orderedFromSupplier?.id ? String(currentLine.orderedFromSupplier.id) : "";
      const r = await fetch(`/api/v1/jobs/${jobId}/parts/${lineId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderNumber: value.trim() || null, orderedFromSupplierId: currentSupplierId || null }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to save order number.");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save order number.");
    } finally {
      setSaving(false);
    }
  }

  // 2026-10-12, user request: a note per part number on the parts list. Goes to
  // its own endpoint so it can never reset the order number / supplier.
  async function saveNotesInline(lineId: string, value: string) {
    if (!jobId) return;
    setSaving(true); setError("");
    try {
      const r = await fetch("/api/v1/jobs/part-notes", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId, lineId, notes: value.trim() || null }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to save note.");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save note.");
    } finally {
      setSaving(false);
    }
  }

  // 2026-10-05, user request: "if I pick one part which qty is 2, 1 from
  // stock and order the outstanding at another supplier, how does one work?"
  // Saves how many of the line's units are being ordered elsewhere. Like the
  // other two inline saves it resends the line's current order number and
  // supplier (the API clears either when left out), read fresh off jobRef.
  async function saveOrderedQtyInline(lineId: string, value: string) {
    if (!jobId) return;
    setSaving(true); setError("");
    try {
      const currentLine = jobRef.current?.partLines.find((l) => String(l.id) === lineId);
      const currentOrderNumber = currentLine?.orderNumber ? String(currentLine.orderNumber) : "";
      const currentSupplierId = currentLine?.orderedFromSupplier?.id ? String(currentLine.orderedFromSupplier.id) : "";
      const trimmed = value.trim();
      const r = await fetch(`/api/v1/jobs/${jobId}/parts/${lineId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderNumber: currentOrderNumber || null, orderedFromSupplierId: currentSupplierId || null, orderedQuantity: trimmed ? Number(trimmed) : null }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to save ordered quantity.");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save ordered quantity.");
      await load(true);
    } finally {
      setSaving(false);
    }
  }

  // 2026-09-15, user request: "make that the supplier field is also
  // editable without clicking the change supplier button." Mirrors
  // saveOrderNumberInline exactly, the other way round: always resends the
  // line's *current* order number unchanged so picking a supplier never
  // clobbers a typed-in PO number — read fresh off jobRef at save time for
  // the same reason (see saveOrderNumberInline's comment). Closes the row's
  // picker (orderEditLineId) on completion — see that state's declaration
  // above for why this also matters for the double-click glitch fix.
  async function saveSupplierInline(lineId: string, supplierId: string) {
    if (!jobId) return;
    setSaving(true); setError("");
    try {
      const currentLine = jobRef.current?.partLines.find((l) => String(l.id) === lineId);
      const currentOrderNumber = currentLine?.orderNumber ? String(currentLine.orderNumber) : "";
      const r = await fetch(`/api/v1/jobs/${jobId}/parts/${lineId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderNumber: currentOrderNumber || null, orderedFromSupplierId: supplierId || null }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to save supplier.");
      // 2026-10-05, user report: "removing a supplier and trying to type does
      // not pickup dropdown of suppliers." Closing the picker here ran AFTER
      // the save finished, so someone who cleared a supplier and went
      // straight on to type a new one had their typed text wiped and the
      // dropdown closed a moment later. Only picking a supplier (which
      // should close the picker) resets it now; clearing one leaves the
      // picker alone (the caller has already closed it where that is
      // wanted).
      if (supplierId) { setOrderEditLineId(""); setOrderSupplierId(""); setOrderSupplierQuery(""); setOrderSupplierOptions([]); }
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save supplier.");
    } finally {
      setSaving(false);
    }
  }

  // Bulk part-line update — 2026-09-15, user request: "Parts list table,
  // make it that bulk update can be done on the parts to add supplier and
  // order number, instead of one at a time." Fires the same PATCH the
  // single-row inline edits use, once per selected line, in parallel.
  // Leaving either field blank on the toolbar leaves that field unchanged
  // on every selected line (never clears it) — this is a "fill in what's
  // missing across many rows at once" tool, not a bulk-clear.
  async function applyBulkPartUpdate() {
    if (!jobId || bulkSelectedIds.size === 0) return;
    if (!bulkOrderNumber.trim() && !bulkSupplierId) { setError("Enter an order number and/or pick a supplier to apply."); return; }
    setBulkApplying(true); setError("");
    try {
      const ids = Array.from(bulkSelectedIds);
      const results = await Promise.all(ids.map(async (lineId) => {
        const line = job?.partLines.find((l) => String(l.id) === lineId);
        const body: Record<string, unknown> = {};
        if (bulkOrderNumber.trim()) body.orderNumber = bulkOrderNumber.trim();
        if (bulkSupplierId) body.orderedFromSupplierId = bulkSupplierId;
        // Always resend whichever of the two fields wasn't set on the
        // toolbar, unchanged, same "never omit means clear" API contract
        // the single-row inline edits work around.
        if (body.orderNumber === undefined) body.orderNumber = line?.orderNumber || null;
        if (body.orderedFromSupplierId === undefined) body.orderedFromSupplierId = line?.orderedFromSupplier?.id || null;
        const r = await fetch(`/api/v1/jobs/${jobId}/parts/${lineId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        return r.ok;
      }));
      const failed = results.filter((ok) => !ok).length;
      if (failed > 0) setError(`${failed} of ${ids.length} selected part line${ids.length === 1 ? "" : "s"} could not be updated.`);
      setBulkSelectedIds(new Set()); setBulkOrderNumber(""); setBulkSupplierId(""); setBulkSupplierQuery(""); setBulkSupplierOptions([]); setBulkSupplierPickerOpen(false);
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to apply the bulk update.");
    } finally {
      setBulkApplying(false);
    }
  }

  // 2026-09-16 — user request: "Bulk update on parts in jobs, add a bulk
  // update to marking parts received." Same shape as applyBulkPartUpdate
  // above (fires the existing single-line action once per selected line,
  // in parallel) but calls the /receive endpoint each row's own "Mark
  // received" button already uses, defaulting to that line's full
  // outstanding quantity — same default the single-row button starts
  // with before anyone touches the quantity field. A line with nothing
  // outstanding (already fully received) is skipped, not treated as a
  // failure.
  async function applyBulkMarkReceived() {
    if (!jobId || bulkSelectedIds.size === 0) return;
    setBulkApplying(true); setError("");
    try {
      const ids = Array.from(bulkSelectedIds);
      const results = await Promise.all(ids.map(async (lineId) => {
        const line = job?.partLines.find((l) => String(l.id) === lineId);
        const outstanding = Math.max(0, Number(line?.quantity ?? 0) - Number(line?.receivedQuantity ?? 0));
        if (outstanding <= 0) return true;
        const r = await fetch(`/api/v1/jobs/${jobId}/parts/${lineId}/receive`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ receivedQty: outstanding }) });
        return r.ok;
      }));
      const failed = results.filter((ok) => !ok).length;
      if (failed > 0) setError(`${failed} of ${ids.length} selected part line${ids.length === 1 ? "" : "s"} could not be marked received.`);
      setBulkSelectedIds(new Set());
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to mark the selected part lines received.");
    } finally {
      setBulkApplying(false);
    }
  }

  // 2026-10-01 — user request: "When bulk updating of parts, allow to
  // delete all selected parts." Same shape as applyBulkPartUpdate/
  // applyBulkMarkReceived above (fires the existing single-line action —
  // removePartLineRow's own DELETE — once per selected line, in parallel),
  // but confirmed first since this one can't be undone (removePartLineRow's
  // own single-row "Remove" button has never asked, but deleting several
  // lines at once in one click is a bigger mistake to make silently).
  async function applyBulkDelete() {
    if (!jobId || bulkSelectedIds.size === 0) return;
    const ids = Array.from(bulkSelectedIds);
    if (!(await confirm({ message: `Delete ${ids.length} selected part line${ids.length === 1 ? "" : "s"}? This cannot be undone.`, tone: "danger", confirmLabel: "Delete" }))) return;
    setBulkApplying(true); setError("");
    try {
      const results = await Promise.all(ids.map(async (lineId) => {
        const r = await fetch(`/api/v1/jobs/${jobId}/parts/${lineId}`, { method: "DELETE" });
        return r.ok;
      }));
      const failed = results.filter((ok) => !ok).length;
      if (failed > 0) setError(`${failed} of ${ids.length} selected part line${ids.length === 1 ? "" : "s"} could not be deleted.`);
      setBulkSelectedIds(new Set());
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to delete the selected part lines.");
    } finally {
      setBulkApplying(false);
    }
  }

  // 2026-10-28, user request: "in job view, parts lists table, when clicking
  // bulk update and selecting parts, add a button which is called 'send to
  // Outwork' that adds the parts selected on an outwork sheet". Opens the
  // Record outwork sheet with one line per selected part (part number -
  // description, quantity) ready for a supplier and date. Lines already typed
  // into that sheet are kept, and a part already listed there is not added twice.
  function sendSelectedPartsToOutwork() {
    if (!job || bulkSelectedIds.size === 0) return;
    const picked = job.partLines.filter((line) => bulkSelectedIds.has(String(line.id)));
    if (picked.length === 0) return;
    const fresh = picked.map((line) => {
      const partNumber = (line.partNumber || "").trim();
      const description = (line.description || "").trim();
      const qty = Number(line.quantity ?? 0);
      return {
        id: `part-${String(line.id)}`,
        description: partNumber && description ? `${partNumber} - ${description}` : partNumber || description || "Part",
        quantity: String(Math.max(1, Math.round(Number.isFinite(qty) ? qty : 1))),
        itemId: line.itemId ? String(line.itemId) : "",
      };
    });
    setOutworkLines((rows) => {
      const kept = rows.filter((row) => row.description.trim());
      const have = new Set(kept.map((row) => row.description.trim()));
      return [...kept, ...fresh.filter((row) => !have.has(row.description))];
    });
    setError("");
    setShowOutworkPopup(true);
    if (tabletLayout) setTabletSheet("outwork");
    else selectTab("outwork");
  }

  // Outwork — send components out to a supplier for outwork (machining,
  // sandblasting, etc.) and track them until they come back.
  function addOutworkRow() {
    setOutworkLines((rows) => [...rows, { id: `row-${rows.length + 1}-${Date.now()}`, description: "", quantity: "1", itemId: rows[rows.length - 1]?.itemId ?? "" }]);
  }
  function removeOutworkRow(id: string) {
    setOutworkLines((rows) => (rows.length > 1 ? rows.filter((r) => r.id !== id) : rows));
  }
  function updateOutworkRow(id: string, field: "description" | "quantity" | "itemId", value: string) {
    setOutworkLines((rows) => rows.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  }

  // 2026-09-16 — "Record outwork supplier field, if not on list create new
  // supplier to allow outwork form to work." Without this, typing a
  // supplier that doesn't exist yet left outworkSupplierId empty forever —
  // Record outwork stays disabled (see its footer button below) with no
  // way to proceed short of leaving the drawer to add the supplier under
  // Suppliers first. POSTs just the name (every other field on
  // supplierCreateInput in master-data/validation.ts is optional) through
  // the same master-data endpoint the Suppliers page itself uses, then
  // treats the new supplier exactly like one picked from the search
  // results.
  async function createSupplierInline(name: string): Promise<{ id: string; name: string }> {
    const trimmed = name.trim();
    const r = await fetch("/api/v1/master-data/suppliers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: trimmed }) });
    const b = await r.json();
    if (!r.ok) throw new Error(b.error?.message || "Unable to create supplier.");
    return { id: String(b.id), name: trimmed };
  }

  async function createOutworkSupplier() {
    if (outworkSupplierQuery.trim().length < 2) return;
    setOutworkCreatingSupplier(true); setError("");
    try {
      const created = await createSupplierInline(outworkSupplierQuery);
      setOutworkSupplierId(created.id); setOutworkSupplierQuery(created.name); setOutworkSupplierOptions([]); setOutworkSupplierPickerOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to create supplier.");
    } finally {
      setOutworkCreatingSupplier(false);
    }
  }

  async function createEditOutworkSupplier() {
    if (editOutworkSupplierQuery.trim().length < 2) return;
    setEditOutworkCreatingSupplier(true); setError("");
    try {
      const created = await createSupplierInline(editOutworkSupplierQuery);
      setEditOutworkSupplierId(created.id); setEditOutworkSupplierQuery(created.name); setEditOutworkSupplierOptions([]); setEditOutworkSupplierPickerOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to create supplier.");
    } finally {
      setEditOutworkCreatingSupplier(false);
    }
  }

  async function submitOutwork() {
    if (!jobId || !outworkSupplierId) return;
    const lines = outworkLines
      .map((r) => ({ description: r.description.trim(), quantity: Math.max(1, parseInt(r.quantity, 10) || 1), ...(r.itemId ? { itemId: r.itemId } : {}) }))
      .filter((r) => r.description);
    if (lines.length === 0) { setError("Add at least one item with a description."); return; }
    setSaving(true); setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/outwork`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ supplierId: outworkSupplierId, dateSentOut: outworkDateSentOut || null, lines }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to record outwork.");
      setOutworkSupplierId(""); setOutworkSupplierQuery(""); setOutworkSupplierOptions([]); setOutworkSupplierPickerOpen(false); setOutworkDateSentOut(""); setOutworkLines([{ id: "row-1", description: "", quantity: "1", itemId: "" }]);
      setShowOutworkPopup(false);
      // Parts sent over from the Parts list's bulk bar ("Send to Outwork") are done with now.
      setBulkSelectedIds(new Set()); setBulkEditMode(false);
      await load(true);
      // jobRef (not the `job` state var) — same pattern autosave uses
      // elsewhere on this page — so this reads load()'s just-fetched data
      // synchronously, already carrying the supplier's address/VAT (see
      // the include added in jobs/service.ts), instead of the stale `job`
      // closure from before this batch existed.
      const freshItems = (jobRef.current?.outworkItems ?? []) as OutworkItemRow[];
      const batchItems = freshItems.filter((i) => i.batchId === b.batchId);
      if (batchItems.length > 0) buildDeliveryNote(batchItems[0], batchItems);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to record outwork.");
    } finally {
      setSaving(false);
    }
  }

  // 2026-10-29: tie an existing part line / outwork line / photo or file to an item of the job, or back to the whole job.
  async function linkRecordToItem(kind: ItemLinkKind, recordId: string, itemId: string) {
    if (!jobId) return;
    await postAction(`/api/v1/jobs/${jobId}/item-links`, { kind, recordId, itemId: itemId || null });
  }

  async function markOutworkReceived(itemId: string) {
    if (!jobId) return;
    await postAction(`/api/v1/jobs/${jobId}/outwork/receive`, { itemIds: [itemId] });
  }

  async function unmarkOutworkReceived(itemId: string) {
    if (!jobId) return;
    await postAction(`/api/v1/jobs/${jobId}/outwork/${itemId}/unreceive`, {});
  }

  async function deleteOutworkRow(itemId: string) {
    if (!jobId) return;
    if (!(await confirm({ message: "Remove this outwork item?", tone: "danger", confirmLabel: "Remove" }))) return;
    await deleteAction(`/api/v1/jobs/${jobId}/outwork/${itemId}`, {});
  }

  // Attachments — new (see schema.prisma's JobAttachment comment). Upload
  // uses the same fileToBase64 helper as the parts-list import / RFQ quote
  // file uploads above; view/download opens a data: URL in a new tab, same
  // convention as viewQuoteFile below.
  // 2026-11-03: uploads ONE staged file; JobFileUploader calls it for each file in turn and shows the message beside any that fail.
  async function uploadOneAttachment(asPhoto: boolean, entry: StagedUpload): Promise<string | null> {
    if (!jobId) return "The job is not loaded.";
    const itemId = asPhoto ? photoItemId : attachmentItemId;
    try {
      const contentBase64 = await fileToBase64(entry.file);
      const r = await fetch(`/api/v1/jobs/${jobId}/attachments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fileName: entry.file.name,
          mimeType: entry.file.type || "application/octet-stream",
          contentBase64,
          notes: entry.notes || null,
          tag: entry.tag || null,
          isPhoto: asPhoto,
          ...(itemId ? { itemId } : {}),
        }),
      });
      const b = await r.json();
      if (!r.ok) return b.error?.message || (asPhoto ? "Unable to upload the photo." : "Unable to upload the file.");
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : asPhoto ? "Unable to upload the photo." : "Unable to upload the file.";
    }
  }

  // 2026-11-03: change (or clear) the tag of a photo / attachment from the chip in the list. Only the tag is sent, so the note stays.
  async function setAttachmentTag(attachmentId: string, tag: string | null) {
    if (!jobId) return;
    setSaving(true); setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/attachments/${attachmentId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tag }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to change the tag.");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to change the tag.");
    } finally {
      setSaving(false);
    }
  }

  async function viewAttachment(attachmentId: string) {
    if (!jobId) return;
    setSaving(true); setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/attachments/${attachmentId}/file`, { cache: "no-store" });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to open attachment.");
      if (!openFileInNewTab(b.mimeType, b.contentBase64)) setError("Enable pop-ups to view/download the attachment.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to open attachment.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteAttachment(attachmentId: string) {
    if (!jobId) return;
    if (!(await confirm({ message: "Remove this attachment?", tone: "danger", confirmLabel: "Remove" }))) return;
    await deleteAction(`/api/v1/jobs/${jobId}/attachments/${attachmentId}`, {});
  }

  // 2026-09-15, user request: "once a note is added [to an attachment],
  // allow a user to edit it as well." Separate savingAttachmentNotes flag
  // (not the shared `saving`), same reasoning as note-editing above.
  async function saveAttachmentNotes(attachmentId: string) {
    if (!jobId) return;
    setSavingAttachmentNotes(true); setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/attachments/${attachmentId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ notes: editingAttachmentNotes.trim() || null }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to save the note.");
      setEditingAttachmentId(""); setEditingAttachmentNotes("");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save the note.");
    } finally {
      setSavingAttachmentNotes(false);
    }
  }

  function startEditOutwork(item: OutworkItemRow) {
    setEditingOutworkId(String(item.id));
    setEditOutworkSupplierId(item.supplier?.id ? String(item.supplier.id) : "");
    setEditOutworkSupplierQuery(item.supplier?.name ? String(item.supplier.name) : "");
    setEditOutworkSupplierOptions([]);
    setEditOutworkSupplierPickerOpen(false);
    setEditOutworkDescription(item.description || "");
    setEditOutworkQuantity(decimalText(item.quantity));
    setEditOutworkDateSentOut(item.dateSentOut ? String(item.dateSentOut).slice(0, 10) : "");
    setEditOutworkDateReceived(item.dateReceived ? String(item.dateReceived).slice(0, 10) : "");
    setEditOutworkNotes(item.notes || "");
    setEditOutworkItemId(item.itemId ? String(item.itemId) : "");
  }

  function cancelEditOutwork() {
    setEditingOutworkId(""); setEditOutworkSupplierId(""); setEditOutworkSupplierQuery(""); setEditOutworkSupplierOptions([]); setEditOutworkSupplierPickerOpen(false); setEditOutworkDescription(""); setEditOutworkQuantity("1"); setEditOutworkDateSentOut(""); setEditOutworkDateReceived(""); setEditOutworkNotes(""); setEditOutworkItemId("");
  }

  async function saveOutworkEdit(itemId: string) {
    if (!jobId || !editOutworkSupplierId || !editOutworkDescription.trim()) return;
    setSaving(true); setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/outwork/${itemId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          supplierId: editOutworkSupplierId,
          description: editOutworkDescription.trim(),
          quantity: Math.max(1, parseInt(editOutworkQuantity, 10) || 1),
          dateSentOut: editOutworkDateSentOut || null,
          dateReceived: editOutworkDateReceived || null,
          notes: editOutworkNotes.trim() || null,
          ...((job?.jobItems ?? []).length > 0 ? { itemId: editOutworkItemId || null } : {}),
        }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to save outwork item.");
      cancelEditOutwork();
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save outwork item.");
    } finally {
      setSaving(false);
    }
  }

  // Delivery note — unbranded, on-demand print view (no document-branding
  // subsystem in Apollo X, unlike ModApp's DeliveryNoteModal). Shown right
  // after a batch is recorded (see submitOutwork above) and also available
  // per historical item below — since 2026-09-09, OutworkItem rows carry a
  // batchId shared by everything submitted together (see schema.prisma's
  // OutworkItem comment), so clicking any item from a batch shows the
  // whole batch, the same way the transient note after submitting does.
  // Older items from before batchId existed have no batch to group by and
  // just show themselves.
  // Shared by openDeliveryNoteForItem (a historical item, already loaded
  // with its supplier's address/VAT — see the include in jobs/service.ts)
  // and submitOutwork below (which finds its just-created batch the same
  // way, once load(true) has refreshed job.outworkItems with that same
  // include). address is rendered as separate stacked lines rather than
  // one string, per the user's example ("Renjohn (Pty) Ltd / 123 Test
  // Street / Isando / Boksburg / 1401" — each its own line, blanks
  // dropped) — see printDeliveryNote/the on-screen preview below.
  function buildDeliveryNote(item: OutworkItemRow, batchItems: OutworkItemRow[]) {
    const address = item.supplier?.addresses?.[0];
    const addressLines = address ? [address.line1, address.line2, address.city, address.province, address.postalCode].filter((v): v is string => Boolean(v && String(v).trim())).map(String) : [];
    setDeliveryNote({
      jobNumber: job?.jobNumber || job?.draftNumber || "—",
      supplierName: item.supplier?.name ? String(item.supplier.name) : "—",
      supplierAddressLines: addressLines,
      supplierVat: item.supplier?.vatNumber ? String(item.supplier.vatNumber) : null,
      dateCaptured: item.dateSentOut ? String(item.dateSentOut) : null,
      make: form.machineMake || "",
      model: form.machineModel || "",
      serial: form.machineSerial || "",
      items: batchItems.map((i) => {
        const linked = i.itemId ? (job?.jobItems ?? []).find((entry) => entry.id === i.itemId) : undefined;
        return { description: withItemTag(linked ? itemTag(job?.jobNumber, linked.sequence) : "", i.description || "—"), quantity: Number(i.quantity ?? 0) };
      }),
    });
  }

  function openDeliveryNoteForItem(item: OutworkItemRow) {
    const batchItems = item.batchId ? job?.outworkItems.filter((i) => i.batchId === item.batchId) ?? [item] : [item];
    buildDeliveryNote(item, batchItems);
  }

  // Checked / Vehicle reg / Dispatched by & Received by (name, signature,
  // date) — added 2026-09-10 at the user's request. All blank lines for
  // the printed sheet to be completed by hand at dispatch and on receipt;
  // there's no digital-signature capture anywhere in Apollo X, and this
  // whole delivery note is itself an unpersisted, on-demand print view
  // (see the comment above), so nothing here is saved back.
  // 2026-09-16 — user request: embed the company logo in the print
  // window's HTML — a window.open("", "_blank") document has no real
  // origin of its own, so a plain relative <img src="/api/v1/company-
  // settings/logo"> wouldn't resolve.
  // 2026-09-19 — user report: "Fix logo display as its not pulling
  // through." Root cause: since the 2026-09-14 move to object-storage-
  // backed logos, GET /api/v1/company-settings/logo no longer streams
  // bytes itself — it redirects to a signed URL on the object-storage
  // host (see that route's own comment). This function used to fetch()
  // that URL and read the response as a blob to build a data: URL, which
  // meant following the redirect and reading a *cross-origin* response
  // body — blocked by the storage host's CORS policy (an <img> tag isn't
  // subject to that; only reading a cross-origin response's bytes via
  // fetch/canvas is), so the fetch silently failed and this always
  // returned null. Fixed by not fetching at all: just point a plain <img>
  // at the logo route's own *absolute* URL (still needed since the popup
  // has no origin of its own — see above) and let the browser follow the
  // redirect and render it the same way the sidebar's <Image> already
  // does. onerror on that <img> (in printDeliveryNote below) hides it if
  // there's genuinely no logo set (the route 404s), so no pre-check is
  // needed here.
  //
  // 2026-09-22 — user report: "Logo on delivery notes only pulls through
  // after you click close not on initial load." Root cause: the logo
  // <img> above still has to make its OWN network round trip (fetch the
  // logo route, follow its redirect to the signed object-storage URL,
  // download the bytes) after the print window's HTML is written — but
  // both printDeliveryNote and printJobDeliveryNote below used to call
  // win.print() immediately after win.document.close(), with no wait for
  // that image to actually finish loading. The browser's print
  // preview/dialog then rendered whatever was on screen at that instant —
  // almost always the logo's spot still blank — and the image only
  // finished loading a moment later, in the background, invisible until
  // the print dialog was dismissed ("click close") and the page underneath
  // was looked at again. Fixed at the call sites: an inline
  // `window.onload = () => window.print()` script is now written into the
  // print document itself instead of calling win.print() from here
  // straight after document.close(). The browser's `load` event doesn't
  // fire until every resource on the page — including this <img>, whether
  // it loads OR errors out — has finished, so the logo (when there is one)
  // is always actually painted before the print dialog opens.
  function companyLogoImgSrc(): string {
    return `${window.location.origin}/api/v1/company-settings/logo`;
  }

  // 2026-09-19 — user request: print the company's own organization
  // details (name, address, VAT, registration number, contact, email) on
  // the delivery note. See getCompanyPrintDetails's own comment
  // (company-settings-service.ts) for why this is its own lightweight,
  // non-admin-gated endpoint rather than /api/v1/company-settings.
  async function fetchCompanyOrgDetails(): Promise<{ name: string; addressLines: string[]; registrationNumber: string | null; vatNumber: string | null; contact: string | null; email: string | null } | null> {
    try {
      const r = await fetch("/api/v1/company-settings/print-details", { cache: "no-store" });
      if (!r.ok) return null;
      return await r.json();
    } catch {
      return null;
    }
  }

  async function printDeliveryNote(): Promise<boolean> {
    if (!deliveryNote) return false;
    const win = window.open("", "_blank");
    if (!win) { setError("Enable pop-ups to print the delivery note."); return false; }
    const logoSrc = companyLogoImgSrc();
    const orgDetails = await fetchCompanyOrgDetails();
    const orgDetailsHtml = orgDetails ? `<div class="org-details">
        <p class="org-name">${escapeHtml(orgDetails.name)}</p>
        ${orgDetails.addressLines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}
        ${orgDetails.registrationNumber ? `<p>Reg: ${escapeHtml(orgDetails.registrationNumber)}</p>` : ""}
        ${orgDetails.vatNumber ? `<p>VAT: ${escapeHtml(orgDetails.vatNumber)}</p>` : ""}
        ${orgDetails.contact ? `<p>${escapeHtml(orgDetails.contact)}</p>` : ""}
        ${orgDetails.email ? `<p>${escapeHtml(orgDetails.email)}</p>` : ""}
      </div>` : "";
    const rows = deliveryNote.items.map((i) => `<tr><td>${escapeHtml(i.description)}</td><td>${i.quantity}</td><td class="checked-box"></td></tr>`).join("");
    // 2026-09-16 — user request: remove the "Supplier: " label and print
    // the supplier's own block instead (bold name, address lines stacked,
    // then VAT) — see buildDeliveryNote above for how supplierAddressLines
    // is built from the supplier's primary address. "Date sent out" is
    // relabeled "Date captured" and moved to sit under the job number
    // (previously a standalone line under "Supplier:").
    const addressRows = deliveryNote.supplierAddressLines.map((l) => `<p>${escapeHtml(l)}</p>`).join("");
    const vatRow = deliveryNote.supplierVat ? `<p>VAT: ${escapeHtml(deliveryNote.supplierVat)}</p>` : "";
    const dateCapturedText = deliveryNote.dateCaptured ? new Date(deliveryNote.dateCaptured).toLocaleDateString("en-ZA") : "—";
    // File save-as name — user request: "when generating outwork file,
    // save file as eg: JobNumber - Outwork - Supplier". The browser's
    // Print > Save as PDF dialog defaults the filename to the document
    // title, so this is set here rather than anywhere the file is written
    // (this print view never writes a file itself — see the comment on
    // printDeliveryNote's neighbour, printJobCard, below).
    const noteTitle = `${deliveryNote.jobNumber} - ${documentTitles.OUTWORK_DELIVERY_NOTE} - ${deliveryNote.supplierName}`;
    win.document.write(withPoweredBy(`<!doctype html><html><head><title>${escapeHtml(noteTitle)}</title><meta charset="utf-8" /><style>
      body{font-family:Arial,Helvetica,sans-serif;padding:32px;color:#111}
      .note-head{display:flex;justify-content:space-between;align-items:flex-start}
      h1{font-size:18px;margin:0 0 12px}
      .note-right{display:flex;flex-direction:column;align-items:flex-end;gap:4px}
      .logo{max-height:80px;max-width:240px;object-fit:contain;margin-bottom:2px}
      .org-details{text-align:right;margin-bottom:6px}
      .org-details .org-name{font-weight:bold;font-size:13px;color:#111;margin:0 0 2px}
      .org-details p{font-size:11px;color:#444;margin:1px 0}
      .job-number{font-size:16px;font-weight:bold;text-align:right}
      .date-captured{font-size:13px;color:#444;text-align:right}
      h2{font-size:13px;margin:22px 0 8px;text-transform:uppercase;letter-spacing:.04em;color:#555}
      .two-col{display:flex;gap:24px;align-items:flex-start;margin-top:14px}
      .two-col > div{flex:1;min-width:0}
      .info-block .block-name{font-weight:bold;font-size:14px;margin:0 0 2px}
      .info-block p{font-size:13px;color:#444;margin:1px 0}
      table{width:100%;border-collapse:collapse;margin-top:24px}
      th,td{border:1px solid #ccc;padding:8px;text-align:left;font-size:13px}
      .checked-box{width:60px;text-align:center}
      .vehicle-reg{margin-top:28px;font-size:13px}
      .vehicle-reg .line{display:inline-block;min-width:220px;border-bottom:1px solid #111;margin-left:8px}
      .sign-blocks{display:flex;gap:40px;margin-top:36px}
      .sign-block{flex:1}
      .sign-block h2{font-size:13px;margin:0 0 18px}
      .sign-block .field{font-size:13px;margin-top:22px;border-bottom:1px solid #111;padding-bottom:4px}
    </style></head><body>
      <div class="note-head">
        <h1>${escapeHtml(documentTitles.OUTWORK_DELIVERY_NOTE)}</h1>
        <div class="note-right">
          <img class="logo" src="${logoSrc}" alt="" onerror="this.style.display='none'" />
          ${orgDetailsHtml}
          <div class="job-number">Job ${escapeHtml(deliveryNote.jobNumber)}</div>
          <div class="date-captured">Date captured: ${dateCapturedText}</div>
        </div>
      </div>
      <div class="two-col">
        <div class="info-block">
          <h2>Supplier details</h2>
          <p class="block-name">${escapeHtml(deliveryNote.supplierName)}</p>
          ${addressRows}
          ${vatRow}
        </div>
        <div class="info-block">
          <h2>Machine details</h2>
          <p>Make: ${escapeHtml(deliveryNote.make) || "—"}</p>
          <p>Model: ${escapeHtml(deliveryNote.model) || "—"}</p>
          <p>Serial: ${escapeHtml(deliveryNote.serial) || "—"}</p>
        </div>
      </div>
      <table><thead><tr><th>Description</th><th>Quantity</th><th>Checked</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="vehicle-reg">Vehicle reg:<span class="line">&nbsp;</span></p>
      <div class="sign-blocks">
        <div class="sign-block">
          <h2>Dispatched by</h2>
          <div class="field">Name</div>
          <div class="field">Signature</div>
          <div class="field">Date</div>
        </div>
        <div class="sign-block">
          <h2>Received by</h2>
          <div class="field">Name</div>
          <div class="field">Signature</div>
          <div class="field">Date</div>
        </div>
      </div>
      <script>window.onload = function () { window.print(); };</script>
    </body></html>`));
    win.document.close();
    win.focus();
    return true;
  }

  // Mechanic's job card (2026-09-14, user request: "Create a job card
  // button which prints related fields for inhouse mechanics, do not
  // include client name"). Same unpersisted, on-demand print-window
  // pattern as printDeliveryNote above. Field scope is the user's own
  // answer to the clarifying question this feature raised — "Date in,
  // machine component details, job details" — deliberately excludes the
  // customer/client name (the explicit instruction), and also excludes
  // notes, the parts list and outwork/RFQ status, none of which the user
  // picked. "Date in" is form.dateReceived — the only field on the page
  // actually labelled "Date in" (Customer details panel).
  // 2026-09-29 — user request: "make the date in field 50% width of the
  // page, make the machine component details also 50% width of the page,
  // make the Job details section as follows: job type 50% width, job
  // description heading on its own line with field details below it."
  // .half-width constrains each of those tables to half the page rather
  // than the full-width tables every other print view uses — a deliberate
  // departure just for this one document. Job description is pulled out of
  // the label/value table entirely (previously a <tr><th>/<td> row) into
  // its own heading + a plain full-width block below it, matching "on its
  // own line ... below it" literally. Component type dropped from the
  // Machine/component table — see the "Component type" removal comment on
  // the on-screen field above.
  // 2026-10-07 — user request: simplified mechanic-instructions job card.
  // Header (logo/name left, big job number + type tag right), one info
  // strip (Date in / Previous job / Customer ref-PO), machine + component
  // in two columns, job description, notes, and a lined findings space for
  // the mechanic. No parts, outwork, barcode, ETAs, mechanics, customer
  // name or prices. Per-job-type wording/blocks come from jobCardLayout()
  // so the printed card and the PDF copy always agree.
  async function printJobCard(): Promise<boolean> {
    if (!job) return false;
    const win = window.open("", "_blank");
    if (!win) { setError("Enable pop-ups to print the job card."); return false; }
    const layout = jobCardLayout(job as unknown as JobDocJob, form, jobDocLabels());
    const orgDetails = await fetchCompanyOrgDetails();
    const logoSrc = companyLogoImgSrc();
    const jobLabel = String(job.jobNumber || job.draftNumber || "—");
    const fmt = (value: string) => value ? new Date(value).toLocaleDateString("en-ZA") : "—";
    const kv = (pairs: Array<[string, string]>, mono: string[] = []) => pairs.map(([label, value]) => `<div class="kv"><span>${escapeHtml(label)}</span><em${mono.includes(label) ? ' class="mono"' : ""}>${escapeHtml(value || "—")}</em></div>`).join("");
    const customerRef = [form.customerReference, form.purchaseOrderNumber].filter(Boolean).join(" / ");
    // A multi-item job lists every item (tag, component, machine, work requested) instead of item 1's machine / component only.
    const itemsTable = jobCardItemsTable(job as unknown as JobDocJob, { machinistsOf: itemMachinistText, machinistHeader: industryBuild === "ENGINEERING" ? "Machinists" : "Mechanics" });
    const machineHtml = itemsTable
      ? `<div class="block"><div class="sec"><b>Items (${itemsTable.rows.length})</b><i></i></div><table class="items"><thead><tr>${itemsTable.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${itemsTable.rows.map((row) => `<tr>${row.map((cell, index) => `<td${index === 0 ? ' class="mono tg"' : ""}>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
      : `<div class="block">
        <div class="sec"><b>Machine / component</b><i></i></div>
        <div class="cols">
          <div class="col">${kv([["Machine make", form.machineMake], ["Machine model", form.machineModel], ["Machine serial", form.machineSerial], ["Plant number", form.plantNumber]], ["Machine serial"])}</div>
          <div class="col">${kv([["Component model", form.componentModel], ["Component", form.component], ["Component serial", form.componentSerial], ["Part number", form.componentPartNumber], ["Machine hours", form.machineHours]], ["Component serial", "Part number"])}</div>
        </div>
      </div>`;
    const extraHtml = layout.extra ? `<div class="block"><div class="sec"><b>${escapeHtml(layout.extra.title)}</b><i></i></div><div class="cols"><div class="col">${kv(layout.extra.rows)}</div><div class="col"></div></div></div>` : "";
    const findingsHtml = layout.findingsHeading ? `<div class="block grow"><div class="sec"><b>${escapeHtml(layout.findingsHeading)}</b><i></i><span class="hint">${escapeHtml(layout.findingsHint)}</span></div><div class="lined"></div></div>` : "";
    win.document.write(withPoweredBy(`<!doctype html><html><head><title>${escapeHtml(`${jobLabel} - ${documentTitles.JOB_CARD}`)}</title><meta charset="utf-8" /><style>
      @page{size:A4;margin:0}
      *{box-sizing:border-box}
      body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111}
      html,body{margin:0;padding:0}
      .sheet{width:210mm;height:296mm;padding:10mm 13mm 8mm;display:flex;flex-direction:column;gap:11px}
      .head{display:flex;justify-content:space-between;align-items:stretch;gap:16px;padding-bottom:12px;border-bottom:3px solid #111}
      .brand{width:170px;flex:none;display:flex;flex-direction:column;justify-content:space-between}
      .brand img{max-height:46px;max-width:170px;object-fit:contain;object-position:left}
      .org{font-size:11px;font-weight:600;color:#444;margin-top:6px}
      .titleblock{flex:1;display:flex;flex-direction:column;align-items:flex-end;justify-content:space-between;text-align:right;gap:6px}
      .kicker{font-size:11px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:#444}
      .mono{font-family:"Courier New",Consolas,monospace}
      .jobno{font-family:"Courier New",Consolas,monospace;font-size:46px;font-weight:700;line-height:1;letter-spacing:-.02em}
      .tags{display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
      .tag{background:#111;color:#fff;font-size:11px;font-weight:700;letter-spacing:.06em;padding:3px 9px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .tag2{border:1.4px solid #111;font-size:11px;font-weight:700;padding:2px 8px}
      .strip{display:flex;border:1px solid #9a9a9a}
      .strip > div{flex:1;padding:6px 10px;border-right:1px solid #c8c8c8}
      .strip > div:last-child{border-right:0}
      .lab{font-size:10.5px;font-weight:600;color:#555;text-transform:uppercase;letter-spacing:.06em}
      .val{font-size:15px;font-weight:700;margin-top:1px}
      .sec{display:flex;align-items:center;gap:10px;margin-bottom:5px}
      .sec b{font-size:11px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;white-space:nowrap}
      .sec i{flex:1;height:1px;background:#111;display:block}
      .hint{font-size:11px;color:#555;white-space:nowrap}
      .cols{display:flex;gap:16px}
      .col{flex:1;min-width:0;border-top:1px solid #c8c8c8;border-left:1px solid #c8c8c8;border-right:1px solid #c8c8c8}
      .kv{display:flex;border-bottom:1px solid #c8c8c8;min-height:26px;align-items:stretch}
      .kv span{width:44%;flex:none;background:#f1f1f1;padding:4px 8px;font-size:11px;font-weight:600;color:#444;border-right:1px solid #c8c8c8;display:flex;align-items:center;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .kv em{flex:1;padding:4px 8px;font-style:normal;font-size:13px;font-weight:500;display:flex;align-items:center}
      .block{flex:none}
      .block.grow{flex:1.6 1 0;display:flex;flex-direction:column;min-height:28mm}
      .block.descblock{flex:1 1 0;display:flex;flex-direction:column;min-height:0}
      .text{border:1px solid #9a9a9a;padding:10px 12px;font-size:14px;line-height:1.55;white-space:pre-wrap}
      .text.desc{flex:1;min-height:26mm}
      .text.notes{min-height:16mm;font-size:13.5px;line-height:1.5}
      .lined{flex:1;border:1px solid #9a9a9a;background-image:repeating-linear-gradient(to bottom,transparent 0,transparent 27px,#cfcfcf 27px,#cfcfcf 28px);background-position:0 6px}
      .foot{display:flex;align-items:flex-end;gap:18px;border-top:1px solid #111;padding-top:8px;font-size:11px;color:#333}
      .line{display:flex;gap:6px;align-items:flex-end}
      .line span{flex:1;border-bottom:1px solid #555;height:12px;display:block}
      .stamp{font-size:10.5px;color:#555;white-space:nowrap}
      .sheet.multi{height:auto;min-height:296mm}
      .items{width:100%;border-collapse:collapse;font-size:11.5px}
      .items th{background:#f1f1f1;text-align:left;font-size:10px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#444;padding:4px 6px;border:1px solid #c8c8c8;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .items td{padding:5px 6px;border:1px solid #c8c8c8;vertical-align:top}
      .items td.tg{font-weight:700;white-space:nowrap}
      .items tr{break-inside:avoid}
    </style></head><body><div class="sheet${itemsTable ? " multi" : ""}">
      <div class="head">
        <div class="brand">
          <img src="${escapeHtml(logoSrc)}" alt="" onerror="this.style.display='none'" />
          <div class="org">${escapeHtml(orgDetails?.name || "")}</div>
        </div>
        <div class="titleblock">
          <div class="kicker">${escapeHtml(documentTitles.JOB_CARD)} &middot; Mechanic instructions</div>
          <div class="jobno">${escapeHtml(jobLabel)}</div>
          <div class="tags"><span class="tag">${escapeHtml(layout.typeTag)}</span>${layout.extraTags.map((t) => `<span class="tag2">${escapeHtml(t)}</span>`).join("")}</div>
        </div>
      </div>
      <div class="strip">
        <div><div class="lab">Date in</div><div class="val">${escapeHtml(fmt(form.dateReceived))}</div></div>
        <div><div class="lab">Previous job</div><div class="val mono">${escapeHtml(form.previousJobNumber || "—")}</div></div>
        <div><div class="lab">Customer ref / PO</div><div class="val mono">${escapeHtml(customerRef || "—")}</div></div>
      </div>
      ${machineHtml}
      ${extraHtml}
      <div class="block descblock"><div class="sec"><b>${escapeHtml(layout.descriptionHeading)}</b><i></i></div><div class="text desc">${escapeHtml(form.description || "—")}</div></div>
      <div class="block"><div class="sec"><b>Notes</b><i></i></div><div class="text notes">${escapeHtml(form.notes || "—")}</div></div>
      ${findingsHtml}
      <div class="foot">
        <div class="line" style="flex:1">Mechanic<span></span></div>
        <div class="line" style="width:150px">Date<span></span></div>
        <div class="stamp mono">${escapeHtml(jobLabel)} &middot; Printed ${escapeHtml(new Date().toLocaleDateString("en-ZA"))}</div>
      </div>
    </div><script>window.onload = function () { window.print(); };</script></body></html>`));
    win.document.close();
    win.focus();
    return true;
  }

  // 2026-09-19 — user request: "add a button 'Print Job History' that
  // prints all fields as displayed on the job, parts, outwork except
  // history." Despite the button's name (kept exactly as the user asked
  // for it), this deliberately excludes the Activity history section
  // further down this page — "except history" in the same request. Covers
  // every other on-screen section: Customer details, Notes, Machine/
  // component details, Job details, Commercial & logistics, the Parts
  // list table and the Outwork table, plus the job-type-specific panels
  // (Field service / Warranty) when they apply to this job — all of it is
  // "fields as displayed on the job" the same way those other sections
  // are. Follows the same unpersisted, on-demand print-window pattern as
  // printJobCard/printDeliveryNote/printPartsList above/below — nothing
  // here is saved, it only reads the already-loaded `job`/`form` state.
  // 2026-09-29 — user request: "Make Customer details and Machine component
  // details sections next to each other, Job Details and commercial &
  // logistics sections next to each other, Parts List on its own page
  // followed by outwork, Add company logo to top right (sizing consistant
  // with all logos)." The two side-by-side pairs use the same .two-col
  // flex wrapper; Notes and the Field service/Warranty panels (which used
  // to sit between/after those sections) keep their previous relative
  // order, just now sitting between the two .two-col blocks (or after the
  // second) as full-width sections rather than between individual tables.
  // Parts list gets a real page-break-before so it always starts a fresh
  // sheet; Outwork has no break of its own, so it simply continues on that
  // same page after Parts list. Logo/org details use the same markup and
  // sizing as printDeliveryNote/printJobDeliveryNote for consistency (this
  // view previously had neither) — this function is now async to fetch
  // them, and uses the same window.onload-triggers-print pattern as those
  // two (see companyLogoImgSrc's comment) since it now has an image that
  // needs to finish loading before the print dialog opens.
  //
  // 2026-10-07 — user request: "Build this version for now" (Job History
  // mockup). Same look as the new job card: logo + org details left, large
  // job number with job-type / status / extra tags right, a four-cell strip,
  // Customer beside Machine / component, description, notes, Workshop beside
  // Commercial & logistics (quote, sales order, invoice, PO and delivery put
  // number + date on one row), then the Warranty / PEX / Field service
  // block when it applies. Parts list and Outwork start page 2 as banded
  // tables with status tags. Same fields as before; no activity history.
  // Tags, headings and extra blocks come from jobHistoryLayout() so the
  // saved PDF copy matches.
  async function printJobHistory(): Promise<boolean> {
    if (!job) return false;
    const win = window.open("", "_blank");
    if (!win) { setError("Enable pop-ups to print the job record."); return false; }
    const layout = jobHistoryLayout(job as unknown as JobDocJob, form, jobDocLabels());
    const fmt = (value: string) => value ? new Date(value).toLocaleDateString("en-ZA") : "—";
    const jobLabel = String(job.jobNumber || job.draftNumber || "—");
    const logoSrc = companyLogoImgSrc();
    const orgDetails = await fetchCompanyOrgDetails();
    const orgLines = orgDetails ? [
      ...orgDetails.addressLines,
      [orgDetails.registrationNumber ? `Reg ${orgDetails.registrationNumber}` : "", orgDetails.vatNumber ? `VAT ${orgDetails.vatNumber}` : ""].filter(Boolean).join(" · "),
      [orgDetails.contact, orgDetails.email].filter(Boolean).join(" · "),
    ].filter(Boolean) : [];
    const kv = (pairs: Array<[string, string]>, mono: string[] = []) => pairs.map(([label, value]) => `<div class="kv"><span>${escapeHtml(label)}</span><em${mono.includes(label) ? ' class="mono"' : ""}>${escapeHtml(value || "—")}</em></div>`).join("");
    const section = (title: string, inner: string, hint = "") => `<div class="block"><div class="sec"><b>${escapeHtml(title)}</b><i></i>${hint ? `<span class="hint">${escapeHtml(hint)}</span>` : ""}</div>${inner}</div>`;
    const address = (job.customer?.addresses || [])[0] as Record<string, unknown> | undefined;
    const addressLine = address ? [address.line1, address.line2, address.city, address.province, address.postalCode].filter(Boolean).map(String).join(", ") : "";
    const contact = (job.customer?.contacts || [])[0] as Record<string, unknown> | undefined;
    const contactLine = contact ? [[contact.firstName, contact.lastName].filter(Boolean).join(" "), contact.telephone || contact.mobile, contact.email].filter(Boolean).map(String).join(" · ") : "";
    const printed = new Date().toLocaleDateString("en-ZA");
    const tag = (text: string, i: number) => `<span class="${i === 0 ? "tag" : "tag2"}">${escapeHtml(text)}</span>`;
    const partsRows = job.partLines.map((line) => `<tr>
        <td class="mono">${escapeHtml(String(line.partNumber || ""))}</td>
        <td>${escapeHtml(describeForItem(line.itemId, line.description))}</td>
        <td class="c">${escapeHtml(decimalText(line.quantity))}</td>
        <td class="c">${escapeHtml(decimalText(line.receivedQuantity ?? 0))}</td>
        <td class="mono">${escapeHtml(String(line.orderNumber || "—"))}</td>
        <td>${escapeHtml(String(line.orderedFromSupplier?.name || "—"))}</td>
        <td><span class="st">${escapeHtml(partStatusLabel(String(line.status || ""), stockOn))}</span></td>
      </tr>`).join("");
    const outworkRows = job.outworkItems.map((item) => `<tr>
        <td>${escapeHtml(describeForItem(item.itemId, item.description))}</td>
        <td class="c">${escapeHtml(String(item.quantity ?? ""))}</td>
        <td>${escapeHtml(String(item.supplier?.name || "—"))}</td>
        <td>${fmt(String(item.dateSentOut || ""))}</td>
        <td>${fmt(String(item.dateReceived || ""))}</td>
        <td><span class="st">${escapeHtml(String(item.status || "").replaceAll("_", " "))}</span></td>
      </tr>`).join("");
    const extrasHtml = layout.extras.map((extra) => section(extra.title, `<div class="cols"><div class="col">${kv(extra.rows)}</div></div>`)).join("");
    win.document.write(withPoweredBy(`<!doctype html><html><head><title>${escapeHtml(`${jobLabel} - ${documentTitles.JOB_HISTORY}`)}</title><meta charset="utf-8" /><style>
      @page{size:A4;margin:0}
      *{box-sizing:border-box}
      body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      html,body{margin:0;padding:0}
      .sheet{width:210mm;height:296mm;padding:10mm 13mm 8mm;display:flex;flex-direction:column;gap:11px}
      .sheet.p2{page-break-before:always;gap:16px;height:auto;min-height:296mm}
      .head{display:flex;justify-content:space-between;align-items:stretch;gap:16px;padding-bottom:12px;border-bottom:3px solid #111}
      .brand{width:250px;flex:none;display:flex;flex-direction:column;gap:6px}
      .brand img{max-height:44px;max-width:170px;object-fit:contain;object-position:left;align-self:flex-start}
      .org{font-size:10px;line-height:1.4;color:#444}
      .org b{display:block;font-size:11px;color:#111}
      .titleblock{flex:1;display:flex;flex-direction:column;align-items:flex-end;justify-content:space-between;text-align:right;gap:6px}
      .kicker{font-size:11px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:#444}
      .mono{font-family:"Courier New",Consolas,monospace}
      .jobno{font-family:"Courier New",Consolas,monospace;font-size:42px;font-weight:700;line-height:1;letter-spacing:-.02em}
      .tags{display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
      .tag{background:#111;color:#fff;font-size:11px;font-weight:700;letter-spacing:.06em;padding:3px 9px}
      .tag2{border:1.4px solid #111;font-size:11px;font-weight:700;padding:2px 8px}
      .strip{display:flex;border:1px solid #9a9a9a}
      .strip > div{flex:1;padding:5px 10px;border-right:1px solid #c8c8c8}
      .strip > div:last-child{border-right:0}
      .lab{font-size:10px;font-weight:600;color:#555;text-transform:uppercase;letter-spacing:.06em}
      .val{font-size:14px;font-weight:700;margin-top:1px}
      .sec{display:flex;align-items:center;gap:10px;margin-bottom:5px}
      .sec b{font-size:11px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;white-space:nowrap}
      .sec i{flex:1;height:1px;background:#111;display:block}
      .hint{font-size:11px;color:#555;white-space:nowrap}
      .block{page-break-inside:avoid}
      .cols{display:flex;gap:16px;align-items:flex-start;page-break-inside:avoid}
      .cols > .block{flex:1;min-width:0}
      .col{flex:1;min-width:0;border-top:1px solid #c8c8c8;border-left:1px solid #c8c8c8;border-right:1px solid #c8c8c8}
      .kv{display:flex;border-bottom:1px solid #c8c8c8;min-height:24px;align-items:stretch}
      .kv span{width:42%;flex:none;background:#f1f1f1;padding:3px 8px;font-size:10.5px;font-weight:600;color:#444;border-right:1px solid #c8c8c8;display:flex;align-items:center}
      .kv em{flex:1;padding:3px 8px;font-style:normal;font-size:12px;font-weight:500;display:flex;align-items:center;white-space:pre-wrap;min-width:0;overflow-wrap:anywhere}
      .box{border:1px solid #9a9a9a;padding:8px 12px;font-size:13px;line-height:1.5;white-space:pre-wrap}
      .box.desc{min-height:22mm}
      .box.notes{min-height:12mm}
      table{width:100%;border-collapse:collapse;font-size:11.5px}
      th{background:#111;color:#fff;text-align:left;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;padding:5px 7px}
      td{padding:5px 7px;border-bottom:1px solid #d6d6d6;vertical-align:top}
      tr{page-break-inside:avoid}
      tr:nth-child(even) td{background:#f7f7f7}
      td.c,th.c{text-align:center}
      .st{border:1.2px solid #111;font-size:10px;font-weight:700;padding:1px 6px;white-space:nowrap;text-transform:capitalize}
      .p2head{display:flex;align-items:center;justify-content:space-between;padding-bottom:8px;border-bottom:3px solid #111}
      .p2head .no{display:flex;align-items:center;gap:12px}
      .p2head .no .mono{font-size:24px;font-weight:700}
      .foot{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;border-top:1px solid #111;padding-top:8px;font-size:10.5px;color:#555}
    </style></head><body>
    <div class="sheet">
      <div class="head">
        <div class="brand">
          <img src="${escapeHtml(logoSrc)}" alt="" onerror="this.style.display='none'" />
          ${orgDetails ? `<div class="org"><b>${escapeHtml(orgDetails.name)}</b>${orgLines.map((l) => escapeHtml(l)).join("<br>")}</div>` : ""}
        </div>
        <div class="titleblock">
          <div class="kicker">${escapeHtml(documentTitles.JOB_HISTORY)} &middot; Full job record</div>
          <div class="jobno">${escapeHtml(jobLabel)}</div>
          <div class="tags">${layout.tags.map(tag).join("")}</div>
        </div>
      </div>
      <div class="strip">
        <div><div class="lab">Date in</div><div class="val">${escapeHtml(fmt(form.dateReceived))}</div></div>
        <div><div class="lab">Previous job</div><div class="val mono">${escapeHtml(form.previousJobNumber || "—")}</div></div>
        <div><div class="lab">Customer ref</div><div class="val mono">${escapeHtml(form.customerReference || "—")}</div></div>
        <div><div class="lab">Report number</div><div class="val mono">${escapeHtml(form.reportNumber || "—")}</div></div>
      </div>
      <div class="cols">
        ${section("Customer", `<div class="col">${kv([
          ["Customer", String(job.customer?.name || "")],
          ["Trading name", String(job.customer?.tradingName || "")],
          ["Address", addressLine],
          ["Contact", contactLine],
          ["Sales rep", String(salesRepresentatives.find((s) => s.id === form.salesRepresentativeId)?.label || "—")],
        ])}</div>`)}
        ${section("Machine / component", `<div class="col">${kv([
          ["Machine make", form.machineMake],
          ["Machine model", form.machineModel],
          ["Machine serial", form.machineSerial],
          ["Plant number", form.plantNumber],
          ["Machine hours", form.machineHours],
          ["Component model", form.componentModel],
          ["Component", form.component],
          ["Component serial", form.componentSerial],
          ["Part number", form.componentPartNumber],
        ], ["Machine serial", "Component serial", "Part number"])}</div>`)}
      </div>
      ${section(layout.descriptionHeading, `<div class="box desc">${escapeHtml(form.description || "—")}</div>`)}
      ${form.notes ? section("Notes", `<div class="box notes">${escapeHtml(form.notes)}</div>`) : ""}
      <div class="cols">
        ${section("Workshop", `<div class="col">${kv([
          ["ETA date", fmt(form.etaDate)],
          [machinist.etaShort, fmt(form.mechanicEtaDate)],
          [machinist.strip, String(mechanics.find((m) => m.id === form.stripMechanicId)?.label || "—")],
          [machinist.build, String(mechanics.find((m) => m.id === form.buildMechanicId)?.label || "—")],
          ["Import tracking", form.importTrackingNumber],
        ])}</div>`)}
        ${section("Commercial & logistics", `<div class="col">${kv([
          ["Quote", numberAndDate(form.quoteNumber, form.quoteDate)],
          ["Sales order", numberAndDate(form.salesOrderNumber, form.salesOrderDate)],
          ["Invoice", numberAndDate(form.invoiceNumber, form.invoiceDate)],
          ["Payment received", form.paymentNotApplicable === "true" ? "N/A" : form.paymentDateReceived ? fmt(form.paymentDateReceived) : ""],
          ["Purchase order", numberAndDate(form.purchaseOrderNumber, form.purchaseOrderDate, form.purchaseOrderStatus.replaceAll("_", " "))],
          ["Receiving transport", form.receivingTransport.replaceAll("_", " ")],
          ["Delivery", numberAndDate(form.deliveryType.replaceAll("_", " "), form.deliveryDate)],
        ])}</div>`)}
      </div>
      ${extrasHtml}
      <div class="foot"><div class="mono">${escapeHtml(jobLabel)} &middot; Printed ${escapeHtml(printed)}</div><div>Page 1</div></div>
    </div>
    <div class="sheet p2">
      <div class="p2head">
        <div class="no"><span class="mono">${escapeHtml(jobLabel)}</span><span class="tag">${escapeHtml(layout.tags[0] || "")}</span></div>
        <div class="kicker">${escapeHtml(documentTitles.JOB_HISTORY)} &middot; Parts &amp; outwork</div>
      </div>
      ${section("Parts list", job.partLines.length > 0
        ? `<table><thead><tr><th style="width:15%">Part number</th><th>Description</th><th class="c" style="width:6%">Qty</th><th class="c" style="width:9%">Received</th><th style="width:12%">Order no.</th><th style="width:15%">Supplier</th><th style="width:12%">Status</th></tr></thead><tbody>${partsRows}</tbody></table>`
        : `<p>No parts on this job.</p>`, `${job.partLines.length} ${job.partLines.length === 1 ? "line" : "lines"}`)}
      ${section("Outwork", job.outworkItems.length > 0
        ? `<table><thead><tr><th>Description</th><th class="c" style="width:6%">Qty</th><th style="width:18%">Supplier</th><th style="width:13%">Sent out</th><th style="width:13%">Received</th><th style="width:12%">Status</th></tr></thead><tbody>${outworkRows}</tbody></table>`
        : `<p>No outwork on this job.</p>`, `${job.outworkItems.length} ${job.outworkItems.length === 1 ? "item" : "items"}`)}
      <div class="foot"><div class="mono">${escapeHtml(jobLabel)} &middot; Printed ${escapeHtml(printed)}</div><div>Page 2</div></div>
    </div>
    <script>window.onload = function () { window.print(); };</script>
    </body></html>`));
    win.document.close();
    win.focus();
    return true;
  }

  // 2026-09-19 — user request: "add a button 'Print Delivery Note' that
  // prints: Customer Details; Commercial & Logistics; on its own separate
  // line print: job Type, Make, Model; next line print: Component."
  // Distinct from printDeliveryNote above (that one is the *outwork*
  // delivery note — a supplier-facing document for parts sent out for
  // outwork). This one is job-facing: what's being delivered, to whom,
  // and what it is. Same letterhead (logo + org details) as the outwork
  // note for visual consistency between the two printed documents.
  //
  // 2026-09-29 — user request: "Make Customer details and commercial &
  // logistics sections next to each other; customer details section and
  // commercial logistics sections to be same as outwork delivery note
  // format; Remove Job Type; add table like outwork delivery note that
  // capturers the following, under the description field (Make, Model,
  // Component, Serial) Qty field (will be editable by user before
  // printing, Checked column will fall away on this delivery note; add
  // signature fields like outwork delivery note; move the delivery date
  // field to below the job number." Reworked from the label/value tables
  // above into the same plain stacked-line ".info-block" style
  // printDeliveryNote uses for its supplier block (bold heading line, then
  // plain text lines, no table borders) — the two blocks now sit side by
  // side via the same .two-col wrapper printJobHistory uses. The old
  // "Job type / Make / Model" + "Component" summary lines are gone
  // entirely, replaced by the new items table below (which already covers
  // Make/Model/Component/Serial) — that's what "Remove Job Type" and the
  // new table are, together. Since Qty must stay editable *before*
  // printing, this is the one print view in this file that does NOT
  // auto-print on window.onload (see the other three above) — it opens
  // with an on-screen "Print delivery note" button (.no-print, hidden in
  // the actual printed output) instead, so the person can type a quantity
  // first and print only when ready.
  // 2026-10-06 — user request: "on print delivery note, allow to add
  // additional line items." Print Delivery Note now opens this small editor
  // first: the first line is the machine/component description (as before),
  // more lines can be added, and notes can be typed. The same lines and notes
  // go to the print window and to the saved PDF.
  async function openJobDeliveryNoteDialog() {
    if (!job) return;
    // 2026-10-29, Engineering multi-item jobs: the note lists the items going out on it. The ones that are ready to deliver are
    // ticked; the date is today (each delivery is its own note); printing moves the ready ones on to Delivered.
    const rows = job.jobItems ?? [];
    if (rows.length > 0) {
      // 2026-10-30: an item that is already on a printed delivery note of this job is not offered again (reprint it from the job's
      // Delivery notes list). The register is read fresh each time so a note printed a moment ago counts.
      let onNoteIds: string[] = [];
      try {
        const response = await fetch(`/api/v1/jobs/${job.id}/delivery-notes`, { cache: "no-store" });
        if (response.ok) {
          const body = await response.json();
          onNoteIds = itemIdsOnNotes(Array.isArray(body.items) ? body.items : []);
        }
      } catch {
        /* without the register every item is offered, as before */
      }
      const offered = itemsOfferedForDelivery(rows, onNoteIds);
      const picks = defaultDeliveryPicks(offered);
      const lines = offered.filter((row) => picks.includes(row.id)).map((row) => ({ description: itemDeliveryLine(row, job.jobNumber), quantity: "1", itemId: row.id }));
      setJobDnDraft({ items: lines.length > 0 ? lines : [{ description: "", quantity: "1" }], notes: "", deliveryDate: new Date().toISOString().slice(0, 10), markDelivered: !mechanicFieldsLocked, onNoteIds });
      return;
    }
    const description = [form.machineMake, form.machineModel, form.component, form.componentSerial].filter(Boolean).join(" · ");
    // Engineering records every note in the register, with the date it goes out: the job's delivery date, or today.
    setJobDnDraft({ items: [{ description, quantity: "1" }], notes: "", ...(industryBuild === "ENGINEERING" ? { deliveryDate: form.deliveryDate || new Date().toISOString().slice(0, 10) } : {}) });
  }

  // Ticks / unticks an item on the delivery note: its line is added (in item order, ahead of any typed lines) or taken off.
  function toggleDeliveryItem(row: ItemRow) {
    setJobDnDraft((draft) => {
      if (!draft || !job) return draft;
      const rows = job.jobItems ?? [];
      const picked = new Set(draft.items.map((line) => line.itemId).filter((id): id is string => !!id));
      if (picked.has(row.id)) picked.delete(row.id); else picked.add(row.id);
      const itemLines = rows.filter((r) => picked.has(r.id)).map((r) => ({
        description: draft.items.find((line) => line.itemId === r.id)?.description ?? itemDeliveryLine(r, job.jobNumber),
        quantity: draft.items.find((line) => line.itemId === r.id)?.quantity ?? "1",
        itemId: r.id,
      }));
      const typedLines = draft.items.filter((line) => !line.itemId && (line.description.trim() || line.quantity.trim() !== "1"));
      const lines = [...itemLines, ...typedLines];
      return { ...draft, items: lines.length > 0 ? lines : [{ description: "", quantity: "1" }] };
    });
  }

  // Prints the delivery note, offers to save it (named after its items so one note never replaces another), then - if asked -
  // moves the ready items on it to Delivered. A job without items prints exactly as before.
  // Reprints a delivery note from the register exactly as it was issued (same number, date, lines and notes); nothing new is recorded.
  function reprintDeliveryNote(note: JobDeliveryNoteRow) {
    void printJobDeliveryNote({ items: note.lines, notes: note.notes ?? "", deliveryDate: String(note.deliveryDate).slice(0, 10) }, { number: note.number });
  }

  async function printDeliveryNoteAndMove(draft: NonNullable<typeof jobDnDraft>) {
    const rows = job?.jobItems ?? [];
    const pickedIds = draft.items.map((line) => line.itemId).filter((id): id is string => !!id);
    const suffix = rows.length > 0 ? deliveryNoteSuffix(rows, pickedIds) : undefined;
    const issued: { number?: string } = {};
    const printed = await printJobDeliveryNote(draft, issued);
    await offerToSave(printed, "JOB_DELIVERY_NOTE", () => jobDeliveryNoteSpec(draft, issued.number), suffix);
    if (!printed || !draft.markDelivered || !jobId) return;
    const moving = itemsToMarkDelivered(rows, pickedIds);
    if (moving.length === 0) { setDocumentNotice("Delivery note printed. The items on it were already delivered, so none were moved."); return; }
    if (needsDocumentCheck(industryBuild, DELIVERED_STATUS) && !(await confirm(DOCUMENT_CHECK_CONFIRM))) { setDocumentNotice("Delivery note printed. The items were not moved to delivered."); return; }
    setError("");
    try {
      for (const itemId of moving) {
        const response = await fetch(`/api/v1/jobs/${jobId}/items?itemId=${itemId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: DELIVERED_STATUS }) });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body?.error?.message || "Unable to move the items to delivered.");
      }
      setDocumentNotice(`Delivery note printed. ${moving.length === 1 ? "1 item" : `${moving.length} items`} moved to ${statusLabels.DELIVERED_AWAITING_PAYMENT}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to move the items to delivered.");
    }
    await load(true);
  }

  // 2026-10-29, Engineering delivery note register: `issued` carries the note's register number. Left empty, a new note is recorded
  // first (it gets the next number for the job); with a number already in it (a reprint) nothing new is recorded and the note is
  // printed as it was issued. If recording fails the window is closed and nothing is printed, so every printed note is in the register.
  async function printJobDeliveryNote(draft: { items: Array<{ description: string; quantity: string; itemId?: string }>; notes: string; deliveryDate?: string }, issued?: { number?: string }): Promise<boolean> {
    if (!job) return false;
    const win = window.open("", "_blank");
    if (!win) { setError("Enable pop-ups to print the delivery note."); return false; }
    if (industryBuild === "ENGINEERING" && issued && !issued.number) {
      try {
        const response = await fetch(`/api/v1/jobs/${job.id}/delivery-notes`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            deliveryDate: draft.deliveryDate || form.deliveryDate || null,
            notes: draft.notes || null,
            lines: draft.items.filter((line) => line.description.trim() || line.quantity.trim()).map((line) => ({ description: line.description, quantity: line.quantity, itemId: line.itemId ?? null })),
          }),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body?.error?.message || "Unable to record the delivery note.");
        issued.number = String(body.number);
        setDnRefresh((value) => value + 1);
      } catch (e) {
        win.close();
        setError(e instanceof Error ? e.message : "Unable to record the delivery note.");
        return false;
      }
    }
    const fmt = (value: string) => value ? new Date(value).toLocaleDateString("en-ZA") : "—";
    const jobLabel = job.jobNumber || job.draftNumber || "";
    const logoSrc = companyLogoImgSrc();
    const orgDetails = await fetchCompanyOrgDetails();
    const orgDetailsHtml = orgDetails ? `<div class="org-details">
        <p class="org-name">${escapeHtml(orgDetails.name)}</p>
        ${orgDetails.addressLines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}
        ${orgDetails.registrationNumber ? `<p>Reg: ${escapeHtml(orgDetails.registrationNumber)}</p>` : ""}
        ${orgDetails.vatNumber ? `<p>VAT: ${escapeHtml(orgDetails.vatNumber)}</p>` : ""}
        ${orgDetails.contact ? `<p>${escapeHtml(orgDetails.contact)}</p>` : ""}
        ${orgDetails.email ? `<p>${escapeHtml(orgDetails.email)}</p>` : ""}
      </div>` : "";
    const address = job.customer?.addresses?.[0] as Record<string, unknown> | undefined;
    const customerAddressLines = address
      ? [address.line1, address.line2, address.city, address.province, address.postalCode].filter((v): v is string => Boolean(v && String(v).trim())).map(String)
      : [];
    const contact = (job.customer?.contacts || [])[0] as Record<string, unknown> | undefined;
    // 2026-10-13, user request: "Print delivery note, remove the contact name
    // and email from the print sheet" — only the contact's phone number is kept.
    const contactLine = contact ? String(contact.telephone || contact.mobile || "") : "";
    const commercialLines: string[] = [];
    if (form.quoteNumber) commercialLines.push(`Quote number: ${escapeHtml(form.quoteNumber)}`);
    if (form.salesOrderNumber) commercialLines.push(`Sales order number: ${escapeHtml(form.salesOrderNumber)}`);
    if (form.invoiceNumber) commercialLines.push(`Invoice number: ${escapeHtml(form.invoiceNumber)}`);
    if (form.purchaseOrderNumber) commercialLines.push(`Purchase order number: ${escapeHtml(form.purchaseOrderNumber)}`);
    if (form.deliveryType) commercialLines.push(`Delivery type: ${escapeHtml(form.deliveryType.replaceAll("_", " "))}`);
    // 2026-09-29 — user request: "Description field, make model component
    // serial to be on same line without the field labels." Was one <br />
    // separated line per field, each prefixed with its own label ("Make:
    // X"); now a single line, values only, "·" separated — same separator
    // convention as contactLine above and the Job Kit applicability line
    // elsewhere in this file (kit.machineMake/kit.machineModel/
    // kit.componentType joined the same way).
    const itemRows = draft.items
      .filter((item) => item.description.trim() || item.quantity.trim())
      .map((item) => `<tr><td>${escapeHtml(item.description)}</td><td class="qty-col">${escapeHtml(item.quantity)}</td></tr>`)
      .join("");
    win.document.write(withPoweredBy(`<!doctype html><html><head><title>${escapeHtml(`${jobLabel} - ${documentTitles.JOB_DELIVERY_NOTE}`)}</title><meta charset="utf-8" /><style>
      body{font-family:Arial,Helvetica,sans-serif;padding:32px;color:#111}
      .note-head{display:flex;justify-content:space-between;align-items:flex-start}
      h1{font-size:18px;margin:0 0 12px}
      h2{font-size:13px;margin:22px 0 8px;text-transform:uppercase;letter-spacing:.04em;color:#555}
      .note-right{display:flex;flex-direction:column;align-items:flex-end;gap:4px}
      .logo{max-height:80px;max-width:240px;object-fit:contain;margin-bottom:2px}
      .org-details{text-align:right;margin-bottom:6px}
      .org-details .org-name{font-weight:bold;font-size:13px;color:#111;margin:0 0 2px}
      .org-details p{font-size:11px;color:#444;margin:1px 0}
      .job-number{font-size:16px;font-weight:bold;text-align:right}
      .date-captured{font-size:13px;color:#444;text-align:right}
      .two-col{display:flex;gap:24px;align-items:flex-start;margin-top:14px}
      .two-col > div{flex:1;min-width:0}
      .info-block .block-name{font-weight:bold;font-size:14px;margin:0 0 2px}
      .info-block p{font-size:13px;color:#444;margin:1px 0}
      table{width:100%;border-collapse:collapse;margin-top:24px}
      th,td{border:1px solid #ccc;padding:8px;text-align:left;font-size:13px}
      .qty-col{width:90px;text-align:center}
      .qty-input{width:64px;font-size:13px;border:1px solid #999;padding:3px;text-align:center}
      .description-input{width:100%;font-size:13px;border:1px solid #999;padding:3px;box-sizing:border-box;font-family:inherit}
      .notes-block{margin-top:18px}
      .notes-static{width:100%;min-height:70px;font-size:13px;border:1px solid #999;padding:6px;box-sizing:border-box;white-space:pre-wrap}
      .sign-blocks{display:flex;gap:40px;margin-top:36px}
      .sign-block{flex:1}
      .sign-block h2{font-size:13px;margin:0 0 18px}
      .sign-block .field{font-size:13px;margin-top:22px;border-bottom:1px solid #111;padding-bottom:4px}
      .no-print-bar{display:flex;justify-content:space-between;align-items:center;background:#f6f6f6;border:1px solid #ddd;border-radius:6px;padding:10px 14px;margin-bottom:20px;font-size:13px;color:#444}
      .print-btn{background:#155fca;color:#fff;border:none;border-radius:5px;padding:8px 16px;font-size:13px;cursor:pointer}
      @media print{.no-print{display:none}}
    </style></head><body>
      <div class="no-print-bar no-print">
        <span>Check the delivery note, then print.</span>
        <button type="button" class="print-btn" onclick="window.print()">Print delivery note</button>
      </div>
      <div class="note-head">
        <h1>${escapeHtml(documentTitles.JOB_DELIVERY_NOTE)}</h1>
        <div class="note-right">
          <img class="logo" src="${logoSrc}" alt="" onerror="this.style.display='none'" />
          ${orgDetailsHtml}
          <div class="job-number">Job ${escapeHtml(String(jobLabel))}</div>
          ${issued?.number ? `<div class="date-captured">Delivery note ${escapeHtml(issued.number)}</div>` : ""}
          <div class="date-captured">Delivery date: ${fmt(draft.deliveryDate ?? form.deliveryDate)}</div>
        </div>
      </div>
      <div class="two-col">
        <div class="info-block">
          <h2>Customer details</h2>
          <p class="block-name">${escapeHtml(String(job.customer?.name || "—"))}</p>
          ${job.customer?.tradingName ? `<p>${escapeHtml(String(job.customer.tradingName))}</p>` : ""}
          ${customerAddressLines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}
          ${contactLine ? `<p>${escapeHtml(contactLine)}</p>` : ""}
        </div>
        <div class="info-block">
          <h2>Commercial &amp; logistics</h2>
          ${commercialLines.length > 0 ? commercialLines.map((l) => `<p>${l}</p>`).join("") : "<p>—</p>"}
        </div>
      </div>
      <table><thead><tr><th>Description</th><th class="qty-col">Qty</th></tr></thead><tbody>
        ${itemRows}
      </tbody></table>
      <div class="notes-block">
        <h2>Notes</h2>
        <div class="notes-static">${escapeHtml(draft.notes)}</div>
      </div>
      <div class="sign-blocks">
        <div class="sign-block">
          <h2>Dispatched by</h2>
          <div class="field">Name</div>
          <div class="field">Signature</div>
          <div class="field">Date</div>
        </div>
        <div class="sign-block">
          <h2>Received by</h2>
          <div class="field">Name</div>
          <div class="field">Signature</div>
          <div class="field">Date</div>
        </div>
      </div>
    </body></html>`));
    win.document.close();
    win.focus();
    return true;
  }

  // RFQ (request for quote) — see schema.prisma's JobRfqRequest comment for
  // scope: no email is sent, prices are entered by hand from what the
  // supplier came back with (phone, email, PDF — however it arrived).
  function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const comma = result.indexOf(",");
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(reader.error || new Error("Unable to read file."));
      reader.readAsDataURL(file);
    });
  }

  async function requestRfq() {
    if (!jobId || !rfqSupplierId) return;
    const attachment = rfqAttachmentFile
      ? { attachmentFileName: rfqAttachmentFile.name, attachmentMimeType: rfqAttachmentFile.type || "application/octet-stream", attachmentContentBase64: await fileToBase64(rfqAttachmentFile) }
      : {};
    await postAction(`/api/v1/jobs/${jobId}/rfq`, { supplierId: rfqSupplierId, sendEmail: rfqSendEmail, ...attachment });
    setRfqSupplierId(""); setRfqSupplierQuery(""); setRfqSupplierOptions([]); setRfqSupplierPickerOpen(false); setRfqSendEmail(true);
    // The attachment is deliberately kept: the same file usually goes to every supplier. Remove it with the Remove button.
  }

  // Inline "create a new supplier" from the RFQ panel — added 2026-09-09
  // (user request: "No inline 'create new supplier' from the RFQ panel").
  async function addNewSupplierAndRequestRfq() {
    if (!jobId || !rfqNewSupplierName.trim()) return;
    const attachment = rfqAttachmentFile
      ? { attachmentFileName: rfqAttachmentFile.name, attachmentMimeType: rfqAttachmentFile.type || "application/octet-stream", attachmentContentBase64: await fileToBase64(rfqAttachmentFile) }
      : {};
    await postAction(`/api/v1/jobs/${jobId}/rfq/new-supplier`, { supplierName: rfqNewSupplierName.trim(), supplierEmail: rfqNewSupplierEmail.trim() || null, sendEmail: rfqNewSupplierSendEmail, ...attachment });
    setRfqNewSupplierName(""); setRfqNewSupplierEmail(""); setRfqNewSupplierSendEmail(true); setShowRfqNewSupplierForm(false);
  }

  // Retries (or sends for the first time) the RFQ email for a request that
  // came back FAILED or was added as SKIPPED — added 2026-09-09 alongside
  // real email sending.
  async function resendRfq(rfqRequestId: string) {
    if (!jobId) return;
    const supplierName = job?.rfqRequests.find((r) => String(r.id) === rfqRequestId)?.supplier.name || "the supplier";
    setRfqResendId(rfqRequestId); setError(""); setRfqResendResult(null);
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/rfq/${rfqRequestId}/resend`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to resend the email.");
      const sent = b.status === "SENT";
      setRfqResendResult({ ok: sent, message: sent ? `Email sent to ${supplierName}.` : `Could not send to ${supplierName} — ${b.lastSendError || "see the error below."}` });
      await load(true);
    } catch (e) {
      setRfqResendResult({ ok: false, message: e instanceof Error ? e.message : "Unable to resend the email." });
    } finally {
      setRfqResendId("");
    }
  }

  async function removeRfq(rfqRequestId: string) {
    if (!jobId) return;
    if (!(await confirm({ message: "Remove this quote request?", tone: "danger", confirmLabel: "Remove" }))) return;
    await deleteAction(`/api/v1/jobs/${jobId}/rfq/${rfqRequestId}`, {});
  }

  // 2026-09-29 — see the QuoteDraftLine state block above: this whole
  // group replaces the old openRecordQuote/cancelRecordQuote/
  // analyzeRfqQuoteFile/saveRfqQuote quartet, which all operated on a
  // single "currently being edited" supplier at a time. These operate on
  // every requested supplier's own entry in the Compare quotes dialog at
  // once, keyed by rfqRequestId throughout.
  function openQuoteCompare() {
    const drafts: Record<string, Record<string, QuoteDraftLine>> = {};
    const notes: Record<string, string> = {};
    for (const request of job?.rfqRequests || []) {
      const requestId = String(request.id);
      const lineDrafts: Record<string, QuoteDraftLine> = {};
      for (const line of job?.partLines || []) {
        const existing = request.quote?.lines.find((l) => l.partLineId === String(line.id));
        lineDrafts[String(line.id)] = {
          unitPrice: existing?.unitPrice != null ? String(existing.unitPrice) : "",
          available: existing?.available !== false,
          notes: existing?.notes ? String(existing.notes) : "",
          leadTime: existing?.leadTime ? String(existing.leadTime) : "",
        };
      }
      drafts[requestId] = lineDrafts;
      notes[requestId] = request.quote?.notes || "";
    }
    setQuoteDrafts(drafts);
    setQuoteNotesByRequest(notes);
    setQuoteFiles({});
    setQuoteGuessCounts({});
    setQuoteNaCounts({});
    setQuoteImportNotes({});
    setQuoteAnalyzingId("");
    setError("");
    setShowRfqPopup(false);
    setShowQuoteComparePopup(true);
  }

  function closeQuoteCompare() {
    setShowQuoteComparePopup(false);
    setQuoteDrafts({});
    setQuoteNotesByRequest({});
    setQuoteFiles({});
    setQuoteGuessCounts({});
    setQuoteNaCounts({});
    setQuoteImportNotes({});
    setQuoteAnalyzingId("");
    setShowSavedQuotesCompare(false);
    setQuoteCompareMaximized(false);
  }

  function updateQuoteDraftLine(rfqRequestId: string, partLineId: string, patch: Partial<QuoteDraftLine>) {
    setQuoteDrafts((current) => {
      const requestDrafts = current[rfqRequestId] || {};
      const existing = requestDrafts[partLineId] || { unitPrice: "", available: true, notes: "", leadTime: "" };
      return { ...current, [rfqRequestId]: { ...requestDrafts, [partLineId]: { ...existing, ...patch } } };
    });
  }

  // 2026-10-29, user request: "add a way to select all N/A if supplier did not quote". Marks every line that has no price typed
  // as N/A (lines already priced are kept); with notAvailable false it takes N/A off every line again. Saving is still per supplier.
  function markAllQuoteLinesNa(rfqRequestId: string, notAvailable: boolean) {
    const lineIds = (job?.partLines || []).map((line) => String(line.id));
    setQuoteDrafts((current) => {
      const requestDrafts = { ...(current[rfqRequestId] || {}) };
      for (const id of lineIds) {
        const existing = requestDrafts[id] || { unitPrice: "", available: true, notes: "", leadTime: "" };
        if (notAvailable) {
          if (existing.available && existing.unitPrice.trim() === "") requestDrafts[id] = { ...existing, available: false };
        } else if (!existing.available) {
          requestDrafts[id] = { ...existing, available: true };
        }
      }
      return { ...current, [rfqRequestId]: requestDrafts };
    });
  }

  // Best-effort price extraction — added 2026-09-09 (user request: "Prices
  // are typed in by hand, not extracted from uploaded files"). Runs as
  // soon as a file is attached (uploading it to recordRfqQuote, which both
  // stores it and returns guesses — see rfq/quote-extraction.ts) so the
  // person can see and correct the guesses in the price table *before*
  // clicking Save — nothing is treated as a real price until then. Only
  // fills in lines that are still blank; it never overwrites a price
  // someone already typed. Now scoped per supplier column (rfqRequestId)
  // so importing one supplier's file never disturbs another's in-progress
  // entry sitting right next to it.
  // replaceExisting (2026-10-12, user request: "override a previously uploaded
  // quote on that supplier if already imported"): this supplier already has a
  // quote file, so its column is cleared first and the new file's prices
  // replace whatever was there instead of only filling blanks. The server
  // swaps the stored file and the copy kept in Attachments.
  async function analyzeQuoteFileForRequest(rfqRequestId: string, file: File, replaceExisting = false) {
    if (!jobId) return;
    setQuoteAnalyzingId(rfqRequestId); setError("");
    try {
      const contentBase64 = await fileToBase64(file);
      const r = await fetch(`/api/v1/jobs/${jobId}/rfq/${rfqRequestId}/quote`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fileName: file.name, mimeType: file.type || "application/octet-stream", contentBase64, notes: (quoteNotesByRequest[rfqRequestId] || "").trim() || null }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to analyze the quote file.");
      const guesses = (b.guesses || {}) as Record<string, number>;
      // The lead time read from the same quote row as each price (keyed by part line), shown as Availability.
      const leadTimes = (b.leadTimes || {}) as Record<string, string>;
      let applied = 0;
      let markedNa = 0;
      // 2026-10-09, user request: "if a supplier only quotes on certain items,
      // the other items not quoted on should automatically select the N/A
      // checkbox". Once the file yielded at least one price, every part line it
      // had no price for (and that has no price typed in already) is ticked
      // N/A for this supplier. If nothing at all could be read from the file
      // (e.g. a scanned image) nothing is ticked, so a failed read never marks
      // the whole list as unavailable. The person can still untick any of them
      // before saving.
      const foundPrices = Object.keys(guesses).length > 0;
      setQuoteDrafts((current) => {
        applied = 0; markedNa = 0; // reset: React may run this updater twice
        const requestDrafts = { ...(current[rfqRequestId] || {}) };
        if (replaceExisting) {
          for (const line of job?.partLines || []) {
            const partLineId = String(line.id);
            requestDrafts[partLineId] = { ...(requestDrafts[partLineId] || { notes: "" }), unitPrice: "", available: true, leadTime: "" };
          }
        }
        for (const [partLineId, price] of Object.entries(guesses)) {
          const existing = requestDrafts[partLineId];
          if (existing && !existing.unitPrice) { requestDrafts[partLineId] = { ...existing, unitPrice: String(price), available: true, leadTime: existing.leadTime || leadTimes[partLineId] || "" }; applied += 1; }
        }
        if (foundPrices) {
          for (const line of job?.partLines || []) {
            const partLineId = String(line.id);
            if (guesses[partLineId] !== undefined) continue;
            const existing = requestDrafts[partLineId] || { unitPrice: "", available: true, notes: "", leadTime: "" };
            if (existing.unitPrice || !existing.available) continue;
            requestDrafts[partLineId] = { ...existing, available: false };
            markedNa += 1;
          }
        }
        return { ...current, [rfqRequestId]: requestDrafts };
      });
      setQuoteGuessCounts((current) => ({ ...current, [rfqRequestId]: applied }));
      setQuoteNaCounts((current) => ({ ...current, [rfqRequestId]: markedNa }));
      // 2026-10-12, user report: "when importing quote from supplier, table
      // doesn't mark N/A for missed quotes". When the file gave no readable
      // prices nothing is ticked (see above) — that used to be silent, which
      // looked like the feature not working. Say so, and say what Save does.
      setQuoteImportNotes((current) => ({
        ...current,
        [rfqRequestId]: foundPrices
          ? `Read ${Object.keys(guesses).length} price${Object.keys(guesses).length === 1 ? "" : "s"}${Object.keys(leadTimes).length > 0 ? ` and ${Object.keys(leadTimes).length} availability note${Object.keys(leadTimes).length === 1 ? "" : "s"}` : ""}${applied !== Object.keys(guesses).length ? ` (${applied} filled in, the rest were already typed)` : ""}; ${markedNa} item${markedNa === 1 ? "" : "s"} not quoted set to N/A — review below.`
          : "No prices could be read from this file, so nothing was set to N/A. Type the prices in, then Save — any item left without a price is set to N/A.",
      }));
      // The file is now stored on the quote and copied into the job's
      // Attachments — refresh so both show up straight away.
      await load(true);
    } catch (e) {
      // Extraction is best-effort — a failure here just means no guesses;
      // the file is still attached and priced by hand at Save time.
      setError(e instanceof Error ? e.message : "Unable to analyze the quote file.");
    } finally {
      setQuoteAnalyzingId("");
    }
  }

  async function saveQuoteForRequest(rfqRequestId: string): Promise<boolean> {
    if (!jobId) return false;
    setQuoteSavingId(rfqRequestId); setError("");
    try {
      const file = quoteFiles[rfqRequestId] || null;
      let filePayload: Record<string, unknown> = {};
      if (file) {
        filePayload = { fileName: file.name, mimeType: file.type || "application/octet-stream", contentBase64: await fileToBase64(file) };
      }
      let r = await fetch(`/api/v1/jobs/${jobId}/rfq/${rfqRequestId}/quote`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...filePayload, notes: (quoteNotesByRequest[rfqRequestId] || "").trim() || null }),
      });
      let b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to record quote.");

      const requestDrafts = quoteDrafts[rfqRequestId] || {};
      // 2026-10-12, user report: "clicking save also doesn't mark unquoted
      // items N/A". Once at least one price is entered for this supplier, every
      // item left without a price is saved as N/A (not quoted). A save with no
      // prices at all (e.g. only a file or a note) leaves the items alone, so
      // saving early never marks a whole list as unavailable.
      const anyPriced = Object.values(requestDrafts).some((d) => d.available && d.unitPrice !== "" && Number.isFinite(Number(d.unitPrice)));
      const naIds = new Set<string>();
      const lines = Object.entries(requestDrafts).map(([partLineId, draft]) => {
        const unquoted = anyPriced && draft.available && draft.unitPrice === "";
        if (unquoted) naIds.add(partLineId);
        const available = unquoted ? false : draft.available;
        return {
          partLineId,
          unitPrice: available && draft.unitPrice ? Number(draft.unitPrice) : null,
          available,
          notes: draft.notes.trim() || null,
          leadTime: available ? draft.leadTime.trim() || null : null,
        };
      });
      if (lines.length > 0) {
        r = await fetch(`/api/v1/jobs/${jobId}/rfq/${rfqRequestId}/quote/lines`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lines }),
        });
        b = await r.json();
        if (!r.ok) throw new Error(b.error?.message || "Unable to save prices.");
      }
      setQuoteFiles((current) => ({ ...current, [rfqRequestId]: null }));
      if (naIds.size > 0) {
        // Show the N/A ticks in the open table right away.
        setQuoteDrafts((current) => {
          const next = { ...(current[rfqRequestId] || {}) };
          for (const id of naIds) if (next[id]) next[id] = { ...next[id], available: false };
          return { ...current, [rfqRequestId]: next };
        });
      }
      await load(true);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to record quote.");
      return false;
    } finally {
      setQuoteSavingId("");
    }
  }

  // True when this supplier's column in the Compare quotes grid differs from
  // what is saved (or has a file waiting to be imported) — OK saves only
  // these, so pressing OK with nothing typed doesn't create empty quotes.
  function quoteDraftDirty(request: JobDetail["rfqRequests"][number]): boolean {
    const id = String(request.id);
    if (quoteFiles[id]) return true;
    if ((quoteNotesByRequest[id] || "").trim() !== String(request.quote?.notes || "").trim()) return true;
    for (const line of job?.partLines || []) {
      const draft = quoteDrafts[id]?.[String(line.id)];
      if (!draft) continue;
      const existing = request.quote?.lines.find((l) => l.partLineId === String(line.id));
      const existingPrice = existing && existing.unitPrice != null && existing.unitPrice !== "" ? Number(existing.unitPrice) : null;
      const draftPrice = draft.available && draft.unitPrice !== "" ? Number(draft.unitPrice) : null;
      if (draft.available !== (existing?.available !== false)) return true;
      if (draftPrice !== existingPrice) return true;
      if (draft.notes.trim() !== String(existing?.notes || "").trim()) return true;
      if (draft.available && draft.leadTime.trim() !== String(existing?.leadTime || "").trim()) return true;
    }
    return false;
  }

  // OK on the Compare quotes dialog: save every supplier column that has
  // unsaved changes, then close. Stops (dialog stays open, error shown) if
  // any save fails.
  async function saveAllQuotesAndClose() {
    const dirty = (job?.rfqRequests || []).filter((r) => quoteDraftDirty(r));
    setSavingAllQuotes(true);
    try {
      for (const request of dirty) {
        const ok = await saveQuoteForRequest(String(request.id));
        if (!ok) return;
      }
      closeQuoteCompare();
    } finally {
      setSavingAllQuotes(false);
    }
  }

  function closeSavedQuotes() {
    setPendingPreferred({});
    setShowSavedQuotesCompare(false);
  }

  // OK on the Saved quotes dialog: write the staged star picks. The
  // preferred endpoint toggles, so a pick is sent as one call on the chosen
  // quote line, and a clear as one call on the line that is currently
  // preferred; lines already in the wanted state are skipped.
  async function applyPendingPreferred() {
    if (!jobId) return;
    const entries = Object.entries(pendingPreferred);
    if (entries.length === 0) { closeSavedQuotes(); return; }
    setApplyingPreferred(true); setError("");
    try {
      const stockNotes: string[] = [];
      for (const [partLineId, desired] of entries) {
        let current: string | null = null;
        for (const request of job?.rfqRequests || []) {
          if (request.quote?.lines.some((l) => l.partLineId === partLineId && l.preferred)) current = String(request.quote.id);
        }
        if (desired === current) continue;
        const target = desired ?? current;
        if (!target) continue;
        const r = await fetch(`/api/v1/jobs/${jobId}/rfq/preferred`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ partLineId, rfqQuoteId: target }) });
        const b = await r.json();
        if (!r.ok) throw new Error(b.error?.message || "Unable to save the preferred prices.");
        // Picking a supplier checks stock first (see setPreferredQuoteLine):
        // tell the person when a part was left off the order or only partly
        // ordered because stock covers it.
        const partNumber = job?.partLines.find((l) => String(l.id) === partLineId)?.partNumber;
        if (b.preferred && !b.supplierFilled && desired) stockNotes.push(`${text(partNumber)}: fully covered by stock, so the supplier was not added to the order.`);
        else if (b.preferred && b.supplierFilled && Number(b.coveredByStock) > 0) stockNotes.push(`${text(partNumber)}: ${b.coveredByStock} on stock, the rest ordered from the supplier.`);
      }
      await load(true);
      if (stockNotes.length > 0) setDocumentNotice(stockNotes.join(" "));
      closeSavedQuotes();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save the preferred prices.");
    } finally {
      setApplyingPreferred(false);
    }
  }

  // Live (unsaved) total for one supplier's column while filling in the
  // Compare quotes grid — mirrors rfqQuoteTotal below but reads local
  // draft state instead of the server-saved quote, so the figure updates
  // as you type, before Save is clicked.
  function draftQuoteTotal(rfqRequestId: string): number {
    const requestDrafts = quoteDrafts[rfqRequestId] || {};
    let total = 0;
    for (const line of job?.partLines || []) {
      const draft = requestDrafts[String(line.id)];
      if (!draft || !draft.available || !draft.unitPrice) continue;
      const price = Number(draft.unitPrice);
      if (Number.isNaN(price)) continue;
      const qty = Number(line.quantity ?? 0);
      total += price * (Number.isNaN(qty) ? 0 : qty);
    }
    return total;
  }

  async function viewQuoteFile(rfqRequestId: string) {
    if (!jobId) return;
    setSaving(true); setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/rfq/${rfqRequestId}/quote/file`, { cache: "no-store" });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "No quote file on record.");
      if (!openFileInNewTab(b.mimeType, b.contentBase64)) setError("Enable pop-ups to view the quote file.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to open quote file.");
    } finally {
      setSaving(false);
    }
  }

  // Views the OUTBOUND attachment sent with an RFQ (a drawing/spec sheet),
  // not the supplier's quote file — see viewQuoteFile above for that. Added
  // 2026-09-14.
  async function viewRfqAttachment(rfqRequestId: string) {
    if (!jobId) return;
    setSaving(true); setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/rfq?rfqId=${rfqRequestId}`, { cache: "no-store" });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "No attachment on record.");
      if (!openFileInNewTab(b.mimeType, b.contentBase64)) setError("Enable pop-ups to view the attachment.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to open attachment.");
    } finally {
      setSaving(false);
    }
  }

  // Parts follow-up — added 2026-09-09 (user request: "ModApp's separate
  // 'Parts follow-up' chase-email feature wasn't built"). One bulk action:
  // email every supplier with outstanding ordered parts on this job.
  // 2026-09-16 — accepts an optional supplierId so the per-supplier
  // breakdown below (partsFollowupGroups) can offer a "Follow up" button
  // for just one supplier, not only "send to everyone".
  async function sendPartsFollowup(supplierId?: string) {
    if (!jobId) return;
    // 2026-10-27, user request: "if mails are not setup, give error
    // confirmation when clicking follow up button". Said straight away (the
    // server refuses too). 2026-10-29, user request: that message, and the
    // result of every follow-up, now opens in a small window instead of a line
    // of small text - success, partly sent, not sent, or an error.
    if (job?.emailConfigured === false) {
      setFollowupDialog(followupErrorOutcome(EMAIL_NOT_SET_UP_MESSAGE, EMAIL_NOT_SET_UP_DETAIL));
      return;
    }
    setSaving(true); setError(""); setFollowupDialog(null);
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/parts-followup`, {
        method: "POST",
        ...(supplierId ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ supplierId }) } : {}),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to send follow-up.");
      setFollowupDialog(followupOutcome({ sent: b.sent || [], skipped: b.skipped || [] }));
      await load(true);
    } catch (e) {
      setFollowupDialog(followupErrorOutcome(e instanceof Error ? e.message : "Unable to send follow-up."));
    } finally {
      setSaving(false);
    }
  }

  // Per-supplier breakdown of outstanding ordered parts, computed straight
  // from job.partLines (already loaded for the Parts list table below) —
  // 2026-09-16 user request: "Parts Follow up still does not show suppliers
  // that have outstanding parts, like ModApp." Mirrors ModApp's
  // PartsFollowUpButton.tsx grouping (by orderedFromSupplier, one card per
  // supplier, an "Unknown" bucket for lines with no supplier assigned yet,
  // and an overdue flag once a line has sat on order for a week or more) so
  // the same list is visible here before anything is sent, not just in the
  // sent/skipped result after the fact.
  const partsFollowupGroups = useMemo(() => {
    const groups = new Map<string, { supplierId: string; supplierName: string; count: number; overdueDays: number }>();
    for (const line of job?.partLines ?? []) {
      const status = String(line.status ?? "");
      if (!["PENDING", "ON_ORDER", "PARTIALLY_RECEIVED", "IN_STOCK", "PICKED"].includes(status)) continue;
      // 2026-10-05 — a line that is partly from stock (IN_STOCK / PICKED) is
      // only chased when it also has something ordered, and only for the
      // units meant to come from the supplier (see partLineQuantities).
      if ((status === "IN_STOCK" || status === "PICKED") && !line.orderNumber && !line.orderedFromSupplier) continue;
      const outstanding = partLineQuantities({ quantity: line.quantity, orderedQuantity: line.orderedQuantity, orderNumber: line.orderNumber, hasSupplier: Boolean(line.orderedFromSupplier), receivedQuantity: line.receivedQuantity, stockIssuedQuantity: line.stockIssuedQuantity }).supplierOutstanding;
      if (!(outstanding > 0)) continue;
      const supplier = line.orderedFromSupplier as (Row & { name?: string | null }) | undefined;
      const supplierId = supplier?.id ? String(supplier.id) : "unknown";
      const supplierName = supplier?.name ? String(supplier.name) : "Unknown";
      const entry = groups.get(supplierId) ?? { supplierId, supplierName, count: 0, overdueDays: 0 };
      entry.count += 1;
      const orderedAt = line.orderedAt ? new Date(String(line.orderedAt)) : null;
      if (orderedAt && !Number.isNaN(orderedAt.getTime())) {
        const days = Math.floor((Date.now() - orderedAt.getTime()) / (24 * 60 * 60 * 1000));
        if (days > entry.overdueDays) entry.overdueDays = days;
      }
      groups.set(supplierId, entry);
    }
    const named = Array.from(groups.values()).filter((g) => g.supplierId !== "unknown").sort((a, b) => a.supplierName.localeCompare(b.supplierName));
    const unknown = groups.get("unknown");
    return unknown ? [...named, unknown] : named;
  }, [job?.partLines]);

  // CSV export of the quote comparison table — Blob + BOM, mirrors
  // ModApp's QuoteComparisonSection handleExportCsv().
  // 2026-09-29 — user request: "Compare prices dialog does not show qty
  // column and exporting to csv does not either (add the qty column),
  // allow a user to select csv export or excel export." Shared by both
  // exporters below (and mirrors the dialog table's own columns — see the
  // quote-comparison-table JSX) so the on-screen table, the CSV, and the
  // Excel file can never drift out of sync with each other.
  // 2026-10-27, user request: "when preferred supplier selected, when
  // exporting, highlight the selected supplier in the table as well". The
  // export uses the same effective choice as the Compare Prices dialog: a
  // staged pick (pendingPreferred) wins over the saved one. Row building lives
  // in lib/jobs/quote-comparison-export.ts; Excel gets the gold fill on the
  // preferred supplier's cells, and both files a "Preferred supplier" column.
  function buildQuoteComparisonExport(job: JobDetail) {
    const quotedRequests = job.rfqRequests.filter((r) => r.quote);
    const quotes: ExportQuote[] = quotedRequests.map((r) => ({
      quoteId: String(r.quote!.id),
      supplierName: text(r.supplier.name),
      lines: Object.fromEntries(
        r.quote!.lines.map((l) => [String(l.partLineId), { unitPrice: l.unitPrice == null || l.unitPrice === "" ? null : (l.unitPrice as string | number), available: l.available === false ? false : true, leadTime: text(l.leadTime) }]),
      ),
    }));
    const pickedQuoteIdByLine: Record<string, string | null> = {};
    for (const line of job.partLines) {
      const lineId = String(line.id);
      if (Object.prototype.hasOwnProperty.call(pendingPreferred, lineId)) {
        pickedQuoteIdByLine[lineId] = pendingPreferred[lineId];
        continue;
      }
      const saved = quotedRequests.find((r) => r.quote!.lines.some((l) => String(l.partLineId) === lineId && l.preferred));
      pickedQuoteIdByLine[lineId] = saved ? String(saved.quote!.id) : null;
    }
    const parts = job.partLines.map((line) => {
      const qty = Number(line.quantity ?? 0);
      return { id: String(line.id), partNumber: text(line.partNumber), description: text(line.description), quantity: Number.isFinite(qty) ? qty : 0, quantityText: decimalText(line.quantity) };
    });
    return { quotedRequests, ...buildQuoteComparisonRows({ quotes, parts, pickedQuoteIdByLine }) };
  }

  function exportQuoteComparisonCsv() {
    if (!job) return;
    const { quotedRequests, header, csvRows } = buildQuoteComparisonExport(job);
    if (quotedRequests.length === 0 || job.partLines.length === 0) return;
    downloadCsv(`quote-comparison-${job.jobNumber || job.draftNumber}.csv`, [header, ...csvRows]);
  }

  // Excel export - same rows as the CSV above, written with the small
  // built-in writer (lib/files/xlsx-lite.ts) because it can colour cells,
  // which the SheetJS community build cannot.
  function exportQuoteComparisonExcel() {
    if (!job) return;
    const { quotedRequests, header, xlsxRows, anyPreferred } = buildQuoteComparisonExport(job);
    if (quotedRequests.length === 0 || job.partLines.length === 0) return;
    const rows: XlsxCell[][] = [header.map((h) => ({ v: h, header: true })), ...xlsxRows];
    if (anyPreferred) rows.push([], [{ v: "Highlighted cells are the preferred supplier for that line.", bold: true }]);
    const bytes = buildXlsx({ name: "Quote comparison", rows, widths: quoteComparisonWidths(quotedRequests.length), freezeHeader: true });
    const blob = new Blob([bytes as unknown as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `quote-comparison-${job.jobNumber || job.draftNumber}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function applyJobKit() {
    if (!jobId || !jobKitId) return;
    setSaving(true);
    setError("");
    try {
      const r = await fetch(`/api/v1/jobs/${jobId}/apply-kit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kitId: jobKitId }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to apply job kit.");
      setJobKitId("");
      setJobKitQuery("");
      setJobKitOptions([]);
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to apply job kit.");
    } finally {
      setSaving(false);
    }
  }

  async function patchAction(path: string, payload: Record<string, unknown>) {
    setSaving(true); setError("");
    try {
      const r = await fetch(path, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Action failed.");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteAction(path: string, payload: Record<string, unknown>) {
    setSaving(true); setError("");
    try {
      const r = await fetch(path, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Action failed.");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setSaving(false);
    }
  }

  // Fetch-on-click PEX cycle history — mirrors ModApp's PexUnitHistoryButton,
  // but renders Apollo's own JobActivity.description directly (no
  // field/oldValue/newValue mapping needed; see pex/service.ts's
  // getPexRecordHistory).
  async function openPexHistory(pexId: string) {
    setPexHistoryLoading(true);
    try {
      const r = await fetch(`/api/v1/pex/${pexId}/history`, { cache: "no-store" });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error?.message || "Unable to load PEX history.");
      setPexHistory(b);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load PEX history.");
    } finally {
      setPexHistoryLoading(false);
    }
  }

  if (loading) return <div className="table-state"><Loader2 className="spin" size={20} /> Loading job…</div>;

  // 2026-10-01 — Machine/component details, Commercial & logistics and
  // Job details are kept as their own variables (rather than written
  // inline in jobFormSections below) because their relative order has
  // already changed twice today, mechanic-view-only then back to the
  // original Machine -> Job details -> Commercial order for everyone —
  // reordering three JSX blocks beats re-copying three blocks' worth of
  // (identical) field markup. The only layout difference left for a
  // Mechanic is Notes claiming the full row above instead of sharing one
  // (see Notes' own `full-row` comment).
  // 2026-10-06 — Field service jobs hide the fields that only make sense for a
  // workshop job (component part number, ETAs, mechanics, delivery logistics...).
  // Keyed off the form (not the saved job) so the create form follows the Job type
  // dropdown straight away.
  // 2026-11-25, "multiple jobs within a job": on a job with inside jobs the screen follows the job that is selected (a field job gets the
  // field layout, a repair the workshop one); with none selected it follows the job's own type (= item 1's).
  const insideRows = job?.jobItems ?? [];
  const insideSelected = insideRows.find((row) => row.id === normalizeItemFilter(itemFilter, insideRows.map((r) => r.id))) ?? null;
  // The saved layout (what the screen is built for) and the form's own type (follows the Job type box straight away, as before).
  const savedLayoutType = mode === "detail" && job ? (insideSelected ? itemEffectiveType(insideSelected.type, String(job.type)) : String(job.type)) : form.type;
  const formLayoutType = mode === "detail" && insideSelected && job ? itemEffectiveType(insideSelected.type, String(job.type)) : form.type;
  // New Job: a field job anywhere in the list means the site details are needed too.
  const createHasFieldJob = mode === "create" && itemsBuildOn() && newItems.some((draft, index) => (index === 0 ? form.type : draft.type || form.type) === "FIELD_SERVICE");
  const isFieldForm = formLayoutType === "FIELD_SERVICE";
  const showSiteFields = isFieldForm || createHasFieldJob;

  // 2026-10-26, user request: field service jobs lay the machine / component fields out as two rows -
  // row 1: Machine make, Machine model, Machine serial, Plant number, Machine hours; row 2: Component, Component model, Component serial.
  // (.field-machine-row-5 / -3 in globals.css; they drop to fewer columns on narrow screens.) Used by the field-service "Work requested"
  // card and by the new-job form while the job type is Field service. The make input still adds a new make to the manufacturers list
  // when you leave it.
  const fieldMachineFields = (
    <div className="field-machine-rows">
      <div className="field-machine-row field-machine-row-5">
        <label className="party-selector" onBlur={closeDropdownUnlessWithin(() => { setShowMachineMakeOptions(false); void commitMachineMake(); })}>
          <span>Machine make</span>
          <div><Search size={14} /><input value={form.machineMake} onChange={(e) => { updateField("machineMake", e.target.value); setShowMachineMakeOptions(true); }} onFocus={() => setShowMachineMakeOptions(true)} placeholder="Search or type new" /></div>
          {showMachineMakeOptions && machineMakeOptions.length > 0 && (
            <div className="selector-results">
              {machineMakeOptions.map((m) => <button key={m.id} type="button" onClick={() => { updateField("machineMake", m.name); setShowMachineMakeOptions(false); }}><strong>{m.name}</strong></button>)}
            </div>
          )}
        </label>
        <label><span>Machine model</span><input value={form.machineModel} onChange={(e) => updateField("machineModel", e.target.value)} /></label>
        <label><span>Machine serial</span><input value={form.machineSerial} onChange={(e) => updateField("machineSerial", e.target.value)} /></label>
        <label><span>Plant number</span><input value={form.plantNumber} onChange={(e) => updateField("plantNumber", e.target.value)} /></label>
        <label><span>Machine hours</span><input type="number" min="0" step="0.01" value={form.machineHours} onChange={(e) => updateField("machineHours", e.target.value)} /></label>
      </div>
      <div className="field-machine-row field-machine-row-3">
        <label><span>Component</span><input value={form.component} onChange={(e) => updateField("component", e.target.value)} /></label>
        <label><span>Component model</span><input value={form.componentModel} onChange={(e) => updateField("componentModel", e.target.value)} /></label>
        <label><span>Component serial</span><input value={form.componentSerial} onChange={(e) => updateField("componentSerial", e.target.value)} /></label>
      </div>
    </div>
  );

  // 2026-10-26, user report: on a new Field service job the five machine fields were squeezed into one quarter of the screen. Field
  // service uses a double-width Machine card and a double-width Job details card on the first row (Commercial & logistics below).
  const machineSection = (
    <section className={isFieldForm ? "detail-panel wide-panel" : "detail-panel"}>
      <header><div><h2>Machine / component details</h2></div></header>
      {/* 2026-10-01 — locked (not hidden) for mechanicFieldsLocked:
          per the user's choice, only Notes/Parts List/Outwork remain
          editable for a Mechanic — see the hook comment above. */}
      <fieldset disabled={mechanicFieldsLocked} className="unstyled-fieldset">
      <div className="drawer-fields">
        {isFieldForm ? fieldMachineFields : (<>
        <label className="party-selector" onBlur={closeDropdownUnlessWithin(() => { setShowMachineMakeOptions(false); void commitMachineMake(); })}>
          <span>Machine make</span>
          <div><Search size={14} /><input value={form.machineMake} onChange={(e) => { updateField("machineMake", e.target.value); setShowMachineMakeOptions(true); }} onFocus={() => setShowMachineMakeOptions(true)} placeholder="Search manufacturers or type a new one" /></div>
          {showMachineMakeOptions && machineMakeOptions.length > 0 && (
            <div className="selector-results">
              {machineMakeOptions.map((m) => <button key={m.id} type="button" onClick={() => { updateField("machineMake", m.name); setShowMachineMakeOptions(false); }}><strong>{m.name}</strong></button>)}
            </div>
          )}
        </label>
        {/* 2026-10-22, user request: Machine / component details laid out in this order, two to a row:
            Machine make (alone) / Machine model + Machine serial / Component model + Component / Component serial + Part number /
            Plant number + Machine hours - with the new "Component model" field. The cell beside Machine make carries the
            "not in the list yet" hint. (Field-service jobs have no Part number here, so the fields after it move up.) */}
        <div className="muted small-line" style={{ alignSelf: "end", paddingBottom: 6 }}>{newMakeHint}</div>
        <label><span>Machine model</span><input value={form.machineModel} onChange={(e) => updateField("machineModel", e.target.value)} /></label>
        <label><span>Machine serial</span><input value={form.machineSerial} onChange={(e) => updateField("machineSerial", e.target.value)} /></label>
        <label><span>Component model</span><input value={form.componentModel} onChange={(e) => updateField("componentModel", e.target.value)} /></label>
        <label><span>Component</span><input value={form.component} onChange={(e) => updateField("component", e.target.value)} /></label>
        {/* 2026-09-29 — user request: "Remove the field Component type
            within jobs and remove from all printed locations." Removed
            just this input and its rows in printJobCard/printJobHistory
            below — form.componentType/buildJobPayload/the underlying
            Job.componentType column are all left completely untouched
            (still readable/writable via Import/Export, Excel sync, and
            the PEX unit-description fallback, none of which this
            request named), so nothing else relying on that data
            breaks. It simply can no longer be seen or edited here. */}
        <label><span>Component serial</span><input value={form.componentSerial} onChange={(e) => updateField("componentSerial", e.target.value)} /></label>
        {!isFieldForm && (<label><span>Part number</span><input value={form.componentPartNumber} onChange={(e) => updateField("componentPartNumber", e.target.value)} /></label>)}
        <label><span>Plant number</span><input value={form.plantNumber} onChange={(e) => updateField("plantNumber", e.target.value)} /></label>
        <label><span>Machine hours</span><input type="number" min="0" step="0.01" value={form.machineHours} onChange={(e) => updateField("machineHours", e.target.value)} /></label>
</>)}
      </div>
      </fieldset>
    </section>
  );

  // 2026-10-29, user request (Engineering): several items on one job.
  // New Job: the machine / component card is replaced by the "Items received" list.
  // 2026-11-25: the job types an inside job can work as (no PEX, no Warranty; Field service only where that module is on).
  const insideTypeOptions = jobTypeOptions("").filter(([value]) => isItemJobType(value));
  const insideNoun: "item" | "job" = industryBuild === "ENGINEERING" && String(job?.type ?? form.type) !== "FIELD_SERVICE" ? "item" : "job";
  const itemsCreateSection = <JobItemsEditor items={newItems} onChange={setNewItems} disabled={saving} jobType={form.type} typeOptions={insideTypeOptions} onJobTypeChange={(type) => updateField("type", type)} noun={insideNoun} jobCustomerPo={form.customerPo} staffEtaLabel={machinist.eta} mechanics={mechanics} machinistLabels={{ strip: machinist.strip, build: machinist.build }} onCreateMechanic={(name) => createStaffOption("mechanic", name)} />;
  // Job screen: a job that has items lists them (each with its own status and ETA); an ordinary one-item job keeps its
  // Machine / component card and offers "Add another item" beneath it.
  const jobItemRows = job?.jobItems ?? [];
  // The same items, for the "For item" pickers, tag chips and the filter on the Parts / Outwork / Photos / Attachments lists.
  const linkItems = jobItemRows;
  const activeItemFilter = normalizeItemFilter(itemFilter, linkItems.map((item) => item.id));
  const itemLinkCounts = job ? countItemLinks({ parts: job.partLines, outwork: job.outworkItems, attachments: job.attachments, reports: job.dimensionReports ?? [] }) : {};
  const itemJobNumber = job ? (job.jobNumber ?? job.draftNumber) : null;
  // An ordinary one-item Engineering job shows the same item list with its one item, built from the job's own fields.
  // 2026-11-25: any build, any job except PEX. Engineering always shows the item list; the other builds show it once a second job has
  // been added (until then an ordinary job gets only the slim "Add job to this job" strip, so nothing else on the screen moves).
  const itemsAllowed = !!job && mode === "detail" && jobTypeAllowsItems(String(job.type));
  const itemsListOn = itemsAllowed && ((industryBuild === "ENGINEERING" && String(job?.type) !== "FIELD_SERVICE") || jobItemRows.length > 0);
  const addJobStripOn = itemsAllowed && !itemsListOn;
  const virtualItem = job && (itemsListOn || addJobStripOn) && jobItemRows.length === 0 ? {
    id: "job-item-1",
    sequence: 1,
    type: null as string | null,
    status: String(job.status),
    component: (job.component as string | null) ?? null,
    componentModel: (job.componentModel as string | null) ?? null,
    componentSerial: (job.componentSerial as string | null) ?? null,
    componentPartNumber: (job.componentPartNumber as string | null) ?? null,
    machineMake: (job.machineMake as string | null) ?? null,
    machineModel: (job.machineModel as string | null) ?? null,
    machineSerial: (job.machineSerial as string | null) ?? null,
    plantNumber: (job.plantNumber as string | null) ?? null,
    machineHours: (job.machineHours as string | number | null) ?? null,
    workRequested: (job.description as string | null) ?? null,
    conditionOnReceipt: null,
    etaDate: (job.etaDate as string | null) ?? null,
    mechanicEtaDate: (job.mechanicEtaDate as string | null) ?? null,
  } : null;
  const selectedItem = jobItemRows.find((item) => item.id === activeItemFilter) ?? null;
  // 2026-12-02, user report: on BRE1243-2 (a standard repair) the Job type read "Field service", the type of job 1, which the whole job
  // follows. With several jobs the box shows the type of the job that is open.
  const shownJobType = mode === "detail" && jobItemRows.length > 0 && selectedItem?.type ? String(selectedItem.type) : form.type;
  // 2026-12-02, user request: with several jobs the Job type box changes the type of the job that is open (the job itself follows job 1).
  const multiTypeEdit = mode === "detail" && jobItemRows.length > 0 && !!selectedItem;
  const jobTypeChoices: Array<[string, string]> = multiTypeEdit
    ? (insideTypeOptions.some(([value]) => value === shownJobType) ? insideTypeOptions : [[shownJobType, (typeLabels as Record<string, string>)[shownJobType] ?? shownJobType] as [string, string], ...insideTypeOptions])
    : jobTypeOptions(mode === "detail" ? String(job?.type ?? "") : "");
  // Workshop build (no item list): the job's own fields make the one tag for the whole job.
  const wholeJobTagItem = job && mode === "detail" && !itemsListOn && !addJobStripOn ? {
    id: "job-tag",
    sequence: 1,
    component: (job.component as string | null) ?? null,
    componentModel: (job.componentModel as string | null) ?? null,
    componentSerial: (job.componentSerial as string | null) ?? null,
    componentPartNumber: (job.componentPartNumber as string | null) ?? null,
    machineMake: (job.machineMake as string | null) ?? null,
    machineModel: (job.machineModel as string | null) ?? null,
    plantNumber: (job.plantNumber as string | null) ?? null,
  } : null;
  // The tag (BRE1122-2) of the item a record is for; blank for a whole-job record or a job without items.
  const itemTagOf = (itemId: unknown) => {
    const row = itemId ? jobItemRows.find((entry) => entry.id === itemId) : undefined;
    return row ? itemTag(job?.jobNumber, row.sequence) : "";
  };
  const itemsPanelSection = job && (itemsListOn || addJobStripOn) && (jobItemRows.length > 0 || virtualItem) ? (
    <JobItemsPanel
      jobId={job.id}
      jobNumber={job.jobNumber}
      jobType={job.type}
      build={industryBuild}
      items={jobItemRows.length > 0 ? jobItemRows : virtualItem ? [virtualItem] : []}
      virtual={jobItemRows.length === 0}
      stepsForType={(type) => statusStepsForJobType(type as typeof job.type, industryBuild)}
      typeLabels={typeLabels as Record<string, string>}
      typeOptions={insideTypeOptions}
      noun={insideNoun}
      tabs={insideNoun === "job"}
      jobCustomerPo={(job.customerPo as string | null) ?? null}
      statusLabels={statusLabels}
      staffEtaLabel={machinist.eta}
      canEdit={!mechanicFieldsLocked}
      locked={["COMPLETE", "CLOSED", "CANCELLED"].includes(String(job.status))}
      confirm={confirm}
      onChanged={() => load(true)}
      onError={setError}
      onDeliveryNote={openJobDeliveryNoteDialog}
      links={itemLinkCounts}
      selectedId={selectedItem?.id ?? ""}
      onSelect={(id) => setItemFilter(id || "all")}
      onPrintTags={() => setTagsOpen(true)}
      selectedSlot={selectedItemSlot}
      mechanics={mechanics}
      onCreateMechanic={(name) => createStaffOption("mechanic", name)}
      machinistLabels={{ strip: machinist.strip, build: machinist.build }}
      jobMachinists={{ stripMechanicId: (job.stripMechanicId as string | null) ?? null, buildMechanicId: (job.buildMechanicId as string | null) ?? null }}
      confirmDocuments={async (status) => !needsDocumentCheck(industryBuild, status) || (await confirm(DOCUMENT_CHECK_CONFIRM))}
    />
  ) : null;
  const deliveryNotesSection = mode === "detail" && job && industryBuild === "ENGINEERING"
    ? <JobDeliveryNotes jobId={job.id} refreshKey={dnRefresh} onReprint={reprintDeliveryNote} />
    : null;
  // The header status: "Mixed" with a colour bar while the items are at different steps, otherwise the ordinary pill.
  const jobStatusBadge = job && itemsAreMixed(jobItemRows.map((item) => item.status))
    ? <ItemsStatusBadge statuses={jobItemRows.map((item) => item.status)} jobType={job.type} itemTypes={jobItemRows.map((item) => item.type)} build={industryBuild} />
    : null;

  const commercialSection = (
    <section className="detail-panel wide-panel">
      <header><div><h2>Commercial &amp; logistics</h2></div></header>
      <fieldset disabled={mechanicFieldsLocked} className="unstyled-fieldset">
      {mode === "detail" && selectedItem && jobItemRows.length > 0 && selectedItem.id !== jobItemRows[0]?.id ? (
        <ItemCommercialFields
          key={selectedItem.id}
          jobId={job!.id}
          item={selectedItem}
          inherited={form}
          firstTag={itemTag(job!.jobNumber, jobItemRows[0].sequence)}
          showTransport={!isFieldForm}
          deliveryTypes={DELIVERY_TYPES}
          purchaseOrderStatuses={PURCHASE_ORDER_STATUSES}
          disabled={mechanicFieldsLocked}
          onSaved={() => load(true)}
          onError={setError}
        />
      ) : (
      <div className="drawer-fields commercial-fields">
        <label><span>Quote number</span><input value={form.quoteNumber} onChange={(e) => updateField("quoteNumber", e.target.value)} /></label>
        <label><span>Quote date</span><input type="date" value={form.quoteDate} onChange={(e) => updateField("quoteDate", e.target.value)} /></label>
        <label><span>Sales order number</span><input value={form.salesOrderNumber} onChange={(e) => updateField("salesOrderNumber", e.target.value)} /></label>
        <label><span>Sales order date</span><input type="date" value={form.salesOrderDate} onChange={(e) => updateField("salesOrderDate", e.target.value)} /></label>

        <label><span>Invoice number</span><input value={form.invoiceNumber} onChange={(e) => updateField("invoiceNumber", e.target.value)} /></label>
        <label><span>Invoice date</span><input type="date" value={form.invoiceDate} onChange={(e) => updateField("invoiceDate", e.target.value)} /></label>
        <label>
          <span>Payment date received</span>
          <div className="field-with-check">
            {/* 2026-10-16, user request: ticking N/A only locks the payment
                date for editing. A date that is already filled in stays put
                (shown greyed out) and is not cleared; unticking N/A makes it
                editable again. */}
            <input type="date" value={form.paymentDateReceived} disabled={form.paymentNotApplicable === "true"} onChange={(e) => updateField("paymentDateReceived", e.target.value)} />
            <label className="inline-check"><input type="checkbox" checked={form.paymentNotApplicable === "true"} onChange={(e) => updateField("paymentNotApplicable", e.target.checked ? "true" : "")} /><span>N/A</span></label>
          </div>
        </label>
        <span className="row-break" aria-hidden="true" />

        <label><span>Purchase order number</span><input value={form.purchaseOrderNumber} onChange={(e) => updateField("purchaseOrderNumber", e.target.value)} /></label>
        <label><span>Purchase order date</span><input type="date" value={form.purchaseOrderDate} onChange={(e) => updateField("purchaseOrderDate", e.target.value)} /></label>
        <label><span>Purchase order status</span><select value={form.purchaseOrderStatus} onChange={(e) => updateField("purchaseOrderStatus", e.target.value)}>{PURCHASE_ORDER_STATUSES.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
        {!isFieldForm && (
          <>
        <span className="row-break" aria-hidden="true" />

        <label><span>Receiving transport</span><select value={form.receivingTransport} onChange={(e) => updateField("receivingTransport", e.target.value)}><option value="">—</option>{DELIVERY_TYPES.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
        <label><span>Delivery type</span><select value={form.deliveryType} onChange={(e) => updateField("deliveryType", e.target.value)}><option value="">—</option>{DELIVERY_TYPES.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
        <label><span>Delivery date</span><input type="date" value={form.deliveryDate} onChange={(e) => updateField("deliveryDate", e.target.value)} /></label>
          </>
        )}
      </div>
      )}
      </fieldset>
    </section>
  );

  // 2026-11-11, user request: warranty is an add-on to a job type, not a job type. The tickbox shows for the job types that can be warranty
  // (Standard repair, Partial repair, Field service and, since 2026-11-30, PEX supply and PEX return); ticking it adds the Warranty tab and pill. Used on the new job form and the job screen.
  const warrantyTickbox = canBeWarranty(form.type) ? (
    <label className="inline-check" style={{ gap: 8 }}>
      <input type="checkbox" style={{ flex: "none", width: 16, height: 16, minWidth: 16, padding: 0, margin: 0 }} checked={form.isWarranty === "true"} onChange={(e) => updateField("isWarranty", e.target.checked ? "true" : "")} />
      <span style={{ margin: 0, fontSize: 12, fontWeight: 800 }}>Is warranty</span>
      <span className="muted" style={{ margin: 0, fontSize: 11, fontWeight: 500 }}>Adds a Warranty tab to this job.</span>
    </label>
  ) : null;
  // 2026-11-11, user request: "on field jobs, add the previous job field". One field, shown on every job type (field jobs had no way to enter it).
  const previousJobField = (
    <label><span>Previous job number</span><input value={form.previousJobNumber} onChange={(e) => updateField("previousJobNumber", e.target.value)} />{job?.pexConsumedBy && <span className="muted small-line">Redeployed a PEX unit returned on {text(job?.pexConsumedBy?.returnJob?.jobNumber || job?.pexConsumedBy?.returnJob?.draftNumber)}.</span>}</label>
  );
  const jobDetailsSection = (
    <section className={isFieldForm ? "detail-panel wide-panel" : "detail-panel"}>
      <header><div><h2>Job details</h2></div></header>
      <fieldset disabled={mechanicFieldsLocked} className="unstyled-fieldset">
      <div className="drawer-fields">
        {isFieldForm ? <label><span>Job type *</span><select value={shownJobType} disabled={mode === "detail" && jobItemRows.length > 0 && (!selectedItem || saving)} title={multiTypeEdit ? "Changes the type of the job that is open." : undefined} onChange={(e) => (multiTypeEdit ? void changeOpenJobType(e.target.value) : updateField("type", e.target.value))}>{jobTypeChoices.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label> : <div style={{ display: "grid", gap: 7, alignContent: "start" }}><label><span>Job type *</span><select value={shownJobType} disabled={mode === "detail" && jobItemRows.length > 0 && (!selectedItem || saving)} title={multiTypeEdit ? "Changes the type of the job that is open." : undefined} onChange={(e) => (multiTypeEdit ? void changeOpenJobType(e.target.value) : updateField("type", e.target.value))}>{jobTypeChoices.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>{warrantyTickbox}</div>}
        {isFieldForm && previousJobField}
        {isFieldForm && warrantyTickbox}
        {!isFieldForm && (
          <>
        <label><span>ETA date</span><input type="date" value={form.etaDate} onChange={(e) => updateField("etaDate", e.target.value)} /></label>
        <label><span>{machinist.eta}</span><input type="date" value={form.mechanicEtaDate} onChange={(e) => updateField("mechanicEtaDate", e.target.value)} /></label>
        {/* 2026-09-19, user request: "add under job details sections 2
            fields, 'Mechanic Strip' and 'Mechanic Assemble'."
            Job.stripMechanicId/buildMechanicId were already fully wired
            server-side (see jobs/service.ts) — just never had a field
            here. Options come from the new JOBS_VIEW-gated
            /api/v1/jobs/mechanics list (see listMechanicOptions's own
            comment for why not /api/v1/users). */}
        {/* 2026-10-30: type-ahead; a name that is not in the list can be added on the spot. */}
        <label><span>{machinist.strip}</span>
          <NamedPicker value={form.stripMechanicId} options={mechanics} emptyLabel="—" ariaLabel={machinist.strip} onChange={(id) => updateField("stripMechanicId", id)} onCreate={(name) => createStaffOption("mechanic", name)} />
        </label>
        <label><span>{machinist.build}</span>
          <NamedPicker value={form.buildMechanicId} options={mechanics} emptyLabel="—" ariaLabel={machinist.build} onChange={(id) => updateField("buildMechanicId", id)} onCreate={(name) => createStaffOption("mechanic", name)} />
        </label>
        {mode === "detail" && ((job?.jobItems?.length ?? 0) > 0) && <span className="muted small-line wide">Items can have their own {industryBuild === "ENGINEERING" ? "machinists" : "mechanics"} (see the item list above). An item without its own follows these.</span>}
        <label><span>Import tracking number</span><input value={form.importTrackingNumber} onChange={(e) => updateField("importTrackingNumber", e.target.value)} /></label>
        {previousJobField}
          </>
        )}
        <label className="wide"><span>Job description</span><textarea rows={2} value={form.description} onChange={(e) => updateField("description", e.target.value)} /></label>
      </div>
      </fieldset>
    </section>
  );

  const customerSection = (mode !== "detail" || canViewCustomer) ? (
        <section className={`detail-panel ${job && mode === "detail" ? "wide-panel job-customer-panel" : "full-row"}`}>
          <header><div><h2>{showSiteFields ? "Customer & site" : "Customer details"}</h2></div></header>
          <fieldset disabled={mechanicFieldsLocked} className="unstyled-fieldset">
          <div className="drawer-fields customer-fields">
            <label className="wide party-selector" onBlur={closeDropdownUnlessWithin(() => setShowCustomerOptions(false))}>
              <span>Customer *</span>
              <div><Search size={15} /><input value={customerQuery || (job?.customer?.name ? String(job.customer.name) : "")} onChange={(e) => { setCustomerQuery(e.target.value); setShowCustomerOptions(true); if (!e.target.value) updateField("customerId", ""); }} onFocus={() => setShowCustomerOptions(true)} placeholder="Search customer name, account code or branch" /></div>
              {showCustomerOptions && customerQuery.trim().length >= 2 && (
                <div className="selector-results">
                  {customerOptions.map((customer) => <button key={customer.id} type="button" onClick={() => { updateField("customerId", customer.id); setCustomerQuery(customer.name); setShowCustomerOptions(false); }}><strong>{customer.name}</strong><span>{[customer.accountCode, customer.tradingName].filter(Boolean).join(" · ")}</span></button>)}
                  {customerOptions.length === 0 && <p style={{ padding: "9px" }}>No matches for &quot;{customerQuery.trim()}&quot;.</p>}
                  {/* Always offered, whether or not there were any matches — the customer being searched for might genuinely not be on file yet (see the state/function declarations above for why this posts straight to the master-data endpoint instead of reusing postAction/putAction). */}
                  <button type="button" onClick={() => { setShowCustomerOptions(false); openNewCustomerForm(); }}><strong><Plus size={12} style={{ verticalAlign: "-1px" }} /> Add &quot;{customerQuery.trim()}&quot; as a new customer</strong></button>
                </div>
              )}
            </label>
            {/* Always available, not just when a search comes up empty — so
                someone who wants to add a new customer without searching for
                an existing one first still has an obvious way in. */}
            <label>
              <span>&nbsp;</span>
              <button type="button" className="quiet-button" onClick={() => openNewCustomerForm()}>
                <Plus size={15} /> New customer
              </button>
            </label>
            <label><span>Date in</span><input type="date" value={form.dateReceived} onChange={(e) => updateField("dateReceived", e.target.value)} /></label>
            <label><span>Customer reference</span><input value={form.customerReference} onChange={(e) => updateField("customerReference", e.target.value)} /></label>
            {/* 2026-09-22, user request: "add Sales Representative same as
                mechanic field." Was a free-text <input>; now the same
                admin-managed-list <select> pattern as Mechanic strip/
                assemble below, backed by /api/v1/jobs/sales-representatives
                (see listSalesRepresentativeOptions's own comment). */}
            <label><span>Sales representative</span>
              <NamedPicker value={form.salesRepresentativeId} options={salesRepresentatives} emptyLabel="—" ariaLabel="Sales representative" onChange={(id) => updateField("salesRepresentativeId", id)} onCreate={(name) => createStaffOption("salesRep", name)} />
            </label>
            <label><span>Report number</span><input value={form.reportNumber} onChange={(e) => updateField("reportNumber", e.target.value)} /></label>
            {/* 2026-11-26, New Job: the job's Notes are typed here (the Notes card only exists on an open job). */}
            {mode === "create" && <label className="wide"><span>Notes</span><textarea rows={2} value={form.notes} onChange={(e) => updateField("notes", e.target.value)} placeholder="Anything the whole job should carry" /></label>}
            {/* 2026-10-06 — field service jobs: where the work is and how to get in.
                Shown on the create form too (follows the Job type dropdown). */}
            {showSiteFields && (
              <>
                <p className="field-subhead wide">Site</p>
                <label><span>Site contact name</span><input value={form.siteContactName} onChange={(e) => updateField("siteContactName", e.target.value)} placeholder="Name and position" /></label>
                <label><span>Site contact phone</span><input type="tel" value={form.siteContactPhone} onChange={(e) => updateField("siteContactPhone", e.target.value)} placeholder="Mobile number" /></label>
                <label className="wide"><span>Site address</span><textarea rows={2} value={form.siteAddress} onChange={(e) => updateField("siteAddress", e.target.value)} placeholder="Street, town, GPS co-ordinates" /></label>
                <label className="wide"><span>Access / induction notes</span><textarea rows={2} value={form.accessNotes} onChange={(e) => updateField("accessNotes", e.target.value)} placeholder="Gate code, induction required, permit-to-work, escort needed" /></label>
              </>
            )}
          </div>
          </fieldset>
          {showNewCustomerForm && (
            <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="New customer" onMouseDown={(e) => { if (e.target === e.currentTarget && !addingCustomer) setShowNewCustomerForm(false); }}>
              <aside className="form-drawer compact-dialog">
                <header><div><p className="eyebrow">Customers</p><h2>New customer</h2></div><button type="button" disabled={addingCustomer} onClick={() => setShowNewCustomerForm(false)} aria-label="Close dialog"><X size={18} /></button></header>
                <div className="drawer-fields" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); if (!addingCustomer) void addNewCustomer(); } }}>
                  <label className="wide"><span>Customer name *</span><input autoFocus value={newCustomerName} onChange={(e) => setNewCustomerName(e.target.value)} /></label>
                  <label><span>Account code</span><input value={newCustomerAccountCode} onChange={(e) => setNewCustomerAccountCode(e.target.value)} /></label>
                  <label><span>Trading name</span><input value={newCustomerDetails.tradingName} onChange={(e) => setNewCustomerDetails((p) => ({ ...p, tradingName: e.target.value }))} /></label>
                  <label><span>Contact first name</span><input value={newCustomerDetails.contactFirstName} onChange={(e) => setNewCustomerDetails((p) => ({ ...p, contactFirstName: e.target.value }))} /></label>
                  <label><span>Contact last name</span><input value={newCustomerDetails.contactLastName} onChange={(e) => setNewCustomerDetails((p) => ({ ...p, contactLastName: e.target.value }))} /></label>
                  <label><span>Telephone</span><input value={newCustomerDetails.telephone} onChange={(e) => setNewCustomerDetails((p) => ({ ...p, telephone: e.target.value }))} /></label>
                  <label><span>Email</span><input type="email" value={newCustomerDetails.email} onChange={(e) => setNewCustomerDetails((p) => ({ ...p, email: e.target.value }))} /></label>
                  <label><span>Address type</span><select value={newCustomerDetails.addressType} onChange={(e) => setNewCustomerDetails((p) => ({ ...p, addressType: e.target.value }))}>{["BILLING", "DELIVERY", "PHYSICAL", "POSTAL"].map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
                  <label><span>Address line 1</span><input value={newCustomerDetails.addressLine1} placeholder="Street address" onChange={(e) => setNewCustomerDetails((p) => ({ ...p, addressLine1: e.target.value }))} /></label>
                  <label><span>Address line 2</span><input value={newCustomerDetails.addressLine2} onChange={(e) => setNewCustomerDetails((p) => ({ ...p, addressLine2: e.target.value }))} /></label>
                  <label><span>City</span><input value={newCustomerDetails.city} onChange={(e) => setNewCustomerDetails((p) => ({ ...p, city: e.target.value }))} /></label>
                  <label><span>Province</span><input value={newCustomerDetails.province} onChange={(e) => setNewCustomerDetails((p) => ({ ...p, province: e.target.value }))} /></label>
                  <label><span>Postal code</span><input value={newCustomerDetails.postalCode} onChange={(e) => setNewCustomerDetails((p) => ({ ...p, postalCode: e.target.value }))} /></label>
                </div>
                {newCustomerError ? <p className="form-error" role="alert" style={{ margin: "0 18px 8px", color: "var(--danger, #b3261e)" }}>{newCustomerError}</p> : null}
                <footer className="detail-actions">
                  <button type="button" className="quiet-button" disabled={addingCustomer} onClick={() => setShowNewCustomerForm(false)}>Cancel</button>
                  <button type="button" className="gold-button" disabled={addingCustomer || newCustomerName.trim().length < 2} onClick={() => void addNewCustomer()}><Plus size={14} /> {addingCustomer ? "Adding…" : "Add customer"}</button>
                </footer>
              </aside>
            </div>
          )}
        </section>
  ) : null;

  const notesSection = job && mode === "detail" ? (
          <section className={mechanicFieldsLocked ? "detail-panel wide-panel full-row job-notes-panel" : "detail-panel wide-panel job-notes-panel"}>
            {/* 2026-09-16 — user request: "make the Notes field like the Job
                description field, remove the add note button, notes will
                stay in the field as you type." Replaced the old
                add/edit/delete list of separately-timestamped JobNote
                entries with one shared free-text field that autosaves
                exactly like Description (same buildJobPayload/runAutosave
                path — see form.notes above). Existing per-entry notes were
                merged into this field (oldest first) by the migration that
                added it; the JobNote rows themselves are left in the
                database, just no longer read or written here.
                2026-10-01 — user request, then narrowed to "yes only for
                mechanic view": `full-row` (grid-column: 1/-1, see
                .job-edit-grid rules in globals.css) is now only applied
                when mechanicFieldsLocked, so only a Mechanic's Notes panel
                claims the whole row — Machine/component details then
                lands alone at the start of the next row rather than
                sharing it with Job details (every other role keeps Notes
                as a normal 2-of-4-column wide-panel, same as before this
                request, so nothing below it moves). */}
            <header><div><h2>Notes</h2><p>Business-facing notes stay with the job and appear in history.</p></div></header>
            <div className="drawer-fields"><label className="wide"><span>Notes</span><textarea rows={4} value={form.notes} disabled={viewOnly} onChange={(e) => updateField("notes", e.target.value)} /></label></div>
          </section>
  ) : null;

  const jobFormSections = (
    <>
      <div className="job-edit-grid">
        {/* 2026-09-14, user request: "Move notes section next to Client
            Details on the right that it is visible as soon as you open a
            job". Customer details only shrinks to half-width (wide-panel)
            in detail mode, where there's a job (and its notes) to show
            beside it — in create mode there's no job yet, so it keeps the
            full-width layout it always had. */}
        {/* 2026-10-01 — user request ("inside a job, customer details
            section to be hidden from user"): hidden entirely in detail
            mode for a viewer lacking CUSTOMERS_VIEW (e.g. a Mechanic) —
            not just visually collapsed. Still shown in create mode since
            picking a customer is required to create a job at all, and
            only roles with JOBS_CREATE (which Mechanics lack — see
            permissions.ts) ever reach create mode. The fieldset below
            additionally locks every field in here for mechanicFieldsLocked,
            covering the rare case of a role with CUSTOMERS_VIEW granted by
            an override but no JOBS_EDIT-field access. */}
        {customerSection}

        {notesSection}

        {/* 2026-10-01 — user request, then narrowed to "yes only for
            mechanic view", then: "swop Job details section and Commercial
            and logistics sections with each other" — back to Machine/
            component -> Job details -> Commercial & logistics for every
            role, Mechanic included. The only layout difference left for a
            Mechanic is Notes claiming the full row above (see its
            `full-row` class/comment) rather than sharing a row with
            whatever landed beside it; machineSection/commercialSection/
            jobDetailsSection (above) stay split into their own consts
            since a role-specific order has come back before and may
            again. */}
        {mode === "create" && itemsBuildOn() ? itemsCreateSection : (<><div ref={setSelectedItemSlot} style={{ display: "contents" }} />{(!itemsPanelSection || jobItemRows.length === 0) && machineSection}</>)}
        {/* 2026-11-25: Workshop New Job stays an ordinary single job; this turns the machine card into a list of jobs (each with its own type). */}
        {mode === "create" && !itemsBuildOn() && industryBuild !== "ENGINEERING" && jobTypeAllowsItems(form.type) && (
          <section className="detail-panel full-row ji-add-job-strip">
            <button type="button" className="section-action-button" onClick={startCreateMulti} disabled={saving}><Plus size={14} /> Add another job to this job</button>
            <span className="muted small-line">For example a field job and a repair under one job number. Each keeps its own type, steps and layout.</span>
          </section>
        )}
        {deliveryNotesSection}
        {jobDetailsSection}
        {mode === "create" ? (
          <div className="full-row jw-com">
            <button type="button" className="jw-com-toggle" aria-expanded={commercialOpen} onClick={() => setCommercialOpen((open) => !open)}>
              <strong>Commercial &amp; logistics</strong>
              <span className="jw-opt-pill">Optional</span>
              <span className="muted jw-com-hint">Quote, sales order, PO status, transport. Can be filled in any time after creating.</span>
              <span className="jw-com-show">{commercialOpen ? "Hide" : "Show"}</span>
            </button>
            {commercialOpen && commercialSection}
          </div>
        ) : commercialSection}
      </div>
    </>
  );

  // 2026-11-26, New Job: the summary column beside the form. What will be created, what is still needed, and the Create button.
  const summaryRows = mode !== "create" ? [] : itemsBuildOn()
    ? newItems.map((draft, index) => ({ draft, index })).filter(({ draft, index }) => rowFilled(draft, index)).map(({ draft, index }) => {
        const type = draft.type || form.type;
        return { key: draft.key, name: `${insideNoun === "job" ? "Job" : "Item"} ${index + 1}`, type, label: typeLabels[type as keyof typeof typeLabels] ?? type, detail: [draft.component, draft.machineModel].filter(Boolean).join(" · ") };
      })
    : [{ key: "one", name: "Job", type: form.type, label: typeLabels[form.type as keyof typeof typeLabels] ?? form.type, detail: [form.component, form.machineModel].filter(Boolean).join(" · ") }];
  const summaryHasMachine = summaryRows.some((row) => !!row.detail);
  const createCount = itemsBuildOn() ? summaryRows.length : 1;
  const createLabel = createCount > 1 ? `Create job with ${createCount} ${insideNoun === "job" ? "jobs" : "items"}` : "Create job";
  const createSummary = mode === "create" ? (
    <aside className="jw-create-rail" aria-label="New job summary">
      <section className="detail-panel jw-sum">
        <header><div><h2>Will be created</h2></div></header>
        <ul className="jw-sum-list">
          {summaryRows.length === 0 && <li className="muted">Nothing added yet. Fill in the job below.</li>}
          {summaryRows.map((row) => (
            <li key={row.key}>
              <span className="jw-sum-dot" style={{ background: typeColor(row.type) }} aria-hidden="true" />
              <span><b>{row.name}</b> <span className="muted">{row.label}</span>{row.detail && <small className="muted">{row.detail}</small>}</span>
            </li>
          ))}
        </ul>
        <ul className="jw-sum-checks">
          <li className={form.customerId ? "ok" : "todo"}><span aria-hidden="true">{form.customerId ? "✓" : "✕"}</span>{form.customerId ? "Customer chosen" : "Choose a customer"}</li>
          <li className={summaryHasMachine ? "ok" : "opt"}><span aria-hidden="true">{summaryHasMachine ? "✓" : "–"}</span>{summaryHasMachine ? "Machine or component entered" : "Machine or component (optional)"}</li>
        </ul>
        <button type="submit" form="job-edit-form" className="gold-button jw-sum-create" disabled={saving || !form.customerId}><Save size={15} />{saving ? "Creating…" : createLabel}</button>
        <p className="muted small-line jw-sum-note">{form.customerId ? "Ready to create." : "A customer is needed to create the job."}</p>
      </section>
      <section className="detail-panel jw-sum">
        <header><div><h2>Job number</h2></div></header>
        <p className="muted jw-sum-text">Allocated when you create, from your Numbering settings.{summaryRows.length > 1 ? " Each job then gets its own suffix." : ""}</p>
      </section>
    </aside>
  ) : null;

  // Field service jobs (detail mode) use the field layout — see fieldJobLayout below.
  const fieldLayout = mode === "detail" && !!job && savedLayoutType === "FIELD_SERVICE";
  // Design C: only the Mechanic role (tenantRole USER), not the view-only role.
  const tabletLayout = mode === "detail" && !!job && tenantRole === "USER";

  // 2026-10-30, user request: "Customer details, Notes, Job details, Commercial & logistics - move those 4 cards above the items card,
  // leave details of items in details tab." On an open Engineering job (desktop, not the field-service or mechanic tablet layouts) the
  // four job-level cards sit above the items card, so they are on screen whatever tab is open; the Details tab keeps only the
  // selected item's details (Machine / component, Delivery notes). Their fields still autosave from the same form state.
  const jobCardsAboveItems = itemsListOn && !fieldLayout && !tabletLayout;
  const jobTopSections = (
    <div className="job-edit-grid jw-top-cards">
      {customerSection}
      {notesSection}
      {jobDetailsSection}
      {commercialSection}
    </div>
  );
  const itemDetailsSections = (
    <div className="job-edit-grid">
      <div ref={setSelectedItemSlot} style={{ display: "contents" }} />
      {(!itemsPanelSection || jobItemRows.length === 0) && machineSection}
      {deliveryNotesSection}
    </div>
  );

  const showPickSlipsTab = !!job && (pickSlipsAccess !== "DENIED" ? (job.partLines.length > 0 || jobPickSlips.length > 0) : jobPickSlips.length > 0);
  const showFollowupTab = !!job && !mechanicFieldsLocked && partsAccess === "FULL" && partsFollowupGroups.length > 0;
  const partCounts = countParts(job?.partLines ?? []);
  const oldestOrderDays = partsFollowupGroups.reduce((max, g) => Math.max(max, g.overdueDays), 0);

  // The "Add parts" form (kit, typed or pasted list). Shown inline on the desktop Parts tab and inside a popup on the mechanic tablet layout.
  const addPartsBlock = job ? (
              <>
    <div className="drawer-fields">
      <label className="wide party-selector" onBlur={closeDropdownUnlessWithin(() => setJobKitOptions([]))}><span>Apply job kit</span><div><Search size={15} /><input value={jobKitQuery} onChange={(e) => { setJobKitQuery(e.target.value); setJobKitId(""); }} placeholder="Search job kit name, make or model" /></div>{jobKitOptions.length > 0 && <div className="selector-results">{jobKitOptions.map((kit) => <button key={kit.id} type="button" onClick={() => { setJobKitId(kit.id); setJobKitQuery(`${kit.name}${kit.machineMake ? ` · ${kit.machineMake}` : ""}${kit.machineModel ? ` ${kit.machineModel}` : ""}`); setJobKitOptions([]); }}><strong>{kit.name}</strong><span>{[kit.machineMake, kit.machineModel, kit.componentType].filter(Boolean).join(" · ") || "Reusable standard kit"}</span></button>)}</div>}</label>
      <label><span>&nbsp;</span><button type="button" className="quiet-button" disabled={saving || !jobKitId} onClick={() => void applyJobKit()}>Apply selected kit</button></label>
      <ItemField items={linkItems} jobNumber={itemJobNumber} value={partItemId} onChange={setPartItemId} disabled={saving} label="For item" wide />
      <label className="wide"><span>Type or paste the parts required, one per line: part number, then quantity, then an optional description (e.g. &quot;PN-1001, 2, Hydraulic seal kit&quot;). Commas, tabs or spaces all work, and a line with only a part number adds 1.</span><textarea rows={6} value={bulkPartLines} onChange={(e) => setBulkPartLines(e.target.value)} placeholder={"PN-1001, 2, Hydraulic seal kit\nPN-2044 4\nPN-3010 x3"} /></label>
    </div>
    <footer className="detail-actions" style={{ justifyContent: "flex-start" }}><button type="button" className="section-action-button" disabled={saving || !bulkPartLines.trim()} onClick={() => void addParts()}><Plus size={15} /> Add parts</button></footer>
  </>
  ) : null;

  const partsListSection = job ? (
          <section className="detail-panel">
            <header>
              <div><h2>Parts list</h2><p>Track ordering and receiving for this job&apos;s parts.</p></div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {job.partLines.length > 0 && (
                  <button type="button" className="quiet-button" onClick={() => { setBulkEditMode((v) => !v); setBulkSelectedIds(new Set()); }}>{bulkEditMode ? "Cancel bulk update" : "Bulk update"}</button>
                )}
                {/* 2026-09-29 — user request: "move the import quote section
                    to its own place... add a 'Compare quotes' button next
                    to bulk update button which lets the user view the
                    suppliers requested from in table form next to each
                    other, allow user to import quote received for the
                    respective supplier or fill in amounts next to part
                    number." Opens the new dedicated Compare quotes dialog
                    (see showQuoteComparePopup below) — disabled until at
                    least one supplier has actually been asked to quote. */}
                {job.partLines.length > 0 && (rfqAccess !== "DENIED" || job.rfqRequests.length > 0) && (
                  <button type="button" className="quiet-button" disabled={job.rfqRequests.length === 0} title={job.rfqRequests.length === 0 ? "Request a quote from at least one supplier first" : undefined} onClick={openQuoteCompare}><Columns3 size={14} /> Compare quotes</button>
                )}
                {job.partLines.length > 0 && (
                  <button type="button" className="quiet-button" onClick={() => { setPartsListScope("ALL"); setPartsListDialog(true); }}><Printer size={14} /> Print Parts List</button>
                )}
                <button type="button" className="section-action-button" onClick={() => setShowAddParts((v) => !v)}>{showAddParts ? "Cancel" : <><Plus size={15} /> Add parts to Job</>}</button>
              </div>
            </header>
            {/* 2026-09-22, user request: "Inside a job, at the part list
                section, add a search bar to search for part number." Filters
                the table below client-side; matches part number or
                description so a partial memory of either still finds the
                line. Hidden when there's nothing yet to search. */}
            {job.partLines.length > 0 && (
              <div className="jw-parts-toolbar">
                <div className="search-control inventory-search-control">
                  <Search size={15} />
                  <input
                    value={partSearchQuery}
                    onChange={(e) => setPartSearchQuery(e.target.value)}
                    placeholder="Search part number or description"
                    aria-label="Search parts list by part number"
                  />
                </div>
                <div className="jw-chips" role="group" aria-label="Filter parts">
                  {([["all", "All", partCounts.total], ["outstanding", "Outstanding", partCounts.outstanding], ["pickslip", "On pick slip", partCounts.onPickSlip], ["received", "Received", partCounts.received]] as const).map(([key, label, n]) => (
                    <button key={key} type="button" className={partFilter === key ? "jw-chip active" : "jw-chip"} aria-pressed={partFilter === key} onClick={() => setPartFilter(key)}>{label}<span>{n}</span></button>
                  ))}
                </div>
              </div>
            )}
            {job.partLines.length > 0 && <ItemFilterBar items={linkItems} jobNumber={itemJobNumber} value={activeItemFilter} onChange={setItemFilter} count={(f) => job.partLines.filter((l) => matchesItemFilter(l.itemId, f)).length} />}
            {/* Design A: a one-line nudge that links straight to the Follow-up tab when ordered parts are still outstanding. */}
            {job.partLines.length > 0 && partCounts.outstanding > 0 && (
              <div className="jw-outstanding-strip">
                <span>
                  <strong>{partCounts.outstanding} {partCounts.outstanding === 1 ? "part" : "parts"} outstanding</strong>
                  {showFollowupTab ? ` from ${partsFollowupGroups.length} ${partsFollowupGroups.length === 1 ? "supplier" : "suppliers"}` : ""}
                  {showFollowupTab && oldestOrderDays > 0 ? ` · oldest order ${oldestOrderDays} ${oldestOrderDays === 1 ? "day" : "days"} ago` : ""}
                </span>
                {showFollowupTab && <button type="button" className="jw-strip-link" onClick={() => selectTab("followup")}><Mail size={13} /> Email supplier follow-up</button>}
              </div>
            )}
            {showAddParts && !tabletLayout && addPartsBlock}
            {/* 2026-09-15, user request: "Parts list table, make it that
                bulk update can be done on the parts to add supplier and
                order number, instead of one at a time." A row checkbox
                column appears while this toolbar is open; leaving a field
                blank here leaves it unchanged on every selected line. */}
            {bulkEditMode && (
              <div className="bulk-update-toolbar" style={{ padding: "10px 14px", background: "#fbf8f0", borderBottom: "1px solid var(--ink-150)" }}>
                <label><span>Order number (optional)</span><input value={bulkOrderNumber} onChange={(e) => setBulkOrderNumber(e.target.value)} placeholder="Applies to every selected row" /></label>
                <label className="party-selector" onBlur={closeDropdownUnlessWithin(() => setBulkSupplierPickerOpen(false))}><span>Supplier (optional)</span><div><Search size={15} /><input value={bulkSupplierQuery} onChange={(e) => { setBulkSupplierQuery(e.target.value); setBulkSupplierId(""); setBulkSupplierPickerOpen(true); }} onFocus={() => setBulkSupplierPickerOpen(true)} placeholder="Search active supplier" /></div>{bulkSupplierPickerOpen && bulkSupplierOptions.length > 0 && <div className="selector-results">{bulkSupplierOptions.map((s) => <button key={s.id} type="button" onClick={() => { setBulkSupplierId(s.id); setBulkSupplierQuery(s.name); setBulkSupplierOptions([]); setBulkSupplierPickerOpen(false); }}><strong>{s.name}</strong></button>)}</div>}</label>
                <div className="bulk-update-actions">
                  <button type="button" className="gold-button" disabled={bulkApplying || bulkSelectedIds.size === 0 || (!bulkOrderNumber.trim() && !bulkSupplierId)} onClick={() => void applyBulkPartUpdate()}>{bulkApplying ? "Applying…" : `Apply to ${bulkSelectedIds.size} selected`}</button>
                  <button type="button" className="quiet-button" disabled={bulkApplying || bulkSelectedIds.size === 0} onClick={() => void applyBulkMarkReceived()}>{bulkApplying ? "Applying…" : `Mark received (${bulkSelectedIds.size})`}</button>
                  {canSendToOutwork && <button type="button" className="quiet-button" disabled={bulkApplying || bulkSelectedIds.size === 0} onClick={sendSelectedPartsToOutwork}><Truck size={14} /> Send to Outwork ({bulkSelectedIds.size})</button>}
                  <button type="button" className="quiet-button danger" disabled={bulkApplying || bulkSelectedIds.size === 0} onClick={() => void applyBulkDelete()}><Trash2 size={14} /> {bulkApplying ? "Applying…" : `Delete (${bulkSelectedIds.size})`}</button>
                </div>
              </div>
            )}
            {/* 2026-10-05 — the page-level error banner sits at the very top
                of this (very long) page, so a failed Mark received / Undo
                receive / supplier save down here looked like "nothing
                happened". Shown here too, right above the table. */}
            {error ? <div className="inline-error" style={{ margin: "8px 14px" }}>{error}</div> : null}
            {(() => {
              const q = partSearchQuery.trim().toLowerCase();
              const visiblePartLines = job.partLines.filter((line) => matchesItemFilter(line.itemId, activeItemFilter) && matchesPartFilter(line, partFilter) && (!q || (line.partNumber || "").toLowerCase().includes(q) || (line.description || "").toLowerCase().includes(q)));
              return (
            <>
              {/* 2026-10-22, user request: "Parts List table make the headers filterable like other tables" - the same Excel-style
                  header filters (TableColumnFilters) as the Jobs tables. Kept per job so a filter on one job never hides rows on another. */}
              <TableColumnFilters tableId="job-parts-table" storageKey={`job-parts-${job.id}`} noun="part" />
            <div className="data-table-wrap"><table id="job-parts-table" className="data-table"><thead><tr>
              {bulkEditMode && <th><input type="checkbox" aria-label="Select all part lines" checked={bulkSelectedIds.size > 0 && bulkSelectedIds.size === visiblePartLines.length} onChange={(e) => setBulkSelectedIds(e.target.checked ? new Set(Array.from(document.querySelectorAll<HTMLElement>("#job-parts-table tbody tr[data-line-id]")).filter((tr) => tr.style.display !== "none").map((tr) => tr.dataset.lineId || "").filter(Boolean)) : new Set())} /></th>}
              <th>Part</th><th>Qty</th><th>Order</th><th>Supplier</th><th>Status</th><th>Notes</th><th></th>
            </tr></thead><tbody>
              {visiblePartLines.map((line) => {
                const lineId = String(line.id);
                const quantity = decimalText(line.quantity);
                const received = decimalText(line.receivedQuantity ?? 0);
                const outstanding = Math.max(0, Number(line.quantity ?? 0) - Number(line.receivedQuantity ?? 0));
                const hasReceivedSome = Number(line.receivedQuantity ?? 0) > 0;
                // 2026-09-29, user request: "when clicking create picking
                // slip inside a job, it should not change the status to
                // received as the part might not be in stock physically."
                // Picking now tracks its own pickedQuantity (separate from
                // receivedQuantity above, which "Mark received" still
                // owns entirely) and sets status PICKED instead of
                // (PARTIALLY_)RECEIVED — shown here as its own line and
                // its own pill tone so it reads as "pulled from the
                // shelf" rather than "confirmed on the job."
                const picked = decimalText(line.pickedQuantity ?? 0);
                const hasPickedSome = Number(line.pickedQuantity ?? 0) > 0;
                // 2026-10-05 — how the line splits between shelf stock and an
                // outside supplier (see partLineQuantities).
                const qtys = partLineQuantities({ quantity: line.quantity, orderedQuantity: line.orderedQuantity, orderNumber: line.orderNumber, hasSupplier: Boolean(line.orderedFromSupplier), receivedQuantity: line.receivedQuantity, stockIssuedQuantity: line.stockIssuedQuantity, pickedQuantity: line.pickedQuantity });
                const isSplitLine = stockOn && qtys.hasOrderInfo && qtys.ordered > 0 && qtys.stockQty > 0;
                const receiveStockPart = !line.part ? 0 : receiveSource === "STOCK" ? Number(receiveQty || 0) : receiveSource === "AUTO" ? Math.min(Number(receiveQty || 0), qtys.stockRemaining) : 0;
                const supplierPickerOpenHere = orderEditLineId === lineId;
                return <tr key={line.id} data-line-id={lineId}>
                  {bulkEditMode && <td><input type="checkbox" className="jobs-select" aria-label={`Select ${line.partNumber}`} checked={bulkSelectedIds.has(lineId)} onChange={(e) => setBulkSelectedIds((prev) => { const next = new Set(prev); if (e.target.checked) next.add(lineId); else next.delete(lineId); return next; })} /></td>}
                  <td data-filter-values={String(line.partNumber || "")}>
                    <strong>{text(line.partNumber)}</strong>
                    <div className="muted small-line">{line.description ? text(line.description) : <button type="button" className="quiet-button" onClick={() => void saveDescription(lineId)}>Add description</button>}</div>
                    <ItemLinkControl items={linkItems} jobNumber={itemJobNumber} itemId={line.itemId} canEdit busy={saving} onChange={(next) => void linkRecordToItem("part", lineId, next)} subject={String(line.partNumber || "part")} />
                  </td>
                  <td data-filter-values={quantity}>
                    {qtyEditLineId === lineId ? (
                      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                        <input
                          type="number" inputMode="decimal" min={0} step="any" autoFocus style={{ width: 80 }} value={qtyEditValue} disabled={saving}
                          aria-label={`Quantity for ${line.partNumber || "part"}`}
                          onChange={(e) => setQtyEditValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") { e.preventDefault(); void savePartQuantity(lineId, qtyEditValue).then((ok) => { if (ok) setQtyEditLineId(""); }); }
                            else if (e.key === "Escape") setQtyEditLineId("");
                          }}
                        />
                        <button type="button" className="quiet-button" disabled={saving || !qtyEditValue.trim()} onClick={() => void savePartQuantity(lineId, qtyEditValue).then((ok) => { if (ok) setQtyEditLineId(""); })}>Save</button>
                        <button type="button" className="quiet-button" disabled={saving} onClick={() => setQtyEditLineId("")}>Cancel</button>
                      </div>
                    ) : (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        {quantity}
                        {String(line.status) !== "RECEIVED" && <button type="button" className="quiet-button" style={{ padding: "2px 5px", minHeight: 0 }} disabled={saving} title="Change quantity" aria-label={`Change quantity of ${line.partNumber || "part"}`} onClick={() => { setQtyEditLineId(lineId); setQtyEditValue(quantity); }}><Pencil size={12} /></button>}
                      </span>
                    )}
                    {isSplitLine ? <div className="muted small-line">From stock {qtys.stockQty} · Ordered {qtys.ordered}</div> : null}
                    {hasPickedSome ? <div className="muted small-line">On pick slip {picked} of {qtys.hasOrderInfo ? decimalText(Math.max(qtys.stockQty, qtys.picked)) : quantity}</div> : null}
                    {hasReceivedSome ? <div className="muted small-line">Received {received} of {quantity}</div> : null}
                    {receivingLineId === lineId && <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
                      <input type="number" min={1} max={outstanding} value={receiveQty} onChange={(e) => setReceiveQty(e.target.value)} style={{ width: 80 }} />
                      {stockOn && qtys.stockRemaining > 0 && qtys.supplierOutstanding > 0 && qtys.hasOrderInfo && (
                        <select value={receiveSource} onChange={(e) => setReceiveSource(e.target.value as "AUTO" | "STOCK" | "ORDER")} aria-label="Where these units came from">
                          <option value="AUTO">Stock first</option>
                          <option value="STOCK">From stock</option>
                          <option value="ORDER">From supplier</option>
                        </select>
                      )}
                      <button type="button" className="quiet-button" disabled={saving || !receiveQty} onClick={() => void receivePartLine(lineId)}>Confirm</button>
                      <button type="button" className="quiet-button" disabled={saving} onClick={() => { setReceivingLineId(""); setReceiveQty(""); setReceiveSource("AUTO"); }}>Cancel</button>
                    </div>}
                    {receivingLineId === lineId && receiveStockPart > 0 ? <div className="muted small-line">Takes {receiveStockPart} from stock</div> : null}
                  </td>
                  <td data-filter-values={line.orderNumber ? String(line.orderNumber) : ""}>
                    {/* Always an editable input, matching ModApp's
                        PartLineOrderNumberField — no need to click a
                        button first. Uncontrolled (defaultValue, not
                        value) since it's one of many rows and doesn't need
                        to re-render on every keystroke; saves on blur. */}
                    {/* 2026-10-05 — user report: "when adding parts in a job,
                        doing a bulk update and adding a supplier, it does not
                        allow me to edit a supplier again." This input is
                        uncontrolled (defaultValue), and its key used to be
                        just lineId, so it never picked up a value changed
                        from OUTSIDE it — i.e. the bulk update's order
                        number. It kept showing the old (blank) text while
                        the line really had an order number, so the first
                        blur out of it looked like an edit ("" vs the stored
                        number), silently saved a blank order number back
                        over the bulk-applied one, and put the whole table
                        into `saving` (which disables the Supplier inputs)
                        right as the user clicked across to the Supplier
                        cell. Keying on the stored order number remounts the
                        input whenever the server value changes, so what it
                        shows (and compares against on blur) is always
                        current. */}
                    <input
                      key={`${lineId}:${line.orderNumber ? String(line.orderNumber) : ""}`}
                      defaultValue={line.orderNumber ? String(line.orderNumber) : ""}
                      placeholder="PO / order #"
                      disabled={saving}
                      onBlur={(e) => {
                        const next = e.target.value.trim();
                        if (next === (line.orderNumber ? String(line.orderNumber).trim() : "")) return;
                        // Queued per-row (see queueRowSave's comment above)
                        // so this can never resolve out of order with a
                        // supplier pick on the same row and clobber it.
                        void queueRowSave(lineId, () => saveOrderNumberInline(lineId, next));
                      }}
                    />
                    {/* 2026-10-05, user request: "if I pick one part which qty
                        is 2, 1 from stock and order the outstanding at another
                        supplier, how does one work?" How many of this line's
                        units are being ordered elsewhere. Defaults to the whole
                        line (less anything already taken from stock) once it
                        has an order number or supplier, so a part ordered from
                        somewhere else is never listed on a pick slip; lower it
                        to take the rest from stock. */}
                    {stockOn && qtys.hasOrderInfo && (
                      <label className="muted small-line" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                        Qty ordered
                        <input
                          key={`${lineId}:ordered:${qtys.ordered}`}
                          type="number"
                          min={1}
                          max={Math.max(qtys.quantity - qtys.issued, 1)}
                          step="any"
                          defaultValue={qtys.ordered}
                          disabled={saving}
                          style={{ width: 64 }}
                          onBlur={(e) => {
                            const next = e.target.value.trim();
                            if (!next || Number(next) === qtys.ordered) return;
                            void queueRowSave(lineId, () => saveOrderedQtyInline(lineId, next));
                          }}
                        />
                      </label>
                    )}
                  </td>
                  <td
                    className="party-selector"
                    data-filter-values={line.orderedFromSupplier?.name ? String(line.orderedFromSupplier.name) : ""}
                    onBlur={closeDropdownUnlessWithin(() => {
                      // 2026-10-02 — user request: "when typing supplier
                      // name, prefill does not pickup supplier until i
                      // press tab." Previously the ONLY way to actually
                      // attach a supplier to this line was clicking one of
                      // the dropdown buttons below — typing the name and
                      // moving on (by any means other than a lucky Tab that
                      // happened to land focus on a matching button, which
                      // read as "it only works if I press tab") saved
                      // nothing. Now, leaving this field with the typed text
                      // an exact (case-insensitive) match for one of the
                      // currently loaded options commits it automatically,
                      // same as the Order # cell beside it already commits
                      // on blur — no click required when what was typed
                      // already names a real supplier.
                      if (!supplierPickerOpenHere) return;
                      const typed = orderSupplierQuery.trim().toLowerCase();
                      const match = typed ? orderSupplierOptions.find((s) => s.name.trim().toLowerCase() === typed) : undefined;
                      if (match) { void queueRowSave(lineId, () => saveSupplierInline(lineId, match.id)); return; }
                      // 2026-10-05, user report: "trying to remove a supplier
                      // name on parts list table still not working." Emptying
                      // the box and clicking away only ever closed the picker
                      // — nothing cleared the saved supplier, and the old
                      // name came straight back. Leaving it empty on a line
                      // that has a supplier now clears it.
                      if (!typed && line.orderedFromSupplier?.id) {
                        setOrderEditLineId(""); setOrderSupplierId(""); setOrderSupplierQuery(""); setOrderSupplierOptions([]);
                        void queueRowSave(lineId, () => saveSupplierInline(lineId, ""));
                        return;
                      }
                      setOrderEditLineId(""); setOrderSupplierId(""); setOrderSupplierQuery(""); setOrderSupplierOptions([]);
                    })}
                  >
                    {/* 2026-09-15, user request: "make that the supplier
                        field is also editable without clicking the change
                        supplier button." Always an editable typeahead, no
                        "Change supplier" click first — mirrors the Order #
                        cell's always-inline pattern. orderEditLineId marks
                        which row's picker is open (see its declaration
                        above for the double-click-glitch fix this also
                        relies on). */}
                    <div ref={supplierPickerOpenHere ? supplierBoxRef : undefined}><Search size={13} /><input
                      value={supplierPickerOpenHere ? orderSupplierQuery : (line.orderedFromSupplier?.name || "")}
                      onFocus={() => { setOrderEditLineId(lineId); setOrderSupplierQuery(line.orderedFromSupplier?.name || ""); setOrderSupplierId(""); }}
                      onChange={(e) => { setOrderSupplierQuery(e.target.value); setOrderSupplierId(""); }}
                      placeholder="Search active supplier"
                    />{line.orderedFromSupplier?.id && !supplierPickerOpenHere ? <button type="button" className="table-action" title="Remove supplier" aria-label={`Remove supplier from ${line.partNumber}`} disabled={saving} onClick={() => void queueRowSave(lineId, () => saveSupplierInline(lineId, ""))}><X size={12} /></button> : null}</div>
                    {supplierPickerOpenHere && orderSupplierOptions.length > 0 && supplierDropPos && <div className="selector-results" style={{ position: "fixed", left: supplierDropPos.left, width: supplierDropPos.width, top: supplierDropPos.top ?? "auto", bottom: supplierDropPos.bottom ?? "auto", maxHeight: supplierDropPos.maxHeight, zIndex: 40 }}>{orderSupplierOptions.map((s) => <button key={s.id} type="button" onClick={() => void queueRowSave(lineId, () => saveSupplierInline(lineId, s.id))}><strong>{s.name}</strong></button>)}</div>}
                  </td>
                  <td data-filter-values={partStatusLabel(text(line.status), stockOn)}>
                    <span className={`jw-pill ${partTone(line.status)}`}>{partStatusLabel(text(line.status), stockOn)}</span>
                    {/* 2026-09-29, user request: moved from under the part
                        number to here, under Status — see partStockOnHand's
                        own comment above for what this shows and why. */}
                    {(() => {
                      const onHand = partStockOnHand(line.part);
                      if (onHand == null) return null;
                      const reserved = partStockReserved(line.part) ?? 0;
                      return <div className="muted small-line" style={onHand <= 0 ? { color: "var(--danger)", fontWeight: 700 } : undefined}>In stock: {onHand}{onHand > 0 ? <>, reserved: {reserved}</> : null}</div>;
                    })()}
                  </td>
                  <td data-filter-values={line.notes ? String(line.notes).trim().slice(0, 60) : ""}>
                    {/* 2026-10-12, user request: "add a column to write a note
                        per part number (next to status column on the right)".
                        Always an editable box, saved when you click away. Keyed
                        on the stored note so it shows the saved value after a
                        reload of the job. */}
                    <textarea
                      key={`${lineId}:notes:${line.notes ? String(line.notes) : ""}`}
                      rows={2}
                      style={{ boxSizing: "border-box", width: "100%", minWidth: 170, font: "inherit", fontSize: 13, padding: "6px 8px", border: "1px solid var(--ink-150)", borderRadius: 6, resize: "vertical", background: "#fff" }}
                      maxLength={1000}
                      defaultValue={line.notes ? String(line.notes) : ""}
                      placeholder="Add a note"
                      aria-label={`Note for ${line.partNumber || "part"}`}
                      onBlur={(e) => {
                        const next = e.target.value.trim();
                        if (next === (line.notes ? String(line.notes).trim() : "")) return;
                        void queueRowSave(lineId, () => saveNotesInline(lineId, next));
                      }}
                    />
                  </td>
                  <td className="actions">
                    <div className="jw-row-actions">
                      {outstanding > 0 && receivingLineId !== lineId && <button type="button" className="jw-row-primary" disabled={saving} onClick={() => { setReceivingLineId(lineId); setReceiveQty(String(outstanding)); setReceiveSource("AUTO"); }}>{hasReceivedSome ? "Receive outstanding" : "Mark received"}</button>}
                      <ActionMenu
                        variant="icon"
                        ariaLabel={`More actions for ${line.partNumber || "part"}`}
                        items={[
                          ...(hasReceivedSome ? [{ key: "undo", label: "Undo receive", onSelect: () => void unreceivePartLine(lineId), disabled: saving }] : []),
                          { key: "remove", label: "Remove part", danger: true, dividerBefore: hasReceivedSome, onSelect: () => void removePartLineRow(lineId) },
                        ] satisfies ActionMenuItem[]}
                      />
                    </div>
                  </td>
                </tr>;
              })}
              {job.partLines.length === 0 && <tr><td colSpan={bulkEditMode ? 8 : 7} className="table-state compact-empty-state">No parts on this job yet.</td></tr>}
              {job.partLines.length > 0 && visiblePartLines.length === 0 && <tr><td colSpan={bulkEditMode ? 8 : 7} className="table-state compact-empty-state">{q ? <>No parts match &quot;{partSearchQuery}&quot;{partFilter !== "all" ? " in this filter" : ""}.</> : "No parts match this filter."}</td></tr>}
            </tbody></table></div>
            {job.partLines.length > 0 && (
              <div className="jw-parts-footer">
                <strong>{partCounts.total} {partCounts.total === 1 ? "part" : "parts"}</strong>
                {summaryParts(partCounts, "not yet ordered").map((part) => <span key={part}>{part}</span>)}
              </div>
            )}
            </>
              );
            })()}
            {job.partLines.length > 0 && rfqAccess === "FULL" && (
              <div className="detail-actions" style={{ borderTop: "1px solid var(--ink-150)" }}>
                <button type="button" className="section-action-button" onClick={() => setShowRfqPopup(true)}><Mail size={15} /> Request quotes from suppliers</button>
              </div>
            )}
          </section>
  ) : null;

  const pickSlipsSection = job ? (
          <section className="detail-panel">
            <header>
              <div><h2>Generated pick slips</h2><p>Every picking slip created for this job so far.</p></div>
              {job.partLines.length > 0 && (
                <button type="button" className="section-action-button" disabled={creatingPickSlip} onClick={() => void createJobPickSlip()}>{creatingPickSlip ? <Loader2 className="spin" size={14} /> : null} {creatingPickSlip ? "Creating…" : "Create picking slip"}</button>
              )}
            </header>
            {/* 2026-09-16 — result banner for "Create picking slip" above:
                picks this job's own outstanding parts against warehouse
                stock in place (see createPickSlipForJob's comment) rather
                than sending the user to Stock Levels to search for this
                job. Shown right under the header, next to the button that
                triggered it — same "don't bury feedback at the top of a
                very long page" fix applied elsewhere on this page. */}
            {pickSlipError ? <div className="inline-error">{pickSlipError}</div> : null}
            {pickSlipResult ? (
              <div className="inline-success" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span>
                  {pickSlipResult.pickedCount > 0
                    ? `Listed ${pickSlipResult.pickedCount} part line${pickSlipResult.pickedCount === 1 ? "" : "s"} to pick from stock. Stock is taken off the shelf when each part is marked received.`
                    : "No stock was available to list right now (parts ordered from a supplier are skipped)."}
                  {pickSlipResult.outstandingCount > 0 ? ` ${pickSlipResult.outstandingCount} line${pickSlipResult.outstandingCount === 1 ? "" : "s"} still outstanding.` : ""}
                  {(pickSlipResult.skipped || []).length > 0 ? <span style={{ display: "block", marginTop: 4 }}>{(pickSlipResult.skipped || []).map((k) => `${k.partNumber}: not listed because ${k.reason}.`).join(" ")}</span> : null}
                </span>
                {pickSlipResult.pickSlip ? (
                  <span style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="quiet-button" onClick={() => { const slip = pickSlipResult.pickSlip!; void offerToSave(printJobPickSlip(slip), "PICK_SLIP", () => pickSlipSpec(slip)); }}><Printer size={13} /> Print</button>
                    <button type="button" className="quiet-button" disabled={cancellingPickSlipId === pickSlipResult.pickSlip.id} onClick={() => void cancelJobPickSlip(pickSlipResult.pickSlip!.id)}>{cancellingPickSlipId === pickSlipResult.pickSlip.id ? <Loader2 className="spin" size={13} /> : <X size={13} />} {cancellingPickSlipId === pickSlipResult.pickSlip.id ? "Deleting…" : "Delete"}</button>
                  </span>
                ) : null}
              </div>
            ) : null}
            {/* 2026-09-29 — user request: "make viewing already created
                pickslips visible within the job self." Persistent list of
                every picking slip ever created for this job (unlike the
                banner above, which only shows the one just created this
                visit) — see jobPickSlips' own comment near its useState
                for why this needs its own fetch rather than riding along
                on job's own GET. Collapsed away entirely once there's
                nothing to show and nothing still loading, so a job with no
                picking history doesn't grow an empty section. */}
            {/* 2026-09-29 — user request: "deleted pickslips must delete
                completely from the system." Delete now genuinely removes
                the PickSlip row (see cancelPickSlip's own comment in
                inventory/service.ts), so every row this list can ever
                show is by definition still active — no more Status
                column/pill, which only ever existed to distinguish a
                soft-cancelled row from an active one. */}
            {jobPickSlipsError ? <div className="inline-error">{jobPickSlipsError}</div> : null}
            {jobPickSlipsLoading || jobPickSlips.length > 0 ? (
              <div className="data-table-wrap" style={{ margin: "0 14px 10px" }}>
                <table className="data-table">
                  <thead><tr><th>Pick slip</th><th>Status</th><th>Lines</th><th className="actions">Actions</th></tr></thead>
                  <tbody>
                    {jobPickSlipsLoading ? (
                      <tr><td colSpan={4} className="table-state compact-empty-state"><Loader2 className="spin" size={16} /> Loading…</td></tr>
                    ) : (
                      jobPickSlips.map((ps, index) => (
                        <tr key={ps.id}>
                          <td>Pickslip {jobPickSlips.length - index} — {new Date(ps.createdAt).toLocaleString()}</td>
                          <td><PickSlipStateBadge state={ps.pickState} pickedLines={ps.pickedLines} totalLines={ps.lines.length} /></td>
                          <td>{ps.lines.length}</td>
                          <td className="actions">
                            <button type="button" className="table-action" onClick={() => void offerToSave(printJobPickSlip(ps), "PICK_SLIP", () => pickSlipSpec(ps))}><Printer size={13} /> Print</button>
                            <button type="button" className="table-action" disabled={cancellingPickSlipId === ps.id} onClick={() => void cancelJobPickSlip(ps.id)}>
                              {cancellingPickSlipId === ps.id ? <Loader2 className="spin" size={13} /> : <X size={13} />} {cancellingPickSlipId === ps.id ? "Deleting…" : "Delete"}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : jobPickSlipsLoading ? null : (
              <p className="table-state compact-empty-state">No picking slips have been generated for this job yet.</p>
            )}
          </section>
  ) : null;

  const followUpSection = job && !mechanicFieldsLocked ? (
          <section className="detail-panel">
            <header><div><h2>Parts follow-up</h2><p>Chase every supplier with outstanding ordered parts on this job — one email per supplier listing everything still outstanding from them.</p></div></header>
            {/* 2026-09-16, user request: "Parts Follow up still does not show
                suppliers that have outstanding parts, like ModApp." Lists the
                same per-supplier breakdown ModApp's PartsFollowUpButton.tsx
                shows as a card per supplier, before anything is sent, with a
                per-supplier "Follow up" button alongside the bulk one below. */}
            {partsFollowupGroups.length > 0 && (
              <div className="drawer-fields" style={{ marginTop: 4 }}>
                {partsFollowupGroups.map((g) => (
                  <div key={g.supplierId} className="wide" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                    <span>
                      <strong>{g.supplierName}</strong> — {g.count} line{g.count === 1 ? "" : "s"} outstanding
                      {g.overdueDays >= 7 && <span style={{ color: "var(--danger)", fontWeight: 700, marginLeft: 8 }}>Overdue — ordered {g.overdueDays} day{g.overdueDays === 1 ? "" : "s"} ago</span>}
                    </span>
                    {g.supplierId !== "unknown" && <button type="button" className="quiet-button" disabled={saving} onClick={() => void sendPartsFollowup(g.supplierId)}><Mail size={13} /> Follow up</button>}
                  </div>
                ))}
              </div>
            )}
            <footer className="detail-actions"><button type="button" className="section-action-button" disabled={saving || partsFollowupGroups.length === 0} onClick={() => void sendPartsFollowup()}><Mail size={15} /> Send follow-up to outstanding suppliers</button></footer>
            {/* 2026-09-15, user request: "error message when clicking
                button is not noticeable, make red text to get attention to
                it." The shared `error` state already renders once at the
                very top of the page (well above this section, easy to
                miss after clicking a button down here) — repeated here,
                bold and right next to the button that triggered it. */}
            {error && <p style={{ color: "var(--danger)", fontWeight: 700, marginTop: 8 }}>{error}</p>}
          </section>
  ) : null;

  const outworkSectionInner = job ? (
          <section className="detail-panel">
            <header>
              <div><h2>Outwork</h2><p>Components sent out to a supplier for outwork (machining, sandblasting, plating) — tracked until they come back.</p></div>
              <button type="button" className="section-action-button" onClick={() => setShowOutworkPopup(true)}><Plus size={15} /> Record outwork</button>
            </header>
            {showOutworkPopup && (
              <div className="drawer-backdrop" role="dialog" aria-modal="true">
                <aside className="form-drawer compact-dialog job-editor-drawer">
                  <header><div><h2>Record outwork</h2><p>Send components out to a supplier for outwork.</p></div><button type="button" onClick={() => setShowOutworkPopup(false)} aria-label="Close dialog"><X size={18} /></button></header>
                  <div className="drawer-fields">
                    <label className="party-selector" onBlur={closeDropdownUnlessWithin(() => setOutworkSupplierPickerOpen(false))}><span>Supplier</span><div><Search size={15} /><input value={outworkSupplierQuery} onChange={(e) => { setOutworkSupplierQuery(e.target.value); setOutworkSupplierId(""); setOutworkSupplierPickerOpen(true); }} onFocus={() => setOutworkSupplierPickerOpen(true)} placeholder="Search active supplier" /></div>{outworkSupplierPickerOpen && outworkSupplierQuery.trim().length >= 2 && <div className="selector-results">{outworkSupplierOptions.map((s) => <button key={s.id} type="button" onClick={() => { setOutworkSupplierId(s.id); setOutworkSupplierQuery(s.name); setOutworkSupplierOptions([]); setOutworkSupplierPickerOpen(false); }}><strong>{s.name}</strong></button>)}<button type="button" disabled={outworkCreatingSupplier} onClick={() => void createOutworkSupplier()}><Plus size={13} style={{ verticalAlign: "-2px" }} /> {outworkCreatingSupplier ? "Creating…" : `Create supplier "${outworkSupplierQuery.trim()}"`}</button></div>}</label>
                    <label><span>Date sent out</span><input type="date" value={outworkDateSentOut} onChange={(e) => setOutworkDateSentOut(e.target.value)} /></label>
                    <div className="wide">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span>Items being sent</span>
                        <button type="button" className="quiet-button" onClick={addOutworkRow}><Plus size={14} /> Add line</button>
                      </div>
                      {outworkLines.map((row) => <div key={row.id} style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
                        <input value={row.description} onChange={(e) => updateOutworkRow(row.id, "description", e.target.value)} placeholder="e.g. Compressor housing" style={{ flex: 1 }} />
                        <input type="number" min={1} value={row.quantity} onChange={(e) => updateOutworkRow(row.id, "quantity", e.target.value)} style={{ width: 80 }} />
                        <ItemSelect items={linkItems} jobNumber={itemJobNumber} value={row.itemId ?? ""} onChange={(next) => updateOutworkRow(row.id, "itemId", next)} ariaLabel="Item this line is for" />
                        {outworkLines.length > 1 && <button type="button" className="table-action danger" onClick={() => removeOutworkRow(row.id)}>Remove</button>}
                      </div>)}
                    </div>
                  </div>
                  <footer className="detail-actions"><button type="button" className="gold-button" disabled={saving || !outworkSupplierId} onClick={() => void submitOutwork()}><Plus size={15} /> Record outwork</button></footer>
                </aside>
              </div>
            )}
            {/* Days outstanding sits immediately left of Status, and Notes
                immediately right of it — both added 2026-09-10 at the
                user's request ("next to status field" / "next to Status on
                the left side"), see outworkDaysOutstanding() above. */}
            <ItemFilterBar items={linkItems} jobNumber={itemJobNumber} value={activeItemFilter} onChange={setItemFilter} count={(f) => job.outworkItems.filter((i) => matchesItemFilter(i.itemId, f)).length} />
            <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Description</th><th>Qty</th><th>Supplier</th><th>Sent / received</th><th>Days outstanding</th><th>Status</th><th>Notes</th><th></th></tr></thead><tbody>
              {job.outworkItems.filter((item) => matchesItemFilter(item.itemId, activeItemFilter)).map((item) => {
                const editing = editingOutworkId === String(item.id);
                if (editing) {
                  return <tr key={item.id}>
                    <td><input value={editOutworkDescription} onChange={(e) => setEditOutworkDescription(e.target.value)} /><ItemSelect items={linkItems} jobNumber={itemJobNumber} value={editOutworkItemId} onChange={setEditOutworkItemId} ariaLabel="Item this line is for" /></td>
                    <td><input type="number" min={1} value={editOutworkQuantity} onChange={(e) => setEditOutworkQuantity(e.target.value)} style={{ width: 70 }} /></td>
                    <td className="party-selector" onBlur={closeDropdownUnlessWithin(() => setEditOutworkSupplierPickerOpen(false))}><div><Search size={14} /><input value={editOutworkSupplierQuery} onChange={(e) => { setEditOutworkSupplierQuery(e.target.value); setEditOutworkSupplierId(""); setEditOutworkSupplierPickerOpen(true); }} onFocus={() => setEditOutworkSupplierPickerOpen(true)} placeholder="Search active supplier" /></div>{editOutworkSupplierPickerOpen && editOutworkSupplierQuery.trim().length >= 2 && <div className="selector-results">{editOutworkSupplierOptions.map((s) => <button key={s.id} type="button" onClick={() => { setEditOutworkSupplierId(s.id); setEditOutworkSupplierQuery(s.name); setEditOutworkSupplierOptions([]); setEditOutworkSupplierPickerOpen(false); }}><strong>{s.name}</strong></button>)}<button type="button" disabled={editOutworkCreatingSupplier} onClick={() => void createEditOutworkSupplier()}><Plus size={12} style={{ verticalAlign: "-2px" }} /> {editOutworkCreatingSupplier ? "Creating…" : `Create supplier "${editOutworkSupplierQuery.trim()}"`}</button></div>}</td>
                    {/* 2026-10-01, user request ("be able to edit receive
                        date like sent date") — Date received added
                        alongside Date sent out, same cell as the "Sent /
                        received" column shows both as stacked muted lines
                        in the non-editing row below. Clearing this reverts
                        the item to SENT_OUT, setting it marks RECEIVED —
                        see editOutworkItem's comment in @/lib/jobs/service. */}
                    <td className="outwork-edit-dates">
                      <div className="outwork-edit-date-row"><span>Sent</span><input type="date" value={editOutworkDateSentOut} onChange={(e) => setEditOutworkDateSentOut(e.target.value)} /></div>
                      <div className="outwork-edit-date-row"><span>Received</span><input type="date" value={editOutworkDateReceived} onChange={(e) => setEditOutworkDateReceived(e.target.value)} /></div>
                    </td>
                    <td>{outworkDaysOutstanding(item)}</td>
                    <td><span className={`status-pill ${item.status === "RECEIVED" ? "" : "neutral"}`}>{text(item.status).replaceAll("_", " ")}</span></td>
                    <td><input value={editOutworkNotes} onChange={(e) => setEditOutworkNotes(e.target.value)} placeholder="Note" style={{ width: 140 }} /></td>
                    <td className="actions">
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                        <button type="button" className="table-action" disabled={saving || !editOutworkSupplierId || !editOutworkDescription.trim()} onClick={() => void saveOutworkEdit(String(item.id))}>Save</button>
                        <button type="button" className="table-action" disabled={saving} onClick={cancelEditOutwork}>Cancel</button>
                      </div>
                    </td>
                  </tr>;
                }
                return <tr key={item.id}>
                  <td><ItemChip items={linkItems} jobNumber={itemJobNumber} itemId={item.itemId} /><strong>{text(item.description)}</strong></td>
                  <td>{decimalText(item.quantity)}</td>
                  <td>{text(item.supplier?.name)}</td>
                  <td>
                    {item.dateSentOut ? <div className="muted small-line">Sent {new Date(String(item.dateSentOut)).toLocaleDateString("en-ZA")}</div> : null}
                    {item.dateReceived ? <div className="muted small-line">Received {new Date(String(item.dateReceived)).toLocaleDateString("en-ZA")}</div> : null}
                  </td>
                  <td>{outworkDaysOutstanding(item)}</td>
                  <td><span className={`status-pill ${item.status === "RECEIVED" ? "" : "neutral"}`}>{text(item.status).replaceAll("_", " ")}</span></td>
                  <td className="muted small-line">{text(item.notes)}</td>
                  <td className="actions">
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      {item.status === "SENT_OUT" && <button type="button" className="table-action" disabled={saving} onClick={() => void markOutworkReceived(String(item.id))}>Mark received</button>}
                      {item.status === "RECEIVED" && <button type="button" className="table-action" disabled={saving} onClick={() => void unmarkOutworkReceived(String(item.id))}>Undo receive</button>}
                      <button type="button" className="table-action" onClick={() => openDeliveryNoteForItem(item)}>View delivery note</button>
                      <button type="button" className="table-action" disabled={saving} onClick={() => startEditOutwork(item)}>Edit</button>
                      <button type="button" className="table-action danger" onClick={() => void deleteOutworkRow(String(item.id))}>Remove</button>
                    </div>
                  </td>
                </tr>;
              })}
              {job.outworkItems.length === 0 && <tr><td colSpan={8} className="table-state compact-empty-state">No outwork recorded on this job yet.</td></tr>}
              {job.outworkItems.length > 0 && !job.outworkItems.some((item) => matchesItemFilter(item.itemId, activeItemFilter)) && <tr><td colSpan={8} className="table-state compact-empty-state">No outwork for this item.</td></tr>}
            </tbody></table></div>
          </section>
  ) : null;

  // 2026-10-27, user request (Mechanic view): Photos and Attachments are two separate sections. A mechanic only ever gets
  // Photos (the server leaves the Attachments out of what it sends them as well).
  const photoFiles = job ? job.attachments.filter((file) => Boolean(file.isPhoto) && matchesItemFilter(file.itemId, activeItemFilter)) : [];
  const documentFiles = job ? job.attachments.filter((file) => !file.isPhoto && matchesItemFilter(file.itemId, activeItemFilter)) : [];
  const fileRows = (files: JobAttachmentRow[], emptyText: string) => (
              <div className="record-list">
                {files.length === 0 && <div className="table-state compact-empty-state">{emptyText}</div>}
                {files.map((file) => {
                  const fileId = String(file.id);
                  const isEditingNote = editingAttachmentId === fileId;
                  return (
                  <article key={fileId}>
                    {file.isPhoto ? <div className="record-icon"><Camera size={14} /></div> : <span className={`jfu-badge ${fileBadge(String(file.fileName), file.mimeType).tone}`}>{fileBadge(String(file.fileName), file.mimeType).label}</span>}
                    <div>
                      <strong><button type="button" className="table-action" onClick={() => void viewAttachment(fileId)}>{text(file.fileName)}</button></strong>
                      <AttachmentTagChip tag={file.tag ? String(file.tag) : null} isPhoto={Boolean(file.isPhoto)} canEdit={!viewOnly && (!mechanicFieldsLocked || Boolean(file.isPhoto))} busy={saving} onChange={(next) => void setAttachmentTag(fileId, next)} />
                      <span>{file.sizeBytes ? formatFileSize(Number(file.sizeBytes)) : "—"} · {file.createdBy?.displayName || "System"}</span>
                      {isEditingNote ? (
                        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
                          <input value={editingAttachmentNotes} onChange={(e) => setEditingAttachmentNotes(e.target.value)} placeholder="What is this file?" style={{ flex: 1 }} />
                          <button type="button" className="quiet-button" disabled={savingAttachmentNotes} onClick={() => { setEditingAttachmentId(""); setEditingAttachmentNotes(""); }}>Cancel</button>
                          <button type="button" className="gold-button" disabled={savingAttachmentNotes} onClick={() => void saveAttachmentNotes(fileId)}>{savingAttachmentNotes ? "Saving…" : "Save"}</button>
                        </div>
                      ) : (
                        <span>{file.notes ? text(file.notes) : <em className="muted">No note</em>} <button type="button" className="table-action" title="Edit note" aria-label="Edit note" onClick={() => { setEditingAttachmentId(fileId); setEditingAttachmentNotes(file.notes ? String(file.notes) : ""); }}><Pencil size={12} /></button></span>
                      )}
                      <ItemLinkControl items={linkItems} jobNumber={itemJobNumber} itemId={file.itemId} canEdit={!viewOnly && (!mechanicFieldsLocked || Boolean(file.isPhoto))} busy={saving} onChange={(next) => void linkRecordToItem("attachment", fileId, next)} subject={String(file.fileName)} />
                    </div>
                    <span>{file.createdAt ? new Date(String(file.createdAt)).toLocaleDateString("en-ZA") : "—"}</span>
                    <button type="button" className="table-action" onClick={() => void viewAttachment(fileId)}><Download size={14} /> Download</button>
                    <button type="button" className="table-action danger" onClick={() => void deleteAttachment(fileId)}>Delete</button>
                  </article>
                  );
                })}
              </div>
  );

  const photosSection = job ? (
            <section className="detail-panel">
              <header>
                <div><h2>Photos</h2><p>Pictures of the job, such as the machine, the fault or the serial plate.</p></div>
              </header>
              <ItemFilterBar items={linkItems} jobNumber={itemJobNumber} value={activeItemFilter} onChange={setItemFilter} count={(f) => job.attachments.filter((a) => a.isPhoto && matchesItemFilter(a.itemId, f)).length} />
              {!viewOnly && (
                <div className="jfu-wrap">
                  <div className="drawer-fields jfu-item-row">
                    <ItemField items={linkItems} jobNumber={itemJobNumber} value={photoItemId} onChange={setPhotoItemId} disabled={photoUploading} label="For item" />
                  </div>
                  <JobFileUploader kind="photo" disabled={saving} uploadOne={(entry) => uploadOneAttachment(true, entry)} onBusyChange={setPhotoUploading} onDone={() => load(true)} />
                </div>
              )}
              {fileRows(photoFiles as JobAttachmentRow[], "No photos added yet.")}
            </section>
  ) : null;

  const attachmentsSection = job && tenantRole !== "USER" ? (
            <section className="detail-panel">
              <header>
                <div><h2>Attachments</h2><p>Documents and other files kept with this job.</p></div>
                <ViewFolderButton jobId={job.id} jobLabel={job.jobNumber || job.draftNumber} />
              </header>
              <ItemFilterBar items={linkItems} jobNumber={itemJobNumber} value={activeItemFilter} onChange={setItemFilter} count={(f) => job.attachments.filter((a) => !a.isPhoto && matchesItemFilter(a.itemId, f)).length} />
              {!viewOnly && (
                <div className="jfu-wrap">
                  <div className="drawer-fields jfu-item-row">
                    <ItemField items={linkItems} jobNumber={itemJobNumber} value={attachmentItemId} onChange={setAttachmentItemId} disabled={attachmentUploading} label="For item" />
                  </div>
                  <JobFileUploader kind="document" disabled={saving} uploadOne={(entry) => uploadOneAttachment(false, entry)} onBusyChange={setAttachmentUploading} onDone={() => load(true)} />
                </div>
              )}
              {fileRows(documentFiles as JobAttachmentRow[], "No attachments uploaded yet.")}
            </section>
  ) : null;

  // 2026-10-29, Engineering item view: the Activity tab reads like the item mockup - "Today 09:12 / 29 Oct" in a left column, the
  // entry beside it - and follows the selected item (its own entries plus the job-wide ones), always open.
  const activityWhen = (value: unknown) => {
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) return "";
    const now = new Date();
    if (date.toDateString() === now.toDateString()) return `Today ${date.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
  };
  const visibleActivities = job ? job.activities.filter((activity) => activityMatchesItemFilter(activity.metadata, activeItemFilter)) : [];
  const activitySection = job && !mechanicFieldsLocked ? (
          <section className="detail-panel">
            <header>
              <div><h2>Activity history</h2><p>{itemsListOn && selectedItem ? `Entries for ${itemTag(job.jobNumber, selectedItem.sequence)} and the whole job.` : "Chronological workflow history from the Jobs service."}</p></div>
              {!itemsListOn && <button type="button" className="section-action-button" onClick={() => setShowActivityHistory((v) => !v)}>{showActivityHistory ? "Hide" : "View activity history"}</button>}
            </header>
            {(showActivityHistory || itemsListOn) && (
              <div className={itemsListOn ? "history-list jw-activity" : "history-list"}>{visibleActivities.map((activity) => <article key={activity.id}><strong>{text(activity.description)}</strong><span>{itemsListOn ? (activity.actor?.displayName || "System") : `${text(activity.type).replaceAll("_", " ")} · ${activity.actor?.displayName || "System"}`}</span><time title={new Date(String(activity.createdAt)).toLocaleString("en-ZA")}>{itemsListOn ? activityWhen(activity.createdAt) : new Date(String(activity.createdAt)).toLocaleString("en-ZA")}</time></article>)}
              {visibleActivities.length === 0 && <p className="table-state compact-empty-state">No activity recorded yet.</p>}</div>
            )}
          </section>
  ) : null;

  // ---------------------------------------------------------------------
  // 2026-10-06 — Field service job layout. Only jobs whose saved type is
  // FIELD_SERVICE use it (every other type keeps the layout above/below
  // unchanged). Built from the same section consts as the standard layout,
  // arranged as a main column + a sidebar.
  // ---------------------------------------------------------------------
  const fieldHoursParts = [form.fieldHoursNormal, form.fieldHoursOvertime, form.fieldHoursTravelled];
  const fieldHoursTotal = fieldHoursParts.every((value) => !value) ? "" : String(Math.round(fieldHoursParts.reduce((sum, value) => sum + (Number(value) || 0), 0) * 100) / 100);
  const fieldSiteLine = (form.siteAddress || form.fieldSite || "").split("\n")[0];

  const workRequestedSection = job && fieldLayout ? (
    <section className="detail-panel">
      <header><div><h2>Work requested</h2><p>What the customer wants done, and the machine it is on.</p></div></header>
      <fieldset disabled={mechanicFieldsLocked} className="unstyled-fieldset">
      <div className="drawer-fields">
        <label><span>Job type *</span><select value={shownJobType} disabled={mode === "detail" && jobItemRows.length > 0 && (!selectedItem || saving)} title={multiTypeEdit ? "Changes the type of the job that is open." : undefined} onChange={(e) => (multiTypeEdit ? void changeOpenJobType(e.target.value) : updateField("type", e.target.value))}>{jobTypeChoices.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {previousJobField}
        {warrantyTickbox}
        <label className="wide"><span>Job description</span><textarea rows={3} value={form.description} onChange={(e) => updateField("description", e.target.value)} /></label>
        <p className="field-subhead wide">Machine / component</p>
        {mode === "detail" && selectedItem && jobItemRows.length > 0 ? (
          <ItemMachineFields key={selectedItem.id} jobId={job.id} item={selectedItem} disabled={mechanicFieldsLocked} onSaved={() => load(true)} onError={setError} />
        ) : fieldMachineFields}
      </div>
      </fieldset>
    </section>
  ) : null;

  // Industry builds step C: Outwork hides when its module is off and the job has none; otherwise read-only.
  const outworkSection = job && (outworkAccess !== "DENIED" || job.outworkItems.length > 0) ? (
    <fieldset disabled={outworkAccess !== "FULL" || viewOnly} className="unstyled-fieldset">{outworkSectionInner}</fieldset>
  ) : null;

  // 2026-10-16, Specifications module (Engineering Business): the Dimensional Size Report. Hidden when the module is off.
  const specificationsAccess = accessOf("SPECIFICATIONS");
  const specificationsSection = job && specificationsAccess !== "DENIED" ? (
    <JobDimensionReports
      items={linkItems}
      jobNumber={itemJobNumber}
      itemFilter={activeItemFilter}
      onItemFilter={setItemFilter}
      jobId={job.id}
      jobLabel={String(job.jobNumber || job.draftNumber || "")}
      defaultComponent={String(form.component || "")}
      canEdit={specificationsAccess === "FULL" && tenantPermissions.has("JOBS_EDIT")}
      canManageForm={specificationsAccess === "FULL" && tenantPermissions.has("COMPANY_SETTINGS_EDIT")}
      onChanged={() => void load(true)}
    />
  ) : null;

  // 2026-11-07, Testing Reports module: the job's dyno test sheets. Hidden when the module is off or the user has no Testing access.
  const testingAccess = accessOf("TESTING_REPORTS");
  const testingSection = job && testingAccess !== "DENIED" && tenantPermissions.has("TESTING_VIEW") ? (
    <JobTestingCard
      jobId={job.id}
      jobLabel={String(job.jobNumber || job.draftNumber || "")}
      canEdit={testingAccess === "FULL" && tenantPermissions.has("TESTING_EDIT")}
      canManage={testingAccess === "FULL" && tenantPermissions.has("TESTING_MANAGE")}
    />
  ) : null;

  // 2026-11-25, Failure Reports module: the job's photo failure reports. Hidden when the module is off for the company or user.
  const failureAccess = accessOf("FAILURE_REPORTS");
  const failureReportsSection = job && failureAccess !== "DENIED" && tenantPermissions.has("JOBS_VIEW") ? (
    <JobFailureReportsCard
      jobId={job.id}
      jobLabel={String(job.jobNumber || job.draftNumber || "")}
      canEdit={failureAccess === "FULL" && tenantPermissions.has("JOBS_EDIT")}
    />
  ) : null;

  const fieldServiceSection = job && fieldLayout ? (
    <section className="detail-panel">
      <header><div><h2>Field service</h2><p>Who is going, when, and what was done.</p></div></header>
      <fieldset disabled={mechanicFieldsLocked || fieldAccess !== "FULL"} className="unstyled-fieldset">
      <div className="drawer-fields">
        <label><span>Technician</span><input value={form.fieldTechnician} onChange={(e) => updateField("fieldTechnician", e.target.value)} /></label>
        <label><span>Vehicle</span><input value={form.fieldVehicle} onChange={(e) => updateField("fieldVehicle", e.target.value)} /></label>
        <label><span>Scheduled date</span><input type="date" value={form.fieldScheduledDate} onChange={(e) => updateField("fieldScheduledDate", e.target.value)} /></label>
        <label><span>Kms travelled</span><input type="number" min="0" value={form.kmsTravelled} onChange={(e) => updateField("kmsTravelled", e.target.value)} /></label>
        <label><span>Hours worked, normal time</span><input type="number" min="0" step="0.25" value={form.fieldHoursNormal} onChange={(e) => updateField("fieldHoursNormal", e.target.value)} /></label>
        <label><span>Hours worked, overtime</span><input type="number" min="0" step="0.25" value={form.fieldHoursOvertime} onChange={(e) => updateField("fieldHoursOvertime", e.target.value)} /></label>
        <label><span>Hours travelled</span><input type="number" min="0" step="0.25" value={form.fieldHoursTravelled} onChange={(e) => updateField("fieldHoursTravelled", e.target.value)} /></label>
        <label><span>Total hours</span><input readOnly value={fieldHoursTotal} className="field-readonly" aria-label="Total hours (calculated)" /></label>
        <p className="field-subhead wide">Work performed</p>
        <label className="wide"><span>Report</span><textarea rows={5} placeholder="Findings / cause of failure" value={form.fieldReport} onChange={(e) => updateField("fieldReport", e.target.value)} /></label>
        <label className="wide"><span>Work done</span><textarea rows={3} value={form.fieldWorkDone} onChange={(e) => updateField("fieldWorkDone", e.target.value)} /></label>
        <label className="wide"><span>Recommendations</span><textarea rows={3} value={form.fieldRecommendations} onChange={(e) => updateField("fieldRecommendations", e.target.value)} /></label>
        <label className="inline-check"><input type="checkbox" checked={form.fieldFollowUp === "true"} onChange={(e) => updateField("fieldFollowUp", e.target.checked ? "true" : "")} /><span>Follow-up visit needed</span></label>
        {form.fieldFollowUp === "true" && <label><span>Follow-up date</span><input type="date" value={form.fieldFollowUpDate} onChange={(e) => updateField("fieldFollowUpDate", e.target.value)} /></label>}
      </div>
      </fieldset>
    </section>
  ) : null;

  // Industry builds step C: the whole Parts tab is hidden when Job parts & ordering is off and the job has no
  // parts; with parts already on it, it stays but read-only.
  const partsReadOnly = partsAccess !== "FULL" || viewOnly;
  const showPartsBlock = !!job && (partsAccess !== "DENIED" || job.partLines.length > 0);
  const partsPanel = job && showPartsBlock ? (
    <div className="jw-panel">
      {partsReadOnly && <p className="muted small-line" style={{ margin: "0 0 8px" }}>Job parts &amp; ordering is switched off for this company, so the parts already on this job are read-only.</p>}
      <fieldset disabled={partsReadOnly} className="unstyled-fieldset">{partsListSection}</fieldset>
    </div>
  ) : null;

  // Field service jobs: the Overview tab is the customer / work requested / field service sections plus notes and commercial details.
  const fieldOverview = job && fieldLayout ? (
    <div className="field-job-layout">
      <div className="field-job-grid">
        <div className="field-job-main">
          <div className="job-edit-grid field-stack">{customerSection}{workRequestedSection}{fieldServiceSection}</div>
        </div>
        <div className="field-job-side">
          <div className="job-edit-grid field-stack">{notesSection}{commercialSection}</div>
        </div>
      </div>
    </div>
  ) : null;

  // ---------------------------------------------------------------------
  // 2026-10-27 — job screen redesign (design A): header card, key facts, tabs.
  // ---------------------------------------------------------------------
  const hasPexPanel = !!job && !fieldLayout && (
    (job.type === "PEX_SUPPLY" && !!job.pexAsSupply) ||
    (canSendToPex && !job.pexAsSupply && !job.pexAsReturn) ||
    (pexAllocatedDirect && job.type !== "PEX_RETURN" && canSendToPex && !job.pexAsReturn?.consumedByJob) ||
    (job.type === "PEX_RETURN" && !!job.pexAsReturn)
  );
  // 2026-11-11: the Warranty tab and pill follow the tickbox as it is clicked, not only once the saved job comes back.
  const warrantyOn = !!job && jobIsWarranty({ type: form.type || job.type, isWarranty: form.isWarranty === "true" });
  // 2026-12-01: the PEX return jobs linked to this supply job (one or more).
  const pexReturnRecords = ((job?.pexSupplyRecords ?? []) as PexRecordSummary[]).filter((record) => !!record.returnJob);
  const jobTabs = buildJobTabs({
    showParts: showPartsBlock,
    showPickSlips: showPickSlipsTab,
    showFollowup: showFollowupTab,
    showOutwork: !!outworkSection,
    showSpecifications: !!specificationsSection,
    showTesting: !!testingSection,
    showFailureReports: !!failureReportsSection,
    showPex: hasPexPanel,
    showWarranty: warrantyOn,
    showActivity: !!activitySection,
    // With items, the counts follow the selected item (all items = everything), like the item mockup's tabs.
    partsCount: job ? job.partLines.filter((line) => matchesItemFilter(line.itemId, activeItemFilter)).length : 0,
    pickSlipsCount: jobPickSlips.length,
    followupCount: partsFollowupGroups.length,
    outworkCount: job ? job.outworkItems.filter((row) => matchesItemFilter(row.itemId, activeItemFilter)).length : 0,
    attachmentsCount: job ? job.attachments.filter((file) => matchesItemFilter(file.itemId, activeItemFilter)).length : 0,
    itemView: itemsListOn,
    reportsCount: job ? (job.dimensionReports ?? []).filter((report) => matchesItemFilter(report.itemId, activeItemFilter)).length : 0,
    activityCount: job ? job.activities.filter((activity) => activityMatchesItemFilter(activity.metadata, activeItemFilter)).length : 0,
  });
  const deskTab = resolveActiveTab(requestedTab, jobTabs);
  // "none" on the tablet layout, so none of the desktop tab panels render there.
  const activeTab: JobTabKey | "none" = tabletLayout ? "none" : deskTab;

  const jobEnded = !!job && ["CLOSED", "CANCELLED", "COMPLETE"].includes(job.status);
  const factItems = job ? buildFacts({
    fieldService: fieldLayout,
    closed: jobEnded || isEtaFinished(String(job.status), !!job.returnedUnrepaired),
    etaDate: form.etaDate,
    // 2026-12-08: the facts follow the open inside job: its own values where it has them, the job's (job 1's) otherwise.
    quoteNumber: String(selectedItem?.quoteNumber ?? form.quoteNumber ?? ""),
    quoteDate: selectedItem?.quoteDate ? String(selectedItem.quoteDate).slice(0, 10) : form.quoteDate,
    salesOrderNumber: String(selectedItem?.salesOrderNumber ?? form.salesOrderNumber ?? ""),
    purchaseOrderNumber: String(selectedItem?.purchaseOrderNumber ?? form.purchaseOrderNumber ?? ""),
    purchaseOrderStatus: String(selectedItem?.purchaseOrderStatus ?? form.purchaseOrderStatus ?? ""),
    machineHours: selectedItem && selectedItem.machineHours != null ? String(Number(selectedItem.machineHours)) : form.machineHours,
    scheduledDate: form.fieldScheduledDate,
    technician: form.fieldTechnician,
    siteLine: fieldSiteLine,
    machine: [form.machineMake, form.machineModel].filter(Boolean).join(" "),
    hoursTotal: fieldHoursTotal,
    partsTotal: job.partLines.length,
    partsReceived: job.partLines.filter((line) => line.status === "RECEIVED").length,
    now: today ?? undefined,
  }) : [];

  const insideTypeList = job ? (jobItemRows.length > 0 ? jobItemRows.map((row) => itemEffectiveType(row.type, String(job.type))) : [String(job.type)]) : [];
  const printsFieldReport = insideTypeList.includes("FIELD_SERVICE");
  const printsJobCard = insideTypeList.some((type) => type !== "FIELD_SERVICE");
  const printMenuItems: ActionMenuItem[] = job && mode === "detail" && !mechanicFieldsLocked ? [
    // 2026-11-25: a job with a field job inside prints a Field report for it, and a Job card for the workshop work (both when it has both).
    ...(printsFieldReport ? [{ key: "field-report", label: "Field report", onSelect: () => void offerToSave(printFieldReport(), "FIELD_REPORT", fieldReportSpec) }] : []),
    ...(printsJobCard ? [{ key: "job-card", label: "Job card", onSelect: () => void offerToSave(printJobCard(), "JOB_CARD", jobCardSpec) }] : []),
    { key: "job-history", label: "Job history", onSelect: () => void offerToSave(printJobHistory(), "JOB_HISTORY", jobHistorySpec) },
    { key: "delivery-note", label: "Delivery note", onSelect: openJobDeliveryNoteDialog },
    { key: "job-tags", label: "Job tags", onSelect: () => setTagsOpen(true) },
  ] : [];
  // Every item here changes job status, so they are hidden together with the stepper for a Mechanic / view-only user
  // (the server rejects them too — requireNotMechanicRestricted in jobs/service.ts).
  const moreMenuItems: ActionMenuItem[] = [];
  if (job && mode === "detail" && !mechanicFieldsLocked) {
    if (canMarkReturnedUnrepaired(job.type) && !job.returnedUnrepaired && !jobEnded) {
      moreMenuItems.push({ key: "mark-unrepaired", label: "Mark returned unrepaired", onSelect: () => setDialog("returned-unrepaired") });
    }
    if (job.returnedUnrepaired && !["CLOSED", "CANCELLED"].includes(job.status)) {
      moreMenuItems.push({ key: "undo-unrepaired", label: "Undo returned unrepaired", onSelect: () => { void confirm({ message: "Undo \"Returned unrepaired\" on this job?", tone: "neutral", confirmLabel: "Undo" }).then((ok) => { if (ok) void postAction(`/api/v1/jobs/${job.id}/returned-unrepaired/undo`, {}); }); } });
    }
    if (!jobEnded) {
      moreMenuItems.push({ key: "cancel-job", label: "Cancel job", danger: true, dividerBefore: moreMenuItems.length > 0, onSelect: () => { void confirm({ message: "Cancel this job?", tone: "danger", confirmLabel: "Cancel job" }).then((ok) => { if (ok) void postAction(`/api/v1/jobs/${job.id}/status`, { status: "CANCELLED", reason: null }); }); } });
    }
  }
  const headerMachineLine = [[form.machineMake, form.machineModel].filter(Boolean).join(" ") || String(form.component || ""), form.machineSerial ? `S/N ${form.machineSerial}` : ""].filter(Boolean).join(" · ");

  // 2026-10-29, user request (Engineering): the header stepper shows where the items are, and a click moves the selected item (or,
  // with no item selected on a job with several, every item after a question).
  const itemsStepperOn = itemsListOn;
  // The tabbed jobs bar (JobItemsPanel `tabs`) is drawn once the job really holds jobs; Engineering keeps its item list where it was.
  const jobTabsAtTop = itemsListOn && insideNoun === "job" && jobItemRows.length > 0;
  // The job list in a left column, the selected job on the right (not on the tablet layout).
  const railOn = !tabletLayout && jobTabsAtTop && isValidElement(itemsPanelSection);
  // 2026-11-25, "multiple jobs within a job": inside jobs of different types follow different steps, so they are grouped by the steps they
  // share. One group is the familiar single stepper; several groups (e.g. a field job and a repair) get one stepper each until a job is
  // selected, then only that job's stepper shows.
  const typeFlow = (type: string) => (statusStepsForJobType(type as NonNullable<typeof job>["type"], industryBuild) as string[]).filter((step) => step !== "TO_BE_COLLECTED");
  const insideFlowGroups: Array<{ key: string; type: string; steps: string[]; statuses: string[]; itemIds: string[] }> = [];
  if (job) {
    for (const row of jobItemRows) {
      const type = itemEffectiveType(row.type, String(job.type));
      const steps = typeFlow(type);
      const key = steps.join("|");
      let group = insideFlowGroups.find((entry) => entry.key === key);
      if (!group) { group = { key, type, steps, statuses: [], itemIds: [] }; insideFlowGroups.push(group); }
      group.statuses.push(String(row.status));
      group.itemIds.push(row.id);
    }
  }
  const flowsDiffer = insideFlowGroups.length > 1;
  const activeGroup = selectedItem ? insideFlowGroups.find((group) => group.itemIds.includes(selectedItem.id)) : insideFlowGroups.length === 1 ? insideFlowGroups[0] : undefined;
  const stepperItemStatuses = activeGroup ? activeGroup.statuses : jobItemRows.length > 0 ? jobItemRows.map((item) => String(item.status)) : job ? [String(job.status)] : [];
  // Changes the type of the job that is open (PATCH the item), after a warning when the new type works through different steps.
  async function changeOpenJobType(type: string) {
    if (!job || !selectedItem) return;
    const currentType = String(selectedItem.type || job.type);
    if (type === currentType) return;
    const stepsOf = (value: string) => statusStepsForJobType(value as typeof job.type, industryBuild) as string[];
    const before = stepsOf(currentType);
    const after = stepsOf(type);
    const sameSteps = before.length === after.length && before.every((step, index) => step === after[index]);
    const label = (typeLabels as Record<string, string>)[type] ?? type;
    if (!sameSteps && !(await confirm({ message: `Change ${itemTag(job.jobNumber, selectedItem.sequence)} to ${label}? It works through different steps, so its status may go back to the first step of that type.`, tone: "warning", confirmLabel: "Change type" }))) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/v1/jobs/${job.id}/items?itemId=${selectedItem.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ type }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message || "Unable to change the job type.");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to change the job type.");
    } finally {
      setSaving(false);
    }
  }
  async function moveFromItemsStepper(step: string, group?: { itemIds: string[]; type: string }) {
    if (!job) return;
    if (needsDocumentCheck(industryBuild, step) && !(await confirm(DOCUMENT_CHECK_CONFIRM))) return;
    const stepLabel = step === "TO_BE_RECEIVED" ? "To be received/collected" : ((statusLabels as Record<string, string>)[step] ?? step);
    if (selectedItem) {
      if (String(selectedItem.status) === step) return;
      setSaving(true); setError("");
      try {
        const response = await fetch(`/api/v1/jobs/${job.id}/items?itemId=${selectedItem.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: step }) });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body?.error?.message || "Unable to move the item.");
        await load(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Unable to move the item.");
      } finally {
        setSaving(false);
      }
      return;
    }
    const live = jobItemRows.filter((item) => item.status !== "CANCELLED" && (!group || group.itemIds.includes(item.id))).length;
    const word = insideNoun === "job" ? "jobs" : "items";
    if (live > 1 && !(await confirm({ message: `Move all ${live} ${group && flowsDiffer ? `${(typeLabels as Record<string, string>)[group.type] ?? ""} ` : ""}${word} to "${stepLabel}"? Select one first to move just that one.`.replace("  ", " "), tone: "warning", confirmLabel: `Move all ${word}` }))) return;
    await postAction(`/api/v1/jobs/${job.id}/status`, { status: step, reason: null });
  }

  // Status stepper: TO_BE_COLLECTED is merged into TO_BE_RECEIVED and WAITING_FOR_PARTS into AWAIT_OUTWORK for display (see the comments at the stepper below).
  const stepperSteps = activeGroup ? activeGroup.steps : job ? statusStepsForJobType(job.type, industryBuild).filter((step) => step !== "TO_BE_COLLECTED") : [];
  const stepperStatus = job ? (job.status === "WAITING_FOR_PARTS" ? "AWAIT_OUTWORK" : job.status === "TO_BE_COLLECTED" ? "TO_BE_RECEIVED" : job.status) : "TO_BE_RECEIVED";
  const stepNumber = (stepperSteps as string[]).indexOf(String(stepperStatus)) + 1;
  // ---------------------------------------------------------------------
  // 2026-10-27 — design C: the mechanic tablet layout (tenantRole USER only; the view-only role keeps design A).
  // Big touch targets, a read-only status track, a "This job" summary without customer details, one card per part and a bottom action bar.
  // Everything a mechanic could do before is still here: the same handlers, saved the same way.
  // ---------------------------------------------------------------------
  const closeTabletLine = () => { setTabletLineId(""); setOrderEditLineId(""); setOrderSupplierId(""); setOrderSupplierQuery(""); setOrderSupplierOptions([]); };
  const cancelReceive = () => { setReceivingLineId(""); setReceiveQty(""); setReceiveSource("AUTO"); };
  const partsEditable = !partsReadOnly;
  const tabletHeadline = outstandingHeadline(partCounts);
  const tabletMachine = [form.machineMake, form.machineModel].filter(Boolean).join(" ") || String(form.component || "");
  const tabletFacts = buildTabletFacts({
    machine: form.machineMake,
    model: form.machineModel,
    component: form.component,
    componentModel: form.componentModel,
    machineSerial: form.machineSerial,
    componentSerial: form.componentSerial,
    plantNumber: form.plantNumber,
    machineHours: form.machineHours,
    scheduled: formatFactDate(form.fieldScheduledDate),
    technician: form.fieldTechnician,
    fieldService: fieldLayout,
  });
  const tabletNote = latestNote(form.notes);

  const tabletHeader = tabletLayout && job ? (
    <div className="job-sticky-header jt-fixed" ref={setStickyHeaderNode}>
      <div className="jt-top">
        <Link href={backHref} className="jt-icon-button big" onClick={handleBackClick} aria-label="Back to jobs"><ArrowLeft size={22} /></Link>
        <div className="jt-title">
          <h1>{title}</h1>
          <span>{[tabletMachine, typeLabels[(job.type || "STANDARD_REPAIR") as keyof typeof typeLabels]].filter(Boolean).join(" · ")}</span>
        </div>
        <div className="jt-pills">
          {jobStatusBadge ?? <StatusPill status={job.status} returnedUnrepaired={job.returnedUnrepaired} build={industryBuild} />}
          {job.returnedUnrepaired && job.status !== "COMPLETE" && <ReturnUnrepairedPill />}
          {job.breakdown && <BreakdownPill />}
          {pexInStock && <PexAllocatedPill />}
        </div>
        <span className="jt-spacer" />
        <span className={`autosave-indicator jt-autosave ${autosaveState}`}>
          {autosaveState === "saving" ? <><Loader2 className="spin" size={15} /> Saving…</> : autosaveState === "error" ? "Save failed — retrying" : <><Save size={15} /> All changes saved</>}
        </span>
      </div>
      {error && <div className="inline-error">{error}</div>}
      {documentNotice && <div className="inline-success">{documentNotice}</div>}
      {["CLOSED", "CANCELLED"].includes(job.status) ? (
        <p className="jt-track-note solo">This job isn&apos;t on the normal status flow right now ({statusLabels[job.status]}). Your office team manages its status.</p>
      ) : (
        <TabletStatusTrack steps={stepperSteps as string[]} labels={{ ...statusLabels, TO_BE_RECEIVED: "To be received/collected" } as Record<string, string>} status={String(stepperStatus)} />
      )}
    </div>
  ) : null;

  const tabletCardLines = job ? job.partLines.filter((line) => {
    const q = partSearchQuery.trim().toLowerCase();
    return matchesPartFilter(line, partFilter) && (!q || (line.partNumber || "").toLowerCase().includes(q) || (line.description || "").toLowerCase().includes(q));
  }) : [];

  const tabletBody = tabletLayout && job ? (
    <div className="jt-body">
      <section className="jt-summary" aria-label="This job">
        <h2>This job</h2>
        {tabletFacts.map((fact) => (
          <div key={fact.label} className="jt-fact"><span>{fact.label}</span><strong>{fact.value}</strong></div>
        ))}
        {(tabletFacts.length > 0 && (form.description || tabletNote)) && <div className="jt-rule" />}
        {form.description ? <div className="jt-fact"><span>Job description</span><p>{form.description}</p></div> : null}
        {tabletNote ? (
          <button type="button" className="jt-note" onClick={() => setTabletSheet("notes")}><span>Latest note</span><p>{tabletNote}</p></button>
        ) : null}
      </section>

      <section className="jt-parts" aria-label="Parts list">
        {!showPartsBlock ? (
          <p className="jt-empty">Job parts &amp; ordering is switched off for this company.</p>
        ) : (
          <>
            <div className="jt-parts-head">
              <h2>Parts list</h2>
              <div className="jt-segments" role="tablist" aria-label="Filter parts">
                {tabletSegments(partCounts).map((seg) => (
                  <button key={seg.key} type="button" role="tab" aria-selected={partFilter === seg.key} className={partFilter === seg.key ? "jt-segment active" : "jt-segment"} onClick={() => setPartFilter(seg.key)}>{seg.label}<span>{seg.count}</span></button>
                ))}
              </div>
              <span className="jt-spacer" />
              <button type="button" className={tabletSearchOpen ? "jt-icon-button big active" : "jt-icon-button big"} aria-label="Search parts" aria-pressed={tabletSearchOpen} onClick={() => { setTabletSearchOpen((v) => !v); if (tabletSearchOpen) setPartSearchQuery(""); }}><Search size={22} /></button>
            </div>
            {tabletSearchOpen && (
              <div className="jt-search">
                <Search size={20} aria-hidden="true" />
                <input autoFocus value={partSearchQuery} onChange={(e) => setPartSearchQuery(e.target.value)} placeholder="Part number or description" aria-label="Search parts" />
                {partSearchQuery ? <button type="button" className="jt-icon-button" aria-label="Clear search" onClick={() => setPartSearchQuery("")}><X size={18} /></button> : null}
              </div>
            )}
            {partsReadOnly && <p className="jt-hint">Job parts &amp; ordering is switched off for this company, so these parts are read-only.</p>}
            {job.partLines.length === 0 ? (
              <p className="jt-empty">No parts on this job yet.{partsEditable ? " Tap Add parts below." : ""}</p>
            ) : tabletCardLines.length === 0 ? (
              <p className="jt-empty">{partSearchQuery.trim() ? `No parts match "${partSearchQuery.trim()}".` : "No parts in this view."}</p>
            ) : (
              <div className="jt-cards">
                {tabletCardLines.map((line) => {
                  const lineId = String(line.id);
                  const card = buildTabletCard({ id: lineId, partNumber: line.partNumber, description: line.description, quantity: line.quantity, receivedQuantity: line.receivedQuantity, pickedQuantity: line.pickedQuantity, status: line.status, supplierName: line.orderedFromSupplier?.name ? String(line.orderedFromSupplier.name) : "", orderNumber: line.orderNumber, itemTag: itemTagOf(line.itemId) });
                  return (
                    <TabletPartCard
                      key={lineId}
                      card={card}
                      canEdit={partsEditable}
                      disabled={saving}
                      onOpen={() => setTabletLineId(lineId)}
                      onAction={() => {
                        const kind = card.action?.kind;
                        if (kind === "receive" || kind === "receive-rest") { setReceivingLineId(lineId); setReceiveQty(String(card.outstanding)); setReceiveSource("AUTO"); }
                        else if (kind === "supplier") setTabletLineId(lineId);
                        else if (kind === "undo") void confirm({ message: `Undo the received quantity on ${card.partNumber}?`, tone: "neutral", confirmLabel: "Undo receive" }).then((ok) => { if (ok) void unreceivePartLine(lineId); });
                      }}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  ) : null;

  const tabletBar = tabletLayout && job ? (
    <div className="jt-bar">
      {partsEditable && <button type="button" className="jt-bar-primary" onClick={() => { setShowAddParts(true); setTabletSheet("addparts"); }}><Plus size={20} strokeWidth={2.5} />Add parts</button>}
      {showPickSlipsTab && <button type="button" className="jt-bar-button" onClick={() => setTabletSheet("pickslips")}><ClipboardList size={20} />Pick slips{jobPickSlips.length > 0 ? <span>{jobPickSlips.length}</span> : null}</button>}
      <button type="button" className="jt-bar-button" onClick={() => setTabletSheet("photos")}><Camera size={20} />Photos{photoFiles.length > 0 ? <span>{photoFiles.length}</span> : null}</button>
      <button type="button" className="jt-bar-button" onClick={() => setTabletSheet("notes")}><StickyNote size={20} />Notes</button>
      {outworkSection && <button type="button" className="jt-bar-button" onClick={() => setTabletSheet("outwork")}><Truck size={20} />Outwork{job.outworkItems.length > 0 ? <span>{job.outworkItems.length}</span> : null}</button>}
      <span className="jt-spacer" />
      <div className="jt-bar-total"><strong>{tabletHeadline.title}</strong>{tabletHeadline.sub ? <span>{tabletHeadline.sub}</span> : null}</div>
    </div>
  ) : null;

  // Receive sheet: driven by the same receivingLineId / receiveQty / receiveSource state as the desktop table's inline form.
  const tabletReceiveLine = tabletLayout && job && receivingLineId ? job.partLines.find((l) => String(l.id) === receivingLineId) : undefined;
  const tabletDetailLine = tabletLayout && job && tabletLineId ? job.partLines.find((l) => String(l.id) === tabletLineId) : undefined;
  const tabletSheets = tabletLayout && job ? (
    <>
      {tabletReceiveLine && (() => {
        const line = tabletReceiveLine;
        const lineId = String(line.id);
        const outstanding = Math.max(0, Number(line.quantity ?? 0) - Number(line.receivedQuantity ?? 0));
        const qtys = partLineQuantities({ quantity: line.quantity, orderedQuantity: line.orderedQuantity, orderNumber: line.orderNumber, hasSupplier: Boolean(line.orderedFromSupplier), receivedQuantity: line.receivedQuantity, stockIssuedQuantity: line.stockIssuedQuantity, pickedQuantity: line.pickedQuantity });
        const askSource = stockOn && qtys.stockRemaining > 0 && qtys.supplierOutstanding > 0 && qtys.hasOrderInfo;
        const takesFromStock = !line.part ? 0 : receiveSource === "STOCK" ? Number(receiveQty || 0) : receiveSource === "AUTO" ? Math.min(Number(receiveQty || 0), qtys.stockRemaining) : 0;
        const qtyValid = Number(receiveQty) > 0 && Number(receiveQty) <= outstanding;
        return (
          <TabletSheet
            title="Mark received"
            subtitle={`${text(line.partNumber)}${line.description ? ` · ${text(line.description)}` : ""}`}
            onClose={cancelReceive}
            footer={<>
              <button type="button" className="jt-footer-button" disabled={saving} onClick={cancelReceive}>Cancel</button>
              <button type="button" className="jt-footer-button primary" disabled={saving || !qtyValid} onClick={() => void receivePartLine(lineId)}>{saving ? "Saving…" : "Confirm received"}</button>
            </>}
          >
            <p className="jt-sheet-lead">{formatQty(outstanding)} still to come in. How many arrived?</p>
            <QtyStepper value={receiveQty} min={Math.min(1, outstanding)} max={outstanding} onChange={setReceiveQty} label="Quantity received" />
            {outstanding > 1 && <button type="button" className="jt-link-button" onClick={() => setReceiveQty(String(outstanding))}>All {formatQty(outstanding)}</button>}
            {askSource && (
              <div className="jt-source" role="group" aria-label="Where these units came from">
                {([["AUTO", "Stock first"], ["STOCK", "From stock"], ["ORDER", "From supplier"]] as const).map(([value, label]) => (
                  <button key={value} type="button" className={receiveSource === value ? "jt-segment active" : "jt-segment"} aria-pressed={receiveSource === value} onClick={() => setReceiveSource(value)}>{label}</button>
                ))}
              </div>
            )}
            {takesFromStock > 0 ? <p className="jt-hint">Takes {formatQty(takesFromStock)} from stock.</p> : null}
            {error ? <p className="jt-sheet-error">{error}</p> : null}
          </TabletSheet>
        );
      })()}

      {tabletDetailLine && (() => {
        const line = tabletDetailLine;
        const lineId = String(line.id);
        const qtys = partLineQuantities({ quantity: line.quantity, orderedQuantity: line.orderedQuantity, orderNumber: line.orderNumber, hasSupplier: Boolean(line.orderedFromSupplier), receivedQuantity: line.receivedQuantity, stockIssuedQuantity: line.stockIssuedQuantity, pickedQuantity: line.pickedQuantity });
        const pickerOpen = orderEditLineId === lineId;
        return (
          <TabletSheet
            title={text(line.partNumber)}
            subtitle={`${line.description ? `${text(line.description)} · ` : ""}Qty ${formatQty(line.quantity)}`}
            onClose={closeTabletLine}
            footer={<>
              {partsEditable && <button type="button" className="jt-footer-button danger" disabled={saving} onClick={() => { void confirm({ message: `Remove ${text(line.partNumber)} from this job?`, tone: "danger", confirmLabel: "Remove" }).then((ok) => { if (ok) { closeTabletLine(); void removePartLineRow(lineId); } }); }}>Remove part</button>}
              <span className="jt-spacer" />
              <button type="button" className="jt-footer-button primary" onClick={closeTabletLine}>Done</button>
            </>}
          >
            <fieldset disabled={!partsEditable} className="unstyled-fieldset">
              <div className="jt-form">
                <label>
                  <span>Quantity</span>
                  <input
                    key={`${lineId}:qty:${decimalText(line.quantity)}`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    defaultValue={decimalText(line.quantity)}
                    disabled={saving || String(line.status) === "RECEIVED"}
                    onBlur={(e) => {
                      const next = e.target.value.trim();
                      if (!next || Number(next) === Number(line.quantity ?? 0)) { e.target.value = decimalText(line.quantity); return; }
                      void savePartQuantity(lineId, next).then((ok) => { if (!ok) e.target.value = decimalText(line.quantity); });
                    }}
                  />
                </label>
                <label>
                  <span>Order number</span>
                  <input
                    key={`${lineId}:${line.orderNumber ? String(line.orderNumber) : ""}`}
                    defaultValue={line.orderNumber ? String(line.orderNumber) : ""}
                    placeholder="PO / order #"
                    disabled={saving}
                    onBlur={(e) => {
                      const next = e.target.value.trim();
                      if (next === (line.orderNumber ? String(line.orderNumber).trim() : "")) return;
                      void queueRowSave(lineId, () => saveOrderNumberInline(lineId, next));
                    }}
                  />
                </label>
                {stockOn && qtys.hasOrderInfo && (
                  <label>
                    <span>Qty ordered from supplier</span>
                    <input
                      key={`${lineId}:ordered:${qtys.ordered}`}
                      type="number"
                      inputMode="decimal"
                      min={1}
                      max={Math.max(qtys.quantity - qtys.issued, 1)}
                      step="any"
                      defaultValue={qtys.ordered}
                      disabled={saving}
                      onBlur={(e) => {
                        const next = e.target.value.trim();
                        if (!next || Number(next) === qtys.ordered) return;
                        void queueRowSave(lineId, () => saveOrderedQtyInline(lineId, next));
                      }}
                    />
                  </label>
                )}
                <div className="jt-field-wide">
                  <span>Supplier</span>
                  {line.orderedFromSupplier?.id && !pickerOpen ? (
                    <div className="jt-chosen">
                      <strong>{text(line.orderedFromSupplier.name)}</strong>
                      <button type="button" className="jt-link-button" disabled={saving} onClick={() => void queueRowSave(lineId, () => saveSupplierInline(lineId, ""))}>Remove supplier</button>
                    </div>
                  ) : null}
                  <div className="jt-search inline">
                    <Search size={20} aria-hidden="true" />
                    <input
                      value={pickerOpen ? orderSupplierQuery : ""}
                      onFocus={() => { setOrderEditLineId(lineId); setOrderSupplierQuery(""); setOrderSupplierId(""); }}
                      onChange={(e) => { setOrderEditLineId(lineId); setOrderSupplierQuery(e.target.value); setOrderSupplierId(""); }}
                      placeholder={line.orderedFromSupplier?.id ? "Change supplier — type to search" : "Search active supplier"}
                      aria-label="Search active supplier"
                    />
                  </div>
                  {pickerOpen && orderSupplierOptions.length > 0 && (
                    <div className="jt-options">
                      {orderSupplierOptions.map((s) => <button key={s.id} type="button" onClick={() => void queueRowSave(lineId, () => saveSupplierInline(lineId, s.id))}>{s.name}</button>)}
                    </div>
                  )}
                </div>
                <label className="jt-field-wide">
                  <span>Note for this part</span>
                  <textarea
                    key={`${lineId}:notes:${line.notes ? String(line.notes) : ""}`}
                    rows={3}
                    maxLength={1000}
                    defaultValue={line.notes ? String(line.notes) : ""}
                    placeholder="Add a note"
                    onBlur={(e) => {
                      const next = e.target.value.trim();
                      if (next === (line.notes ? String(line.notes).trim() : "")) return;
                      void queueRowSave(lineId, () => saveNotesInline(lineId, next));
                    }}
                  />
                </label>
              </div>
            </fieldset>
            {error ? <p className="jt-sheet-error">{error}</p> : null}
          </TabletSheet>
        );
      })()}

      {tabletSheet === "addparts" && (
        <TabletSheet title="Add parts" subtitle="Type or paste the parts required." size="large" onClose={() => { setTabletSheet(null); setShowAddParts(false); }}>
          {addPartsBlock}
          {error ? <p className="jt-sheet-error">{error}</p> : null}
        </TabletSheet>
      )}
      {tabletSheet === "pickslips" && showPickSlipsTab && (
        <TabletSheet title="Pick slips" size="large" onClose={() => setTabletSheet(null)}>
          <fieldset disabled={pickSlipsAccess !== "FULL" || viewOnly} className="unstyled-fieldset">{pickSlipsSection}</fieldset>
        </TabletSheet>
      )}
      {tabletSheet === "photos" && (
        <TabletSheet title="Photos" size="large" onClose={() => setTabletSheet(null)}>{photosSection}</TabletSheet>
      )}
      {tabletSheet === "notes" && (
        <TabletSheet title="Notes" size="large" onClose={() => setTabletSheet(null)}>{notesSection}</TabletSheet>
      )}
      {tabletSheet === "outwork" && outworkSection && (
        <TabletSheet title="Outwork" size="large" onClose={() => setTabletSheet(null)}>{outworkSection}</TabletSheet>
      )}
    </>
  ) : null;

  return (
    <div className="job-workspace" style={{ "--jw-fixed-h": `${stickyHeaderHeight}px` } as CSSProperties}>
      {mode === "create" ? (
        <div className="job-sticky-header" ref={setStickyHeaderNode}>
          <header className="page-header compact">
            <div>
              <Link href={backHref} className="back-link" onClick={handleBackClick}><ArrowLeft size={15} /> Back to jobs</Link>
              <p className="eyebrow">Jobs</p>
              <div className="header-title-row">
                <h1>{title}</h1>
              </div>
              <p>The job number is allocated immediately, using your Numbering settings.</p>
            </div>
            <div className="header-actions-stack">
              <div className="header-actions">
                <button type="submit" form="job-edit-form" className="gold-button" disabled={saving || !form.customerId}><Save size={15} />{saving ? "Creating…" : itemsBuildOn() && newItems.filter(rowFilled).length > 1 ? `Create job with ${newItems.filter(rowFilled).length} ${insideNoun === "job" ? "jobs" : "items"}` : "Create job"}</button>
              </div>
            </div>
          </header>
          {error && <div className="inline-error">{error}</div>}
          {documentNotice && <div className="inline-success">{documentNotice}</div>}
        </div>
      ) : tabletLayout ? tabletHeader : job ? (
        <div className="job-sticky-header jw-fixed" ref={setStickyHeaderNode}>
          {/* 2026-10-27, design A. The header and status stepper stay fixed at the top (2026-09-10 request); the key facts and tabs scroll with the page,
              with the tab bar pinned just beneath this block. */}
          <header className="jw-head">
            <div className="jw-head-main">
              <Link href={backHref} className="back-link jw-back" onClick={handleBackClick}><ArrowLeft size={14} /> Back to jobs</Link>
              <div className="header-title-row">
                <h1>{title}</h1>
                {/* The return-unrepaired pill shows next to the status pill until COMPLETE, where it folds into the status label (see StatusPill). */}
                {jobStatusBadge ?? <StatusPill status={job.status} returnedUnrepaired={job.returnedUnrepaired} build={industryBuild} />}
                {job.returnedUnrepaired && job.status !== "COMPLETE" && <ReturnUnrepairedPill />}
                {job.breakdown && <BreakdownPill />}
                {pexInStock && <PexAllocatedPill />}
                {warrantyOn && <WarrantyStatusPill status={job.warranty?.status ? String(job.warranty.status) : "PENDING"} label={`Warranty · ${warrantyStatusLabel(job.warranty?.status ? String(job.warranty.status) : "PENDING")}`} />}
              </div>
              <p className="jw-subline">
                {/* The customer name is customer information, so it is gated by canViewCustomer like the Customer details section. */}
                {job.customer && canViewCustomer && <Link href={`/customers/${job.customer.id}`} className="jw-customer">{job.customer.name}</Link>}
                <span>{typeLabels[(job.type || "STANDARD_REPAIR") as keyof typeof typeLabels]}</span>
                {headerMachineLine && <span>{headerMachineLine}</span>}
              </p>
            </div>
            <div className="jw-head-actions">
              {/* Every field autosaves on its own (2026-09-14), so this just reflects that status back. */}
              <span className={`autosave-indicator ${autosaveState}`}>
                {autosaveState === "saving" ? <><Loader2 className="spin" size={13} /> Saving…</> : autosaveState === "error" ? "Save failed — retrying" : <><Save size={13} /> All changes saved</>}
              </span>
              {jobViewers.length > 0 && (
                <div className="job-viewers" aria-label="People in this job">
                  {jobViewers.slice(0, 6).map((v) => (
                    <span key={v.userId} className={`job-viewer${v.you ? " you" : ""}`} style={{ background: viewerColour(v.userId) }} title={v.you ? `${v.name} (you)` : `${v.name} is in this job`}>{v.initials}</span>
                  ))}
                  {jobViewers.length > 6 && <span className="job-viewer more" title={jobViewers.slice(6).map((v) => v.name).join(", ")}>+{jobViewers.length - 6}</span>}
                </div>
              )}
              <ActionMenu label="Print" icon={<Printer size={14} />} items={printMenuItems} />
              <ActionMenu variant="icon" ariaLabel="More job actions" items={moreMenuItems} />
              {!mechanicFieldsLocked && !jobEnded && <button type="button" className="gold-button jw-close-button" onClick={() => setDialog("close")}>Close job</button>}
              {!mechanicFieldsLocked && jobEnded && <button type="button" className="quiet-button" onClick={() => setDialog("reopen")}>Reopen job</button>}
            </div>
          </header>

          {error && <div className="inline-error">{error}</div>}
          {documentNotice && <div className="inline-success">{documentNotice}</div>}

          <div className="job-header-stepper jw-status-card">
            <div className="jw-status-top">
              <span className="jw-status-title">{itemsStepperOn ? (insideNoun === "job" ? "Where the jobs are" : "Where the items are") : "Job status"}{!itemsStepperOn && stepNumber > 0 && !["CLOSED", "CANCELLED"].includes(job.status) ? <em> · Step {stepNumber} of {stepperSteps.length}</em> : null}</span>
              {!["CLOSED", "CANCELLED"].includes(job.status) && <span className="jw-status-hint">{mechanicFieldsLocked ? "Status changes for this job are managed by your office team." : itemsStepperOn ? (selectedItem ? `Click a step to move ${itemTag(job.jobNumber, selectedItem.sequence)} straight there. The number is how many ${insideNoun === "job" ? "jobs" : "items"} are on that step.` : jobItemRows.length > 1 ? `The number is how many ${insideNoun === "job" ? "jobs" : "items"} are on each step. Select one to move just that one${flowsDiffer ? "; clicking a step moves all of that type." : "; clicking a step now moves all of them."}` : "Click a stage to move the job straight there — saves immediately.") : "Click a stage to move the job straight there — saves immediately."}</span>}
              {/* 2026-10-20, user request: a Breakdown button which adds a red "Breakdown" pill to the job's status (Job.breakdown). Press it again to clear.
                  Not offered to a Mechanic or the view-only user, and only while the job is still open (it can always be cleared). */}
              {!mechanicFieldsLocked && !viewOnly && (job.breakdown || !jobEnded) && (
                <button type="button" className={job.breakdown ? "table-action" : "table-action danger"} disabled={saving} onClick={() => void postAction(`/api/v1/jobs/${job.id}/breakdown`, { active: !job.breakdown })}>{job.breakdown ? "Clear breakdown" : "Flag breakdown"}</button>
              )}
            </div>
            {["CLOSED", "CANCELLED"].includes(job.status) ? (
              <p className="status-stepper-note">
                This job isn&apos;t on the normal status flow right now ({statusLabels[job.status]}){mechanicFieldsLocked ? "." : " — use Reopen above to bring it back onto the stepper."}
              </p>
            ) : itemsStepperOn && flowsDiffer && !selectedItem && insideNoun === "job" ? (
              // 2026-11-25, tabbed layout: on the Overview every job shows its own progress on its card, so the stacked steppers are left out.
              <p className="status-stepper-note">The jobs follow different steps. Open a job&apos;s tab to see its steps and move it, or use the status box on its card below.</p>
            ) : itemsStepperOn && flowsDiffer && !selectedItem ? (
              <div className="ji-flow-steppers">
                {insideFlowGroups.map((group) => (
                  <div key={group.key} className="ji-flow">
                    <span className="ji-flow-title">{(typeLabels as Record<string, string>)[group.type] ?? group.type}</span>
                    <ItemsStepper
                      steps={group.steps}
                      labels={{ ...statusLabels, TO_BE_RECEIVED: "To be received/collected" } as Record<string, string>}
                      statuses={group.statuses}
                      selectedStatus={null}
                      disabled={saving || mechanicFieldsLocked}
                      onSelect={(step) => void moveFromItemsStepper(step, group)}
                    />
                  </div>
                ))}
              </div>
            ) : itemsStepperOn ? (
              <ItemsStepper
                steps={stepperSteps as string[]}
                labels={{ ...statusLabels, TO_BE_RECEIVED: "To be received/collected" } as Record<string, string>}
                statuses={stepperItemStatuses}
                selectedStatus={selectedItem ? String(selectedItem.status) : null}
                disabled={saving || mechanicFieldsLocked}
                onSelect={(step) => void moveFromItemsStepper(step)}
              />
            ) : (
              <StatusStepper
                // TO_BE_COLLECTED is left OUT of `steps` only — the "Initial status" / "Reopen to status" dropdowns still offer it. A job actually in
                // TO_BE_COLLECTED keeps that status everywhere else and shows as current on TO_BE_RECEIVED's node here (2026-09-29, "combine to be
                // received and to be collected"); WAITING_FOR_PARTS folds into AWAIT_OUTWORK the same way (2026-09-10). See stepperSteps / stepperStatus.
                steps={stepperSteps}
                labels={{ ...statusLabels, TO_BE_RECEIVED: "To be received/collected" }}
                status={stepperStatus}
                // 2026-10-01 — user's explicit choice: the stepper is locked for a Mechanic (tenantRole === "USER").
                disabled={saving || mechanicFieldsLocked}
                onSelect={(step) => void (async () => {
                  // 2026-10-20, Engineering: from "To be delivered" upwards, ask whether the documents / specification sheets are uploaded first.
                  if (needsDocumentCheck(industryBuild, step) && !(await confirm(DOCUMENT_CHECK_CONFIRM))) return;
                  await postAction(`/api/v1/jobs/${job.id}/status`, { status: step, reason: null });
                })()}
              />
            )}
          </div>
        </div>
      ) : null}
      {/* Reserves the space the now-fixed header above no longer occupies
          in normal flow — see stickyHeaderHeight's ResizeObserver above. */}
      <div style={{ height: stickyHeaderHeight }} aria-hidden="true" />

      {mode === "create" && (
        <div className="jw-create-cols">
          <form className="job-layout jw-create-main" id="job-edit-form" onSubmit={submitDraft} onBlur={flushAutosave}>{jobFormSections}</form>
          {createSummary}
        </div>
      )}

      {job && (
        <>
          {tabletBody}
          {tabletBar}
          {tabletSheets}
          {/* 2026-11-25, tabbed layout: the Overview / job tabs sit at the very top of the page content, straight under the fixed header,
              above every section (facts strip, job cards, the open job's details and tabs). */}
          {/* 2026-12-02, user request: with the job tabs on top, the facts strip (Scheduled, Technician, Site ...) sits between the tabs and the
              selected job's Details card instead of below it. */}
          {/* 2026-12-02, user request (option A): the jobs are listed down the left, the selected job fills the right. */}
          <div className={railOn ? "jw-multi" : "jw-flat"}>
          {railOn && <aside className="jw-multi-rail" ref={setRailSlot} aria-label="Jobs in this job" />}
          <div className="jw-multi-main">
          {!tabletLayout && jobTabsAtTop && (isValidElement(itemsPanelSection) ? cloneElement(itemsPanelSection as ReactElement<{ afterTabs?: ReactNode; rail?: boolean; railSlot?: HTMLElement | null }>, { afterTabs: <JobFactsStrip items={factItems} />, rail: true, railSlot }) : itemsPanelSection)}
          {!tabletLayout && !(jobTabsAtTop && isValidElement(itemsPanelSection)) && <JobFactsStrip items={factItems} />}
          {/* 2026-10-29, user request: the item list sits above the item header and the tabs (as in the item mockup), so it is on screen whatever tab is open. */}
          {/* 2026-12-02, user request: in the job-list layout the tab bar (Details, Parts, ...) is first under the summary bar, so the four job-level cards move into the Details tab (below). */}
          {jobCardsAboveItems && !railOn && <form className="job-layout" id="job-edit-form" onSubmit={submitDraft} onBlur={flushAutosave}>{jobTopSections}</form>}
          {!tabletLayout && !jobTabsAtTop && itemsPanelSection}
          {/* 2026-12-02, user request: the job title / Change status strip adds nothing beside the job list and the steps at the top, so it is gone in the job-list layout. */}
          {!tabletLayout && !railOn && itemsListOn && (
            <ItemHeader
              tag={selectedItem ? itemTag(job.jobNumber, selectedItem.sequence) : jobItemRows.length === 0 ? itemTag(job.jobNumber, 1) : `JOB ${job.jobNumber ?? job.draftNumber ?? ""}`}
              title={selectedItem ? (selectedItem.component || (insideNoun === "job" ? "Job" : "Item")) : jobItemRows.length === 0 ? (String(job.component || "") || (insideNoun === "job" ? "Job" : "Item")) : (insideNoun === "job" ? "All jobs" : "All items")}
              subtitle={selectedItem || jobItemRows.length === 0 ? undefined : `${jobItemRows.length} ${insideNoun === "job" ? "jobs" : "items"}. Select one in the list above to focus its parts, outwork, photos and history.`}
              steps={stepperSteps as string[]}
              labels={{ ...statusLabels, TO_BE_RECEIVED: "To be received/collected" } as Record<string, string>}
              status={selectedItem ? stepperDisplayStatus(String(selectedItem.status)) : jobItemRows.length === 0 ? stepperDisplayStatus(String(job.status)) : null}
              canChange={!mechanicFieldsLocked && !jobEnded && (!!selectedItem || jobItemRows.length < 2)}
              disabled={saving}
              onChangeStatus={(step) => void moveFromItemsStepper(step)}
            />
          )}
          {!tabletLayout && <JobTabBar tabs={jobTabs} active={deskTab} onSelect={selectTab} variant={itemsListOn ? "item" : undefined} />}

          {/* Always mounted (just hidden on other tabs) so a field you were typing in keeps its state when you flip tabs. */}
          {!tabletLayout && (
            <div className="jw-panel" hidden={activeTab !== "overview"}>
              {fieldLayout ? fieldOverview : jobCardsAboveItems ? (
                <div className="job-layout">
                  {railOn && <form className="job-layout" id="job-edit-form" onSubmit={submitDraft} onBlur={flushAutosave}>{jobTopSections}</form>}
                  {itemDetailsSections}
                </div>
              ) : (
                <form className="job-layout" id="job-edit-form" onSubmit={submitDraft} onBlur={flushAutosave}>{jobFormSections}</form>
              )}
            </div>
          )}


          {partsListDialog && (() => {
            const totalLines = job.partLines.length;
            const outstandingLines = partLinesForScope(job.partLines, "OUTSTANDING").length;
            const chosenCount = partsListScope === "OUTSTANDING" ? outstandingLines : totalLines;
            const suffix = partsListScope === "OUTSTANDING" ? "Outstanding" : undefined;
            return (
              <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="Print Parts List" onMouseDown={(e) => { if (e.target === e.currentTarget) setPartsListDialog(false); }}>
                <aside className="form-drawer compact-dialog">
                  <header><div><p className="eyebrow">Parts list</p><h2>Print Parts List</h2></div><button type="button" onClick={() => setPartsListDialog(false)} aria-label="Close dialog"><X size={18} /></button></header>
                  <div className="drawer-fields">
                    <label className="wide" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input type="radio" name="parts-list-scope" style={{ width: "auto" }} checked={partsListScope === "ALL"} onChange={() => setPartsListScope("ALL")} />
                      <span>Complete parts list ({totalLines} {totalLines === 1 ? "line" : "lines"})</span>
                    </label>
                    <label className="wide" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input type="radio" name="parts-list-scope" style={{ width: "auto" }} checked={partsListScope === "OUTSTANDING"} onChange={() => setPartsListScope("OUTSTANDING")} />
                      <span>Outstanding parts only - not yet fully received ({outstandingLines} {outstandingLines === 1 ? "line" : "lines"})</span>
                    </label>
                    {chosenCount === 0 ? <p className="muted small-line wide">Nothing is outstanding on this job - every part has been received.</p> : null}
                  </div>
                  <footer className="detail-actions">
                    <button type="button" className="gold-button" disabled={chosenCount === 0} onClick={() => { const scope = partsListScope; setPartsListDialog(false); void offerToSave(printPartsList(scope), "PARTS_LIST", () => partsListSpec(scope), suffix); }}><Printer size={14} /> Print / save PDF</button>
                    <button type="button" className="quiet-button" disabled={chosenCount === 0} onClick={() => { const scope = partsListScope; setPartsListDialog(false); void exportPartsListExcel(scope); }}><Download size={14} /> Download Excel</button>
                    <button type="button" className="quiet-button" onClick={() => setPartsListDialog(false)}>Cancel</button>
                  </footer>
                </aside>
              </div>
            );
          })()}

          {dialog === "close" && (
            <div className="drawer-backdrop" role="dialog" aria-modal="true">
              <aside className="form-drawer compact-dialog">
                <header><div><p className="eyebrow">Jobs</p><h2>Close job</h2></div><button type="button" onClick={() => setDialog(null)} aria-label="Close dialog"><X size={18} /></button></header>
                <div className="drawer-fields">
                  <label><span>Outcome</span><input value={form.closingOutcome} onChange={(e) => updateField("closingOutcome", e.target.value)} /></label>
                  <label className="wide"><span>Closing note</span><textarea rows={3} value={form.closingNote} onChange={(e) => updateField("closingNote", e.target.value)} /></label>
                </div>
                <footer className="detail-actions"><button type="button" className="gold-button" disabled={saving || form.closingOutcome.length < 2 || form.closingNote.length < 2} onClick={() => { void (async () => { if (needsDocumentCheck(industryBuild, "CLOSED") && !(await confirm(DOCUMENT_CHECK_CONFIRM))) return; await postAction(`/api/v1/jobs/${job.id}/close`, { outcome: form.closingOutcome, closingNote: form.closingNote }); setDialog(null); })(); }}>Close job</button></footer>
              </aside>
            </div>
          )}

          {dialog === "reopen" && (
            <div className="drawer-backdrop" role="dialog" aria-modal="true">
              <aside className="form-drawer compact-dialog">
                <header><div><p className="eyebrow">Jobs</p><h2>Reopen job</h2></div><button type="button" onClick={() => setDialog(null)} aria-label="Close dialog"><X size={18} /></button></header>
                <div className="drawer-fields">
                  <label><span>Reopen to status</span><select value={form.reopenStatus} onChange={(e) => updateField("reopenStatus", e.target.value)}>{statusStepsForJobType(job.type, industryBuild).map((value) => <option key={value} value={value}>{statusLabels[value as keyof typeof statusLabels]}</option>)}</select></label>
                  <label className="wide"><span>Reason (optional)</span><input value={form.reopenReason} onChange={(e) => updateField("reopenReason", e.target.value)} /></label>
                </div>
                <footer className="detail-actions"><button type="button" className="gold-button" disabled={saving} onClick={() => { void postAction(`/api/v1/jobs/${job.id}/reopen`, { status: form.reopenStatus, reason: form.reopenReason || null }).then(() => setDialog(null)); }}>Reopen job</button></footer>
              </aside>
            </div>
          )}

          {dialog === "returned-unrepaired" && (
            <div className="drawer-backdrop" role="dialog" aria-modal="true">
              <aside className="form-drawer compact-dialog">
                <header><div><p className="eyebrow">Jobs</p><h2>Mark returned unrepaired</h2></div><button type="button" onClick={() => setDialog(null)} aria-label="Close dialog"><X size={18} /></button></header>
                <div className="drawer-fields">
                  {/* 2026-10-01 — user request: this no longer closes the
                      job or changes its status — it just adds a "Return
                      Unrepaired" pill next to the normal status pill, and
                      the job keeps moving through its usual stepper as
                      before. Once it reaches Completed, the pill folds into
                      that status instead, reading "Completed / Unrepaired". */}
                  <p className="muted small-line">This flags the job as returned unrepaired — it keeps moving through its normal status stepper. A &quot;Return Unrepaired&quot; pill shows next to its status until the job is completed, at which point the status itself reads &quot;Completed / Unrepaired&quot;.</p>
                  <label className="wide"><span>Reason</span><textarea rows={3} value={form.returnedUnrepairedReason} onChange={(e) => updateField("returnedUnrepairedReason", e.target.value)} /></label>
                </div>
                <footer className="detail-actions"><button type="button" className="gold-button" disabled={saving || form.returnedUnrepairedReason.trim().length < 2} onClick={() => { void postAction(`/api/v1/jobs/${job.id}/returned-unrepaired`, { reason: form.returnedUnrepairedReason }).then(() => setDialog(null)); }}>Mark returned unrepaired</button></footer>
              </aside>
            </div>
          )}

          {dialog === "pex-scrap" && job.pexAsReturn && (
            <div className="drawer-backdrop" role="dialog" aria-modal="true">
              <aside className="form-drawer compact-dialog">
                <header><div><p className="eyebrow">PEX</p><h2>Scrap PEX unit</h2></div><button type="button" onClick={() => setDialog(null)} aria-label="Close dialog"><X size={18} /></button></header>
                <div className="drawer-fields">
                  <p className="muted small-line">This marks the unit as scrapped and closes off its PEX cycle. It leaves PEX Stock and PEX Tracking and is listed under PEX Stock &gt; Scrapped jobs, where it can be un-scrapped.</p>
                  <label className="wide"><span>Reason</span><textarea rows={3} value={form.pexScrapReason} onChange={(e) => updateField("pexScrapReason", e.target.value)} /></label>
                </div>
                <footer className="detail-actions"><button type="button" className="gold-button" disabled={saving || form.pexScrapReason.trim().length < 2} onClick={() => { void postAction(`/api/v1/pex/${job.pexAsReturn?.id}/scrap`, { reason: form.pexScrapReason }).then(() => { updateField("pexScrapReason", ""); setDialog(null); }); }}>Scrap unit</button></footer>
              </aside>
            </div>
          )}

          {pexHistory && (
            <div className="drawer-backdrop" role="dialog" aria-modal="true">
              <aside className="form-drawer compact-dialog pex-previous-jobs-dialog">
                <header><div><p className="eyebrow">PEX</p><h2>PEX job history</h2></div><button type="button" onClick={() => setPexHistory(null)} aria-label="Close dialog"><X size={18} /></button></header>
                <PexPreviousJobsTable jobs={pexHistory.chainJobs} currentJobId={job?.id} />
              </aside>
            </div>
          )}

          {/* 2026-10-29, user request: the Parts follow-up result opens in a small window (sent / partly sent / not sent / error). */}
          {followupDialog && (() => {
            // Look agreed from the 2026-10-29 mockup ("Parts Follow-up Result Dialog"): icon tile, blue label, bold title,
            // a card per supplier under "Sent to" / "Not sent", grey footer with the gold OK button.
            const tone = followupDialog.tone;
            const palette = tone === "success"
              ? { fg: "#087a55", tile: "#e3f5ec", card: "#f3fbf7", edge: "#cdeedd" }
              : tone === "warning"
                ? { fg: "#9a5b00", tile: "#fff1d6", card: "#fff8ea", edge: "#f3dca7" }
                : tone === "error"
                  ? { fg: "#b3261e", tile: "#fdecea", card: "#fff6f5", edge: "#f6d3cf" }
                  : { fg: "#2b6fd6", tile: "#e8f0fc", card: "#f4f8fe", edge: "#cfdff7" };
            const Icon = tone === "success" ? CheckCircle2 : tone === "info" ? InfoIcon : AlertTriangle;
            const hasLists = followupDialog.sent.length > 0 || followupDialog.skipped.length > 0;
            const message = <p style={{ margin: "4px 0 0", fontSize: 14, lineHeight: "20px", color: "#475467" }}>{followupDialog.message}</p>;
            const sectionLabel = (label: string, count: number, fg: string, bg: string) => (
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                <span style={{ fontSize: 12, lineHeight: "16px", fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: fg }}>{label}</span>
                <span style={{ minWidth: 18, padding: "1px 6px", boxSizing: "border-box", borderRadius: 999, background: bg, color: fg, fontSize: 11, lineHeight: "16px", fontWeight: 700, textAlign: "center" }}>{count}</span>
              </div>
            );
            return (
              <div className="drawer-backdrop" role="alertdialog" aria-modal="true" aria-label={followupDialog.title} onMouseDown={(e) => { if (e.target === e.currentTarget) setFollowupDialog(null); }}>
                <div style={{ position: "fixed", top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: "min(480px, 94vw)", maxHeight: "90vh", overflow: "auto", boxSizing: "border-box", background: "#fff", borderRadius: 16, boxShadow: "0 24px 64px rgba(16,24,40,.3), 0 2px 8px rgba(16,24,40,.12)" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 14, padding: "24px 24px 18px" }}>
                    <div style={{ flex: "none", width: 44, height: 44, borderRadius: 12, background: palette.tile, color: palette.fg, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon size={22} /></div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, lineHeight: "14px", fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: "#2b6fd6" }}>Parts follow-up</div>
                      <h2 style={{ margin: "3px 0 0", fontSize: 20, lineHeight: "26px", fontWeight: 700, color: "#101828" }}>{followupDialog.title}</h2>
                      {(hasLists || tone === "info") && message}
                    </div>
                    <button type="button" onClick={() => setFollowupDialog(null)} aria-label="Close dialog" style={{ flex: "none", width: 32, height: 32, margin: "-4px -6px 0 0", border: 0, borderRadius: 8, background: "transparent", color: "#667085", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><X size={18} /></button>
                  </div>
                  {(hasLists || (tone !== "info" && !hasLists)) && (
                    <div style={{ padding: "0 24px 24px", display: "flex", flexDirection: "column", gap: 18 }}>
                      {!hasLists && (
                        <div style={{ padding: "14px 16px", borderRadius: 10, background: palette.card, border: `1px solid ${palette.edge}` }}>
                          <p style={{ margin: 0, fontSize: 14, lineHeight: "21px", fontWeight: 600, color: "#101828" }}>{followupDialog.message}</p>
                          {followupDialog.detail && <p style={{ margin: "6px 0 0", fontSize: 13, lineHeight: "19px", color: "#475467" }}>{followupDialog.detail}</p>}
                        </div>
                      )}
                      {followupDialog.sent.length > 0 && (
                        <div>
                          {sectionLabel("Sent to", followupDialog.sent.length, "#087a55", "#e3f5ec")}
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            {followupDialog.sent.map((name, i) => (
                              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 10, background: "#f3fbf7", border: "1px solid #cdeedd" }}>
                                <CheckCircle2 size={16} color="#087a55" style={{ flex: "none" }} />
                                <div style={{ fontSize: 14, lineHeight: "20px", fontWeight: 600, color: "#101828" }}>{name}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {followupDialog.skipped.length > 0 && (
                        <div>
                          {sectionLabel("Not sent", followupDialog.skipped.length, "#b3261e", "#fdecea")}
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            {followupDialog.skipped.map((item, i) => (
                              <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 14px", borderRadius: 10, background: "#fff6f5", border: "1px solid #f6d3cf" }}>
                                <XCircle size={16} color="#b3261e" style={{ flex: "none", marginTop: 2 }} />
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: 14, lineHeight: "20px", fontWeight: 600, color: "#101828" }}>{item.supplierName}</div>
                                  <div style={{ marginTop: 2, fontSize: 13, lineHeight: "19px", color: "#475467" }}>{item.reason}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", padding: "14px 24px", background: "#f8f9fb", borderTop: "1px solid #eaecf0", borderRadius: "0 0 16px 16px" }}>
                    <button type="button" autoFocus onClick={() => setFollowupDialog(null)} style={{ minWidth: 96, height: 40, padding: "0 22px", border: "1px solid #b8871f", borderRadius: 10, background: "linear-gradient(180deg, #e6bd4f 0%, #cb9a2c 100%)", color: "#1c1405", fontSize: 14, fontWeight: 700, cursor: "pointer", boxShadow: "0 1px 2px rgba(16,24,40,.12)" }}>OK</button>
                  </div>
                </div>
              </div>
            );
          })()}

          {activeTab === "parts" && partsPanel}
          {activeTab === "pickslips" && showPickSlipsTab && <fieldset disabled={pickSlipsAccess !== "FULL" || viewOnly} className="unstyled-fieldset">{pickSlipsSection}</fieldset>}
          {activeTab === "followup" && showFollowupTab && followUpSection}

          {showRfqPopup && (
          <div className="drawer-backdrop" role="dialog" aria-modal="true">
          <aside className="form-drawer compact-dialog job-editor-drawer" style={{ maxHeight: "90vh", overflowY: "auto" }}>
            <header><div><h2>Request quotes (RFQ)</h2><p>Ask suppliers to quote this job&apos;s parts list, then compare their prices side by side.</p></div><button type="button" onClick={() => setShowRfqPopup(false)} aria-label="Close dialog"><X size={18} /></button></header>

            {job.emailConfigured === false && (
              <div className="inline-error" style={{ marginBottom: 12 }}>
                Email isn&apos;t set up for this company yet, so RFQ requests are added to the list without sending anything — set up SMTP under Company Settings to send real emails.
              </div>
            )}

            <div className="drawer-fields">
              <label className="wide party-selector" onBlur={closeDropdownUnlessWithin(() => setRfqSupplierPickerOpen(false))}><span>Add existing supplier</span><div><Search size={15} /><input value={rfqSupplierQuery} onChange={(e) => { setRfqSupplierQuery(e.target.value); setRfqSupplierId(""); setRfqSupplierPickerOpen(true); }} onFocus={() => setRfqSupplierPickerOpen(true)} placeholder="Search active supplier" /></div>{rfqSupplierPickerOpen && rfqSupplierOptions.length > 0 && <div className="selector-results">{rfqSupplierOptions.map((s) => <button key={s.id} type="button" onClick={() => { setRfqSupplierId(s.id); setRfqSupplierQuery(s.name); setRfqSupplierOptions([]); setRfqSupplierPickerOpen(false); }}><strong>{s.name}</strong>{s.matchesBrand ? <span>{rfqBrandLabel} supplier</span> : null}</button>)}</div>}</label>
              <label>
                <span>&nbsp;</span>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <label className="inline-check"><input type="checkbox" checked={rfqSendEmail} onChange={(e) => setRfqSendEmail(e.target.checked)} /><span>Send email now</span></label>
                  <button type="button" className="quiet-button" disabled={saving || !rfqSupplierId} onClick={() => void requestRfq()}><Mail size={15} /> Request quote</button>
                </div>
              </label>
              <label><span>&nbsp;</span><button type="button" className="quiet-button" onClick={() => setShowRfqNewSupplierForm((v) => !v)}><Plus size={15} /> {showRfqNewSupplierForm ? "Cancel new supplier" : "New supplier"}</button></label>
              <label className="wide"><span>Attachment (optional)</span>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  {rfqAttachmentFile ? (
                    <span className="attachment-chip" style={{ display: "inline-flex", alignItems: "center", gap: 8, border: "1px solid var(--ink-300)", borderRadius: 7, padding: "4px 8px", background: "white" }}>
                      <FileText size={14} /> <strong>{rfqAttachmentFile.name}</strong> <span className="muted small-line">({Math.max(1, Math.round(rfqAttachmentFile.size / 1024))} KB)</span>
                      <button type="button" className="quiet-button" onClick={() => setRfqAttachmentFile(null)}><X size={13} /> Remove</button>
                    </span>
                  ) : (
                    <input type="file" onChange={(e) => setRfqAttachmentFile(e.target.files?.[0] || null)} />
                  )}
                </div>
                <p className="muted small-line">Sent with the RFQ email (a drawing, spec sheet or photo). It stays here for every supplier you request a quote from, until you remove it.</p>
              </label>
            </div>

            {showRfqNewSupplierForm && (
              <div className="drawer-fields" style={{ marginTop: 4 }}>
                <label><span>Supplier name</span><input value={rfqNewSupplierName} onChange={(e) => setRfqNewSupplierName(e.target.value)} /></label>
                <label><span>Email (optional)</span><input value={rfqNewSupplierEmail} onChange={(e) => setRfqNewSupplierEmail(e.target.value)} /></label>
                <label>
                  <span>&nbsp;</span>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <label className="inline-check"><input type="checkbox" checked={rfqNewSupplierSendEmail} onChange={(e) => setRfqNewSupplierSendEmail(e.target.checked)} /><span>Send email now</span></label>
                    <button type="button" className="quiet-button" disabled={saving || rfqNewSupplierName.trim().length < 2} onClick={() => void addNewSupplierAndRequestRfq()}><Plus size={15} /> Add supplier &amp; request quote</button>
                  </div>
                </label>
              </div>
            )}

            {rfqResendResult && (
              <div className={rfqResendResult.ok ? "inline-success" : "inline-error"} style={{ marginBottom: 8 }}>{rfqResendResult.message}</div>
            )}

            <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Supplier</th><th>Status</th><th>Requested</th><th>Attachment sent</th><th>Quote file</th><th></th></tr></thead><tbody>
              {job.rfqRequests.map((request) => {
                const status = String(request.status || "SKIPPED");
                const tone = status === "QUOTED" ? "tone-green" : status === "SENT" ? "tone-blue" : status === "FAILED" ? "tone-red" : "neutral";
                return <tr key={request.id}>
                  <td><strong>{text(request.supplier.name)}</strong>{request.supplier.mainEmail ? <div className="muted small-line">{text(request.supplier.mainEmail)}</div> : null}</td>
                  <td>
                    <span className={`status-pill ${tone}`}>{RFQ_STATUS_LABELS[status] || status.replaceAll("_", " ")}</span>
                    {status === "FAILED" && request.lastSendError ? <div className="muted small-line">{text(request.lastSendError)}</div> : null}
                  </td>
                  <td>{request.requestedAt ? new Date(String(request.requestedAt)).toLocaleDateString("en-ZA") : "—"}</td>
                  <td>{request.attachmentFileName ? <button type="button" className="table-action" onClick={() => void viewRfqAttachment(String(request.id))}>{text(request.attachmentFileName)}</button> : "—"}</td>
                  <td>{request.quote?.fileName ? <button type="button" className="table-action" onClick={() => void viewQuoteFile(String(request.id))}>{text(request.quote.fileName)}</button> : "—"}</td>
                  <td className="actions">
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      {/* 2026-09-29 — user request: "when sending RFQs to suppliers via
                          rfq form, if i click send email and it sends, allow a user to
                          resend the rfq again via a resend button." resendRfqRequest
                          (rfq/service.ts) only ever refused a QUOTED request
                          (RFQ_ALREADY_QUOTED) — SENT was already resendable
                          server-side, this button just never offered it. Left QUOTED
                          out on purpose, same as before: nothing to resend once a
                          supplier's actually quoted. */}
                      {(status === "FAILED" || status === "SKIPPED" || status === "SENT") && <button type="button" className="table-action" disabled={!!rfqResendId} onClick={() => void resendRfq(String(request.id))}>{rfqResendId === String(request.id) ? <Loader2 className="spin" size={13} /> : <RefreshCw size={13} />} {rfqResendId === String(request.id) ? "Sending…" : status === "FAILED" ? "Retry" : status === "SENT" ? "Resend" : "Send email"}</button>}
                      {/* 2026-09-29 — user request: "move the import quote
                          section to its own place... add a 'Compare
                          quotes' button..." Used to open a single-supplier
                          "Record quote" drawer right here; that whole
                          flow now lives in the dedicated Compare quotes
                          dialog (openQuoteCompare below), reachable from
                          the Parts list toolbar or this shortcut. */}
                      <button type="button" className="table-action" onClick={() => openQuoteCompare()}>Compare quotes</button>
                      <button type="button" className="table-action danger" onClick={() => void removeRfq(String(request.id))}>Remove</button>
                    </div>
                  </td>
                </tr>;
              })}
              {job.rfqRequests.length === 0 && <tr><td colSpan={6} className="table-state compact-empty-state">No suppliers have been asked to quote this job yet.</td></tr>}
            </tbody></table></div>
          </aside>
          </div>
          )}

          {/* Compare quotes, redesigned 2026-10-27 (user: "I like B with C, the
              look and flow look more professional and neatly tidied up"). Two
              screens, both in src/components/quote-compare:
                QuoteEntryDialog — suppliers down the left, one supplier's prices
                  at a time on the right, each compared with the other suppliers.
                  Replaces the one-column-per-supplier grid (2026-09-29 request:
                  "move the import quote section to its own place ... import the
                  quote received for the respective supplier or fill in amounts
                  next to part number"). Same state and handlers as before: Save
                  per supplier, Done saves every changed supplier (was OK),
                  importing a file only fills blanks, a supplier that already has
                  a quote file asks before it is replaced.
                QuotePickDialog — "Compare Prices" (was "Saved quotes"): a click
                  on a price stages it as the preferred one for that line (pending
                  until Set preferred suppliers, was OK), or choose a whole
                  supplier / the lowest on every line. Opens as its own dialog on
                  top (2026-10-08 request) so it can stay open if the entry dialog
                  behind it closes. */}
          {showQuoteComparePopup && (() => {
            const entrySuppliers: EntrySupplier[] = job.rfqRequests.map((request) => {
              const requestId = String(request.id);
              const status = String(request.status || "SKIPPED");
              return {
                id: requestId,
                name: text(request.supplier.name),
                statusLabel: RFQ_STATUS_LABELS[status] || status.replaceAll("_", " "),
                statusTone: status === "QUOTED" ? "green" : status === "SENT" ? "blue" : status === "FAILED" ? "red" : "neutral",
                savedFileName: request.quote?.fileName ? String(request.quote.fileName) : "",
                pendingFileName: quoteFiles[requestId]?.name || "",
                analyzing: quoteAnalyzingId === requestId,
                saving: quoteSavingId === requestId,
                dirty: quoteDraftDirty(request),
                importNote: quoteImportNotes[requestId] || "",
                notes: quoteNotesByRequest[requestId] || "",
              };
            });
            const entryLines: EntryLine[] = job.partLines.map((line) => {
              const qty = Number(line.quantity ?? 0);
              return { id: String(line.id), partNumber: line.partNumber ? String(line.partNumber) : "", description: line.description ? String(line.description) : "", quantity: Number.isFinite(qty) ? qty : 0 };
            });
            return (
              <QuoteEntryDialog
                subtitle={`Job ${job.jobNumber || job.draftNumber || ""} · enter or import each supplier's prices, then compare`}
                suppliers={entrySuppliers}
                lines={entryLines}
                drafts={quoteDrafts}
                maximized={quoteCompareMaximized}
                savingAll={savingAllQuotes}
                anySaving={!!quoteSavingId}
                canCompare={job.rfqRequests.some((r) => r.quote) && job.partLines.length > 0}
                error={error}
                onToggleMaximize={() => setQuoteCompareMaximized((v) => !v)}
                onPriceChange={(supplierId, lineId, unitPrice) => updateQuoteDraftLine(supplierId, lineId, { unitPrice })}
                onNaChange={(supplierId, lineId, notAvailable) => updateQuoteDraftLine(supplierId, lineId, { available: !notAvailable })}
                onNaAll={(supplierId, notAvailable) => markAllQuoteLinesNa(supplierId, notAvailable)}
                onLeadTimeChange={(supplierId, lineId, leadTime) => updateQuoteDraftLine(supplierId, lineId, { leadTime })}
                onNotesChange={(supplierId, notes) => setQuoteNotesByRequest((c) => ({ ...c, [supplierId]: notes }))}
                onImportFile={async (supplierId, file) => {
                  const request = job.rfqRequests.find((r) => String(r.id) === supplierId);
                  if (!request) return;
                  const savedQuoteFileName = request.quote?.fileName ? String(request.quote.fileName) : "";
                  // 2026-10-12, user request: a supplier that already has an imported quote
                  // is overridden only after confirming.
                  if (savedQuoteFileName) {
                    const ok = await confirm({ message: `${text(request.supplier.name)} already has a quote file (${savedQuoteFileName}). Replace it with ${file.name}? The earlier file and the prices for this supplier are replaced, and the new file is added to Attachments.`, tone: "warning", confirmLabel: "Replace quote" });
                    if (!ok) return;
                  }
                  setQuoteFiles((c) => ({ ...c, [supplierId]: file }));
                  void analyzeQuoteFileForRequest(supplierId, file, !!savedQuoteFileName);
                }}
                onViewFile={(supplierId) => void viewQuoteFile(supplierId)}
                onSaveSupplier={(supplierId) => void saveQuoteForRequest(supplierId)}
                onComparePrices={() => { setError(""); setPendingPreferred({}); setShowSavedQuotesCompare(true); }}
                onCancel={closeQuoteCompare}
                onDone={() => void saveAllQuotesAndClose()}
              />
            );
          })()}

          {showSavedQuotesCompare && job.rfqRequests.some((r) => r.quote) && job.partLines.length > 0 && (() => {
            const quotedRequests = job.rfqRequests.filter((r) => r.quote);
            // Effective pick for a part line: the staged choice when there is one
            // (a key in pendingPreferred, null = cleared), else what is saved.
            const effectivePickId = (partLineId: string): string | null => {
              if (Object.prototype.hasOwnProperty.call(pendingPreferred, partLineId)) return pendingPreferred[partLineId];
              for (const request of quotedRequests) {
                if (request.quote!.lines.some((l) => l.partLineId === partLineId && l.preferred)) return String(request.quote!.id);
              }
              return null;
            };
            const pickSuppliers: PickSupplier[] = quotedRequests.map((r) => ({ quoteId: String(r.quote!.id), name: text(r.supplier.name) }));
            const pickLines: PickLine[] = job.partLines.map((line) => {
              const qty = Number(line.quantity ?? 0);
              return {
                id: String(line.id),
                partNumber: line.partNumber ? String(line.partNumber) : "",
                description: line.description ? String(line.description) : "",
                quantity: Number.isFinite(qty) ? qty : 0,
                cells: quotedRequests.map((r) => quoteLineToCell(r.quote!.lines.find((l) => l.partLineId === String(line.id)))),
                pickedQuoteId: effectivePickId(String(line.id)),
              };
            });
            return (
              <QuotePickDialog
                suppliers={pickSuppliers}
                lines={pickLines}
                applying={applyingPreferred}
                error={error}
                onStage={(patch) => setPendingPreferred((c) => ({ ...c, ...patch }))}
                onApply={() => void applyPendingPreferred()}
                onCancel={closeSavedQuotes}
                onExportCsv={exportQuoteComparisonCsv}
                onExportExcel={exportQuoteComparisonExcel}
              />
            );
          })()}

          {/* 2026-10-08, user request: "when clicking generate picking slip,
              and a part is reserved, allow a window to show ... all reserved
              part numbers, next to part number allow user to override
              reservation to pull the part from stock (before creating)". Only
              shown when some part cannot be listed in full because other jobs
              hold the stock; nothing has been created yet. */}
          {pickSlipConflicts && (
            <div className="drawer-backdrop" role="dialog" aria-modal="true">
              <aside className="form-drawer compact-dialog job-editor-drawer" style={{ width: "min(1000px, 96vw)", maxHeight: "90vh" }}>
                <header>
                  <div><h2>Reserved parts</h2><p>These parts are reserved for other jobs, so only part (or none) of what this job needs can be listed. Tick a part to override those reservations and pull it from stock for this job. Units are taken from the last job listed first, and the other jobs are told on their activity log.</p></div>
                  <button type="button" onClick={() => setPickSlipConflicts(null)} aria-label="Close dialog"><X size={18} /></button>
                </header>
                <div className="quote-compare-body" style={{ overflowY: "auto" }}>
                  <div className="data-table-wrap" style={{ overflowX: "hidden" }}><table className="data-table" style={{ tableLayout: "fixed", width: "100%" }}><colgroup><col style={{ width: "26%" }} /><col style={{ width: "10%" }} /><col style={{ width: "17%" }} /><col style={{ width: "27%" }} /><col style={{ width: "20%" }} /></colgroup><thead>
                    <tr><th>Part</th><th>Needed</th><th>Can list now</th><th>Reserved for other jobs</th><th>Override reservation</th></tr>
                  </thead><tbody>
                    {pickSlipConflicts.map((c) => {
                      const checked = pickSlipOverrides.includes(c.lineId);
                      return <tr key={c.lineId}>
                        <td>{text(c.partNumber)}{c.description ? <div className="muted small-line">{text(c.description)}</div> : null}</td>
                        <td>{c.needed}</td>
                        <td>{c.availableNow}{Number(c.reservedForThisJob) > 0 ? <div className="muted small-line">{c.reservedForThisJob} reserved for this job</div> : null}</td>
                        <td>{c.reservedByOthers.map((o) => <div key={o.reference}>{o.reference}: {o.quantity}</div>)}<div className="muted small-line">{c.onHand} on hand · {c.heldBack} needed from reserved</div></td>
                        <td><label className="inline-check"><input type="checkbox" checked={checked} onChange={(e) => setPickSlipOverrides((cur) => e.target.checked ? [...cur, c.lineId] : cur.filter((id) => id !== c.lineId))} /><span>Pull from stock</span></label></td>
                      </tr>;
                    })}
                  </tbody></table></div>
                </div>
                <footer>
                  <button type="button" className="quiet-button" onClick={() => setPickSlipConflicts(null)}>Cancel</button>
                  <button type="button" className="gold-button" disabled={creatingPickSlip} onClick={() => void createJobPickSlip(pickSlipOverrides)}>{creatingPickSlip && <Loader2 className="spin" size={14} />} Create picking slip</button>
                </footer>
              </aside>
            </div>
          )}

          {/* 2026-10-01 — user request: "generated pickslips (label each
              'Pickslip 1 date etc' not just date and time (For all users),
              move buttons more inline with actions header; move generated
              pickslips to above the parts follow up section." Previously
              embedded inside the Parts list section (sharing its header's
              already-crowded button row); now its own section with its own
              header — "Create picking slip" moved here, right next to this
              section's own title, instead of competing for space in Parts
              list's header. Each row is labelled "Pickslip N" ahead of the
              date — N counts up from the oldest slip (jobPickSlips comes
              back newest-first from listPickSlips, so N is the row's
              position counting from the end of the array) so a job with
              several slips can be talked about by number ("Pickslip 2")
              instead of only by timestamp. */}

          {/* 2026-10-01 — user request: "mechanic user - remove parts follow
              up section from view." Whole section hidden for
              mechanicFieldsLocked, same tenantRole === "USER" flag as every
              other Mechanic-only restriction on this page. Server-side,
              POST /api/v1/jobs/[id]/parts-followup already requires
              whatever permission gates this for role-based API protection
              — this is just the UI-level hide. */}

          {activeTab === "outwork" && outworkSection}
          {activeTab === "specifications" && specificationsSection}
          {activeTab === "testing" && testingSection}
          {activeTab === "failure" && failureReportsSection}

          {/* 2026-10-06 — user request: Attachments and Send to PEX side by
              side. The PEX panels (mutually exclusive: Send job to PEX / In PEX
              Inventory) moved up to sit directly beside Attachments; when
              neither applies Attachments simply fills the row. */}
          {activeTab === "attachments" && <div className="jw-panel">{photosSection}{attachmentsSection}</div>}
          {activeTab === "pex" && hasPexPanel && (
          <div className="job-pair-row">
            {/* 2026-10-06 — user request: simplified PEX Supply panel, beside
                Attachments. Chain of Previous PEX return -> Current supply job
                -> New PEX return; buttons under the New PEX return card (Unlink
                only while a return job is linked; Create / Link to existing
                only while none is). View history opens the previous-jobs list. */}
            {job.type === "PEX_SUPPLY" && job.pexAsSupply && <section className="detail-panel">
              <header><div><h2>PEX Supply</h2></div><PexStatusPill status={job.pexAsSupply.status} /></header>
              <div className="pex-chain">
                <div className="pex-chain-tile"><span>Previous PEX return</span>
                  {job.previousPexJob?.id
                    ? <Link href={`/jobs/${job.previousPexJob.id}`} className="pex-chain-number">{text(job.previousPexJob.jobNumber)}</Link>
                    : job.previousJobNumber ? <strong className="pex-chain-number">{text(job.previousJobNumber)}</strong> : <strong className="pex-chain-number muted">—</strong>}
                </div>
                <div className="pex-chain-arrow" aria-hidden="true">→</div>
                <div className="pex-chain-tile current"><span>Current supply job</span><strong className="pex-chain-number">{text(job.jobNumber || job.draftNumber)}</strong></div>
                <div className="pex-chain-arrow" aria-hidden="true">→</div>
                <div className={`pex-chain-tile${pexReturnRecords.length > 0 ? "" : " empty"}`}><span>{pexReturnRecords.length > 1 ? "New PEX returns" : "New PEX return"}</span>
                  {pexReturnRecords.length > 0
                    ? <div className="pex-chain-returns">{pexReturnRecords.map((record) => <span key={record.id} className="pex-chain-return">
                        <Link href={`/jobs/${record.returnJob?.id}`} className="pex-chain-number">{text(record.returnJob?.jobNumber || record.returnJob?.draftNumber)}</Link>
                        {pexReturnRecords.length > 1 && <PexStatusPill status={record.status} />}
                      </span>)}</div>
                    : <span className="muted small-line pex-chain-none">Not linked</span>}
                </div>
              </div>
              <div className="pex-chain-actions">
                {pexReturnRecords.map((record) => (
                  <button key={record.id} type="button" className="section-action-button" disabled={saving} onClick={() => { void confirm({ message: "Unlink the return job? It will not be deleted — you can relink or create a new one afterwards.", tone: "warning", confirmLabel: "Unlink" }).then((ok) => { if (ok) void postAction(`/api/v1/pex/${record.id}/unlink`, {}); }); }}><Unlink size={15} /> {pexReturnRecords.length > 1 ? `Unlink ${text(record.returnJob?.jobNumber || record.returnJob?.draftNumber)}` : "Unlink return job"}</button>
                ))}
                {pexReturnRecords.length === 0 && <button type="button" className="section-action-button" disabled={saving} onClick={() => void postAction(`/api/v1/jobs/${job.id}/pex/create-return`, {})}><Plus size={15} /> Create return job</button>}
                <button type="button" className="section-action-button" disabled={saving} onClick={() => setPexLinkOpen((v) => !v)}><Search size={15} /> {pexReturnRecords.length > 0 ? "Link another PEX return" : "Link to existing PEX return"}</button>
              </div>
              {pexLinkOpen && <div className="drawer-fields pex-link-search">
                <label className="wide party-selector" onBlur={closeDropdownUnlessWithin(() => setPexReturnJobOptions([]))}><span>{pexReturnRecords.length > 0 ? "Link another unlinked PEX return job" : "Link an existing unlinked PEX return job"}</span><div><Search size={14} /><input value={pexReturnJobQuery} onChange={(e) => { setPexReturnJobQuery(e.target.value); setSelectedPexReturnJobId(""); }} placeholder="Search unlinked PEX return jobs…" /></div>{pexReturnJobOptions.length > 0 && <div className="selector-results">{pexReturnJobOptions.map((option) => <button type="button" key={option.id} onClick={() => { setSelectedPexReturnJobId(option.id); setPexReturnJobQuery(text(option.jobNumber || option.draftNumber)); setPexReturnJobOptions([]); }}><strong>{text(option.jobNumber || option.draftNumber)}</strong><span>{text(option.customer?.name || option.customer?.tradingName)}</span></button>)}</div>}</label>
                <div className="stack-row"><button type="button" className="section-action-button" disabled={saving || !selectedPexReturnJobId} onClick={() => void postAction(`/api/v1/jobs/${job.id}/pex/link-return`, { returnJobId: selectedPexReturnJobId }).then(() => { setSelectedPexReturnJobId(""); setPexReturnJobQuery(""); setPexLinkOpen(false); })}>Link return job</button><button type="button" className="quiet-button" onClick={() => { setPexLinkOpen(false); setSelectedPexReturnJobId(""); setPexReturnJobQuery(""); }}>Cancel</button></div>
              </div>}
              <div className="pex-chain-footer">
                <p>{pexReturnRecords.length > 0 ? "Remove a link if it is incorrect. A second PEX return job can be linked here, or by typing this job's number in the return job's Previous job number." : "No return job linked yet — it is created automatically once this job is completed, or link/create one using the buttons above."}</p>
                <div>{pexReturnRecords.length > 1
                  ? pexReturnRecords.map((record) => <button key={record.id} type="button" className="table-action" disabled={saving} onClick={() => void openPexHistory(String(record.id))}>History {text(record.returnJob?.jobNumber || record.returnJob?.draftNumber)}</button>)
                  : <button type="button" className="table-action" disabled={saving} onClick={() => void openPexHistory(String(job.pexAsSupply?.id))}>View history</button>}</div>
              </div>
            </section>}

            {/* 2026-09-16 — user request: was gated on COMPLETE, moved to
                Delivered - awaiting payment (matches allocateJobToPexInventory's
                own gate in pex/service.ts) — the unit's physically done and
                ready to shelve well before payment/closing catches up. */}
            {canSendToPex && !job.pexAsSupply && !job.pexAsReturn && <section className="detail-panel"><header><div><h2>Send job to PEX Inventory</h2><p>Once the unit is in the workshop — even mid-repair — it can be allocated directly into PEX Inventory, without a supply/return chain. Admins and Managers only.</p></div></header>
              <footer className="detail-actions"><button type="button" className="section-action-button" disabled={saving} onClick={() => void sendToPexInventory()}>Send to PEX Inventory</button></footer>
              {/* 2026-09-16 — user report: "BRE1014 was allocated to pex but is
                  not showing" on PEX Stock. The shared `error` state from
                  postAction() was only ever rendered once, near the top of
                  this (very long) job page — easy to miss after clicking a
                  button this far down, same class of bug already fixed for
                  Parts follow-up. If allocation actually fails here (job
                  already linked to a PEX record, a stale/duplicate record,
                  etc.) the section stays visible with no visible reason why,
                  so it looks like nothing happened rather than showing the
                  real error — repeating it locally, right at the button. */}
              {error ? <div className="inline-error" style={{ marginTop: 10 }}>{error}</div> : null}
            </section>}

            {/* 2026-10-05 — undo for "Send to PEX Inventory" (user request).
                A PEX_RETURN-type job shows its own PEX Return panel above, so
                the undo button lives there instead of a second section. */}
            {pexAllocatedDirect && job.type !== "PEX_RETURN" && canSendToPex && !job.pexAsReturn?.consumedByJob && <section className="detail-panel"><header><div><h2>In PEX Inventory</h2><p>This job's unit was sent to PEX Inventory. If that was a mistake you can take it back out.</p></div></header>
              <footer className="detail-actions"><button type="button" className="section-action-button" disabled={saving} onClick={() => void undoSendToPexInventory()}>Undo send to PEX</button></footer>
              {error ? <div className="inline-error" style={{ marginTop: 10 }}>{error}</div> : null}
            </section>}
            {/* 2026-10-08 — user report: "not all jobs show the updated view of
                attachments and pex next to each other". The PEX Return panel of
                a PEX Return job used to sit further down the page on its own,
                so only some job types got the side-by-side row. It now sits in
                this row with Attachments like the PEX Supply / Send to PEX /
                In PEX Inventory panels. */}
            {job.type === "PEX_RETURN" && job.pexAsReturn && <section className="detail-panel">
              <header><div><h2>PEX Return</h2></div><PexStatusPill status={job.pexAsReturn.status} /></header>
              <div className={`pex-chain${job.pexAsReturn.consumedByJob ? "" : " two"}`}>
                <div className={`pex-chain-tile${job.pexAsReturn.supplyJob ? "" : " empty"}`}><span>PEX supply job</span>
                  {job.pexAsReturn.supplyJob?.id
                    ? <Link href={`/jobs/${job.pexAsReturn.supplyJob.id}`} className="pex-chain-number">{text(job.pexAsReturn.supplyJob.jobNumber || job.pexAsReturn.supplyJob.draftNumber)}</Link>
                    : <span className="muted small-line pex-chain-none">None — sent straight to PEX Inventory</span>}
                </div>
                <div className="pex-chain-arrow" aria-hidden="true">→</div>
                <div className="pex-chain-tile current"><span>This return job</span><strong className="pex-chain-number">{text(job.jobNumber || job.draftNumber)}</strong>
                  {(job.pexAsReturn.unitDescription || job.component) ? <span className="small-line pex-chain-unit">{text(job.pexAsReturn.unitDescription || job.component)}</span> : null}
                </div>
                {/* 2026-10-08 — user request: a "Supplied again on" card next to "This return job",
                    only once the unit has been sent out on another job (another job's Previous job
                    number points at this return job), so it is visible it was supplied again. */}
                {job.pexAsReturn.consumedByJob && <>
                  <div className="pex-chain-arrow" aria-hidden="true">→</div>
                  <div className="pex-chain-tile"><span>Supplied again on</span>
                    <Link href={`/jobs/${job.pexAsReturn.consumedByJob.id}`} className="pex-chain-number">{text(job.pexAsReturn.consumedByJob.jobNumber || job.pexAsReturn.consumedByJob.draftNumber)}</Link>
                  </div>
                </>}
              </div>
              {((job.pexAsReturn.status !== "SCRAPPED" && !job.pexAsReturn.consumedByJob) || (pexAllocatedDirect && canSendToPex && !job.pexAsReturn.consumedByJob)) && <div className="pex-chain-actions">
                {job.pexAsReturn.status !== "SCRAPPED" && !job.pexAsReturn.consumedByJob && <button type="button" className="section-action-button" disabled={saving} onClick={() => setDialog("pex-scrap")}>Scrap unit</button>}
                {pexAllocatedDirect && canSendToPex && !job.pexAsReturn.consumedByJob && <button type="button" className="section-action-button" disabled={saving} onClick={() => void undoSendToPexInventory()}>Undo send to PEX</button>}
              </div>}
              <div className="pex-return-notes">
                <label><span>PEX notes</span><textarea rows={2} value={form.pexNotes} onChange={(e) => updateField("pexNotes", e.target.value)} /></label>
                <button type="button" className="section-action-button" disabled={saving} onClick={() => void patchAction(`/api/v1/pex/${job.pexAsReturn?.id}/notes`, { notes: form.pexNotes || null })}>Save PEX notes</button>
              </div>
              <div className="pex-chain-footer">
                <p>Status follows this job&apos;s own workflow status automatically.</p>
                <div><button type="button" className="table-action" disabled={saving} onClick={() => void openPexHistory(String(job.pexAsReturn?.id))}>View history</button></div>
              </div>
            </section>}
          </div>
          )}

          {tagsOpen && job && (
            <PrintTagsDialog
              jobNumber={job.jobNumber ?? job.draftNumber}
              customerName={job.customer?.name}
              received={form.dateReceived || null}
              items={wholeJobTagItem ? [wholeJobTagItem] : jobItemRows.length > 0 ? jobItemRows : virtualItem ? [virtualItem] : []}
              wholeJob={!!wholeJobTagItem}
              selectedId={selectedItem?.id ?? ""}
              onClose={() => setTagsOpen(false)}
              onError={setError}
            />
          )}

          {jobDnDraft && (
            <div className="drawer-backdrop" role="dialog" aria-modal="true">
              <aside className="form-drawer compact-dialog delivery-note-dialog">
                <header><div><p className="eyebrow">Job {jobDocLabel}</p><h2>{documentTitles.JOB_DELIVERY_NOTE}</h2><p className="muted small-line">Add or change line items, then print.</p></div><button type="button" onClick={() => setJobDnDraft(null)} aria-label="Close dialog"><X size={18} /></button></header>
                <div className="drawer-fields">
                  {(job?.jobItems ?? []).length > 0 && (
                    <div className="wide ji-pick">
                      <p className="ji-pick-title">Items on this delivery</p>
                      {itemsOfferedForDelivery(job?.jobItems ?? [], jobDnDraft.onNoteIds ?? []).length === 0 && (
                        <p className="muted small-line">Every item on this job already has a delivery note. Reprint one from the Delivery notes list on the job.</p>
                      )}
                      <ul>
                        {itemsOfferedForDelivery(job?.jobItems ?? [], jobDnDraft.onNoteIds ?? []).map((row) => (
                          <li key={row.id}>
                            <label>
                              <input type="checkbox" checked={jobDnDraft.items.some((line) => line.itemId === row.id)} onChange={() => toggleDeliveryItem(row)} />
                              <span className="ji-tag">{itemTag(job?.jobNumber, row.sequence)}</span>
                              <span className="ji-pick-name">{row.component || "Item"}</span>
                              <StatusPill status={row.status} build={industryBuild} />
                            </label>
                          </li>
                        ))}
                      </ul>
                      <div className="ji-pick-options">
                        <label><span>Delivery date</span><input type="date" value={jobDnDraft.deliveryDate ?? ""} onChange={(e) => setJobDnDraft((d) => (d ? { ...d, deliveryDate: e.target.value } : d))} /></label>
                        {!mechanicFieldsLocked && (
                          <label className="ji-pick-mark">
                            <input type="checkbox" checked={!!jobDnDraft.markDelivered} onChange={(e) => setJobDnDraft((d) => (d ? { ...d, markDelivered: e.target.checked } : d))} />
                            <span>When printed, move the items on this note to {statusLabels.DELIVERED_AWAITING_PAYMENT}</span>
                          </label>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="data-table-wrap wide"><table className="data-table"><thead><tr><th>Description</th><th style={{ width: 90 }}>Qty</th><th style={{ width: 40 }} /></tr></thead><tbody>
                    {jobDnDraft.items.map((item, idx) => (
                      <tr key={idx}>
                        <td><input style={{ width: "100%" }} value={item.description} placeholder="Description" onChange={(e) => setJobDnDraft((d) => (d ? { ...d, items: d.items.map((row, i) => (i === idx ? { ...row, description: e.target.value } : row)) } : d))} /></td>
                        <td><input style={{ width: 70 }} type="number" min="0" step="1" value={item.quantity} onChange={(e) => setJobDnDraft((d) => (d ? { ...d, items: d.items.map((row, i) => (i === idx ? { ...row, quantity: e.target.value } : row)) } : d))} /></td>
                        <td><button type="button" className="table-action" aria-label="Remove line" disabled={jobDnDraft.items.length === 1} onClick={() => setJobDnDraft((d) => (d ? { ...d, items: d.items.filter((_, i) => i !== idx) } : d))}><X size={13} /></button></td>
                      </tr>
                    ))}
                  </tbody></table></div>
                  <div className="wide"><button type="button" className="quiet-button" onClick={() => setJobDnDraft((d) => (d ? { ...d, items: [...d.items, { description: "", quantity: "1" }] } : d))}><Plus size={14} /> Add line item</button></div>
                  <label className="wide"><span>Notes</span><textarea rows={3} value={jobDnDraft.notes} onChange={(e) => setJobDnDraft((d) => (d ? { ...d, notes: e.target.value } : d))} /></label>
                </div>
                <footer className="detail-actions">
                  <button type="button" className="gold-button" onClick={() => { const draft = jobDnDraft; setJobDnDraft(null); void printDeliveryNoteAndMove(draft); }}>Print</button>
                  <button type="button" className="quiet-button" onClick={() => setJobDnDraft(null)}>Close</button>
                </footer>
              </aside>
            </div>
          )}

          {deliveryNote && (
            <div className="drawer-backdrop" role="dialog" aria-modal="true">
              <aside className="form-drawer compact-dialog delivery-note-dialog">
                <header><div><p className="eyebrow">Outwork</p><h2>Delivery note</h2><p className="muted small-line">Job {deliveryNote.jobNumber}</p></div><button type="button" onClick={() => setDeliveryNote(null)} aria-label="Close dialog"><X size={18} /></button></header>
                <div className="drawer-fields">
                  {/* 2026-09-16 — matches printDeliveryNote's own layout:
                      bold name + stacked address lines instead of a
                      "Supplier: " line, and "Date captured" instead of
                      "Date sent out".
                      2026-09-29 — user report: "make the suppliers details
                      more together, they are spaced very far apart making
                      it look ugly." These used to be separate <p> "wide"
                      grid items — each one its own row in .drawer-fields'
                      grid, so on top of the grid's own 12px row-gap, every
                      line ALSO carried the browser's default <p> margin
                      (~1em top+bottom), which doesn't collapse between
                      separate CSS grid items the way it would in normal
                      flow — stacking up to ~30-40px between lines. Now one
                      "wide" grid item (a single row) with the address
                      lines packed at a tight 3px gap like a real address
                      block, same "small-line as a <div>, no default
                      margin" convention already used everywhere else in
                      this app (e.g. the RFQ table's supplier email line) —
                      this dialog was the one place still using <p>. */}
                  <div className="wide" style={{ display: "grid", gap: 3 }}>
                    <div className="muted small-line" style={{ fontWeight: 700, color: "var(--ink-900)" }}>{deliveryNote.supplierName}</div>
                    {deliveryNote.supplierAddressLines.map((l, idx) => <div key={idx} className="muted small-line">{l}</div>)}
                    {deliveryNote.supplierVat && <div className="muted small-line">VAT: {deliveryNote.supplierVat}</div>}
                    <div className="muted small-line" style={{ marginTop: 4 }}>Date captured: {deliveryNote.dateCaptured ? new Date(deliveryNote.dateCaptured).toLocaleDateString("en-ZA") : "—"}</div>
                  </div>
                  {/* 2026-09-29 — user report: "the table is still cramped
                      not the width of the window." This div was missing
                      the "wide" class, so within .drawer-fields' 2-column
                      grid it only ever got ONE column (roughly half the
                      dialog's width) no matter how wide the dialog itself
                      was made — the table's own width:100% just filled
                      that half-width box, and .data-table-wrap's
                      overflow-x:auto kicked in and clipped it. */}
                  {/* 2026-10-06 — user request: "On outwork delivery notes, add
                      fields Make, Model and Serial above the description
                      column." Filled from the job's machine details; editable
                      here and printed/saved above the description table. */}
                  <label><span>Make</span><input value={deliveryNote.make} onChange={(e) => setDeliveryNote((n) => (n ? { ...n, make: e.target.value } : n))} /></label>
                  <label><span>Model</span><input value={deliveryNote.model} onChange={(e) => setDeliveryNote((n) => (n ? { ...n, model: e.target.value } : n))} /></label>
                  <label className="wide"><span>Serial</span><input value={deliveryNote.serial} onChange={(e) => setDeliveryNote((n) => (n ? { ...n, serial: e.target.value } : n))} /></label>
                  <div className="data-table-wrap wide"><table className="data-table"><thead><tr><th>Description</th><th>Quantity</th><th>Checked</th></tr></thead><tbody>
                    {deliveryNote.items.map((i, idx) => <tr key={idx}><td>{i.description}</td><td>{i.quantity}</td><td></td></tr>)}
                  </tbody></table></div>
                  {/* Vehicle reg + signature fields are print-only (see
                      printDeliveryNote) — this on-screen preview is just for
                      reviewing the batch before printing, not a form to
                      fill in on screen. */}
                </div>
                <footer className="detail-actions">
                  <button type="button" className="gold-button" onClick={() => { const note = deliveryNote; void offerToSave(printDeliveryNote(), "OUTWORK_DELIVERY_NOTE", () => buildOutworkDeliveryNoteSpec({ title: documentTitles.OUTWORK_DELIVERY_NOTE, note }), note.supplierName); }}>Print</button>
                  <button type="button" className="quiet-button" onClick={() => setDeliveryNote(null)}>Close</button>
                </footer>
              </aside>
            </div>
          )}

          {/* 2026-10-01 — both panels below now wrapped in a disabled
              fieldset (and their own Save button) for mechanicFieldsLocked
              — "everything except Notes/Parts List/Outwork" is locked for
              a Mechanic, and these job-type-specific detail panels are
              that same kind of field, same as Customer/Machine/Job/
              Commercial details above. Server-side: upsertJobFieldService
              and upsertJobWarranty both reject this role via
              requireNotMechanicRestricted regardless. */}

          {warrantyOn && activeTab === "warranty" && <section className="detail-panel"><header><div><h2>Warranty</h2><p>Where this job stands with the warranty claim.</p></div></header><fieldset disabled={mechanicFieldsLocked} className="unstyled-fieldset"><div className="drawer-fields"><label><span>Warranty status</span><select value={form.warrantyStatus} onChange={(e) => updateField("warrantyStatus", e.target.value)}><option value="PENDING">Pending</option><option value="GRANTED">Granted</option><option value="DECLINED">Declined</option></select></label><label><span>Historical source status</span><input value={form.warrantyHistorical} onChange={(e) => updateField("warrantyHistorical", e.target.value)} /></label><label className="wide"><span>Warranty notes</span><textarea rows={4} value={form.warrantyNotes} onChange={(e) => updateField("warrantyNotes", e.target.value)} /></label></div><footer className="detail-actions"><button type="button" className="quiet-button" disabled={saving || mechanicFieldsLocked} onClick={() => void putAction(`/api/v1/jobs/${job.id}/warranty`, { status: form.warrantyStatus, notes: form.warrantyNotes || null, historicalSourceStatus: form.warrantyHistorical || null })}>Save warranty info</button></footer></fieldset></section>}



          {/* Notes now render beside Customer details, at the top of
              jobFormSections above — see the job-notes-panel section
              there (2026-09-14, user request: "Move notes section next to
              Client Details on the right that it is visible as soon as
              you open a job"). */}

          {/* 2026-10-01 — user request: "mechanic user - remove active
              history from view" (Activity history, per showActivityHistory
              above). Whole section hidden for mechanicFieldsLocked, same
              tenantRole === "USER" flag as every other Mechanic-only
              restriction on this page. */}
          {activeTab === "activity" && activitySection}
          {/* end of the right-hand column of the job-list layout: every tab's content sits inside it, beside the job list */}
          </div>
          </div>
        </>
      )}
      {confirmDialog}
      {saveOffer && (
        <div className="drawer-backdrop confirm-dialog-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) saveOffer.choose(null); }}>
          <aside className="form-drawer compact-dialog confirm-dialog tone-neutral" role="dialog" aria-modal="true" aria-label="Save this document?">
            <header>
              <div className="confirm-dialog-heading">
                <Save size={18} className="confirm-dialog-icon" aria-hidden="true" />
                <div><p className="eyebrow">Keep a copy?</p><h2>Save this document?</h2></div>
              </div>
              <button type="button" onClick={() => saveOffer.choose(null)} aria-label="Close dialog"><X size={18} /></button>
            </header>
            <div className="confirm-dialog-body">
              <p>Save a PDF copy of &quot;{saveOffer.fileName}&quot;:</p>
              <label className="inline-check" style={{ display: "flex", gap: 8, alignItems: "center", margin: "10px 0 6px" }}><input type="checkbox" checked={saveOffer.folder} onChange={(e) => setSaveOffer((cur) => (cur ? { ...cur, folder: e.target.checked } : cur))} /><span>In the job&apos;s folder (also listed under Attachments)</span></label>
              <label className="inline-check" style={{ display: "flex", gap: 8, alignItems: "center", margin: "6px 0" }}><input type="checkbox" checked={saveOffer.computer} onChange={(e) => setSaveOffer((cur) => (cur ? { ...cur, computer: e.target.checked } : cur))} /><span>On this computer (you choose where)</span></label>
            </div>
            <footer className="detail-actions">
              <button type="button" className="quiet-button" onClick={() => saveOffer.choose(null)}>No thanks</button>
              <button
                type="button"
                className="gold-button"
                autoFocus
                disabled={!saveOffer.folder && !saveOffer.computer}
                onClick={async () => {
                  const offer = saveOffer;
                  let pickerHandle: FileSystemFileHandleLike | null = null;
                  let computer = offer.computer;
                  if (computer) {
                    const picker = (window as SaveFilePickerWindow).showSaveFilePicker;
                    if (picker) {
                      try {
                        pickerHandle = await picker.call(window, { suggestedName: offer.fileName, types: [{ description: "PDF document", accept: { "application/pdf": [".pdf"] } }] });
                      } catch (e) {
                        // Cancelled in the Save dialog: skip the computer copy, still do the folder copy if ticked.
                        if (e instanceof DOMException && e.name === "AbortError") computer = false;
                      }
                    }
                  }
                  offer.choose({ folder: offer.folder, computer, pickerHandle });
                }}
              >Save</button>
            </footer>
          </aside>
        </div>
      )}
    </div>
  );
}
/* eslint-enable react-hooks/set-state-in-effect */

function Info({ title, values }: { title: string; values: Array<[string, unknown]> }) {
  return <section className="info-card"><header><h2>{title}</h2></header><dl>{values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{text(value)}</dd></div>)}</dl></section>;
}