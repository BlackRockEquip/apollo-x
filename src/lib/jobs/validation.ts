import { z } from "zod";
import { ALL_ATTACHMENT_TAGS } from "@/lib/jobs/attachment-tags";
import { ITEM_JOB_TYPES } from "@/lib/jobs/item-model";

const optionalText = z.string().trim().max(500).optional().nullable();
const longText = z.string().trim().max(4000).optional().nullable();
const optionalDate = z.coerce.date().optional().nullable();
const optionalId = z.string().cuid().optional().nullable();
const optionalDecimal = z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().nonnegative()]).transform(String).optional().nullable();

// Single source of truth for the JobStatus enum on the validation side —
// see schema.prisma's JobStatus for the authoritative list and per-value
// comments, and src/lib/jobs/ui.ts for which subset applies to which job
// type (flow families). Kept as one array here so every endpoint below
// stays in sync instead of repeating (and drifting from) the same list.
export const ALL_JOB_STATUSES = [
  "TO_BE_COLLECTED", "TO_BE_RECEIVED", "TO_STRIP", "STRIPPING", "QUOTE_IN_PROGRESS",
  "AWAITING_GO_AHEAD", "AWAIT_OUTWORK", "WAITING_FOR_PARTS", "ASSEMBLY", "TESTING", "TO_PAINT_WRAP",
  "TO_BE_DELIVERED", "DELIVERED_AWAITING_PAYMENT", "COMPLETE", "CLOSED", "CANCELLED", "RETURNED_UNREPAIRED",
  "TO_ATTEND", "ON_ROUTE", "IN_PROGRESS", "AWAIT_PAYMENT", "RECEIVED", "INSPECTING",
  "AWAIT_ASSESSMENT", "WORK_IN_PROGRESS", "QC_CONTROL",
] as const;

// Valid as an initial/mid-flow status for create, status-change and
// reopen actions — excludes the CLOSED/CANCELLED wrapper states
// (those go through their own dedicated close/cancel actions, not a
// plain status set) and RETURNED_UNREPAIRED, which as of 2026-10-01 is no
// longer a status anything can be SET to at all — see
// SETTABLE_JOB_STATUSES below and Job.returnedUnrepaired's own comment in
// schema.prisma.
export const FLOW_JOB_STATUSES = ALL_JOB_STATUSES.filter(
  (status) => !["CLOSED", "CANCELLED", "RETURNED_UNREPAIRED"].includes(status),
) as [(typeof ALL_JOB_STATUSES)[number], ...(typeof ALL_JOB_STATUSES)[number][]];

// 2026-10-01 — the general job-update endpoint (jobUpdateInput.status
// below) used to allow writing RETURNED_UNREPAIRED directly like any other
// status value. Now that it's a separate flag (Job.returnedUnrepaired) that
// the job's real status just keeps running alongside, nothing should ever
// write that status value again — unlike FLOW_JOB_STATUSES above (which
// also excludes CLOSED/CANCELLED, each with its own dedicated
// action), this is jobUpdateInput's own full set minus just the one retired
// value.
const SETTABLE_JOB_STATUSES = ALL_JOB_STATUSES.filter(
  (status) => status !== "RETURNED_UNREPAIRED",
) as [(typeof ALL_JOB_STATUSES)[number], ...(typeof ALL_JOB_STATUSES)[number][]];

const jobTypeEnum = z.enum(["STANDARD_REPAIR", "PARTIAL_REPAIR", "PEX_SUPPLY", "PEX_RETURN", "OUTRIGHT_SALE", "FIELD_SERVICE", "WARRANTY"]);
const deliveryTypeEnum = z.enum(["INTERNAL_BAKKIE", "INTERNAL_TRUCK", "INTERNAL_COURIER", "EXTERNAL_BAKKIE", "EXTERNAL_TRUCK", "EXTERNAL_COURIER"]);
const purchaseOrderStatusEnum = z.enum(["TBA", "AWAIT_PAYMENT", "PARTIALLY_PAID", "PAID", "NOT_APPLICABLE"]);

