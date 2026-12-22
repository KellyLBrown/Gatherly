import { Agent } from 'agents';
import { z } from 'zod';
import { canResearchBrief, countsOf, firstName, initialBrief } from '../shared';
import type { Brief, EventDetail, EventSummary, Guest, GuestView, User } from '../shared';
import type { Env } from './env';
import { isLocal } from './env';
import { sendEmail } from './auth';
import { chat, nextQuestion, publishedChat, research } from './planner';
import { planningReply, researchContextChanged } from './planning-logic';
import { AppError, briefSchema, fail, id, inviteSchema, now, parse, token } from './validation';
import { normalizeBrief } from './intake';
import { applyLocationTimezone, deadlineAfterEvent, inferTimezone } from './schedule';
import { reserveAiUsage } from './usage';

type Mail = {
  id: string;
  to: string;
  subject: string;
  text: string;
  status: 'queued' | 'sending' | 'sent' | 'preview' | 'failed';
  attempts: number;
  next: number;
};
type Document = Omit<EventDetail, 'emails'> & {
  owner: User;
  outbox: Mail[];
  reminderKeys: string[];
  chatCount: number;
  researchCount: number;
  researchRequest?: { id: string; status: 'pending' | 'complete'; timestamp: number };
  version: number;
  origin: string;
};
type Result = { ok: boolean; data?: unknown; status?: number; message?: string };
const message = (role: 'assistant' | 'user', text: string) => ({
  id: id(),
  role,
  text,
  timestamp: now(),
});

function mergeBriefEdit(
  current: Brief,
  body: unknown,
  allowed: readonly (keyof Brief)[] = Object.keys(briefSchema.shape) as (keyof Brief)[],
) {
  if (body && typeof body === 'object' && 'title' in body && !('changes' in body))
    fail(409, 'Refresh Gatherly to use the current event editor.');
  const { changes, base } = parse(
    z.object({
      changes: z.record(z.string(), z.unknown()),
      base: z.record(z.string(), z.unknown()),
    }),
    body,
  );
  const keys = Object.keys(changes) as (keyof Brief)[];
  for (const key of keys) {
    if (!allowed.includes(key) || !(key in base)) fail(400, 'Invalid event brief update.');
    if (base[key] !== current[key] && changes[key] !== current[key])
      fail(
        409,
        `The ${key} field changed in another session. Review the latest details before saving.`,
      );
  }
  const brief = normalizeBrief(parse(briefSchema, { ...current, ...changes }));
  if (keys.includes('timezone')) brief.timezoneConfirmed = true;
  return brief;
}

