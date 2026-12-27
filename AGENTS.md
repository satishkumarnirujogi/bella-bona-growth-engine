# Rules for coding agents

Read `SPEC.md` first, then the `AGENTS.md` in the folder of the build you were given.

- Work on one build only, on a branch named `<build>/<what>`.
- Change only `builds/<build>/`, `app/<build>/` and `supabase/migrations/<timestamp>_<build>_*.sql`. Add packages with `npm install <package> -w builds/<build>`.
- Use the database through `db("<build>")` from `shared/db.ts`, always with your own build's name.
- Save files through `files("<build>")` from `shared/files.ts`, never with a storage key of your own.
- Start every server action and route handler with `requireStaff()`, unless it is the public lead magnet.
- Never edit a `core` migration, `shared/`, `tests/` or another build. If you need a change there, stop and ask the project owner.
- Never contact a real company, and never invent customers, reviews or facts.
- Never write a secret into a file.
- Before you say you are done, run `npm run db:local`, the `tests/check.sh` command it prints, `npm run typecheck` and `npm run build`, and report the output.