export const jobCreateInput = z.object({
  customerId: z.string().cuid(),
  customerReference: optionalText,
  customerPo: optionalText,
  dateReceived: optionalDate,
  machineMake: optionalText,
  machineModel: optionalText,
  machineSerial: optionalText,
  component: optionalText,
  componentModel: optionalText,
  componentType: optionalText,
  componentSerial: optionalText,
  componentPartNumber: optionalText,
  description: longText,
  notes: longText,
  type: jobTypeEnum,
  // 2026-11-11: the "Is warranty" tickbox. Forced off server-side for job types that cannot be warranty (see normalizeWarranty).
  isWarranty: z.boolean().optional(),
  etaDate: optionalDate,
  mechanicEtaDate: optionalDate,
  relationshipNotes: longText,
  relatedJobId: optionalId,
  stripMechanicId: optionalId,
  buildMechanicId: optionalId,
  // Field-parity additions (see schema.prisma's Job model comment) — all
  // optional, same as ModApp's equivalent fields.
  quoteNumber: optionalText,
  quoteDate: optionalDate,
  salesOrderNumber: optionalText,
  salesOrderDate: optionalDate,
  invoiceNumber: optionalText,
  invoiceDate: optionalDate,
  purchaseOrderNumber: optionalText,
  purchaseOrderDate: optionalDate,
  purchaseOrderStatus: purchaseOrderStatusEnum.optional(),
  deliveryDate: optionalDate,
  deliveryType: deliveryTypeEnum.optional().nullable(),
  receivingTransport: deliveryTypeEnum.optional().nullable(),
  kmsTravelled: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  // Field-service-only site details (2026-10-06) — entered on the create
  // form too, so they live on the job itself, not on the field report.
  siteContactName: optionalText,
  siteContactPhone: optionalText,
  siteAddress: longText,
  accessNotes: longText,
  paymentDateReceived: optionalDate,
  paymentNotApplicable: z.boolean().optional(),
  machineHours: optionalDecimal,
  plantNumber: optionalText,
  reportNumber: optionalText,
  importTrackingNumber: optionalText,
  previousJobNumber: optionalText,
  salesRepresentativeId: optionalId,
});

export const jobUpdateInput = jobCreateInput.partial().extend({
  status: z.enum(SETTABLE_JOB_STATUSES).optional(),
  // 2026-10-01 — user request ("mark unrepaired return ... let it add a
  // status pill next to the job status 'Return Unrepaired'"): settable here
  // too, not just via jobMarkReturnedUnrepairedInput's dedicated action, so
  // the Excel WIP auto-sync (excel-sync.ts) can set it from matching
  // free-text without needing a reason the sheet has no column for. See
  // Job.returnedUnrepaired's own comment in schema.prisma.
  returnedUnrepaired: z.boolean().optional(),
});

export const jobStatusChangeInput = z.object({
  status: z.enum([...FLOW_JOB_STATUSES, "CANCELLED"] as [string, ...string[]]),
  reason: optionalText,
});

export const jobCloseInput = z.object({
  outcome: z.string().trim().min(2).max(200),
  closingNote: z.string().trim().min(2).max(4000),
});

export const jobReopenInput = z.object({
  status: z.enum(FLOW_JOB_STATUSES),
  reason: optionalText,
});

// A job that was quoted and the client declined, asking for it back
// unrepaired. 2026-10-01 — no longer changes the job's status at all (see
// Job.returnedUnrepaired's own comment in schema.prisma): this just flags
// the job, which keeps progressing through its normal stepper same as any
// other job, with a reason recorded for the record. Main workshop flow
// only — the service layer should reject this for FIELD_SERVICE jobs (see
// canMarkReturnedUnrepaired).
export const jobMarkReturnedUnrepairedInput = z.object({
  reason: z.string().trim().min(2).max(500),
});

// 2026-10-20 — switch the red "Breakdown" pill on a job on or off (see Job.breakdown in schema.prisma).
export const jobBreakdownInput = z.object({
  active: z.boolean(),
});

