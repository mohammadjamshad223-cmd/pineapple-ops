/**
 * Database rule tests. They run against a Supabase stack (local by default) that was
 * seeded with `npm run seed`. They prove the anti-cheat rules hold even if someone
 * bypasses the app and calls the database API directly with the MOD's login.
 *
 *   npx supabase start && npm run seed && npm test
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import fs from "node:fs";

for (const f of [".env.local", ".env"]) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
if (!/127\.0\.0\.1|localhost/.test(URL) && process.env.ALLOW_REMOTE_TESTS !== "yes") {
  throw new Error("Refusing to run tests against a non-local database. These tests create test tickets and employees.");
}
const DB = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

async function signIn(email: string, password: string) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}

let mod: SupabaseClient;
let owner: SupabaseClient;
let db: pg.Client;
let loc: string;
let employee: string;
const pkg: Record<string, string> = {};
let slots: string[] = [];

async function ok<T>(p: PromiseLike<{ data: T; error: unknown }>) {
  const { data, error } = await p;
  if (error) throw new Error(JSON.stringify(error));
  return data;
}

beforeAll(async () => {
  mod = await signIn(process.env.MOD_EMAIL!, process.env.MOD_PASSWORD!);
  owner = await signIn(process.env.OWNER_EMAIL!, process.env.OWNER_PASSWORD!);
  db = new pg.Client({ connectionString: DB });
  await db.connect();
  loc = (await db.query("select id from locations where code = 'shepherd'")).rows[0].id;
  // make sure the day is open and an employee is clocked in
  await db.query("update location_days set is_closed = false where location_id = $1", [loc]);
  employee = await ok(owner.rpc("save_employee", {
    p_location: loc, p_id: null, p_full_name: `Rule Test ${Date.now()}`, p_phone: null,
    p_hire_date: null, p_active: true, p_hourly_rate: 15,
  })) as string;
  await ok(mod.rpc("clock_in", { p_employee: employee }));
  for (const r of (await db.query("select id, code from catalog_items where location_id = $1", [loc])).rows) pkg[r.code] = r.id;
  slots = (await db.query("select id from photo_slots where location_id = $1 and active order by sort", [loc])).rows.map((r) => r.id);
});

async function newTicket(opts: Partial<{ cls: string; heavy: boolean; member: string | null }> = {}) {
  return (await ok(mod.rpc("open_ticket", {
    p_location: loc, p_vehicle_class: opts.cls ?? "sedan", p_heavy: opts.heavy ?? false,
    p_make: "Toyota", p_model: "Camry", p_color: "Black", p_plate: null,
    p_customer_name: "Test", p_customer_phone: null, p_member_id: opts.member ?? null,
  }))) as string;
}

async function photos(ticket: string, phase: "before" | "after") {
  for (const s of slots) {
    await ok(mod.rpc("record_ticket_photo", {
      p_ticket: ticket, p_phase: phase, p_slot: s,
      p_photo: { path: `test/${ticket}/${phase}/${s}.jpg`, client_captured_at: "2001-01-01T00:00:00Z" },
    }));
  }
}

async function items(ticket: string, stage: string) {
  const r = await db.query("select id, item_type, options from checklist_run_items where ticket_id = $1 and ticket_stage = $2 and removed_at is null and completed_at is null", [ticket, stage]);
  return r.rows;
}

describe("MOD cannot go around the app", () => {
  it("cannot insert or update tables directly", async () => {
    const ins = await mod.from("car_tickets").insert({ location_id: loc, business_date: "2026-01-01", ticket_no: 999, vehicle_class: "sedan", make: "x", model: "y", color: "z" });
    expect(ins.error).not.toBeNull();
    const upd = await mod.from("time_entries").update({ clock_in_at: "2020-01-01T00:00:00Z" }).eq("employee_id", employee).select();
    expect(upd.error !== null || (upd.data ?? []).length === 0).toBe(true);
    const row = (await db.query("select clock_in_at from time_entries where employee_id = $1", [employee])).rows[0];
    expect(new Date(row.clock_in_at).getFullYear()).toBeGreaterThan(2025);
  });

  it("cannot see wages", async () => {
    const { data } = await mod.from("employee_pay_rates").select("*");
    expect(data ?? []).toHaveLength(0);
    const { data: o } = await owner.from("employee_pay_rates").select("*").eq("employee_id", employee);
    expect(o?.length).toBe(1);
  });

  it("cannot change pay, menu, or clock times", async () => {
    const r1 = await mod.rpc("save_employee", { p_location: loc, p_id: employee, p_full_name: "x", p_phone: null, p_hire_date: null, p_active: true, p_hourly_rate: 99 });
    expect(r1.error?.message).toMatch(/permission/i);
    const entry = (await db.query("select id from time_entries where employee_id = $1", [employee])).rows[0].id;
    const r2 = await mod.rpc("edit_time_entry", { p_id: entry, p_clock_in_at: "2026-01-01T10:00:00Z", p_clock_out_at: null, p_reason: "x" });
    expect(r2.error?.message).toMatch(/permission/i);
    const r3 = await mod.rpc("save_catalog_item", { p_location: loc, p_id: pkg.starter, p_kind: "package", p_name: "Starter", p_description: null, p_sort: 1, p_active: true, p_heavy_surcharge: 0, p_member_discount_pct: 0, p_min_minutes: 1, p_prices: { sedan: 1 } });
    expect(r3.error?.message).toMatch(/permission/i);
  });

  it("cannot read the audit log", async () => {
    const { data } = await mod.from("audit_log").select("id").limit(1);
    expect(data ?? []).toHaveLength(0);
  });

  it("anonymous callers get nothing", async () => {
    const anon = createClient(URL, ANON, { auth: { persistSession: false } });
    const { data } = await anon.from("car_tickets").select("id").limit(1);
    expect(data ?? []).toHaveLength(0);
    const r = await anon.rpc("clock_in", { p_employee: employee });
    expect(r.error).not.toBeNull();
  });
});

describe("Ticket steps cannot be skipped", () => {
  it("needs every BEFORE photo, a package, a pitch, every checklist item, every AFTER photo", async () => {
    const t = await newTicket();
    expect((await mod.rpc("advance_ticket", { p_ticket: t })).error?.message).toMatch(/BEFORE photo/);
    // AFTER photos are refused during the BEFORE step
    const early = await mod.rpc("record_ticket_photo", { p_ticket: t, p_phase: "after", p_slot: slots[0], p_photo: { path: "x.jpg" } });
    expect(early.error?.message).toMatch(/not allowed now/);
    await photos(t, "before");
    await ok(mod.rpc("advance_ticket", { p_ticket: t }));
    expect((await mod.rpc("advance_ticket", { p_ticket: t })).error?.message).toMatch(/package/i);
    await ok(mod.rpc("set_ticket_package", { p_ticket: t, p_package: pkg.starter, p_is_upsell: false }));
    expect((await mod.rpc("advance_ticket", { p_ticket: t })).error?.message).toMatch(/upsell/i);
    await ok(mod.rpc("record_upsell_pitch", { p_ticket: t, p_item: pkg.tire_shine, p_accepted: true }));
    await ok(mod.rpc("advance_ticket", { p_ticket: t }));
    expect((await mod.rpc("advance_ticket", { p_ticket: t })).error?.message).toMatch(/not checked/);
    for (const i of await items(t, "service")) await ok(mod.rpc("complete_checklist_item", { p_item: i.id }));
    await ok(mod.rpc("advance_ticket", { p_ticket: t }));
    expect((await mod.rpc("advance_ticket", { p_ticket: t })).error?.message).toMatch(/AFTER photo/);
    await photos(t, "after");
    await ok(mod.rpc("advance_ticket", { p_ticket: t }));
    expect((await mod.rpc("close_ticket", { p_ticket: t, p_payment: "cash" })).error?.message).toMatch(/closing item/);
    for (const i of await items(t, "closing")) {
      await ok(mod.rpc("complete_checklist_item", { p_item: i.id, p_value: i.item_type === "choice" ? i.options[0] : null }));
    }
    expect((await mod.rpc("close_ticket", { p_ticket: t, p_payment: "none" })).error?.message).toMatch(/Cash or Card/);
    await ok(mod.rpc("close_ticket", { p_ticket: t, p_payment: "card" }));

    const row = (await db.query("select * from car_tickets where id = $1", [t])).rows[0];
    expect(row.status).toBe("closed");
    expect(Number(row.total)).toBeCloseTo(34.99 + 4.99, 2);
    expect(row.duration_seconds).toBeGreaterThanOrEqual(0);
    // crew was captured at open and close
    const crew = (await db.query("select event from ticket_crew where ticket_id = $1 and employee_id = $2", [t, employee])).rows.map((r) => r.event).sort();
    expect(crew).toEqual(["close", "open"]);
    // the phone's clock (2001) was stored only for reference; the server time is what counts
    const p = (await db.query("select received_at, client_captured_at from ticket_photos where ticket_id = $1 limit 1", [t])).rows[0];
    expect(new Date(p.client_captured_at).getFullYear()).toBe(2001);
    expect(Math.abs(Date.now() - new Date(p.received_at).getTime())).toBeLessThan(120000);
    // the upsell was recorded
    const pitch = (await db.query("select accepted from ticket_upsell_pitches where ticket_id = $1", [t])).rows;
    expect(pitch).toEqual([{ accepted: true }]);
  });

  it("checklist items can't be checked twice or rewritten", async () => {
    const t = await newTicket();
    await photos(t, "before");
    await ok(mod.rpc("advance_ticket", { p_ticket: t }));
    await ok(mod.rpc("set_ticket_package", { p_ticket: t, p_package: pkg.starter }));
    await ok(mod.rpc("record_no_pitch", { p_ticket: t, p_reason: "Customer in a hurry" }));
    await ok(mod.rpc("advance_ticket", { p_ticket: t }));
    const [first] = await items(t, "service");
    await ok(mod.rpc("complete_checklist_item", { p_item: first.id }));
    const again = await mod.rpc("complete_checklist_item", { p_item: first.id });
    expect(again.error?.message).toMatch(/Already/);
  });

  it("void needs a reason; only the owner can void a closed ticket", async () => {
    const t = await newTicket();
    expect((await mod.rpc("void_ticket", { p_ticket: t, p_reason: " " })).error?.message).toMatch(/reason/);
    await ok(mod.rpc("void_ticket", { p_ticket: t, p_reason: "Customer left" }));
    const row = (await db.query("select status, void_reason, void_from_status from car_tickets where id = $1", [t])).rows[0];
    expect(row).toMatchObject({ status: "void", void_reason: "Customer left", void_from_status: "before_photos" });
  });
});

describe("Pricing", () => {
  async function priced(opts: Parameters<typeof newTicket>[0], setup: (t: string) => Promise<void>) {
    const t = await newTicket(opts);
    await photos(t, "before");
    await ok(mod.rpc("advance_ticket", { p_ticket: t }));
    await setup(t);
    return (await db.query("select subtotal, discount_total, total from car_tickets where id = $1", [t])).rows[0];
  }

  it("truck + heavy surcharge", async () => {
    const r = await priced({ cls: "truck_large_suv", heavy: true }, async (t) => {
      await ok(mod.rpc("set_ticket_package", { p_ticket: t, p_package: pkg.deluxe }));
    });
    expect(Number(r.total)).toBeCloseTo(79.99 + 4.99, 2);
  });

  it("member: Starter free, add-ons 30% off", async () => {
    const m = (await ok(mod.rpc("save_member", { p_location: loc, p_id: null, p_full_name: "Test Member", p_phone: null, p_plate: "TST123", p_vehicle: null, p_tier: "sedan", p_active: true }))) as string;
    const r = await priced({ member: m }, async (t) => {
      await ok(mod.rpc("set_ticket_package", { p_ticket: t, p_package: pkg.starter }));
      await ok(mod.rpc("add_ticket_item", { p_ticket: t, p_item: pkg.full_wheel_detail }));
    });
    expect(Number(r.total)).toBeCloseTo(14.0, 2);
  });

  it("membership sign-up: free Deluxe + first month", async () => {
    const r = await priced({ cls: "mid_suv" }, async (t) => {
      await ok(mod.rpc("set_ticket_package", { p_ticket: t, p_package: pkg.deluxe }));
      await ok(mod.rpc("add_ticket_item", { p_ticket: t, p_item: pkg.membership }));
    });
    expect(Number(r.total)).toBeCloseTo(79.99, 2);
  });

  it("discount needs a reason and is capped at the bill", async () => {
    const r = await priced({}, async (t) => {
      await ok(mod.rpc("set_ticket_package", { p_ticket: t, p_package: pkg.exterior_only }));
      expect((await mod.rpc("apply_ticket_discount", { p_ticket: t, p_discount: null, p_custom_amount: 50, p_reason: "" })).error?.message).toMatch(/reason/);
      await ok(mod.rpc("apply_ticket_discount", { p_ticket: t, p_discount: null, p_custom_amount: 50, p_reason: "Comp for damage claim" }));
    });
    expect(Number(r.total)).toBe(0);
    expect(Number(r.discount_total)).toBeCloseTo(14.99, 2);
  });
});

describe("Records are permanent", () => {
  it("audit log cannot be edited or deleted, even by the database owner", async () => {
    await expect(db.query("update audit_log set reason = 'x' where id = (select max(id) from audit_log)")).rejects.toThrow(/cannot be changed/);
    await expect(db.query("delete from audit_log where id = (select max(id) from audit_log)")).rejects.toThrow(/cannot be changed/);
  });

  it("business rows cannot be hard-deleted", async () => {
    await expect(db.query("delete from car_tickets where location_id = $1", [loc])).rejects.toThrow(/not allowed/);
    await expect(db.query("delete from time_entries where employee_id = $1", [employee])).rejects.toThrow(/not allowed/);
  });

  it("owner clock edits are logged with old value, new value and reason", async () => {
    const entry = (await db.query("select id, clock_in_at from time_entries where employee_id = $1", [employee])).rows[0];
    const newIn = new Date(new Date(entry.clock_in_at).getTime() - 15 * 60000).toISOString();
    await ok(owner.rpc("edit_time_entry", { p_id: entry.id, p_clock_in_at: newIn, p_clock_out_at: null, p_reason: "Forgot to clock in on arrival" }));
    const log = (await db.query("select actor_label, changed, reason from audit_log where table_name = 'time_entries' and row_id = $1 and action = 'update' order by id desc limit 1", [entry.id])).rows[0];
    expect(log.reason).toBe("Forgot to clock in on arrival");
    expect(log.actor_label).toBe("Mohammad");
    expect(new Date(log.changed.clock_in_at.old).getTime()).toBe(new Date(entry.clock_in_at).getTime());
    expect(new Date(log.changed.clock_in_at.new).getTime()).toBe(new Date(newIn).getTime());
  });
});

describe("Shift checklists", () => {
  it("status is derived from server times: missed / late / done", async () => {
    await ok(mod.rpc("ensure_today", { p_location: loc }));
    const { data } = await mod.from("checklist_items_v").select("status, due_at, completed_at").eq("location_id", loc).is("ticket_id", null).limit(50);
    for (const i of data ?? []) {
      if (!i.completed_at && i.due_at && new Date(i.due_at) < new Date()) expect(i.status).toBe("missed");
      if (!i.completed_at && i.due_at && new Date(i.due_at) > new Date()) expect(i.status).toBe("pending");
    }
  });

  it("photo-required items need a photo", async () => {
    const r = (await db.query(`select i.id from checklist_run_items i join checklist_runs r on r.id = i.run_id
      where r.location_id = $1 and i.photo_required and i.completed_at is null and r.ticket_id is null limit 1`, [loc])).rows[0];
    if (!r) return;
    const res = await mod.rpc("complete_checklist_item", { p_item: r.id });
    expect(res.error?.message).toMatch(/photo is required/i);
  });
});

describe("Labor % alert", () => {
  it("MOD gets percentages but never dollar labor cost", async () => {
    const s = (await ok(mod.rpc("labor_check", { p_location: loc }))) as Record<string, unknown>;
    expect(s).toHaveProperty("current_pct");
    expect(s).toHaveProperty("projected_pct");
    expect(s).not.toHaveProperty("labor_cost");
    expect(s).not.toHaveProperty("projected_labor");
    const o = (await ok(owner.rpc("labor_check", { p_location: loc }))) as Record<string, unknown>;
    expect(o).toHaveProperty("labor_cost");
  });

  it("raises an alert over target, MOD acknowledges it with a server timestamp", async () => {
    // force "over": target 1%, no quiet period
    await ok(owner.rpc("update_labor_settings", { p_location: loc, p_target_pct: 1, p_grace_min: 0 }));
    const day = (await db.query("select opens_at, closes_at from location_days where location_id = $1 order by business_date desc limit 1", [loc])).rows[0];
    const isOpen = Date.now() > new Date(day.opens_at).getTime() + 30 * 60000 && Date.now() < new Date(day.closes_at).getTime();
    const s = (await ok(mod.rpc("labor_check", { p_location: loc }))) as { over: boolean; alert: { id: string } | null };
    if (isOpen) {
      expect(s.over).toBe(true);
      expect(s.alert?.id).toBeTruthy();
      await ok(mod.rpc("acknowledge_labor_alert", { p_alert: s.alert!.id }));
      const row = (await db.query("select acknowledged_at, acknowledged_by from labor_alerts where id = $1", [s.alert!.id])).rows[0];
      expect(row.acknowledged_at).not.toBeNull();
      const after = (await ok(mod.rpc("labor_check", { p_location: loc }))) as { alert: unknown };
      expect(after.alert).toBeNull(); // stays quiet for 30 minutes after "Got it"
    }
    await ok(owner.rpc("update_labor_settings", { p_location: loc, p_target_pct: 37, p_grace_min: 60 }));
  });
});

// A car pushed through every step in a few seconds: exactly what the flags should catch.
async function rushedCar() {
  const t = await newTicket();
  await photos(t, "before");
  await ok(mod.rpc("advance_ticket", { p_ticket: t }));
  await ok(mod.rpc("set_ticket_package", { p_ticket: t, p_package: pkg.starter, p_is_upsell: false }));
  await ok(mod.rpc("record_no_pitch", { p_ticket: t, p_reason: "Customer in a hurry" }));
  await ok(mod.rpc("advance_ticket", { p_ticket: t }));
  for (const i of await items(t, "service")) await ok(mod.rpc("complete_checklist_item", { p_item: i.id }));
  await ok(mod.rpc("advance_ticket", { p_ticket: t }));
  await photos(t, "after");
  await ok(mod.rpc("advance_ticket", { p_ticket: t }));
  for (const i of await items(t, "closing")) {
    await ok(mod.rpc("complete_checklist_item", { p_item: i.id, p_value: i.item_type === "choice" ? i.options[0] : null }));
  }
  await ok(mod.rpc("close_ticket", { p_ticket: t, p_payment: "cash" }));
  return t;
}

describe("Cheating flags (Phase 2)", () => {
  it("a car rushed through in seconds is flagged: too fast, photos too close together", async () => {
    const t = await rushedCar();
    const date = (await db.query("select business_date::text d from car_tickets where id = $1", [t])).rows[0].d;
    await ok(owner.rpc("refresh_flags", { p_location: loc, p_date: date }));
    const kinds = (await db.query("select kind, severity from flags where ticket_id = $1", [t])).rows;
    expect(kinds.map((k) => k.kind)).toEqual(expect.arrayContaining(["fast_ticket", "photo_burst"]));
    expect(kinds.find((k) => k.kind === "photo_burst")!.severity).toBe("high");
    // running the check again never duplicates
    expect(await ok(owner.rpc("refresh_flags", { p_location: loc, p_date: date }))).toBe(0);
  });

  it("the same photo on two different cars is flagged as reused", async () => {
    const a = await rushedCar();
    const b = await rushedCar();
    // a fresh fingerprint each run so leftovers from earlier runs can't match
    const base = Math.floor(Math.random() * 0x7fffffff).toString(16).padStart(8, "0") + "f0f0f0f0";
    const near = base.slice(0, 15) + (base[15] === "0" ? "1" : "0");
    await db.query("update ticket_photos set dhash = $2, sha256 = $3 where ticket_id = $1 and phase = 'after'", [a, base, "a" + base]);
    await db.query("update ticket_photos set dhash = $2, sha256 = $3 where ticket_id = $1 and phase = 'after'", [b, near, "b" + base]);
    const date = (await db.query("select business_date::text d from car_tickets where id = $1", [b])).rows[0].d;
    await ok(owner.rpc("refresh_flags", { p_location: loc, p_date: date }));
    const f = (await db.query("select title, details from flags where ticket_id = $1 and kind = 'reused_photo'", [b])).rows[0];
    expect(f.title).toMatch(/matches car #/);
    expect(f.details.distance).toBe(1);
  });

  it("the MOD cannot see, review or hide flags", async () => {
    const { data } = await mod.from("flags").select("id").limit(5);
    expect(data ?? []).toHaveLength(0);
    const flag = (await db.query("select id from flags where location_id = $1 limit 1", [loc])).rows[0].id;
    expect((await mod.rpc("review_flag", { p_flag: flag, p_note: "fine" })).error?.message).toMatch(/permission/i);
    expect((await mod.rpc("nightly_report", { p_location: loc })).error?.message).toMatch(/permission/i);
    const del = await db.query("delete from flags where id = $1", [flag]).catch((e) => e);
    expect(String(del.message)).toMatch(/not allowed/);
  });

  it("owner reviews a flag with a note; it is logged with who and when", async () => {
    const flag = (await db.query("select id from flags where location_id = $1 and reviewed_at is null limit 1", [loc])).rows[0].id;
    await ok(owner.rpc("review_flag", { p_flag: flag, p_note: "Talked to the MOD about it" }));
    const row = (await db.query("select reviewed_at, reviewed_by_label from flags where id = $1", [flag])).rows[0];
    expect(row.reviewed_at).not.toBeNull();
    expect(row.reviewed_by_label).toBe("Mohammad");
    const c = (await db.query("select body, author_label from flag_comments where flag_id = $1", [flag])).rows;
    expect(c).toEqual([{ body: "Talked to the MOD about it", author_label: "Mohammad" }]);
    const audit = (await db.query("select count(*)::int n from audit_log where table_name = 'flags' and row_id = $1 and action = 'update'", [flag])).rows[0].n;
    expect(audit).toBeGreaterThanOrEqual(1);
  });

  it("nightly report has the day's numbers, flags and last-week comparison", async () => {
    const r = (await ok(owner.rpc("nightly_report", { p_location: loc }))) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(r.totals.cars).toBeGreaterThan(0);
    expect(r).toHaveProperty("last_week.revenue");
    expect(r.flags.length).toBeGreaterThan(0);
    expect(r.labor).toHaveProperty("labor_pct");
  });
});
