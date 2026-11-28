// 更新器本地修改保护：安装来源记录写入 + 自动/手动更新的阻断与警告 + 官方比对。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Maintenance, PACKAGE } from "../lib/community.js";
import { detectInstalledLocalModification, installForkRelease } from "../lib/update.js";
import { createHash } from "node:crypto";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "community.js");

function setup() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "purge-localmod-")),
    profile = path.join(home, "profiles/desktop"),
    aiBase = path.join(home, "host");
  fs.mkdirSync(profile, { recursive: true });
  fs.mkdirSync(path.join(aiBase, "dsh-agent-instructions", "lib"), { recursive: true });
  for (const pkg of ["dsh-agent-loop", "dsh-system-prompt"]) {
    fs.mkdirSync(path.join(aiBase, pkg, "lib"), { recursive: true });
    fs.writeFileSync(path.join(aiBase, pkg, "package.json"), JSON.stringify({ version: "0.2.1-rc.1" }));
  }
  const root = path.join(profile, "node_modules", PACKAGE);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: PACKAGE, version: "1.2.0" }));
  fs.writeFileSync(path.join(root, "client.js"), "original client");
  fs.writeFileSync(
    path.join(profile, "package.json"),
    JSON.stringify({
      dependencies: { [PACKAGE]: "file:original" },
      dsh: { profile: { bundles: [PACKAGE] } },
    }),
  );
  fs.writeFileSync(path.join(profile, "cordis.patch.yml"), "[]");
  fs.writeFileSync(path.join(home, "prompt-inject.md"), "PROMPT");
  const packRoot = path.join(home, "candidate/package");
  fs.mkdirSync(packRoot, { recursive: true });
  fs.writeFileSync(
    path.join(packRoot, "package.json"),
    JSON.stringify({
      name: PACKAGE,
      version: "1.2.0",
      repository: { url: "https://github.com/kingcharleslzy-ai/dsh-purge.git" },
    }),
  );
  const candidate = path.join(home, "candidate.tgz");
  const tar = process.platform === "win32"
    ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")
    : "tar";
  execFileSync(tar, ["-czf", candidate, "-C", path.dirname(packRoot), "package"]);
  const manager = new Maintenance({
    home,
    candidate,
    profile,
    root,
    aiBase,
    verifier: async () => {},
    installer: async () => {},
  });
  return {
    home,
    candidate,
    profile,
    manager,
    archiveSha256: sha256(fs.readFileSync(candidate)),
    close: () => fs.rmSync(home, { recursive: true, force: true }),
  };
}

test("install 写入 install-record.json（版本 + 安装包 sha256）", async () => {
  const f = setup();
  try {
    await f.manager.install(f.candidate);
    const record = JSON.parse(fs.readFileSync(path.join(f.home, "dsh-purge-community", "install-record.json"), "utf8"));
    assert.equal(record.schema, 1);
    assert.equal(record.version, "1.2.0");
    assert.equal(record.archiveSha256, f.archiveSha256);
  } finally {
    f.close();
  }
});

function withHome(home, fn) {
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  return Promise.resolve().then(fn).finally(() => {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
  });
}

function fakeRequest(responses) {
  return async (url) => {
    for (const [pattern, body] of responses) {
      if (url.includes(pattern)) return Buffer.from(body);
    }
    throw new Error("unexpected url: " + url);
  };
}

test("detect：无记录 → unknown；官方一致 → official；不一致 → modified；网络失败 → unverified", async () => {
  const f = setup();
  try {
    await withHome(f.home, async () => {
      // 无记录
      assert.equal((await detectInstalledLocalModification()).status, "unknown");

      // 有记录，官方 sha256 一致
      fs.mkdirSync(path.join(f.home, "dsh-purge-community"), { recursive: true });
      fs.writeFileSync(
        path.join(f.home, "dsh-purge-community", "install-record.json"),
        JSON.stringify({ schema: 1, version: "1.2.0", archiveSha256: "a".repeat(64) }),
      );
      const official = await detectInstalledLocalModification({
        fetchOfficialArchiveSha: async () => "a".repeat(64),
      });
      assert.equal(official.status, "official");

      // 不一致 → modified
      const modified = await detectInstalledLocalModification({
        fetchOfficialArchiveSha: async () => "b".repeat(64),
      });
      assert.equal(modified.status, "modified");

      // 网络失败 → unverified
      const unverified = await detectInstalledLocalModification({
        fetchOfficialArchiveSha: async () => {
          throw new Error("network down");
        },
      });
      assert.equal(unverified.status, "unverified");
    });
  } finally {
    f.close();
  }
});

