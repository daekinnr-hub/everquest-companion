# Requirement rows that say "not merged"

Rows in `docs/community/requirements/*.md` get written when a branch is built ("built on `x`, not
merged, not seen on screen"). The merge then lands and nobody edits the row. The 2026-12-13 app
review found about 190 such rows; `scripts/community/doc-merge-status.mts` fixed them and finds new
ones.

## Run it

- Dry run (report only): `node --import tsx scripts/community/doc-merge-status.mts` (Node 24; about
  a minute, most of it the first-parent search for umbrella merges).
- Rewrite: add `--write`, then read `git diff` (every changed line) and commit the docs alone.
- Options: `--dir <folder of .md files>` (default `docs/community/requirements`), `--base <trunk>`
  (default `main_community`). Run it from the work worktree so the diff lands on the work branch.
- Run it before a release and after any batch of merges.

## What it does

- Finds "not merged" / "unmerged" in each line and reads the branch it is about: an explicit
  "(branch `x`" right after it, else the one branch named in the clause before it ("on `x`",
  "branch `x`", a bare `branch aa-foo`, "(`x`,"). "off `x`" is the base, never the branch.
- Asks git whether the trunk has it: a `Merge branch 'x'` commit (into the trunk, or into an
  umbrella branch the trunk later took; the hash is then the trunk commit that brought it in), else
  a fast-forward in the trunk's reflog (`merge x: Fast-forward`, no merge commit exists).
- Rewrites "not merged" to `merged <date> in <hash>` or `merged <date> by fast-forward to <hash>`.
- Never touches a line it cannot read confidently: no branch named, two branches named, or two merge
  commits for the branch. Those are listed "for a person", with the line.
- Branches with no merge and no fast-forward are listed "really not merged" and left as they are.
- The rewritten wording keeps the rest of the clause ("not seen on screen" stays: a merge says
  nothing about the owner having seen it).

## Traps

- The reflog is local: a fast-forward from a clone whose reflog expired reads as "really not
  merged". Check such a branch with `git branch --contains` before believing the report.
- A branch merged under another name or inside another merge ("Merge drop-obs-kills into
  wiki-drops-read") has no `Merge branch 'x'` subject; the script lists it as really not merged.
  Fix it by hand with the commit that carried it.
- A row that says "not merged" because later commits on the same branch are still unmerged is
  rewritten too; the date and hash say which merge it means.
- Logic and tests: `scripts/community/docMergeStatusLib.mts`, `tests/docMergeStatus.test.mts`.
