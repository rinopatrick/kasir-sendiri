# KasirSendiri Agent Rules

## Agent skills

Invoke the skill when its phase arrives. Naming a skill is not enough; if the harness cannot invoke it, record and report that failure instead of silently skipping it.

### Lifecycle mapping

- New/changed spec → `spec-driven-development`
- Implementation planning → `writing-plans`
- Plan execution → `executing-plans`
- Every implementation and bugfix → `tdd` with red-green-refactor, no exceptions
- Every UI implementation/review → `frontend-ui-engineering` + `no-ai-design-slop`
- Before merging any UI → anti-slop review is mandatory under D9
- Before merging any change → `code-review-and-quality`
- Receiving review feedback → `receiving-code-review`
- When parity-matrix items move into execution → `to-issues` + `triage`
- Reverse-engineering/behavioral research → `reverse-engineer-anything`

### Canonical issue triage labels

- `needs-triage`
- `needs-info`
- `ready-for-agent`
- `ready-for-human`
- `wontfix`

### Review and ownership

- Implementation stays serial. When Patrick explicitly authorizes implementation subagents for a module, use exactly one writing implementation subagent per task, one at a time; no parallel write subagents, and the main lane orchestrates, integrates, and verifies between tasks. Review/adversarial/research subagents remain read-only.
- Every module stops at Patrick's ownership gate unless Patrick explicitly exempts that module.
- Evidence from Ketoko teardown is behavioral reference only. Never copy decompiled implementation.
- Parity rows move `evidence → spec → built → verified-in-store`; do not skip states silently.

## Verification

Use `npm run verify` unless a narrower check is explicitly sufficient for the change.
