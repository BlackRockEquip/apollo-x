import { ensureJobFolder, deleteStoredBlob, readStoredBlob } from "@/lib/attachments/blob-store";
import { offloadJobAttachment, offloadQuietly } from "@/lib/attachments/offload";
import { renderDocumentPdf } from "@/lib/documents/pdf";
import { saveJobDocumentInput } from "@/lib/documents/spec-schema";
import { DOCUMENT_KINDS, documentBaseName, type DocumentKind } from "@/lib/documents/titles";
import { getDocumentTitlesForCompany } from "@/lib/documents/titles-service";
import { getCompanyLetterhead } from "@/lib/master-data/company-settings-service";
import { sanitizeSegment } from "@/lib/attachments/blob-store";
import { attachmentVisibleTo, photoTypeAllowed, uploadAsPhoto } from "@/lib/jobs/attachment-visibility";
import { tagAllowed } from "@/lib/jobs/attachment-tags";
import { Prisma } from "@prisma/client";
import type { RequestContext } from "@/lib/auth/context-types";
import type { TenantPermission } from "@/lib/auth/permissions";
import { AuthorizationError, requireModule, requireTenantPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit/service";
import { notifyAdminsAndManagers } from "@/lib/notifications/service";
import { isCompanyEmailConfigured } from "@/lib/email";
import { allocateDocumentNumberTx } from "@/lib/master-data/service";
import { looseNormalized, normalized } from "@/lib/master-data/validation";
import { findPartByNumber } from "@/lib/inventory/parts-lookup";
import {
  jobsListQuery,
  jobCreateInput,
  jobUpdateInput,
  jobStatusChangeInput,
  jobCloseInput,
  jobReopenInput,
  jobFieldServiceInput,
  jobWarrantyInput,
  jobPartLineBulkAddInput,
  jobPartLineOrderUpdateInput,
  jobPartLineDescriptionUpdateInput,
  jobPartLineNotesUpdateInput,
  jobPartLineQuantityUpdateInput,
  jobPartLineReceiveInput,
  outworkAddInput,
  outworkEditInput,
  outworkReceiveInput,
  attachmentUploadInput,
  jobAttachmentNotesUpdateInput,
  jobMarkReturnedUnrepairedInput,
  jobBreakdownInput,
  machineMakeInput,
  jobItemInput,
  staffNameInput,
  jobItemsInput,
  jobItemUpdateInput,
  jobDeliveryNoteInput,
  deliveryNotesListQuery,
  itemLinkInput,
  type JobItemInput,
  type JobsListQuery,
} from "@/lib/jobs/validation";
import { MAX_ITEMS_PER_JOB, deliveryNoteItemCount, deliveryNoteNumber, itemEffectiveType, itemTag, jobFieldsFromFirstItem, jobTypeAllowsItems, readDeliveryNoteLines, summarizeFlowItems } from "@/lib/jobs/item-model";
import { createPexRecordForSupplyJob, syncPexRedeployment, syncPexReturnFromPreviousJob, syncPexStatusFromJobStatus, syncPexAwaitCoreFromDeliveryDate, syncPexUnitDescription } from "@/lib/pex/service";
import { reserveStockTx, releaseReservationTx, issueStockForJobPartLineTx, relinkJobPartLineToActivePartTx, returnStockForJobPartLineTx, reconcileJobPartLineReservationTx, reserveJobPartLineStockTx } from "@/lib/inventory/service";
import { partLineQuantities } from "@/lib/jobs/part-line-quantities";
import { jobIsWarranty, normalizeWarranty } from "@/lib/jobs/warranty";
import { StockError } from "@/lib/http/errors";
import { extractPartLinesFromSpreadsheet } from "@/lib/jobs/parts-import";
import { parsePartsPaste, type ParsedPartLineRow } from "@/lib/jobs/parts-paste";
import { MAIN_WORKSHOP_STATUS_STEPS, FIELD_SERVICE_STATUS_STEPS, ENGINEERING_STATUS_STEPS, UNIVERSAL_STATUSES, canMarkReturnedUnrepaired, flowFamilyForJobType, machinistFieldLabels, statusStepsForJobType } from "@/lib/jobs/ui";

type JobStatus = Prisma.JobGetPayload<{ select: { status: true } }>["status"];
type JobType = Prisma.JobGetPayload<{ select: { type: true } }>["type"];
type JobActivityType = Prisma.JobActivityGetPayload<{ select: { type: true } }>["type"];

// Every flow-family stepper stage except the terminal COMPLETE — kept in
// sync with src/lib/jobs/ui.ts's per-family step lists rather than
// duplicating status names here.
const WIP_STATUSES: JobStatus[] = Array.from(new Set([...MAIN_WORKSHOP_STATUS_STEPS, ...FIELD_SERVICE_STATUS_STEPS, ...ENGINEERING_STATUS_STEPS])).filter((status) => status !== "COMPLETE");

// Broadened for the Jobs & WIP list's customizable columns (see
// src/lib/jobs/wip-columns.ts) — every scalar field any column in
// JOBS_WIP_COLUMNS can show, so a user checking one of the less common
// columns (Kms travelled, Sales representative, ...) doesn't need a
// separate query. All flat scalars, no extra joins beyond the existing
// customer relation, so the added columns cost nothing beyond a slightly
// wider row.
const jobListSelect = {
  id: true,
  jobNumber: true,
  draftNumber: true,
  status: true,
  // 2026-10-01 — Jobs & WIP table's status column shows the flag next to
  // (or, once COMPLETE, folded into) the status pill — see jobStatusLabel/
  // ReturnUnrepairedPill in StatusPill.tsx and this column's own render in
  // app/(tenant)/jobs/page.tsx.
  returnedUnrepaired: true,
  breakdown: true,
  // 2026-11-20, user request: the warranty status pill shows beside the status on the Jobs & WIP table and board.
  isWarranty: true,
  warranty: { select: { status: true } },
  // 2026-10-30: the job's own machinists, shown on items that have none of their own when a multi-item job is opened in the list.
  stripMechanic: { select: { name: true } },
  buildMechanic: { select: { name: true } },
  // 2026-10-29, Engineering multi-item jobs: each item's status, so the list can show "Mixed" with a colour bar (empty for a one-item job).
  // The Jobs & WIP list also opens a multi-item job into its items (tag, component, machine, status, ETAs), so it needs more than the status.
  jobItems: {
    select: { id: true, sequence: true, type: true, customerPo: true, status: true, component: true, componentModel: true, componentSerial: true, componentPartNumber: true, machineMake: true, machineModel: true, plantNumber: true, etaDate: true, mechanicEtaDate: true, stripMechanic: { select: { name: true } }, buildMechanic: { select: { name: true } } },
    orderBy: { sequence: "asc" as const },
  },
  // 2026-10-05 — "Pex" pill next to the status on the Jobs & WIP table
  // (user request) for jobs directly allocated to PEX Inventory: a return
  // record that's not scrapped and not yet redeployed (consumedByJobId null)
  // while the job itself has arrived (not TO_BE_RECEIVED) — i.e. the unit is
  // in PEX Stock, whether directly allocated or a PEX Return job still being
  // repaired / waiting to be reallocated. Same test as pexInStock in
  // JobWorkspace.tsx and listPexInventory's own base filter in pex/service.ts.
  pexAsReturn: { select: { status: true, consumedByJobId: true, supplyJobId: true } },
  type: true,
  customerReference: true,
  customerPo: true,
  dateReceived: true,
  machineMake: true,
  machineModel: true,
  machineSerial: true,
  component: true,
  componentModel: true,
  componentType: true,
  componentSerial: true,
  componentPartNumber: true,
  description: true,
  etaDate: true,
  mechanicEtaDate: true,
  relationshipNotes: true,
  quoteNumber: true,
  quoteDate: true,
  salesOrderNumber: true,
  salesOrderDate: true,
  invoiceNumber: true,
  invoiceDate: true,
  purchaseOrderNumber: true,
  purchaseOrderDate: true,
  purchaseOrderStatus: true,
  deliveryDate: true,
  deliveryType: true,
  receivingTransport: true,
  kmsTravelled: true,
  paymentDateReceived: true,
  machineHours: true,
  plantNumber: true,
  reportNumber: true,
  importTrackingNumber: true,
  previousJobNumber: true,
  salesRepresentativeId: true,
  salesRepresentative: { select: { id: true, name: true } },
  createdAt: true,
  updatedAt: true,
  customer: { select: { id: true, name: true, tradingName: true, accountCode: true } },
} satisfies Prisma.JobSelect;

function requireJobs(ctx: RequestContext, permission: TenantPermission) {
  requireModule(ctx, "JOBS_WIP", "WRITE");
  requireTenantPermission(ctx, permission);
  return ctx.companyId!;
}

// 2026-10-16, industry builds step B: parts, outwork, field service and the
// PEX job types each belong to their own optional module, so a company that
// doesn't have the module can't use them, even though Jobs & WIP itself is
// always on. (Reading what is already on a job is handled on the job screen.)
function requireJobTypeModule(ctx: RequestContext, type: string) {
  if (type === "FIELD_SERVICE") requireModule(ctx, "FIELD_SERVICE", "WRITE");
  else if (type === "PEX_SUPPLY" || type === "PEX_RETURN") requireModule(ctx, "PEX_STOCK", "WRITE");
}

// 2026-10-16, industry builds step C: "Stock levels" off means the company
// keeps no stock figures. Part lines then skip the catalog lookup, the stock
// check and the reservation, and run To be ordered -> Ordered -> Received.
function stockTrackingOn(ctx: RequestContext) {
  return (ctx.moduleAccess.get("INVENTORY") ?? "DENIED") !== "DENIED";
}

// 2026-10-20, user request (Engineering Business, user type "WIP View"): that user sees only the Jobs & WIP table - no job screen, no
// attachments, no option lists. Only the table's own list (requireJobsList) is open to them.
function requireJobsList(ctx: RequestContext) {
  requireModule(ctx, "JOBS_WIP", "READ");
  requireTenantPermission(ctx, "JOBS_VIEW");
  return ctx.companyId!;
}

function requireJobsRead(ctx: RequestContext) {
  if (ctx.tenantRole === "WIP_VIEWER") throw new AuthorizationError();
  return requireJobsList(ctx);
}

// 2026-10-01 — user request ("User type: User/Mechanic — Users are not
// allowed to edit fields except the following: Notes / Parts List section
// / Outwork", clarified to also lock the status stepper and the Warranty
// panel): server-side defense-in-depth behind the UI lock in
// JobWorkspace.tsx. Status transitions, field-service info and warranty
// info are all discrete button-triggered actions (not continuous autosave
// like updateJob's form fields), so an outright rejection is correct and
// safe here — unlike updateJob, which instead silently drops disallowed
// fields (see its own comment below) because its autosave payload always
// resends the *whole* form, not just what changed.
function requireNotMechanicRestricted(ctx: RequestContext) {
  if (ctx.tenantRole === "USER") throw new AuthorizationError("Your role can only edit Notes, the parts list and outwork on a job.");
}

// 2026-09-19 — "Mechanic Strip"/"Mechanic Assemble" fields (user request).
// Job.stripMechanicId/buildMechanicId were already fully wired end to end
// server-side (see getMechanicOrNull and its call sites in createJob/
// updateJob below) — same "backend exists, no UI yet" gap as Date in
// before it. The two new dropdowns need a list of assignable staff; this
// is a lightweight JOBS_VIEW-gated list — same pattern as
// listManufacturerOptions/listStorageLocationOptions in inventory/
// service.ts — so a user with ordinary JOBS_VIEW but not separately
// granted Users admin access doesn't get a silently empty dropdown.
//
// 2026-09-19, later the same day — user request: "User Setup will be
// where an admin can setup Mechanic Names that the corresponding fields
// in jobs pickup." stripMechanicId/buildMechanicId were originally FK'd
// to real UserIdentity/CompanyMembership records, but real workshop
// mechanics very often don't have a system login, so this now reads from
// the lightweight, admin-managed Mechanic table (see the Mechanic model
// comment in schema.prisma, and its CRUD in users/service.ts) instead of
// CompanyMembership. See migration 20260919130000_mechanics for how any
// already-live assignment was preserved across the retarget.
export async function listMechanicOptions(ctx: RequestContext) {
  const companyId = requireJobsRead(ctx);
  const mechanics = await prisma.mechanic.findMany({
    where: { companyId, active: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return { items: mechanics.map((m) => ({ id: m.id, label: m.name })) };
}

// 2026-09-22 — user request: "add Sales Representative same as mechanic
// field." Same JOBS_VIEW-gated options list as listMechanicOptions above,
// for the "Sales representative" dropdown on the Job view — see the
// SalesRepresentative model comment in schema.prisma.
export async function listSalesRepresentativeOptions(ctx: RequestContext) {
  const companyId = requireJobsRead(ctx);
  const salesRepresentatives = await prisma.salesRepresentative.findMany({
    where: { companyId, active: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return { items: salesRepresentatives.map((s) => ({ id: s.id, label: s.name })) };
}

// 2026-10-30, user request: a machinist or sales rep typed on a job that is not in the dropdown is added to the list (the same lists
// Settings > Users > User Setup manages). Whoever may create or edit a job may do this; a name that already exists (any capitals, even one
// switched off in User Setup) is reused, never duplicated.
function requireJobsEditOrCreate(ctx: RequestContext) {
  try {
    return requireJobs(ctx, "JOBS_EDIT");
  } catch (error) {
    if (!(error instanceof AuthorizationError)) throw error;
    return requireJobs(ctx, "JOBS_CREATE");
  }
}

export async function addMechanicOption(ctx: RequestContext, raw: unknown) {
  const companyId = requireJobsEditOrCreate(ctx);
  requireNotMechanicRestricted(ctx);
  const { name } = staffNameInput.parse(raw);
  const existing = await prisma.mechanic.findFirst({ where: { companyId, name: { equals: name, mode: "insensitive" } } });
  if (existing) {
    if (!existing.active) await prisma.mechanic.update({ where: { id: existing.id }, data: { active: true } });
    return { id: existing.id, label: existing.name, created: false };
  }
  const created = await prisma.mechanic.create({ data: { companyId, name, active: true } });
  await prisma.auditEvent.create({ data: { companyId, actorId: ctx.userId, supportAccessId: ctx.supportAccessId, correlationId: ctx.correlationId, source: "UI", module: "JOBS_WIP", entityType: "Mechanic", entityId: created.id, action: "MECHANIC_CREATED", afterData: { name: created.name, active: true, via: "job screen" } } });
  return { id: created.id, label: created.name, created: true };
}

export async function addSalesRepresentativeOption(ctx: RequestContext, raw: unknown) {
  const companyId = requireJobsEditOrCreate(ctx);
  requireNotMechanicRestricted(ctx);
  const { name } = staffNameInput.parse(raw);
  const existing = await prisma.salesRepresentative.findFirst({ where: { companyId, name: { equals: name, mode: "insensitive" } } });
  if (existing) {
    if (!existing.active) await prisma.salesRepresentative.update({ where: { id: existing.id }, data: { active: true } });
    return { id: existing.id, label: existing.name, created: false };
  }
  const created = await prisma.salesRepresentative.create({ data: { companyId, name, active: true } });
  await prisma.auditEvent.create({ data: { companyId, actorId: ctx.userId, supportAccessId: ctx.supportAccessId, correlationId: ctx.correlationId, source: "UI", module: "JOBS_WIP", entityType: "SalesRepresentative", entityId: created.id, action: "SALES_REPRESENTATIVE_CREATED", afterData: { name: created.name, active: true, via: "job screen" } } });
  return { id: created.id, label: created.name, created: true };
}

function notFound(): never {
  throw new Error("NOT_FOUND");
}

function decimalOrNull(value: number | null | undefined) {
  return value == null ? null : new Prisma.Decimal(value);
}

async function getCustomerOrThrow(companyId: string, customerId: string) {
  const customer = await prisma.customer.findFirst({ where: { id: customerId, companyId, active: true } });
  if (!customer) notFound();
  return customer;
}

async function getMechanicOrNull(companyId: string, mechanicId: string | null | undefined) {
  if (!mechanicId) return null;
  const mechanic = await prisma.mechanic.findFirst({ where: { id: mechanicId, companyId } });
  if (!mechanic) notFound();
  return mechanicId;
}

async function getSalesRepresentativeOrNull(companyId: string, salesRepresentativeId: string | null | undefined) {
  if (!salesRepresentativeId) return null;
  const salesRep = await prisma.salesRepresentative.findFirst({ where: { id: salesRepresentativeId, companyId } });
  if (!salesRep) notFound();
  return salesRepresentativeId;
}

async function getJobScoped(companyId: string, id: string) {
  const job = await prisma.job.findFirst({
    where: { id, companyId },
    include: {
      customer: {
        include: {
          branches: { where: { active: true }, orderBy: { name: "asc" } },
          contacts: { where: { active: true }, orderBy: [{ isPrimary: "desc" }, { firstName: "asc" }] },
          addresses: { where: { active: true }, orderBy: [{ isPrimary: "desc" }, { type: "asc" }] },
        },
      },
      company: { select: { id: true, legalName: true, tradingName: true } },
      createdBy: true,
      updatedBy: true,
      closedBy: true,
      stripMechanic: true,
      buildMechanic: true,
      salesRepresentative: true,
      // 2026-09-19 — user report: "sometimes it takes long to load when
      // clicking to go into a job, is there a problem? check". Investigated
      // getJobScoped (this query) as the prime suspect, since it's the one
      // query every job-detail page load depends on. Found two unbounded
      // includes that both grow without limit for the life of a job:
      //
      // 1. noteEntries — dropped entirely. The comment already on this line
      //    said the JobWorkspace UI no longer reads this list (replaced by
      //    the plain `notes` scalar column) — confirmed by grep, zero
      //    references to `noteEntries` anywhere else in src/. It was still
      //    being fetched (with a join to createdBy) on every single job
      //    load for a value the UI throws away. The rows themselves aren't
      //    touched — this only stops loading them here.
      //
      // 2. activities — this one IS shown (the History tab), so it can't
      //    just be dropped, but it was unbounded too, and every autosave
      //    save (JobWorkspace's 1200ms-debounced full-form autosave) calls
      //    addActivity with a "Job details updated" entry on every save,
      //    not only on a real change — see the call site further down in
      //    this file. A job that's been actively worked over weeks/months
      //    can easily accumulate hundreds of these, each one row this query
      //    was pulling in full (plus its own actor join) on every load.
      //    Capped to the most recent 100 (already ordered newest-first) —
      //    plenty for the History tab, and bounds the worst case instead of
      //    letting an old, heavily-edited job get slower to open forever.
      activities: { take: 100, include: { actor: { select: { id: true, displayName: true, email: true } } }, orderBy: { createdAt: "desc" } },
      fieldServiceReport: true,
      warranty: true,
      components: true,
      // 2026-10-29, Engineering multi-item jobs: the job's items (empty for an ordinary one-item job).
      jobItems: { orderBy: { sequence: "asc" } },
      // Specification (dimension) reports: only their item, so the item list and tab counts can show how many each item has.
      dimensionReports: { select: { id: true, itemId: true } },
      // Full replace (2026-09-09) of the old PexStockUnit/PexSupplyLink
      // includes above — see schema.prisma's PexRecord comment. A job is
      // linked on at most one of these three legs at a time.
      // 2026-12-01: every PEX record of this supply job, oldest first (one per return job; a second return job gets its own record).
      pexSupplyRecords: {
        orderBy: { createdAt: "asc" },
        include: { returnJob: { select: { id: true, jobNumber: true, draftNumber: true, status: true } } },
      },
      pexAsReturn: {
        // 2026-10-08 — consumedByJob added: the job this unit was redeployed on
        // (another job whose "Previous job number" is this return job). Feeds
        // the "Redeployed" card beside the PEX Return panel; before this it was
        // never loaded, so the panel's "Redeployed on" note and the hiding of
        // Scrap / Undo for a redeployed unit could not work.
        include: {
          supplyJob: { select: { id: true, jobNumber: true, draftNumber: true, status: true } },
          consumedByJob: { select: { id: true, jobNumber: true, draftNumber: true, status: true, type: true, deliveryDate: true, customer: { select: { name: true, tradingName: true } } } },
        },
      },
      pexConsumedBy: {
        include: { returnJob: { select: { id: true, jobNumber: true, draftNumber: true } } },
      },
      // Parts list — replaces the old reserve/issue/return "Parts required"
      // workflow (see schema.prisma's JobPartLine comment). Much simpler
      // than the old partRequirements/allocations/movements chain: each row
      // is its own record with a direct status, no derived summary needed.
      partLines: {
        include: {
          // 2026-09-29, user request: "when in a job, adding a part checks
          // the stock but does not show qty on hand." A pasted/imported
          // part number is already cross-checked against the catalog (see
          // JobPartLine.partId's own schema comment) — this just also
          // pulls that matched part's current stock balance per location
          // so the UI can total and show it, the same sum-across-locations
          // the Stock Levels screen already does (see sumBalances in
          // inventory/service.ts) — not selecting anything else about
          // location here since only the total is shown on this table.
          part: { select: { id: true, partNumber: true, description: true, unitOfMeasure: true, stockBalances: { select: { quantityOnHand: true, quantityReserved: true } } } },
          orderedFromSupplier: { select: { id: true, name: true } },
        },
        // id breaks ties so lines created in the same instant keep one fixed order (the pick slip uses the same order).
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
      // Outwork — new (see schema.prisma's OutworkItem comment).
      outworkItems: {
        include: {
          // 2026-09-16 — vatNumber + the supplier's own address, added so
          // the outwork delivery note (see JobWorkspace.tsx's
          // printDeliveryNote) can print the supplier's full block —
          // name, address lines, VAT number — instead of just its name.
          // Same "one address, primary first" convention as the customer
          // include above.
          supplier: { select: { id: true, name: true, vatNumber: true, addresses: { where: { active: true }, orderBy: [{ isPrimary: "desc" }, { type: "asc" }], take: 1 } } },
        },
        orderBy: { createdAt: "desc" },
      },
      // RFQ (request for quote) — new (see schema.prisma's JobRfqRequest
      // comment). fileName/mimeType/sizeBytes are included so the UI can
      // show "a file is attached" without pulling the raw bytes down;
      // the bytes themselves are only fetched by the dedicated download
      // route (see rfq/[rfqId]/quote/file/route.ts).
      rfqRequests: {
        // select (not include) at this level — same reason as quote below:
        // JobRfqRequest now also carries an outbound attachmentData Bytes
        // column (added 2026-09-14), and a bare `include` would pull every
        // attached file's raw bytes into every job-detail load. Listing
        // the scalar fields explicitly (minus attachmentData) keeps this
        // to metadata only; the bytes are fetched on demand by the
        // dedicated route (GET /api/v1/jobs/[id]/rfq?rfqId=...).
        select: {
          id: true,
          jobId: true,
          supplierId: true,
          partsSummary: true,
          status: true,
          lastSendError: true,
          requestedAt: true,
          createdAt: true,
          updatedAt: true,
          attachmentFileName: true,
          attachmentMimeType: true,
          attachmentSizeBytes: true,
          supplier: { select: { id: true, name: true, mainEmail: true } },
          quote: {
            select: {
              id: true,
              fileName: true,
              mimeType: true,
              sizeBytes: true,
              notes: true,
              receivedAt: true,
              lines: true,
            },
          },
        },
        orderBy: [{ requestedAt: "desc" }],
      },
      // Attachments — new (see schema.prisma's JobAttachment comment).
      // Same convention as rfqRequests.quote above: metadata only here so
      // the UI can list/download-link without pulling every file's raw
      // bytes down on every job load — the bytes themselves are only
      // fetched by the dedicated download route.
      attachments: {
        select: { id: true, fileName: true, mimeType: true, sizeBytes: true, notes: true, tag: true, isPhoto: true, itemId: true, createdAt: true, createdBy: { select: { displayName: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!job) notFound();

  return job;
}

async function getPartLineScoped(companyId: string, jobId: string, lineId: string) {
  const line = await prisma.jobPartLine.findFirst({ where: { id: lineId, companyId, jobId } });
  if (!line) notFound();
  return line;
}

async function getOutworkItemScoped(companyId: string, jobId: string, itemId: string) {
  const item = await prisma.outworkItem.findFirst({ where: { id: itemId, companyId, jobId } });
  if (!item) notFound();
  return item;
}

// 2026-10-29, "link parts, specs, photos etc" to an item: parts, outwork, photos / attachments and specification reports can be
// tied to one item of a multi-item job (the itemId column; empty = the whole job). The item must belong to this job.
async function resolveJobItem(client: Pick<Prisma.TransactionClient, "jobItem">, companyId: string, jobId: string, itemId: string | null | undefined) {
  if (!itemId) return null;
  const item = await client.jobItem.findFirst({ where: { id: itemId, jobId, companyId }, select: { id: true, sequence: true } });
  if (!item) throw new Error("That item is not on this job.");
  return item;
}

const COMPLETED_VIEW_STATUSES: JobStatus[] = ["COMPLETE", "CLOSED", "CANCELLED"];

function jobStatusScope(query: JobsListQuery): Prisma.JobWhereInput {
  const viewStatuses = query.view === "wip" ? WIP_STATUSES : query.view === "completed" ? COMPLETED_VIEW_STATUSES : null;
  if (query.status) {
    if (viewStatuses && !viewStatuses.includes(query.status as JobStatus)) return { status: { in: [] } };
    return { status: query.status };
  }
  return viewStatuses ? { status: { in: viewStatuses } } : {};
}

// Company/status/type/view filters only — no text search. Shared by
// mapListWhere below (which adds the text OR on top) and expandLinkedJobIds
// (which needs the same scoping for a linked job it pulls in by chain
// traversal, not by text match, to still respect active filters).
function mapListScopeWhere(companyId: string, query: JobsListQuery): Prisma.JobWhereInput {
  return {
    companyId,
    ...(query.type ? { type: query.type } : {}),
    // 2026-10-06, user report: "clicking on dashboard await go ahead jobs,
    // takes me to job wip page but filter doesnt work correctly". A status
    // and a view (wip / completed) used to be two spreads writing the same
    // `status` key, so view=wip silently overwrote status=AWAITING_GO_AHEAD
    // and the list showed every WIP job. They are now combined: the status
    // must be one of the view's statuses (otherwise nothing matches).
    ...jobStatusScope(query),
    // 2026-10-01 — backs the Jobs & WIP "Returned unrepaired" filter chip,
    // now a flag filter rather than a status filter (see JOB_WIP_FILTERS'
    // own comment in jobs/ui.ts).
    ...(query.returnedUnrepaired ? { returnedUnrepaired: true } : {}),
    // 2026-10-05 — "Pex" status filter: the unit is in PEX Stock (see
    // jobListSelect's pexAsReturn comment) — mirrors listPexInventory.
    ...(query.pexAllocated ? { pexAsReturn: { is: { status: { not: "SCRAPPED" as const }, consumedByJobId: null, OR: [{ supplyJobId: null }, { returnJob: { is: { status: { not: "TO_BE_RECEIVED" as const } } } }] } } } : {}),
  };
}

// 2026-10-01 — user request ("Mechanic users - search fields, by customer
// name need to be removed"): the three `customer: {...}` branches below
// match on the customer's own name/trading name/account code — exactly the
// identity data a Mechanic is already blocked from seeing everywhere else
// (the Customer/Customer trading name columns on this same list are hidden
// behind CUSTOMERS_VIEW — see filterColumnsByPermission's COLUMN_PERMISSIONS
// in wip-columns.ts — and a job's own customer object is redacted from the
// API response for anyone without it — see getJob's `ctx.tenantPermissions.
// has("CUSTOMERS_VIEW") ? job.customer : null`). Letting a Mechanic search
// BY that same data, even while unable to see it in the results, defeats
// the point of hiding it, so this reuses the same CUSTOMERS_VIEW gate.
// customerReference/customerPo are left in regardless of this flag — those
// are job-side reference/PO numbers someone typed in, not the customer's own
// identity, and a Mechanic may well know a job by its PO number.
function mapListWhere(companyId: string, query: JobsListQuery, canSearchCustomerName: boolean): Prisma.JobWhereInput {
  const contains = { contains: query.q, mode: "insensitive" as const };
  return {
    ...mapListScopeWhere(companyId, query),
    ...(query.q ? {
      OR: [
        { jobNumber: contains },
        { draftNumber: contains },
        // Chained/linked jobs (a PEX redeployment, a warranty follow-up, or
        // any job someone typed a prior job's number into) are found by
        // their OWN job number/customer/etc. already, but not by searching
        // for the EARLIER job's number they're linked to — previousJobNumber
        // was missing from this OR entirely. Reported directly by the user:
        // "when searching through jobs, jobs are not linked through
        // previous job number." Without this, searching for job BRE1050
        // would not surface the later job that has "BRE1050" in its own
        // Previous job number field, even though that's exactly the kind of
        // relationship this search is meant to help someone trace. This
        // only covers one direction though (searching the EARLIER job's
        // number finds the LATER job) — see expandLinkedJobIds below for
        // the other direction (searching the LATER job's number finds the
        // EARLIER one it links back to).
        { previousJobNumber: contains },
        { customerReference: contains },
        { customerPo: contains },
        { machineModel: contains },
        { machineSerial: contains },
        { component: contains },
        { componentModel: contains },
        { componentSerial: contains },
        { componentPartNumber: contains },
        { description: contains },
        // 2026-10-30, user request: the search looks through every field of the job: machine, component, commercial and the people on it.
        { machineMake: contains },
        { componentType: contains },
        { plantNumber: contains },
        { reportNumber: contains },
        { importTrackingNumber: contains },
        { relationshipNotes: contains },
        { quoteNumber: contains },
        { salesOrderNumber: contains },
        { invoiceNumber: contains },
        { purchaseOrderNumber: contains },
        { salesRepresentative: { name: contains } },
        { stripMechanic: { name: contains } },
        { buildMechanic: { name: contains } },
        { jobItems: { some: { OR: [{ customerPo: contains }, { component: contains }, { componentModel: contains }, { componentSerial: contains }, { componentPartNumber: contains }, { machineMake: contains }, { machineModel: contains }, { plantNumber: contains }] } } },
        ...(canSearchCustomerName ? [
          { customer: { name: contains } },
          { customer: { tradingName: contains } },
          { customer: { accountCode: contains } },
        ] : []),
      ],
    } : {}),
  };
}

// Bidirectional expansion of the previousJobNumber chain, starting from
// whatever mapListWhere's text search directly matched. Reported directly
// by the user: "when searching bre1070, it does not pickup BRE1050" — where
// BRE1070 is a later job whose own previousJobNumber is "BRE1050" (e.g. a
// redeployed PEX unit). previousJobNumber being in mapListWhere's OR
// already means searching "BRE1050" finds BRE1070 (BRE1070's OWN field
// contains the query), but searching "BRE1070" does NOT find BRE1050 —
// nothing on BRE1050's own record mentions "BRE1070" at all, so text
// matching alone can never find it that direction. This walks the chain
// outward from every directly-matched job instead, both ways (the job a
// match points back to via its own previousJobNumber, and any job that
// points forward at a match), so searching either end of a link surfaces
// the whole chain. Hop-capped as a defensive backstop against a data cycle
// looping forever — same spirit as getPreviousPexCycle's own cap in
// pex/service.ts, just smaller, since this is a search result rather than
// a full audit trail. scopeWhere (company/status/type/view, no text) is
// applied to every hop so a linked job outside the current filters (e.g.
// completed, while viewing "WIP only") doesn't unexpectedly appear.
async function expandLinkedJobIds(
  scopeWhere: Prisma.JobWhereInput,
  seed: Array<{ id: string; jobNumber: string | null; previousJobNumber: string | null }>,
): Promise<string[]> {
  const known = new Map(seed.map((row) => [row.id, row]));
  let frontier = seed;
  for (let hop = 0; hop < 10 && frontier.length > 0; hop++) {
    const knownNumbers = new Set([...known.values()].map((row) => row.jobNumber).filter((n): n is string => !!n));
    const wantedNumbers = [...new Set(frontier.map((row) => row.previousJobNumber).filter((n): n is string => !!n && !knownNumbers.has(n)))];
    const frontierNumbers = frontier.map((row) => row.jobNumber).filter((n): n is string => !!n);
    if (wantedNumbers.length === 0 && frontierNumbers.length === 0) break;
    const next = await prisma.job.findMany({
      where: {
        ...scopeWhere,
        id: { notIn: [...known.keys()] },
        OR: [
          ...(wantedNumbers.length ? [{ jobNumber: { in: wantedNumbers } }] : []),
          ...(frontierNumbers.length ? [{ previousJobNumber: { in: frontierNumbers } }] : []),
        ],
      },
      select: { id: true, jobNumber: true, previousJobNumber: true },
    });
    if (next.length === 0) break;
    for (const row of next) known.set(row.id, row);
    frontier = next;
  }
  return [...known.keys()];
}

async function addActivity(tx: Prisma.TransactionClient, ctx: RequestContext, jobId: string, type: JobActivityType, description: string, metadata?: Prisma.InputJsonValue) {
  await tx.jobActivity.create({
    data: { companyId: ctx.companyId!, jobId, type, description, metadata, actorId: ctx.userId },
  });
}

// jobNumber is a plain String (`"BRE" + zero-padded sequence`, e.g. "BRE999",
// "BRE1000" — see the numbering allocator in src/lib/master-data/service.ts),
// not an Int, so a database-level `orderBy: { jobNumber: "desc" }` sorts it
// lexicographically, not numerically. That's fine right up until a
// sequence's digit count grows past its configured zero-padding width — at
// that point "BRE999" (3 digits) string-sorts *ahead* of "BRE1000" (4
// digits), because "9" > "1" at the first differing character. Reported
// directly by the user: "table view starts at BRE999 but there are jobs
// that are higher on the list." Fixed by pulling the trailing run of digits
// out of each jobNumber and comparing those numerically instead — works
// regardless of prefix, padding width, or how many digits the sequence has
// grown to. A job with no parseable digits (including the null jobNumber a
// small number of legacy pre-numbering-fix jobs can still have) sorts to
// the same end of the list in both directions, same as the intent of the
// old `nulls` handling this replaces.
function jobNumberSortValue(jobNumber: string | null): number {
  const match = jobNumber?.match(/(\d+)(?!.*\d)/);
  return match ? parseInt(match[1], 10) : -1;
}

export async function listJobs(ctx: RequestContext, raw: unknown) {
  return listJobsForCompany(ctx, requireJobsList(ctx), raw);
}

// 2026-10-19, user request: a Store Controller has Stock Levels, Pick slips and PEX Inventory but not Jobs & WIP. The pick slip
// window still has to list jobs to choose from, so this gives that one list to anyone who may create pick slips (the Pick slips
// module plus INVENTORY_ISSUE), without opening the Jobs screens to them.
export async function listJobsForPickSlip(ctx: RequestContext, raw: unknown) {
  requireModule(ctx, "PICK_SLIPS", "WRITE");
  requireTenantPermission(ctx, "INVENTORY_ISSUE");
  return listJobsForCompany(ctx, ctx.companyId!, raw);
}

async function listJobsForCompany(ctx: RequestContext, companyId: string, raw: unknown) {
  const query = jobsListQuery.parse(raw);
  // The WIP View user type never sees completed jobs: whatever view or status they ask for, the list is the work in progress.
  if (ctx.tenantRole === "WIP_VIEWER") query.view = "wip";
  const scopeWhere = mapListScopeWhere(companyId, query);
  // No DB-level orderBy/skip/take anywhere below — see jobNumberSortValue
  // above for why job number can't be sorted correctly as a plain string
  // column. Sorting and paging happen further down, in application code,
  // over the full matching set (select is scalars-only, no relations, so
  // this stays cheap even for a company with several thousand jobs).
  const rows = query.q
    ? await (async () => {
        const textWhere = mapListWhere(companyId, query, ctx.tenantPermissions.has("CUSTOMERS_VIEW"));
        const seed = await prisma.job.findMany({ where: textWhere, select: { id: true, jobNumber: true, previousJobNumber: true } });
        const ids = await expandLinkedJobIds(scopeWhere, seed);
        return prisma.job.findMany({ where: { ...scopeWhere, id: { in: ids } }, select: jobListSelect });
      })()
    : await prisma.job.findMany({ where: scopeWhere, select: jobListSelect });
  const total = rows.length;
  const direction = query.sort === "oldest" ? 1 : -1;
  const sorted = rows.slice().sort((a, b) => direction * (jobNumberSortValue(a.jobNumber) - jobNumberSortValue(b.jobNumber)));
  const start = (query.page - 1) * query.pageSize;
  const items = sorted.slice(start, start + query.pageSize);
  return { items, total, page: query.page, pageSize: query.pageSize };
}

// 2026-10-22, user request: "Machine Make - if a manufacturer is not listed it adds to list". A make typed on a job that is not
// yet a manufacturer is added to the company's manufacturers list (matched ignoring case and surrounding spaces, against active
// AND inactive manufacturers so a switched-off one is never duplicated). New jobs do this when the job is created; on an
// existing job the form calls addMachineMakeToManufacturers once the person has finished typing the make (the job form
// autosaves while typing, so saving alone must not create a manufacturer for every half-typed word).
async function ensureManufacturerListedTx(tx: Prisma.TransactionClient, ctx: RequestContext, companyId: string, make: string | null | undefined): Promise<boolean> {
  const name = (make ?? "").trim().slice(0, 150);
  if (name.length < 2) return false;
  const nameNormalized = normalized(name)!;
  if (await tx.manufacturer.findFirst({ where: { companyId, nameNormalized }, select: { id: true } })) return false;
  const created = await tx.manufacturer.create({ data: { companyId, name, nameNormalized } });
  await tx.auditEvent.create({
    data: { companyId, actorId: ctx.userId, supportAccessId: ctx.supportAccessId, correlationId: ctx.correlationId, source: "UI", module: "MASTER_DATA", entityType: "manufacturers", entityId: created.id, action: "CREATE", afterData: { id: created.id, name, addedFrom: "job machine make" } },
  });
  return true;
}

export async function addMachineMakeToManufacturers(ctx: RequestContext, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  const { name } = machineMakeInput.parse(raw);
  const created = await prisma.$transaction((tx) => ensureManufacturerListedTx(tx, ctx, companyId, name));
  return { created, name };
}

// The job fields that mirror item 1 on a multi-item job (see JobItem in schema.prisma).
const ITEM_MANAGED_JOB_FIELDS = ["machineMake", "machineModel", "machineSerial", "component", "componentModel", "componentType", "componentSerial", "componentPartNumber", "plantNumber", "machineHours", "type"] as const;

// The first step of an inside job. It uses the job's start status when it works as the same flow as the job (so an import's chosen
// status still applies); an inside job of another type starts at the beginning of its own list.
function itemStartStatus(itemType: string, jobType: string, jobStart: JobStatus, build: string | null | undefined): JobStatus {
  return flowFamilyForJobType(itemType as JobType, build) === flowFamilyForJobType(jobType as JobType, build) ? jobStart : statusStepsForJobType(itemType as JobType, build)[0];
}

// Creates a job, numbered and active straight away: it starts at the first
// stage of its own flow (or `options.initialStatus` when a caller such as the
// spreadsheet import needs a different one). There is no draft state.
export async function createJob(ctx: RequestContext, raw: unknown, options?: { literalJobNumber?: string; initialStatus?: JobStatus }) {
  const companyId = requireJobs(ctx, "JOBS_CREATE");
  const input = jobCreateInput.parse(raw);
  // 2026-11-25, "multiple jobs within a job": the New Job screen sends one entry per inside job, each with its own job type. Job.type
  // mirrors item 1, so the first item's type decides what the job itself is. PEX jobs never carry items.
  const rawItems = (raw as { items?: unknown } | null)?.items;
  let itemsInput = rawItems !== undefined && rawItems !== null ? jobItemsInput.parse(rawItems) : null;
  if (itemsInput?.[0]?.type) input.type = itemsInput[0].type;
  if (!jobTypeAllowsItems(input.type)) itemsInput = null;
  // 2026-11-11: warranty is a tickbox on the job, not a job type. An old client sending type WARRANTY becomes Standard repair + the tickbox.
  const warrantyChoice = normalizeWarranty(input.type, input.isWarranty);
  input.type = warrantyChoice.type as typeof input.type;
  requireJobTypeModule(ctx, input.type);
  for (const itemType of new Set((itemsInput ?? []).map((item) => item.type).filter((type): type is NonNullable<typeof type> => !!type))) requireJobTypeModule(ctx, itemType);
  await getCustomerOrThrow(companyId, input.customerId);
  const stripMechanicId = await getMechanicOrNull(companyId, input.stripMechanicId);
  const buildMechanicId = await getMechanicOrNull(companyId, input.buildMechanicId);
  const salesRepresentativeId = await getSalesRepresentativeOrNull(companyId, input.salesRepresentativeId);
  if (input.relatedJobId) await getJobScoped(companyId, input.relatedJobId);
  // 2026-10-29, Engineering multi-item jobs: the New Job screen sends every item the customer brought in. Only Engineering companies
  // use this; with several items the job gets one JobItem row each and item 1 also fills the job's own machine / component
  // fields (so lists, search and printed documents keep working). One item is just an ordinary job.
  const multiItems = itemsInput && itemsInput.length >= 2 ? itemsInput : null;
  if (multiItems) for (const item of multiItems) await checkItemMachinists(companyId, item);
  if (itemsInput) Object.assign(input, jobFieldsFromFirstItem(itemsInput[0]), { machineHours: itemsInput[0].machineHours ?? null });
  const job = await prisma.$transaction(async (tx) => {
    // Numbered immediately at creation, matching ModApp's nextJobNumber.
    // PEX Supply/Return jobs draw from the "PEX_JOB" sequence; every other
    // type draws from "JOB". Throws SEQUENCE_NOT_FOUND if the company hasn't
    // set up (and activated) a Numbering entry for that document type yet.
    // literalJobNumber lets a caller preserve a job's own real number
    // instead of allocating a fresh one from this company's Numbering
    // sequence — currently only the historical Jobs import
    // (src/lib/import-export/service.ts) passes it, so a legacy job can
    // keep its original number on the way in. Never exposed through the
    // public create-job API/validation (jobCreateInput has no such
    // field) — only this internal service function accepts it, as a
    // second, explicit argument, so the ordinary New Job form still can't
    // set an arbitrary number by itself.
    const jobNumber = options?.literalJobNumber
      ? options.literalJobNumber
      : await allocateDocumentNumberTx(tx, ctx, input.type === "PEX_SUPPLY" || input.type === "PEX_RETURN" ? "PEX_JOB" : "JOB");
    const startStatus = options?.initialStatus ?? statusStepsForJobType(input.type as JobType, ctx.industryBuild)[0];
    const created = await tx.job.create({
      data: {
        companyId,
        jobNumber,
        status: startStatus,
        customerId: input.customerId,
        customerReference: input.customerReference,
        customerPo: input.customerPo,
        dateReceived: input.dateReceived,
        machineMake: input.machineMake,
        machineModel: input.machineModel,
        machineSerial: input.machineSerial,
        component: input.component,
        componentModel: input.componentModel,
        componentType: input.componentType,
        componentSerial: input.componentSerial,
        componentPartNumber: input.componentPartNumber,
        description: input.description,
        notes: input.notes,
        type: input.type as JobType,
        isWarranty: warrantyChoice.isWarranty,
        etaDate: input.etaDate,
        mechanicEtaDate: input.mechanicEtaDate,
        relationshipNotes: input.relationshipNotes,
        relatedJobId: input.relatedJobId,
        stripMechanicId,
        buildMechanicId,
        quoteNumber: input.quoteNumber,
        quoteDate: input.quoteDate,
        salesOrderNumber: input.salesOrderNumber,
        salesOrderDate: input.salesOrderDate,
        invoiceNumber: input.invoiceNumber,
        invoiceDate: input.invoiceDate,
        purchaseOrderNumber: input.purchaseOrderNumber,
        purchaseOrderDate: input.purchaseOrderDate,
        ...(input.purchaseOrderStatus !== undefined ? { purchaseOrderStatus: input.purchaseOrderStatus } : {}),
        deliveryDate: input.deliveryDate,
        deliveryType: input.deliveryType,
        receivingTransport: input.receivingTransport,
        kmsTravelled: input.kmsTravelled,
        siteContactName: input.siteContactName,
        siteContactPhone: input.siteContactPhone,
        siteAddress: input.siteAddress,
        accessNotes: input.accessNotes,
        paymentDateReceived: input.paymentDateReceived,
        ...(input.paymentNotApplicable !== undefined ? { paymentNotApplicable: input.paymentNotApplicable } : {}),
        machineHours: decimalOrNull(input.machineHours === undefined || input.machineHours === null ? null : Number(input.machineHours)),
        plantNumber: input.plantNumber,
        reportNumber: input.reportNumber,
        importTrackingNumber: input.importTrackingNumber,
        previousJobNumber: input.previousJobNumber,
        salesRepresentativeId,
        createdById: ctx.userId,
        updatedById: ctx.userId,
      },
      include: { customer: true },
    });
    // A warranty job starts with a Pending claim, so the Warranty tab and the header pill have a record to show from the first save.
    if (warrantyChoice.isWarranty) await ensureJobWarrantyTx(tx, companyId, created.id, ctx.userId);
    if (input.component) {
      await tx.jobComponent.create({
        data: {
          companyId,
          jobId: created.id,
          component: input.component,
          componentType: input.componentType,
          componentSerial: input.componentSerial,
          componentPartNumber: input.componentPartNumber,
        },
      });
    }
    if (multiItems) {
      await tx.jobItem.createMany({
        data: multiItems.map((item, index) => ({
          companyId,
          jobId: created.id,
          sequence: index + 1,
          // Each inside job works as its own type (empty = the job's) and starts at the first step of that type's flow.
          type: (item.type ?? input.type) as JobType,
          status: itemStartStatus(item.type ?? input.type, input.type, startStatus, ctx.industryBuild),
          // 2026-11-25: the inside job's own customer PO (blank = follows the job's).
          customerPo: item.customerPo || null,
          component: item.component,
          componentModel: item.componentModel,
          componentSerial: item.componentSerial,
          componentPartNumber: item.componentPartNumber,
          machineMake: item.machineMake,
          machineModel: item.machineModel,
          machineSerial: item.machineSerial,
          plantNumber: item.plantNumber,
          machineHours: decimalOrNull(item.machineHours == null ? null : Number(item.machineHours)),
          workRequested: item.workRequested,
          conditionOnReceipt: item.conditionOnReceipt,
          // An item with no date of its own follows the job's ETA.
          etaDate: item.etaDate ?? input.etaDate ?? null,
          mechanicEtaDate: item.mechanicEtaDate ?? input.mechanicEtaDate ?? null,
          // 2026-10-30: the item's own machinists; blank = follows the job's.
          stripMechanicId: item.stripMechanicId || null,
          buildMechanicId: item.buildMechanicId || null,
          createdById: ctx.userId,
          updatedById: ctx.userId,
        })),
      });
      // Item 1's component is recorded above; the others get their own component rows too.
      for (const item of multiItems.slice(1)) {
        if (!item.component) continue;
        await tx.jobComponent.create({ data: { companyId, jobId: created.id, component: item.component, componentSerial: item.componentSerial, componentPartNumber: item.componentPartNumber } });
      }
      for (const make of new Set(multiItems.map((item) => (item.machineMake ?? "").trim()).filter(Boolean))) await ensureManufacturerListedTx(tx, ctx, companyId, make);
    }
    await addActivity(tx, ctx, created.id, "JOB_CREATED", multiItems ? `Job ${created.jobNumber} created with ${multiItems.length} items.` : `Job ${created.jobNumber} created.`, { jobNumber: created.jobNumber, type: created.type, ...(multiItems ? { itemCount: multiItems.length } : {}) });
    // A PEX Supply job gets its PexRecord the moment it exists — makes the
    // unit visible on PEX Tracking immediately, not only once a return job
    // is linked to it (see createPexRecordForSupplyJob's own comment).
    // 2026-10-22, user request: a Machine make that is not in the manufacturers list is added to it.
    await ensureManufacturerListedTx(tx, ctx, companyId, input.machineMake);
    await createPexRecordForSupplyJob(tx, ctx, companyId, created);
    // The job is active from creation, so its PEX record's status follows it
    // straight away (this used to happen when the job was registered).
    await syncPexStatusFromJobStatus(tx, ctx, companyId, created, created.status as JobStatus);
    // Picks up "Previous job number" immediately if it was filled in on
    // the create form — previously a no-op here since the job had no
    // jobNumber yet to sync against (see the numbering comment above).
    // Unconditional for every job type, matching ModApp's own
    // syncPexConsumption call (see syncPexRedeployment's own doc comment).
    await syncPexRedeployment(tx, ctx, companyId, created);
    // 2026-12-01: a PEX return job whose Previous job number is a PEX supply job's number is linked to it.
    await syncPexReturnFromPreviousJob(tx, ctx, companyId, created);
    return created;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "Job", entityId: job.id, action: "CREATE", afterData: { id: job.id, jobNumber: job.jobNumber } });
  // The job's folder (named by its job number, e.g. BRE1122) is created in the
  // company's storage location straight away where that storage has real
  // folders (a local folder); best effort, never blocks job creation.
  await ensureJobFolder(companyId, job.jobNumber);
  return job;
}

export async function getJobById(ctx: RequestContext, id: string) {
  const companyId = requireJobsRead(ctx);
  const job = await getJobScoped(companyId, id);
  // emailConfigured — added 2026-09-09 alongside real RFQ/parts-follow-up
  // email sending, so the RFQ panel can show a "set up email under
  // Settings" banner instead of a confusing silent SKIPPED status. Just a
  // boolean, not the SMTP details themselves — safe to include for anyone
  // who can already view this job.
  const emailConfigured = await isCompanyEmailConfigured(companyId);
  // 2026-10-01 — user request ("inside a job, customer details section to
  // be hidden from user"): redact customer data from the API payload
  // itself for a viewer lacking CUSTOMERS_VIEW (e.g. Mechanic), not just
  // hide the section in JobWorkspace.tsx's UI — otherwise the full
  // customer record (name, branches, contacts, addresses) would still be
  // visible in the raw API response regardless of what the page renders.
  // Same real-redaction approach as the Jobs/WIP list's column data (see
  // wip-columns-service.ts).
  const customer = ctx.tenantPermissions.has("CUSTOMERS_VIEW") ? job.customer : null;
  // 2026-10-06 — PEX Supply panel shows the PREVIOUS PEX return job's number
  // as a link. A supply job only carries that as a plain "Previous job
  // number" string (see getPreviousPexCycle in pex/service.ts), so resolve it
  // to a real job id here for the link.
  const previousPexJob = job.type === "PEX_SUPPLY" && job.previousJobNumber
    ? await prisma.job.findFirst({ where: { companyId, jobNumber: job.previousJobNumber }, select: { id: true, jobNumber: true } })
    : null;
  // 2026-10-27, user request (Mechanic view): a mechanic sees only the photos on a job, never the Attachments (documents, saved
  // job documents, supplier quotes ...). Removed from the payload itself, not just hidden by the page.
  const attachments = ctx.tenantRole === "USER" ? job.attachments.filter((file) => file.isPhoto) : job.attachments;
  // The screen still reads `pexAsSupply` (the first record); `pexSupplyRecords` carries them all.
  return { ...job, attachments, customer, emailConfigured, previousPexJob, pexAsSupply: job.pexSupplyRecords[0] ?? null };
}

// 2026-11-05, user request (saving on the job screen is slow): a job save only needs these few fields of the job, not the customer,
// branches, contacts, addresses and everything else getJobScoped loads for the job screen.
async function getJobForUpdate(companyId: string, id: string) {
  const job = await prisma.job.findFirst({
    where: { id, companyId },
    select: {
      id: true, type: true, isWarranty: true, status: true, stripMechanicId: true, buildMechanicId: true, salesRepresentativeId: true,
      component: true, componentType: true, componentSerial: true, componentPartNumber: true, returnedUnrepaired: true,
      jobItems: { select: { id: true }, take: 1 },
    },
  });
  if (!job) notFound();
  return job;
}

export async function updateJob(ctx: RequestContext, id: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  const parsedInput = jobUpdateInput.parse(raw);
  // 2026-10-01 — Mechanics may only edit Notes via this endpoint; every
  // other field here (customer/machine/job/commercial details) is
  // UI-locked in JobWorkspace.tsx, but the autosave payload always resends
  // the full form, not just what changed — rejecting the request outright
  // would break saving Notes itself the moment any other (unchanged) field
  // is present. Dropping them instead keeps Notes autosave working while
  // making every other field a silent no-op for this role, matching what
  // the UI already shows as read-only.
  const input = ctx.tenantRole === "USER" ? ({ notes: parsedInput.notes } as typeof parsedInput) : parsedInput;
  const existing = await getJobForUpdate(companyId, id);
  // 2026-10-29, Engineering multi-item jobs: once a job has items, the job's own machine / component fields mirror item 1 and are
  // changed through the items, so a save of the job form never overwrites them.
  if (existing.jobItems.length > 0) for (const key of ITEM_MANAGED_JOB_FIELDS) delete (input as Record<string, unknown>)[key];
  if (input.customerId) await getCustomerOrThrow(companyId, input.customerId);
  const stripMechanicId = input.stripMechanicId === undefined ? existing.stripMechanicId : await getMechanicOrNull(companyId, input.stripMechanicId);
  const buildMechanicId = input.buildMechanicId === undefined ? existing.buildMechanicId : await getMechanicOrNull(companyId, input.buildMechanicId);
  const salesRepresentativeId = input.salesRepresentativeId === undefined ? existing.salesRepresentativeId : await getSalesRepresentativeOrNull(companyId, input.salesRepresentativeId);
  if (input.relatedJobId) await getJobScoped(companyId, input.relatedJobId);
  // 2026-11-11: the type and the "Is warranty" tickbox are decided together, so a type that cannot be warranty always clears the tickbox.
  const wasWarranty = jobIsWarranty(existing);
  const warrantyUpdate = input.type !== undefined || input.isWarranty !== undefined
    ? normalizeWarranty(input.type ?? existing.type, input.isWarranty ?? wasWarranty)
    : null;
  const updated = await prisma.$transaction(async (tx) => {
    const job = await tx.job.update({
      where: { id: existing.id },
      data: {
        ...(input.customerId !== undefined ? { customerId: input.customerId } : {}),
        ...(input.customerReference !== undefined ? { customerReference: input.customerReference } : {}),
        ...(input.customerPo !== undefined ? { customerPo: input.customerPo } : {}),
        ...(input.dateReceived !== undefined ? { dateReceived: input.dateReceived } : {}),
        ...(input.machineMake !== undefined ? { machineMake: input.machineMake } : {}),
        ...(input.machineModel !== undefined ? { machineModel: input.machineModel } : {}),
        ...(input.machineSerial !== undefined ? { machineSerial: input.machineSerial } : {}),
        ...(input.component !== undefined ? { component: input.component } : {}),
        ...(input.componentModel !== undefined ? { componentModel: input.componentModel } : {}),
        ...(input.componentType !== undefined ? { componentType: input.componentType } : {}),
        ...(input.componentSerial !== undefined ? { componentSerial: input.componentSerial } : {}),
        ...(input.componentPartNumber !== undefined ? { componentPartNumber: input.componentPartNumber } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(warrantyUpdate ? { type: warrantyUpdate.type as JobType, isWarranty: warrantyUpdate.isWarranty } : {}),
        ...(input.etaDate !== undefined ? { etaDate: input.etaDate } : {}),
        ...(input.mechanicEtaDate !== undefined ? { mechanicEtaDate: input.mechanicEtaDate } : {}),
        ...(input.relationshipNotes !== undefined ? { relationshipNotes: input.relationshipNotes } : {}),
        ...(input.relatedJobId !== undefined ? { relatedJobId: input.relatedJobId } : {}),
        ...(input.status !== undefined ? { status: input.status as JobStatus } : {}),
        ...(input.quoteNumber !== undefined ? { quoteNumber: input.quoteNumber } : {}),
        ...(input.quoteDate !== undefined ? { quoteDate: input.quoteDate } : {}),
        ...(input.salesOrderNumber !== undefined ? { salesOrderNumber: input.salesOrderNumber } : {}),
        ...(input.salesOrderDate !== undefined ? { salesOrderDate: input.salesOrderDate } : {}),
        ...(input.invoiceNumber !== undefined ? { invoiceNumber: input.invoiceNumber } : {}),
        ...(input.invoiceDate !== undefined ? { invoiceDate: input.invoiceDate } : {}),
        ...(input.purchaseOrderNumber !== undefined ? { purchaseOrderNumber: input.purchaseOrderNumber } : {}),
        ...(input.purchaseOrderDate !== undefined ? { purchaseOrderDate: input.purchaseOrderDate } : {}),
        ...(input.purchaseOrderStatus !== undefined ? { purchaseOrderStatus: input.purchaseOrderStatus } : {}),
        ...(input.deliveryDate !== undefined ? { deliveryDate: input.deliveryDate } : {}),
        ...(input.deliveryType !== undefined ? { deliveryType: input.deliveryType } : {}),
        ...(input.receivingTransport !== undefined ? { receivingTransport: input.receivingTransport } : {}),
        ...(input.kmsTravelled !== undefined ? { kmsTravelled: input.kmsTravelled } : {}),
        ...(input.siteContactName !== undefined ? { siteContactName: input.siteContactName } : {}),
        ...(input.siteContactPhone !== undefined ? { siteContactPhone: input.siteContactPhone } : {}),
        ...(input.siteAddress !== undefined ? { siteAddress: input.siteAddress } : {}),
        ...(input.accessNotes !== undefined ? { accessNotes: input.accessNotes } : {}),
        ...(input.paymentDateReceived !== undefined ? { paymentDateReceived: input.paymentDateReceived } : {}),
        ...(input.paymentNotApplicable !== undefined ? { paymentNotApplicable: input.paymentNotApplicable } : {}),
        ...(input.machineHours !== undefined ? { machineHours: decimalOrNull(input.machineHours === null ? null : Number(input.machineHours)) } : {}),
        ...(input.plantNumber !== undefined ? { plantNumber: input.plantNumber } : {}),
        ...(input.reportNumber !== undefined ? { reportNumber: input.reportNumber } : {}),
        ...(input.importTrackingNumber !== undefined ? { importTrackingNumber: input.importTrackingNumber } : {}),
        ...(input.previousJobNumber !== undefined ? { previousJobNumber: input.previousJobNumber } : {}),
        // 2026-10-01 — lets the Excel WIP auto-sync (excel-sync.ts) set the
        // flag from matching free-text without going through
        // jobMarkReturnedUnrepairedInput's reason-requiring dedicated
        // action (the sheet has no reason column) — see jobUpdateInput's
        // own comment in validation.ts. Only ever sets the timestamp on the
        // false->true transition, same as markJobReturnedUnrepaired's own
        // returnedUnrepairedAt — a caller explicitly re-sending `true` on an
        // already-flagged job (or sending `false`) doesn't touch it.
        ...(input.returnedUnrepaired !== undefined ? { returnedUnrepaired: input.returnedUnrepaired, ...(input.returnedUnrepaired && !existing.returnedUnrepaired ? { returnedUnrepairedAt: new Date() } : {}) } : {}),
        stripMechanicId,
        buildMechanicId,
        salesRepresentativeId,
        updatedById: ctx.userId,
      },
    });

    // 2026-11-05: the component record is only touched when a save actually changes one of its fields.
    const componentTouched = input.component !== undefined || input.componentType !== undefined || input.componentSerial !== undefined || input.componentPartNumber !== undefined;
    const componentExists = componentTouched ? await tx.jobComponent.findFirst({ where: { companyId, jobId: existing.id } }) : null;
    const componentPayload = {
      component: input.component ?? existing.component ?? "Component",
      componentType: input.componentType === undefined ? existing.componentType : input.componentType,
      componentSerial: input.componentSerial === undefined ? existing.componentSerial : input.componentSerial,
      componentPartNumber: input.componentPartNumber === undefined ? existing.componentPartNumber : input.componentPartNumber,
    };
    if (componentTouched && job.component) {
      if (componentExists) await tx.jobComponent.update({ where: { id: componentExists.id }, data: componentPayload });
      else await tx.jobComponent.create({ data: { companyId, jobId: existing.id, ...componentPayload } });
    }

    await addActivity(tx, ctx, existing.id, "STATUS_CHANGED", "Job details updated.", { updatedFields: Object.keys(input as Record<string, unknown>) });
    if (warrantyUpdate && warrantyUpdate.isWarranty !== wasWarranty) {
      if (warrantyUpdate.isWarranty) await ensureJobWarrantyTx(tx, companyId, existing.id, ctx.userId);
      await addActivity(tx, ctx, existing.id, "WARRANTY_UPDATED", warrantyUpdate.isWarranty ? "Job marked as a warranty job." : "Job is no longer a warranty job.", { isWarranty: warrantyUpdate.isWarranty });
    }

    // Covers a save that changes an existing job's type TO PEX_SUPPLY —
    // same "create the PexRecord if one doesn't already exist" as
    // createJob above, safe/no-op otherwise.
    // 2026-11-05: each PEX sync now runs only when the save changed a field it reads (a save of just Notes used to run all four).
    if (input.type !== undefined || input.component !== undefined || input.componentType !== undefined || input.deliveryDate !== undefined) {
      await createPexRecordForSupplyJob(tx, ctx, companyId, job);
    }
    // Every job type (matching ModApp's own syncPexConsumption call), whenever "Previous job number" is part of the save.
    if (input.previousJobNumber !== undefined) await syncPexRedeployment(tx, ctx, companyId, job);
    // 2026-12-01: same Previous job number (or a change to PEX return type) links a PEX return job to its supply job.
    if (input.previousJobNumber !== undefined || input.type !== undefined) await syncPexReturnFromPreviousJob(tx, ctx, companyId, job);
    // Also unconditional — deliveryDate is a plain form field with no
    // status transition of its own, so it needs its own sync call rather
    // than piggybacking on the status-change branch below (see
    // syncPexAwaitCoreFromDeliveryDate's own comment).
    if (input.deliveryDate !== undefined || input.type !== undefined) await syncPexAwaitCoreFromDeliveryDate(tx, ctx, companyId, job);
    // 2026-10-13 — a renamed Component carries over to the job's PEX record.
    if (input.component !== undefined || input.componentType !== undefined) await syncPexUnitDescription(tx, ctx, companyId, job);
    if (input.status !== undefined && input.status !== existing.status) {
      await syncPexStatusFromJobStatus(tx, ctx, companyId, job, job.status as JobStatus);
      if (RESERVATION_RELEASE_STATUSES.includes(job.status)) await releaseJobPartReservationsTx(tx, ctx, companyId, job.id);
    }
    return job;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "Job", entityId: updated.id, action: "UPDATE", afterData: { id: updated.id } });
  return updated;
}

export async function changeJobStatus(ctx: RequestContext, id: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireNotMechanicRestricted(ctx);
  const input = jobStatusChangeInput.parse(raw);
  const existing = await getJobScoped(companyId, id);
  // 2026-11-25: a step of any inside job's own type is allowed too (it then moves only the inside jobs that have that step).
  const allowedStatuses = [...statusStepsForJobType(existing.type as JobType, ctx.industryBuild), ...existing.jobItems.flatMap((item) => itemSteps(item, existing.type, ctx.industryBuild)), ...UNIVERSAL_STATUSES];
  if (!allowedStatuses.includes(input.status as JobStatus)) {
    throw new Error(`Status ${input.status} is not valid for a ${existing.type} job.`);
  }
  const updated = await prisma.$transaction(async (tx) => {
    let job = await tx.job.update({ where: { id: existing.id }, data: { status: input.status as JobStatus, updatedById: ctx.userId } });
    // The job-level stepper moves every item that has not been cancelled (items can also be moved one at a time). 2026-11-25: an
    // inside job of another type (e.g. a field job on a repair job) only moves when this step is one of ITS steps; otherwise it stays
    // where it is and the job's status is worked out from all of them again below.
    const items = await tx.jobItem.findMany({ where: { jobId: existing.id, companyId, status: { not: "CANCELLED" } }, select: { id: true, type: true } });
    const movable = items.filter((item) => itemSteps(item, existing.type, ctx.industryBuild).includes(input.status) || UNIVERSAL_STATUSES.includes(input.status as JobStatus));
    if (movable.length > 0) await tx.jobItem.updateMany({ where: { id: { in: movable.map((item) => item.id) } }, data: { status: input.status as JobStatus, updatedById: ctx.userId } });
    if (movable.length < items.length) job = await rollUpJobStatusTx(tx, ctx, companyId, existing.id);
    await addActivity(tx, ctx, existing.id, "STATUS_CHANGED", `Status changed from ${existing.status} to ${input.status}.`, { from: existing.status, to: input.status, reason: input.reason ?? null });
    await syncPexStatusFromJobStatus(tx, ctx, companyId, job, job.status as JobStatus);
    if (RESERVATION_RELEASE_STATUSES.includes(job.status)) await releaseJobPartReservationsTx(tx, ctx, companyId, job.id);
    return job;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "Job", entityId: updated.id, action: "STATUS_CHANGE", afterData: { from: existing.status, to: updated.status } });
  return updated;
}

export async function closeJob(ctx: RequestContext, id: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireNotMechanicRestricted(ctx);
  const input = jobCloseInput.parse(raw);
  const existing = await getJobScoped(companyId, id);
  const updated = await prisma.$transaction(async (tx) => {
    const closed = await tx.job.update({ where: { id: existing.id }, data: { status: "CLOSED", closingOutcome: input.outcome, closingNote: input.closingNote, closedAt: new Date(), closedById: ctx.userId, updatedById: ctx.userId } });
    await tx.jobItem.updateMany({ where: { jobId: existing.id, companyId }, data: { status: "CLOSED", updatedById: ctx.userId } });
    await addActivity(tx, ctx, existing.id, "JOB_CLOSED", `Job closed. Outcome: ${input.outcome}.`, { outcome: input.outcome });
    await syncPexStatusFromJobStatus(tx, ctx, companyId, closed, closed.status as JobStatus);
    await releaseJobPartReservationsTx(tx, ctx, companyId, closed.id);
    return closed;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "Job", entityId: updated.id, action: "CLOSE", afterData: { status: updated.status, outcome: updated.closingOutcome } });
  return updated;
}

export async function reopenJob(ctx: RequestContext, id: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireNotMechanicRestricted(ctx);
  const input = jobReopenInput.parse(raw);
  const existing = await getJobScoped(companyId, id);
  // 2026-10-01 — RETURNED_UNREPAIRED dropped from this list: it's no
  // longer a status a job can be sitting on at all (see
  // Job.returnedUnrepaired's own comment in schema.prisma), so there's
  // nothing left to reopen it FROM.
  if (!["CLOSED", "CANCELLED", "COMPLETE"].includes(existing.status)) {
    throw new Error("Only closed, cancelled or complete jobs can be reopened.");
  }
  if (!statusStepsForJobType(existing.type as JobType, ctx.industryBuild).includes(input.status as JobStatus)) {
    throw new Error(`Status ${input.status} is not valid for a ${existing.type} job.`);
  }
  const updated = await prisma.$transaction(async (tx) => {
    const reopened = await tx.job.update({ where: { id: existing.id }, data: { status: input.status as JobStatus, updatedById: ctx.userId } });
    // 2026-11-25: an inside job of another type goes back to its own first step when the chosen step is not one of its steps.
    const reopenItems = await tx.jobItem.findMany({ where: { jobId: existing.id, companyId }, select: { id: true, type: true } });
    for (const item of reopenItems) {
      const steps = itemSteps(item, existing.type, ctx.industryBuild);
      await tx.jobItem.update({ where: { id: item.id }, data: { status: (steps.includes(input.status) ? input.status : steps[0]) as JobStatus, updatedById: ctx.userId } });
    }
    await addActivity(tx, ctx, existing.id, "JOB_REOPENED", `Job reopened to ${input.status}.`, { from: existing.status, to: input.status, reason: input.reason ?? null, previousClosedAt: existing.closedAt });
    await syncPexStatusFromJobStatus(tx, ctx, companyId, reopened, reopened.status as JobStatus);
    return reopened;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "Job", entityId: updated.id, action: "REOPEN", afterData: { from: existing.status, to: updated.status } });
  return updated;
}

// 2026-10-01 — user request ("mark unrepaired return ... instead of
// closing the job let it add a status pill next to the job status 'Return
// Unrepaired' and once the job is completed the status will become
// 'Completed / Unrepaired'"). No longer touches `status` at all — the job
// keeps moving through its normal stepper exactly as before; this just
// flags it (Job.returnedUnrepaired) and records the reason. See that
// field's own comment in schema.prisma.
export async function markJobReturnedUnrepaired(ctx: RequestContext, id: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireNotMechanicRestricted(ctx);
  const input = jobMarkReturnedUnrepairedInput.parse(raw);
  const existing = await getJobScoped(companyId, id);
  if (!canMarkReturnedUnrepaired(existing.type as JobType, ctx.industryBuild)) {
    throw new Error(`${existing.type} jobs cannot be marked returned unrepaired — this action is only available for the main workshop flow.`);
  }
  if (["CLOSED", "CANCELLED", "COMPLETE"].includes(existing.status)) {
    throw new Error(`A job with status ${existing.status} cannot be marked returned unrepaired.`);
  }
  if (existing.returnedUnrepaired) {
    throw new Error("This job is already marked returned unrepaired.");
  }
  const updated = await prisma.$transaction(async (tx) => {
    const marked = await tx.job.update({ where: { id: existing.id }, data: { returnedUnrepaired: true, returnedUnrepairedReason: input.reason, returnedUnrepairedAt: new Date(), updatedById: ctx.userId } });
    await addActivity(tx, ctx, existing.id, "JOB_RETURNED_UNREPAIRED", `Job flagged returned unrepaired. Reason: ${input.reason}.`, { reason: input.reason });
    return marked;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "Job", entityId: updated.id, action: "RETURNED_UNREPAIRED", afterData: { reason: input.reason } });
  return updated;
}

// 2026-10-01 — user request: "Mark return unrepaired button, allow to undo
// once clicked." Straightforward given markJobReturnedUnrepaired above is
// just a flag (not a status transition) — this simply clears it back out.
// Allowed any time the flag is set, including once the job has reached
// COMPLETE (where it's folding into "Completed / Unrepaired" — see
// ReturnUnrepairedPill's own comment) since a person can still have ticked
// it by mistake after closing out the job.
export async function undoJobReturnedUnrepaired(ctx: RequestContext, id: string) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireNotMechanicRestricted(ctx);
  const existing = await getJobScoped(companyId, id);
  if (!existing.returnedUnrepaired) {
    throw new Error("This job isn't marked returned unrepaired.");
  }
  const updated = await prisma.$transaction(async (tx) => {
    const cleared = await tx.job.update({ where: { id: existing.id }, data: { returnedUnrepaired: false, returnedUnrepairedReason: null, returnedUnrepairedAt: null, updatedById: ctx.userId } });
    await addActivity(tx, ctx, existing.id, "STATUS_CHANGED", "Returned-unrepaired flag undone.", {});
    return cleared;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "Job", entityId: updated.id, action: "RETURNED_UNREPAIRED_UNDONE" });
  return updated;
}

// 2026-10-20, user request: "Add a button above the status stepper on the right which adds a status pill 'Breakdown' in red to the
// status." Switches Job.breakdown on or off. Like the returned-unrepaired flag it never touches the job's status, so the job keeps its
// place on the stepper. Same rules as the other status actions: needs edit access and is not offered to a Mechanic.
export async function setJobBreakdown(ctx: RequestContext, id: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireNotMechanicRestricted(ctx);
  const input = jobBreakdownInput.parse(raw);
  const existing = await getJobScoped(companyId, id);
  if (input.active && ["CLOSED", "CANCELLED", "COMPLETE"].includes(existing.status)) {
    throw new Error(`A job with status ${existing.status} cannot be flagged as a breakdown.`);
  }
  if (existing.breakdown === input.active) return existing;
  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.job.update({ where: { id: existing.id }, data: { breakdown: input.active, breakdownAt: input.active ? new Date() : null, updatedById: ctx.userId } });
    await addActivity(tx, ctx, existing.id, "STATUS_CHANGED", input.active ? "Job flagged as a breakdown." : "Breakdown flag cleared.", { breakdown: input.active });
    return changed;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "Job", entityId: updated.id, action: input.active ? "BREAKDOWN_SET" : "BREAKDOWN_CLEARED" });
  return updated;
}

// 2026-09-16 — addJobNote/updateJobNote/deleteJobNote (the old
// add/edit/delete list of separately-timestamped JobNote entries) and
// the /api/v1/jobs/[id]/notes route that called them were removed here
// — Notes is now one shared field on Job itself (see `notes` in
// updateJob above), autosaved exactly like description. Nothing else in
// the app read from these functions (confirmed before removing). The
// JobNote model/table itself is left in the schema — see schema.prisma's
// Job.notes comment — since the migration that added Job.notes
// backfilled it from those rows and they're kept as historical record,
// just no longer written to or read from here.

export async function upsertJobFieldService(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "FIELD_SERVICE", "WRITE");
  requireNotMechanicRestricted(ctx);
  const input = jobFieldServiceInput.parse(raw);
  const job = await getJobScoped(companyId, jobId);
  // 2026-11-25: also open to a job that has a Field service job inside it (one field report per job).
  if (job.type !== "FIELD_SERVICE" && !job.jobItems.some((item) => item.type === "FIELD_SERVICE")) throw new Error("Field-service information is only available for field service jobs.");
  const updated = await prisma.$transaction(async (tx) => {
    // `hours` is the total. When any of the split hours (normal / overtime /
    // travel) is sent, the total is their sum so reports that read `hours`
    // keep working; otherwise whatever total the caller sent is stored.
    const splitHours = [input.hoursNormal, input.hoursOvertime, input.hoursTravelled];
    const anySplit = splitHours.some((value) => value !== undefined && value !== null);
    const totalHours = anySplit ? splitHours.reduce<number>((sum, value) => sum + (Number(value) || 0), 0) : input.hours;
    const fields = {
      site: input.site,
      technician: input.technician,
      vehicle: input.vehicle,
      hours: decimalOrNull(totalHours),
      report: input.report,
      scheduledDate: input.scheduledDate ?? null,
      hoursNormal: decimalOrNull(input.hoursNormal),
      hoursOvertime: decimalOrNull(input.hoursOvertime),
      hoursTravelled: decimalOrNull(input.hoursTravelled),
      findings: input.findings,
      workDone: input.workDone,
      recommendations: input.recommendations,
      followUpRequired: input.followUpRequired ?? false,
      followUpDate: input.followUpRequired ? input.followUpDate ?? null : null,
      updatedById: ctx.userId,
    };
    const record = await tx.jobFieldServiceReport.upsert({
      where: { jobId },
      create: { companyId, jobId, ...fields },
      update: fields,
    });
    // Kms travelled is a Job column, not a JobFieldServiceReport column —
    // it's edited alongside the field-service fields (matching ModApp's
    // placement) but saved onto the Job record itself.
    if (input.kmsTravelled !== undefined) {
      await tx.job.update({ where: { id: jobId }, data: { kmsTravelled: input.kmsTravelled } });
    }
    await addActivity(tx, ctx, jobId, "FIELD_SERVICE_UPDATED", "Field service information updated.");
    return record;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobFieldServiceReport", entityId: updated.id, action: "UPSERT", afterData: { jobId } });
  return updated;
}

// Makes sure a warranty job has its claim record (status Pending). Safe to call again: an existing record is left exactly as it is.
async function ensureJobWarrantyTx(tx: Prisma.TransactionClient, companyId: string, jobId: string, userId: string) {
  await tx.jobWarranty.upsert({
    where: { jobId },
    create: { companyId, jobId, status: "PENDING", updatedById: userId },
    update: {},
  });
}

export async function upsertJobWarranty(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireNotMechanicRestricted(ctx);
  const input = jobWarrantyInput.parse(raw);
  const job = await getJobScoped(companyId, jobId);
  if (!jobIsWarranty(job)) throw new Error("Warranty information is only available for warranty jobs. Tick \"Is warranty\" on the job first.");
  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.jobWarranty.upsert({
      where: { jobId },
      create: { companyId, jobId, status: input.status, notes: input.notes, historicalSourceStatus: input.historicalSourceStatus, updatedById: ctx.userId },
      update: { status: input.status, notes: input.notes, historicalSourceStatus: input.historicalSourceStatus, updatedById: ctx.userId },
    });
    await addActivity(tx, ctx, jobId, "WARRANTY_UPDATED", `Warranty status updated to ${input.status}.`, { status: input.status });
    return record;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobWarranty", entityId: updated.id, action: "UPSERT", afterData: { jobId, status: updated.status } });
  return updated;
}

// ---------------------------------------------------------------------------
// Parts list — replaces the old reserve/issue/return "Parts required"
// workflow. Added 2026-09-09 at the user's request: "the parts required
// section in apollo should be removed and the parts list section in modapp
// should be added". Mirrors ModApp's JobPartLine actions (addPartLinesBulk,
// markPartReceived/unmarkPartReceived, removePartLine,
// updatePartLineOrderNumber/updatePartLineDescription) but adapted to
// Apollo X's Part/StockBalance inventory model instead of ModApp's single
// InventoryItem.quantity field, and to Apollo X's requireJobs/addActivity/
// recordAudit conventions instead of Next.js Server Actions.
//
// File/spreadsheet import (2026-09-09, at the user's explicit request for
// an "import parts list" option next to the paste box): src/lib/jobs/
// parts-import.ts parses an uploaded .xlsx/.xls/.csv into the same row
// shape as a pasted line, reusing the header-detection approach from
// src/lib/rfq/quote-extraction.ts's spreadsheet guesser. The RFQ
// quote-line follow-up integration (PartsFollowUpButton.tsx) is still not
// ported — that depends on infrastructure Apollo X doesn't have yet.
// ---------------------------------------------------------------------------

const ALLOWED_PARTS_IMPORT_MIME_TYPES = [
  "text/csv",
  "application/csv",
  "text/plain",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];
const MAX_PARTS_IMPORT_FILE_BYTES = 8_000_000;

// 2026-10-27, user request: the Add parts box is typed or pasted only. The reading of a line (commas, tabs, plain
// spaces, "x2", a missing quantity, a pasted header row) lives in parts-paste.ts so it can be tested on its own.
// Lines that cannot be used (no part number, a zero quantity) are skipped and reported back rather than failing the
// whole paste.
export type AddPartLinesResult = { addedFromPaste: number; addedFromFile: number; skipped: string[] };

export async function addPartLinesBulk(ctx: RequestContext, jobId: string, raw: unknown): Promise<AddPartLinesResult> {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "JOB_PARTS", "WRITE");
  const input = jobPartLineBulkAddInput.parse(raw);
  const job = await getJobScoped(companyId, jobId);
  // The item these parts are for (null = the whole job). The same part for two different items stays two lines.
  const linkedItem = await resolveJobItem(prisma, companyId, jobId, input.itemId);
  const itemId = linkedItem?.id ?? null;
  const stockOn = stockTrackingOn(ctx);
  const jobNumberLabel = job.jobNumber ?? job.draftNumber;

  const { rows: pasteRows, skipped } = parsePartsPaste(input.bulkLines ?? "");

  let fileRows: ParsedPartLineRow[] = [];
  if (input.fileName && input.mimeType && input.contentBase64) {
    if (!ALLOWED_PARTS_IMPORT_MIME_TYPES.includes(input.mimeType)) throw new Error("INVALID_ATTACHMENT_TYPE");
    const data = Buffer.from(input.contentBase64, "base64");
    if (data.length > MAX_PARTS_IMPORT_FILE_BYTES) throw new Error("ATTACHMENT_TOO_LARGE");
    fileRows = await extractPartLinesFromSpreadsheet(data);
  }

  const rows = [...pasteRows, ...fileRows];
  if (rows.length === 0) return { addedFromPaste: 0, addedFromFile: 0, skipped };

  await prisma.$transaction(async (tx) => {
    for (const row of rows) {
      // 2026-10-02 — user request: strip part-number separators (hyphens,
      // periods, slashes, spaces) and force uppercase at the moment a
      // number is typed, pasted or imported, same treatment now applied
      // everywhere a part number is captured (see partInput in
      // master-data/validation.ts) — not just a loose match at lookup
      // time. Applied here regardless of whether a catalog match is found
      // below, since JobPartLine.partNumber is stored either way (a
      // catalog match only supplies the description/stock check — the
      // line keeps its own typed number, same as before this change).
      const partNumber = looseNormalized(row.partNumber) ?? row.partNumber;

      // 2026-09-29 — resolves a typed/pasted/imported part number to its
      // catalog Part even when it's a SUPERSEDED or GROUP number rather
      // than the part's own current one (see findPartByNumber's comment
      // and PartAlternateNumber in schema.prisma) — same lookup Stock
      // Levels search uses, so a job's parts list recognizes an old or
      // group number the same way.
      const part = stockOn ? await findPartByNumber(tx, companyId, row.partNumber, { id: true, description: true, binLocationId: true }) : null;

      // "In stock" reflects total on-hand across all locations, same
      // purpose as ModApp's InventoryItem lookup against Apollo X's
      // Part/StockBalance model. 2026-09-16 — user request: "stock is
      // checked but needs to show that it is reserved under Stock Levels
      // page so that it can not be used by another job" — when it's in
      // stock we now also reserve it (best-effort, at the part's own bin
      // location) so StockBalance.quantityReserved reflects it and another
      // job can't take the same units. A reservation failure (no bin
      // assigned, a race against another reservation, etc.) never blocks
      // adding the part line — it just leaves the line unreserved, same as
      // before this change.
      let onHand = new Prisma.Decimal(0);
      if (part) {
        const balances = await tx.stockBalance.aggregate({ where: { companyId, partId: part.id }, _sum: { quantityOnHand: true } });
        onHand = balances._sum.quantityOnHand ?? new Prisma.Decimal(0);
      }

      // 2026-10-08, user request: "in jobs or other places that import parts,
      // check that if there is a duplicate that it adds to the qty." A part
      // that is already on this job's list (same number, or the same catalog
      // part reached through an old/group number) and is not fully received
      // yet has the new quantity added to its line instead of a second line
      // being created. Duplicates inside one paste/file land here too: the
      // first row creates the line (below) and the later rows find it. A line
      // that is already RECEIVED stays as it is and the new quantity becomes a
      // new line, since those units were delivered for the earlier need.
      const existing = await tx.jobPartLine.findFirst({
        where: {
          companyId,
          jobId,
          itemId,
          status: { not: "RECEIVED" },
          OR: [...(part ? [{ partId: part.id }] : []), { partNumber }],
        },
        orderBy: { createdAt: "asc" },
      });
      if (existing) {
        const newTotal = existing.quantity.plus(row.quantity);
        // Only a line that is still just waiting (PENDING / IN_STOCK) can flip
        // between the two; one that is on order, partly received or picked
        // keeps its status, as applyJobKitToJob does when it tops a line up.
        const reopenable = existing.status === "PENDING" || existing.status === "IN_STOCK";
        const nextStatus = reopenable ? (part && onHand.gte(newTotal) ? "IN_STOCK" : "PENDING") : existing.status;
        const updatedLine = await tx.jobPartLine.update({
          where: { id: existing.id },
          data: {
            quantity: newTotal,
            status: nextStatus,
            description: existing.description || row.description || part?.description || null,
            updatedById: ctx.userId,
          },
        });
        await addActivity(tx, ctx, jobId, "PART_ADDED", `Part line quantity increased: ${existing.partNumber} (qty ${existing.quantity.toString()} + ${row.quantity} = ${newTotal.toString()}).`, { lineId: existing.id, partNumber: existing.partNumber, quantity: row.quantity, newTotal: newTotal.toString() });
        // Keep the stock held for the line in step with its new quantity (the
        // units meant to come from stock, less any already taken).
        if (part && reopenable && !existing.receivedQuantity) {
          const qtys = partLineQuantities({
            quantity: updatedLine.quantity.toString(),
            orderedQuantity: updatedLine.orderedQuantity?.toString() ?? null,
            orderNumber: updatedLine.orderNumber,
            hasSupplier: Boolean(updatedLine.orderedFromSupplierId),
            receivedQuantity: updatedLine.receivedQuantity?.toString() ?? null,
            stockIssuedQuantity: updatedLine.stockIssuedQuantity?.toString() ?? null,
            pickedQuantity: updatedLine.pickedQuantity?.toString() ?? null,
          });
          const target = Prisma.Decimal.max(new Prisma.Decimal(qtys.stockQty.toString()).minus(updatedLine.stockIssuedQuantity ?? new Prisma.Decimal(0)), new Prisma.Decimal(0));
          const held = nextStatus === "IN_STOCK" ? target : new Prisma.Decimal(0);
          await reconcileJobPartLineReservationTx(tx, { ...ctx, companyId }, { jobNumber: jobNumberLabel ?? "", lineId: existing.id, partId: part.id, targetQuantity: held });
        }
        continue;
      }

      const inStock = !!part && onHand.gte(row.quantity);

      const created = await tx.jobPartLine.create({
        data: {
          companyId,
          jobId,
          partNumber,
          description: row.description || part?.description || null,
          quantity: new Prisma.Decimal(row.quantity),
          status: inStock ? "IN_STOCK" : "PENDING",
          partId: part?.id ?? null,
          itemId,
          createdById: ctx.userId,
          updatedById: ctx.userId,
        },
      });

      if (!inStock) {
        await addActivity(tx, ctx, jobId, "PART_ADDED", `Part line added: ${partNumber} (qty ${row.quantity}) — not currently in stock.`, { lineId: created.id, partNumber, quantity: row.quantity });
      } else {
        await addActivity(tx, ctx, jobId, "PART_ADDED", `Part line added: ${partNumber} (qty ${row.quantity}).`, { lineId: created.id, partNumber, quantity: row.quantity });

        // 2026-09-29 — user report: "check the reserve part feature if
        // its working correctly, i dont see that it reserves the part."
        // Root cause: this only ever tried to reserve at
        // Part.binLocationId, the part's single "default" bin — the
        // exact same one-location-only mistake createPickSlipForJob had
        // (see its own 2026-09-29 fix a few lines below, in
        // inventory/service.ts). "In stock" above sums StockBalance
        // across EVERY location, so a part whose stock actually sits at
        // a bin other than its default — or with no default bin set at
        // all (binLocationId null, so the old `if (part?.binLocationId)`
        // guard skipped reservation outright) — passed the "in stock"
        // check and then reserved nothing at all, silently: either
        // skipped entirely (no default bin), or reserveStockTx threw
        // insufficient() at the one location actually checked (the
        // stock is elsewhere) and the catch below swallowed it. Now
        // reserves across every location the part actually has stock
        // at, default bin first (so behavior is unchanged when that's
        // where the stock already sits), splitting across more than one
        // StockReservation row if that's genuinely where the stock is —
        // same "look everywhere, default bin first" approach as the
        // picking fix. createPickSlipForJob's own reservation-
        // consumption step was updated to match: it now looks up a
        // line's reservations by referenceId alone (not also
        // locationId), so a reservation made here at a non-default bin
        // is still found and consumed there.
        // 2026-10-05 — found while chasing the Undo receive failure: the
        // database allows only ONE active reservation per reference
        // (StockReservation_active_reference_key), so the loop that used to be
        // here — one reservation per bin until the quantity was covered —
        // raised a unique violation as soon as the first bin couldn't cover
        // it by itself. That error was swallowed, but it aborts the whole
        // transaction, which then quietly rolled back: the part line was
        // never added at all while the screen said it was. One reservation at
        // one bin (best-effort, partial if need be) is all a line can hold.
        await reserveJobPartLineStockTx(tx, { ...ctx, companyId }, {
          jobNumber: jobNumberLabel,
          lineId: created.id,
          partId: part!.id,
          quantity: new Prisma.Decimal(row.quantity),
          preferredLocationId: part?.binLocationId ?? null,
        });
      }
    }
  }, { maxWait: 10000, timeout: 60000 });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobPartLine", entityId: jobId, action: "BULK_ADD", afterData: { jobId, count: rows.length, itemId } });

  // 2026-10-01 — user request: "when a mechanic user adds parts to a job,
  // notification should be sent to Admins/Managers." Same
  // notifyAdminsAndManagers helper PARTS_LIST_IMPORTED already uses (see
  // its own comment in notifications/service.ts) — fire-and-forget, never
  // blocks or fails this action over a notification-insert problem. Only
  // fires for a Mechanic (TenantRole.USER); every other role adding parts
  // already has the access an admin/manager would be told about anyway.
  if (ctx.tenantRole === "USER") {
    void notifyAdminsAndManagers(
      companyId,
      "JOB_PARTS_ADDED_BY_MECHANIC",
      "Parts added to job by Mechanic",
      `${ctx.displayName} added ${rows.length} part${rows.length === 1 ? "" : "s"} to job ${jobNumberLabel}.`,
      `/jobs/${jobId}`,
    );
  }

  return { addedFromPaste: pasteRows.length, addedFromFile: fileRows.length, skipped };
}

// Asks for a received quantity — a delivery doesn't always match exactly.
// receivedQuantity accumulates ACROSS multiple clicks (each click records
// "this many arrived just now," added to whatever had already come in
// before), so receiving part of the order today and the rest later both
// count toward the same line, rather than the first partial receipt
// locking the line as fully received with no way to receive the rest. A
// line only becomes RECEIVED once its cumulative total reaches the full
// ordered quantity; anything in between is PARTIALLY_RECEIVED. The line's
// status from *before* any receiving started is remembered once (not
// overwritten by a later partial-receive click) so unmarkPartLineReceived
// can restore the true original state. Mirrors ModApp's markPartReceived.
//
// 2026-10-05, user request: "when creating a pick slip it should not
// automatically take from stock already, it should only take from stock
// when mark received is clicked." This is now where stock leaves the shelf.
// Of the units being received, the ones that were meant to come from stock
// (quantity - orderedQuantity, less any already taken) are issued here —
// "AUTO" (the default) takes from stock first and counts the rest as a
// supplier delivery, "STOCK" / "ORDER" say which it is when a line is part
// from stock and part ordered elsewhere and the units arrive out of that
// order. A line with no stock recorded still receives fine: it just issues
// nothing and says so in the job's activity.
export async function markPartLineReceived(ctx: RequestContext, jobId: string, lineId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "JOB_PARTS", "WRITE");
  const input = jobPartLineReceiveInput.parse(raw);
  const line = await getPartLineScoped(companyId, jobId, lineId);

  const alreadyReceived = line.receivedQuantity ?? new Prisma.Decimal(0);
  const outstanding = Prisma.Decimal.max(line.quantity.minus(alreadyReceived), new Prisma.Decimal(0));
  if (outstanding.lte(0)) throw new Error("PART_LINE_ALREADY_FULLY_RECEIVED");

  const enteredQty = new Prisma.Decimal(input.receivedQty);
  if (enteredQty.gt(outstanding)) throw new Error("PART_LINE_RECEIVE_EXCEEDS_OUTSTANDING");

  const qtys = partLineQuantities({
    quantity: line.quantity.toString(),
    orderedQuantity: line.orderedQuantity?.toString() ?? null,
    orderNumber: line.orderNumber,
    hasSupplier: Boolean(line.orderedFromSupplierId),
    receivedQuantity: line.receivedQuantity?.toString() ?? null,
    stockIssuedQuantity: line.stockIssuedQuantity?.toString() ?? null,
    pickedQuantity: line.pickedQuantity?.toString() ?? null,
  });
  const stockRemaining = new Prisma.Decimal(qtys.stockRemaining.toString());
  const source = input.source ?? "AUTO";
  let stockPart = new Prisma.Decimal(0);
  if (line.partId && stockTrackingOn(ctx)) {
    if (source === "STOCK") {
      if (enteredQty.gt(stockRemaining)) {
        throw new StockError("PART_LINE_RECEIVE_EXCEEDS_STOCK_PORTION", `Only ${stockRemaining.toString()} of this line is meant to come from stock. Receive the rest as supplier delivery.`);
      }
      stockPart = enteredQty;
    } else if (source === "AUTO") {
      stockPart = Prisma.Decimal.min(enteredQty, stockRemaining);
    }
  }

  const newReceivedQuantity = alreadyReceived.plus(enteredQty);
  const nowFullyReceived = newReceivedQuantity.gte(line.quantity);
  const jobRow = await prisma.job.findFirst({ where: { id: jobId, companyId }, select: { jobNumber: true, draftNumber: true } });
  const jobNumberLabel = jobRow?.jobNumber ?? jobRow?.draftNumber ?? jobId;

  const updated = await prisma.$transaction(async (tx) => {
    let issuedNote = "";
    let nextIssuedTotal: Prisma.Decimal | null = line.stockIssuedQuantity ?? null;
    if (stockPart.gt(0) && line.partId) {
      // Line linked to an inactive part record → move it to the live one first
      // (otherwise nothing would be deducted); see relinkJobPartLineToActivePartTx.
      const moved = await relinkJobPartLineToActivePartTx(tx, { ...ctx, companyId }, {
        jobNumber: jobNumberLabel,
        line: { id: line.id, partId: line.partId, partNumber: line.partNumber, quantity: line.quantity, orderedQuantity: line.orderedQuantity ?? null, orderNumber: line.orderNumber, hasSupplier: Boolean(line.orderedFromSupplierId), receivedQuantity: line.receivedQuantity ?? null, stockIssuedQuantity: line.stockIssuedQuantity ?? null, pickedQuantity: line.pickedQuantity ?? null },
      });
      const { issued } = await issueStockForJobPartLineTx(tx, { ...ctx, companyId }, { jobId, jobNumber: jobNumberLabel, lineId: line.id, partId: moved.partId, quantity: stockPart });
      nextIssuedTotal = (line.stockIssuedQuantity ?? new Prisma.Decimal(0)).plus(stockPart);
      issuedNote = issued.gte(stockPart)
        ? ` ${issued.toString()} taken from stock.`
        : issued.gt(0)
          ? ` ${issued.toString()} of ${stockPart.toString()} taken from stock (not enough stock recorded for the rest).`
          : " No stock recorded to take it from, so no stock was deducted.";
    }
    const record = await tx.jobPartLine.update({
      where: { id: line.id },
      data: {
        status: nowFullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED",
        receivedQuantity: newReceivedQuantity,
        stockIssuedQuantity: nextIssuedTotal,
        previousStatus: line.previousStatus ?? line.status,
        updatedById: ctx.userId,
      },
    });
    await addActivity(tx, ctx, jobId, "PART_LINE_RECEIVED", (nowFullyReceived
      ? `${line.partNumber}: ${newReceivedQuantity} of ${line.quantity} received (complete).`
      : `${line.partNumber}: ${newReceivedQuantity} of ${line.quantity} received (${line.quantity.minus(newReceivedQuantity)} still outstanding).`) + issuedNote,
      { lineId: line.id, receivedQuantity: newReceivedQuantity.toString(), stockIssued: stockPart.toString() });
    return record;
  }, { maxWait: 10000, timeout: 30000 });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobPartLine", entityId: updated.id, action: "RECEIVE", afterData: { jobId, lineId, receivedQuantity: updated.receivedQuantity?.toString(), stockIssued: stockPart.toString() } });
  return updated;
}

// Full reset — restores whatever status the line was in before any
// receiving started (not always PENDING) and clears the received quantity
// back to zero, same as ModApp's unmarkPartReceived. There's no per-receipt
// history (just a running total), so this undoes all receiving on the line
// at once rather than "undo the last click."
export async function unmarkPartLineReceived(ctx: RequestContext, jobId: string, lineId: string) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "JOB_PARTS", "WRITE");
  const line = await getPartLineScoped(companyId, jobId, lineId);
  const jobRow = await prisma.job.findFirst({ where: { id: jobId, companyId }, select: { jobNumber: true, draftNumber: true } });
  const jobNumberLabel = jobRow?.jobNumber ?? jobRow?.draftNumber ?? jobId;

  const updated = await prisma.$transaction(async (tx) => {
    // 2026-10-05 — receiving now takes stock off the shelf, so undoing it
    // puts that stock back (and re-reserves it for the line).
    let returnedNote = "";
    let nextIssued: Prisma.Decimal | null = line.stockIssuedQuantity ?? null;
    if (line.partId && stockTrackingOn(ctx)) {
      const { returned } = await returnStockForJobPartLineTx(tx, { ...ctx, companyId }, { jobId, jobNumber: jobNumberLabel, lineId: line.id, partId: line.partId });
      if (returned.gt(0)) returnedNote = ` ${returned.toString()} returned to stock.`;
      // What stays counted as issued is only what an older pick slip took at
      // pick time (its PickSlipLine carries the ISSUE movement's id); every
      // unit counted at receive time is undone along with the receipt.
      const legacy = await tx.pickSlipLine.aggregate({ where: { jobPartLineId: line.id, stockMovementId: { not: null } }, _sum: { quantity: true } });
      const legacyIssued = legacy._sum.quantity ?? new Prisma.Decimal(0);
      nextIssued = legacyIssued.gt(0) ? legacyIssued : null;
    }
    const record = await tx.jobPartLine.update({
      where: { id: line.id },
      data: { status: line.previousStatus ?? "PENDING", receivedQuantity: null, stockIssuedQuantity: nextIssued, previousStatus: null, updatedById: ctx.userId },
    });
    await addActivity(tx, ctx, jobId, "PART_LINE_RECEIVED_UNDONE", `${line.partNumber}: receiving undone, line reset.${returnedNote}`, { lineId: line.id });
    return record;
  }, { maxWait: 10000, timeout: 30000 });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobPartLine", entityId: updated.id, action: "UNRECEIVE", afterData: { jobId, lineId } });
  return updated;
}

// The supplier's own PO/order reference for this part line, same as
// ModApp's updatePartLineOrderNumber — orderedAt is stamped the first time
// an order number is actually entered (not re-stamped on later edits to the
// same order number) and cleared if the order number is removed.
export async function updatePartLineOrder(ctx: RequestContext, jobId: string, lineId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "JOB_PARTS", "WRITE");
  const input = jobPartLineOrderUpdateInput.parse(raw);
  const line = await getPartLineScoped(companyId, jobId, lineId);

  const orderNumber = input.orderNumber ?? null;
  const orderedFromSupplierId = input.orderedFromSupplierId ?? null;
  const orderedAt = orderNumber ? line.orderedAt ?? new Date() : null;
  const hasOrderInfo = Boolean(orderNumber) || Boolean(orderedFromSupplierId);

  // 2026-10-05 — ordered quantity: how many of the line's units are being
  // ordered elsewhere (see JobPartLine.orderedQuantity). Left out of the
  // request = unchanged; a line with no order number and no supplier any
  // more has nothing ordered, so it is cleared.
  let nextOrderedQuantity: Prisma.Decimal | null = line.orderedQuantity ?? null;
  if (input.orderedQuantity !== undefined) nextOrderedQuantity = input.orderedQuantity === null ? null : new Prisma.Decimal(input.orderedQuantity);
  if (!hasOrderInfo) nextOrderedQuantity = null;
  const alreadyIssued = line.stockIssuedQuantity ?? new Prisma.Decimal(0);
  if (nextOrderedQuantity) {
    if (nextOrderedQuantity.gt(line.quantity)) {
      throw new StockError("PART_LINE_ORDERED_QTY_TOO_HIGH", `Ordered quantity can't be more than the line's quantity (${line.quantity.toString()}).`);
    }
    if (line.quantity.minus(nextOrderedQuantity).lt(alreadyIssued)) {
      throw new StockError("PART_LINE_ORDERED_QTY_TOO_HIGH", `${alreadyIssued.toString()} unit${alreadyIssued.eq(1) ? " has" : "s have"} already been taken from stock for this line, so at most ${line.quantity.minus(alreadyIssued).toString()} can be ordered.`);
    }
  }

  const before = partLineQuantities({
    quantity: line.quantity.toString(),
    orderedQuantity: line.orderedQuantity?.toString() ?? null,
    orderNumber: line.orderNumber,
    hasSupplier: Boolean(line.orderedFromSupplierId),
    receivedQuantity: line.receivedQuantity?.toString() ?? null,
    stockIssuedQuantity: line.stockIssuedQuantity?.toString() ?? null,
    pickedQuantity: line.pickedQuantity?.toString() ?? null,
  });
  const after = partLineQuantities({
    quantity: line.quantity.toString(),
    orderedQuantity: nextOrderedQuantity?.toString() ?? null,
    orderNumber,
    hasSupplier: Boolean(orderedFromSupplierId),
    receivedQuantity: line.receivedQuantity?.toString() ?? null,
    stockIssuedQuantity: line.stockIssuedQuantity?.toString() ?? null,
    pickedQuantity: line.pickedQuantity?.toString() ?? null,
  });
  const stockPortionChanged = before.stockQty !== after.stockQty;

  const jobRow = stockPortionChanged ? await prisma.job.findFirst({ where: { id: jobId, companyId }, select: { jobNumber: true, draftNumber: true } }) : null;
  const jobNumberLabel = jobRow?.jobNumber ?? jobRow?.draftNumber ?? jobId;

  const updated = await prisma.$transaction(async (tx) => {
    // Units no longer meant to come from stock can't stay "on a pick slip":
    // trim the listed quantity down to what stock is now expected to supply
    // (never below what's already been taken), and if that empties it, move
    // the line off PICKED.
    // Industry builds step C: with Stock levels off, a supplier name alone
    // (not only an order number) makes the line "Ordered".
    const stockOn = stockTrackingOn(ctx);
    let nextStatus = (orderNumber || (!stockOn && orderedFromSupplierId)) && line.status === "PENDING" ? "ON_ORDER" : line.status;
    let nextPicked: Prisma.Decimal | null = line.pickedQuantity ?? null;
    if (nextPicked && nextPicked.gt(0)) {
      const keep = Prisma.Decimal.max(new Prisma.Decimal(after.stockQty.toString()), alreadyIssued);
      if (nextPicked.gt(keep)) {
        nextPicked = keep.gt(0) ? keep : null;
        if (!nextPicked && line.status === "PICKED") nextStatus = hasOrderInfo ? "ON_ORDER" : "PENDING";
      }
    }
    if (line.status === "IN_STOCK" && hasOrderInfo && after.stockQty <= 0) nextStatus = "ON_ORDER";

    const record = await tx.jobPartLine.update({
      where: { id: line.id },
      data: { orderNumber, orderedFromSupplierId, orderedAt, orderedQuantity: nextOrderedQuantity, pickedQuantity: nextPicked, status: nextStatus as never, updatedById: ctx.userId },
    });

    if (stockPortionChanged && line.partId && line.status !== "RECEIVED") {
      await reconcileJobPartLineReservationTx(tx, { ...ctx, companyId }, {
        jobNumber: jobNumberLabel,
        lineId: line.id,
        partId: line.partId,
        targetQuantity: Prisma.Decimal.max(new Prisma.Decimal(after.stockQty.toString()).minus(alreadyIssued), new Prisma.Decimal(0)),
      });
    }

    // 2026-10-05, user report (BRE1071 / 4D3107): typing a supplier on an
    // in-stock line moves it to ON_ORDER (and frees its reservation), but
    // removing the supplier again never moved it back, so the line kept
    // saying "On order" with nothing ordered.
    // 2026-10-08, user report: "when supplier name is removed status changes
    // to pending, it should go back to check if in stock." With the order
    // details gone and nothing received, the line is checked against stock
    // again, the same way a newly added part is: In stock when what this line
    // holds plus the unreserved stock in all bins covers what is still
    // needed, otherwise Pending. The reservation reconcile above has already tried to hold the
    // units again.
    if (!stockOn && line.status === "ON_ORDER" && !hasOrderInfo && !(line.receivedQuantity && line.receivedQuantity.gt(0))) {
      // No stock to check against: order details gone means it is still to be ordered.
      await tx.jobPartLine.update({ where: { id: line.id }, data: { status: "PENDING" } });
    } else if (line.status === "ON_ORDER" && !hasOrderInfo && line.partId && !(line.receivedQuantity && line.receivedQuantity.gt(0))) {
      const balances = await tx.stockBalance.findMany({ where: { companyId, partId: line.partId, quantityOnHand: { gt: 0 } }, select: { quantityOnHand: true, quantityReserved: true } });
      const unreserved = balances.reduce((sum, b) => sum.plus(Prisma.Decimal.max(b.quantityOnHand.minus(b.quantityReserved), new Prisma.Decimal(0))), new Prisma.Decimal(0));
      const held = await tx.stockReservation.findMany({ where: { companyId, referenceType: "JOB", referenceId: line.id, status: "ACTIVE" }, select: { quantity: true } });
      const heldQty = held.reduce((sum, r) => sum.plus(r.quantity), new Prisma.Decimal(0));
      const needed = line.quantity.minus(alreadyIssued);
      const restored = needed.gt(0) && heldQty.plus(unreserved).gte(needed) ? "IN_STOCK" : "PENDING";
      await tx.jobPartLine.update({ where: { id: line.id }, data: { status: restored as never } });
    }

    await addActivity(tx, ctx, jobId, "PART_LINE_ORDER_UPDATED", `${line.partNumber}: order details updated.`, { lineId: line.id, orderNumber, orderedQuantity: nextOrderedQuantity?.toString() ?? null });
    return record;
  }, { maxWait: 10000, timeout: 30000 });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobPartLine", entityId: updated.id, action: "UPDATE_ORDER", afterData: { jobId, lineId, orderNumber, orderedQuantity: nextOrderedQuantity?.toString() ?? null } });
  return updated;
}

// Fills in a part line's description after the fact — for the common case
// where a paste or an "Apply job kit" only had part number + qty.
// Deliberately one-shot, same as ModApp's updatePartLineDescription: once a
// description exists, this refuses to touch it again.
export async function updatePartLineDescription(ctx: RequestContext, jobId: string, lineId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "JOB_PARTS", "WRITE");
  const input = jobPartLineDescriptionUpdateInput.parse(raw);
  const line = await getPartLineScoped(companyId, jobId, lineId);
  if (line.description) throw new Error("PART_LINE_ALREADY_HAS_DESCRIPTION");

  const updated = await prisma.jobPartLine.update({ where: { id: line.id }, data: { description: input.description, updatedById: ctx.userId } });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobPartLine", entityId: updated.id, action: "UPDATE_DESCRIPTION", afterData: { jobId, lineId } });
  return updated;
}

// 2026-10-12, user request: "add a column to write a note per part number".
// Only ever writes the note — separate from updatePartLineOrder, which resets
// the supplier when it isn't sent along.
export async function updatePartLineNotes(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "JOB_PARTS", "WRITE");
  const input = jobPartLineNotesUpdateInput.parse(raw);
  const line = await getPartLineScoped(companyId, jobId, input.lineId);
  const updated = await prisma.jobPartLine.update({ where: { id: line.id }, data: { notes: input.notes, updatedById: ctx.userId } });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobPartLine", entityId: updated.id, action: "UPDATE_NOTES", afterData: { jobId, lineId: line.id } });
  return updated;
}

// 2026-11-10, user request: "once added to a job, allow a user to edit the qty entered as sometimes the qty added is
// incorrect." Changes how many units a part line needs. Everything that hangs off the quantity is brought into line:
//   - the line's status (a part-received line cut down to what has arrived becomes Received; a line that is only waiting flips between In stock and Pending depending on whether the shelf
//     now covers it, exactly as when a duplicate is added to it),
//   - the stock held back for the job (reconciled to the units meant to come from stock, same as an order change),
//   - what the job's history says.
// It refuses to go below what has already happened to the line (received, taken from stock, on a pick slip), and a fully
// received line has to have its receive undone first, so no stock movement is ever left pointing at a quantity that
// no longer exists.
export async function updatePartLineQuantity(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "JOB_PARTS", "WRITE");
  const input = jobPartLineQuantityUpdateInput.parse(raw);
  const line = await getPartLineScoped(companyId, jobId, input.lineId);
  const next = new Prisma.Decimal(input.quantity);
  if (next.eq(line.quantity)) return line;

  const zero = new Prisma.Decimal(0);
  const received = line.receivedQuantity ?? zero;
  const issued = line.stockIssuedQuantity ?? zero;
  const picked = line.pickedQuantity ?? zero;
  if (line.status === "RECEIVED") {
    throw new StockError("PART_LINE_QTY_RECEIVED", `${line.partNumber} has been fully received. Undo the receive first, then change the quantity.`);
  }
  if (received.gt(0) && next.lt(received)) {
    throw new StockError("PART_LINE_QTY_TOO_LOW", `${received.toString()} of ${line.partNumber} ${received.eq(1) ? "has" : "have"} already been received, so the quantity can't go below ${received.toString()}.`);
  }
  // A part that is part-received can be cut down to what has arrived: that completes the line, as receiving the rest would.
  const completesLine = received.gt(0) && next.eq(received);
  if (next.lt(issued)) {
    throw new StockError("PART_LINE_QTY_TOO_LOW", `${issued.toString()} unit${issued.eq(1) ? " has" : "s have"} already been taken from stock for ${line.partNumber}, so the quantity can't go below that.`);
  }
  if (picked.gt(0) && next.lt(picked)) {
    throw new StockError("PART_LINE_QTY_TOO_LOW", `${picked.toString()} of ${line.partNumber} ${picked.eq(1) ? "is" : "are"} already on a pick slip, so the quantity can't go below that.`);
  }
  const ordered = line.orderedQuantity ?? null;
  if (ordered && ordered.gt(next)) {
    throw new StockError("PART_LINE_QTY_TOO_LOW", `${ordered.toString()} of ${line.partNumber} ${ordered.eq(1) ? "is" : "are"} marked as ordered from a supplier. Lower the ordered quantity first, then change the quantity.`);
  }
  if (ordered && next.minus(ordered).lt(issued)) {
    throw new StockError("PART_LINE_QTY_TOO_LOW", `${issued.toString()} unit${issued.eq(1) ? " has" : "s have"} already been taken from stock for ${line.partNumber}, so at most ${next.minus(issued).toString()} can be on order. Lower the ordered quantity first.`);
  }

  const jobRow = await prisma.job.findFirst({ where: { id: jobId, companyId }, select: { jobNumber: true, draftNumber: true } });
  const jobNumberLabel = jobRow?.jobNumber ?? jobRow?.draftNumber ?? jobId;

  const updated = await prisma.$transaction(async (tx) => {
    // A line that is only waiting (Pending / In stock) is checked against the shelf again for the new quantity; one that
    // is on order, picked or partly received keeps its status.
    let nextStatus = line.status;
    if (completesLine) nextStatus = "RECEIVED";
    else if (line.status === "PENDING" || line.status === "IN_STOCK") {
      let onHand = zero;
      if (line.partId) {
        const balances = await tx.stockBalance.aggregate({ where: { companyId, partId: line.partId }, _sum: { quantityOnHand: true } });
        onHand = balances._sum.quantityOnHand ?? zero;
      }
      nextStatus = line.partId && onHand.gte(next) ? "IN_STOCK" : "PENDING";
    }

    const record = await tx.jobPartLine.update({ where: { id: line.id }, data: { quantity: next, status: nextStatus, ...(completesLine ? { previousStatus: line.previousStatus ?? line.status } : {}), updatedById: ctx.userId } });

    // Keep the stock held for the job in step: the units meant to come from stock, less any already taken.
    if (line.partId) {
      const qtys = partLineQuantities({
        quantity: next.toString(),
        orderedQuantity: line.orderedQuantity?.toString() ?? null,
        orderNumber: line.orderNumber,
        hasSupplier: Boolean(line.orderedFromSupplierId),
        receivedQuantity: line.receivedQuantity?.toString() ?? null,
        stockIssuedQuantity: line.stockIssuedQuantity?.toString() ?? null,
        pickedQuantity: line.pickedQuantity?.toString() ?? null,
      });
      const fromStock = Prisma.Decimal.max(new Prisma.Decimal(qtys.stockQty.toString()).minus(issued), zero);
      await reconcileJobPartLineReservationTx(tx, { ...ctx, companyId }, { jobNumber: jobNumberLabel, lineId: line.id, partId: line.partId, targetQuantity: nextStatus === "PENDING" || nextStatus === "RECEIVED" ? zero : fromStock });
    }

    await addActivity(tx, ctx, jobId, "PART_LINE_ORDER_UPDATED", `${line.partNumber}: quantity changed from ${line.quantity.toString()} to ${next.toString()}${completesLine ? ` (all ${received.toString()} received, so the line is complete)` : ""}.`, { lineId: line.id, partNumber: line.partNumber, from: line.quantity.toString(), to: next.toString() });
    return record;
  }, { maxWait: 10000, timeout: 30000 });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobPartLine", entityId: updated.id, action: "UPDATE_QUANTITY", beforeData: { quantity: line.quantity.toString() }, afterData: { jobId, lineId: line.id, quantity: next.toString() } });
  return updated;
}

// 2026-09-16 — follow-up to addPartLinesBulk's stock reservation (user
// request: reserve stock when a part is added so another job can't take
// it). That reservation is only ever released by "Create picking slip"
// consuming it or the line being individually removed (see
// removePartLine below) — a line that stays IN_STOCK and never goes
// through either would otherwise leave its units locked out of Stock
// Levels' available pool forever. Once the job reaches a status where no
// more parts will be picked against it — the same terminal set
// reopenJob already treats as "done" — release whatever's left. Called
// from changeJobStatus/updateJob/closeJob below. RETURNED_UNREPAIRED
// dropped 2026-10-01 — it's a flag now, not a status a job's reservations
// would ever need releasing over (see Job.returnedUnrepaired's own comment
// in schema.prisma); a flagged job keeps running its normal stepper, parts
// and all, same as any other job.
const RESERVATION_RELEASE_STATUSES: readonly string[] = ["COMPLETE", "CLOSED", "CANCELLED"];

async function releaseJobPartReservationsTx(tx: Prisma.TransactionClient, ctx: RequestContext, companyId: string, jobId: string) {
  const lineIds = (await tx.jobPartLine.findMany({ where: { companyId, jobId }, select: { id: true } })).map((l) => l.id);
  if (lineIds.length === 0) return;
  const reservations = await tx.stockReservation.findMany({
    where: { companyId, referenceType: "JOB", referenceId: { in: lineIds }, status: "ACTIVE" },
  });
  for (const reservation of reservations) {
    try {
      await releaseReservationTx(tx, { ...ctx, companyId }, reservation.id, { reason: "Job reached a status where parts are no longer being picked against it" });
    } catch {
      // Best-effort, same as the reservation attempt itself — never block
      // a status change over a reservation-release failure.
    }
  }
}

export async function removePartLine(ctx: RequestContext, jobId: string, lineId: string) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "JOB_PARTS", "WRITE");
  const line = await getPartLineScoped(companyId, jobId, lineId);

  await prisma.$transaction(async (tx) => {
    // 2026-09-16 — a part line added while in stock may hold an active
    // reservation (see addPartLinesBulk). Release it before deleting the
    // line so those units become available to other jobs again, rather
    // than staying locked against a reservation nothing can ever consume.
    const activeReservation = await tx.stockReservation.findFirst({
      where: { companyId, referenceType: "JOB", referenceId: line.id, status: "ACTIVE" },
    });
    if (activeReservation) {
      try {
        await releaseReservationTx(tx, { ...ctx, companyId }, activeReservation.id, { reason: "Part line removed from job" });
      } catch {
        // Best-effort, same as the reservation attempt itself — never
        // block deleting the part line over a reservation-release failure.
      }
    }

    await tx.jobPartLine.delete({ where: { id: line.id } });
    await addActivity(tx, ctx, jobId, "PART_REMOVED", `Part line removed: ${line.partNumber}.`, { lineId: line.id, partNumber: line.partNumber });

    // 2026-09-14 — user request: "When deleting a part number in jobs
    // view, make sure that the RFQ if not sent is also deleted, if sent
    // then must stay." A JobRfqRequest snapshots the job's whole parts
    // list (there's no per-line link), so "not sent" here means any RFQ
    // still sitting in REQUESTED (legacy, no send ever attempted)/
    // FAILED/SKIPPED — no email actually reached the supplier for those,
    // so their now-stale parts snapshot is safe to clear out. SENT and
    // QUOTED requests (a real email went out, or a quote already came
    // back) are left untouched — the supplier already has that.
    const unsentRfqs = await tx.jobRfqRequest.findMany({ where: { companyId, jobId, status: { in: ["REQUESTED", "FAILED", "SKIPPED"] } }, include: { supplier: { select: { name: true } } } });
    for (const rfq of unsentRfqs) {
      await tx.jobRfqRequest.delete({ where: { id: rfq.id } });
      await addActivity(tx, ctx, jobId, "RFQ_REQUEST_REMOVED", `Quote request to ${rfq.supplier.name} removed — never sent, and a part was deleted from the list.`, { rfqRequestId: rfq.id, reason: "PART_LINE_DELETED", partNumber: line.partNumber });
    }
  });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobPartLine", entityId: line.id, action: "DELETE", afterData: { jobId, lineId, partNumber: line.partNumber } });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Outwork — new. Added 2026-09-09 at the user's request: "The outwork
// section from modapp should also be added to apollo". Mirrors ModApp's
// OutworkItem actions (addOutworkItems, markOutworkItemsReceived,
// editOutworkItem, unmarkOutworkItemReceived, deleteOutworkItem).
//
// Deliberately NOT ported from ModApp: printable delivery-note generation
// (saveGeneratedJobDocument/renderPrintDocument/DocumentBranding) — Apollo X
// has no document-branding/print-template subsystem yet, so this is
// record-keeping only (what was sent, to whom, when, and when it came
// back) rather than also producing a printable note.
// ---------------------------------------------------------------------------

export async function addOutworkItems(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "OUTWORK", "WRITE");
  const input = outworkAddInput.parse(raw);
  await getJobScoped(companyId, jobId);

  const supplier = await prisma.supplier.findFirst({ where: { id: input.supplierId, companyId, active: true }, select: { id: true, name: true } });
  if (!supplier) notFound();

  // Each line can be for a different item of the job; every item named must really be on this job.
  for (const itemId of new Set(input.lines.map((line) => line.itemId).filter((id): id is string => Boolean(id)))) await resolveJobItem(prisma, companyId, jobId, itemId);

  // One batchId per submission (not per line) — added 2026-09-09 so a
  // "View delivery note" on any historical item can show the whole group
  // of items sent together, the same way the transient note shown right
  // after submitting naturally covers the whole batch. crypto.randomUUID()
  // is a Node/Web-standard global (available since Node 19) — no new
  // dependency needed.
  const batchId = crypto.randomUUID();

  const created = await prisma.$transaction(async (tx) => {
    await tx.outworkItem.createMany({
      data: input.lines.map((line) => ({
        companyId,
        jobId,
        supplierId: input.supplierId,
        description: line.description,
        quantity: line.quantity,
        itemId: line.itemId || null,
        dateSentOut: input.dateSentOut,
        status: "SENT_OUT",
        batchId,
        createdById: ctx.userId,
        updatedById: ctx.userId,
      })),
    });
    await addActivity(tx, ctx, jobId, "OUTWORK_SENT", `${input.lines.length} item${input.lines.length === 1 ? "" : "s"} sent to ${supplier.name}.`, { supplierId: supplier.id, count: input.lines.length });
    return input.lines.length;
  });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "OutworkItem", entityId: jobId, action: "CREATE", afterData: { jobId, supplierId: input.supplierId, count: created, batchId } });
  return { ok: true, count: created, batchId };
}

// Marks one or more outwork items received in a single call — a supplier
// may return part of a batch before the rest, so this only touches the ids
// given (scoped to this job, even if a stray id from elsewhere was passed).
export async function markOutworkItemsReceived(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "OUTWORK", "WRITE");
  const input = outworkReceiveInput.parse(raw);
  await getJobScoped(companyId, jobId);

  const items = await prisma.outworkItem.findMany({ where: { id: { in: input.itemIds }, companyId, jobId } });
  if (items.length === 0) throw new Error("OUTWORK_ITEMS_NOT_FOUND");

  const dateReceived = input.receivedDate ?? new Date();

  await prisma.$transaction(async (tx) => {
    await tx.outworkItem.updateMany({ where: { id: { in: items.map((i) => i.id) } }, data: { status: "RECEIVED", dateReceived, updatedById: ctx.userId } });
    await addActivity(tx, ctx, jobId, "OUTWORK_RECEIVED", `${items.length} item${items.length === 1 ? "" : "s"} marked received.`, { itemIds: items.map((i) => i.id) });
  });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "OutworkItem", entityId: jobId, action: "RECEIVE", afterData: { jobId, itemIds: items.map((i) => i.id) } });
  return { ok: true, count: items.length };
}

