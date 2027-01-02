import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const cli = fileURLToPath(new URL("../casequay.mjs", import.meta.url));
const fixtures = fileURLToPath(new URL("../fixtures", import.meta.url));
function run(cwd, ...args) {
  return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
}
function scratch(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), "casequay-output-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(fixtures, join(dir, "fixtures"), { recursive: true });
  return dir;
}
function content(dir, name) {
  return fs.readFileSync(join(dir, "out", name));
}
const oldPair = ["fixtures/history.json", "fixtures/suite.json"];
const newPair = ["fixtures/migration-history.json", "fixtures/migration-suite.json"];

for (const kind of ["symlink", "hardlink", "directory"]) {
  test(`import rejects an unsafe second output (${kind}) before replacing the private snapshot`, (t) => {
    const dir = scratch(t);
    assert.equal(run(dir, "import", ...oldPair).status, 0);
    const previous = content(dir, "private.json");
    const output = join(dir, "out", "requests.json");
    const outside = join(dir, "outside.json");
    const sentinel = Buffer.from("fictional sentinel\n");
    fs.writeFileSync(outside, sentinel);
    fs.unlinkSync(output);
    if (kind === "symlink") fs.symlinkSync(outside, output);
    else if (kind === "hardlink") fs.linkSync(outside, output);
    else fs.mkdirSync(output);
    const rejected = run(dir, "import", ...newPair);
    assert.equal(rejected.status, 2);
    assert.deepEqual(content(dir, "private.json"), previous);
    assert.deepEqual(fs.readFileSync(outside), sentinel);
    const stat = fs.lstatSync(output);
    assert.equal(kind === "symlink" ? stat.isSymbolicLink() : kind === "hardlink" ? stat.nlink === 2 : stat.isDirectory(), true);
  });
}

test("invalid fixture answers leave the previously complete bundle and report unchanged", (t) => {
  const dir = scratch(t);
  assert.equal(run(dir, "fixture").status, 0);
  const names = ["private.json", "requests.json", "report.json", "report.md"];
  const prior = names.map((name) => content(dir, name));
  const candidatePath = join(dir, "fixtures", "migration-candidate.json");
  const candidate = JSON.parse(fs.readFileSync(candidatePath, "utf8"));
  candidate.snapshot = "fictional-invalid-snapshot";
  fs.writeFileSync(candidatePath, JSON.stringify(candidate));
  assert.equal(run(dir, "fixture", "migration").status, 2);
  assert.deepEqual(names.map((name) => content(dir, name)), prior);
});

test("compare refuses an unsafe Markdown output before replacing its JSON report", (t) => {
  const dir = scratch(t);
  assert.equal(run(dir, "fixture").status, 0);
  const before = content(dir, "report.json");
  const output = join(dir, "out", "report.md");
  const outside = join(dir, "outside.md");
  fs.writeFileSync(outside, "fictional sentinel\n");
  fs.unlinkSync(output);
  fs.symlinkSync(outside, output);
  const candidate = JSON.parse(fs.readFileSync(join(dir, "fixtures", "candidate.json"), "utf8"));
  candidate.config = "changed-candidate";
  fs.writeFileSync(join(dir, "changed.json"), JSON.stringify(candidate));
  assert.equal(run(dir, "compare", "fixtures/base.json", "changed.json").status, 2);
  assert.deepEqual(content(dir, "report.json"), before);
  assert.equal(fs.readFileSync(outside, "utf8"), "fictional sentinel\n");
  assert.equal(fs.lstatSync(output).isSymbolicLink(), true);
});

test("invalid import in a fresh directory does not create an output directory", (t) => {
  const dir = scratch(t);
  assert.equal(run(dir, "import", "does-not-exist.json", "fixtures/suite.json").status, 2);
  assert.equal(fs.existsSync(join(dir, "out")), false);
});

function accessDenied(path, mode) {
  try { fs.accessSync(path, mode); return false; }
  catch (error) {
    if (["EACCES", "EPERM", "EROFS"].includes(error.code)) return true;
    throw error;
  }
}

