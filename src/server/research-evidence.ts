import { z } from 'zod';
import type { Option, PriceKind } from '../shared.ts';
import { unknownPriceNote, venueDescription } from '../shared.ts';
import {
  groundedText,
  normalizeEvidence,
  validUpdateEvidence,
  venueWebsiteMatchesName,
} from './planning-logic.ts';
import { unsafePlanningReply } from './scope-policy.ts';

// Structured output has a permissive scalar shape. Individual candidates and
// claims are checked independently so a malformed price cannot erase a shortlist.
const scalar = z.union([z.string(), z.number(), z.null(), z.boolean()]);
export const candidateSchema = z
  .object({
    name: scalar,
    category: scalar,
    description: scalar,
    address: scalar,
    price: scalar,
    priceKind: scalar,
    priceNote: scalar,
    phone: scalar,
    reservation: scalar,
    hours: scalar,
    sourceIds: z.array(scalar).default([]),
    websiteSourceId: scalar,
    claims: z.array(z.object({ field: scalar, sourceId: scalar, quote: scalar })).default([]),
  })
  .partial();
export type VenueCandidate = z.infer<typeof candidateSchema>;
export type VenueEvidence = {
  id: number;
  title: string;
  url: string;
  snippet?: string;
  page?: string;
};

function clean(value: unknown, limit: number) {
  return typeof value === 'string' && value.trim().length <= limit && !unsafePlanningReply(value)
    ? value.trim()
    : '';
}
const numberId = (value: unknown) =>
  typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))
    ? Number(value)
    : NaN;
const sourceText = (source: VenueEvidence) =>
  [source.title, source.snippet, source.page].filter(Boolean).join('\n');

function supportsName(name: string, source: VenueEvidence, location: string) {
  const text = sourceText(source);
  if (validUpdateEvidence(text, name) || groundedText(name, text)) return true;
  const generic = new Set([
    'the',
    'a',
    'an',
    'restaurant',
    'venue',
    'family',
    'center',
    'centre',
    'bowling',
    'workshop',
    'group',
    'event',
    'events',
    'studio',
    'activity',
    'activities',
    'bar',
    'cafe',
    'hotel',
    'museum',
  ]);
  for (const word of normalizeEvidence(location).match(/[\p{L}\p{N}]+/gu) || []) generic.add(word);
  const distinctive = (normalizeEvidence(name).match(/[\p{L}\p{N}]+/gu) || []).filter(
    (word) => word.length > 2 && !generic.has(word),
  );
  return distinctive.length > 0 && distinctive.every((word) => validUpdateEvidence(text, word));
}

export function validateVenueCandidate(
  candidate: VenueCandidate,
  evidence: VenueEvidence[],
  location: string,
): Omit<Option, 'id' | 'researchedAt' | 'preview'> | null {
  const name = clean(candidate.name, 160);
  if (!name) return null;
  const ids = new Set((candidate.sourceIds || []).map(numberId));
  const linked = evidence.filter(
    (source) => ids.has(source.id) && supportsName(name, source, location),
  );
  if (!linked.length) return null;
  const websiteCandidate = linked.find(
    (source) => source.id === numberId(candidate.websiteSourceId),
  );
  const website =
    websiteCandidate &&
    venueWebsiteMatchesName(name, websiteCandidate.url, location, websiteCandidate.title)
      ? websiteCandidate.url
      : '';

  function verifiedQuote(field: string) {
    for (const claim of candidate.claims || []) {
      const source = linked.find((item) => item.id === numberId(claim.sourceId));
      const quote = clean(claim.quote, 500);
      if (
        !source ||
        !quote ||
        claim.field !== field ||
        !validUpdateEvidence(sourceText(source), quote)
      )
        continue;
      if (
        !validUpdateEvidence(quote, name) &&
        !groundedText(name, quote) &&
        !venueWebsiteMatchesName(name, source.url, location, source.title)
      )
        continue;
      return quote;
    }
    return '';
  }
  function exactClaim(field: 'address' | 'hours' | 'reservation', max: number) {
    const value = clean(candidate[field], max);
    const quote = verifiedQuote(field);
    return value && quote && validUpdateEvidence(quote, value) ? value : '';
  }
  const phoneValue = clean(candidate.phone, 60);
  const digits = (text: string) => text.replace(/\D/g, '');
  const phone =
    digits(phoneValue).length >= 7 &&
    verifiedQuote('phone')
      .match(/\+?\d[\d().\s-]{6,}\d/g)
      ?.some((item) => digits(item) === digits(phoneValue))
      ? phoneValue
      : '';

  const priceQuote = verifiedQuote('price');
  const amounts = Array.from(priceQuote.matchAll(/\$\s*(\d[\d,]*(?:\.\d{1,2})?)/g), (match) =>
    Number(match[1].replaceAll(',', '')),
  );
  const proposed =
    typeof candidate.price === 'number' ? candidate.price : canParsePrice(candidate.price);
  let price: number | null = null;
  let priceKind: PriceKind = 'unknown';
  let priceNote = unknownPriceNote;
  if (proposed !== null && proposed >= 0 && proposed <= 1_000_000 && amounts.length) {
    const actual = amounts.some((amount) => amount === proposed);
    const average = amounts.reduce((sum, amount) => sum + amount, 0) / amounts.length;
    if (actual || (amounts.length > 1 && Math.abs(average - proposed) < 0.05)) {
      price = proposed;
      const documented =
        /\b(?:per[- ](?:person|guest|participant|adult|seat)|admission|tickets?|prix fixe|fixed[- ](?:price|menu)|set menu|buffet)\b/i.test(
          priceQuote,
        );
      const menuItem = /\b(?:menu items?|[eé]ntr[eé]es?|a la carte|range|from|starting)\b/i.test(
        priceQuote,
      );
      priceKind =
        actual && amounts.length === 1 && documented && !menuItem ? 'published' : 'estimate';
      priceNote =
        priceKind === 'published'
          ? `Source documents $${price} per person or ticket.`
          : actual
            ? `Source lists $${price} for an item or activity. Confirm the full per-person cost and group rates.`
            : `Estimate from documented prices ($${Math.min(...amounts)}–$${Math.max(...amounts)}). Confirm group rates.`;
    }
  }

  const descriptionQuote = verifiedQuote('description');
  const proposedDescription = clean(candidate.description, 1000);
  const description =
    proposedDescription && validUpdateEvidence(descriptionQuote, proposedDescription)
      ? proposedDescription
      : descriptionQuote.slice(0, 240) || 'See the linked source for venue and activity details.';
  return {
    name,
    category: clean(candidate.category, 60) || 'Activity',
    description: venueDescription({ description, price, preview: false }),
    address: exactClaim('address', 250),
    price,
    priceKind,
    priceNote,
    website,
    phone,
    reservation:
      exactClaim('reservation', 500) ||
      'Contact the venue to confirm availability, group capacity, accommodations and reservation requirements.',
    hours: exactClaim('hours', 300),
    sources: linked.slice(0, 5).map(({ title, url }) => ({ title: title.slice(0, 200), url })),
  };
}

function canParsePrice(value: unknown) {
  return typeof value === 'string' && /^\$?\d+(?:\.\d{1,2})?$/.test(value.trim())
    ? Number(value.trim().replace('$', ''))
    : null;
}
