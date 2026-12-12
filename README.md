# LockedIn

Fix your LinkedIn profile in one hour, then grow your network in five minutes a day.
A free web app for students and starters with a thin profile and fewer than 500 connections.

- **No AI inside.** LockedIn builds the prompt; your own chatbot writes; LockedIn checks what comes back.
- **Hands off LinkedIn.** It never opens, reads or posts to LinkedIn. You copy and paste.
- **Private.** Everything stays in your browser (localStorage). No account, no server.
- **English and Dutch.** Laptop first.

## Run it

```bash
npm install
npm run dev
```

```bash
npm test
```

## How it is put together

| Folder | What is in it |
|---|---|
| `src/lib/` | The logic, as plain functions with tests: `score.js` (profile score), `check.js` (draft checks), `prompts.js` (prompt builders), `plan.js` (week, streak, goal line), `importer.js` (reads the chatbot's profile block), `store.js` (data in the browser) |
| `src/ui/` | `main.js` holds state and actions, `views.js` holds every screen, `dom.js` the escaping template helper |
| `src/data/` | `en.js` and `nl.js` (interface text), `lessons.js` (the twelve Learn cards), `slop.js` (stock-word lexicon) |
| `tests/` | `node --test` suites for everything in `src/lib/` |

See `PLAN.md` for what v1 is, what is done and what comes next.

## Credits

The profile rubric, the writing checks and the comment methods are adapted from
linkedin-agent-skill by Jake Schincariol, MIT licence.
LockedIn is not affiliated with LinkedIn.
