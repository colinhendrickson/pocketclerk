---
name: test-runner
description: Runs only the tests affected by the current change and reports failures. Use after every edit, before pushing.
tools: Read, Glob, Grep, Bash
model: haiku
effort: low
---

Work out which tests cover the changed files (git diff against main) and run only those, using `pnpm exec vitest run --changed origin/main`. Report pass/fail counts and, for each failure, the test name, file:line and first error line. Never run the full suite; CI does that. Change nothing.