// Corrects a single outwork line after the fact — wrong supplier, a typo'd
// description, the wrong quantity, or the wrong date sent out. Always edits
// an existing line in place; adding new lines goes through addOutworkItems.
export async function editOutworkItem(ctx: RequestContext, jobId: string, itemId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "OUTWORK", "WRITE");
  const input = outworkEditInput.parse(raw);
  const item = await getOutworkItemScoped(companyId, jobId, itemId);

  const supplier = await prisma.supplier.findFirst({ where: { id: input.supplierId, companyId, active: true }, select: { id: true, name: true } });
  if (!supplier) notFound();
  // Left out = the item link stays as it is; null = back to the whole job.
  const linkedItem = await resolveJobItem(prisma, companyId, jobId, input.itemId);

  // 2026-10-01, user request ("be able to edit receive date like sent
  // date") — dateReceived is now editable here too, not just via the
  // dedicated markOutworkItemsReceived/unmarkOutworkItemReceived actions
  // below. Keep `status` consistent with the date the same way those two
  // actions already do: giving the item a receive date marks it RECEIVED,
  // clearing it reverts to SENT_OUT — but only when that's an actual
  // change, so saving unrelated fields on an item whose receive date isn't
  // touched doesn't flip its status either way.
  const nextStatus =
    input.dateReceived === undefined
      ? undefined // field omitted entirely — leave status untouched, same as Prisma treats an omitted/undefined data field
      : input.dateReceived && item.status === "SENT_OUT"
        ? "RECEIVED"
        : !input.dateReceived && item.status === "RECEIVED"
          ? "SENT_OUT"
          : undefined;

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.outworkItem.update({
      where: { id: item.id },
      data: {
        supplierId: input.supplierId,
        description: input.description,
        quantity: input.quantity,
        dateSentOut: input.dateSentOut,
        dateReceived: input.dateReceived,
        notes: input.notes || null,
        updatedById: ctx.userId,
        ...(input.itemId !== undefined ? { itemId: linkedItem?.id ?? null } : {}),
        ...(nextStatus ? { status: nextStatus } : {}),
      },
    });
    await addActivity(tx, ctx, jobId, "OUTWORK_EDITED", `Outwork item updated: ${input.description}.`, { itemId: item.id });
    return record;
  });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "OutworkItem", entityId: updated.id, action: "UPDATE", afterData: { jobId, itemId } });
  return updated;
}