// 2026-09-16 — jobNoteCreateInput/jobNoteUpdateInput/jobNoteDeleteInput
// (for the old add/edit/delete JobNote list) removed here — Notes is now
// the plain `notes` field on jobCreateInput/jobUpdateInput above,
// autosaved exactly like description. See jobs/service.ts's matching
// comment where addJobNote/updateJobNote/deleteJobNote were removed.

export const jobFieldServiceInput = z.object({
  site: optionalText,
  technician: optionalText,
  vehicle: optionalText,
  hours: z.coerce.number().min(0).max(100000).optional().nullable(),
  report: longText,
  // Kms travelled lives on the Job record itself (not JobFieldServiceReport)
  // — it's still edited here, alongside the rest of the field-service
  // details, matching ModApp's placement, but saved back onto the Job.
  kmsTravelled: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  // 2026-10-06 — field job card: schedule, split hours, work performed.
  // `hours` above stays accepted (older callers); when any of the three split
  // hours is sent the service stores their sum as the total.
  scheduledDate: optionalDate,
  hoursNormal: z.coerce.number().min(0).max(100000).optional().nullable(),
  hoursOvertime: z.coerce.number().min(0).max(100000).optional().nullable(),
  hoursTravelled: z.coerce.number().min(0).max(100000).optional().nullable(),
  findings: longText,
  workDone: longText,
  recommendations: longText,
  followUpRequired: z.boolean().optional(),
  followUpDate: optionalDate,
});

export const jobWarrantyInput = z.object({
  status: z.enum(["PENDING", "GRANTED", "DECLINED"]),
  notes: longText,
  historicalSourceStatus: optionalText,
});

// Parts list (replaces the old reserve/issue/return "Parts required"
// workflow — see schema.prisma's JobPartLine comment, added 2026-09-09 at
// the user's request: "the parts required section in apollo should be
// removed and the parts list section in modapp should be added"). Mirrors
// ModApp's AddPartLinesForm: a paste box, one row per line, where each row
// is "partNumber, quantity[, description]" (comma- or tab-separated — a
// straight paste out of Excel works without retyping commas). Rows with no
// recognizable part number or a non-positive quantity are dropped rather
// than failing the whole paste, same as ModApp's parseBulkPartRow.
// bulkLines and the file fields are both optional individually, but at
// least one of the two must be present — same "travel together or not at
// all" convention as rfqQuoteRecordInput for the file trio. Lets a person
// paste some lines AND import a file in the same request if they want to.
export const jobPartLineBulkAddInput = z
  .object({
    // 2026-10-29: the item of a multi-item job these parts are for (left out / null = the whole job).
    itemId: z.string().cuid().optional().nullable(),
    bulkLines: z.string().trim().optional(),
    fileName: z.string().trim().min(1).max(160).optional().nullable(),
    mimeType: z.string().trim().min(3).max(120).optional().nullable(),
    contentBase64: z.string().min(4).optional().nullable(),
  })
  .refine(
    (v) => (v.fileName && v.mimeType && v.contentBase64) || (!v.fileName && !v.mimeType && !v.contentBase64),
    { message: "fileName, mimeType and contentBase64 must all be provided together, or all left out." },
  )
  .refine(
    (v) => !!(v.bulkLines && v.bulkLines.trim()) || !!(v.fileName && v.mimeType && v.contentBase64),
    { message: "Paste at least one part line, or choose a file to import." },
  );

export const jobPartLineOrderUpdateInput = z.object({
  orderNumber: optionalText,
  orderedFromSupplierId: optionalId,
  // 2026-10-05 — how many of the line's units are being ordered elsewhere
  // (see JobPartLine.orderedQuantity in schema.prisma). Left out = leave the
  // stored value as it is (unlike the two fields above, where leaving one
  // out clears it); null = clear it back to the default.
  orderedQuantity: z.union([z.coerce.number().positive("Enter a quantity greater than 0."), z.null()]).optional(),
});

// One-shot, same as ModApp's updatePartLineDescription — the service layer
// refuses this once a description already exists on the line.
export const jobPartLineDescriptionUpdateInput = z.object({
  description: z.string().trim().min(1).max(500),
});

