import type { Brief, RequiredBriefField } from '../shared.ts';
import { canResearchBrief, missingBriefFields } from '../shared.ts';

export const questions: Record<RequiredBriefField, string> = {
  occasion:
    'What are we getting together for? A birthday, team outing, dinner with friends, or something else?',
  location: 'Where should we look? A city and state or neighborhood is a great starting point.',
  budget: 'What budget should I aim for, total or per person?',
  vibe: 'What kind of experience are you imagining? For example, dinner, games, outdoors, or a relaxed meetup.',
  headcount: 'How many people are you expecting, including yourself if you are attending?',
};

export const nextQuestion = (brief: Brief) => missingBriefFields(brief)[0];

export function planningReply(brief: Brief, acknowledgement = '') {
  const missing = nextQuestion(brief);
  // The model supplies an acknowledgement. The current form determines the next question.
  const note = acknowledgement.includes('?') ? '' : acknowledgement.trim();
  if (!missing) {
    return [
      note,
      'Your event brief is ready. We can research options now; date and time can stay flexible if needed.',
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  return [
    note,
    missing === 'budget' && brief.budget !== null && !brief.budgetKind
      ? `Is your $${brief.budget.toLocaleString('en-US')} budget for the whole group or per person?`
      : questions[missing],
    canResearchBrief(brief)
      ? 'We can also start researching with the details you already have.'
      : 'Once we have a location, I can start looking for options.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

const researchFields = [
  'occasion',
  'location',
  'budget',
  'budgetKind',
  'budgetFlexible',
  'headcount',
  'organizerAttending',
  'vibe',
  'requirements',
  'description',
  'planningNotes',
  'date',
  'time',
  'timezone',
] as const;
export function researchContextChanged(before: Brief, after: Brief) {
  return researchFields.some((key) => before[key] !== after[key]);
}

const fieldLabels: Record<RequiredBriefField, string> = {
  occasion: 'event occasion',
  location: 'city or neighborhood',
  budget: 'budget',
  vibe: 'preferred activity or atmosphere',
  headcount: 'group size',
};
export function missingResearchDetails(brief: Brief) {
  return missingBriefFields(brief)
    .filter((field) => field !== 'location')
    .map((field) => fieldLabels[field]);
}

export function fallbackSearchTerms(brief: Brief, refinement: string): string[] {
  const explicit = refinement
    .trim()
    .replace(/\binstead of\s+[^,;.!]+[,;]\s*/gi, '')
    .replace(/\s+rather than\s+[^,;.!]+/gi, '');
  const context =
    explicit ||
    `${brief.occasion} ${brief.vibe} ${brief.description} ${brief.requirements} ${brief.planningNotes || ''}`;
  const cuisines = Array.from(
    new Set(
      context.match(
        /\b(?:Indian|Asian|Chinese|Japanese|Korean|Thai|Vietnamese|Italian|Mexican|Mediterranean|Nepalese|Pakistani|Ethiopian|Middle Eastern|American|vegetarian|vegan)\b/gi,
      ) || [],
    ),
  ).slice(0, 3);
  if (
    cuisines.length ||
    /\b(?:restaurants?|lunch|dinner|brunch|breakfast|cuisine|food|dining)\b/i.test(context)
  ) {
    const meal = context.match(/\b(?:lunch|dinner|brunch|breakfast)\b/i)?.[0] || '';
    const preference =
      cuisines[0] ||
      (/\b(?:family|kids?|children|stroller)\b/i.test(context) ? 'family friendly' : 'casual');
    const alternative = cuisines[1] || preference;
    return [
      `${preference} ${meal} restaurants menu`.replace(/\s+/g, ' '),
      `${alternative} restaurants group dining reservations`,
      `${preference} restaurants official website`,
    ];
  }
  const activities = Array.from(
    new Set(
      context.match(
        /\b(?:bowling|escape rooms?|mini golf|arcades?|hiking|museums?|picnics?|karaoke|pottery|cooking classes?|paintball|go karts?|trivia|comedy|concerts?|parks?|theaters?|theatre|spa|wine tasting|craft breweries)\b/gi,
      ) || [],
    ),
  ).slice(0, 3);
  if (activities.length)
    return [
      `${activities.join(' ')} group activities`,
      `${activities.join(' ')} prices reservations`,
      `${activities.join(' ')} official venues`,
    ];
  return [
    'things to do group activities',
    'group friendly activities prices reservations',
    'local attractions and experiences official websites',
  ];
}

export function searchQueries(location: string, terms: string[]) {
  const words = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const locationWords = words(location).filter(
    (word) => !['area', 'near', 'around', 'the'].includes(word),
  );
  return Array.from(
    new Set(
      terms.map((term) => {
        const phrase = term.trim().slice(0, 120);
        const phraseWords = new Set(words(phrase));
        return locationWords.length && locationWords.every((word) => phraseWords.has(word))
          ? phrase
          : `${phrase} ${location.trim()}`.trim();
      }),
    ),
  )
    .filter(Boolean)
    .slice(0, 3);
}

export function numberedSources<T>(items: T[], ids: number[]) {
  return Array.from(new Set(ids)).flatMap((id) =>
    Number.isInteger(id) && id >= 1 && id <= items.length ? [items[id - 1]] : [],
  );
}

// A guide or directory may mention a venue without being its website. Require
// a recognizable venue name in the site's own domain before assigning that label.
export function venueWebsiteMatchesName(
  name: string,
  url: string,
  location = '',
  sourceTitle = '',
) {
  try {
    const parsed = new URL(url);
    const domain = parsed.hostname.toLowerCase().split('.').at(-2) || '';
    if (
      /\b(?:directory|venue guide|visitor guide|travel guide|listing|listings|best things to do)\b/i.test(
        sourceTitle,
      ) ||
      /\/(?:listings?|directory|things-to-do)\//i.test(parsed.pathname) ||
      /^(?:visit|discover|explore|tripadvisor|yelp|facebook|instagram|google)/i.test(domain)
    )
      return false;
    const words = name.toLowerCase().match(/[a-z0-9]+/g) || [];
    const generic = new Set([
      'the',
      'restaurant',
      'cafe',
      'dining',
      'private',
      'room',
      'hotel',
      'grill',
      'bar',
      'kitchen',
      'eatery',
      'group',
      'house',
      'venue',
      'bowling',
      'family',
      'center',
      'centre',
      'activity',
      'activities',
      'event',
      'events',
      'space',
      'workshop',
    ]);
    for (const word of location.toLowerCase().match(/[a-z0-9]+/g) || []) generic.add(word);
    return words.some((word) => word.length >= 3 && !generic.has(word) && domain.includes(word));
  } catch {
    return false;
  }
}

export function normalizeEvidence(value: string) {
  return value
    .normalize('NFKC')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑‒–—−]/g, '-')
    .toLocaleLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function validUpdateEvidence(text: string, evidence: string) {
  const quoted = normalizeEvidence(evidence);
  const source = normalizeEvidence(text);
  if (!quoted) return false;
  const word = /[\p{L}\p{N}]/u;
  for (let index = source.indexOf(quoted); index >= 0; index = source.indexOf(quoted, index + 1)) {
    const before = source[index - 1] || '';
    const after = source[index + quoted.length] || '';
    if (
      !(word.test(quoted[0]) && word.test(before)) &&
      !(word.test(quoted.at(-1) || '') && word.test(after))
    )
      return true;
  }
  return false;
}

const commonWords = new Set([
  'a',
  'an',
  'the',
  'to',
  'for',
  'with',
  'of',
  'in',
  'on',
  'at',
  'and',
  'is',
  'are',
  'my',
  'our',
  'their',
  'your',
  'we',
  'i',
]);
export function groundedText(value: string, evidence: string) {
  if (validUpdateEvidence(evidence, value)) return true;
  const words = (text: string) =>
    (
      normalizeEvidence(text)
        .replace(/(\d+)(?:st|nd|rd|th)\b/g, '$1')
        .match(/[\p{L}]+|\d+/gu) || []
    )
      .filter((word) => !commonWords.has(word))
      .map((word) => word.replace(/(?:ing|s)$/, ''));
  const proposed = words(value).filter((word) => word.length > 1 || /\d/.test(word));
  const source = new Set(words(evidence));
  return (
    proposed.length > 0 &&
    proposed.every((word) => !/^\d+$/.test(word) || source.has(word)) &&
    proposed.filter((word) => source.has(word)).length / proposed.length >= 2 / 3
  );
}

type OccasionCandidate = { value: string; evidence: string };

export function resolveOccasion(
  current: string,
  text: string,
  candidate?: OccasionCandidate | null,
) {
  const message = text.trim().replace(/[‘’]/g, "'");
  const negative =
    /^(?:no|not|never|instead of|(?:i|we)\s+(?:don't|do not|aren't|are not|don't want))\b/i.test(
      message,
    );
  const proposed = candidate?.value.trim();
  if (
    proposed &&
    proposed.length <= 120 &&
    !/^(?:no|not|never|instead of)\b|\$|\b(?:per person|budget)\b/i.test(proposed) &&
    (!negative || /\b(?:but|instead|rather)\b/i.test(message)) &&
    !/^(?:\$?\d[\d,.]*(?:\s+(?:people|guests|participants|per person|total))?[.!]?|budget\b|location\b|(?:i|we)\s+(?:prefer|are looking for)\b)/i.test(
      message,
    ) &&
    candidate &&
    validUpdateEvidence(text, candidate.evidence) &&
    groundedText(proposed, candidate.evidence) &&
    (!current.trim() ||
      /\b(?:actually|instead|correction|change|switch|occasion|this is for|it's for|we(?:'re| are) (?:planning|hosting|celebrating))\b/i.test(
        message,
      ))
  )
    return proposed;
  if (negative || current.trim()) return current;

  // Recover a clearly stated purpose when the model overlooks the occasion.
  // Leave ambiguous requests for the normal follow-up question.
  const introduction =
    message.match(/^(?:i|we)(?:\s+(?:am|are)|'m|'re)\s+(?:planning|hosting|organizing)\s+(.+)/i) ||
    message.match(/^(?:i|we)\s+(?:want|need|would like)\s+to\s+(?:plan|host|organize)\s+(.+)/i) ||
    message.match(/^(?:please\s+)?help\s+(?:me|us)\s+(?:plan|host|organize)\s+(.+)/i) ||
    message.match(
      /^(?:(?:the\s+)?occasion\s+is|(?:it(?:'s| is)|this is)\s+for|planning|hosting)\s+(.+)/i,
    );
  if (
    !introduction &&
    (message.includes('?') ||
      /^(?:i|we|what|where|when|how|why|can|could|find|show|search|look|suggest|recommend|prefer|budget)\b/i.test(
        message,
      ))
  )
    return current;
  const purpose = (introduction?.[1] || message)
    .split(
      /[.!?;\n]|\s+(?:for\s+\d+\b(?:\s+(?:people|participants|guests|attendees|coworkers)\b)?|in\s+|near\s+|around\s+|at\s+|on\s+|with\s+(?:a\s+)?budget\b)/i,
    )[0]
    .replace(/^(?:a|an|the)\s+/i, '')
    .trim();
  if (!purpose || purpose.length > 120 || /\$|\b(?:budget|per person)\b/i.test(purpose))
    return current;
  if (
    !/\b(?:birthday|anniversary|milestone|graduation|wedding|reunion|retirement|shower|workshop|conference|seminar|meetup|retreat|outing|celebration|party|gathering|dinner|lunch|brunch|breakfast|picnic|game night|movie night|date night|fundraiser|holiday|reception|memorial|funeral|barbecue|cookout|potluck|meeting|hackathon|tournament|team[- ]building|get[- ]together)(?:\s+(?:for|with|to celebrate)\b.*)?$/i.test(
      purpose,
    )
  )
    return current;
  return purpose.replace(/^./, (character) => character.toUpperCase());
}
