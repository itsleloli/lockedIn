// Builds the prompts the user pastes into their own chatbot. LockedIn has no AI inside:
// these prompts carry the user's profile, voice and the writing rules, so any chatbot can do the work.
// Prompts are written in English (every chatbot reads it); the output language is stated in each one.

const LANG = { en: 'English', nl: 'Dutch', both: 'Dutch first, then English, each written fresh and not translated' };
const clip = (s, n) => (s.length > n ? s.slice(0, n) + ' […]' : s);

export function voiceBlock(state) {
  const v = state.voice;
  const samples = v.samples.map((s) => s.trim()).filter(Boolean);
  const tone = { casual: 'casual, the way they talk to a classmate', neutral: 'plain and friendly, neither stiff nor chatty', formal: 'polite and a little formal' }[v.tone];
  const out = ['HOW THEY WRITE', `Tone: ${tone}.`, v.emoji === 'none' ? 'Emoji: none.' : 'Emoji: at most one, only where they would use it themselves.'];
  if (v.never.trim()) out.push(`Never use: ${v.never.trim()}.`);
  if (samples.length) {
    out.push('Their own writing, as the model for word choice, sentence length and rhythm. Copy the manner, never the content:');
    samples.forEach((s, i) => out.push(`--- sample ${i + 1} ---\n${clip(s, 900)}`));
  } else {
    out.push('No writing samples given: keep it plain and short, and do not add personality they did not show.');
  }
  return out.join('\n');
}

export function aboutBlock(state) {
  const p = state.profile;
  const out = ['WHO THEY ARE (the only facts you may use about them)'];
  if (p.name) out.push(`Name: ${p.name}`);
  if (p.headline) out.push(`Headline: ${p.headline}`);
  for (const r of p.roles.slice(0, 3)) out.push(`Role: ${[r.title, r.company, r.period].filter(Boolean).join(', ')}${r.text ? `\n${clip(r.text, 500)}` : ''}`);
  for (const e of p.education.slice(0, 2)) out.push(`Education: ${[e.degree, e.school, e.period].filter(Boolean).join(', ')}`);
  if (p.skills.length) out.push(`Skills: ${p.skills.slice(0, 12).join(', ')}`);
  const topics = state.topics.map((t) => t.trim()).filter(Boolean);
  if (topics.length) out.push(`Wants to be known for: ${topics.join('; ')}`);
  return out.length > 1 ? out.join('\n') : `${out[0]}\nNothing filled in yet. Ask them before you assume anything.`;
}

const HOUSE_RULES = `RULES FOR EVERYTHING YOU WRITE
- Use only facts given here. Invent nothing: no numbers, names, events or feelings. A missing number becomes {{your number}} and you say what is missing.
- Write the way they would say it out loud. Short sentences of uneven length.
- No em dashes, no arrows, no curly quotes. No "not just X, it's Y". No lists of three for rhythm.
- Not allowed: delve, leverage, passionate, thrilled to announce, game changer, journey, in today's world, let that sink in.
- No exclamation marks, no questions asked only to get replies.`;

function wrap(task, state, extra = '') {
  return [task, aboutBlock(state), voiceBlock(state), HOUSE_RULES, extra].filter(Boolean).join('\n\n');
}

export function importProfilePrompt() {
  return `I am giving you my LinkedIn profile (a PDF saved from LinkedIn, the open profile page, or pasted text). Read it and answer with ONE JSON object in a code block, and nothing else.

Copy my text exactly as it is written. Do not improve, shorten, translate or complete anything. Leave a field empty when it is not on my profile.

{
  "name": "",
  "headline": "",
  "about": "",
  "roles": [ { "title": "", "company": "", "period": "", "text": "" } ],
  "education": [ { "school": "", "degree": "", "period": "" } ],
  "skills": [ "" ]
}

Roles: newest first, and include internships, side jobs, volunteering and projects that are listed under Experience. "text" is the description under that role, with line breaks kept.`;
}