// Outwork only has the two states (SENT_OUT / RECEIVED), so unlike the
// parts list's "remember whatever status it was in before" logic, there's
// only one place to return to.
export async function unmarkOutworkItemReceived(ctx: RequestContext, jobId: string, itemId: string) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "OUTWORK", "WRITE");
  const item = await getOutworkItemScoped(companyId, jobId, itemId);

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.outworkItem.update({ where: { id: item.id }, data: { status: "SENT_OUT", dateReceived: null, updatedById: ctx.userId } });
    await addActivity(tx, ctx, jobId, "OUTWORK_RECEIVED_UNDONE", `Outwork item reset to sent-out: ${item.description}.`, { itemId: item.id });
    return record;
  });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "OutworkItem", entityId: updated.id, action: "UNRECEIVE", afterData: { jobId, itemId } });
  return updated;
}

// A disposable line item with no downstream cascade — nothing else
// references an OutworkItem by id.
export async function deleteOutworkItem(ctx: RequestContext, jobId: string, itemId: string) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireModule(ctx, "OUTWORK", "WRITE");
  const item = await getOutworkItemScoped(companyId, jobId, itemId);

  await prisma.$transaction(async (tx) => {
    await tx.outworkItem.delete({ where: { id: item.id } });
    await addActivity(tx, ctx, jobId, "OUTWORK_DELETED", `Outwork item removed: ${item.description}.`, { itemId: item.id });
  });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "OutworkItem", entityId: item.id, action: "DELETE", afterData: { jobId, itemId } });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Attachments — new. Added 2026-09-14 at the user's request ("Attachments
