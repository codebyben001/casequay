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
test("malformed explicit evaluator error flags cannot pass the comparison or gate", (t) => {
  const dir = fs.mkdtempSync("check-error-");
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const cases = [
    ["absent", undefined, "pass", "stable", 6, 0],
    ["false", false, "pass", "stable", 6, 0],
    ["true", true, "error", "unpaired", 5, 1],
    ["string-true", "true", "error", "unpaired", 5, 1],
    ["string-false", "false", "error", "unpaired", 5, 1],
    ["number", 1, "error", "unpaired", 5, 1],
    ["null", null, "error", "unpaired", 5, 1],
    ["object", {}, "error", "unpaired", 5, 1],
  ];
  const target = (row) => row.id === "grace" && row.stage === "review";
  const observed = cases.map(([name, error]) => {
    const candidate = read("base");
    candidate.config = "repeat";
    if (error !== undefined) candidate.results.find(target).error = error;
    const path = dir + "/" + name + ".json";
    fs.writeFileSync(path, JSON.stringify(candidate));
    // Both paths consume the same ordinary JSON artifact.
    const report = result(JSON.parse(fs.readFileSync(path, "utf8")));
    const row = report.rows.find(target);
    const gate = spawnSync(process.execPath, [
      "casequay.mjs",
      "gate",
      "fixtures/base.json",
      path,
    ]);
    if (row.results[1].status === "error") assert.equal(row.results[1].usd, null);
    return [
      name,
      row.results[1].status,
      row.change,
      report.configurations[1].measured,
      gate.status,
    ];
  });
  assert.deepEqual(
    observed,
    cases.map(([name, , ...expected]) => [name, ...expected]),
  );
});

test("null value remains missing unless an evaluator error is explicit", () => {
  const b = read("base");
  b.config = "repeat";
  b.results[0].value = null;
  assert.equal(result(b).rows[0].results[1].status, "missing");
  b.results[0].error = false;
  assert.equal(result(b).rows[0].results[1].status, "missing");
  b.results[0].error = true;
  assert.equal(result(b).rows[0].results[1].status, "error");
  b.results[0].error = "false";
  assert.equal(result(b).rows[0].results[1].status, "error");
});

