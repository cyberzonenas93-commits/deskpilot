# DeskPilot Agent Rules

## Mandatory Startup
1. Read `docs/DESKPILOT_MEMORY.md`.
2. Read `docs/PHASE_PLAN.md`.
3. Read `docs/IMPLEMENTATION_QUEUE.md`.
4. Open the task file you are about to execute in `docs/tasks/`.
5. Confirm the task is bounded, dependencies are done, and the file ownership is narrow.

## Non-Negotiable Rules
- Always read memory before coding.
- Always update memory after every completed or partially completed task.
- Never attempt the entire DeskPilot build in one run.
- Always work in bounded tasks with a single clear definition of done.
- Only parallelize independent work with disjoint files and no shared state.
- Keep UI copy simple, direct, and plain-English.
- Keep the prompting UI mobile-first.
- Keep remote control on a separate screen from prompting and session summaries.
- Keep permissions enabled by default, but always show a visible notice.
- Keep account sync central to devices, sessions, and history.
- Never allow Firebase work to fail silently. Every failure path must end in a visible user-facing state and a logged cause.

## Execution Protocol
1. Pick the first `pending` task in `docs/IMPLEMENTATION_QUEUE.md` whose dependencies are `done`.
2. Read only the files named in that task unless the task explicitly expands scope.
3. If the work grows beyond one context window, stop and split the task before writing more code.
4. Make the smallest useful change that fully satisfies the task.
5. Run the task verification steps before closing the task.
6. Update these files before ending the run:
   - `docs/DESKPILOT_MEMORY.md`
   - `docs/BUILD_LOG.md`
   - `docs/IMPLEMENTATION_QUEUE.md`
   - the task file you completed

## Task Writing Rules
- A task must touch a limited set of files.
- A task must have a clear definition of done.
- A task must include explicit verification steps.
- A task must avoid hidden side quests.
- A task must use plain-English status notes.

## Parallel Work Rules
- Parallelize only when tasks do not edit the same files.
- Never parallelize Firebase rules with another Firebase task.
- Never parallelize shared type changes with protocol changes unless ownership is split in advance.
- Prefer one task at a time unless parallel work clearly reduces total risk.

## Memory Update Rules
- Add a short summary of what changed.
- Record any new constraints, follow-up work, and open risks.
- Keep memory current enough that a fresh agent can resume without extra history.

## Stop Conditions
- Stop if a task would require touching unrelated files.
- Stop if a rule or schema change would break another active task.
- Stop if the work cannot be verified yet and note the blocker in memory and the queue.
