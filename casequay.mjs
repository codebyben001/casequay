import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  closeSync,
  fstatSync,
  linkSync,
  unlinkSync,
  rmdirSync,
  realpathSync,
  lstatSync,
  accessSync,
  constants,
} from "node:fs";
import { createHash } from "node:crypto";
import { resolve, basename, join } from "node:path";
import { fileURLToPath } from "node:url";
const stages = ["research", "review", "fix"];
function requireThat(ok, msg = "Invalid artifact") {
  if (!ok) throw Error(msg);
}
const label = (s) => typeof s === "string" && /^[a-z][a-z0-9-]{0,47}$/.test(s);
const text = (s) =>
  typeof s === "string" && s.trim().length > 0 && s.length <= 4096;
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function read(p) {
  const st = lstatSync(p);
  requireThat(st.isFile() && st.size <= 1048576, "Expected a small local file");
  return JSON.parse(readFileSync(p, "utf8"));
}
const json = (v) => JSON.stringify(v, null, 2) + "\n";
const hash = (v) => createHash("sha256").update(json(v)).digest("hex");
export function curate(history, suite) {
  requireThat(
    history.version === 1 &&
      Array.isArray(history.records) &&
      label(suite.revision),
  );
  const ids = suite.include;
  requireThat(
    Array.isArray(ids) &&
      ids.length > 0 &&
      ids.length <= 100 &&
      new Set(ids).size === ids.length,
  );
  const cases = ids.map((id) => {
    const matches = history.records.filter((r) => r.id === id);
    requireThat(label(id) && matches.length === 1, "Unknown or ambiguous case");
    const { task, base, sources, proposal, outcome } = matches[0];
    requireThat(
      [task, base, proposal].every(text) &&
        object(sources) &&
        Object.keys(sources).length >= 2 &&
        Object.entries(sources).every(([k, v]) => label(k) && text(v)),
    );
    requireThat(
      object(outcome) &&
        Object.hasOwn(sources, outcome.source) &&
        label(outcome.source) &&
        label(outcome.finding) &&
        text(outcome.patch) &&
        text(outcome.reason),
    );
    const { source, finding, patch, reason } = outcome;
    return {
      id,
      task,
      base,
      sources,
      proposal,
      outcome: { source, finding, patch, reason },
    };
  });
  const revision = suite.revision;
  const requests = cases.flatMap(({ id, task, base, sources, proposal }) =>
    stages.map((stage) => {
      const input = {
        task,
        base,
        sources,
        ...(stage === "review" ? { proposal } : {}),
      };
      return { id, stage, input, visibility: hash({ id, stage, input }) };
    }),
  );
  return {
    revision,
    cases,
    packet: { revision, snapshot: hash({ revision, cases }), requests },
  };
}
const keys = { research: "source", review: "finding", fix: "patch" };
function measure(a, result, expected) {
  if (!result) return { status: "missing", usd: null };
  if (Object.hasOwn(result, "error") && typeof result.error !== "boolean")
    return { status: "error", usd: null };
  if (result.error === true) return { status: "error", usd: null };
  const { value, usd = null } = result;
  if (usd !== null && !(Number.isFinite(usd) && usd >= 0 && usd <= 1e9))
    return { status: "error", usd: null };
  if (value === null) return { status: "missing", usd: null };
  const valid = text(value) && (a.stage === "fix" || label(value));
  if (!valid) return { status: "error", usd: null };
  return { status: value === expected ? "pass" : "fail", value, usd };
}
export function compare(bundle, arms) {
  const { packet, cases } = bundle;
  requireThat(
    arms.length === 2 && arms[0].config !== arms[1].config,
    "Need distinct configurations",
  );
  const maps = arms.map((a) => {
    requireThat(
      a.snapshot === packet.snapshot &&
        label(a.config) &&
        ["synthetic", "reported", "unknown"].includes(a.usage) &&
        Array.isArray(a.results),
      "Configuration or snapshot mismatch",
    );
    const map = new Map();
    for (const r of a.results) {
      const req = packet.requests.find(
        (q) => q.id === r.id && q.stage === r.stage,
      );
      requireThat(
        req && req.visibility === r.visibility && !map.has(req),
        "Duplicate, unknown or mismatched stage",
      );
      requireThat(
        a.usage !== "unknown" || r.usd == null,
        "Unknown usage cannot include USD",
      );
      map.set(req, r);
    }
    return map;
  });
  const rows = packet.requests.map((q) => {
    const outcome = cases.find((c) => c.id === q.id).outcome;
    const expected = outcome[keys[q.stage]];
    const results = maps.map((m) => measure(q, m.get(q), expected));
    const [a, b] = results.map((r) => r.status);
    const change = [a, b].some((s) => s === "error" || s === "missing")
      ? "unpaired"
      : a === b
        ? "stable"
        : a === "pass"
          ? "regression"
          : "improvement";
    return { ...q, expected, reason: outcome.reason, results, change };
  });
  const configurations = arms.map(({ config, usage }, i) => {
    const all = rows.map((r) => r.results[i]);
    return {
      config,
      usage,
      passed: all.filter((r) => r.status === "pass").length,
      measured: all.filter((r) => ["pass", "fail"].includes(r.status)).length,
      usd: all.every((r) => r.usd !== null)
        ? Number(all.reduce((n, r) => n + r.usd, 0).toFixed(9))
        : null,
    };
  });
  return {
    revision: packet.revision,
    snapshot: packet.snapshot,
    configurations,
    rows,
  };
}
export function markdown(report) {
  const { revision, snapshot, configurations, rows } = report;
  return (
    [
      "# CaseQuay · " + revision,
      snapshot,
      ...configurations.map(
        (c) =>
          c.config +
          " · " +
          c.passed +
          " passed / " +
          c.measured +
          " measured · " +
          c.usage +
          " · " +
          (c.usd === null ? "cost unknown" : "USD " + c.usd),
      ),
      "",
      "| Case | Stage | " +
        configurations.map((c) => c.config).join(" | ") +
        " | Change |",
      "|---|---|---|---|---|",
      ...rows.map(
        (r) =>
          "| " +
          [r.id, r.stage, ...r.results.map((x) => x.status), r.change].join(
            " | ",
          ) +
          " |",
      ),
    ].join("\n") + "\n"
  );
}
function main([cmd, ...args]) {
  if (cmd === "gate" && args.length === 2) {
    const report = compare(
      curate(read("fixtures/history.json"), read("fixtures/suite.json")),
      args.map(read),
    );
    console.log(markdown(report));
    if (report.rows.some((r) => ["regression", "unpaired"].includes(r.change)))
      process.exitCode = 1;
    return;
  }
  const pickupFixture = cmd === "fixture" && !args.length;
  const migrationFixture = cmd === "fixture" && args.length === 1 && args[0] === "migration";
  const fixture = pickupFixture || migrationFixture;
  requireThat(
    fixture ||
      (cmd === "import" && args.length === 2) ||
      (cmd === "compare" && args.length === 2),
    "Use fixture | fixture migration | import HISTORY SUITE | compare BASE CANDIDATE | gate BASE CANDIDATE",
  );
  function checkOutputDir() {
    const st = lstatSync("out", { throwIfNoEntry: false });
    requireThat(!st || st.isDirectory());
    return st;
  }
  checkOutputDir();
  const outputs = [];
  function stage(file, s) {
    outputs.push(["out/" + file, s]);
  }
  function checkOutput(p) {
    const st = lstatSync(p, { throwIfNoEntry: false });
    requireThat(!st || (st.isFile() && st.nlink === 1));
    if (st) accessSync(p, constants.W_OK);
    return st;
  }
  function sameEntry(path, expected) {
    const current = lstatSync(path, { throwIfNoEntry: false });
    return current && current.dev === expected.dev && current.ino === expected.ino;
  }
  function publishFresh() {
    // Complete every data write in a private, exclusive sibling first. A
    // write error must not leave a newly published partial case. Final links
    // never replace existing entries; this is not crash/TOCTOU protection.
    const staging = mkdtempSync(".casequay-out-");
    const stagingId = lstatSync(staging);
    const created = [];
    try {
      for (const [p, s] of outputs) {
        requireThat(sameEntry(staging, stagingId), "Staging directory changed");
        const path = join(staging, basename(p));
        const fd = openSync(path, "wx", 0o600);
        try {
          created.push({ path, id: fstatSync(fd), output: p });
          writeFileSync(fd, s);
        } finally { closeSync(fd); }
      }
      // Exclusive mkdir and link refuse a destination that appeared in the
      // meantime. Do not remove published paths on a late link failure.
      mkdirSync("out", { mode: 0o700 });
      const outputId = lstatSync("out");
      for (const { path, id, output } of created) {
        requireThat(sameEntry(staging, stagingId) && sameEntry(path, id) &&
          sameEntry("out", outputId), "Output directory or staging changed");
        linkSync(path, output);
      }
    } finally {
      if (sameEntry(staging, stagingId)) {
        for (const { path, id } of created) {
          if (sameEntry(staging, stagingId) && sameEntry(path, id)) unlinkSync(path);
        }
        if (sameEntry(staging, stagingId)) rmdirSync(staging);
      }
    }
  }
  function publish() {
    // Validate the entire batch before creating or replacing any output.
    // This is a preflight, not a crash-safe multi-file transaction.
    const dir = checkOutputDir();
    let needsCreation = false;
    for (const [p] of outputs) {
      if (!checkOutput(p)) needsCreation = true;
    }
    // Existing writable files can be truncated without parent write access.
    // Creating a missing output needs both write and search access instead.
    if (dir && needsCreation) accessSync("out", constants.W_OK | constants.X_OK);
    if (!dir) return publishFresh();
    for (const [p, s] of outputs) {
      checkOutputDir();
      checkOutput(p);
      writeFileSync(p, s, { mode: 0o600 });
    }
  }
  let bundle;
  if (cmd === "compare") {
    const previous = read("out/private.json");
    bundle = curate(
      { version: 1, records: previous.cases },
      { revision: previous.revision, include: previous.cases.map((c) => c.id) },
    );
    requireThat(
      bundle.packet.snapshot === previous.snapshot,
      "Changed private snapshot",
    );
  } else {
    const [history, suite] = pickupFixture
      ? ["fixtures/history.json", "fixtures/suite.json"]
      : migrationFixture
        ? ["fixtures/migration-history.json", "fixtures/migration-suite.json"]
        : args;
    bundle = curate(read(history), read(suite));
    stage(
      "private.json",
      json({
        revision: bundle.revision,
        cases: bundle.cases,
        snapshot: bundle.packet.snapshot,
      }),
    );
    stage("requests.json", json(bundle.packet));
    if (!fixture) {
      publish();
      console.log("Prepared out/requests.json");
      return;
    }
  }
  const report = compare(
    bundle,
    (pickupFixture
      ? ["fixtures/base.json", "fixtures/candidate.json"]
      : migrationFixture
        ? ["fixtures/migration-base.json", "fixtures/migration-candidate.json"]
        : args
    ).map(read),
  );
  stage("report.json", json(report));
  stage("report.md", markdown(report));
  publish();
  console.log(markdown(report));
}
if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.constructor === Error ? e.message : "Cannot read artifact");
    process.exitCode = 2;
  }
}