// One message for an assistant that can see the browser (for example the Claude extension).
// It reads LinkedIn and fills in LockedIn; it changes nothing on LinkedIn.
export function setupPrompt(todayIso) {
  return `Set up LockedIn for me in one go, without stopping to ask me questions.

1. READ my own LinkedIn profile: the main profile page, and the full Experience, Education and Skills lists. Also look at my contact info and my recent activity (posts and comments I wrote). Only read. Do not click Connect, Follow, Like, Message or Edit, and do not change anything on LinkedIn.

2. BUILD one JSON object in exactly this shape. Copy my profile text exactly as written: do not improve, shorten, translate or complete it. Leave a field empty when you cannot find it.

{
  "name": "",
  "headline": "",
  "about": "",
  "roles": [ { "title": "", "company": "", "period": "", "text": "" } ],
  "education": [ { "school": "", "degree": "", "period": "" } ],
  "skills": [ "" ],
  "checks": { "photo": false, "banner": false, "featured": false, "contact": false, "recommendation": false },
  "connections": 0,
  "voice": { "samples": [ "", "", "" ], "tone": "casual", "emoji": "none", "postLang": "en", "never": "" },
  "goal": { "target": 0, "date": "YYYY-MM-DD" },
  "reach": { "roles": "", "field": "", "school": "", "place": "" },
  "topics": [ "", "", "" ]
}

- roles: newest first, including internships, side jobs, volunteering and projects listed under Experience. "text" is the description under that role.
- checks: true only for what you can see on my profile. photo = a clear photo of my face. banner = my own banner, not the default. featured = at least one item in Featured. contact = an email address or website in my contact info. recommendation = at least one recommendation received.
- connections: my exact connection count as a number. If the profile only shows "500+", open My Network > Connections to read the real number.
- voice.samples: up to three things I wrote myself (posts, comments), copied exactly, the longer the better. Never write samples for me. tone is "casual", "neutral" or "formal"; emoji is "none" or "some"; postLang is "en", "nl" or "both". Judge all three from the samples.
- goal: a target I can realistically reach in about twelve months (roughly 30 to 50 percent more than I have now, rounded to a round number) and its date. Today is ${todayIso}.
- reach: "roles" is two or three job titles of people worth knowing for the direction my profile points in, separated by commas. "field" is my industry in one or two words. "school" is my most recent school. "place" is my city or region.
- topics: three subjects I could post about from my own experience. Narrow and concrete, each under 60 characters.

3. FILL IN LockedIn: if you can act in the LockedIn tab, paste the JSON into the field "Paste the answer" on the first setup step and click Import. Then stop. Do not click Continue or Start: I review the steps myself. If you cannot act in that tab, answer with only the JSON in a code block and I will paste it.

4. Finish with at most three lines: what you could not find.`;
}

const SECTION = {
  headline: {
    what: 'my LinkedIn headline',
    rules: `- At most 220 characters; aim for 80 to 160.
- Say what I do or study and what I am working toward, with one concrete detail (a skill, a project, a result).
- Not just "Student at …" and not only a job title. No "Helping X do Y" opener. No buzzwords.
- Give 3 options that differ in angle, each on its own line, numbered. Under each: one line on why it works.`,
  },
  about: {
    what: 'my LinkedIn About section',
    rules: `- The first two lines are all most people read: they say what I do and what I am looking for. They do not start with my name and contain no buzzwords.
- Then: what I am working on now, one piece of proof with a real number from my facts (or {{your number}} if I gave none), what I want next.
- Last line: one plain way to reach me.
- 400 to 1,400 characters. First person. Short paragraphs with a blank line between them.
- Give one version, then 2 to 4 short lines on what you changed and why.`,
  },
  role: {
    what: 'the description of one role under Experience',
    rules: `- One line of scope (what the role was), then two or three lines that each say what I did and what came of it.
- A result with a number where my facts give one; otherwise {{your number}} and tell me which number to look up.
- Internships, side jobs and school projects count. Describe what I did, not what the company does.
- Give one version, then 2 to 4 short lines on what you changed and why.`,
  },
};

export function rewritePrompt(state, section, current, misses = []) {
  const s = SECTION[section];
  const lang = LANG[state.voice.postLang === 'both' ? 'en' : state.voice.postLang];
  return wrap(
    `Rewrite ${s.what}. Write it in ${lang}.\n\nCURRENT TEXT\n${current.trim() || '(empty)'}${misses.length ? `\n\nWHAT THE CHECK FOUND\n${misses.map((m) => `- ${m}`).join('\n')}` : ''}\n\nWHAT GOOD LOOKS LIKE\n${s.rules}`,
    state,
    'Put the text I should paste on LinkedIn inside one code block, so I can copy it cleanly.',
  );
}

export function ideasPrompt(state, topic) {
  return wrap(
    `Give me 10 ideas for LinkedIn posts about: ${topic || '(no topic chosen: use what I want to be known for)'}. Answer in ${LANG[state.voice.postLang === 'both' ? 'en' : state.voice.postLang]}.

Each idea is an angle, not a subject: one line that names the specific moment, mistake, result or lesson the post would be about. Because you do not know what happened to me, phrase each idea as a question to me that I can answer from my own week ("What did you get wrong the first time you …?"). Number them. No hashtags, no hooks yet.`,
    state,
  );
}

const TYPE = {
  story: 'Story: something that changed for me. Ends on one closing line with my point.',
  explainer: 'Explainer: how something from my study or work works, for people outside my field. Ends on a one-line takeaway, no question.',
  showcase: 'Showcase: something I made or an event I went to. Ends with a thank-you or an invitation to look. Any link goes in the first comment, never in the post.',
};

