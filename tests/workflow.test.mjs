import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const workflow = fs.readFileSync(".github/workflows/check.yml", "utf8");
const exactReplay = [
  "    runs-on: ubuntu-latest",
  "    timeout-minutes: 3",
  "    steps:",
  "      - uses: actions/checkout@v4",
  "        with:",
  "          ref: ${{ github.event.pull_request.head.sha || github.sha }}",
  "          persist-credentials: false",
  "      - name: Replay exact checkout",
  "        env:",
  "          EXPECTED_SHA: ${{ github.event.pull_request.head.sha || github.sha }}",
  "        run: |",
  "          set -euo pipefail",
  '          [[ "$EXPECTED_SHA" =~ ^[0-9a-f]{40}$ ]] || exit 1',
  '          test "$(git rev-parse HEAD)" = "$EXPECTED_SHA" || exit 1',
  '          printf \'Replay checkout %s\\n\' "$EXPECTED_SHA"',
  "          node --test",
  "          node casequay.mjs fixture migration",
  "          node casequay.mjs fixture",
  "          cmp out/report.json demo/report.json",
  "          cmp out/report.md demo/report.md",
  "          node scripts/privacy-check.mjs",
].join("\n");
const exactComparison = [
  "    if: github.event_name == 'pull_request'",
  "    runs-on: ubuntu-latest",
  "    timeout-minutes: 3",
  "    steps:",
  "      - uses: actions/checkout@v4",
  "        with:",
  "          ref: ${{ github.event.pull_request.base.sha }}",
  "          persist-credentials: false",
  "      - name: Compare proposed response data with the trusted candidate",
  "        env:",
  "          BASE_SHA: ${{ github.event.pull_request.base.sha }}",
  "          HEAD_SHA: ${{ github.event.pull_request.head.sha }}",
  "        run: |",
  "          set -euo pipefail",
  '          [[ "$BASE_SHA" =~ ^[0-9a-f]{40}$ ]] || exit 1',
  '          [[ "$HEAD_SHA" =~ ^[0-9a-f]{40}$ ]] || exit 1',
  '          test "$(git rev-parse HEAD)" = "$BASE_SHA" || exit 1',
  '          printf \'Data comparison base %s, proposed %s\\n\' "$BASE_SHA" "$HEAD_SHA"',
  '          curl -fsS --proto \'=https\' --max-time 20 --max-filesize 1048576 "https://raw.githubusercontent.com/codebyben001/casequay/$HEAD_SHA/fixtures/candidate.json" -o "$RUNNER_TEMP/proposed.json"',
  '          node -e "const fs=require(\'fs\'),p=process.argv[1],v=JSON.parse(fs.readFileSync(p));v.config=\'proposed\';fs.writeFileSync(p,JSON.stringify(v))" "$RUNNER_TEMP/proposed.json"',
  '          node casequay.mjs gate fixtures/candidate.json "$RUNNER_TEMP/proposed.json"',
].join("\n");
const header = [
  "name: Replay",
  "on:",
  "  push:",
  "    branches: [main]",
  "  workflow_dispatch:",
  "  schedule:",
  "    - cron: '17 6 * * 2'",
  "  pull_request:",
  "    branches: [main]",
  "permissions:",
  "  contents: read",
  "jobs:",
].join("\n");

// Deliberate allowlist: any new trigger, privilege, action, checkout or command
// requires review of this contract. This is not a trusted attestation of PR code.
function assertWorkflow(source) {
  const expected = `${header}\n  replay:\n${exactReplay}\n  compare-data:\n${exactComparison}\n`;
  assert.equal(source, expected);
}

test("workflow separates exact-head replay from base-only data comparison", () => {
  assertWorkflow(workflow);
});

test("workflow contract rejects privilege, event and checkout regressions", () => {
  const changes = [
    ["  pull_request:\n", "  pull_request_target:\n"],
    ["  contents: read", "  contents: write"],
    ["          persist-credentials: false", "          persist-credentials: true"],
    ["ref: ${{ github.event.pull_request.head.sha || github.sha }}", "ref: ${{ github.sha }}"],
    ["ref: ${{ github.event.pull_request.base.sha }}", "ref: ${{ github.event.pull_request.head.sha }}"],
    ['          node casequay.mjs gate fixtures/candidate.json "$RUNNER_TEMP/proposed.json"', "          node --test"],
    ["      - uses: actions/checkout@v4", "      - uses: actions/cache@v4"],
    ["    timeout-minutes: 3", "    timeout-minutes: 3\n    env:\n      TOKEN: ${{ secrets.SECRET }}"],
  ];
  for (const [before, after] of changes) {
    assert.ok(workflow.includes(before));
    assert.throws(() => assertWorkflow(workflow.replace(before, after)));
  }
});

