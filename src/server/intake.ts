import { z } from 'zod';
import { canResearchBrief, initialBrief } from '../shared.ts';
import type { Brief, BudgetKind } from '../shared.ts';
import {
  groundedText,
  nextQuestion,
  normalizeEvidence,
  resolveOccasion,
  validUpdateEvidence,
} from './planning-logic.ts';
import { applyLocationTimezone, explicitTimezone, zonedDateTime } from './schedule.ts';
import { usableResearchLocation } from './scope-policy.ts';
import { briefSchema } from './validation.ts';

const candidate = z
  .object({
    value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
    evidence: z.string().max(2000),
    operation: z.enum(['set', 'add', 'remove', 'clear']).nullable(),
  })
  .nullable()
  .catch(null);

// Each slot is explicit so the model considers all fields even in a long
// initial message. Validate individual proposals after the structured response.
export const intakeFieldsSchema = z.object({
  title: candidate,
  occasion: candidate,
  location: candidate,
  budget: candidate,
  budgetKind: candidate,
  budgetFlexible: candidate,
  headcount: candidate,
  organizerAttending: candidate,
  vibe: candidate,
  requirements: candidate,
  date: candidate,
  time: candidate,
  timezone: candidate,
  planningNotes: candidate,
  description: candidate,
});
export type IntakeFields = z.infer<typeof intakeFieldsSchema>;
export const blankIntakeFields: IntakeFields = {
  title: null,
  occasion: null,
  location: null,
  budget: null,
  budgetKind: null,
  budgetFlexible: null,
  headcount: null,
  organizerAttending: null,
  vibe: null,
  requirements: null,
  date: null,
  time: null,
  timezone: null,
  planningNotes: null,
  description: null,
};
type Candidate = NonNullable<IntakeFields[keyof IntakeFields]>;

const changeCue =
  /\b(?:actually|instead|change|switch|update|correct|replace|make it|now|no longer)\b/i;
const removalCue = /\b(?:remove|clear|forget|no longer|don't need|do not need|without)\b/i;
const question = /^(?:can|could|would|should|what|where|when|how|why|is|are|do|does)\b/i;
const activityCue =
  /\b(?:vibe|activity|activities|atmosphere|experience|prefer|want|looking for|games?|dinner|lunch|brunch|restaurant|outdoors?|casual|formal|workshop|bowling|music|dancing|relaxed|fun|venue|food|cuisine)\b/i;
const requirementCue =
  /\b(?:require|requirements?|need|must|accessib\w*|wheelchair|stroller|dietary|allerg\w*|vegetarian|vegan|gluten|halal|kosher|wi-fi|wifi|parking|tables?|restrictions?)\b/i;
const publicCue =
  /\b(?:guest[- ]facing description|public description|description for (?:the )?guests|tell (?:the )?guests|guest description|(?:event )?description to share)\b/i;

function groundedCandidate(text: string, proposal: Candidate | null) {
  return proposal && validUpdateEvidence(text, proposal.evidence) ? proposal : null;
}
function textValue(proposal: Candidate | null) {
  if (!proposal || typeof proposal.value !== 'string') return '';
  const value = proposal.value.trim();
  return value && groundedText(value, proposal.evidence) ? value : '';
}

function amountIn(text: string, direct = false): number | null {
  const matches = Array.from(
    text.matchAll(
      /\$\s*(\d[\d,]*(?:\.\d{1,2})?)(\s*k\b)?|\b(\d[\d,]*(?:\.\d{1,2})?)\s*(dollars?|usd)\b/gi,
    ),
  );
  if (matches.length > 1) return null;
  const match = matches[0];
  let value: number;
  if (match) value = Number((match[1] || match[3]).replaceAll(',', '')) * (match[2] ? 1000 : 1);
  else {
    const plain = text.match(
      /^(?:\s*(?:about|around|up to|under|roughly|budget(?: is| of)?|total budget(?: is| of)?)\s+)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k\b)?(?:\s*(?:total|overall|per person|each|per guest|per head))?\s*[.!]?$/i,
    );
    if (!direct || !plain) return null;
    value = Number(plain[1].replaceAll(',', '')) * (plain[2] ? 1000 : 1);
  }
  if (/\$\s*[\d,.]+\s*(?:-|–|—|to)\s*\$?\s*\d/.test(text)) return null;
  return Number.isFinite(value) && value >= 0 && value <= 1_000_000 ? value : null;
}
function kindIn(text: string): BudgetKind | null {
  const total = /\b(?:total|overall|for (?:the )?(?:whole|entire) group|group budget)\b/i.test(
    text,
  );
  const per = /\b(?:per[- ](?:person|guest|head|participant)|each|pp)\b/i.test(text);
  return total === per ? null : total ? 'total' : 'per-person';
}