export function postPrompt(state, post) {
  return wrap(
    `Write a LinkedIn post for me in ${LANG[state.voice.postLang]}.

TOPIC
${post.topic || '(none)'}

THE IDEA
${post.idea.trim() || '(none given)'}

MY NOTES (the only facts for this post; lines like "ending: …" or "don't mention: …" are directions, not content)
${post.notes.trim() || '(none given: ask me three questions first and wait for my answers)'}

TYPE
${TYPE[post.type]}

STRUCTURE
1. Hook: the news or the doubt in one sentence, under 200 characters. It has to work alone.
2. Facts: what, where and the real numbers, in two or three lines.
3. Turn: the thing I did not expect.
4. Why it matters to me, in one or two lines.
5. The ending that fits the type.
No part labels. Short paragraphs with a blank line between them. 100 to 200 words. At most two hashtags (none is fine), at most one emoji. People as [@Name] so I can tag them myself.

If a part is missing from my notes, name it, and give two examples labelled "Examples only, these did not happen". Do not fill the gap yourself.`,
    state,
    'Put the post inside one code block.',
  );
}

export function commentPrompt(state, postText, relation, note) {
  const who = { colleague: 'a colleague', classmate: 'a classmate', known: 'someone I know', stranger: 'a stranger' }[relation] || 'a stranger';
  return wrap(
    `Write a LinkedIn comment for me on the post below. The author is ${who}.

THE POST
${clip(postText.trim(), 3000) || '(not pasted)'}

WHAT I KNOW OR THINK ABOUT IT (background, not text to reuse)
${note.trim() || '(nothing)'}

Give me two options of different kinds, labelled, and say in one line which one you would post and why. Kinds to choose from: add my experience (only if my facts give something real), my take on one specific point, one real question the post does not answer, short and warm (only for people I know).

COMMENT RULES
- Same language as the post. One or two sentences, at most 150 characters.
- Name one specific thing from the post. Never restate the post.
- Never "Great post", "Thanks for sharing" or the same in Dutch. No hashtags, no links, no pitch.
- Strangers: never pretend I know them. People I know: first name.`,
    state,
  );
}

export function inviteNotePrompt(state, who, reason) {
  return wrap(
    `Write a LinkedIn invite note from me to this person, in ${LANG[state.voice.postLang === 'both' ? 'en' : state.voice.postLang]}.

WHO
${who.trim() || '(not given)'}

WHY THEM, WHY NOW (a post of theirs, an event, a shared school, a project)
${reason.trim() || '(not given: tell me a note without a reason is not worth sending, and ask me for one)'}

- At most 200 characters including spaces. Count them and show the count.
- One specific reference to them, one line of who I am, and no ask at all.
- Give 2 options.`,
    state,
  );
}

export function coldMessagePrompt(state, who, reason, ask) {
  return wrap(
    `Write a first LinkedIn message from me to someone I do not know, in ${LANG[state.voice.postLang === 'both' ? 'en' : state.voice.postLang]}.

WHO
${who.trim() || '(not given)'}

WHY THIS PERSON
${reason.trim() || '(not given: ask me)'}

WHAT I WANT TO ASK (one small thing)
${ask.trim() || '(not given: suggest one specific question I could ask them)'}

- Two to four sentences, never more than five.
- Say why I am writing to them specifically, with the reason above.
- One small ask: one question, or 15 minutes. Never a job, an internship or a favour in the first message.
- No "I'd love to connect", no "pick your brain", no "I hope this finds you well".
- Add: a second message for 4 days later that adds something new, and a last one for 10 days later that closes the loop politely. After that I stop.`,
    state,
  );
}

export function coffeeChatPrompt(state, who, topic) {
  return wrap(
    `Write a message in which I ask someone for a coffee chat (a 20 to 30 minute informal talk, online or in person), in ${LANG[state.voice.postLang === 'both' ? 'en' : state.voice.postLang]}.

WHO
${who.trim() || '(not given)'}

WHAT I WANT TO LEARN FROM THEM
${topic.trim() || '(not given: ask me)'}

- Three or four sentences. Specific about what I want to hear from them.
- Say that I know their time is limited and that no is fine.
- Then give me 6 questions to bring that fit this person, and a thank-you message to send within 24 hours, with a gap {{one thing they said}} for me to fill in.`,
    state,
  );
}

export function pitchPrompt(state, setting) {
  return wrap(
    `Write my answer to "what do you do?" for ${setting.trim() || 'a networking event'}, to say out loud in about 30 seconds, in ${LANG[state.voice.postLang === 'both' ? 'en' : state.voice.postLang]}.

Four parts in this order, as normal speech and without labels: who I am, what I do or am building, the specific thing I care about, what I am working on or looking for right now.
- 60 to 80 words. Words I would actually say; no written-language phrases.
- Give 2 versions: one for people in my field, one for people outside it.`,
    state,
  );
}

export function followUpPrompt(state, who, where, talked) {
  return wrap(
    `Write a follow-up message to someone I met, to send within 24 hours, in ${LANG[state.voice.postLang === 'both' ? 'en' : state.voice.postLang]}.

WHO
${who.trim() || '(not given)'}

WHERE WE MET
${where.trim() || '(not given)'}

WHAT WE TALKED ABOUT (use one specific thing from this)
${talked.trim() || '(not given: ask me, a follow-up without a specific detail is not worth sending)'}

- Two or three sentences. Refer to one specific thing we talked about.
- No ask, unless my notes say we agreed on a next step.`,
    state,
  );
}