test("comparison shell refuses malformed SHA and wrong base before fetching", (t) => {
  assertWorkflow(workflow);
  const dir = fs.mkdtempSync(join(tmpdir(), "casequay-fetch-guard-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const base = "a".repeat(40), head = "b".repeat(40);
  const marker = join(dir, "curl-called");
  fs.writeFileSync(join(dir, "git"), `#!/bin/sh\nprintf '%s\\n' '${base}'\n`, { mode: 0o700 });
  fs.writeFileSync(join(dir, "curl"), '#!/bin/sh\ntouch "$RUNNER_TEMP/curl-called"\nexit 99\n', { mode: 0o700 });
  const run = workflow.split("\n  compare-data:\n")[1].split("        run: |\n")[1].replace(/^          /gm, "");
  const check = (BASE_SHA, HEAD_SHA) => spawnSync("bash", ["-c", run], {
    env: { PATH: `${dir}:/usr/bin:/bin`, RUNNER_TEMP: dir, BASE_SHA, HEAD_SHA },
    encoding: "utf8",
  }).status;
  for (const [b, h] of [["invalid", head], [base, "invalid"], ["c".repeat(40), head]]) {
    assert.equal(check(b, h), 1);
    assert.equal(fs.existsSync(marker), false);
  }
  assert.equal(check(base, head), 99); // Valid input reaches the local sentinel, never the network.
  assert.equal(fs.existsSync(marker), true);
});

test("replay shell refuses malformed SHA and wrong checkout before testing", (t) => {
  assertWorkflow(workflow);
  const dir = fs.mkdtempSync(join(tmpdir(), "casequay-replay-guard-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const head = "a".repeat(40), marker = join(dir, "node-called");
  fs.writeFileSync(join(dir, "git"), `#!/bin/sh\nprintf '%s\\n' '${head}'\n`, { mode: 0o700 });
  fs.writeFileSync(join(dir, "node"), '#!/bin/sh\ntouch "$RUNNER_TEMP/node-called"\nexit 99\n', { mode: 0o700 });
  const run = workflow.split("\n  replay:\n")[1].split("\n  compare-data:\n")[0].split("        run: |\n")[1].replace(/^          /gm, "");
  const check = (EXPECTED_SHA) => spawnSync("bash", ["-c", run], {
    env: { PATH: `${dir}:/usr/bin:/bin`, RUNNER_TEMP: dir, EXPECTED_SHA },
    encoding: "utf8",
  }).status;
  for (const invalid of ["invalid", "b".repeat(40)]) {
    assert.equal(check(invalid), 1);
    assert.equal(fs.existsSync(marker), false);
  }
  assert.equal(check(head), 99); // Valid checkout reaches the local sentinel.
  assert.equal(fs.existsSync(marker), true);
});

test("base fixture data gate accepts identical saved decisions and fails closed on regressions", (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), "casequay-data-gate-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const candidate = JSON.parse(fs.readFileSync("fixtures/candidate.json", "utf8"));
  const proposed = join(dir, "proposed.json");
  const gate = (data) => {
    fs.writeFileSync(proposed, JSON.stringify({ ...data, config: "proposed" }));
    return spawnSync(process.execPath, ["casequay.mjs", "gate", "fixtures/candidate.json", proposed], { encoding: "utf8" });
  };
  assert.equal(gate(candidate).status, 0);
  const changed = structuredClone(candidate);
  changed.results[0].value = "not-a-source";
  const regression = gate(changed);
  assert.equal(regression.status, 1);
  assert.match(regression.stdout, /regression/);
  const missing = structuredClone(candidate);
  missing.results.shift();
  assert.equal(gate(missing).status, 1);
  const mismatched = { ...candidate, snapshot: "wrong" };
  assert.equal(gate(mismatched).status, 2);
});
