# Agent Instructions — Amigurumi 3D Studio

## Project context
Read the relevant files in `docs/` before making architectural or feature changes:
- `01-PROJECT-PLAN.md`
- `02-REQUIREMENTS.md`
- `03-UI-UX-DESIGN.md`
- `04-SYSTEM-ARCHITECTURE.md`
- `05-DATA-MODEL.md`
- `06-TECHNOLOGY-STACK.md`
- `07-DEVELOPMENT-ROADMAP.md`
- `08-TESTING-PLAN.md`

## Working rules
1. Work in small, reviewable tasks. Do not attempt to build the entire application in one step.
2. Inspect the repository before editing. Preserve existing working code.
3. State the intended scope and files to be changed before substantial implementation.
4. Follow the documented architecture and MVP requirements.
5. Ask for clarification when a requirement is ambiguous or a decision materially changes the architecture.
6. Do not invent library APIs. Check official documentation or installed package types when uncertain.
7. Do not add dependencies without explaining why they are needed.
8. Keep UI, domain logic, parsing, validation, persistence, and 3D rendering separated.
9. Use TypeScript types for shared domain contracts.
10. Both editors must use one canonical pattern model. Do not create independent competing pattern stores.
11. Preserve invalid text drafts and do not silently overwrite them with the last valid pattern.
12. Treat 3D output as an approximation and handle unsupported pattern constructs explicitly.
13. Add or update tests for behavior changes.
14. Run relevant tests, type checks, linting, and build checks when available.
15. Report what changed, checks run, results, and known limitations.

## Git restrictions
The repository owner performs all Git history and remote operations.

**Never run:**
- `git commit`
- `git push`
- `git reset`
- `git rebase`
- `git clean`
- commands that rewrite or delete Git history

Do not create commits or push changes. You may inspect Git status and diffs when useful, but leave staging, committing, branching, and pushing to the repository owner.

## Completion report
At the end of each task, provide:
- Summary of implementation.
- Files created or modified.
- Tests and commands run.
- Test/build results.
- Known limitations.
- Suggested next small task.
