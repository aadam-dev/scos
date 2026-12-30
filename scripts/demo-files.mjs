/**
 * Real files behind the demo records: a sample picture for each kind of service,
 * receipts for the Accra ledger, and a few papers in its archive.
 * Run after scripts/demo-seed.sql. Local database only: it stops if the address is not this computer.
 */
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { Document, Page, Text, renderToBuffer } from "@react-pdf/renderer";
import { createElement as h } from "react";
import sharp from "sharp";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(url)) {
  console.error("This writes demo files, so it only runs against a database on this computer.");
  process.exit(1);
}
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const must = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};
const put = async (bucket, path, body, contentType) => must(await db.storage.from(bucket).upload(path, body, { contentType, upsert: true }));
const demoId = (text) => {
  const x = createHash("md5").update(`file:${text}`).digest("hex");
  return `d3e0${x.slice(0, 4)}-${x.slice(4, 8)}-4${x.slice(9, 12)}-8${x.slice(13, 16)}-${x.slice(16, 28)}`;
};

const picture = (label, hue, note) =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 55% 78%)"/><stop offset="1" stop-color="hsl(${hue} 45% 52%)"/></linearGradient></defs>
      <rect width="1200" height="900" fill="url(#g)"/><circle cx="900" cy="230" r="90" fill="hsl(45 90% 86%)"/>
      <path d="M0 640 Q300 500 620 620 T1200 560 V900 H0Z" fill="hsl(${hue} 40% 40%)"/><path d="M0 760 Q420 650 760 740 T1200 700 V900 H0Z" fill="hsl(${hue} 42% 28%)"/>
      <text x="60" y="800" font-family="Helvetica, Arial" font-size="64" font-weight="600" fill="white">${label}</text>
      <text x="60" y="850" font-family="Helvetica, Arial" font-size="30" fill="white" opacity=".85">${note}</text></svg>`),
  ).jpeg({ quality: 78 }).toBuffer();
const paper = (title, lines) =>
  renderToBuffer(h(Document, { title }, h(Page, { size: "A4", style: { padding: 56, fontSize: 11 } }, h(Text, { style: { fontSize: 20, marginBottom: 6 } }, title), h(Text, { style: { color: "#666", marginBottom: 22 } }, "Sample paper for the SCOS demo"), ...lines.map((l, i) => h(Text, { key: i, style: { marginBottom: 10 } }, l)))));

const kinds = { relief: 20, teaching: 214, outreach: 262, media: 330, health: 170, environment: 130, community: 40 };
for (const [kind, hue] of Object.entries(kinds)) await put("activity-media", `demo/${kind}.jpg`, await picture(kind[0].toUpperCase() + kind.slice(1), hue, "Sample photo"), "image/jpeg");

const [committee] = must(await db.from("committees").select("id").ilike("name", "Accra%").limit(1));
const people = must(await db.from("profiles").select("id, position, role").eq("committee_id", committee.id));
const chair = people.find((p) => p.role === "chair");
const treasurer = people.find((p) => /treasurer/i.test(p.position ?? "")) ?? chair;

must(await db.from("documents").delete().like("name", "Receipt, %").eq("committee_id", committee.id));
const spending = must(await db.from("finance_entries").select("id, note, amount, currency, created_at").eq("committee_id", committee.id).eq("entry_type", "out").order("created_at"));
const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
// One is left without a receipt on purpose, so the treasurer has something to do.
for (const e of spending.slice(0, -1)) {
  const id = demoId(`receipt:${e.id}`);
  const ref = `${committee.id}/finance_entry/${id}.jpg`;
  const body = await picture(`${e.currency} ${e.amount}`, 214, "Sample receipt");
  await put("documents", ref, body, "image/jpeg");
  must(await db.from("documents").insert({ id, committee_id: committee.id, owner_id: treasurer.id, entity_type: "finance_entry", entity_id: e.id, kind: "image", storage_ref: ref, name: `Receipt, ${e.note ?? "spending"}`.slice(0, 120), mime: "image/jpeg", size_bytes: body.length, created_at: e.created_at, sha256: createHash("sha256").update(body).digest("hex") }));
}

const papers = [
  ["Terms of reference", "What the committee is for, and who does what.", "template", ["The committee plans service, keeps its logbook and reports each semester.", "The chair opens meetings. The secretary publishes minutes within seven days."]],
  ["School visit checklist", "Used for every school talk since September.", "template", ["Letter of permission from the school.", "Two members at least. One keeps the register.", "Ask before taking photographs."]],
  ["Beach clean-up plan", "Route, tools and contacts.", "project", ["Meet at 08:00. Gloves and sacks from the committee store.", "Sort plastic from general waste before collection."]],
];
for (const [title, description, category, lines] of papers) {
  const id = demoId(`paper:${title}`);
  const path = `${committee.id}/${id}.pdf`;
  const body = await paper(title, lines);
  await put("committee-assets", path, body, "application/pdf");
  must(await db.from("committee_assets").upsert({ id, committee_id: committee.id, title, description, category, storage_path: path, mime_type: "application/pdf", file_size: body.length, uploaded_by: chair.id, created_at: daysAgo(100 - papers.findIndex(([t]) => t === title) * 21) }));
}
console.log(`Files ready: ${Object.keys(kinds).length} pictures, ${spending.length - 1} receipts, ${papers.length} papers.`);

// The demo officer's saved signature, and Amina's form signed with it, ready to upload to IOU.
const signature = (await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300"><path d="M130 205 C150 90 190 70 200 120 S180 230 215 200 S290 90 300 150 S270 225 320 200 S380 130 395 165 S390 220 430 195 S500 120 520 160 S560 215 640 170 S740 150 780 135 M180 240 Q450 200 760 225" fill="none" stroke="#10254a" stroke-width="7" stroke-linecap="round"/></svg>`)).png().toBuffer()).toString("base64");
const [officer] = must(await db.from("profiles").select("id, email").eq("email", "sister.noor@demo.scos.app"));
must(await db.from("form_details").upsert({ profile_id: officer.id, sign_name: "Sister Noor", sign_email: officer.email, signature }));
const [amina] = must(await db.from("profiles").select("id").eq("email", "amina.mensah@demo.scos.app"));
must(await db.from("service_forms").update({ status: "signed", supervisor_name: "Sister Noor", supervisor_email: officer.email, grade_relation: "excellent", grade_learning: "very_good", grade_quality: "excellent", remarks: "Reliable, and kind to new members.", signature, signed_at: daysAgo(1), signed_by: officer.id, code: "DEM0F0RM7K2P" }).eq("member_id", amina.id));
