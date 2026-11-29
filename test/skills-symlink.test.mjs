// junction/symlink 指向的技能目录必须能被 listSkills 识别
// （Windows junction 在 readdir 里报告为 symlink 而非 directory）。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { listSkills } from "../lib/skills.js";

function home() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "purge-skills-symlink-"));
  fs.mkdirSync(path.join(root, "skills"), { recursive: true });
  return root;
}

function writeSkill(dir, name, description) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "SKILL.md"),
    `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`,
    "utf8",
  );
}

const linkKind = process.platform === "win32" ? "junction" : "dir";

test("listSkills 识别 junction/symlink 指向的技能目录", async () => {
  const h = home();
  try {
    const realDir = path.join(os.tmpdir(), "purge-skills-real-" + Math.random().toString(36).slice(2));
    writeSkill(realDir, "linked-skill", "链接目录里的技能");
    const link = path.join(h, "skills", "linked-skill");
    fs.symlinkSync(realDir, link, linkKind);

    const list = await listSkills(h);
    const hit = list.find((s) => s.id === "linked-skill");
    assert.ok(hit, "junction 技能应被列出");
    assert.equal(hit.valid, true);
    fs.rmSync(realDir, { recursive: true, force: true });
  } finally {
    fs.rmSync(h, { recursive: true, force: true });
  }
});

test("listSkills 跳过悬空链接，不影响其余技能", async () => {
  const h = home();
  try {
    writeSkill(path.join(h, "skills", "plain-skill"), "plain-skill", "普通目录技能");
    fs.symlinkSync(path.join(h, "skills", "missing-target"), path.join(h, "skills", "dangling"), linkKind);
    const list = await listSkills(h);
    assert.deepEqual(list.map((s) => s.id), ["plain-skill"]);
  } finally {
    fs.rmSync(h, { recursive: true, force: true });
  }
});