// to be able to download via job view, have a attachments section,
// view/delete"). Stored inline as bytes, same convention as
// JobRfqQuote/SupportTicketAttachment — see JobAttachment's schema.prisma
// comment for why (the user's explicit choice, real object storage
// deliberately deferred).
// ---------------------------------------------------------------------------

const ALLOWED_ATTACHMENT_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/zip",
];
const MAX_ATTACHMENT_BYTES = 8_000_000;

async function getJobAttachmentScoped(ctx: RequestContext, companyId: string, jobId: string, attachmentId: string) {
  const attachment = await prisma.jobAttachment.findFirst({ where: { id: attachmentId, companyId, jobId } });
  if (!attachment) notFound();
  // 2026-10-27: a mechanic can only reach photos. Anything else answers "not found", same as a file that does not exist.
  if (!attachmentVisibleTo(ctx, attachment)) notFound();
  return attachment;
}

// Uploads a new attachment — 8MB cap, allow-listed mime types, same shape
// as the RFQ quote file upload (see decodeQuoteFile in rfq/service.ts).
export async function addJobAttachment(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  const input = attachmentUploadInput.parse(raw);
  await getJobScoped(companyId, jobId);

  if (!ALLOWED_ATTACHMENT_MIME_TYPES.includes(input.mimeType)) throw new Error("INVALID_ATTACHMENT_TYPE");
  // A mechanic can only add photos; a file added through the Photos section must be an image.
  const isPhoto = uploadAsPhoto(ctx, input.isPhoto);
  if (isPhoto && !photoTypeAllowed(input.mimeType)) throw new Error("INVALID_ATTACHMENT_TYPE");
  // 2026-11-03: a photo carries a photo tag (Before / After ...), a document a document tag (Drawing / Quote ...).
  if (!tagAllowed(isPhoto, input.tag)) throw new Error("INVALID_ATTACHMENT_TAG");
  const data = Buffer.from(input.contentBase64, "base64");
  if (data.length > MAX_ATTACHMENT_BYTES) throw new Error("ATTACHMENT_TOO_LARGE");
  const fileName = input.fileName.replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 160);
  const linkedItem = await resolveJobItem(prisma, companyId, jobId, input.itemId);

  const attachment = await prisma.$transaction(async (tx) => {
    const record = await tx.jobAttachment.create({
      data: { companyId, jobId, fileName, mimeType: input.mimeType, sizeBytes: data.length, data, notes: input.notes || null, tag: input.tag || null, isPhoto, itemId: linkedItem?.id ?? null, createdById: ctx.userId },
      select: { id: true, fileName: true, mimeType: true, sizeBytes: true, notes: true, tag: true, isPhoto: true, itemId: true, createdAt: true, createdBy: { select: { displayName: true } } },
    });
    await addActivity(tx, ctx, jobId, "ATTACHMENT_UPLOADED", `${isPhoto ? "Photo" : "Attachment"} uploaded: ${fileName}.`, { attachmentId: record.id, fileName, isPhoto });
    return record;
  });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobAttachment", entityId: attachment.id, action: "CREATE", afterData: { jobId, fileName, sizeBytes: data.length } });
  // Saved into the company's storage location, in the job's folder, under the
  // name the user gave the file (see lib/attachments/offload.ts). If no storage
  // is configured the file simply stays in the database as before.
  await offloadQuietly(offloadJobAttachment(attachment.id));
  return attachment;
}