function newDocument(eventId: string, owner: User, origin: string): Document {
  return {
    id: eventId,
    owner,
    origin,
    brief: { ...initialBrief },
    status: 'draft',
    options: [],
    selectedIds: [],
    finalOptionId: null,
    guests: [],
    shareToken: token(),
    deadline: '',
    targetResponses: 0,
    voting: false,
    reminders: true,
    reservationDone: false,
    responsesClosedAt: null,
    messages: [
      message(
        'assistant',
        `Hey ${firstName(owner.email)}! I'm your Gatherly planner. Let’s put something wonderful together. What are we getting together for?`,
      ),
    ],
    posts: [],
    notices: [],
    createdAt: now(),
    updatedAt: now(),
    outbox: [],
    reminderKeys: [],
    chatCount: 0,
    researchCount: 0,
    version: 0,
  };
}
function notice(doc: Document, title: string, text: string) {
  doc.notices.unshift({ id: id(), title, text, timestamp: now(), read: false });
  doc.notices = doc.notices.slice(0, 150);
}
function email(doc: Document, key: string, to: string, subject: string, text: string) {
  if (!to || doc.outbox.some((mail) => mail.id === key)) return;
  doc.outbox.push({ id: key, to, subject, text, status: 'queued', attempts: 0, next: Date.now() });
}
function guestUrl(doc: Document, guest?: Guest) {
  return `${doc.origin}/join/${doc.id}/${guest?.inviteToken || doc.shareToken}`;
}
function organizerUrl(doc: Document) {
  return `${doc.origin}/events/${doc.id}`;
}
function invite(doc: Document, guest: Guest) {
  email(
    doc,
    `invite-${guest.id}`,
    guest.email,
    `You're invited to ${doc.brief.title}!`,
    `Hi ${guest.name || 'there'},\n\nYou have been invited to ${doc.brief.title}. ${doc.brief.location || ''}\nRSVP${doc.voting ? ' and vote for your favorite activities' : ''} by ${new Date(doc.deadline).toLocaleString('en-US', { timeZone: doc.brief.timezone })}.\n\n${guestUrl(doc, guest)}\n\nSee you there!`,
  );
}
function ownerNotice(doc: Document, key: string, title: string, text: string, mail = false) {
  notice(doc, title, text);
  if (mail)
    email(
      doc,
      key,
      doc.owner.email,
      `${doc.brief.title} — ${title}`,
      `${text}\n\n${organizerUrl(doc)}`,
    );
}
function assertOwner(doc: Document, user: User) {
  if (doc.owner.id !== user.id) fail(403, 'Only the organizer can do that.');
}
function ensureDraft(doc: Document) {
  if (doc.status !== 'draft') fail(409, 'This event has already been published.');
}
function ensureCollecting(doc: Document) {
  if (doc.status !== 'collecting' || Date.now() >= Date.parse(doc.deadline))
    fail(409, 'Responses are closed.');
}
function guestFor(doc: Document, user: User) {
  return doc.guests.find((g) => g.userId === user.id);
}
function activeGuest(doc: Document, user: User) {
  const guest = guestFor(doc, user);
  if (!guest) fail(403, 'Join this event with a verified email first.');
  return guest!;
}
function canView(doc: Document, user: User) {
  if (doc.owner.id !== user.id && !guestFor(doc, user))
    fail(403, 'Join this event with a verified email first.');
}
function detail(doc: Document): EventDetail {
  const {
    owner: _owner,
    outbox,
    reminderKeys: _keys,
    chatCount: _chat,
    researchCount: _research,
    researchRequest: _researchRequest,
    version: _version,
    origin: _origin,
    ...publicData
  } = doc;
  return {
    ...publicData,
    emails: outbox.map(({ to, subject, status }) => ({ to, subject, status })),
  };
}
function summary(doc: Document): EventSummary {
  return {
    id: doc.id,
    title: doc.brief.title,
    location: doc.brief.location,
    date: doc.brief.date,
    status: doc.status,
    occasion: doc.brief.occasion,
    counts: countsOf(doc.guests),
    headcount: doc.brief.headcount,
    updatedAt: doc.updatedAt,
  };
}
function guestView(doc: Document, user: User): GuestView {
  canView(doc, user);
  const {
    budget: _budget,
    budgetKind: _budgetKind,
    budgetFlexible: _budgetFlexible,
    requirements: _requirements,
    planningNotes: _planningNotes,
    organizerAttending: _organizerAttending,
    timezoneConfirmed: _timezoneConfirmed,
    ...brief
  } = doc.brief;
  const guest = guestFor(doc, user);
  return {
    id: doc.id,
    brief,
    status: doc.status,
    voting: doc.voting,
    options: doc.options.filter((option) =>
      doc.status === 'finalized'
        ? option.id === doc.finalOptionId
        : doc.selectedIds.includes(option.id),
    ),
    finalOptionId: doc.finalOptionId,
    deadline: doc.deadline,
    guest: guest ? { id: guest.id, name: guest.name, rsvp: guest.rsvp, votes: guest.votes } : null,
    posts: doc.posts,
    counts: countsOf(doc.guests),
  };
}
function closeResponses(doc: Document, reason: 'deadline' | 'all' | 'manual') {
  if (doc.status !== 'collecting') return;
  doc.responsesClosedAt = now();
  doc.status = doc.voting ? 'decision' : 'finalized';
  const c = countsOf(doc.guests);
  const text = `${c.yes} attending, ${c.no} declined, ${c.pending} invited without a response.${doc.targetResponses > doc.guests.length ? ` ${doc.targetResponses - doc.guests.length} expected guests haven't joined.` : ''}${doc.voting ? ` ${c.voted} submitted votes. Confirm the final activity when ready.` : ' Your event is finalized.'}`;
  ownerNotice(
    doc,
    'responses-closed',
    reason === 'all' ? 'Everyone has responded!' : 'RSVPs are closed',
    text,
    true,
  );
  if (!doc.voting) notifyFinal(doc);
}
function checkCompletion(doc: Document) {
  if (doc.status !== 'collecting') return;
  if (Date.now() >= Date.parse(doc.deadline)) return closeResponses(doc, 'deadline');
  if (
    doc.guests.length >= doc.targetResponses &&
    doc.guests.every(
      (guest) =>
        guest.rsvp !== 'pending' && (!doc.voting || guest.rsvp === 'no' || guest.votes.length > 0),
    )
  )
    closeResponses(doc, 'all');
}
function notifyFinal(doc: Document) {
  const option = doc.options.find((o) => o.id === doc.finalOptionId);
  const text = `${doc.brief.title} is finalized${option ? `! The selected activity is ${option.name}.` : '.'} ${doc.brief.date || ''} ${doc.brief.time || ''} ${doc.brief.location || ''}`;
  ownerNotice(doc, 'final-owner', 'Event finalized', text, true);
  for (const guest of doc.guests.filter((g) => g.rsvp === 'yes'))
    email(
      doc,
      `final-${guest.id}`,
      guest.email,
      `${doc.brief.title} is finalized!`,
      `${text}\n\n${guestUrl(doc, guest)}`,
    );
}
function makeGuest(name: string, emailAddress: string): Guest {
  return {
    id: id(),
    name,
    email: emailAddress,
    userId: null,
    inviteToken: token(),
    rsvp: 'pending',
    votes: [],
    joinedAt: null,
  };
}

