/** A time as every page shows it: day, month, year, then the time of day with its zone, as "1 Dec 2026, 10:00 GMT+1". */
export function whenWords(at: string): string {
  // American English, for its months of three letters and its zones as offsets.
  const parts = new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'shortOffset',
  }).formatToParts(new Date(at));
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find(each => each.type === type)?.value ?? '';
  // Some browsers write no offset where it is none.
  const zone = part('timeZoneName').replace(/^GMT$/, 'GMT+0');
  return `${part('day')} ${part('month')} ${part('year')}, ${part('hour')}:${part('minute')} ${zone}`;
}
