"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type Shot = { key: string; label: string; hint?: string | null; group?: string; done: boolean };

/**
 * Full-screen in-app camera. Live camera only: there is no way to pick a photo from the gallery.
 * After each photo it saves automatically and jumps to the next photo still needed.
 */
export function Camera({
  title,
  shots,
  startKey,
  upload,
  onClose,
}: {
  title: string;
  shots: Shot[];
  startKey?: string;
  upload: (shot: Shot, photo: Blob, capturedAt: string) => Promise<{ error?: string }>;
  onClose: (changed: boolean) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [done, setDone] = useState<Record<string, boolean>>(() => Object.fromEntries(shots.map((s) => [s.key, s.done])));
  const [current, setCurrent] = useState<string>(
    () => startKey ?? shots.find((s) => !s.done)?.key ?? shots[0]?.key,
  );
  const [camError, setCamError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [flash, setFlash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);

  const shot = shots.find((s) => s.key === current)!;
  const index = shots.findIndex((s) => s.key === current);
  const doneCount = Object.values(done).filter(Boolean).length;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } },
          audio: false,
        });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        setCamError(
          "The camera is blocked. Open your phone Settings → Safari/Chrome → Camera → Allow, then come back and try again.",
        );
      }
    })();
    document.body.style.overflow = "hidden";
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      document.body.style.overflow = "";
    };
  }, []);

  const close = useCallback(() => onClose(changed), [onClose, changed]);

  async function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || saving) return;
    const capturedAt = new Date().toISOString();
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    setFlash(true);
    setTimeout(() => setFlash(false), 150);
    if (navigator.vibrate) navigator.vibrate(40);
    const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    if (!blob) return setError("Could not take the photo. Try again.");

    setSaving(true);
    setError(null);
    const res = await upload(shot, blob, capturedAt);
    setSaving(false);
    if (res.error) return setError(res.error);

    const nextDone = { ...done, [shot.key]: true };
    setDone(nextDone);
    setChanged(true);
    // jump to the next photo still needed (after this one, then wrap around)
    const order = [...shots.slice(index + 1), ...shots.slice(0, index)];
    const next = order.find((s) => !nextDone[s.key]);
    if (next) setCurrent(next.key);
    else onClose(true);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-[max(env(safe-area-inset-top),1rem)]">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand">
            {title} · {doneCount} of {shots.length} done
          </p>
          <p className="text-2xl font-extrabold leading-tight">
            {shot.group ? `${shot.group}: ` : ""}
            {shot.label}
          </p>
          {shot.hint && <p className="mt-1 text-sm text-zinc-300">{shot.hint}</p>}
        </div>
        <button onClick={close} className="rounded-full bg-white/15 px-4 py-2 text-base font-bold">
          Done
        </button>
      </div>

      <div className="relative flex-1 overflow-hidden">
        {camError ? (
          <div className="flex h-full items-center justify-center p-8 text-center text-lg">{camError}</div>
        ) : (
          <video ref={videoRef} playsInline muted autoPlay className="h-full w-full object-cover" />
        )}
        {flash && <div className="absolute inset-0 bg-white/70" />}
        {saving && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-2xl font-bold">Saving…</div>
        )}
      </div>

      <div className="px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-3">
        {error && <p className="mb-3 rounded-lg bg-red-600 px-3 py-2 text-center font-semibold">{error}</p>}
        <div className="mb-4 flex justify-center gap-2">
          {shots.map((s) => (
            <button
              key={s.key}
              onClick={() => setCurrent(s.key)}
              aria-label={s.label}
              className={`h-3 w-8 rounded-full ${s.key === current ? "bg-brand" : done[s.key] ? "bg-emerald-500" : "bg-white/30"}`}
            />
          ))}
        </div>
        <div className="flex items-center justify-center">
          <button
            onClick={capture}
            disabled={saving || !!camError}
            aria-label="Take photo"
            className="h-20 w-20 rounded-full border-[6px] border-white bg-brand shadow-lg active:scale-95 disabled:opacity-40"
          />
        </div>
        <p className="mt-2 text-center text-sm text-zinc-400">
          {done[shot.key] ? "Already taken. Tap the button to retake it." : "Tap the orange button to take the photo"}
        </p>
      </div>
    </div>
  );
}

export async function postPhoto(fields: Record<string, string>, photo: Blob, capturedAt: string) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append("clientCapturedAt", capturedAt);
  fd.append("file", photo, "photo.jpg");
  try {
    const res = await fetch("/api/photos", { method: "POST", body: fd });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (json.error) return { error: json.error };
      if (res.status === 413) return { error: "Photo too large for the server. Try again." };
      return { error: `Upload failed (server error ${res.status}). Try again; if it keeps happening, tell the owner.` };
    }
    return {};
  } catch {
    return { error: "No internet connection. Move closer to the Wi-Fi and try again." };
  }
}
