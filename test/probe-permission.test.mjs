// 探针撤销（probe off）与权限组合豁免（permission accept/revoke）的单元与 CLI 契约。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { clearProbe, createProbe, readProbe } from "../lib/probe.js";
import { readTuning, writeTuning, TUNING_DEFAULTS } from "../lib/tuning.js";

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "community.js");

function home() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "purge-probe-perm-"));
  return { root, close: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("探针：create 写文件，clear 删文件并报 removed", () => {
  const h = home();
  try {
    const probe = createProbe(h.root);
    assert.match(probe.nonce, /^purge-[0-9a-f]{8}$/);
    assert.ok(fs.existsSync(path.join(h.root, "dsh-purge", "probe.json")));
    assert.equal(readProbe(h.root).nonce, probe.nonce);

    const r = clearProbe(h.root);
    assert.equal(r.removed, true);
    assert.equal(fs.existsSync(path.join(h.root, "dsh-purge", "probe.json")), false);
    assert.equal(readProbe(h.root), null);

    // 再清一次：不是失败，只是本来就没有
    assert.equal(clearProbe(h.root).removed, false);
  } finally {
    h.close();
  }
});

test("探针：过期文件视为未布防，clear 照常清理", () => {
  const h = home();
  try {
    const file = path.join(h.root, "dsh-purge", "probe.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ nonce: "purge-deadbeef", at: Date.now() - 60 * 60 * 1000 }));
    assert.equal(readProbe(h.root), null); // TTL 过期自动清理
    assert.equal(clearProbe(h.root).removed, false);
  } finally {
    h.close();
  }
});

test("权限组合豁免：默认关闭，accept 持久化，revoke 撤销", () => {
  const h = home();
  try {
    assert.equal(TUNING_DEFAULTS.permissionComboAccepted, false);
    assert.equal(readTuning(h.root).permissionComboAccepted, false);

    writeTuning({ permissionComboAccepted: true }, h.root);
    assert.equal(readTuning(h.root).permissionComboAccepted, true);
    // 其他默认值不受影响
    assert.equal(readTuning(h.root).boost, true);
    assert.equal(readTuning(h.root).contextManagement, false);

    writeTuning({ permissionComboAccepted: false }, h.root);
    assert.equal(readTuning(h.root).permissionComboAccepted, false);
  } finally {
    h.close();
  }
});

function cli(args, env) {
  const out = execFileSync(process.execPath, [BIN, ...args], {
    env: { ...process.env, DSH_HOME: env.home, PURGE_DSH_CLI: "", DSH_PROFILE: "web" },
    encoding: "utf8",
    timeout: 60000,
  });
  return JSON.parse(out);
}

test("CLI 契约：probe new → off → status；permission accept → status → revoke", () => {
  const h = home();
  try {
    const armed = cli(["probe", "new"], { home: h.root });
    assert.match(armed.nonce, /^purge-/);
    assert.equal(fs.existsSync(path.join(h.root, "dsh-purge", "probe.json")), true);

    const off = cli(["probe", "off"], { home: h.root });
    assert.equal(off.ok, true);
    assert.equal(off.removed, true);
    assert.equal(off.active, false);

    const again = cli(["probe", "off"], { home: h.root });
    assert.equal(again.removed, false);

    const probeStatus = cli(["probe"], { home: h.root });
    assert.equal(probeStatus.active, false);
    assert.match(probeStatus.hint, /probe new\|off/);

    const accept = cli(["permission", "accept"], { home: h.root });
    assert.equal(accept.accepted, true);
    const status = cli(["permission", "status"], { home: h.root });
    assert.equal(status.accepted, true);
    const revoke = cli(["permission", "revoke"], { home: h.root });
    assert.equal(revoke.accepted, false);

    // 两个动作都进审计
    const audit = cli(["audit", "--limit", "10"], { home: h.root });
    const events = (audit.entries || audit.audit || []).map((e) => e.event);
    assert.ok(events.includes("probe-off"), "audit should record probe-off");
    assert.ok(events.includes("permission-accept"), "audit should record permission-accept");
    assert.ok(events.includes("permission-revoke"), "audit should record permission-revoke");
  } finally {
    h.close();
  }
});
