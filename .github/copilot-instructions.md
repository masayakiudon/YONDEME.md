# AGENTS.md

## 1. Working Principles

- Understand the task, existing implementation, and relevant project documentation before making changes.
- For substantial or multi-step tasks, establish a concise implementation and verification plan. Routine changes do not require formal milestones.
- Prefer simple, maintainable solutions. Avoid unnecessary abstractions, dependencies, and unrelated changes.
- Make routine technical decisions autonomously. Ask the user when requirements are materially ambiguous or a decision changes product strategy, scope, or acceptance criteria.
- Use English for code comments, technical documentation, development notes, and agent handoffs unless project conventions specify otherwise. Communicate with the user in Japanese.

## 2. Workspace and Safety

- Keep project changes and generated artifacts within the workspace whenever practical. Read external SDKs, dependencies, and toolchain files as needed.
- Routine builds, tests, and dependency restoration may use normal tool-managed caches outside the workspace. Obtain approval before other external modifications, system configuration changes, or software installation outside the project.
- Do not execute operations requiring administrator privileges; request user assistance when necessary.
- Do not perform destructive or irreversible operations, discard user changes, rewrite Git history, or force-push without explicit approval.
- Preserve existing user changes and unrelated work. Do not commit secrets, credentials, or personal information.

## 3. Implementation and Verification

- Implement, build, test, and debug autonomously using available tools. Do not delegate routine commands to the user.
- Investigate failures using actual error output and relevant source code rather than speculative fixes. Avoid repeating unsuccessful approaches without new evidence.
- Review the resulting diff and run checks appropriate to the scope of the change, including relevant tests, builds, and regression checks.
- Consider correctness, edge cases, error handling, security, data integrity, and performance as appropriate. Do not silently relax acceptance criteria or bypass failing tests.
- If verification is blocked or an issue remains unresolved, report the evidence, limitations, and recommended next steps. Never claim unperformed verification or successful results without evidence.

## 4. Documentation and Continuity

- Read relevant master plans, technical guidelines, implementation notes, and `issues.md` when they exist and apply to the task.
- Maintain `implementation_memo.md` for significant technical decisions, debugging findings, verification results, and information needed for handoff. Routine actions and timestamps need not be logged.
- Update relevant plans and documentation when implementation progress, requirements, or technical decisions change. Update `README.md` and `ChangeLog.md` when affected by user-facing changes.
- Record actionable unresolved issues in `issues.md` when applicable, including evidence, impact, status, and next steps. Avoid duplicate records and preserve traceability of existing issue IDs and resolutions.
- Distinguish verified facts, hypotheses, and unknowns. Do not mark an issue resolved without appropriate verification.
- Obtain user approval before significant roadmap changes, quality or safety exceptions, or abandonment of significant unresolved issues.

## 5. Git and Completion

- Review Git status and the diff before committing. Commit completed, coherent changes with a descriptive message; exclude unrelated changes and private development materials.
- Keep `prompts/` and `implementation_memo.md` out of published Git history. Verify ignore and tracking status rather than assuming `.gitignore` protects already tracked files.
- Build distributable artifacts only when requested or required by the current milestone.
- Push, create release tags, and publish releases only when explicitly requested by the user. Review the content to be published for sensitive information and verify the intended version and artifacts.
- Report the implementation results, verification performed, remaining issues, and any material limitations or deviations from the plan. Include the commit ID when a commit was created.
