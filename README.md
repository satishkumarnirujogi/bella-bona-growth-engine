# Bella&Bona growth engine: shared base

Start with `SPEC.md`. Coding agents pick up `AGENTS.md` by themselves.

To hand over a build, open this folder in the agent and say, for example:

> You are building `b3_creative`. Read SPEC.md and builds/b3_creative/AGENTS.md, then build it on a branch named b3_creative/first-version.

The database and the app skeleton are ready. Each build is still a placeholder page.

```
npm install
npm run db:local   # needs PostgreSQL 16+ on this machine; prints the lines for .env.local
npm run dev
```