test("import preflights a read-only existing second output before replacing the first", (t) => {
  const dir = scratch(t);
  assert.equal(run(dir, "import", ...oldPair).status, 0);
  const output = join(dir, "out", "requests.json");
  const previous = [content(dir, "private.json"), content(dir, "requests.json")];
  fs.chmodSync(output, 0o400);
  try {
    if (!accessDenied(output, fs.constants.W_OK)) return t.skip("process can still write chmod 0400");
    const result = run(dir, "import", ...newPair);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /EACCES|EPERM|EROFS/);
    assert.deepEqual([content(dir, "private.json"), content(dir, "requests.json")], previous);
    assert.equal(fs.statSync(output).mode & 0o777, 0o400);
  } finally { fs.chmodSync(output, 0o600); }
});

test("import preflights directory access when a second output is missing", (t) => {
  const dir = scratch(t);
  assert.equal(run(dir, "import", ...oldPair).status, 0);
  const outputDir = join(dir, "out");
  const output = join(outputDir, "requests.json");
  const previous = content(dir, "private.json");
  fs.unlinkSync(output);
  fs.chmodSync(outputDir, 0o500);
  try {
    if (!accessDenied(outputDir, fs.constants.W_OK | fs.constants.X_OK)) return t.skip("process can still write chmod 0500 directory");
    const result = run(dir, "import", ...newPair);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /EACCES|EPERM|EROFS/);
    assert.deepEqual(content(dir, "private.json"), previous);
    assert.equal(fs.existsSync(output), false);
    assert.equal(fs.statSync(outputDir).mode & 0o777, 0o500);
  } finally { fs.chmodSync(outputDir, 0o700); }
});

test("writable existing output files can still be replaced in a non-writable directory", (t) => {
  const dir = scratch(t);
  assert.equal(run(dir, "import", ...oldPair).status, 0);
  const outputDir = join(dir, "out");
  const previous = content(dir, "private.json");
  fs.chmodSync(outputDir, 0o500);
  try {
    if (!accessDenied(outputDir, fs.constants.W_OK | fs.constants.X_OK)) return t.skip("process can still write chmod 0500 directory");
    const result = run(dir, "import", ...newPair);
    assert.equal(result.status, 0, result.stderr);
    assert.notDeepEqual(content(dir, "private.json"), previous);
    const curr = JSON.parse(content(dir, "private.json"));
    const requests = JSON.parse(content(dir, "requests.json"));
    assert.equal(curr.snapshot, requests.snapshot);
    assert.equal(fs.statSync(outputDir).mode & 0o777, 0o500);
  } finally { fs.chmodSync(outputDir, 0o700); }
});

test("a late file-size write failure in a fresh import does not publish a partial batch", (t) => {
  if (process.platform === "win32") return t.skip("requires a shell file-size resource limit");
  const dir = scratch(t);
  const limited = spawnSync("bash", ["-c", 'trap "" XFSZ; ulimit -f 3 && exec "$@"', "casequay-limit", process.execPath, cli, "import", ...oldPair], {cwd:dir, encoding:"utf8"});
  if (limited.error?.code === "ENOENT") return t.skip("bash unavailable");
  assert.equal(limited.status,2,limited.stderr);
  assert.match(limited.stderr,/EFBIG|file too large/i);
  assert.equal(fs.existsSync(join(dir,"out")),false,"a failed staged batch must not publish the fresh output directory");
  assert.deepEqual(fs.readdirSync(dir),["fixtures"],"private staging should be cleaned after a normal write error");
  assert.equal(run(dir,"import",...oldPair).status,0);
  assert.equal(JSON.parse(content(dir,"private.json")).snapshot,JSON.parse(content(dir,"requests.json")).snapshot);
  assert.deepEqual(fs.readdirSync(dir).sort(),["fixtures","out"]);
  for (const name of ["private.json","requests.json"]) {
    const st = fs.statSync(join(dir,"out",name));
    assert.equal(st.nlink,1);
    assert.equal(st.mode & 0o777,0o600);
  }
});