export class EventAgent extends Agent<Env> {
  private read(): Document {
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS event_document (id INTEGER PRIMARY KEY, data TEXT NOT NULL)',
    );
    const row = this.ctx.storage.sql
      .exec<{ data: string }>('SELECT data FROM event_document WHERE id=1')
      .toArray()[0];
    if (!row) throw new AppError(404, 'Event not found.');
    const doc = JSON.parse(row.data) as Document;
    const legacyZone =
      doc.brief.timezoneConfirmed === undefined && doc.brief.timezone !== initialBrief.timezone;
    doc.brief = normalizeBrief(doc.brief);
    if (legacyZone) doc.brief.timezoneConfirmed = true;
    if (doc.status === 'draft' && !doc.brief.timezoneConfirmed) {
      doc.brief.timezone = inferTimezone(doc.brief.location) || doc.brief.timezone;
    }
    return doc;
  }
  private write(doc: Document) {
    doc.updatedAt = now();
    this.ctx.storage.sql.exec(
      'INSERT INTO event_document (id,data) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',
      JSON.stringify(doc),
    );
  }
  async initialize(eventId: string, owner: User, origin: string): Promise<void> {
    try {
      this.read();
    } catch (error) {
      if (!(error instanceof AppError) || error.status !== 404) throw error;
      this.write(newDocument(eventId, owner, origin));
    }
  }
  async execute(user: User, action: string, body: string): Promise<string> {
    try {
      return JSON.stringify({
        ok: true,
        data: await this.handle(user, action, JSON.parse(body)),
      } satisfies Result);
    } catch (error) {
      if (error instanceof AppError)
        return JSON.stringify({
          ok: false,
          status: error.status,
          message: error.message,
        } satisfies Result);
      console.error(
        'Event operation failed',
        action,
        error instanceof Error ? error.name : 'unknown',
      );
      return JSON.stringify({
        ok: false,
        status: 502,
        message: 'Something went wrong while processing this event. Please try again.',
      } satisfies Result);
    }
  }
  private async handle(user: User, action: string, body: unknown): Promise<unknown> {
    let doc = this.read();
    if (doc.status === 'collecting') {
      checkCompletion(doc);
      if (doc.responsesClosedAt) {
        this.write(doc);
        await this.ensureTick();
        doc = this.read();
      }
    }
    if (action === 'guest') return guestView(doc, user);
    if (action === 'join') {
      const input = parse(
        z.object({ token: z.string().length(48), name: z.string().trim().max(80).default('') }),
        body,
      );
      if (doc.status === 'draft' || doc.status === 'cancelled')
        fail(404, 'This invitation is unavailable.');
      if (doc.owner.id === user.id) return guestView(doc, user);
      const existing = guestFor(doc, user);
      if (existing) return guestView(doc, user);
      const individual = doc.guests.find((g) => g.inviteToken === input.token);
      if (!individual && doc.shareToken !== input.token) fail(404, 'This invitation is invalid.');
      if (individual?.email && individual.email !== user.email)
        fail(403, 'This invitation was sent to a different email address.');
      const matched = doc.guests.find((g) => g.email === user.email);
      if (individual && matched && individual.id !== matched.id)
        fail(409, 'Use your own invitation link.');
      const candidate = individual || matched;
      if (candidate?.userId) fail(403, 'This invitation has already been claimed.');
      if (!candidate) {
        ensureCollecting(doc);
        if (doc.guests.length >= 200) fail(409, 'This event has reached its guest limit.');
      }
      const guest = candidate || makeGuest(input.name || firstName(user.email), user.email);
      guest.name = input.name || guest.name || firstName(user.email);
      guest.email = user.email;
      guest.userId = user.id;
      guest.joinedAt = now();
      if (!candidate) doc.guests.push(guest);
      ownerNotice(doc, `joined-${guest.id}`, 'A guest joined', `${guest.name} joined your event.`);
      this.write(doc);
      return guestView(doc, user);
    }
    if (action === 'rsvp') {
      ensureCollecting(doc);
      const guest = activeGuest(doc, user);
      const input = parse(
        z.object({ rsvp: z.enum(['yes', 'no']), votes: z.array(z.string()).max(5).default([]) }),
        body,
      );
      if (input.votes.some((v) => !doc.selectedIds.includes(v)))
        fail(400, 'Choose from the offered activities.');
      const votes = input.rsvp === 'yes' && doc.voting ? [...new Set(input.votes)] : [];
      if (guest.rsvp !== input.rsvp || guest.votes.join() !== votes.join()) {
        const changedRsvp = guest.rsvp !== input.rsvp;
        guest.rsvp = input.rsvp;
        guest.votes = votes;
        ownerNotice(
          doc,
          `response-${guest.id}-${Math.floor(Date.now() / 900000)}`,
          changedRsvp ? 'New RSVP' : 'Votes updated',
          `${guest.name} ${input.rsvp === 'yes' ? 'is attending' : 'declined'}${votes.length ? ` and chose ${votes.length} ${votes.length === 1 ? 'activity' : 'activities'}` : ''}.`,
          true,
        );
        checkCompletion(doc);
        this.write(doc);
        await this.ensureTick();
      }
      return guestView(this.read(), user);
    }
    if (action === 'post' || action === 'guest-post') {
      canView(doc, user);
      if (doc.status === 'cancelled') fail(409, 'This event was cancelled.');
      const input = parse(
        z.object({
          text: z.string().trim().min(1).max(1000),
          parentId: z.string().nullable().default(null),
        }),
        body,
      );
      if (input.parentId && !doc.posts.some((p) => p.id === input.parentId))
        fail(404, 'That message no longer exists.');
      if (doc.posts.length >= 500) fail(409, 'The message board has reached its limit.');
      if (
        doc.posts.filter(
          (p) => p.authorId === user.id && Date.now() - Date.parse(p.timestamp) < 60000,
        ).length >= 8
      )
        fail(429, 'Please wait before posting again.');
      const organizer = doc.owner.id === user.id;
      doc.posts.push({
        id: id(),
        authorId: user.id,
        author: organizer ? firstName(user.email) : activeGuest(doc, user).name,
        text: input.text,
        timestamp: now(),
        parentId: input.parentId,
        organizer,
      });
      this.write(doc);
      return organizer && action === 'post' ? detail(doc) : guestView(doc, user);
    }
    assertOwner(doc, user);
    if (action === 'get') return detail(doc);
    if (action === 'summary') return summary(doc);
    if (action === 'brief') {
      ensureDraft(doc);
      const brief = mergeBriefEdit(doc.brief, body);
      applyLocationTimezone(doc.brief, brief);
      if (JSON.stringify(brief) !== JSON.stringify(doc.brief)) {
        if (researchContextChanged(doc.brief, brief)) {
          doc.options = [];
          doc.selectedIds = [];
          delete doc.researchFeedback;
          delete doc.researchRequest;
        }
        doc.brief = brief;
        doc.version++;
        doc.messages.push(
          message('assistant', planningReply(brief, 'I’ve updated your event brief.')),
        );
        this.write(doc);
      }
    } else if (action === 'chat') {
      if (doc.status === 'cancelled') fail(409, 'This event was cancelled.');
      const input = parse(
        z.object({
          text: z.string().trim().min(1).max(2000),
          requestId: z.string().uuid().optional(),
        }),
        body,
      );
      const requestId = input.requestId || id();
      const existing = doc.messages.find(
        (item) => item.role === 'user' && item.requestId === requestId,
      );
      if (existing && existing.text !== input.text)
        fail(409, 'Use a new request for a different message.');
      if (existing && doc.messages.some((item) => item.replyTo === requestId)) return detail(doc);
      const pending = doc.messages.find(
        (item) => item.status === 'pending' && Date.now() - Date.parse(item.timestamp) < 120_000,
      );
      if (pending)
        fail(409, 'Your planner is still processing a message. Please wait before retrying.');
      if (doc.chatCount >= 60)
        fail(
          429,
          'This event has reached its planning message limit. You can still edit the event brief.',
        );
      // A unique user turn is retained on failure, allowing a safe retry that
      // reuses the message and doesn't consume the event's completed-turn limit.
      for (const item of doc.messages) if (item.status === 'pending') item.status = 'failed';
      if (existing) {
        existing.status = 'pending';
        existing.timestamp = now();
      } else doc.messages.push({ ...message('user', input.text), requestId, status: 'pending' });
      doc.version++;
      const version = doc.version;
      this.write(doc);
      const wasDraft = doc.status === 'draft';
      const reserve = () => reserveAiUsage(this.env, user.id, 'chat');
      try {
        const history = doc.messages.filter((item) => item.requestId !== requestId);
        const reply = wasDraft
          ? await chat(this.env, doc.brief, history, input.text, doc.researchFeedback, reserve)
          : await publishedChat(
              this.env,
              {
                ...detail(doc),
                messages: [
                  ...history,
                  ...doc.messages.filter((item) => item.requestId === requestId),
                ],
              },
              input.text,
              reserve,
            );
        doc = this.read();
        if (
          doc.version !== version ||
          doc.status === 'cancelled' ||
          (wasDraft && doc.status !== 'draft')
        )
          fail(409, 'Your event changed while the agent was working. Try again.');
        if (reply.brief) {
          if (researchContextChanged(doc.brief, reply.brief)) {
            doc.options = [];
            doc.selectedIds = [];
            delete doc.researchFeedback;
            delete doc.researchRequest;
          }
          doc.brief = reply.brief;
        }
        const turn = doc.messages.find((item) => item.requestId === requestId)!;
        delete turn.status;
        if (!reply.scopeAccepted) turn.scopeRejected = true;
        doc.chatCount++;
        doc.messages.push({ ...message('assistant', reply.reply), replyTo: requestId });
        this.write(doc);
      } catch (error) {
        doc = this.read();
        const turn = doc.messages.find((item) => item.requestId === requestId);
        if (turn?.status === 'pending') {
          turn.status = 'failed';
          this.write(doc);
        }
        throw error;
      }
    } else if (action === 'research') {
      ensureDraft(doc);
      if (!canResearchBrief(doc.brief))
        fail(400, 'Add a city, state or neighborhood before researching.');
      const input = parse(
        z.object({
          refinement: z.string().trim().max(300).default(''),
          requestId: z.string().uuid().optional(),
        }),
        body,
      );
      const requestId = input.requestId || id();
      if (doc.researchRequest?.id === requestId && doc.researchRequest.status === 'complete')
        return detail(doc);
      if (doc.researchCount >= 8) fail(429, 'This event has reached its research limit.');
      if (
        doc.researchRequest?.status === 'pending' &&
        Date.now() - doc.researchRequest.timestamp < 120_000
      )
        fail(409, 'Research is already in progress.');
      doc.version++;
      const version = doc.version;
      doc.researchRequest = { id: requestId, status: 'pending', timestamp: Date.now() };
      this.write(doc);
      try {
        const result = await research(this.env, doc.brief, input.refinement, () =>
          reserveAiUsage(this.env, user.id, 'research'),
        );
        doc = this.read();
        if (doc.version !== version || doc.status !== 'draft')
          fail(409, 'Your event changed during research. Try again.');
        if (result.options.length) {
          doc.options = result.options;
          doc.selectedIds = [];
          doc.researchCount++;
        }
        const feedback =
          !result.options.length && doc.options.length
            ? {
                ...result.feedback,
                message: `${result.feedback.message} Your previous venue options are shown below.`,
              }
            : result.feedback;
        doc.researchFeedback = feedback;
        doc.messages.push(
          message('assistant', [feedback.message, ...feedback.suggestions].join('\n\n')),
        );
        doc.researchRequest = { id: requestId, status: 'complete', timestamp: Date.now() };
        this.write(doc);
      } catch (error) {
        doc = this.read();
        if (doc.researchRequest?.id === requestId && doc.researchRequest.status === 'pending') {
          delete doc.researchRequest;
          this.write(doc);
        }
        throw error;
      }
    } else if (action === 'select') {
      ensureDraft(doc);
      const input = parse(z.object({ ids: z.array(z.string()).max(5) }), body);
      if (input.ids.some((optionId) => !doc.options.some((o) => o.id === optionId)))
        fail(400, 'Unknown activity.');
      doc.selectedIds = [...new Set(input.ids)];
      this.write(doc);
    } else if (action === 'add-guests') {
      if (!['draft', 'collecting'].includes(doc.status)) fail(409, 'Guest registration is closed.');
      if (doc.status === 'collecting') ensureCollecting(doc);
      const input = parse(z.object({ guests: z.array(inviteSchema).min(1).max(50) }), body);
      for (const item of input.guests) {
        if (!item.email && !item.name) fail(400, 'Enter a name or email.');
        if (
          item.email === doc.owner.email ||
          (item.email && doc.guests.some((g) => g.email === item.email))
        )
          continue;
        if (doc.guests.length >= 200) fail(400, 'The event guest limit is 200.');
        const guest = makeGuest(item.name || (item.email ? firstName(item.email) : ''), item.email);
        doc.guests.push(guest);
        if (doc.status === 'collecting') invite(doc, guest);
      }
      this.write(doc);
      if (doc.status === 'collecting') await this.ensureTick();
    } else if (action === 'remove-guest') {
      ensureDraft(doc);
      const { guestId } = parse(z.object({ guestId: z.string() }), body);
      doc.guests = doc.guests.filter((g) => g.id !== guestId);
      this.write(doc);
    } else if (action === 'publish') {
      ensureDraft(doc);
      if (nextQuestion(doc.brief)) fail(400, 'Finish the event brief first.');
      if (!doc.selectedIds.length) fail(400, 'Choose at least one activity.');
      const input = parse(
        z.object({
          deadline: z.string().datetime({ offset: true }),
          targetResponses: z.number().int().min(0).max(200),
          reminders: z.boolean(),
        }),
        body,
      );
      if (Date.parse(input.deadline) <= Date.now())
        fail(400, 'Choose an RSVP deadline in the future.');
      if (doc.brief.date && !doc.brief.timezoneConfirmed && !inferTimezone(doc.brief.location))
        fail(400, 'Confirm the event time zone before publishing.');
      if (deadlineAfterEvent(input.deadline, doc.brief))
        fail(400, 'RSVP deadline must be before the event starts.');
      doc.deadline = input.deadline;
      doc.targetResponses = Math.max(input.targetResponses, doc.guests.length);
      doc.reminders = input.reminders;
      doc.voting = doc.selectedIds.length > 1;
      doc.finalOptionId = doc.voting ? null : doc.selectedIds[0];
      doc.status = 'collecting';
      const remaining = Date.parse(doc.deadline) - Date.now();
      if (remaining <= 72 * 3600000) doc.reminderKeys.push('72h');
      if (remaining <= 24 * 3600000) doc.reminderKeys.push('24h');
      for (const guest of doc.guests) invite(doc, guest);
      ownerNotice(
        doc,
        'published',
        'Invitations are open',
        'Your event is ready to share. Gatherly will keep track of responses.',
      );
      this.write(doc);
      await this.ensureTick();
    } else if (action === 'close') {
      ensureCollecting(doc);
      closeResponses(doc, 'manual');
      this.write(doc);
      await this.ensureTick();
    } else if (action === 'finalize') {
      if (doc.status !== 'decision') fail(409, 'Close responses before confirming the winner.');
      const { optionId } = parse(z.object({ optionId: z.string() }), body);
      if (!doc.selectedIds.includes(optionId)) fail(400, 'Choose an offered activity.');
      doc.finalOptionId = optionId;
      doc.status = 'finalized';
      notifyFinal(doc);
      this.write(doc);
      await this.ensureTick();
    } else if (action === 'reservation') {
      const { done } = parse(z.object({ done: z.boolean() }), body);
      doc.reservationDone = done;
      this.write(doc);
    } else if (action === 'update-details') {
      if (doc.status === 'draft' || doc.status === 'cancelled')
        fail(409, 'This event has no published details to update.');
      const details = mergeBriefEdit(doc.brief, body, [
        'title',
        'date',
        'time',
        'timezone',
        'description',
      ]);
      if (doc.status === 'collecting' && deadlineAfterEvent(doc.deadline, details))
        fail(400, 'The event date cannot come before the RSVP deadline.');
      if (
        Object.entries(details).some(
          ([key, value]) => doc.brief[key as keyof typeof doc.brief] !== value,
        )
      ) {
        doc.brief = { ...doc.brief, ...details };
        doc.version++;
        const summary = `${doc.brief.title} has updated event details. Date: ${doc.brief.date || 'to be confirmed'}${doc.brief.time ? ` at ${doc.brief.time} (${doc.brief.timezone})` : ''}.`;
        notice(doc, 'Event details updated', summary);
        for (const guest of doc.guests.filter((guest) => guest.rsvp !== 'no'))
          email(
            doc,
            `details-${doc.version}-${guest.id}`,
            guest.email,
            `${doc.brief.title} — event update`,
            `${summary}\n\n${guestUrl(doc, guest)}`,
          );
        this.write(doc);
        await this.ensureTick();
      }
    } else if (action === 'remind') {
      ensureCollecting(doc);
      const key = `manual-${Math.floor(Date.now() / 86400000)}`;
      this.addReminders(doc, key, true);
      this.write(doc);
      await this.ensureTick();
    } else if (action === 'read-notices') {
      for (const notification of doc.notices) notification.read = true;
      this.write(doc);
    } else if (action === 'delete-post') {
      const { postId } = parse(z.object({ postId: z.string() }), body);
      const removed = new Set([postId]);
      for (const post of doc.posts)
        if (post.parentId && removed.has(post.parentId)) removed.add(post.id);
      doc.posts = doc.posts.filter((p) => !removed.has(p.id));
      this.write(doc);
    } else if (action === 'cancel') {
      if (doc.status === 'cancelled') return detail(doc);
      const wasPublished = doc.status !== 'draft';
      doc.status = 'cancelled';
      for (const mail of doc.outbox) if (mail.status === 'queued') mail.status = 'failed';
      if (wasPublished)
        for (const guest of doc.guests)
          email(
            doc,
            `cancel-${guest.id}`,
            guest.email,
            `${doc.brief.title} has been cancelled`,
            `The organizer cancelled ${doc.brief.title}.`,
          );
      this.write(doc);
      if (wasPublished) await this.ensureTick();
    } else fail(404, 'Unknown event operation.');
    return detail(this.read());
  }
  private addReminders(doc: Document, key: string, manual = false) {
    if (doc.reminderKeys.includes(key)) return;
    const outstanding = doc.guests.filter(
      (g) => g.rsvp === 'pending' || (doc.voting && g.rsvp === 'yes' && !g.votes.length),
    );
    const unjoined = Math.max(0, doc.targetResponses - doc.guests.length);
    if (!outstanding.length && !unjoined) return;
    doc.reminderKeys.push(key);
    for (const guest of outstanding)
      email(
        doc,
        `${key}-${guest.id}`,
        guest.email,
        `A quick reminder for ${doc.brief.title}`,
        `Hi ${guest.name}, please RSVP${doc.voting ? ' and vote if attending' : ''} before the deadline.\n\n${guestUrl(doc, guest)}`,
      );
    const text = `${outstanding.length} invited guests still need to respond${unjoined ? `, plus ${unjoined} expected guests who haven't joined` : ''}. ${outstanding.filter((g) => !g.email).length} outstanding guests have no email address.`;
    ownerNotice(doc, `reminder-${key}`, manual ? 'Reminders queued' : 'RSVP reminder', text, true);
  }
  private async ensureTick() {
    await this.scheduleEvery(60, 'tick');
    await this.tick();
  }
  async tick() {
    let doc = this.read();
    if (doc.status === 'collecting') {
      checkCompletion(doc);
      if (doc.status === 'collecting' && doc.reminders) {
        const remaining = Date.parse(doc.deadline) - Date.now();
        if (remaining <= 24 * 3600000) {
          doc.reminderKeys.includes('72h') || doc.reminderKeys.push('72h');
          this.addReminders(doc, '24h');
        } else if (remaining <= 72 * 3600000) this.addReminders(doc, '72h');
      }
      this.write(doc);
    }
    for (let i = 0; i < 20; i++) {
      doc = this.read();
      const next = doc.outbox.find(
        (m) =>
          (m.status === 'queued' && m.next <= Date.now()) ||
          (m.status === 'sending' && m.next <= Date.now()),
      );
      if (!next) break;
      next.status = 'sending';
      next.attempts++;
      next.next = Date.now() + 120000;
      this.write(doc);
      let success = false;
      try {
        await sendEmail(this.env, next.to, next.subject, next.text);
        success = true;
      } catch {
        console.error('Gatherly email delivery failed');
      }
      doc = this.read();
      const current = doc.outbox.find((m) => m.id === next.id);
      if (current && current.status === 'sending' && current.attempts === next.attempts) {
        current.status = success
          ? isLocal(this.env)
            ? 'preview'
            : 'sent'
          : current.attempts >= 3
            ? 'failed'
            : 'queued';
        current.next = Date.now() + 60000 * current.attempts;
        this.write(doc);
      }
    }
    doc = this.read();
    if (
      doc.status !== 'collecting' &&
      !doc.outbox.some((m) => m.status === 'queued' || m.status === 'sending')
    ) {
      for (const schedule of await this.listSchedules())
        if (schedule.callback === 'tick') await this.cancelSchedule(schedule.id);
    }
  }
}