// 2026-10-12 — a free-text note on one part line (blank clears it).
export const jobPartLineNotesUpdateInput = z.object({
  lineId: z.string().min(1),
  notes: z.string().trim().max(1000).nullable().optional().transform((v) => (v ? v : null)),
});

// 2026-11-10 — user request: change the quantity of a part line after it was added (it was typed wrong).
export const jobPartLineQuantityUpdateInput = z.object({
  lineId: z.string().min(1),
  quantity: z.coerce.number({ message: "Enter a quantity greater than 0." }).positive("Enter a quantity greater than 0.").max(1000000, "That quantity is too large.").transform((n) => Math.round(n * 10000) / 10000),
});

// receivedQty accumulates on top of whatever has already been received —
// see markPartLineReceived's comment in service.ts.
export const jobPartLineReceiveInput = z.object({
  receivedQty: z.coerce.number().positive("Enter a quantity greater than 0."),
  // 2026-10-05 — where the units being received came from, for a line that
  // is part from stock and part ordered elsewhere. AUTO (the default) takes
  // from stock first, then counts the rest as supplier deliveries.
  source: z.enum(["AUTO", "STOCK", "ORDER"]).optional(),
});

// Outwork (new — added 2026-09-09 at the user's request: "The outwork
// section from modapp should also be added to apollo"). One supplier + one
// "date sent out" per submission, with a repeatable table of
// description/qty rows underneath — mirrors OutworkAddForm.tsx. No
// printable delivery-note generation here (Apollo X has no document-
// branding/print-template subsystem yet) — this is record-keeping only.
export const outworkLineInput = z.object({
  description: z.string().trim().min(1).max(500),
  quantity: z.coerce.number().int().positive().default(1),
  // 2026-10-29: the item of a multi-item job this line is for (left out / null = the whole job).
  itemId: z.string().cuid().optional().nullable(),
});

export const outworkAddInput = z.object({
  supplierId: z.string().cuid(),
  dateSentOut: optionalDate,
  lines: z.array(outworkLineInput).min(1, "Add at least one item with a description."),
});

export const outworkEditInput = z.object({
  supplierId: z.string().cuid(),
  description: z.string().trim().min(1).max(500),
  quantity: z.coerce.number().int().positive(),
  dateSentOut: optionalDate,
  // 2026-10-01, user request ("be able to edit receive date like sent
  // date") — previously dateReceived could only be set (to "now") or
  // cleared via the dedicated Mark received/Undo receive actions; this
  // lets it be corrected directly from the same edit form as dateSentOut.
  // See editOutworkItem in @/lib/jobs/service for how this keeps `status`
  // in sync with whether a date is present.
  dateReceived: optionalDate,
  // Free-text note — added 2026-09-10 at the user's request ("a note field
  // next to each item sent out"). "" and null both mean "no note" — the
  // service layer normalizes either to null before saving.
  notes: z.string().trim().max(2000).nullish(),
  // 2026-10-29: left out = leave the item link as it is; null = back to the whole job.
  itemId: z.string().cuid().optional().nullable(),
});

export const outworkReceiveInput = z.object({
  itemIds: z.array(z.string().cuid()).min(1, "Select at least one item."),
  receivedDate: optionalDate,
});

// Job attachments — new 2026-09-14 (see JobAttachment in schema.prisma).
// fileName/mimeType/contentBase64 travel together, same convention as
// rfqQuoteRecordInput in rfq/validation.ts.
export const attachmentUploadInput = z.object({
  fileName: z.string().trim().min(1).max(160),
  mimeType: z.string().trim().min(3).max(120),
  contentBase64: z.string().min(4),
  notes: optionalText,
  // 2026-10-06 — field jobs: what the photo shows (see JobAttachment.tag).
  // 2026-11-03: documents can be tagged too (Drawing, Quote ...); the service checks the tag suits a photo / a document.
  tag: z.enum(ALL_ATTACHMENT_TAGS).optional().nullable(),
  // 2026-10-27: true when the file is added through the Photos section (images only).
  isPhoto: z.boolean().optional(),
  // 2026-10-29: the item of a multi-item job this file is for (left out / null = the whole job).
  itemId: z.string().cuid().optional().nullable(),
});

