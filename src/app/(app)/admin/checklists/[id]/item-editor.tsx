"use client";
import { useState } from "react";
import { ActionForm } from "@/components/actions";
import { saveTemplateItem } from "@/app/actions/admin";

type Item = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const STAGE: Record<string, string> = { package: "Package step", service: "Work step", closing: "Finish step" };

function dueText(i: Item) {
  if (i.due_anchor === "fixed") return `Due ${String(i.due_time).slice(0, 5)}`;
  if (i.due_anchor === "open") return `Due ${i.due_offset_min} min after opening`;
  if (i.due_anchor === "close") return `Due ${i.due_offset_min} min after closing time`;
  return i.ticket_stage ? STAGE[i.ticket_stage] : "";
}

export function ItemEditor({ templateId, kind, item }: { templateId: string; kind: string; item?: Item }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(item?.item_type ?? "check");
  const [anchor, setAnchor] = useState(item?.due_anchor ?? "open");
  const isTicket = kind === "ticket";

  if (!open)
    return item ? (
      <button onClick={() => setOpen(true)} className={`card flex w-full items-center justify-between text-left ${item.active ? "" : "opacity-50"}`}>
        <span>
          <span className="font-semibold">{item.label}</span>
          <span className="block text-xs text-zinc-500">
            {dueText(item)}
            {item.photo_required ? " · 📷 photo" : ""}
            {item.item_type === "choice" ? " · choice" : ""}
            {item.item_type === "upsell_pitch" ? " · upsell pitch" : ""}
            {!item.active ? " · OFF" : ""}
          </span>
        </span>
        <span className="text-sm underline">Edit</span>
      </button>
    ) : (
      <button className="btn btn-primary w-full" onClick={() => setOpen(true)}>
        + Add item
      </button>
    );

  return (
    <ActionForm action={saveTemplateItem.bind(null, templateId)} onSuccess={() => setOpen(false)} className="card space-y-3">
      {item && <input type="hidden" name="id" value={item.id} />}
      <input type="hidden" name="active_present" value="1" />
      <div>
        <label className="label">What needs to be done</label>
        <input name="label" required defaultValue={item?.label} className="input" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Type</label>
          <select name="item_type" value={type} onChange={(e) => setType(e.target.value)} className="input">
            <option value="check">Check off</option>
            <option value="choice">Pick an answer</option>
            {isTicket && <option value="upsell_pitch">Upsell pitch</option>}
          </select>
        </div>
        <label className="flex items-center gap-2 pt-6 font-semibold">
          <input type="checkbox" name="photo_required" defaultChecked={item?.photo_required} className="h-6 w-6 accent-brand" /> Photo required
        </label>
      </div>
      {type === "choice" && (
        <div>
          <label className="label">Answers (one per line)</label>
          <textarea name="options" rows={3} defaultValue={(item?.options ?? []).join("\n")} className="input py-2" />
        </div>
      )}
      {isTicket ? (
        <div>
          <label className="label">Which step</label>
          <select name="ticket_stage" defaultValue={item?.ticket_stage ?? "service"} className="input">
            <option value="package">Package step</option>
            <option value="service">Work step (quality checklist)</option>
            <option value="closing">Finish step (with customer)</option>
          </select>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">Due</label>
            <select name="due_anchor" value={anchor} onChange={(e) => setAnchor(e.target.value)} className="input">
              <option value="open">Minutes after opening</option>
              <option value="close">Minutes after closing</option>
              <option value="fixed">At a set time</option>
            </select>
          </div>
          {anchor === "fixed" ? (
            <div>
              <label className="label">Time</label>
              <input type="time" name="due_time" required defaultValue={item?.due_time?.slice(0, 5) ?? "13:30"} className="input" />
            </div>
          ) : (
            <div>
              <label className="label">Minutes</label>
              <input type="number" name="due_offset_min" defaultValue={item?.due_offset_min ?? 15} className="input" />
            </div>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Order</label>
          <input name="sort" type="number" defaultValue={item?.sort ?? 50} className="input" />
        </div>
        <label className="flex items-center gap-2 pt-6 font-semibold">
          <input type="checkbox" name="active" defaultChecked={item ? item.active : true} className="h-6 w-6 accent-brand" /> On
        </label>
      </div>
      <div className="flex gap-2">
        <button className="btn btn-dark flex-1">Save</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </ActionForm>
  );
}
