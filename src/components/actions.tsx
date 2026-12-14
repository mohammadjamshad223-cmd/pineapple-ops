"use client";
import { useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/rpc";

export function ErrorText({ error }: { error?: string | null }) {
  if (!error) return null;
  return <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>;
}

/** A button that runs a server action, shows a spinner while it runs and the error if it fails. */
export function ActionButton({
  action,
  children,
  className = "btn btn-primary",
  confirm,
  disabled,
}: {
  action: () => Promise<ActionResult | void>;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
  disabled?: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="contents">
      <button
        type="button"
        className={className}
        disabled={pending || disabled}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setError(null);
          start(async () => {
            const res = await action();
            if (res && !res.ok) setError(res.error);
          });
        }}
      >
        {pending ? "…" : children}
      </button>
      <ErrorText error={error} />
    </div>
  );
}

/** A form that posts to a server action and shows its error. */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  onSuccess,
}: {
  action: (fd: FormData) => Promise<ActionResult | void>;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  onSuccess?: () => void;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setError(null);
        start(async () => {
          const res = await action(fd);
          if (res && !res.ok) setError(res.error);
          else {
            if (resetOnSuccess) ref.current?.reset();
            onSuccess?.();
          }
        });
      }}
    >
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
      <ErrorText error={error} />
    </form>
  );
}

/** Button that opens a small panel asking for a reason, then runs the action. */
export function ReasonButton({
  action,
  label,
  prompt,
  className = "btn btn-ghost",
  submitLabel = "Confirm",
  danger = false,
}: {
  action: (fd: FormData) => Promise<ActionResult | void>;
  label: React.ReactNode;
  prompt: string;
  className?: string;
  submitLabel?: string;
  danger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <ActionForm action={action} onSuccess={() => setOpen(false)} className="card space-y-3">
      <label className="block text-sm font-semibold">{prompt}</label>
      <input name="reason" required className="input" autoFocus />
      <div className="flex gap-2">
        <button className={danger ? "btn btn-danger flex-1" : "btn btn-primary flex-1"}>{submitLabel}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </ActionForm>
  );
}