const units = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const numberWords = new RegExp(
  `\\b(?:(?:${tens.slice(2).join('|')})(?:[- ](?:${units.slice(1, 10).join('|')}))?|(?:one|two) hundred(?: and (?:${tens.slice(2).join('|')}|${units.slice(1).join('|')}))?|${units.slice(1).join('|')})\\b`,
  'gi',
);
function countIn(text: string): number | null {
  const phrase = normalizeEvidence(text)
    .replace(/\b(?:including|plus) (?:me|myself)\b/g, '')
    .trim();
  const numeric = phrase.match(
    /^(?:about |around |up to |roughly )?(\d+)(?:\s+(?:people|participants|guests|attendees|coworkers|of us))?[.!]?$/,
  );
  if (numeric) return Number(numeric[1]);
  const count = phrase.match(
    /\b(\d+)\s+(?:people|participants|guests|attendees|coworkers|of us)\b/,
  );
  if (count) return Number(count[1]);
  const group = phrase.match(/\bfor\s+(\d+)\s+(?:in|near|at|on|with)\b/);
  if (group) return Number(group[1]);
  const spelled = Array.from(phrase.matchAll(numberWords));
  if (spelled.length !== 1) return null;
  const word = spelled[0][0].replaceAll('-', ' ').split(' ');
  const direct = phrase
    .replace(/^(?:about|around|roughly)\s+/, '')
    .replace(/(?:\s+(?:people|participants|guests|attendees|coworkers|of us))?[.!]?$/, '')
    .trim();
  if (
    direct !== spelled[0][0] &&
    !new RegExp(
      `${spelled[0][0]}\\s+(?:people|participants|guests|attendees|coworkers|of us)`,
    ).test(phrase)
  )
    return null;
  if (word[1] === 'hundred')
    return (
      units.indexOf(word[0]) * 100 +
      Math.max(0, units.indexOf(word[3])) +
      Math.max(0, tens.indexOf(word[3])) * 10
    );
  return units.includes(word[0])
    ? units.indexOf(word[0])
    : Math.max(0, tens.indexOf(word[0])) * 10 + Math.max(0, units.indexOf(word[1]));
}

function clockIn(text: string) {
  const precise = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\s*(a\.?m\.?|p\.?m\.?)?\b/i);
  const meridiem = precise || text.match(/\b(1[0-2]|0?[1-9])\s*()([ap]\.?m\.?)\b/i);
  if (!meridiem) return '';
  let hour = Number(meridiem[1]);
  if (meridiem[3]) {
    if (hour < 1 || hour > 12) return '';
    hour = (hour % 12) + (meridiem[3].toLowerCase().startsWith('p') ? 12 : 0);
  }
  return `${String(hour).padStart(2, '0')}:${meridiem[2] || '00'}`;
}

function dateIn(text: string, today: string) {
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (iso) return iso;
  const date = new Date(`${today}T12:00:00Z`);
  if (/\btomorrow\b/i.test(text)) date.setUTCDate(date.getUTCDate() + 1);
  else if (!/\btoday\b/i.test(text)) {
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const weekday = text.match(
      /\b(?:next|this)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i,
    );
    if (weekday) {
      const offset = (days.indexOf(weekday[1].toLowerCase()) + 7 - date.getUTCDay()) % 7;
      date.setUTCDate(date.getUTCDate() + (offset || (/\bnext\b/i.test(weekday[0]) ? 7 : 0)));
    } else {
      const numeric = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
      const months = [
        'january',
        'february',
        'march',
        'april',
        'may',
        'june',
        'july',
        'august',
        'september',
        'october',
        'november',
        'december',
      ];
      const named = text.match(
        new RegExp(
          `\\b(${months.join('|')})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`,
          'i',
        ),
      );
      if (!numeric && !named) return '';
      const month = numeric ? Number(numeric[1]) : months.indexOf(named![1].toLowerCase()) + 1;
      const day = Number((numeric || named)![2]);
      const year = Number((numeric || named)![3] || today.slice(0, 4));
      const result = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return result;
    }
  }
  return date.toISOString().slice(0, 10);
}

