/**
 * Fingerprint bridge — factory LAN -> HRM web app.
 *
 * Runs on any always-on PC (or a Raspberry Pi) on the same network as the
 * terminal. It reads the device over TCP 4370, then POSTs the punches to
 * /api/factory/punch with a shared API key.
 *
 * Why a bridge instead of pointing the device straight at the website: these
 * terminals speak plain HTTP with no certificate handling worth trusting, and
 * exposing one to the internet means exposing an appliance nobody patches. This
 * way the device never leaves the LAN, and a terminal of any brand can be
 * supported by changing only this file.
 *
 * It is safe to run continuously and safe to restart: every poll re-sends a
 * few days of punches and the server de-duplicates on (scannerUserId, at).
 *
 *   npm install
 *   cp .env.example .env   (then fill it in)
 *   npm start              # poll forever
 *   npm run once           # single run, for testing
 */

const fs = require("fs");
const path = require("path");
const ZKLib = require("node-zklib");

loadDotEnv();

const DEVICE_IP = requireEnv("DEVICE_IP");
const DEVICE_PORT = Number(process.env.DEVICE_PORT ?? 4370);
const API_URL = requireEnv("API_URL");
const API_KEY = requireEnv("API_KEY");
const POLL_SECONDS = Number(process.env.POLL_SECONDS ?? 300);
const OVERLAP_DAYS = Number(process.env.OVERLAP_DAYS ?? 3);
const BATCH_SIZE = 200;

function loadDotEnv() {
  const file = path.join(__dirname, ".env");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name} — copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

function log(...args) {
  console.log(new Date().toISOString(), ...args);
}

/** The device reports local wall-clock time with no zone. Send it as such and
 * let the server read it as Bangkok — the terminal is in Bangkok, and any
 * conversion here would be a second place to get the offset wrong. */
function toLocalIso(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}`;
}

async function readDevice() {
  const zk = new ZKLib(DEVICE_IP, DEVICE_PORT, 10000, 4000);
  await zk.createSocket();
  try {
    const logs = await zk.getAttendances();
    return logs.data ?? [];
  } finally {
    await zk.disconnect().catch(() => undefined);
  }
}

async function send(punches) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
    body: JSON.stringify({ deviceSerial: `${DEVICE_IP}:${DEVICE_PORT}`, punches }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`API ${res.status}: ${body.error ?? "unknown error"}`);
  return body;
}

async function runOnce() {
  const records = await readDevice();
  const cutoff = Date.now() - OVERLAP_DAYS * 24 * 60 * 60 * 1000;

  const punches = [];
  for (const r of records) {
    // node-zklib field names; other libraries/brands differ, and this mapping
    // is the only part that would need changing for a different terminal.
    const at = toLocalIso(r.recordTime);
    const scannerUserId = String(r.deviceUserId ?? r.userId ?? "").trim();
    if (!at || !scannerUserId) continue;
    if (new Date(r.recordTime).getTime() < cutoff) continue;
    // direction is deliberately omitted: most terminals are configured without
    // in/out keys, and the server reads the day's first and last punch instead.
    punches.push({ scannerUserId, at });
  }

  if (punches.length === 0) {
    log(`read ${records.length} records, none within the last ${OVERLAP_DAYS} day(s)`);
    return;
  }

  let inserted = 0;
  let skipped = 0;
  const unmapped = new Set();
  for (let i = 0; i < punches.length; i += BATCH_SIZE) {
    const result = await send(punches.slice(i, i + BATCH_SIZE));
    inserted += result.inserted ?? 0;
    skipped += result.skipped ?? 0;
    for (const id of result.unmapped ?? []) unmapped.add(id);
  }

  log(`sent ${punches.length} punches — new ${inserted}, already had ${skipped}`);
  if (unmapped.size > 0) {
    log(`ยังไม่ได้ผูกรหัสสแกนกับพนักงาน: ${[...unmapped].join(", ")} — ไปผูกที่หน้า เวลา/OT โรงงาน`);
  }
}

async function main() {
  const once = process.argv.includes("--once");
  for (;;) {
    try {
      await runOnce();
    } catch (error) {
      // Never exit on a bad poll: the factory's network and this appliance are
      // both flaky, and the next poll re-sends the same window anyway.
      log("poll failed:", error.message);
    }
    if (once) return;
    await new Promise((resolve) => setTimeout(resolve, POLL_SECONDS * 1000));
  }
}

main();