// 2026-09-15 — user request: "once a note is added [to an attachment],
// allow a user to edit it as well." Mirrors the attachment-upload note
// field's own bounds; the file itself is immutable, only its note changes
// (see updateJobAttachmentNotes in service.ts).
// 2026-11-03: the same call changes the tag (from the chip in the list). Either field may be left out - only what is sent changes.
export const jobAttachmentNotesUpdateInput = z.object({
  notes: optionalText,
  tag: z.enum(ALL_ATTACHMENT_TAGS).optional().nullable(),
}).refine((value) => value.notes !== undefined || value.tag !== undefined, { message: "Nothing to change." });

// The unselected option on the Jobs & WIP filter dropdowns has value="" —
// and, since those <select>s are associated with the search form via a
// `form="jobs-filter-form"` attribute rather than nesting inside it, an
// ordinary Enter-to-submit on the search box (or the Apply button) sends
// them along too, so `status`/`type` arrive here as "" whenever a filter is
// left on "All ...", not just when it's actually omitted from the URL.
// z.enum(...).optional() only tolerates undefined, not "", so without this
// every search with a filter left unselected threw a raw ZodError
// ("Invalid enum value ... received ''") straight through the page. The
// blank-to-undefined preprocessing step below is the fix, kept here (not
// just in the page component) so any other caller building this query is
// covered too.
const blankToUndefined = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

