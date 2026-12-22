import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { initialBrief, missingBriefFields, expectedGuestResponses } from '../src/shared.ts';
import type { Brief, EventDetail, User } from '../src/shared.ts';
import type { Env } from '../src/server/env.ts';
import type { IntakeFields } from '../src/server/intake.ts';

// Exercise the production planner and Durable Object actions with controlled
// model output and in-memory SQLite. No Cloudflare or public web calls occur.
const sourceRoot = new URL('../src/', import.meta.url).href;
let modelOutputs: unknown[] = [];
let queries: string[] = [];
let sources: { url: string; title: string; description: string }[] = [];
const runtime = globalThis as typeof globalThis & {
  gatherlyTestGenerate: (args: {
    output: { schema: { parse: (v: unknown) => unknown } };
  }) => Promise<{ output: unknown }>;
  gatherlyTestSearch: (args: { query: string }) => Promise<{ items: typeof sources }>;
};
runtime.gatherlyTestGenerate = async ({ output }) => {
  assert.ok(modelOutputs.length, 'Unexpected model call');
  const value = modelOutputs.shift();
  if (value instanceof Error) throw value;
  return { output: output.schema.parse(value) };
};
runtime.gatherlyTestSearch = async ({ query }) => {
  queries.push(query);
  return { items: sources };
};
const mocks = new Map([
  [
    'agents',
    'export class Agent { constructor(ctx,env){this.ctx=ctx;this.env=env;} async scheduleEvery(){} async listSchedules(){return [];} async cancelSchedule(){} }',
  ],
  [
    'ai',
    'export const generateText=(x)=>globalThis.gatherlyTestGenerate(x); export const Output={object:(x)=>x};',
  ],
  ['agents/models/ai-sdk', 'export const createAI=()=>()=>({});'],
  [
    'agents/websearch',
    'export const createAIWebSearch=()=>({search:(x)=>globalThis.gatherlyTestSearch(x)});',
  ],
  [
    'agents/webfetch',
    'export const fetchWeb=async()=>{throw new Error("No network")}; export const isPrivateOrLocalHost=()=>false;',
  ],
]);
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(sourceRoot) && mocks.has(specifier))
      return {
        url: `data:text/javascript,${encodeURIComponent(mocks.get(specifier)!)}`,
        shortCircuit: true,
      };
    if (context.parentURL?.startsWith(sourceRoot) && specifier.startsWith('.')) {
      const url = new URL(specifier, context.parentURL);
      if (!url.pathname.endsWith('.ts') && existsSync(fileURLToPath(url) + '.ts'))
        return { url: `${url.href}.ts`, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { chat, research, publishedChat } = await import('../src/server/planner.ts');
const { blankIntakeFields, reconcileIntake } = await import('../src/server/intake.ts');
const { validUpdateEvidence, researchContextChanged, planningReply } =
  await import('../src/server/planning-logic.ts');
const { inferTimezone, deadlineAfterEvent } = await import('../src/server/schedule.ts');
const { reserveAiUsage } = await import('../src/server/usage.ts');
const { EventAgent } = await import('../src/server/event-agent.ts');
const prod = { LOCAL_PREVIEW: 'false', AI: {} } as Env;
const local = { LOCAL_PREVIEW: 'true' } as Env;
const allow = { decision: 'allow', terms: [] };
const proposal = (
  value: string | number | boolean | null,
  evidence: string,
  operation: 'set' | 'add' | 'remove' | 'clear' | null = null,
) => ({ value, evidence, operation });
const complete: Brief = {
  ...initialBrief,
  title: 'Team dinner',
  occasion: 'Team dinner',
  location: 'Austin, TX',
  budget: 50,
  budgetKind: 'per-person',
  vibe: 'Casual Thai food',
  headcount: 8,
  timezone: 'America/Chicago',
  requirements: 'Wheelchair access',
};
async function simulate(
  brief: Brief,
  text: string,
  fields: Partial<IntakeFields> = {},
  guidance = '',
) {
  modelOutputs = [
    allow,
    { decision: 'allow', fields: { ...blankIntakeFields, ...fields }, guidance },
  ];
  const result = await chat(prod, brief, [], text);
  assert.equal(modelOutputs.length, 0);
  return result;
}

test('production intake captures all supplied brief fields and only confirms recorded changes', async () => {
  const text =
    'A family reunion for 12 in Austin, TX on 2027-02-20 at 18:00 Central time. $600 total, casual dinner, wheelchair access, including me. Call it Family reunion. Private planning note: surprise. Guest description: Join us for dinner.';
  const r = await simulate(initialBrief, text, {
    occasion: proposal('Family reunion', 'family reunion'),
    title: proposal('Family reunion', 'Call it Family reunion'),
    location: proposal('Austin, TX', 'Austin, TX'),
    budget: proposal(600, '$600 total'),
    budgetKind: proposal('total', '$600 total'),
    headcount: proposal(12, '12'),
    vibe: proposal('casual dinner', 'casual dinner'),
    date: proposal('2027-02-20', '2027-02-20'),
    time: proposal('18:00', '18:00'),
    timezone: proposal('America/Chicago', 'Central time'),
    requirements: proposal('Wheelchair access', 'wheelchair access'),
    organizerAttending: proposal(true, 'including me'),
    planningNotes: proposal('surprise', 'Private planning note: surprise'),
    description: proposal('Join us for dinner.', 'Guest description: Join us for dinner.'),
  });
  assert.deepEqual(missingBriefFields(r.brief), []);
  assert.equal(r.brief.occasion, 'Family reunion');
  assert.equal(r.brief.title, 'Family reunion');
  assert.equal(r.brief.location, 'Austin, TX');
  assert.equal(r.brief.budget, 600);
  assert.equal(r.brief.budgetKind, 'total');
  assert.equal(r.brief.headcount, 12);
  assert.equal(r.brief.vibe, 'casual dinner');
  assert.equal(r.brief.date, '2027-02-20');
  assert.equal(r.brief.time, '18:00');
  assert.equal(r.brief.timezone, 'America/Chicago');
  assert.equal(r.brief.requirements, 'Wheelchair access');
  assert.equal(r.brief.planningNotes, 'surprise');
  assert.equal(r.brief.description, 'Join us for dinner.');
  assert.match(r.reply, /event brief is ready/);
});

test('punctuation normalization retains explicit evidence but rejects partial numbers', async () => {
  assert.equal(validUpdateEvidence('hands-on Wi-Fi', 'hands‑on Wi‑Fi'), true);
  assert.equal(validUpdateEvidence("We're attending", 'We’re attending'), true);
  assert.equal(validUpdateEvidence('17 guests', '7'), false);
  const r = await simulate(
    { ...complete, vibe: '' },
    'A casual, hands-on workshop space with tables and Wi-Fi.',
    {
      vibe: proposal(
        'A casual, hands‑on workshop space with tables and Wi‑Fi.',
        'A casual, hands‑on workshop space with tables and Wi‑Fi.',
      ),
    },
  );
  assert.match(r.brief.vibe, /workshop space/);
  assert.match(r.reply, /ready/);
  const invalid = await simulate(
    { ...complete, headcount: null },
    'I am unsure how many people',
    { headcount: proposal(8, 'unknown') },
    'I set the headcount to eight.',
  );
  assert.equal(invalid.brief.headcount, null);
  assert.doesNotMatch(invalid.reply, /set the headcount/);
});

test('captures vibe from direct and complete messages even when the model omits it; rejects negated occasions', async () => {
  const r = await simulate({ ...complete, vibe: '' }, 'Casual Italian dinner', {
    description: proposal('Casual Italian dinner', 'Casual Italian dinner'),
  });
  assert.equal(r.brief.vibe, 'Casual Italian dinner');
  assert.equal(r.brief.description, '');
  const initial = await chat(
    local,
    initialBrief,
    [],
    'I am planning a coding workshop for 8 participants in Austin, TX. My budget is $50 per person, and I want a casual hands-on workshop space with tables and Wi-Fi.',
  );
  assert.deepEqual(missingBriefFields(initial.brief), []);
  assert.equal(initial.brief.occasion, 'Coding workshop');
  assert.equal(initial.brief.timezone, 'America/Chicago');
  const noOccasion = await simulate(initialBrief, 'No birthday party', {
    occasion: proposal('Birthday party', 'birthday party'),
  });
  assert.equal(noOccasion.brief.occasion, '');
});

test('budget amount and unit remain consistent; bare amounts prompt for the unit and flexible budgets are valid', async () => {
  const total = await simulate(complete, 'Budget is $300 total', {
    budgetKind: proposal('total', 'total'),
  });
  assert.equal(total.brief.budget, 300);
  assert.equal(total.brief.budgetKind, 'total');
  const blank = { ...complete, budget: null, budgetKind: null };
  const bare = await simulate(blank, '$600', { budget: proposal(600, '$600') });
  assert.equal(bare.brief.budget, 600);
  assert.equal(bare.brief.budgetKind, null);
  assert.match(bare.reply, /whole group or per person/);
  const kind = await simulate(bare.brief, 'total', { budgetKind: proposal('total', 'total') });
  assert.equal(kind.brief.budget, 600);
  assert.equal(kind.brief.budgetKind, 'total');
  const flexible = await simulate(blank, 'The budget is flexible; no fixed amount yet');
  assert.equal(flexible.brief.budgetFlexible, true);
  assert.deepEqual(missingBriefFields(flexible.brief), []);
  const range = await simulate(blank, 'The budget is $50-$75 per person', {
    budget: proposal(50, '$50'),
  });
  assert.equal(range.brief.budget, null);
});

test('group size accepts spelled numbers and plus-organizer counts without accepting unsupported digits', async () => {
  const r = await simulate({ ...complete, headcount: null }, 'Eight participants', {
    headcount: proposal('8', 'Eight participants'),
  });
  assert.equal(r.brief.headcount, 8);
  const n = await simulate(complete, '17 guests are coming', { headcount: proposal(7, '7') });
  assert.equal(n.brief.headcount, 17);
  const plus = await simulate({ ...complete, headcount: null }, '7 guests plus me', {
    headcount: proposal(7, '7 guests'),
  });
  assert.equal(plus.brief.headcount, 8);
  assert.equal(expectedGuestResponses(plus.brief), 7);
});

test('preserves saved manual details and earlier constraints; public description requires explicit intent', async () => {
  const r = await simulate(complete, 'We prefer Thai food', {
    location: proposal('Dallas, TX', 'Thai food'),
    occasion: proposal('Birthday', 'Thai food'),
  });
  assert.equal(r.brief.location, complete.location);
  assert.equal(r.brief.occasion, complete.occasion);
  const added = await simulate(complete, 'Also one vegetarian guest', {
    requirements: proposal('Vegetarian meal', 'one vegetarian guest', 'add'),
  });
  assert.match(added.brief.requirements, /Wheelchair access/);
  assert.match(added.brief.requirements, /vegetarian/i);
  const privateNote = await simulate(
    complete,
    'Keep the organizer budget private: $50 per person.',
    { description: proposal('Budget is $50 per person', 'budget private: $50 per person') },
  );
  assert.equal(privateNote.brief.description, '');
  const changed = await simulate(complete, 'Actually, it is a birthday party.', {
    occasion: proposal('Birthday party', 'it is a birthday party'),
  });
  assert.equal(changed.brief.occasion, 'Birthday party');
});

test('date/time, location and timezone are validated against event context', () => {
  const fixed = new Date('2027-02-20T01:00:00Z');
  const brief = {
    ...complete,
    timezone: 'America/New_York',
    timezoneConfirmed: false,
    location: '',
  };
  const result = reconcileIntake(brief, 'In Austin, TX tomorrow at 6 pm', blankIntakeFields, fixed);
  assert.equal(result.location, 'Austin, TX');
  assert.equal(result.timezone, 'America/Chicago');
  assert.equal(result.date, '2027-02-20');
  assert.equal(result.time, '18:00');
  assert.equal(inferTimezone('El Paso, TX'), 'America/Denver');
  assert.equal(inferTimezone('Texas'), undefined);
  const manual = reconcileIntake(
    { ...brief, timezoneConfirmed: true },
    'In Austin, TX',
    blankIntakeFields,
    fixed,
  );
  assert.equal(manual.timezone, 'America/New_York');
  assert.equal(
    researchContextChanged(complete, { ...complete, timezone: 'America/New_York' }),
    true,
  );
  assert.equal(deadlineAfterEvent('2027-02-20T20:00:00-06:00', result), true);
  assert.equal(deadlineAfterEvent('2027-02-20T17:00:00-06:00', result), false);
  assert.ok(missingBriefFields({ ...complete, location: 'somewhere fun' }).includes('location'));
  assert.ok(missingBriefFields({ ...complete, location: '  ' }).includes('location'));
  assert.match(
    planningReply({ ...complete, budget: 50, budgetKind: null }),
    /whole group or per person/,
  );
});

const venue = {
  name: 'Austin Family Bowling',
  category: 'Activities',
  description: 'Austin Family Bowling offers group lanes.',
  address: '123 Example Street',
  price: 25,
  priceKind: 'published',
  priceNote: 'Admission is $25 per person.',
  phone: '555-0100',
  reservation: 'No booking required.',
  hours: '9 AM to midnight',
  sourceIds: [1],
  websiteSourceId: 1,
  claims: [],
};
test('research prioritizes the latest activity, preserves valid venues and strips unsupported claims', async () => {
  sources = [
    {
      url: 'https://visitaustin.example/listings/bowling',
      title: 'Austin area venue guide',
      description:
        'Austin Family Bowling offers group lanes. No price, phone or reservation policy is listed.',
    },
  ];
  queries = [];
  modelOutputs = [
    { decision: 'allow', terms: ['bowling venues', 'bowling group activities'] },
    {
      options: [
        venue,
        { ...venue, name: 'Unverified venue', price: 'invalid', sourceIds: 'malformed' },
      ],
      suggestions: [],
    },
  ];
  const r = await research(
    prod,
    { ...complete, vibe: 'Italian dinner' },
    'Instead of dinner, find bowling',
  );
  assert.ok(queries[0].includes('bowling'));
  assert.ok(queries[1].includes('bowling'));
  assert.equal(r.options.length, 1);
  assert.equal(r.options[0].price, null);
  assert.equal(r.options[0].phone, '');
  assert.equal(r.options[0].website, '');
  assert.match(r.options[0].reservation, /Contact the venue/);
  assert.ok(r.options[0].sources.length);
});

test('research keeps a price and contact detail only when a quote supports that venue', async () => {
  sources = [
    {
      url: 'https://examplebowling.example/prices',
      title: 'Example Bowling official group rates',
      description: 'Example Bowling. Admission is $25 per person. Call 512-555-0100.',
    },
  ];
  queries = [];
  const valid = {
    ...venue,
    name: 'Example Bowling',
    sourceIds: [1],
    websiteSourceId: 1,
    phone: '512-555-0100',
    claims: [
      { field: 'price', sourceId: 1, quote: 'Admission is $25 per person.' },
      { field: 'phone', sourceId: 1, quote: 'Call 512-555-0100.' },
    ],
  };
  modelOutputs = [
    { decision: 'allow', terms: ['bowling venues'] },
    { options: [valid, { ...valid, name: 'Bad candidate', price: null }], suggestions: [] },
  ];
  const result = await research(prod, { ...complete, vibe: 'Bowling' }, '');
  assert.equal(result.options.length, 1);
  assert.equal(result.options[0].price, 25);
  assert.equal(result.options[0].priceKind, 'published');
  assert.equal(result.options[0].phone, '512-555-0100');
});

function databaseBinding(database: DatabaseSync) {
  return {
    prepare: (query: string) => ({
      bind: (...params: (string | number)[]) => ({
        all: async () => ({ results: database.prepare(query).all(...params) }),
      }),
    }),
  } as unknown as D1Database;
}
function createDatabase() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE ai_usage(bucket TEXT PRIMARY KEY, units INTEGER NOT NULL)');
  return db;
}
test('quota rejection updates none of the counters; successful admission reserves all three atomically', async () => {
  const db = createDatabase();
  const day = new Date().toISOString().slice(0, 10);
  db.prepare('INSERT INTO ai_usage VALUES (?,?)').run(`app:${day}`, 149);
  const env = { ...prod, DB: databaseBinding(db) };
  await assert.rejects(reserveAiUsage(env, 'owner', 'chat'), /usage limit/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM ai_usage').get()?.n, 1);
  await db.prepare('UPDATE ai_usage SET units=100').run();
  await reserveAiUsage(env, 'owner', 'chat');
  assert.equal(db.prepare('SELECT count(*) AS n FROM ai_usage').get()?.n, 3);
  assert.equal(
    db.prepare('SELECT units FROM ai_usage WHERE bucket=?').get(`user:owner:${day}`)?.units,
    2,
  );
});
const owner: User = { id: 'owner-audit', email: 'owner@example.com' };
const guest: User = { id: 'guest-audit', email: 'guest@example.com' };
async function eventFixture(environment: Env = local) {
  const db = createDatabase();
  const sql = {
    exec(query: string, ...params: (string | number)[]) {
      const statement = db.prepare(query);
      if (query.trim().startsWith('SELECT')) return { toArray: () => statement.all(...params) };
      statement.run(...params);
      return { toArray: () => [] };
    },
  };
  const agent = new EventAgent({ storage: { sql } } as unknown as DurableObjectState, {
    ...environment,
    DB: databaseBinding(db),
  });
  await agent.initialize(crypto.randomUUID(), owner, 'http://localhost');
  const request = async (action: string, body: unknown = {}, user = owner) =>
    JSON.parse(await agent.execute(user, action, JSON.stringify(body)));
  const save = async (changes: Partial<Brief>, base?: Brief) => {
    const current = base || (await request('get')).data.brief;
    return request('brief', {
      changes,
      base: Object.fromEntries(Object.keys(changes).map((k) => [k, current[k as keyof Brief]])),
    });
  };
  return { request, save, db };
}

test('failed model turn retries the same request without duplicate history or event quota; successful retry is idempotent', async () => {
  const event = await eventFixture(prod);
  const requestId = crypto.randomUUID();
  modelOutputs = [allow, new Error('simulated network failure')];
  const failed = await event.request('chat', { text: 'Team outing', requestId });
  assert.equal(failed.status, 502);
  modelOutputs = [
    allow,
    {
      decision: 'allow',
      fields: { ...blankIntakeFields, occasion: proposal('Team outing', 'Team outing') },
      guidance: '',
    },
  ];
  const retry = await event.request('chat', { text: 'Team outing', requestId });
  assert.equal(retry.ok, true);
  const replay = await event.request('chat', { text: 'Team outing', requestId });
  assert.equal(replay.ok, true);
  assert.equal(modelOutputs.length, 0);
  const document = JSON.parse(
    String(event.db.prepare('SELECT data FROM event_document WHERE id=1').get()?.data),
  );
  assert.equal(document.messages.filter((m: { role: string }) => m.role === 'user').length, 1);
  assert.equal(document.chatCount, 1);
  assert.equal(document.brief.occasion, 'Team outing');
});

test('independent stale edits merge, conflicting stale edits are rejected', async () => {
  const event = await eventFixture();
  const old = (await event.request('get')).data.brief;
  await event.save({ location: 'Austin, TX' }, old);
  const merged = await event.save({ budget: 100, budgetKind: 'total' }, old);
  assert.equal(merged.data.brief.location, 'Austin, TX');
  assert.equal(merged.data.brief.budget, 100);
  const conflict = await event.save({ location: 'Boston, MA' }, old);
  assert.equal(conflict.status, 409);
  assert.equal((await event.request('get')).data.brief.location, 'Austin, TX');
});

test('publishing supports flexible budgets, rejects late deadlines and closes once actual guests respond; guest view hides private notes', async () => {
  const event = await eventFixture();
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await event.save({
    ...complete,
    headcount: 2,
    budget: null,
    budgetKind: null,
    budgetFlexible: true,
    date: tomorrow,
    time: '08:00',
    timezone: 'America/Chicago',
    planningNotes: 'Private organizer note',
    description: 'See you there!',
  });
  const options = await event.request('research');
  await event.request('select', { ids: [options.data.options[0].id] });
  await event.request('add-guests', { guests: [{ name: 'Guest', email: guest.email }] });
  const late = await event.request('publish', {
    deadline: `${tomorrow}T23:00:00-06:00`,
    targetResponses: 1,
    reminders: true,
  });
  assert.equal(late.status, 400);
  const brief = (await event.request('get')).data.brief as Brief;
  const published = await event.request('publish', {
    deadline: `${tomorrow}T07:00:00-06:00`,
    targetResponses: expectedGuestResponses(brief, 1),
    reminders: true,
  });
  assert.equal(published.ok, true);
  const view = await event.request(
    'join',
    { token: published.data.guests[0].inviteToken, name: 'Guest' },
    guest,
  );
  assert.equal(view.data.brief.description, 'See you there!');
  assert.ok(!('planningNotes' in view.data.brief));
  assert.ok(!('budget' in view.data.brief));
  await event.request('rsvp', { rsvp: 'yes', votes: [] }, guest);
  const final = await event.request('get');
  assert.equal(final.data.status, 'finalized');
  assert.ok(
    final.data.notices.some(
      (notice: { title: string }) => notice.title === 'Everyone has responded!',
    ),
  );
  const status = final.data as EventDetail;
  modelOutputs = [allow];
  const reply = await publishedChat(prod, status, 'What is left to do?');
  assert.match(reply.reply, /1 guest is attending/);
  assert.match(reply.reply, /activity is confirmed/);
  assert.equal(modelOutputs.length, 0);
  modelOutputs = [
    allow,
    { decision: 'allow', reply: 'Please RSVP by Friday so we can confirm our reservation.' },
  ];
  const wording = await publishedChat(prod, status, 'Draft an RSVP reminder for me.');
  assert.match(wording.reply, /Please RSVP by Friday/);
  assert.equal(modelOutputs.length, 0);
});
