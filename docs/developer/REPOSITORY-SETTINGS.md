# Repository settings and credentials

The process authority is [DEVELOPMENT-STANDARD.md](DEVELOPMENT-STANDARD.md). This page records the GitHub settings
that enforce it, the proposed changes and the credential model. The settings below were read through the GitHub API
on December 7, 2026. A change counts as applied only when a later read-back records it here.

## Settings: current and proposed

| Setting | Current (read December 7, 2026) | Proposed | Why | Status |
| --- | --- | --- | --- | --- |
| Visibility | Public | Unchanged | Public on purpose (owner confirmation, December 6, 2026) | Kept |
| Pull request before merging | Required, 0 approvals, stale approvals dismissed | Unchanged | A single owner cannot approve their own PR; owner authorization stays a process rule | Kept |
| Required checks | **Full gate**, **PR format** (GitHub Actions, app 15368); branch must be up to date | Add **Windows recovery** (the always-reported aggregate, app 15368) and **CodeQL** (GitHub Advanced Security, app 57789) | Both report on every PR; a PR could merge with either failing. The aggregate reported on main `bca12d1`, `2af8aff` and on PRs #665–#667 | **Approved, not yet applied** |
| Enforce for administrators | On | Unchanged | No administrator bypass | Kept |
| Conversation resolution | Required | Unchanged | | Kept |
| Force push, deletion of main | Blocked | Unchanged | | Kept |
| Linear history, signed commits | Off | Unchanged | The process uses merge commits; signing is not yet set up | Kept |
| Merge methods | Merge, squash and rebase allowed | Merge commits only | Squash or rebase breaks the integration-batch member-ancestry checks | **Approved, not yet applied** |
| Auto-merge | Off | Unchanged | Merges stay explicit, with the expected-head guard | Kept |
| Delete branch after merge | On | Unchanged | Check stacked batches before merging a base branch | Kept |
| Secret scanning | On | Unchanged | | Kept |
| Secret scanning push protection | Off | On | Blocks a pushed secret before it reaches the public repository | **Approved, not yet applied** |
| Dependabot security updates | On | Unchanged | | Kept |
| Rulesets | None | None | Classic protection covers the rules | Kept |
| Actions permissions and default workflow token | Not readable through this session's proxy (HTTP 403) | Default token read-only; workflows declare their own permissions | Every workflow already declares `permissions:` | **Unverified.** The owner reads this in Settings → Actions |

## Approved changes awaiting application

The owner approved the four changes marked **Approved, not yet applied** on December 7, 2026. The agent session could
not apply them: its network proxy refuses repository-settings writes (HTTP 403). Nothing was changed. A read-back at
01:28 UTC on December 7 confirmed every row above is still at its current value. The owner applies them in GitHub:

1. **Settings → General → Pull Requests:** keep **Allow merge commits**; clear **Allow squash merging** and **Allow
   rebase merging**.
2. **Settings → Code security → Secret Protection:** turn on **Push protection**.
3. **Settings → Branches → main → Edit → Require status checks to pass:** keep **Full gate** and **PR format**, and
   add **Windows recovery** and **CodeQL**. For each, choose the source shown on a recent PR's checks: GitHub Actions
   for Windows recovery, GitHub Advanced Security for CodeQL. Do not add `Windows recovery (3.14.10)` or **Mutation
   score**.

After applying, read the settings back (or ask a session that can read them) and change each row's status to
**Applied** with the read-back date. If a PR then waits on a required check that never reports, remove that check
rather than adding a bypass.

Never require the scheduled **Mutation score** check, or a matrix job's own name such as `Windows recovery (3.14.10)`:
a check that does not report on every PR blocks merging indefinitely. Avoid changes that would lock out the owner or
make a legitimate PR impossible to merge. Do not add an administrator bypass to clear a failing check.

## Credential model

| Use | Credential | Needs | Must not have |
| --- | --- | --- | --- |
| Development sessions (people and agents) | Fine-grained token for this repository only, short expiry | Contents read/write (branches), Pull requests read/write, Actions and Checks read; Workflows write only when a PR changes `.github/workflows` | Administration, Secrets, Variables, Environments; any other repository. Branch protection stops it from writing main directly |
| Repository settings changes | The owner's own account, interactively | Administration | Use from automated sessions |
| Workflows | The per-run `GITHUB_TOKEN` | Only the `permissions:` each job declares (most are `contents: read`) | Write permissions on pull-request runs |
| Release signing and deployment | Outside GitHub, under the existing release-trust process | | Storage in the repository, Actions secrets or a session |

The token used by agent sessions on December 6–7, 2026 reported admin permission on the repository. That allowed
those sessions to read settings, and it would also have allowed them to change settings. Replacing it with a token
from the first row is an owner action. A session without Administration still cannot read branch protection: it
reports that limitation instead of assuming protection is absent. Never paste, print or commit a token. Request
credentials through the environment's secure credential store.
