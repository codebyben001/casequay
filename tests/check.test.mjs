import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { curate, compare } from "../casequay.mjs";
const read = (n) => JSON.parse(fs.readFileSync("fixtures/" + n + ".json"));
const bundle = curate(read("history"), read("suite"));
const base = read("base");
const result = (b = read("candidate")) => compare(bundle, [base, b]);
test("proposal only in review, no disposition in requests", () => {
  for (const r of bundle.packet.requests) {
    assert.deepEqual(Object.keys(r.input), [
      "task",
      "base",
      "sources",
      ...(r.stage === "review" ? ["proposal"] : []),
    ]);
    assert.ok(!JSON.stringify(r.input).includes("opening-excluded"));
  }
});
test("suite pins both outcomes and evidence", () => {
  for (const field of ["task", "outcome"]) {
    const h = read("history");
    if (field === "task") h.records[0].task += "!";
    else h.records[0].outcome.reason += "!";
    assert.throws(() =>
      compare(curate(h, read("suite")), [base, read("candidate")]),
    );
  }
  assert.throws(() =>
    curate(read("history"), { revision: "x", include: ["closing", "closing"] }),
  );
});
test("same score hides a new false alarm and a catch", () => {
  const r = result();
  assert.deepEqual(
    r.configurations.map((c) => c.passed),
    [5, 5],
  );
  assert.deepEqual(
    r.rows
      .filter((x) => x.change !== "stable")
      .map((x) => [x.id, x.stage, x.change]),
    [
      ["closing", "review", "improvement"],
      ["grace", "review", "regression"],
    ],
  );
  assert.deepEqual(
    r.configurations.map((c) => c.usd),
    [0.012, null],
  );
});
test("missing and malformed results remain unpaired", () => {
  const b = read("candidate");
  b.results.shift();
  b.results[0].value = {};
  const r = result(b);
  assert.deepEqual(
    r.rows.slice(0, 2).map((x) => x.results[1].status),
    ["missing", "error"],
  );
  assert.equal(r.configurations[1].measured, 4);
  assert.equal(r.rows.filter((x) => x.change === "unpaired").length, 2);
});
test("reject duplicates and mismatched evidence", () => {
  const b = read("candidate");
  b.results.push(b.results[0]);
  assert.throws(() => result(b));
  b.results.pop();
  b.results[0].visibility = "other";
  assert.throws(() => result(b));
});
test("never assume free usage", () => {
  const b = read("candidate");
  b.results[0].usd = 0;
  assert.throws(() => result(b));
  b.usage = "reported";
  assert.equal(result(b).configurations[1].usd, null);
  for (const x of b.results) x.usd = 0;
  assert.equal(result(b).configurations[1].usd, 0);
  b.results[1].usd = -1;
  assert.equal(result(b).rows[1].results[1].status, "error");
});
test("gate catches the intentional regression", () => {
  const gate = spawnSync(process.execPath, [
    "casequay.mjs",
    "gate",
    "fixtures/base.json",
    "fixtures/candidate.json",
  ]);
  assert.equal(gate.status, 1);
  assert.match(String(gate.stdout), /grace .*regression/);
});
test("reported evaluator error overrides any answer", () => {
  const b = read("candidate");
  b.results[0].error = true;
  assert.equal(result(b).rows[0].results[1].status, "error");
});
test("migration fixture ties the score and splits the review misses", () => {
  const history = JSON.parse(fs.readFileSync("fixtures/migration-history.json", "utf8"));
  const suite = JSON.parse(fs.readFileSync("fixtures/migration-suite.json", "utf8"));
  const report = compare(curate(history, suite), [
    JSON.parse(fs.readFileSync("fixtures/migration-base.json", "utf8")),
    JSON.parse(fs.readFileSync("fixtures/migration-candidate.json", "utf8")),
  ]);
  assert.deepEqual(
    report.configurations.map((c) => c.passed),
    [5, 5],
  );
  const review = (id) => report.rows.find((row) => row.id === id && row.stage === "review");
  assert.equal(review("stale-resume").change, "improvement");
  assert.equal(review("retry-guard").change, "regression");
  const printed = spawnSync(process.execPath, ["casequay.mjs", "fixture", "migration"], {
    encoding: "utf8",
  });
  assert.equal(printed.status, 0);
  assert.match(printed.stdout, /migration-v1/);
  assert.match(printed.stdout, /stale-resume \| review \| fail \| pass \| improvement/);
  assert.match(printed.stdout, /retry-guard \| review \| pass \| fail \| regression/);
});

test("gate accepts identical decisions under a new revision", (t) => {
  const dir = fs.mkdtempSync("check-");
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const b = read("base");
  b.config = "repeat";
  fs.writeFileSync(dir + "/repeat.json", JSON.stringify(b));
  assert.equal(
    spawnSync(process.execPath, [
      "casequay.mjs",
      "gate",
      "fixtures/base.json",
      dir + "/repeat.json",
    ]).status,
    0,
  );
});
