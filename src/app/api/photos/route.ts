import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { processPhoto, uploadPhoto, removePhotos } from "@/lib/photos";
import { cleanError } from "@/lib/rpc";

export const runtime = "nodejs";

/**
 * Receives a photo taken with the in-app camera.
 *   kind=ticket:    ticketId, phase (before|after), slotId
 *   kind=checklist: itemId
 * The SERVER time of arrival is what gets recorded. The phone's clock is stored for comparison only.
 */
export async function POST(req: Request) {
  try {
    return await handle(req);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("photo upload failed:", message);
    return NextResponse.json({ error: `Photo not saved: ${message}` }, { status: 500 });
  }
}

async function handle(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof Blob) || file.size === 0) return NextResponse.json({ error: "No photo received" }, { status: 400 });
  if (file.size > 8 * 1024 * 1024) return NextResponse.json({ error: "Photo too large" }, { status: 413 });
  const kind = String(form.get("kind"));
  const clientCapturedAt = String(form.get("clientCapturedAt") || "") || null;

  let photo;
  try {
    photo = await processPhoto(Buffer.from(await file.arrayBuffer()));
  } catch {
    return NextResponse.json({ error: "That photo could not be read. Try again." }, { status: 400 });
  }
  const stamp = Date.now();

  if (kind === "ticket") {
    const ticketId = String(form.get("ticketId"));
    const phase = String(form.get("phase"));
    const slotId = String(form.get("slotId"));
    if (!["before", "after"].includes(phase)) return NextResponse.json({ error: "Bad phase" }, { status: 400 });

    // RLS: only returns the ticket if this user may see it.
    const { data: t } = await supabase
      .from("car_tickets")
      .select("id, ticket_no, business_date, location:locations(code)")
      .eq("id", ticketId)
      .maybeSingle();
    const { data: slot } = await supabase.from("photo_slots").select("code").eq("id", slotId).maybeSingle();
    if (!t || !slot) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    const loc = (t.location as unknown as { code: string }).code;
    const path = `${loc}/${t.business_date}/${String(t.ticket_no).padStart(3, "0")}-${t.id}/${phase}/${slot.code}-${stamp}.jpg`;

    await uploadPhoto(path, photo.bytes);
    const { data, error } = await supabase.rpc("record_ticket_photo", {
      p_ticket: ticketId,
      p_phase: phase,
      p_slot: slotId,
      p_photo: {
        path,
        bytes: photo.size,
        width: photo.width,
        height: photo.height,
        sha256: photo.sha256,
        dhash: photo.dhash,
        client_captured_at: clientCapturedAt,
      },
    });
    if (error) {
      await removePhotos([path]);
      return NextResponse.json({ error: cleanError(error.message) }, { status: 400 });
    }
    revalidatePath(`/tickets/${ticketId}`);
    return NextResponse.json({ ok: true, ...data });
  }

  if (kind === "checklist") {
    const itemId = String(form.get("itemId"));
    const { data: item } = await supabase
      .from("checklist_items_v")
      .select("id, run_id, ticket_id, business_date, location_id")
      .eq("id", itemId)
      .maybeSingle();
    if (!item) return NextResponse.json({ error: "Checklist item not found" }, { status: 404 });
    const { data: l } = await supabase.from("locations").select("code").eq("id", item.location_id).single();
    const loc = l?.code ?? "unknown";
    const path = `${loc}/${item.business_date}/checklists/${item.id}-${stamp}.jpg`;
    await uploadPhoto(path, photo.bytes);
    const { error } = await supabase.rpc("complete_checklist_item", {
      p_item: itemId,
      p_value: String(form.get("value") || "") || null,
      p_photo: { path, sha256: photo.sha256, dhash: photo.dhash, client_captured_at: clientCapturedAt },
    });
    if (error) {
      await removePhotos([path]);
      return NextResponse.json({ error: cleanError(error.message) }, { status: 400 });
    }
    revalidatePath(`/checklists/${item.run_id}`);
    if (item.ticket_id) revalidatePath(`/tickets/${item.ticket_id}`);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown photo type" }, { status: 400 });
}
