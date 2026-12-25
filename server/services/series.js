// Time-bucket helpers shared by reports and charts.
import { localDate, localHour } from '../core/util.js';

export function bucketKeySafe(iso, tz, granularity) {
  if (granularity === 'month') return iso.slice(0, 7) && monthKey(iso, tz);
  if (granularity === 'hour') return `${localDate(iso, tz)} ${String(localHour(iso, tz)).padStart(2, '0')}:00`;
  return localDate(iso, tz);
}

import { tzParts } from '../core/util.js';
function monthKey(iso, tz) {
  const p = tzParts(iso, tz);
  return `${p.year}-${p.month}`;
}
