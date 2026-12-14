"use client";
import { useState } from "react";
import { ActionForm, ActionButton } from "@/components/actions";
import { createApiKey, revokeApiKey } from "@/app/actions/admin";
import { dateTime } from "@/lib/format";
import { ClipboardDocumentIcon, CheckIcon, KeyIcon } from "@heroicons/react/24/outline";

export type KeyRow = {
  id: string;
  label: string;
  prefix: string;
  include_wages: boolean;
  can_write: boolean;
  created_at: string;
  revoked_at: string | null;
  last_used: string | null;
};

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="press flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-bold text-white"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <CheckIcon className="size-4" /> : <ClipboardDocumentIcon className="size-4" />}
      {done ? "Copied" : label}
    </button>
  );
}

function grokPrompt(origin: string, key: string) {
  return `Every day at 8:30 PM Central time, open this link and read it:
${origin}/api/v1/summary?format=text&key=${key}

Then send me a short end-of-day report for Pineapple Autospa: sales vs last week, cars, upsells, Google reviews, loyalty cards, labor %, inventory used and anything running low, and every open flag with its severity. Point out anything that looks like cheating or a missed step first. Keep it under 15 lines.`;
}

export function KeyManager({ keys, origin, tz }: { keys: KeyRow[]; origin: string; tz: string }) {
  const [newKey, setNewKey] = useState<string | null>(null);
  const [open, setOpen] = useState(keys.length === 0);

  return (
    <>
      {newKey && (
        <div className="card space-y-3 ring-2 ring-brand">
          <h2 className="h2">Your new key</h2>
          <p className="text-sm text-zinc-600">
            Copy it now. For safety it is <b>shown only once</b>. If you lose it, turn it off and make a new one.
          </p>
          <div className="flex items-center gap-2 rounded-xl bg-zinc-100 p-2">
            <code className="min-w-0 flex-1 break-all text-xs">{newKey}</code>
            <Copy text={newKey} />
          </div>
          <div>
            <p className="mb-1 text-sm font-semibold">Set up Grok&apos;s 8:30 PM report</p>
            <p className="mb-2 text-xs text-zinc-500">
              In Grok, open Tasks → New task, set it to daily at 8:30 PM, and paste this:
            </p>
            <div className="flex items-start gap-2 rounded-xl bg-zinc-100 p-2">
              <pre className="min-w-0 flex-1 whitespace-pre-wrap break-all text-xs">{grokPrompt(origin, newKey)}</pre>
              <Copy text={grokPrompt(origin, newKey)} />
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-zinc-100 p-2">
            <code className="min-w-0 flex-1 break-all text-xs">{`${origin}/api/v1/summary?format=text&key=${newKey}`}</code>
            <a
              href={`/api/v1/summary?format=text&key=${encodeURIComponent(newKey)}`}
              target="_blank"
              rel="noreferrer"
              className="press shrink-0 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold ring-1 ring-black/10"
            >
              Test
            </a>
          </div>
          <button type="button" className="btn btn-ghost w-full" onClick={() => setNewKey(null)}>
            I saved it
          </button>
        </div>
      )}

      {open ? (
        <ActionForm
          action={async (fd) => {
            const res = await createApiKey(fd);
            if (res.ok && res.data) {
              setNewKey(res.data.key);
              setOpen(false);
            }
            return res;
          }}
          className="card space-y-3"
        >
          <h2 className="h2">New key</h2>
          <div>
            <label className="label">Name</label>
            <input name="label" defaultValue="Grok" required className="input" />
          </div>
          <label className="flex items-start gap-3 rounded-xl bg-zinc-50 p-3 ring-1 ring-black/5">
            <input type="checkbox" name="can_write" defaultChecked className="mt-0.5 size-5 accent-brand" />
            <span className="text-sm">
              <b>Can mark flags reviewed and comment on them</b>
              <span className="block text-zinc-500">It can never change cars, photos, prices or clock times.</span>
            </span>
          </label>
          <label className="flex items-start gap-3 rounded-xl bg-zinc-50 p-3 ring-1 ring-black/5">
            <input type="checkbox" name="include_wages" className="mt-0.5 size-5 accent-brand" />
            <span className="text-sm">
              <b>Can see wages</b>
              <span className="block text-zinc-500">Pay rates, pay per person and labor cost in dollars. Off = hours and labor % only.</span>
            </span>
          </label>
          <button className="btn btn-dark w-full">Create key</button>
        </ActionForm>
      ) : (
        !newKey && (
          <button type="button" className="btn btn-primary w-full" onClick={() => setOpen(true)}>
            + New API key
          </button>
        )
      )}

      <div className="card">
        <h2 className="h2 mb-1">Keys</h2>
        {keys.length === 0 && <p className="text-sm text-zinc-500">No keys yet.</p>}
        <ul className="divide-y divide-zinc-100">
          {keys.map((k) => (
            <li key={k.id} className={`flex items-center gap-3 py-3 ${k.revoked_at ? "opacity-50" : ""}`}>
              <span className="flex size-10 items-center justify-center rounded-xl bg-zinc-100">
                <KeyIcon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{k.label}</span>
                <span className="block text-xs text-zinc-500">
                  {k.prefix}… · {k.can_write ? "can review flags" : "read only"} · {k.include_wages ? "sees wages" : "no wages"}
                </span>
                <span className="block text-xs text-zinc-500">
                  {k.revoked_at
                    ? `Turned off ${dateTime(k.revoked_at, tz)}`
                    : k.last_used
                      ? `Last used ${dateTime(k.last_used, tz)}`
                      : "Never used"}
                </span>
              </span>
              {!k.revoked_at && (
                <ActionButton
                  action={() => revokeApiKey(k.id)}
                  confirm={`Turn off "${k.label}"? Anything using it stops working right away.`}
                  className="btn btn-ghost text-sm text-red-700"
                >
                  Turn off
                </ActionButton>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-zinc-500">
          For developers: the API description is at <code>{origin}/api/v1/openapi.json</code>.
        </p>
      </div>
    </>
  );
}
