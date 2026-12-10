# GitHub (code, pull requests, checks)

Read the repo with `git` and `gh` as the person. Never push, comment, label, close, merge or rerun anything during an
audit. GitLab and Bitbucket work the same way.

## Look at
- **What changed in the window:** pull requests merged and commits to the release branch, with dates, so verify can
  line up "errors start" with "this shipped".
- **The change that introduced a bug:**
  ```bash
  git log -S '<string from the error or code>' --oneline --since '<comparison start>'
  git log -L '/<function name>/,+40:<file>' --oneline
  git blame -L <start>,<end> <file>
  gh pr view <number> --json title,body,mergedAt,files
  ```
- **Reverts and hotfixes** in the window: what they fixed and whether the numbers recovered.
- **Failing checks:** scheduled workflows and deploy workflows that failed in the window (`gh run list --status
  failure`), not single flaky test runs.
- **Open issues and pull requests** that already describe a finding, so it is not reported as new.
- **Security alerts** (Dependabot, code scanning, secret scanning): only those on code that runs in production, and
  only in the private report.

## Bounded queries
Limit `git log` with `--since` and a path; list at most 50 pull requests. Read a pull request's description and diff
only for findings that point at it.

## Common false alarms
- A flaky test that failed once and passed on the rerun.
- Cancelled workflow runs (a newer push replaced them).
- A commit that touched the line only to reformat it: keep going back to the change that altered behaviour.