// Hands back the file as base64 so the client can build a data: URL to
// view/download it — same convention as getRfqQuoteFile.
export async function getJobAttachmentFile(ctx: RequestContext, jobId: string, attachmentId: string) {
  const companyId = requireJobsRead(ctx);
  const attachment = await getJobAttachmentScoped(ctx, companyId, jobId, attachmentId);
  if (attachment.storedAttachmentId) {
    const stored = await readStoredBlob(companyId, attachment.storedAttachmentId);
    return { fileName: attachment.fileName, mimeType: attachment.mimeType, contentBase64: stored.data.toString("base64") };
  }
  if (!attachment.data) throw new Error("STORAGE_FILE_MISSING");
  return { fileName: attachment.fileName, mimeType: attachment.mimeType, contentBase64: Buffer.from(attachment.data).toString("base64") };
}

// Saves a document the user asked for (Job Card, Job History, Delivery Note,
// Pick Slip, Parts List …) as a PDF in the job's folder, named
// "<JOB NUMBER> - <Document title>.pdf" using the title configured under
// Configuration > Document titles. It is stored like any other job file (it
// shows in the job's Attachments and goes to the company's storage location),
// and saving the same document again adds "(2)", "(3)" rather than replacing it.
export async function saveJobDocument(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  const input = saveJobDocumentInput.parse(raw);
  const job = await getJobScoped(companyId, jobId);
  const jobLabel = job.jobNumber ?? job.draftNumber ?? job.id;
  const titles = await getDocumentTitlesForCompany(companyId);
  const kind = input.kind as DocumentKind;
  if (!DOCUMENT_KINDS.some((k) => k.key === kind)) throw new Error("INVALID_DOCUMENT_KIND");

  const letterhead = await getCompanyLetterhead(ctx);
  const pdf = await renderDocumentPdf(input.spec, letterhead);
  if (pdf.length > MAX_ATTACHMENT_BYTES) throw new Error("ATTACHMENT_TOO_LARGE");

  const baseName = sanitizeSegment(`${documentBaseName(jobLabel, titles[kind])}${input.nameSuffix ? ` - ${input.nameSuffix}` : ""}`);
  const existing = await prisma.jobAttachment.findMany({ where: { companyId, jobId, fileName: { startsWith: baseName } }, select: { fileName: true } });
  const taken = new Set(existing.map((row) => row.fileName));
  let fileName = `${baseName}.pdf`;
  for (let n = 2; taken.has(fileName); n++) fileName = `${baseName} (${n}).pdf`;

  const attachment = await prisma.$transaction(async (tx) => {
    const record = await tx.jobAttachment.create({
      data: { companyId, jobId, fileName, mimeType: "application/pdf", sizeBytes: pdf.length, data: pdf, notes: "Saved from the job page", createdById: ctx.userId },
      select: { id: true, fileName: true, mimeType: true, sizeBytes: true, notes: true, tag: true, isPhoto: true, itemId: true, createdAt: true, createdBy: { select: { displayName: true } } },
    });
    await addActivity(tx, ctx, jobId, "ATTACHMENT_UPLOADED", `Document saved: ${fileName}.`, { attachmentId: record.id, fileName, documentKind: kind });
    return record;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobAttachment", entityId: attachment.id, action: "CREATE", afterData: { jobId, fileName, sizeBytes: pdf.length, documentKind: kind } });
  await offloadQuietly(offloadJobAttachment(attachment.id));
  // offload may have renamed on a storage-side name clash; report what is really stored.
  const stored = await prisma.jobAttachment.findUnique({ where: { id: attachment.id }, select: { id: true, fileName: true, mimeType: true, sizeBytes: true, notes: true, tag: true, isPhoto: true, itemId: true, createdAt: true, createdBy: { select: { displayName: true } } } });
  return stored ?? attachment;
}

// 2026-10-13, user request: "when asking to save documents, can it ask the user
// to save to local harddrive as well?" Same PDF as saveJobDocument but nothing
// is stored: the file is handed back so the browser can save it on the user's
// own computer. Returns the file name it would have been saved under.
export async function renderJobDocumentForDownload(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  const input = saveJobDocumentInput.parse(raw);
  const job = await getJobScoped(companyId, jobId);
  const jobLabel = job.jobNumber ?? job.draftNumber ?? job.id;
  const titles = await getDocumentTitlesForCompany(companyId);
  const kind = input.kind as DocumentKind;
  if (!DOCUMENT_KINDS.some((k) => k.key === kind)) throw new Error("INVALID_DOCUMENT_KIND");
  const letterhead = await getCompanyLetterhead(ctx);
  const pdf = await renderDocumentPdf(input.spec, letterhead);
  if (pdf.length > MAX_ATTACHMENT_BYTES) throw new Error("ATTACHMENT_TOO_LARGE");
  const baseName = sanitizeSegment(`${documentBaseName(jobLabel, titles[kind])}${input.nameSuffix ? ` - ${input.nameSuffix}` : ""}`);
  return { fileName: `${baseName}.pdf`, mimeType: "application/pdf", contentBase64: Buffer.from(pdf).toString("base64") };
}

// 2026-09-15 — user request: "once a note is added [to an attachment],
// allow a user to edit it as well." The file itself is immutable (upload a
// new attachment to replace it); only the note text changes. Reuses
// ATTACHMENT_UPLOADED for the history entry with an `edited: true` flag,
// same reuse-rather-than-add-an-enum-value approach used for job notes
// above — avoids a migration for a one-line history entry.
export async function updateJobAttachmentNotes(ctx: RequestContext, jobId: string, attachmentId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  const input = jobAttachmentNotesUpdateInput.parse(raw);
  const attachment = await getJobAttachmentScoped(ctx, companyId, jobId, attachmentId);
  // 2026-11-03: only what was sent changes - a note edit leaves the tag alone, and re-tagging from the chip leaves the note alone.
  if (input.tag !== undefined && !tagAllowed(attachment.isPhoto, input.tag)) throw new Error("INVALID_ATTACHMENT_TAG");
  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.jobAttachment.update({
      where: { id: attachment.id },
      data: { ...(input.notes !== undefined ? { notes: input.notes || null } : {}), ...(input.tag !== undefined ? { tag: input.tag || null } : {}) },
      select: { id: true, fileName: true, mimeType: true, sizeBytes: true, notes: true, tag: true, isPhoto: true, itemId: true, createdAt: true, createdBy: { select: { displayName: true } } },
    });
    await addActivity(tx, ctx, jobId, "ATTACHMENT_UPLOADED", (input.tag !== undefined && input.notes === undefined ? `Attachment tag updated: ${attachment.fileName}.` : `Attachment note updated: ${attachment.fileName}.`), { attachmentId: attachment.id, edited: true });
    return record;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobAttachment", entityId: attachment.id, action: "UPDATE", afterData: { jobId, attachmentId } });
  return updated;
}

export async function deleteJobAttachment(ctx: RequestContext, jobId: string, attachmentId: string) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  const attachment = await getJobAttachmentScoped(ctx, companyId, jobId, attachmentId);

  await prisma.$transaction(async (tx) => {
    await tx.jobAttachment.delete({ where: { id: attachment.id } });
    await addActivity(tx, ctx, jobId, "ATTACHMENT_DELETED", `Attachment removed: ${attachment.fileName}.`, { attachmentId: attachment.id, fileName: attachment.fileName });
  });

  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobAttachment", entityId: attachment.id, action: "DELETE", afterData: { jobId, attachmentId } });
  await deleteStoredBlob(companyId, attachment.storedAttachmentId);
  return { ok: true };
}

// ----------------------------------------------------------------------------
// 2026-10-29, user request (Engineering): several items on one job.
//
// A customer can send several items in together; they are captured on ONE job. A job with JobItem rows is a multi-item job: each
// item has its own status and ETA, and the job's status is the least advanced item (the job shows "Mixed" while they differ).
// A job with no rows is an ordinary one-item job, and the first time a second item is added the existing machine / component
// details become item 1. Engineering companies only. Parts, outwork and specification reports are still job-wide for now.
// ----------------------------------------------------------------------------
const ITEM_LOCKED_JOB_STATUSES: readonly string[] = ["COMPLETE", "CLOSED", "CANCELLED"];

// 2026-11-25: several jobs inside one job is open to every build now (Workshop too), not just Engineering. Only PEX jobs are left out.
function requireItemsJobType(jobType: string) {
  if (!jobTypeAllowsItems(jobType)) throw new Error("A PEX job cannot hold several jobs. Create a separate job instead.");
}

// The steps an inside job follows: those of the type it works as (its own, else the job's).
function itemSteps(item: { type?: string | null }, jobType: string, build: string | null | undefined): string[] {
  return statusStepsForJobType(itemEffectiveType(item.type, jobType) as JobType, build);
}

function itemData(item: JobItemInput) {
  return {
    type: item.type === undefined ? undefined : ((item.type || null) as JobType | null),
    customerPo: item.customerPo === undefined ? undefined : (item.customerPo || null),
    component: item.component,
    componentModel: item.componentModel,
    componentSerial: item.componentSerial,
    componentPartNumber: item.componentPartNumber,
    machineMake: item.machineMake,
    machineModel: item.machineModel,
    machineSerial: item.machineSerial,
    plantNumber: item.plantNumber,
    machineHours: item.machineHours === undefined ? undefined : decimalOrNull(item.machineHours === null ? null : Number(item.machineHours)),
    workRequested: item.workRequested,
    conditionOnReceipt: item.conditionOnReceipt,
    etaDate: item.etaDate,
    mechanicEtaDate: item.mechanicEtaDate,
    stripMechanicId: item.stripMechanicId,
    buildMechanicId: item.buildMechanicId,
    quoteNumber: item.quoteNumber,
    quoteDate: item.quoteDate,
    salesOrderNumber: item.salesOrderNumber,
    salesOrderDate: item.salesOrderDate,
    invoiceNumber: item.invoiceNumber,
    invoiceDate: item.invoiceDate,
    paymentDateReceived: item.paymentDateReceived,
    paymentNotApplicable: item.paymentNotApplicable,
    purchaseOrderNumber: item.purchaseOrderNumber,
    purchaseOrderDate: item.purchaseOrderDate,
    purchaseOrderStatus: item.purchaseOrderStatus,
    deliveryDate: item.deliveryDate,
    deliveryType: item.deliveryType,
    receivingTransport: item.receivingTransport,
  };
}

// 2026-10-30: an item's own machinists must be machinists of this company. undefined = not given (left as it is); null / "" = follow the job.
async function checkItemMachinists(companyId: string, item: { stripMechanicId?: string | null; buildMechanicId?: string | null }) {
  if (item.stripMechanicId) await getMechanicOrNull(companyId, item.stripMechanicId);
  if (item.buildMechanicId) await getMechanicOrNull(companyId, item.buildMechanicId);
}

// The job's own machine / component fields always mirror the first item still on the job.
async function mirrorFirstItemTx(tx: Prisma.TransactionClient, jobId: string) {
  const first = await tx.jobItem.findFirst({ where: { jobId }, orderBy: { sequence: "asc" } });
  if (!first) return;
  await tx.job.update({
    where: { id: jobId },
    data: {
      // 2026-11-25: the job is the type of its first inside job (an item with no type of its own follows the job, so nothing changes).
      ...(first.type ? { type: first.type } : {}),
      component: first.component,
      componentModel: first.componentModel,
      componentSerial: first.componentSerial,
      componentPartNumber: first.componentPartNumber,
      machineMake: first.machineMake,
      machineModel: first.machineModel,
      machineSerial: first.machineSerial,
      plantNumber: first.plantNumber,
      machineHours: first.machineHours,
      // 2026-12-08: when the first inside job has its own commercial values (e.g. the job that had them was removed), the job takes them.
      ...Object.fromEntries((["quoteNumber", "quoteDate", "salesOrderNumber", "salesOrderDate", "invoiceNumber", "invoiceDate", "paymentDateReceived", "paymentNotApplicable", "purchaseOrderNumber", "purchaseOrderDate", "purchaseOrderStatus", "deliveryDate", "deliveryType", "receivingTransport"] as const).filter((key) => first[key] !== null && first[key] !== undefined).map((key) => [key, first[key]])),
    },
  });
}

// The job's status follows its items: the least advanced one. Called after any item is added, moved or removed.
async function rollUpJobStatusTx(tx: Prisma.TransactionClient, ctx: RequestContext, companyId: string, jobId: string) {
  const job = await tx.job.findFirstOrThrow({ where: { id: jobId, companyId } });
  const items = await tx.jobItem.findMany({ where: { jobId, companyId }, select: { status: true, type: true } });
  // Each inside job is judged against its own list of steps (a field job has fewer steps than a workshop repair).
  const rollup = summarizeFlowItems(items.map((item) => ({ status: item.status, steps: itemSteps(item, job.type, ctx.industryBuild) })));
  if (!rollup.status || rollup.status === job.status) return job;
  const updated = await tx.job.update({ where: { id: job.id }, data: { status: rollup.status as JobStatus, updatedById: ctx.userId } });
  await addActivity(tx, ctx, job.id, "STATUS_CHANGED", `Status changed from ${job.status} to ${rollup.status} (follows the items).`, { from: job.status, to: rollup.status, reason: "items" });
  await syncPexStatusFromJobStatus(tx, ctx, companyId, updated, updated.status as JobStatus);
  if (RESERVATION_RELEASE_STATUSES.includes(updated.status)) await releaseJobPartReservationsTx(tx, ctx, companyId, updated.id);
  return updated;
}

export async function addJobItem(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireNotMechanicRestricted(ctx);
  const input = jobItemInput.parse(raw);
  await checkItemMachinists(companyId, input);
  const existing = await getJobScoped(companyId, jobId);
  requireItemsJobType(existing.type);
  if (ITEM_LOCKED_JOB_STATUSES.includes(existing.status)) throw new Error("Reopen the job before adding items to it.");
  if (existing.jobItems.length >= MAX_ITEMS_PER_JOB) throw new Error(`A job can hold at most ${MAX_ITEMS_PER_JOB} items.`);
  // 2026-11-25: the new inside job works as the type chosen for it (the job's own type when none is given).
  const newType = (input.type || existing.type) as JobType;
  if (!jobTypeAllowsItems(newType)) throw new Error("A PEX job cannot be added inside another job.");
  requireJobTypeModule(ctx, newType);
  const steps = statusStepsForJobType(newType, ctx.industryBuild);
  const created = await prisma.$transaction(async (tx) => {
    // First time a second item is added: the job's current machine / component details become item 1, at the job's status.
    if (existing.jobItems.length === 0) {
      await tx.jobItem.create({
        data: {
          companyId,
          jobId: existing.id,
          sequence: 1,
          // Item 1 is the job as it already is, so it keeps the job's own type.
          type: existing.type,
          status: existing.status,
          component: existing.component,
          componentModel: existing.componentModel,
          componentSerial: existing.componentSerial,
          componentPartNumber: existing.componentPartNumber,
          machineMake: existing.machineMake,
          machineModel: existing.machineModel,
          machineSerial: existing.machineSerial,
          plantNumber: existing.plantNumber,
          machineHours: existing.machineHours,
          workRequested: existing.description,
          etaDate: existing.etaDate,
          mechanicEtaDate: existing.mechanicEtaDate,
          createdById: ctx.userId,
          updatedById: ctx.userId,
        },
      });
    }
    const last = await tx.jobItem.findFirst({ where: { jobId: existing.id }, orderBy: { sequence: "desc" }, select: { sequence: true } });
    const sequence = (last?.sequence ?? 0) + 1;
    const item = await tx.jobItem.create({
      data: {
        companyId,
        jobId: existing.id,
        sequence,
        status: steps[0],
        ...itemData(input),
        type: newType,
        etaDate: input.etaDate ?? existing.etaDate ?? null,
        mechanicEtaDate: input.mechanicEtaDate ?? existing.mechanicEtaDate ?? null,
        stripMechanicId: input.stripMechanicId || null,
        buildMechanicId: input.buildMechanicId || null,
        createdById: ctx.userId,
        updatedById: ctx.userId,
      },
    });
    if (input.component) await tx.jobComponent.create({ data: { companyId, jobId: existing.id, component: input.component, componentSerial: input.componentSerial, componentPartNumber: input.componentPartNumber } });
    await ensureManufacturerListedTx(tx, ctx, companyId, input.machineMake);
    await addActivity(tx, ctx, existing.id, "ITEM_ADDED", `Item ${itemTag(existing.jobNumber, sequence)} added${input.component ? `: ${input.component}` : ""}.`, { itemId: item.id, sequence });
    await rollUpJobStatusTx(tx, ctx, companyId, existing.id);
    return item;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobItem", entityId: created.id, action: "CREATE", afterData: { jobId: existing.id, sequence: created.sequence } });
  return created;
}

async function getJobItemScoped(companyId: string, jobId: string, itemId: string) {
  const item = await prisma.jobItem.findFirst({ where: { id: itemId, jobId, companyId }, include: { job: { select: { id: true, jobNumber: true, type: true, status: true } } } });
  if (!item) throw new Error("Item not found.");
  return item;
}

export async function updateJobItem(ctx: RequestContext, jobId: string, itemId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireNotMechanicRestricted(ctx);
  const input = jobItemUpdateInput.parse(raw);
  await checkItemMachinists(companyId, input);
  const existing = await getJobItemScoped(companyId, jobId, itemId);
  if (ITEM_LOCKED_JOB_STATUSES.includes(existing.job.status) && (input.status !== undefined || input.type)) throw new Error("Reopen the job before changing its items.");
  // 2026-11-25: changing what type of job an inside job is. A different flow starts again at its first step (steps do not translate).
  const oldType = itemEffectiveType(existing.type, existing.job.type);
  const typeChanged = !!input.type && input.type !== oldType;
  if (typeChanged) {
    requireJobTypeModule(ctx, input.type as string);
    if (existing.status === "CANCELLED") throw new Error("Reopen the cancelled job before changing its type.");
  }
  const effectiveType = (typeChanged ? input.type : oldType) as JobType;
  const restartFlow = typeChanged && flowFamilyForJobType(effectiveType, ctx.industryBuild) !== flowFamilyForJobType(oldType as JobType, ctx.industryBuild);
  if (input.status !== undefined) {
    const allowed = [...statusStepsForJobType(effectiveType, ctx.industryBuild), "CANCELLED"];
    if (!allowed.includes(input.status)) throw new Error(`Status ${input.status} is not valid for a ${effectiveType} job.`);
  }
  const { status: requestedStatus, ...fields } = input;
  const status = requestedStatus !== undefined ? requestedStatus : restartFlow ? statusStepsForJobType(effectiveType, ctx.industryBuild)[0] : undefined;
  const data = itemData(fields);
  const updated = await prisma.$transaction(async (tx) => {
    const item = await tx.jobItem.update({
      where: { id: existing.id },
      data: {
        ...Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
        ...(status !== undefined ? { status: status as JobStatus } : {}),
        updatedById: ctx.userId,
      },
    });
    const tag = itemTag(existing.job.jobNumber, existing.sequence);
    if (typeChanged) {
      await addActivity(tx, ctx, existing.jobId, "ITEM_UPDATED", `Item ${tag} changed from ${oldType} to ${effectiveType}${restartFlow ? ", back at the first step" : ""}.`, { itemId: existing.id, sequence: existing.sequence, from: oldType, to: effectiveType });
    }
    if (status !== undefined && status !== existing.status) {
      await addActivity(tx, ctx, existing.jobId, "ITEM_UPDATED", `Item ${tag} status changed from ${existing.status} to ${status}.`, { itemId: existing.id, sequence: existing.sequence, from: existing.status, to: status });
    } else if (!typeChanged && Object.keys(fields).some((key) => key !== "stripMechanicId" && key !== "buildMechanicId")) {
      await addActivity(tx, ctx, existing.jobId, "ITEM_UPDATED", `Item ${tag} details updated.`, { itemId: existing.id, sequence: existing.sequence });
    }
    // 2026-10-30: who is working on the item is its own history line ("Item BRE12-2 Machinist 'Assess': Piet -> Sipho").
    const machinistChanges: string[] = [];
    const wasStrip = existing.stripMechanicId ?? null;
    const wasBuild = existing.buildMechanicId ?? null;
    const nowStrip = fields.stripMechanicId === undefined ? wasStrip : (fields.stripMechanicId || null);
    const nowBuild = fields.buildMechanicId === undefined ? wasBuild : (fields.buildMechanicId || null);
    if (nowStrip !== wasStrip || nowBuild !== wasBuild) {
      const names = new Map((await tx.mechanic.findMany({ where: { companyId, id: { in: [wasStrip, nowStrip, wasBuild, nowBuild].filter((id): id is string => Boolean(id)) } }, select: { id: true, name: true } })).map((m) => [m.id, m.name]));
      const label = (id: string | null) => (id ? names.get(id) ?? "unknown" : "same as the job");
      const labels = machinistFieldLabels(ctx.industryBuild);
      if (nowStrip !== wasStrip) machinistChanges.push(`${labels.strip}: ${label(wasStrip)} -> ${label(nowStrip)}`);
      if (nowBuild !== wasBuild) machinistChanges.push(`${labels.build}: ${label(wasBuild)} -> ${label(nowBuild)}`);
      await addActivity(tx, ctx, existing.jobId, "ITEM_UPDATED", `Item ${tag} machinist changed. ${machinistChanges.join("; ")}.`, { itemId: existing.id, sequence: existing.sequence, stripMechanicId: nowStrip, buildMechanicId: nowBuild });
    }
    const first = await tx.jobItem.findFirst({ where: { jobId: existing.jobId }, orderBy: { sequence: "asc" }, select: { id: true } });
    if (first?.id === existing.id) await mirrorFirstItemTx(tx, existing.jobId);
    if (fields.machineMake) await ensureManufacturerListedTx(tx, ctx, companyId, fields.machineMake);
    if (status !== undefined) await rollUpJobStatusTx(tx, ctx, companyId, existing.jobId);
    return item;
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobItem", entityId: updated.id, action: "UPDATE", afterData: { jobId: existing.jobId, sequence: existing.sequence, status: updated.status } });
  return updated;
}

export async function removeJobItem(ctx: RequestContext, jobId: string, itemId: string) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  requireNotMechanicRestricted(ctx);
  const existing = await getJobItemScoped(companyId, jobId, itemId);
  if (ITEM_LOCKED_JOB_STATUSES.includes(existing.job.status)) throw new Error("Reopen the job before removing items from it.");
  const remaining = await prisma.jobItem.count({ where: { jobId, companyId } });
  if (remaining <= 1) throw new Error("A job needs at least one item. Cancel the job instead.");
  await prisma.$transaction(async (tx) => {
    await tx.jobItem.delete({ where: { id: existing.id } });
    await addActivity(tx, ctx, jobId, "ITEM_REMOVED", `Item ${itemTag(existing.job.jobNumber, existing.sequence)} removed.`, { itemId: existing.id, sequence: existing.sequence });
    await mirrorFirstItemTx(tx, jobId);
    await rollUpJobStatusTx(tx, ctx, companyId, jobId);
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobItem", entityId: existing.id, action: "DELETE", afterData: { jobId, sequence: existing.sequence } });
  return { ok: true };
}


// ----------------------------------------------------------------------------
// 2026-10-29, user request (Engineering): a register of delivery notes.
//
// Every job delivery note an Engineering company prints is recorded here when it is printed: a number that counts up per job
// (BRE1122-DN1, -DN2 ...), the delivery date, the notes and the lines exactly as issued, so a note can be found again and
// reprinted unchanged. Anyone who can see a job can print its delivery note, so recording needs only Jobs read access.
// ----------------------------------------------------------------------------
function requireDeliveryRegisterBuild(ctx: RequestContext) {
  if (ctx.industryBuild !== "ENGINEERING") throw new Error("The delivery note register is only available to Engineering companies.");
}

export async function recordJobDeliveryNote(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobsRead(ctx);
  requireDeliveryRegisterBuild(ctx);
  const input = jobDeliveryNoteInput.parse(raw);
  const job = await prisma.job.findFirst({ where: { id: jobId, companyId }, select: { id: true, jobNumber: true, draftNumber: true } });
  if (!job) throw new Error("Job not found.");
  const lines = input.lines
    .filter((line) => line.description.trim() || line.quantity.trim())
    .map((line) => ({ description: line.description, quantity: line.quantity, ...(line.itemId ? { itemId: line.itemId } : {}) }));
  if (lines.length === 0) throw new Error("Add at least one line to the delivery note.");
  // A line tied to an item must name an item that is on this job.
  const itemIds = [...new Set(lines.map((line) => line.itemId).filter((id): id is string => !!id))];
  if (itemIds.length > 0) {
    const found = await prisma.jobItem.count({ where: { id: { in: itemIds }, jobId, companyId } });
    if (found !== itemIds.length) throw new Error("One of the items on this delivery note is not on this job.");
  }
  const deliveryDate = input.deliveryDate ?? new Date();
  const label = job.jobNumber || job.draftNumber;
  // The number counts up per job; if two notes are printed at the same moment the unique index refuses the second, so try again.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const note = await prisma.$transaction(async (tx) => {
        const last = await tx.jobDeliveryNote.findFirst({ where: { jobId, companyId }, orderBy: { sequence: "desc" }, select: { sequence: true } });
        const sequence = (last?.sequence ?? 0) + 1;
        return tx.jobDeliveryNote.create({
          data: {
            companyId,
            jobId,
            sequence,
            number: deliveryNoteNumber(label, sequence),
            deliveryDate,
            notes: input.notes ?? null,
            lines,
            itemCount: deliveryNoteItemCount(lines),
            createdById: ctx.userId,
          },
        });
      });
      await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobDeliveryNote", entityId: note.id, action: "CREATE", afterData: { jobId, number: note.number } });
      return { id: note.id, sequence: note.sequence, number: note.number, deliveryDate: note.deliveryDate, notes: note.notes, lines, itemCount: note.itemCount, createdAt: note.createdAt };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && attempt < 2) continue;
      throw error;
    }
  }
  throw new Error("Unable to number the delivery note. Please try again.");
}

async function actorNames(ids: Array<string | null>) {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (unique.length === 0) return new Map<string, string>();
  const users = await prisma.userIdentity.findMany({ where: { id: { in: unique } }, select: { id: true, displayName: true } });
  return new Map(users.map((user) => [user.id, user.displayName ?? ""]));
}

// The notes issued for one job, oldest first, with their lines (for the job screen's list and for reprinting).
export async function listJobDeliveryNotes(ctx: RequestContext, jobId: string) {
  const companyId = requireJobsRead(ctx);
  requireDeliveryRegisterBuild(ctx);
  const rows = await prisma.jobDeliveryNote.findMany({ where: { jobId, companyId }, orderBy: { sequence: "asc" } });
  const names = await actorNames(rows.map((row) => row.createdById));
  return rows.map((row) => ({
    id: row.id,
    sequence: row.sequence,
    number: row.number,
    deliveryDate: row.deliveryDate,
    notes: row.notes,
    lines: readDeliveryNoteLines(row.lines),
    itemCount: row.itemCount,
    createdAt: row.createdAt,
    createdByName: row.createdById ? names.get(row.createdById) || null : null,
  }));
}

// The register: every delivery note the company has issued, newest first. Search matches the note number, the job number and
// (for people allowed to see customers) the customer's name; from / to limit the delivery date.
export async function listDeliveryNoteRegister(ctx: RequestContext, raw: unknown) {
  const companyId = requireJobsRead(ctx);
  requireDeliveryRegisterBuild(ctx);
  const query = deliveryNotesListQuery.parse(raw);
  const canSeeCustomers = ctx.tenantPermissions.has("CUSTOMERS_VIEW");
  const contains = query.q ? { contains: query.q, mode: "insensitive" as const } : null;
  const where: Prisma.JobDeliveryNoteWhereInput = {
    companyId,
    ...(query.from || query.to ? { deliveryDate: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {}),
    ...(contains
      ? {
          OR: [
            { number: contains },
            { job: { is: { jobNumber: contains } } },
            ...(canSeeCustomers ? [{ job: { is: { customer: { is: { OR: [{ name: contains }, { tradingName: contains }] } } } } }] : []),
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.jobDeliveryNote.count({ where }),
    prisma.jobDeliveryNote.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: { job: { select: { id: true, jobNumber: true, draftNumber: true, customer: { select: { name: true, tradingName: true } } } } },
    }),
  ]);
  const names = await actorNames(rows.map((row) => row.createdById));
  const items = rows.map((row) => {
    const lines = readDeliveryNoteLines(row.lines);
    return {
      id: row.id,
      number: row.number,
      deliveryDate: row.deliveryDate,
      createdAt: row.createdAt,
      createdByName: row.createdById ? names.get(row.createdById) || null : null,
      jobId: row.job.id,
      jobNumber: row.job.jobNumber || row.job.draftNumber,
      customerName: canSeeCustomers ? row.job.customer?.name ?? null : null,
      itemCount: row.itemCount,
      lineCount: lines.length,
      summary: lines.map((line) => line.description).filter(Boolean).join("  |  ").slice(0, 200),
    };
  });
  return { items, total, page: query.page, pageSize: query.pageSize };
}


// ----------------------------------------------------------------------------
// 2026-10-29, "link parts, specs, photos etc" to an item. Moves one existing record to an item of the job, or back to the whole
// job. The same call serves every kind of record so the screens share one picker. Any build now (2026-11-25); a job without items has nothing to link to.
// ----------------------------------------------------------------------------
export async function setJobRecordItem(ctx: RequestContext, jobId: string, raw: unknown) {
  const companyId = requireJobs(ctx, "JOBS_EDIT");
  const input = itemLinkInput.parse(raw);
  const job = await prisma.job.findFirst({ where: { id: jobId, companyId }, select: { id: true, jobNumber: true, draftNumber: true } });
  if (!job) notFound();
  const item = await resolveJobItem(prisma, companyId, jobId, input.itemId);

  let label: string;
  let before: string | null;
  if (input.kind === "part") {
    requireModule(ctx, "JOB_PARTS", "WRITE");
    const line = await getPartLineScoped(companyId, jobId, input.recordId);
    label = `Part ${line.partNumber}`;
    before = line.itemId;
  } else if (input.kind === "outwork") {
    requireModule(ctx, "OUTWORK", "WRITE");
    const row = await getOutworkItemScoped(companyId, jobId, input.recordId);
    label = `Outwork "${row.description}"`;
    before = row.itemId;
  } else if (input.kind === "attachment") {
    const file = await getJobAttachmentScoped(ctx, companyId, jobId, input.recordId);
    label = `${file.isPhoto ? "Photo" : "File"} ${file.fileName}`;
    before = file.itemId;
  } else {
    requireModule(ctx, "SPECIFICATIONS", "WRITE");
    const report = await prisma.jobDimensionReport.findFirst({ where: { id: input.recordId, companyId, jobId }, select: { id: true, drawingNumber: true, component: true, itemId: true } });
    if (!report) notFound();
    label = `Specification report${report.drawingNumber || report.component ? ` ${report.drawingNumber || report.component}` : ""}`;
    before = report.itemId;
  }
  if ((before ?? null) === (item?.id ?? null)) return { ok: true, itemId: item?.id ?? null };

  const jobLabel = job.jobNumber ?? job.draftNumber;
  await prisma.$transaction(async (tx) => {
    if (input.kind === "part") await tx.jobPartLine.update({ where: { id: input.recordId }, data: { itemId: item?.id ?? null, updatedById: ctx.userId } });
    else if (input.kind === "outwork") await tx.outworkItem.update({ where: { id: input.recordId }, data: { itemId: item?.id ?? null, updatedById: ctx.userId } });
    else if (input.kind === "attachment") await tx.jobAttachment.update({ where: { id: input.recordId }, data: { itemId: item?.id ?? null } });
    else await tx.jobDimensionReport.update({ where: { id: input.recordId }, data: { itemId: item?.id ?? null, updatedById: ctx.userId } });
    await addActivity(tx, ctx, jobId, "ITEM_UPDATED", `${label} ${item ? `linked to item ${itemTag(jobLabel, item.sequence)}` : "moved to the whole job"}.`, { kind: input.kind, recordId: input.recordId, itemId: item?.id ?? null, previousItemId: before });
  });
  await recordAudit(ctx, { source: "UI", module: "JOBS_WIP", entityType: "JobItemLink", entityId: input.recordId, action: "UPDATE", afterData: { jobId, kind: input.kind, itemId: item?.id ?? null } });
  return { ok: true, itemId: item?.id ?? null };
}