function addDetail(current: string, value: string, max: number) {
  if (!current || validUpdateEvidence(current, value)) return current || value;
  if (validUpdateEvidence(value, current)) return value.length <= max ? value : current;
  const combined = `${current}${/[.!?;]$/.test(current) ? ' ' : '; '}${value}`;
  return combined.length <= max ? combined : current;
}

export function normalizeBrief(brief: Brief) {
  const next = { ...initialBrief, ...brief };
  if (next.budgetFlexible) {
    next.budget = null;
    next.budgetKind = null;
  }
  return next;
}

export function reconcileIntake(
  brief: Brief,
  text: string,
  fields: IntakeFields = blankIntakeFields,
  now = new Date(),
) {
  const next = normalizeBrief(brief);
  const waiting = nextQuestion(brief);
  const proposals = Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, groundedCandidate(text, value)]),
  ) as IntakeFields;
  const get = (field: keyof IntakeFields) => textValue(proposals[field]);
  const set = <K extends keyof Brief>(field: K, value: Brief[K]) => {
    const parsed = briefSchema.shape[field].safeParse(value);
    if (parsed.success) Object.assign(next, { [field]: parsed.data });
  };
  const occasion = get('occasion');
  next.occasion = resolveOccasion(
    brief.occasion,
    text,
    occasion && proposals.occasion
      ? { value: occasion, evidence: proposals.occasion.evidence }
      : null,
  );
  if (next.title === initialBrief.title && next.occasion) next.title = next.occasion.slice(0, 100);
  if (
    /\b(?:call (?:it|the event)|event (?:name|title)|name (?:it|the event)|title it)\b/i.test(
      text,
    ) &&
    get('title')
  )
    set('title', get('title'));

  const locationCue =
    /\b(?:location|located|venue in|city|neighborhood|move to|switch to|based in|(?:event|party|workshop|dinner|gathering|reunion|outing|meetup)\s+(?:will be\s+|is\s+)?(?:in|near|around)|(?:we|it)\s+(?:will be|are|is|want to meet)\s+(?:in|near|around))\b/i;
  const locationFromText = text.match(
    /\b(?:in|near|around)\s+([\p{L}][\p{L} .'-]{1,50},\s*[A-Z]{2})\b/iu,
  )?.[1];
  const location =
    get('location') ||
    locationFromText ||
    (waiting === 'location' &&
    !question.test(text) &&
    /^[\p{L}\d][\p{L}\d .,\-']{1,80}$/u.test(text.trim())
      ? text.trim()
      : '');
  if (
    location &&
    (waiting === 'location' ||
      locationCue.test(text) ||
      changeCue.test(text) ||
      (!brief.location && /\b(?:in|near|around)\b/i.test(text)) ||
      /^[\p{L} .'-]+,\s*[A-Z]{2}$/u.test(text.trim())) &&
    canResearchBrief({ ...next, location }) &&
    usableResearchLocation(location) &&
    !/\b(?:budget|guests|participants|people|dollars|per person|dinner|workshop|casual|relaxed|food|games)\b/i.test(
      location,
    )
  ) {
    set('location', location);
  }
  applyLocationTimezone(brief, next);
  const zoneEvidence = proposals.timezone?.evidence || '';
  const zoneCue =
    /\b(?:time zone|timezone|eastern time|central time|mountain time|pacific time|arizona time|alaska time|hawaiian time|america\/|pacific\/|\d\s*[ap]\.?m\.?\s+(?:ET|CT|MT|PT|EST|EDT|CST|CDT|MST|MDT|PST|PDT))\b/i;
  const timezoneText = zoneCue.test(text) ? text : zoneCue.test(zoneEvidence) ? zoneEvidence : '';
  const explicitZone = timezoneText && explicitTimezone(timezoneText);
  if (explicitZone) {
    next.timezone = explicitZone;
    next.timezoneConfirmed = true;
  }

  const budgetIntent =
    /\b(?:budget|spend|spending|afford|maximum|limit|under|up to|free event)\b/i.test(text) ||
    waiting === 'budget' ||
    ((!brief.budget ||
      changeCue.test(text) ||
      /^\s*\$?\d[\d,.]*\s+(?:per person|per guest|each|total|overall)[.!]?$/i.test(text)) &&
      kindIn(text) !== null);
  const flexible =
    /\b(?:no (?:set|fixed|specific|strict) budget|budget (?:is |can be )?flexible|flexible budget|budget (?:is )?(?:undecided|unknown)|no budget yet|don't have a budget|not sure (?:about|of) (?:the )?budget)\b/i.test(
      text,
    ) ||
    (waiting === 'budget' &&
      /^(?:flexible|undecided|not sure|no (?:fixed|set) amount(?: yet)?|open to suggestions)[.!]?$/i.test(
        text.trim(),
      ));
  if (budgetIntent && flexible) {
    next.budget = null;
    next.budgetKind = null;
    next.budgetFlexible = true;
  } else if (
    budgetIntent &&
    (!question.test(text) || /\b(?:budget|under|spend|keep (?:it|the event)|limit)\b/i.test(text))
  ) {
    const evidence = proposals.budget?.evidence || '';
    const multipleAmounts =
      (text.match(/\$\s*\d[\d,.]*/g) || []).length > 1 ||
      /\$\s*[\d,.]+\s*(?:-|–|—|to)\s*\$?\s*\d/.test(text);
    const amount = multipleAmounts
      ? null
      : /\b(?:free event|no cost|free of charge)\b/i.test(text)
        ? 0
        : (amountIn(text, true) ?? amountIn(evidence, true));
    const kind = kindIn(text);
    if (amount !== null) {
      next.budget = amount;
      next.budgetFlexible = false;
      next.budgetKind = kind || (amount === 0 ? 'total' : null);
    } else if (
      next.budget !== null &&
      kind &&
      !/\$|\d/.test(text) &&
      (waiting === 'budget' ||
        changeCue.test(text) ||
        /^(?:total|overall|per person|per guest|each)[.!]?$/i.test(text.trim()))
    ) {
      next.budgetKind = kind;
    }
  }

  const countIntent =
    waiting === 'headcount' ||
    /\bfor\s+\d+\s+(?:in|near|at|on|with)\b/i.test(text) ||
    (/\b(?:participants?|people|guests|attendees|coworkers|of us|headcount|group size)\b/i.test(
      text,
    ) &&
      (!brief.headcount ||
        changeCue.test(text) ||
        /\b(?:expect|coming|attending|we have|there will be|for \d|headcount|group size)\b/i.test(
          text,
        ) ||
        /^\s*\d+\s+(?:people|participants|guests|attendees|coworkers)[.!]?$/i.test(text)));
  if (
    countIntent &&
    (!question.test(text) || /\b(?:expect|planning|budget|can we accommodate)\b/i.test(text))
  ) {
    const count = countIn(text) ?? countIn(proposals.headcount?.evidence || '');
    const total =
      count === null ? null : count + (/\bplus (?:me|myself|the organizer)\b/i.test(text) ? 1 : 0);
    if (total !== null && total >= 1 && total <= 200) next.headcount = total;
  }
  if (
    /\b(?:including|plus|counting) (?:me|myself|the organizer)\b|\b(?:i am|i'm) attending\b/i.test(
      text,
    )
  )
    next.organizerAttending = true;
  if (
    /\b(?:excluding|not including|without) (?:me|myself|the organizer)\b|\b(?:i am not|i'm not|i won't be) attending\b/i.test(
      text,
    )
  )
    next.organizerAttending = false;

  const desired = text
    .match(/\b(?:i|we)\s+(?:want|prefer|would like|are looking for)\s+([^.!?;\n]+)/i)?.[1]
    ?.trim();
  const flexibleVibe =
    waiting === 'vibe' &&
    /^(?:anything|no preference|flexible|open to (?:anything|suggestions|ideas)|whatever works)[.!]?$/i.test(
      text.trim(),
    )
      ? 'Open to suggestions'
      : '';
  const vibe =
    get('vibe') ||
    (proposals.vibe && activityCue.test(proposals.vibe.evidence)
      ? proposals.vibe.evidence.trim()
      : '') ||
    (desired && activityCue.test(desired) ? desired : '') ||
    flexibleVibe ||
    (waiting === 'vibe' && !question.test(text) && activityCue.test(text) && text.length <= 500
      ? text.trim().replace(/[.!]$/, '')
      : '');
  if (
    vibe &&
    (waiting === 'vibe' || activityCue.test(text)) &&
    !/^(?:no|not|instead of|\$)/i.test(vibe)
  ) {
    const additive =
      proposals.vibe?.operation === 'add' || /\b(?:also|in addition|as well|too)\b/i.test(text);
    const value =
      (changeCue.test(text) && !additive) || !next.vibe ? vibe : addDetail(next.vibe, vibe, 500);
    set('vibe', value);
  }

  for (const field of ['requirements', 'planningNotes'] as const) {
    const proposal = proposals[field];
    const explicitRequirement =
      field === 'requirements'
        ? text
            .match(
              /\b(?:we|i|the group|one (?:guest|participant))\s+(?:also\s+)?(?:need|require|must have|has)\s+([^.!?;\n]+)/i,
            )?.[1]
            ?.trim()
        : '';
    const value =
      get(field) ||
      (proposal && field === 'requirements' && requirementCue.test(proposal.evidence)
        ? proposal.evidence.trim()
        : '') ||
      (explicitRequirement && requirementCue.test(explicitRequirement) ? explicitRequirement : '');
    const intent =
      field === 'requirements'
        ? requirementCue.test(text)
        : /\b(?:note|remember|private|for planning|flexible|no restrictions)\b/i.test(text);
    if ((!proposal && !value) || !intent) continue;
    if (proposal?.operation === 'clear' && /\b(?:clear|remove) (?:all|the entire)\b/i.test(text))
      set(field, '');
    else if (proposal?.operation === 'remove' && removalCue.test(text) && value) {
      const remaining = next[field]
        .split(/;\s*|\n/)
        .filter((part) => normalizeEvidence(part) !== normalizeEvidence(value));
      set(field, remaining.join('; '));
    } else if (value && proposal?.operation !== 'remove' && proposal?.operation !== 'clear') {
      const replaceAll = changeCue.test(text) && /\b(?:all|entire)\b/i.test(text);
      const replacement = text.match(/\breplace\s+([^.;]+?)\s+with\s+([^.;]+)/i);
      const previous = replacement
        ? next[field]
            .split(/;\s*|\n/)
            .filter((part) => normalizeEvidence(part) !== normalizeEvidence(replacement[1]))
            .join('; ')
        : next[field];
      set(
        field,
        replaceAll ? value : addDetail(previous, value, field === 'requirements' ? 1000 : 2000),
      );
    }
  }

  const description = get('description');
  if (
    publicCue.test(text) &&
    description &&
    !/\b(?:private|do not share|don't share|organizer only)\b/i.test(
      proposals.description?.evidence || '',
    )
  )
    set('description', description);
  if (publicCue.test(text) && proposals.description?.operation === 'clear' && removalCue.test(text))
    set('description', '');

  const today = zonedDateTime(now, next.timezone).slice(0, 10);
  const scheduleText =
    /\b(?:rsvp|response|voting) deadline\b/i.test(text) &&
    !/\b(?:event date|event starts|event is on|event time)\b/i.test(text)
      ? ''
      : text;
  const date = dateIn(scheduleText ? proposals.date?.evidence || scheduleText : '', today);
  if (date) set('date', date);
  else if (
    /\b(?:date (?:is )?flexible|date (?:is )?undecided|no (?:set|fixed) date|clear (?:the )?date)\b/i.test(
      text,
    )
  )
    next.date = '';
  const time = clockIn(scheduleText ? proposals.time?.evidence || scheduleText : '');
  if (time) set('time', time);
  else if (
    /\b(?:time (?:is )?flexible|time (?:is )?undecided|no (?:set|fixed) time|clear (?:the )?time)\b/i.test(
      text,
    )
  )
    next.time = '';

  return next;
}

const fieldNames: Partial<Record<keyof Brief, string>> = {
  title: 'event name',
  occasion: 'occasion',
  location: 'location',
  budget: 'budget',
  budgetKind: 'budget type',
  budgetFlexible: 'budget flexibility',
  headcount: 'group size',
  organizerAttending: 'organizer attendance',
  vibe: 'activity preferences',
  requirements: 'requirements',
  planningNotes: 'private notes',
  description: 'guest-facing description',
  date: 'date',
  time: 'time',
  timezone: 'time zone',
};
export function intakeAcknowledgement(before: Brief, after: Brief, guidance: string, text = '') {
  const changed = Object.entries(fieldNames)
    .filter(([key]) => before[key as keyof Brief] !== after[key as keyof Brief])
    .map(([, label]) => label);
  const safeGuidance =
    (question.test(text) || /\b(?:suggest|recommend|advice|refine)\b/i.test(text)) &&
    guidance &&
    !/\b(?:saved|updated|set|added|changed|cleared|removed|sent|booked|confirmed|recorded|noted|got it)\b/i.test(
      guidance,
    ) &&
    !guidance.includes('?')
      ? guidance
      : '';
  return [changed.length ? `I updated your ${changed.join(', ')}.` : '', safeGuidance]
    .filter(Boolean)
    .join('\n\n');
}
