import type { Brief } from '../shared.ts';

export function zonedDateTime(value: Date | string, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}:${part('second')}`;
}

export function deadlineAfterEvent(
  deadline: string,
  brief: Pick<Brief, 'date' | 'time' | 'timezone'>,
) {
  if (!brief.date) return false;
  const local = zonedDateTime(deadline, brief.timezone);
  return brief.time ? local >= `${brief.date}T${brief.time}:00` : local.slice(0, 10) > brief.date;
}

// Use explicit time zones and unambiguous US city/state pairs. For states with
// more than one zone, require a known city or an organizer's confirmation.
const cityZones: [RegExp, string][] = [
  [
    /\b(?:austin|dallas|houston|san antonio|fort worth|waco|college station)\b.*\b(?:tx|texas)\b/i,
    'America/Chicago',
  ],
  [/\b(?:el paso)\b.*\b(?:tx|texas)\b/i, 'America/Denver'],
  [/\b(?:pensacola|panama city|destin)\b.*\b(?:fl|florida)\b/i, 'America/Chicago'],
  [/\bwest wendover\b.*\b(?:nv|nevada)\b/i, 'America/Denver'],
  [
    /\b(?:chicago|minneapolis|st\.? louis|milwaukee|nashville|memphis|new orleans|kansas city|omaha)\b/i,
    'America/Chicago',
  ],
  [/\b(?:denver|boulder|colorado springs|salt lake city|albuquerque|boise)\b/i, 'America/Denver'],
  [/\b(?:phoenix|tucson|scottsdale|mesa|tempe)\b/i, 'America/Phoenix'],
  [
    /\b(?:los angeles|san francisco|san diego|san jose|seattle|portland,?\s+(?:or|oregon)|las vegas|reno|sacramento)\b/i,
    'America/Los_Angeles',
  ],
  [
    /\b(?:new york city|new york,?\s*ny|boston|philadelphia|princeton,?\s+(?:nj|new jersey)|atlanta|miami|orlando|tampa|washington,?\s*dc|detroit|pittsburgh|charlotte|raleigh|baltimore|cleveland|columbus,?\s*oh)\b/i,
    'America/New_York',
  ],
  [/\b(?:anchorage|fairbanks|juneau)\b/i, 'America/Anchorage'],
  [/\b(?:honolulu|hilo|maui)\b/i, 'Pacific/Honolulu'],
];
const stateZones: [RegExp, string][] = [
  [/(?:^|,\s*|\s+)(?:ca|california|wa|washington|nv|nevada)$/i, 'America/Los_Angeles'],
  [/(?:^|,\s*|\s+)(?:co|colorado|ut|utah|wy|wyoming|mt|montana|nm|new mexico)$/i, 'America/Denver'],
  [
    /(?:^|,\s*|\s+)(?:il|illinois|wi|wisconsin|mn|minnesota|ia|iowa|mo|missouri|ar|arkansas|la|louisiana|ms|mississippi|al|alabama|ok|oklahoma)$/i,
    'America/Chicago',
  ],
  [
    /(?:^|,\s*|\s+)(?:ny|new york|nj|new jersey|pa|pennsylvania|ma|massachusetts|ct|connecticut|ri|rhode island|vt|vermont|nh|new hampshire|me|maine|de|delaware|md|maryland|dc|va|virginia|wv|west virginia|nc|north carolina|sc|south carolina|ga|georgia|oh|ohio)$/i,
    'America/New_York',
  ],
  [/(?:^|,\s*|\s+)(?:hi|hawaii)$/i, 'Pacific/Honolulu'],
];
export function inferTimezone(location: string) {
  const place = location.trim().replace(/\s+(?:area|metro(?: area)?)$/i, '');
  if (/\bwest wendover\b.*\b(?:nv|nevada)\b/i.test(place)) return 'America/Denver';
  return (
    stateZones.find(([pattern]) => pattern.test(place))?.[1] ||
    cityZones.find(([pattern]) => pattern.test(place))?.[1]
  );
}

export function explicitTimezone(text: string) {
  const zone = [
    [/\b(?:eastern(?: time)?|est|edt|et|america\/new_york)\b/i, 'America/New_York'],
    [/\b(?:central(?: time)?|cst|cdt|ct|america\/chicago)\b/i, 'America/Chicago'],
    [/\b(?:mountain(?: time)?|mst|mdt|mt|america\/denver)\b/i, 'America/Denver'],
    [/\b(?:pacific(?: time)?|pst|pdt|pt|america\/los_angeles)\b/i, 'America/Los_Angeles'],
    [/\b(?:arizona time|america\/phoenix)\b/i, 'America/Phoenix'],
    [/\b(?:alaska time|akst|akdt|america\/anchorage)\b/i, 'America/Anchorage'],
    [/\b(?:hawaii(?:an)? time|hst|pacific\/honolulu)\b/i, 'Pacific/Honolulu'],
  ] as const;
  return zone.find(([pattern]) => pattern.test(text))?.[1];
}

export function applyLocationTimezone(before: Brief, after: Brief) {
  if (before.location !== after.location && !after.timezoneConfirmed) {
    const zone = inferTimezone(after.location);
    if (zone) after.timezone = zone;
  }
}
