export type EventStatus = 'draft' | 'collecting' | 'decision' | 'finalized' | 'cancelled';
export type Rsvp = 'pending' | 'yes' | 'no';
export type BudgetKind = 'per-person' | 'total';
export type PriceKind = 'published' | 'estimate' | 'unknown';

export interface Brief {
  title: string;
  occasion: string;
  location: string;
  date: string;
  time: string;
  timezone: string;
  timezoneConfirmed: boolean;
  budget: number | null;
  budgetKind: BudgetKind | null;
  budgetFlexible: boolean;
  vibe: string;
  headcount: number | null;
  organizerAttending: boolean;
  requirements: string;
  planningNotes: string;
  description: string;
}

export interface Option {
  id: string;
  name: string;
  category: string;
  description: string;
  address: string;
  price: number | null;
  priceKind: PriceKind;
  priceNote: string;
  website: string;
  phone: string;
  reservation: string;
  hours: string;
  sources: { title: string; url: string }[];
  researchedAt: string;
  preview: boolean;
}

export const unknownPriceNote = 'Confirm menu prices or group rates directly with the venue.';

export function venuePriceKind(
  option: Pick<Option, 'price' | 'priceKind' | 'priceNote'>,
): PriceKind {
  if (option.price === null) return 'unknown';
  if (option.priceKind !== 'published') return option.priceKind;
  const documentedRate =
    /\b(?:per[-\s](?:person|guest|participant|adult|seat)|admission|tickets?|prix fixe|fixed[-\s](?:price|menu)|set menu|buffet)\b/i;
  const estimatedRate =
    /\b(?:average|midpoint|typical|estimat\w*|range|menu items?|a la carte|[eé]ntr[eé]es?|dishes?)\b/i;
  return documentedRate.test(option.priceNote) && !estimatedRate.test(option.priceNote)
    ? 'published'
    : 'estimate';
}

export function venueDescription(option: Pick<Option, 'description' | 'price' | 'preview'>) {
  if (option.preview || option.price !== null) return option.description;
  const pricingClaim =
    /[$€£]|\b(?:prices?|priced|pricing|costs?|budget|affordable|cheap|inexpensive|expensive|dollars?|rates?|fees?|per[-\s]person|under\s+\d+)\b/i;
  return (
    option.description
      .split(/(?<=[.!?])\s+/)
      .filter((sentence) => !pricingClaim.test(sentence))
      .join(' ')
      .trim() || 'Contact the venue for more details.'
  );
}

export interface ResearchFeedback {
  message: string;
  suggestions: string[];
  sources: { title: string; url: string }[];
}

export interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  timestamp: string;
  scopeRejected?: boolean;
  requestId?: string;
  replyTo?: string;
  status?: 'pending' | 'failed';
}
export interface Guest {
  id: string;
  name: string;
  email: string;
  userId: string | null;
  inviteToken: string;
  rsvp: Rsvp;
  votes: string[];
  joinedAt: string | null;
}
export interface BoardPost {
  id: string;
  authorId: string;
  author: string;
  text: string;
  timestamp: string;
  parentId: string | null;
  organizer: boolean;
}
export interface Notice {
  id: string;
  title: string;
  text: string;
  timestamp: string;
  read: boolean;
}
export interface User {
  id: string;
  email: string;
}

export interface EventDetail {
  id: string;
  brief: Brief;
  status: EventStatus;
  options: Option[];
  researchFeedback?: ResearchFeedback;
  selectedIds: string[];
  finalOptionId: string | null;
  guests: Guest[];
  shareToken: string;
  deadline: string;
  targetResponses: number;
  voting: boolean;
  reminders: boolean;
  reservationDone: boolean;
  responsesClosedAt: string | null;
  messages: ChatMessage[];
  posts: BoardPost[];
  notices: Notice[];
  createdAt: string;
  updatedAt: string;
  emails: { to: string; subject: string; status: string }[];
}

export interface GuestView {
  id: string;
  brief: Omit<
    Brief,
    | 'budget'
    | 'budgetKind'
    | 'budgetFlexible'
    | 'requirements'
    | 'planningNotes'
    | 'organizerAttending'
    | 'timezoneConfirmed'
  >;
  status: EventStatus;
  options: Option[];
  finalOptionId: string | null;
  deadline: string;
  voting: boolean;
  guest: Pick<Guest, 'id' | 'name' | 'rsvp' | 'votes'> | null;
  posts: BoardPost[];
  counts: { yes: number; no: number; pending: number; voted: number };
}

export interface EventSummary {
  id: string;
  title: string;
  location: string;
  date: string;
  status: EventStatus;
  occasion: string;
  counts: { yes: number; no: number; pending: number; voted: number };
  headcount: number | null;
  updatedAt: string;
}

export const initialBrief: Brief = {
  title: 'Untitled event',
  occasion: '',
  location: '',
  date: '',
  time: '',
  timezone: 'America/New_York',
  timezoneConfirmed: false,
  budget: null,
  budgetKind: null,
  budgetFlexible: false,
  vibe: '',
  headcount: null,
  organizerAttending: true,
  requirements: '',
  planningNotes: '',
  description: '',
};

export const requiredBriefFields = ['occasion', 'location', 'budget', 'vibe', 'headcount'] as const;
export type RequiredBriefField = (typeof requiredBriefFields)[number];
export function missingBriefFields(brief: Brief): RequiredBriefField[] {
  return requiredBriefFields.filter((field) => {
    if (field === 'budget')
      return !brief.budgetFlexible && (brief.budget === null || brief.budgetKind === null);
    if (field === 'location') return !canResearchBrief(brief);
    const value = brief[field];
    return value === null || (typeof value === 'string' && !value.trim());
  });
}
export function canResearchBrief(brief: Brief) {
  return isUsableLocation(brief.location);
}
export function isUsableLocation(value: string) {
  const location = value.trim();
  return (
    !!location &&
    !/https?:\/\/|\bwww\.|@|[\r\n]|\b(?:site|inurl|filetype):/i.test(location) &&
    !/^(?:anywhere|any place|somewhere(?:\s+\w+)*|not sure|undecided|tbd|flexible|near me|nearby|local|online|virtual|usa|united states)[.!]?$/i.test(
      location,
    )
  );
}

export function expectedGuestResponses(brief: Brief, invited = 0) {
  return Math.max(
    invited,
    Math.max(0, (brief.headcount ?? 1) - (brief.organizerAttending ? 1 : 0)),
  );
}

export const statusLabel: Record<EventStatus, string> = {
  draft: 'Planning',
  collecting: 'Awaiting RSVPs',
  decision: 'Decision needed',
  finalized: 'Finalized',
  cancelled: 'Cancelled',
};
export const timezones = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Phoenix',
  'America/Anchorage',
  'Pacific/Honolulu',
];

export function countsOf(guests: Guest[]) {
  return {
    yes: guests.filter((g) => g.rsvp === 'yes').length,
    no: guests.filter((g) => g.rsvp === 'no').length,
    pending: guests.filter((g) => g.rsvp === 'pending').length,
    voted: guests.filter((g) => g.rsvp === 'yes' && g.votes.length > 0).length,
  };
}

export function money(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(value);
}
export function displayDate(value: string) {
  if (!value) return 'Date TBD';
  return new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
export function firstName(email: string) {
  return (email.split('@')[0].split(/[._+-]/)[0] || 'friend').replace(/^./, (c) => c.toUpperCase());
}
