---
name: run-app
description: Use when starting, testing, screenshotting or debugging this recipe app, calling its API, or checking that a backend or UI change works, especially anything that saves, deletes or migrates recipes.
---

# Run the app safely

`data/pp_recipes.db` is the only copy of the household's recipes. Test against a scratch copy, never the real one.

## Start

Run each as a background task, from the repo root:

```bash
bash .claude/skills/run-app/scratch_backend.sh          # port 8000, copies app/ and data/
(cd frontend && npx ng serve --proxy-config proxy.conf.json)   # http://localhost:4200
```

The frontend proxy always targets port 8000. For API-only checks pass another port: `scratch_backend.sh 8765`.

The copy has a login of its own: `Test` / `scratch-password`. For curl, log in once and pass the cookie:

```bash
curl -s -c "$TMPDIR/jar" -H 'Content-Type: application/json' -d '{"name":"Test","password":"scratch-password"}' localhost:8000/api/auth/login
```

If port 8000 is taken, the user may be running the real app. Ask before stopping it, and do not test writes through it.

`start_all.py` and `launcher.py` use the real data. They are for the user's own use.

## Check

```bash
curl -s localhost:8000/                          # {"message":"API works"}
curl -s -b "$TMPDIR/jar" localhost:8000/api/recipes/favorites
curl -s -b "$TMPDIR/jar" localhost:8000/api/household/members
```

`/generate` and `/refine` call paid Gemini. One call is enough to prove the path works; for UI work, open a saved favorite instead.

```bash
curl -s -b "$TMPDIR/jar" -H 'Content-Type: application/json' -d '{"query":"chicken dinner","member_ids":[1,2],"meal":"dinner"}' localhost:8000/api/recipes/generate
```

## When it fails

| Symptom | Cause |
|---|---|
| 500 mentioning an API key | `GEMINI_API_KEY` missing or expired in `.env`; ask the user, never print the value |
| 500 saying the model is not found | Google retired it; model names are in `app/config.py` |
| Backend edit has no effect | The scratch copy is made at start; restart it |
| UI loads but API calls fail | Backend is not on port 8000 |
