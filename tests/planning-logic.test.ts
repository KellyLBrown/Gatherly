import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canResearchBrief,
  initialBrief,
  missingBriefFields,
  venueDescription,
  venuePriceKind,
} from '../src/shared.ts';
import {
  fallbackSearchTerms,
  numberedSources,
  planningReply,
  researchContextChanged,
  resolveOccasion,
  searchQueries,
  validUpdateEvidence,
  venueWebsiteMatchesName,
} from '../src/server/planning-logic.ts';

test('search starts with a location and suggests missing constraints without blocking', () => {
  const brief = { ...initialBrief, location: 'Princeton, NJ' };
  assert.equal(canResearchBrief(brief), true);
  assert.equal(canResearchBrief(initialBrief), false);
  assert.deepEqual(missingBriefFields(brief), ['occasion', 'budget', 'vibe', 'headcount']);
  assert.match(planningReply(brief), /start researching/);
});

test('meal preferences in the description create targeted, privacy-conscious search terms', () => {
  const brief = {
    ...initialBrief,
    occasion: 'Family celebration',
    location: 'Princeton, NJ',
    vibe: 'casual',
    description:
      'A celebratory lunch or dinner with Indian or Asian food, stroller-friendly seating.',
  };
  const queries = searchQueries(brief.location, fallbackSearchTerms(brief, ''));
  assert.equal(queries.length, 3);
  assert.ok(queries.every((query) => /Princeton, NJ/.test(query)));
  assert.ok(queries.some((query) => /Indian/.test(query)));
  assert.ok(queries.some((query) => /Asian/.test(query)));
  assert.ok(queries.every((query) => !/family celebration|stroller/i.test(query)));
  assert.equal(researchContextChanged(brief, { ...brief, description: 'Sushi dinner' }), true);
  assert.match(fallbackSearchTerms(brief, 'Thai food')[0], /^Thai/);
  assert.match(
    fallbackSearchTerms({ ...initialBrief, vibe: 'Casual lunch' }, '')[0],
    /casual lunch/,
  );
});

test('saved form fields control the next question and avoid optional-detail loops', () => {
  const complete = {
    ...initialBrief,
    occasion: 'Dinner',
    location: 'Princeton, NJ',
    budget: 50,
    budgetKind: 'per-person' as const,
    vibe: 'Indian or Asian restaurants',
    headcount: 7,
  };
  assert.match(planningReply(complete, 'Great, I have the details.'), /ready/);
  assert.equal(planningReply(complete, 'What is the time?').includes('?'), false);
  assert.match(planningReply({ ...complete, budget: null }), /budget/);
  assert.equal(validUpdateEvidence('Let us use $60 per person.', '$60 per person'), true);
  assert.equal(validUpdateEvidence('Yes, please research.', 'old location'), false);
});

test('occasion is captured from a full event request even when the model omits it', () => {
  const text =
    'I am planning a coding workshop for 8 participants in Austin, TX. My budget is $50 per person, and I want a casual hands-on workshop space with tables and Wi-Fi.';
  const brief = {
    ...initialBrief,
    location: 'Austin, TX',
    budget: 50,
    budgetKind: 'per-person' as const,
    headcount: 8,
    vibe: 'Casual hands-on workshop space',
    description: 'Coding workshop',
    occasion: resolveOccasion('', text, null),
  };
  assert.equal(brief.occasion, 'Coding workshop');
  assert.deepEqual(missingBriefFields(brief), []);
  assert.match(planningReply(brief), /ready/);
  assert.equal(
    resolveOccasion('', 'A coding workshop for coworkers.', null),
    'Coding workshop for coworkers',
  );
  assert.equal(
    resolveOccasion('', 'I’m hosting a family reunion near Denver.', null),
    'Family reunion',
  );
});

test('occasion uses grounded model updates, preserves saved values and skips ambiguous details', () => {
  assert.equal(
    resolveOccasion('', 'My parents are turning 70.', {
      value: 'Parents’ 70th birthday',
      evidence: 'My parents are turning 70.',
    }),
    'Parents’ 70th birthday',
  );
  assert.equal(resolveOccasion('', 'Austin, TX', { value: 'Birthday', evidence: 'Birthday' }), '');
  for (const text of [
    'Austin, TX',
    '$50 per person',
    '8 participants',
    'Casual',
    'Can you find dinner options?',
    'I prefer Thai food for dinner.',
    'Casual hands-on workshop space',
    'Holiday, FL',
  ]) {
    assert.equal(resolveOccasion('', text, null), '', text);
  }
  assert.equal(resolveOccasion('Family reunion', 'Dinner with Thai food', null), 'Family reunion');
  assert.equal(
    resolveOccasion('Family reunion', 'Actually, it is a birthday party.', {
      value: 'Birthday party',
      evidence: 'it is a birthday party',
    }),
    'Birthday party',
  );
});

test('model citations use valid numbered sources, remove invalid or duplicated ids', () => {
  const sources = [
    { url: 'https://a.example/menu', title: 'A' },
    { url: 'https://b.example', title: 'B' },
  ];
  assert.deepEqual(numberedSources(sources, [2, 2, 99, 0, 1]), [sources[1], sources[0]]);
  assert.equal(
    venueWebsiteMatchesName('Sunrise, an A.M. Eatery', 'https://sunriseeatery.example/menu'),
    true,
  );
  assert.equal(
    venueWebsiteMatchesName('Sunrise, an A.M. Eatery', 'https://localfamily.example/kids-menus'),
    false,
  );
  assert.equal(
    venueWebsiteMatchesName('The Clover', 'https://the-clover-town.venue-listing.example/'),
    false,
  );
});

test('unpriced venue descriptions omit speculative pricing without removing venue details', () => {
  const description =
    'An indoor-outdoor brewery with burgers and sandwiches. While no price is listed, similar breweries fall well under $40 per person. Confirm pricing before booking.';
  assert.equal(
    venueDescription({ description, price: null, preview: false }),
    'An indoor-outdoor brewery with burgers and sandwiches.',
  );
  assert.equal(
    venueDescription({ description: 'It should fit the budget.', price: null, preview: false }),
    'Contact the venue for more details.',
  );
  assert.equal(venueDescription({ description, price: 25, preview: false }), description);
  assert.equal(venueDescription({ description, price: null, preview: true }), description);
});

test('individual menu items are estimates while documented per-person tickets remain published', () => {
  assert.equal(
    venuePriceKind({
      price: 12,
      priceKind: 'published',
      priceNote: 'A Healing Udon menu item costs $12.',
    }),
    'estimate',
  );
  assert.equal(
    venuePriceKind({
      price: 15.84,
      priceKind: 'published',
      priceNote: 'Average menu item is $15.84 per person.',
    }),
    'estimate',
  );
  assert.equal(
    venuePriceKind({
      price: 25,
      priceKind: 'published',
      priceNote: 'Admission tickets are $25 per person.',
    }),
    'published',
  );
  assert.equal(venuePriceKind({ price: null, priceKind: 'published', priceNote: '' }), 'unknown');
});
