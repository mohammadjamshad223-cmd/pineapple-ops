#!/usr/bin/env node
// One-time setup: creates the Owner + MOD logins, the Shepherd location with the full
// menu/checklists, and (unless --no-sample) a "Shepherd (Sample Data)" location with
// two weeks of realistic history so you can click around right away.
//
//   npm run seed                 # setup + sample data
//   npm run seed -- --no-sample  # setup only
//
// Reads from .env.local (or the environment):
//   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
//   OWNER_EMAIL, OWNER_PASSWORD, MOD_EMAIL, MOD_PASSWORD
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import fs from "node:fs";

function loadEnvFile(path) {
  if (!fs.existsSync(path)) return;
  for (const line of fs.readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnvFile(".env.local");
loadEnvFile(".env");

const need = (k) => {
  const v = process.env[k];
  if (!v) {
    console.error(`Missing ${k}. Add it to .env.local (see .env.example).`);
    process.exit(1);
  }
  return v;
};

const url = need("NEXT_PUBLIC_SUPABASE_URL");
const serviceKey = need("SUPABASE_SERVICE_ROLE_KEY");
const withSample = !process.argv.includes("--no-sample");

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function ensureUser(email, password, fullName) {
  const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (listErr) throw listErr;
  const existing = list.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (existing) {
    console.log(`  ✓ ${email} already exists`);
    return existing.id;
  }
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) throw error;
  console.log(`  + created ${email}`);
  return data.user.id;
}

function placeholderSvg(title, subtitle, bg) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200">
  <rect width="100%" height="100%" fill="${bg}"/>
  <rect x="60" y="60" width="1480" height="1080" rx="40" fill="none" stroke="#ffffff55" stroke-width="8" stroke-dasharray="30 20"/>
  <text x="800" y="520" font-family="Arial, sans-serif" font-size="110" font-weight="bold" fill="#fff" text-anchor="middle">${title}</text>
  <text x="800" y="680" font-family="Arial, sans-serif" font-size="80" fill="#fff" text-anchor="middle">${subtitle}</text>
  <text x="800" y="900" font-family="Arial, sans-serif" font-size="50" fill="#ffffffaa" text-anchor="middle">SAMPLE PHOTO</text>
</svg>`);
}

async function uploadSamplePhotos() {
  const slots = [
    ["ext_front_driver", "Front + driver side"],
    ["ext_rear_passenger", "Rear + passenger side"],
    ["int_front", "Front seats + dash"],
    ["int_rear", "Rear seats"],
    ["trunk", "Trunk / bed"],
  ];
  const files = [];
  for (const [code, label] of slots) {
    files.push([`demo/before_${code}.jpg`, placeholderSvg("BEFORE", label, "#7a4b16")]);
    files.push([`demo/after_${code}.jpg`, placeholderSvg("AFTER", label, "#1d6b46")]);
  }
  files.push(["demo/checklist.jpg", placeholderSvg("CHECKLIST", "Sample photo", "#334155")]);
  for (const [path, svg] of files) {
    const jpg = await sharp(svg).jpeg({ quality: 70 }).toBuffer();
    const { error } = await admin.storage.from("photos").upload(path, jpg, { contentType: "image/jpeg", upsert: true });
    if (error) throw error;
  }
  console.log(`  ✓ uploaded ${files.length} sample photos`);
}

console.log("Creating logins…");
const ownerId = await ensureUser(need("OWNER_EMAIL"), need("OWNER_PASSWORD"), "Mohammad");
const modId = await ensureUser(need("MOD_EMAIL"), need("MOD_PASSWORD"), "Muhammad Rashid");

if (withSample) {
  console.log("Uploading sample photos…");
  await uploadSamplePhotos();
}

console.log(`Setting up locations, menu, checklists${withSample ? " and sample history" : ""}…`);
const { data, error } = await admin.rpc("seed_setup", { p_owner: ownerId, p_mod: modId, p_with_demo: withSample });
if (error) {
  console.error(error);
  process.exit(1);
}
console.log("  ✓", JSON.stringify(data));

if (withSample && data?.sample) {
  console.log("Adding sample inventory counts…");
  await sampleInventory(data.sample, data.days ?? 15);
}
console.log("\nDone. Sign in with the OWNER_EMAIL / MOD_EMAIL passwords you set.");

// Sample opening/closing counts for the sample location: steady daily use,
// restocks when low, and one jug that "goes missing" overnight 3 days ago.
async function sampleInventory(locationId, days) {
  const { data: items, error } = await admin
    .from("inventory_items")
    .select("id, name, unit")
    .eq("location_id", locationId)
    .order("sort");
  if (error) throw error;
  const { data: loc } = await admin.from("locations").select("timezone").eq("id", locationId).single();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: loc?.timezone ?? "America/Chicago" }).format(new Date());
  const day = (n) => new Date(Date.parse(today + "T12:00:00Z") - n * 86400000).toISOString().slice(0, 10);
  const rows = [];
  for (const [idx, it] of items.entries()) {
    const gal = /gal/.test(it.unit);
    const full = gal ? 10 : 12;
    const use = gal ? 0.5 + (idx % 4) * 0.25 : 1 + (idx % 3);
    let onHand = full;
    for (let n = days; n >= 1; n--) {
      const d = day(n);
      if (onHand < use * 2) onHand = full; // restocked overnight
      if (n === 3 && idx === 0) onHand -= 3; // planted: product missing overnight
      const open = Math.round(onHand * 4) / 4;
      const used = Math.round(use * (0.7 + ((n * 7 + idx * 3) % 7) / 10) * 4) / 4;
      const close = Math.max(0, Math.round((open - used) * 4) / 4);
      rows.push({ location_id: locationId, business_date: d, kind: "opening", item_id: it.id, quantity: open });
      rows.push({ location_id: locationId, business_date: d, kind: "closing", item_id: it.id, quantity: close });
      onHand = close;
    }
  }
  for (let i = 0; i < rows.length; i += 500) {
    const { error: insErr } = await admin
      .from("inventory_counts")
      .upsert(rows.slice(i, i + 500), { onConflict: "location_id,business_date,kind,item_id", ignoreDuplicates: true });
    if (insErr) throw insErr;
  }
  console.log(`  ✓ ${rows.length} counts`);
}
