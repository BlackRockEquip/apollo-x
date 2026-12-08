"use client";

import { useState, type CSSProperties } from "react";
import type { ItemRow } from "./item-draft";

// 2026-12-08, user request: each inside job (BRE1178-1, -2 ...) can have its own quote, sales order, invoice, payment, purchase order and
// transport. A box left empty on an inside job follows the job's own value (which is job 1's) and is shown in grey; typing in it gives
// this job its own value, and clearing it goes back to following. Job 1 itself keeps editing the job's values directly.
const TEXT_KEYS = ["quoteNumber", "salesOrderNumber", "invoiceNumber", "purchaseOrderNumber"] as const;
const DATE_KEYS = ["quoteDate", "salesOrderDate", "invoiceDate", "paymentDateReceived", "purchaseOrderDate", "deliveryDate"] as const;
const SELECT_KEYS = ["purchaseOrderStatus", "receivingTransport", "deliveryType"] as const;
type Key = (typeof TEXT_KEYS)[number] | (typeof DATE_KEYS)[number] | (typeof SELECT_KEYS)[number] | "paymentNotApplicable";

const GREY: CSSProperties = { color: "#98a2b3" };
const label = (value: string) => value.replaceAll("_", " ");

export function ItemCommercialFields({ jobId, item, inherited, firstTag, showTransport, deliveryTypes, purchaseOrderStatuses, disabled, onSaved, onError }: {
  jobId: string;
  item: ItemRow;
  /** The job's own values (the form), as the boxes show them: dates as yyyy-mm-dd, paymentNotApplicable as "true" / "". */
  inherited: Record<string, string>;
  firstTag: string;
  showTransport: boolean;
  deliveryTypes: string[];
  purchaseOrderStatuses: string[];
  disabled?: boolean;
  onSaved: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [edits, setEdits] = useState<Partial<Record<Key, string>>>({});
  const [busy, setBusy] = useState(false);

  const row = item as unknown as Record<string, string | boolean | null | undefined>;
  // What this job has of its own, as the boxes show it; null = nothing, it follows the job.
  function own(key: Key): string | null {
    const value = row[key];
    if (value === null || value === undefined) return null;
    if (typeof value === "boolean") return value ? "true" : "false";
    return (DATE_KEYS as readonly string[]).includes(key) ? String(value).slice(0, 10) : String(value);
  }
  const inheritedValue = (key: Key) => (key === "paymentNotApplicable" ? (inherited[key] === "true" ? "true" : "false") : inherited[key] ?? "");
  const shown = (key: Key) => (key in edits ? edits[key] ?? "" : own(key) ?? inheritedValue(key));
  const follows = (key: Key) => !(key in edits) && own(key) === null;
  const style = (key: Key): CSSProperties | undefined => (follows(key) ? GREY : undefined);

  async function save(next: Partial<Record<Key, string>>) {
    const payload: Record<string, string | boolean | null> = {};
    for (const [key, raw] of Object.entries(next) as Array<[Key, string]>) {
      const value = raw.trim();
      if (value === (own(key) ?? inheritedValue(key))) continue;
      payload[key] = key === "paymentNotApplicable" ? value === "true" : value === "" ? null : value;
    }
    if (Object.keys(payload).length === 0) { setEdits({}); return; }
    setBusy(true);
    onError("");
    try {
      const response = await fetch(`/api/v1/jobs/${jobId}/items?itemId=${item.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message || "Unable to save the commercial details.");
      await onSaved();
      setEdits({});
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to save the commercial details.");
    } finally {
      setBusy(false);
    }
  }

  const type = (key: (typeof TEXT_KEYS)[number], text: string) => (
    <label><span>{text}</span><input disabled={disabled} style={style(key)} value={shown(key)} onChange={(e) => setEdits({ ...edits, [key]: e.target.value })} onBlur={() => void save(edits)} /></label>
  );
  const date = (key: (typeof DATE_KEYS)[number], text: string, off = false) => (
    <input aria-label={text} type="date" disabled={disabled || off} style={style(key)} value={shown(key)} onChange={(e) => setEdits({ ...edits, [key]: e.target.value })} onBlur={() => void save(edits)} />
  );
  const dateField = (key: (typeof DATE_KEYS)[number], text: string) => <label><span>{text}</span>{date(key, text)}</label>;
  const pick = (key: (typeof SELECT_KEYS)[number], text: string, values: string[], blank: boolean) => (
    <label>
      <span>{text}</span>
      <select disabled={disabled || busy} style={style(key)} value={shown(key)} onChange={(e) => { const next = { ...edits, [key]: e.target.value }; setEdits(next); void save(next); }}>
        {blank && <option value="">—</option>}
        {values.map((value) => <option key={value} value={value}>{label(value)}</option>)}
      </select>
    </label>
  );
  const notApplicable = shown("paymentNotApplicable") === "true";

  return (
    <div className="drawer-fields commercial-fields">
      {type("quoteNumber", "Quote number")}
      {dateField("quoteDate", "Quote date")}
      {type("salesOrderNumber", "Sales order number")}
      {dateField("salesOrderDate", "Sales order date")}

      {type("invoiceNumber", "Invoice number")}
      {dateField("invoiceDate", "Invoice date")}
      <label>
        <span>Payment date received</span>
        <div className="field-with-check">
          {date("paymentDateReceived", "Payment date received", notApplicable)}
          <label className="inline-check">
            <input type="checkbox" disabled={disabled || busy} checked={notApplicable} onChange={(e) => { const next = { ...edits, paymentNotApplicable: e.target.checked ? "true" : "false" }; setEdits(next); void save(next); }} />
            <span>N/A</span>
          </label>
        </div>
      </label>
      <span className="row-break" aria-hidden="true" />

      {type("purchaseOrderNumber", "Purchase order number")}
      {dateField("purchaseOrderDate", "Purchase order date")}
      {pick("purchaseOrderStatus", "Purchase order status", purchaseOrderStatuses, false)}
      {showTransport && (
        <>
          <span className="row-break" aria-hidden="true" />
          {pick("receivingTransport", "Receiving transport", deliveryTypes, true)}
          {pick("deliveryType", "Delivery type", deliveryTypes, true)}
          {dateField("deliveryDate", "Delivery date")}
        </>
      )}
      <p className="muted small-line" style={{ gridColumn: "1 / -1", margin: 0 }}>Grey boxes follow {firstTag}. Type in one to give this job its own; clear it to follow {firstTag} again.</p>
    </div>
  );
}