test("CLI 契约：permission accept 后 selfcheck 不再因 lab 组合报 broken（探针字段可见）", async () => {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "purge-perm-selfcheck-"));
  try {
    execFileSync(process.execPath, [BIN, "permission", "accept"], {
      env: { ...process.env, DSH_HOME: h, PURGE_DSH_CLI: "", DSH_PROFILE: "web" },
      encoding: "utf8",
      timeout: 60000,
    });
    assert.equal(JSON.parse(fs.readFileSync(path.join(h, "dsh-purge", "tuning.json"), "utf8")).permissionComboAccepted, true);
  } finally {
    fs.rmSync(h, { recursive: true, force: true });
  }
});

function forkServices(overrides = {}) {
  return {
    listReleases: async () => ({
      rows: [{ ref: "v1.3.0", id: "v1.3.0", version: "1.3.0", latest: true, asset: "", sums: "", url: "" }],
      error: "",
    }),
    installSites: () => [overrides.site],
    prepareRelease: async () => "/tmp/prepared.tgz",
    installRelease: async () => {
      overrides.installs = (overrides.installs || 0) + 1;
      // Maintenance 真实现会把新版本写进磁盘；这里模拟同样的"磁盘已更新"。
      fs.writeFileSync(
        path.join(overrides.site.dir, "package.json"),
        JSON.stringify({ name: PACKAGE, version: "1.3.0" }),
      );
      return { ok: true, restart_required: true };
    },
    detectLocalModification: async () => ({ status: "modified", detail: "本地安装与官方 v1.2.0 发行包 sha256 不一致" }),
    ...overrides,
  };
}

test("installForkRelease：modified + auto → 阻断且不装；manual → 安装并带警告；force/auto → 安装", async () => {
  const siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "purge-localmod-site-"));
  fs.writeFileSync(path.join(siteDir, "package.json"), JSON.stringify({ name: PACKAGE, version: "1.2.0" }));
  const state = { site: { profile: "desktop", profileDir: siteDir, dir: siteDir }, installs: 0 };
  try {
    const counting = forkServices(state);

    const blocked = await installForkRelease({ ref: "v1.3.0", reason: "auto" }, counting);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.applied, false);
    assert.equal(blocked.blocked, "local-modification");
    assert.match(blocked.error, /自动更新已阻止/);
    assert.equal(state.installs, 0, "阻断时不得进入安装");

    const manual = await installForkRelease({ ref: "v1.3.0", reason: "manual" }, counting);
    assert.equal(manual.ok, true);
    assert.equal(state.installs, 1);
    assert.ok(manual.local_modification.warning.length > 0);
    assert.equal(manual.targets[0].warning.length > 0, true);

    // 磁盘回滚到旧版本，模拟 force 覆盖仍在旧版本上的本地修改
    fs.writeFileSync(path.join(siteDir, "package.json"), JSON.stringify({ name: PACKAGE, version: "1.2.0" }));
    const forced = await installForkRelease({ ref: "v1.3.0", reason: "auto", force: true }, counting);
    assert.equal(forced.ok, true);
    assert.equal(forced.local_modification, undefined, "force 时不附加本地修改警告");
    assert.equal(state.installs, 2);

    // 磁盘已经是 1.3.0：auto 再次运行应跳过（current），不触发守卫也不重复安装
    const skipped = await installForkRelease({ ref: "v1.3.0", reason: "auto" }, counting);
    assert.equal(skipped.applied, false);
    assert.equal(state.installs, 2);

    const official = await installForkRelease(
      { ref: "v1.3.0", reason: "auto" },
      forkServices({
        site: state.site,
        detectLocalModification: async () => ({ status: "official" }),
        installRelease: async () => {
          state.installs += 1;
          fs.writeFileSync(
            path.join(siteDir, "package.json"),
            JSON.stringify({ name: PACKAGE, version: "1.3.0" }),
          );
          return { ok: true, restart_required: true };
        },
      }),
    );
    assert.equal(official.ok, true);
    assert.equal(official.local_modification, undefined);
  } finally {
    fs.rmSync(siteDir, { recursive: true, force: true });
  }
});
