import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { getStore } from "@netlify/blobs";

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
});

function env(name) {
  try {
    if (typeof Netlify !== "undefined" && Netlify.env) return Netlify.env.get(name) || "";
  } catch (error) {
    /* local run */
  }
  return process.env[name] || "";
}

function same(left, right) {
  const a = createHash("sha256").update(String(left)).digest();
  const b = createHash("sha256").update(String(right)).digest();
  return timingSafeEqual(a, b);
}

function hashSecret(value, salt) {
  return scryptSync(String(value), salt, 32).toString("hex");
}

function cleanEmail(value) {
  const email = String(value || "").trim().toLowerCase().slice(0, 120);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

function cleanPhone(value) {
  const raw = String(value || "").trim().slice(0, 20);
  const digits = raw.replace(/[^\d+]/g, "");
  return digits.replace(/^\+/, "").length >= 8 ? digits : "";
}

async function passwordOk(store, given) {
  if (!given) return false;
  const record = await store.get("admin-auth", { type: "json" });
  if (record?.hash && record?.salt) return same(hashSecret(given, record.salt), record.hash);
  const expected = env("ADMIN_PASSWORD");
  if (!expected || !same(given, expected)) return false;
  const salt = randomBytes(16).toString("hex");
  await store.setJSON("admin-auth", { salt, hash: hashSecret(expected, salt) });
  return true;
}

async function sendEmail(to, code) {
  const key = env("RESEND_API_KEY");
  const from = env("RESEND_FROM");
  if (!key || !from) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to,
      subject: "Admin password code",
      text: `Your admin reset code is ${code}. It expires in 10 minutes.`,
    }),
  });
  return response.ok;
}

async function sendSms(to, code) {
  const sid = env("TWILIO_ACCOUNT_SID");
  const token = env("TWILIO_AUTH_TOKEN");
  const from = env("TWILIO_FROM");
  if (!sid || !token || !from) return false;
  const body = new URLSearchParams({ To: to, From: from, Body: `Admin reset code: ${code}. It expires in 10 minutes.` });
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  return response.ok;
}

async function requestReset(store, body) {
  const channel = body.channel === "phone" ? "phone" : "email";
  const contact = channel === "phone" ? cleanPhone(body.contact) : cleanEmail(body.contact);
  const saved = channel === "phone" ? cleanPhone(env("ADMIN_PHONE")) : cleanEmail(env("ADMIN_EMAIL"));
  const notice = { ok: true, message: "If this contact is the saved admin contact, a code was sent." };
  if (!contact || !saved || !same(contact, saved)) return json(200, notice);
  const pending = await store.get("admin-reset", { type: "json" });
  if (pending?.sentAt && Date.now() - pending.sentAt < 60000) return json(200, notice);
  const code = String(randomInt(100000, 1000000));
  const salt = randomBytes(16).toString("hex");
  const sent = channel === "phone" ? await sendSms(saved, code) : await sendEmail(saved, code);
  if (!sent) return json(200, notice);
  await store.setJSON("admin-reset", {
    channel,
    contact: saved,
    salt,
    hash: hashSecret(code, salt),
    exp: Date.now() + 10 * 60 * 1000,
    tries: 0,
    sentAt: Date.now(),
  });
  return json(200, notice);
}

async function confirmReset(store, body) {
  const channel = body.channel === "phone" ? "phone" : "email";
  const contact = channel === "phone" ? cleanPhone(body.contact) : cleanEmail(body.contact);
  const next = String(body.nextPassword || "");
  const pending = await store.get("admin-reset", { type: "json" });
  if (!pending || pending.exp < Date.now() || pending.tries >= 5 || !same(contact, pending.contact)) {
    return json(400, { ok: false, message: "The code was not accepted." });
  }
  pending.tries += 1;
  if (!same(hashSecret(String(body.code || "").trim(), pending.salt), pending.hash)) {
    await store.setJSON("admin-reset", pending);
    return json(400, { ok: false, message: "The code was not accepted." });
  }
  if (next.length < 8) return json(400, { ok: false, message: "Use at least 8 characters." });
  const salt = randomBytes(16).toString("hex");
  await store.setJSON("admin-auth", { salt, hash: hashSecret(next, salt) });
  await store.delete("admin-reset");
  return json(200, { ok: true });
}

export default async (request) => {
  const store = getStore("directory");
  if (request.method === "POST") {
    let body = {};
    try { body = await request.json(); } catch (error) { body = {}; }
    if (body.kind === "reset-request") return requestReset(store, body);
    if (body.kind === "reset-confirm") return confirmReset(store, body);
    if (body.kind === "rating") {
      const score = Number(body.score);
      if (!Number.isInteger(score) || score < 1 || score > 5) return json(400, { ok: false });
      const ratings = (await store.get("ratings", { type: "json" })) || [];
      ratings.push({ score, at: new Date().toISOString() });
      await store.setJSON("ratings", ratings.slice(-500));
      return json(200, { ok: true });
    }
    const email = cleanEmail(body.email);
    if (!email) return json(400, { ok: false });
    const name = String(body.name || "").trim().slice(0, 80);
    const people = (await store.get("people", { type: "json" })) || [];
    if (!people.some((item) => item.email === email)) {
      people.push({ email, name, at: new Date().toISOString() });
      await store.setJSON("people", people.slice(-2000));
    }
    return json(200, { ok: true });
  }
  if (request.method === "GET") {
    const given = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!(await passwordOk(store, given))) return json(401, { ok: false });
    const people = (await store.get("people", { type: "json" })) || [];
    const ratings = (await store.get("ratings", { type: "json" })) || [];
    const average = ratings.length
      ? Math.round((ratings.reduce((sum, item) => sum + Number(item.score), 0) / ratings.length) * 10) / 10
      : 0;
    return json(200, {
      count: people.length,
      people: people.map((item) => ({ email: item.email, name: item.name || "", at: item.at })),
      ratingCount: ratings.length,
      average,
    });
  }
  return json(405, { ok: false });
};

export const config = { path: "/api/directory" };
