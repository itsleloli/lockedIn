# LockedIn: plan

## What v1 is

One setup hour, then one five-minute task a day, for a student or starter under 500 connections.

| Part | What it does |
|---|---|
| Setup (5 steps) | Profile in → how you write → score and first three fixes → goal, people, topics → your week |
| Today | One task per weekday (Mon plan, Tue comment, Wed post, Thu comment, Fri invite and numbers), streak, connections, score, the line to the goal |
| Plan | Four weeks of posts, one a week: idea → notes → prompt → draft → checks → posted. A comment tool. |
| Profile | The 13-check score with a fix per check, rewrite suggestions with Use this / Undo, your voice, goal, data file, feedback message |
| Learn | Twelve cards; the five networking ones have a prompt builder |

## Decisions (from the design round, 12 Dec 2026)

- New app, own repo. The two Maxers stay as reference until v1 is live, then get archived.
- No AI in the app and no server: prompts go to the user's own chatbot, the app checks what is pasted back.
- Never automates LinkedIn. Profile import runs through the user's chatbot (PDF or their own browser assistant) or by hand.
- Free, for friends first. Laptop only. English and Dutch.
- Not in v1: a People list, the CV maker.
- Done when five friends finished setup and two weeks of daily tasks, with before and after score and connections and one line of feedback each.

## Built

- [x] Score rules, draft checks, prompt builders, importer, plan logic, with tests
- [x] Setup path, Today, Plan, Profile, Learn
- [x] English and Dutch, light and dark
- [x] Export and import of the data file, reset, feedback message

## Next

- [ ] Use it for real for one week (own profile, real chatbot) and fix what reads badly
- [ ] Tune the score rules against about 15 real profiles (10 large accounts, 5 strong starters); patterns only, no names in the repo
- [ ] Put it online (GitHub Pages or similar) and decide the address
- [ ] Hand it to five friends; collect the feedback messages after two weeks
- [ ] Later: CV maker, People list, changing the weekday rhythm

## Design round 2 (after eight reviews)

Eight reviewers looked at v1: two on comparable apps, two on Mac layout and detail, two on generated-looking design and copy, one tester and one critic. What changed:

- Sidebar and toolbar instead of top tabs. The window never scrolls; panes scroll on their own.
- Today: task on the left, week, numbers and chart in a rail on the right.
- Plan: post list, facts and draft side by side. Profile and Learn: list on the left, detail on the right.
- Setup: steps in the sidebar, Back and Continue in a fixed bar.
- Mac-size type, squared buttons, white bordered fields, hairlines instead of cards, one blue button per screen.
- Shorter labels in English and Dutch.
- Typing no longer redraws the screen. Checks and score update while you type, and a click or Tab right after typing lands.


## Design round 3 (six reviewers: type, lesson layout, colour, critic, other screens, lesson copy)

- Three surfaces: sidebar and lists are the desk, the pane you read or write in is lighter "paper".
- Colours replaced with values that were measured: text 4.5:1, field borders 3:1, in light and dark.
- A lesson is one reading column: summary, numbered points (rule in bold, why underneath), example, where it goes wrong, prompt builder, videos.
- Every lesson point rewritten as a short rule plus an explanation, in English and Dutch.
- Post day on Today has the draft and its checks in place. A done day says what comes next.
- Wordmark: five bars for the five weekdays, the last one blue.

## Before friends get it (four reviewers: first-time walkthrough, features, handover, visuals)

Done:
- Welcome screen before setup: what it is, what you need, laptop only, same browser.
- A text accepted in LockedIn stays marked "not on LinkedIn yet" with where to paste it, a copy button and "It is on LinkedIn". Today shows how many are waiting.
- Each tick check says where on LinkedIn to do it.
- The before-score is saved when the profile comes in (leaving step 1), not after the first fixes.
- A pasted version shows what it still misses, so "nothing flagged" cannot hide an open check.
- Fields are saved on typing and on leaving the field, so pasting always shows a result.
- A day without a task shows what comes next and the three fixes worth the most.
- Backup reminder on Today after five days and then weekly. Feedback text says who to send it to.

Still open:
- Hosting. Nothing else blocks handing it over.
- Someone who starts on Thursday posts for the first time the next Wednesday; no catch-up yet.
- Small visual items: pressed and disabled button states, arrows on folds, chart with one point.

## Design round 4: dashboard (unslop method)

Direction: a training log. Grey surfaces, white cards, system type on a 4px grid. Colour only on the chart line and the score ring; the main button is ink.

- Today is now a dashboard: today's task with one Start button, the week as five bars, connections against the plan as the main chart, the score ring, the top fixes as a ranked list, and number cards.
- Start opens the task on its own screen; Done returns to the dashboard. The number cards open "This week's numbers".
- The five bars in the wordmark fill as this week's days are done.
- Plan, Profile, Learn and setup use the same cards, controls and type scale.
- unslop by Damir Sokolovsky (@heydamir), CC BY 4.0, was the method used.

## Design round 5: teal ruled sheet (taste skill preview, approved 2026-12-12)

- Each screen is one sheet divided by hairlines, not cards on grey. Today's task is the largest thing on the dashboard.
- One colour, teal: Start, done days, the actual line, the score ring, the selected row. Blue is gone.
- Font: Outfit (OFL-1.1), from the `@fontsource-variable/outfit` package.
- The week is a five-row checklist. The five-bar logo is gone; the wordmark is the name. The padlock stays as the favicon.
