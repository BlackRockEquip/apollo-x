"use client";

import { useEffect, useRef, useState } from "react";
import { draftToPayload, rowToDraft, type ItemDraft, type ItemRow } from "./item-draft";

// 2026-12-08, user report: inside a multi job (e.g. BRE1178-2) typing the machine serial, plant number etc. on the Details tab was not
// kept. Those boxes belong to the whole job (they follow job 1), so on job 2 and later they now edit the open job's own record instead,
// and save as soon as you leave the box.
type Key = "machineMake" | "machineModel" | "machineSerial" | "plantNumber" | "machineHours" | "component" | "componentModel" | "componentSerial";

export function ItemMachineFields({ jobId, item, disabled, onSaved, onError }: {
  jobId: string;
  item: ItemRow;
  disabled?: boolean;
  onSaved: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [vals, setVals] = useState<ItemDraft>(() => rowToDraft(item));
  const saving = useRef(false);
  // The record changed underneath (another job opened, or a save came back): show what is stored unless a box is being typed in.
  useEffect(() => {
    if (saving.current) return;
    setVals((current) => (current.key === item.id && document.activeElement && (document.activeElement as HTMLElement).closest?.(".field-machine-rows") ? current : rowToDraft(item)));
  }, [item]);

  const keys: Key[] = ["machineMake", "machineModel", "machineSerial", "plantNumber", "machineHours", "component", "componentModel", "componentSerial"];
  async function commit() {
    const stored = rowToDraft(item);
    if (keys.every((key) => vals[key].trim() === stored[key].trim())) return;
    saving.current = true;
    onError("");
    try {
      const response = await fetch(`/api/v1/jobs/${jobId}/items?itemId=${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draftToPayload({ ...stored, ...Object.fromEntries(keys.map((key) => [key, vals[key]])) } as ItemDraft)),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message || "Unable to save the machine details.");
      await onSaved();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Unable to save the machine details.");
    } finally {
      saving.current = false;
    }
  }

  const set = (key: Key) => (event: { target: { value: string } }) => setVals((current) => ({ ...current, [key]: event.target.value }));
  const box = (key: Key, label: string, type?: string) => (
    <label><span>{label}</span><input disabled={disabled} type={type} {...(type === "number" ? { min: "0", step: "0.01" } : {})} value={vals[key]} onChange={set(key)} onBlur={() => void commit()} /></label>
  );
  return (
    <div className="field-machine-rows">
      <div className="field-machine-row field-machine-row-5">
        {box("machineMake", "Machine make")}
        {box("machineModel", "Machine model")}
        {box("machineSerial", "Machine serial")}
        {box("plantNumber", "Plant number")}
        {box("machineHours", "Machine hours", "number")}
      </div>
      <div className="field-machine-row field-machine-row-3">
        {box("component", "Component")}
        {box("componentModel", "Component model")}
        {box("componentSerial", "Component serial")}
      </div>
    </div>
  );
}