test("invalid USD is an error even when the answer is null", (t) => {
  const dir = fs.mkdtempSync("check-null-usd-");
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const runner = fs.realpathSync("casequay.mjs");
  const cwd = fs.realpathSync(dir);
  const history = fs.realpathSync("fixtures/history.json");
  const suite = fs.realpathSync("fixtures/suite.json");
  const baseline = fs.realpathSync("fixtures/base.json");
  const target = (row) => row.id === "closing" && row.stage === "research";
  const run = (args, workspace = cwd) =>
    spawnSync(process.execPath, [runner, ...args], { cwd: workspace, encoding: "utf8" });
  assert.equal(run(["import", history, suite]).status, 0);
  const cases = [
    ["absent", undefined, "missing"],
    ["null", null, "missing"],
    ["zero", 0, "missing"],
    ["maximum", 1e9, "missing"],
    ["negative", -1, "error"],
    ["too-large", 1e9 + 1, "error"],
    ["string", "0", "error"],
    ["boolean", false, "error"],
    ["object", {}, "error"],
  ];
  const observed = cases.map(([name, usd]) => {
    const candidate = read("base");
    candidate.config = "repeat";
    candidate.usage = "reported";
    const answer = candidate.results.find(target);
    answer.value = null;
    answer.error = false;
    delete answer.usd;
    if (usd !== undefined) answer.usd = usd;
    const path = `${cwd}/${name}.json`;
    fs.writeFileSync(path, JSON.stringify(candidate));
    const compared = run(["compare", baseline, path]);
    assert.equal(compared.status, 0);
    const report = JSON.parse(fs.readFileSync(`${cwd}/out/report.json`, "utf8"));
    const row = report.rows.find(target);
    const gate = run(["gate", baseline, path], process.cwd());
    const line = gate.stdout.split("\n").find((text) => text.startsWith("| closing | research |"));
    assert.equal(row.results[1].usd, null);
    assert.equal(report.configurations[1].usd, null);
    assert.equal(report.configurations[1].measured, 5);
    assert.equal(row.change, "unpaired");
    assert.equal(gate.status, 1);
    return [name, row.results[1].status, line];
  });
  assert.deepEqual(
    observed,
    cases.map(([name, , expected]) => [
      name,
      expected,
      `| closing | research | pass | ${expected} | unpaired |`,
    ]),
  );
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

const suiteRevision = "0a502be9e53d80217734d144af481aa2265fcab7";
function sourceLocator(path, caseId, stage) {
  const lines = fs.readFileSync(path, "utf8").split(/\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes(`"id": "${caseId}"`)) continue;
    const block = lines.slice(i, i + 3).join("\n");
    if (block.includes(`"stage": "${stage}"`)) return `${path}:${i + 1}`;
  }
  throw Error(`Missing ${caseId} ${stage} in ${path}`);
}
function answersFromScore(report, arm, sourcePath, subjectRevision) {
  return {
    suite: "migration",
    suiteRevision,
    subjectRevision,
    kind: "answer",
    rows: report.rows.map((row) => ({
      caseId: row.id,
      stage: row.stage,
      verdict: row.results[arm].status,
      locator: sourceLocator(sourcePath, row.id, row.stage),
    })),
  };
}
function rowIdentity(rows) {
  return rows
    .map((row) => [row.caseId, row.stage, row.verdict])
    .sort((a, b) => a.join("\0").localeCompare(b.join("\0")));
}
test("paired saved answers match the historical migration score", () => {
  const history = JSON.parse(fs.readFileSync("fixtures/migration-history.json", "utf8"));
  const suite = JSON.parse(fs.readFileSync("fixtures/migration-suite.json", "utf8"));
  const baseArm = JSON.parse(fs.readFileSync("fixtures/migration-base.json", "utf8"));
  const candidateArm = JSON.parse(
    fs.readFileSync("fixtures/migration-candidate.json", "utf8"),
  );
  const report = compare(curate(history, suite), [baseArm, candidateArm]);
  const expectedBase = answersFromScore(
    report,
    0,
    "fixtures/migration-base.json",
    baseArm.config,
  );
  const expectedCandidate = answersFromScore(
    report,
    1,
    "fixtures/migration-candidate.json",
    candidateArm.config,
  );
  const shippedBase = JSON.parse(fs.readFileSync("examples/answers-base.json", "utf8"));
  const shippedCandidate = JSON.parse(
    fs.readFileSync("examples/answers-candidate.json", "utf8"),
  );
  assert.deepEqual(shippedBase, expectedBase);
  assert.deepEqual(shippedCandidate, expectedCandidate);
  for (const record of [shippedBase, shippedCandidate]) {
    assert.deepEqual(Object.keys(record), [
      "suite",
      "suiteRevision",
      "subjectRevision",
      "kind",
      "rows",
    ]);
    assert.equal(record.suite, "migration");
    assert.equal(record.suiteRevision, suiteRevision);
    assert.equal(record.kind, "answer");
    assert.notEqual(record.suiteRevision, baseArm.snapshot);
    assert.notEqual(record.suiteRevision, candidateArm.snapshot);
    for (const row of record.rows) {
      assert.deepEqual(Object.keys(row), ["caseId", "stage", "verdict", "locator"]);
      assert.ok(["pass", "fail"].includes(row.verdict));
    }
  }
  assert.equal(shippedBase.subjectRevision, "base-v1");
  assert.equal(shippedCandidate.subjectRevision, "candidate-v1");
  assert.deepEqual(
    report.configurations.map((c) => [c.passed, c.measured]),
    [
      [5, 6],
      [5, 6],
    ],
  );
  const review = (id) =>
    report.rows.find((row) => row.id === id && row.stage === "review");
  assert.equal(review("stale-resume").change, "improvement");
  assert.equal(review("retry-guard").change, "regression");
  assert.equal(
    shippedCandidate.rows.find(
      (row) => row.caseId === "retry-guard" && row.stage === "review",
    ).verdict,
    "fail",
  );
  assert.equal(
    shippedBase.rows.filter((row) => row.verdict === "pass").length,
    shippedCandidate.rows.filter((row) => row.verdict === "pass").length,
  );
  const readme = fs.readFileSync("README.md", "utf8");
  const tableAt = readme.indexOf("| stale-resume | review | fail | pass | improvement |");
  const totalsAt = readme.indexOf("Both configurations remain 5/6");
  assert.ok(tableAt >= 0 && totalsAt > tableAt);
  assert.match(readme, /cannot establish readiness/);
  assert.match(readme, /https:\/\/codebyben\.dev\/plugin/);
  assert.doesNotMatch(readme, /npx /);
  assert.doesNotMatch(readme, /npm /);
});
test("reordering source rows keeps paired answer identity", () => {
  const history = JSON.parse(fs.readFileSync("fixtures/migration-history.json", "utf8"));
  const suite = JSON.parse(fs.readFileSync("fixtures/migration-suite.json", "utf8"));
  const baseArm = JSON.parse(fs.readFileSync("fixtures/migration-base.json", "utf8"));
  const candidateArm = JSON.parse(
    fs.readFileSync("fixtures/migration-candidate.json", "utf8"),
  );
  const original = compare(curate(history, suite), [baseArm, candidateArm]);
  const reversedBase = { ...baseArm, results: [...baseArm.results].reverse() };
  const reversedCandidate = {
    ...candidateArm,
    results: [...candidateArm.results].reverse(),
  };
  const reordered = compare(curate(history, suite), [
    reversedBase,
    reversedCandidate,
  ]);
  assert.deepEqual(
    rowIdentity(
      original.rows.map((row) => ({
        caseId: row.id,
        stage: row.stage,
        verdict: row.results[0].status,
      })),
    ),
    rowIdentity(
      reordered.rows.map((row) => ({
        caseId: row.id,
        stage: row.stage,
        verdict: row.results[0].status,
      })),
    ),
  );
  assert.deepEqual(
    rowIdentity(
      original.rows.map((row) => ({
        caseId: row.id,
        stage: row.stage,
        verdict: row.results[1].status,
      })),
    ),
    rowIdentity(
      reordered.rows.map((row) => ({
        caseId: row.id,
        stage: row.stage,
        verdict: row.results[1].status,
      })),
    ),
  );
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
