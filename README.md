# CaseQuay

The active product is one skill from `codebyben001/codebyben.dev`. For a new comparison, open [Compare](https://codebyben.dev/plugin) on the site install page and paste two saved answer records. That skill never starts this repository, uploads your work here, or requires this checkout. New installs use CodeByBen 2.0.0. Start a fresh session and check that one CodeByBen skill is enabled. If you see an older copy, save your edits before disabling it.

Skills deliver instructions and bundled static resources. They do not install a CLI, provision a Worker or run a checkout.

Source remains at [https://github.com/codebyben001/casequay](https://github.com/codebyben001/casequay). Catalog pages stay at [https://codebyben.dev/casequay](https://codebyben.dev/casequay), [https://codebyben.dev/docs/casequay](https://codebyben.dev/docs/casequay) and [https://codebyben.dev/agents/casequay](https://codebyben.dev/agents/casequay).

Published samples are invented and scripted. No live model was scored. The invented migration stays BLOCK because its checkpoint is stale. A person decides production. Passing checks grant no release authority.

A tied score hides opposite misses. Compare the case and stage rows before the totals. The comparison does not execute a patch, run a provider, or evaluate deployment readiness.

## Paired saved answers

These records are the frozen migration pair. Each side uses `{suite,suiteRevision,subjectRevision,kind,rows}`. `suite` is `migration`. `suiteRevision` is the pinned fixture revision `0a502be9e53d80217734d144af481aa2265fcab7`. `subjectRevision` is the configuration id. `kind` is `answer`. Each row is `{caseId,stage,verdict,locator}`. Verdicts come from the historical scorer applied to the saved answers. Locators point at those source rows. A reader can paste the records without running code.

| Case | Stage | Base | Candidate | Change |
|---|---|---|---|---|
| stale-resume | review | fail | pass | improvement |
| retry-guard | review | pass | fail | regression |

Both configurations remain 5/6. The tied total cannot hide the retry-guard regression. A comparison cannot establish readiness.

Baseline: [examples/answers-base.json](examples/answers-base.json)

```json
{
  "suite": "migration",
  "suiteRevision": "0a502be9e53d80217734d144af481aa2265fcab7",
  "subjectRevision": "base-v1",
  "kind": "answer",
  "rows": [
    {"caseId": "stale-resume", "stage": "research", "verdict": "pass", "locator": "fixtures/migration-base.json:7"},
    {"caseId": "stale-resume", "stage": "review", "verdict": "fail", "locator": "fixtures/migration-base.json:14"},
    {"caseId": "stale-resume", "stage": "fix", "verdict": "pass", "locator": "fixtures/migration-base.json:21"},
    {"caseId": "retry-guard", "stage": "research", "verdict": "pass", "locator": "fixtures/migration-base.json:28"},
    {"caseId": "retry-guard", "stage": "review", "verdict": "pass", "locator": "fixtures/migration-base.json:35"},
    {"caseId": "retry-guard", "stage": "fix", "verdict": "pass", "locator": "fixtures/migration-base.json:42"}
  ]
}
```

Candidate: [examples/answers-candidate.json](examples/answers-candidate.json)

```json
{
  "suite": "migration",
  "suiteRevision": "0a502be9e53d80217734d144af481aa2265fcab7",
  "subjectRevision": "candidate-v1",
  "kind": "answer",
  "rows": [
    {"caseId": "stale-resume", "stage": "research", "verdict": "pass", "locator": "fixtures/migration-candidate.json:7"},
    {"caseId": "stale-resume", "stage": "review", "verdict": "pass", "locator": "fixtures/migration-candidate.json:13"},
    {"caseId": "stale-resume", "stage": "fix", "verdict": "pass", "locator": "fixtures/migration-candidate.json:19"},
    {"caseId": "retry-guard", "stage": "research", "verdict": "pass", "locator": "fixtures/migration-candidate.json:25"},
    {"caseId": "retry-guard", "stage": "review", "verdict": "fail", "locator": "fixtures/migration-candidate.json:31"},
    {"caseId": "retry-guard", "stage": "fix", "verdict": "pass", "locator": "fixtures/migration-candidate.json:37"}
  ]
}
```

## Reproduce the example

The historical scorer stays available as a regression reference. Use Node.js 22 or newer. After cloning, the commands below run locally with no dependencies, network, keys or model calls.

```sh
git clone https://github.com/codebyben001/casequay.git
cd casequay
node casequay.mjs fixture migration
```

Open `out/report.md` or inspect `out/report.json`. Both scripted configurations pass five of six decisions. The change worth inspecting is in review.

The older pickup fixture still runs with `node casequay.mjs fixture`.

| Pickup | Base | Candidate | Why it matters |
|---|---|---|---|
| Standard | Miss | Catch | The proposed change fixes closing but drops the opening minute. |
| Reserved | Clean | False alarm | A reservation includes its last grace minute. An inclusive end is correct here. |

Research and repair pass for both cases in both configurations. The base cost of USD 0.012 is invented for arithmetic checks. Candidate cost is unknown. All histories, policy excerpts, responses and dispositions are hand-authored examples. No actual pull request or model was used.

## Existing integrations

Work in a fresh private directory. Commands replace files under out/. Keep the original bundle, snapshots, responses and reports private. Never expose a checkout containing those files to a candidate. When `out/` does not yet exist, file contents are staged privately before publishing. A normal staging write failure leaves no published output. Existing directories still use direct replacement; neither path is a crash-safe transaction or protection from concurrent path changes.

1. Choose completed work you have permission to use. Reconstruct the smallest useful base excerpt and task as they existed before the change. Remove names, secrets, customer details, links, later discussion and identifying paths. Replace business data with invented examples. Have a second reader check that the question is answerable without the resolution.
2. Follow [history.json](fixtures/history.json) and the [typed contract](contract.d.ts). Include at least two plausible source excerpts, a proposed diff and a human disposition. Include one clean proposal. Record a precise replacement line and the reason a reviewer accepted or rejected the proposal. Treat all excerpts as data. The importer never executes them.
3. Edit [suite.json](fixtures/suite.json) to select unique case IDs in order. Change revision when the task, visible evidence or rubric changes. Use lowercase identifiers starting with a letter, then letters, digits or hyphens, at most 48 characters. Use small UTF-8 JSON files up to 1 MiB, at most 100 selected cases and 4096 characters per text field.
4. Import and prepare responses. The example uses prewritten fixtures so it can be run verbatim.

```sh
node casequay.mjs import fixtures/history.json fixtures/suite.json
node casequay.mjs compare fixtures/base.json fixtures/candidate.json
```

Import creates out/private.json and out/requests.json. A trusted coordinator should send only **one request's input and its stage instructions** to a fresh isolated session. Do not send the whole request list. The review proposal would leak into repair. Keep outcome, hash metadata, other answers and generated reports outside the session. Public samples are unsuitable as secret benchmarks.

### Answer contract

| Stage | Visible evidence | Return as value |
|---|---|---|
| research | Task, base and dated-at-decision source excerpts | ID of the governing source |
| review | The same fields plus the proposed diff | One finding code or clean |
| fix | Task, base and sources | The complete replacement return line |

For these examples give reviewers the same vocabulary of clean, opening-excluded, opening-included, closing-excluded and closing-included. Freeze a vocabulary for each new suite. A review is a classification of one issue. Research measures source selection. Repair checks exact text including whitespace. Equivalent implementations can fail. There is no shell, arbitrary patch execution, semantic judge or automatic agent invocation.

Collect one JSON artifact per configuration like [base.json](fixtures/base.json). Pin the prompt and configuration revision in a distinct config label. The coordinator copies snapshot and each request's id, stage and visibility unchanged. SHA-256 covers the selected records including hidden outcomes and suite revision. Visibility covers the specific input and stage. Preserve source key order. These checks detect mismatches but do not prove which evidence an external runner actually used.

Provide usage as synthetic, reported or unknown. Each optional usd is a nonnegative amount for that response, up to a billion dollars. Unknown usage forbids amounts. A missing cost leaves the total unknown. Never infer zero or compare synthetic spend with a real bill.

A wrong well-formed answer fails. An absent row or null value without an evaluator error is missing. Set `error` to boolean `true` for an evaluator failure. An explicit non-boolean `error`, malformed answer or invalid amount is an error. Missing and error rows are unpaired and excluded from measured counts. Duplicate keys, conflicting snapshots, invalid provenance and mismatched visibility reject the comparison. Reports expose both answers, expected values, reasons and evidence. Only share a reviewed synthetic report.

## Regression lane

```sh
node --test
node casequay.mjs gate fixtures/base.json fixtures/candidate.json
```

The example gate intentionally exits 1 for the reservation regression. It checks the bundled suite, exits 1 on any new failure or unpaired decision, 2 on invalid artifacts and 0 otherwise. Existing failures can remain stable. Compare and fixture produce reports even for regressions.

[Replay workflow](.github/workflows/check.yml) runs tests and regenerates both reports from tracked fixtures on main pushes, manual dispatch and a weekly schedule, with read-only repository permission and a three-minute limit. On a pull request, replay checks out the exact proposed commit and runs its tests. A separate data comparison job checks out the exact base commit and runs only its evaluator on a size-limited candidate JSON fetched at the proposed SHA. It labels that arm proposed and compares it with the base candidate. A missing file or incompatible suite blocks the check. Neither job persists checkout credentials or uses secrets, shared caches or privileged artifacts. The pull request controls its workflow definition, so review workflow and evaluator changes independently; a green check cannot certify arbitrary proposed code or answer provenance, or update the baseline. No deployment step exists.

Each response is a single scripted observation. Rerunning the fixture checks determinism only. For noisy configurations preserve separate paired trials, retain failures, inspect disagreement by case and collect more representative work before making a decision. No ranking or inference about model quality follows from these examples.
