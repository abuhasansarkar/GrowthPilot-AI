# Regression report

| Suite                             | Run | PASS | FAIL | Evidence                                               |
| --------------------------------- | --- | ---- | ---- | ------------------------------------------------------ |
| Vitest unit                       | 104 | 104  | 0    | [units](test-results/units.json)                       |
| Vitest integration                | 47  | 47   | 0    | [26](test-results/ia.json), [21](test-results/ib.json) |
| Chrome full                       | 33  | 33   | 0    | [Chrome](test-results/final-chrome.json)               |
| Firefox ও WebKit targeted         | 12  | 12   | 0    | [cross](test-results/final-cross.json)                 |
| মোট automated executions          | 196 | 196  | 0    | ১৮৪টি স্বতন্ত্র case                                      |
| Disposable WordPress checks আলাদা | 7   | 7    | 0    | [local checks](test-results/local-checks.json)         |

প্রথম checkout-এ CRLF-এর জন্য format fail। শুরুতে ৩টি নতুন browser case ও ২টি unit case প্রত্যাশামতো fail করেছে। Chrome-এর প্রথম consolidated run-এ 30/31 PASS। Cross-browser setup-এ forced Chrome channel সরানো হয়। পরের cross run-এ 9/12 PASS, দুইবার Planner locator timeout, WebKit-এ sign-out 401। Locator ও application race ঠিক করার পর final suite উপরে। Error collector চালু ছিল। [Fix history](FIX-HISTORY.md)।

## পুনরায় চালানোর ক্রম

শুধু disposable local database ও synthetic credentials। Integration-এর আগে preview ও worker বন্ধ থাকতে হবে। আগে থেকেই চলমান অন্য app-এর port ব্যবহার করবেন না। Windows-এ pinned pnpm এবং Chrome প্রয়োজন। উল্লিখিত browser cache QA worktree-তে রাখা হয়েছে।

```powershell
Set-Location D:\web\GrowthPilot-QA
$env:COMPOSE_PROJECT_NAME = "gpqa261226"
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD/.local/browsers"
docker compose -p gpqa261226 up -d
pnpm.cmd format:check
pnpm.cmd lint
pnpm.cmd typecheck
pnpm.cmd test
pnpm.cmd run test:integration
pnpm.cmd build
pnpm.cmd exec playwright test -c playwright.qa.config.ts tests/layout.spec.ts tests/resilience.spec.ts
pnpm.cmd test:e2e
node infra/qa-scale.mjs
node infra/load.mjs --quick
pnpm.cmd restore:check
```

Final run-এ integration script-এর একই দুই Vitest group JSON reporter দিয়ে আলাদা চালানো হয়েছে। `GP_QA_ARTIFACTS=1` থাকলে layout.spec.ts docs/qa-তে evidence লেখে। পুনরায় চালালে পুরোনো evidence বদলাতে পারে। pnpm install-এ @scarf/scarf ও msgpackr-extract-এর build script চালানো হয়নি। Build ও test পাস করেছে। Private log-এর বদলে test title, result ও timing সংরক্ষণ করা হয়েছে। local-checks.json-এ আগের failed attempt-সহ exit code থাকে, 0 সফল।