export const jobsListQuery = z.object({
  q: z.string().trim().max(120).default(""),
  view: z.enum(["all", "wip", "completed"]).default("all"),
  status: blankToUndefined(z.enum(ALL_JOB_STATUSES)),
  type: blankToUndefined(jobTypeEnum),
  // 2026-10-01 — the Jobs & WIP "Returned unrepaired" filter chip used to
  // just be `status=RETURNED_UNREPAIRED` like any other status filter; now
  // that it's a flag rather than a status (see Job.returnedUnrepaired's own
  // comment in schema.prisma) it needs its own query param instead — see
  // JOB_WIP_FILTERS in jobs/ui.ts and this filter's own href-building case
  // in app/(tenant)/jobs/page.tsx.
  returnedUnrepaired: z.coerce.boolean().optional(),
  // 2026-10-05 — backs the "Pex" entry in the Jobs & WIP status dropdown:
  // jobs whose unit is in PEX Stock (see pexInStock in JobWorkspace.tsx). Like returnedUnrepaired, a flag, not a JobStatus.
  pexAllocated: z.coerce.boolean().optional(),
  sort: z.enum(["newest", "oldest"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  // Higher ceiling than the usual 100 (see e.g. master-data/validation.ts's
  // listQuery) specifically so the Jobs & WIP page can request effectively
  // "every job" in one call — that list scrolls internally within a
  // fixed-height panel (see .jobs-panel .data-table-wrap in globals.css)
  // rather than paging, at the user's request ("make the job wip table
  // scrollable so i can see older jobs" — the old hardcoded pageSize: 50
  // with no pager UI meant anything past the newest 50 jobs was simply
  // unreachable). 5000 comfortably covers a real company's job history
  // while still bounding a pathological request.
  pageSize: z.coerce.number().int().min(1).max(5000).default(25),
});

export type JobsListQuery = z.infer<typeof jobsListQuery>;
export type OutworkAddInput = z.infer<typeof outworkAddInput>;

// 2026-10-20, user request: an "Email" button on the Jobs & WIP table that emails the current table view as a PDF. The browser sends what
// is on screen (the headers and the visible rows, after the user's filters and saved columns), the server builds the PDF and sends it.
export const emailTableInput = z.object({
  to: z.string().trim().min(5).max(500),
  title: z.string().trim().min(1).max(120),
  filters: z.string().trim().max(1000).optional().default(""),
  note: z.string().trim().max(2000).optional().default(""),
  headers: z.array(z.string().max(120)).min(1).max(30),
  rows: z.array(z.array(z.string().max(1000)).max(30)).max(3000),
});
export type EmailTableInput = z.infer<typeof emailTableInput>;

// 2026-10-22: a Machine make typed on a job that is not yet a manufacturer (see addMachineMakeToManufacturers in service.ts).
export const machineMakeInput = z.object({ name: z.string().trim().min(2).max(150) });

// ----------------------------------------------------------------------------
// 2026-10-29, Engineering multi-item jobs (see JobItem in schema.prisma and lib/jobs/item-model.ts)
// ----------------------------------------------------------------------------
const itemText = z.string().trim().max(500).optional().nullable();
const itemLongText = z.string().trim().max(4000).optional().nullable();

// One item as typed on the New Job screen, or when an item is added to / edited on an existing job. The first item on the
// screen also fills the job's own machine / component fields (see jobFieldsFromFirstItem).
export const jobItemInput = z.object({
  // 2026-11-25, "multiple jobs within a job": the job type this inside job works as (left out / null = the job's own type).
  type: z.enum(ITEM_JOB_TYPES).optional().nullable(),
  // 2026-11-25: this inside job's own customer PO (left out / null = follows the job's).
  customerPo: itemText,
  component: itemText,
  componentModel: itemText,
  componentSerial: itemText,
  componentPartNumber: itemText,
  machineMake: itemText,
  machineModel: itemText,
  machineSerial: itemText,
  plantNumber: itemText,
  machineHours: optionalDecimal,
  workRequested: itemLongText,
  conditionOnReceipt: itemLongText,
  etaDate: optionalDate,
  mechanicEtaDate: optionalDate,
  // 2026-10-30: this item's own Machinist 'Assess' / 'Final' (left out / null = follows the job's).
  stripMechanicId: optionalId,
  buildMechanicId: optionalId,
  // 2026-12-08: this inside job's own commercial & logistics values (left out / null = follows the job's).
  quoteNumber: itemText,
  quoteDate: optionalDate,
  salesOrderNumber: itemText,
  salesOrderDate: optionalDate,
  invoiceNumber: itemText,
  invoiceDate: optionalDate,
  paymentDateReceived: optionalDate,
  paymentNotApplicable: z.boolean().optional().nullable(),
  purchaseOrderNumber: itemText,
  purchaseOrderDate: optionalDate,
  purchaseOrderStatus: purchaseOrderStatusEnum.optional().nullable(),
  deliveryDate: optionalDate,
  deliveryType: deliveryTypeEnum.optional().nullable(),
  receivingTransport: deliveryTypeEnum.optional().nullable(),
});

export type JobItemInput = z.infer<typeof jobItemInput>;
export const jobItemsInput = z.array(jobItemInput).min(1).max(200);

// Editing an item: any of the fields above, and/or moving just that item to another step of the job's flow.
export const jobItemUpdateInput = jobItemInput.partial().extend({
  status: z.enum([...FLOW_JOB_STATUSES, "CANCELLED"] as [string, ...string[]]).optional(),
});

// ----------------------------------------------------------------------------
// 2026-10-29, Engineering delivery note register (see JobDeliveryNote in schema.prisma)
// ----------------------------------------------------------------------------
export const jobDeliveryNoteInput = z.object({
  deliveryDate: z.coerce.date().optional().nullable(),
  notes: longText,
  lines: z.array(z.object({
    description: z.string().trim().max(500),
    quantity: z.string().trim().max(20),
    itemId: z.string().cuid().optional().nullable(),
  })).min(1).max(200),
});

const emptyToUndefined = (value: unknown) => (value === "" || value === null ? undefined : value);
export const deliveryNotesListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  from: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  to: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1)),
  pageSize: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(200).default(50)),
});

// 2026-10-29, "link parts, specs, photos etc" to an item: move one existing record to an item of the job, or back to the whole job.
export const itemLinkInput = z.object({
  kind: z.enum(["part", "outwork", "attachment", "dimension"]),
  recordId: z.string().cuid(),
  itemId: z.string().cuid().nullable(),
});
export type ItemLinkInput = z.infer<typeof itemLinkInput>;

// 2026-10-30: a machinist / sales rep typed on a job that is not in the list yet (see addMechanicOption in service.ts).
export const staffNameInput = z.object({ name: z.string().trim().min(2, "Type at least 2 letters.").max(120) });
