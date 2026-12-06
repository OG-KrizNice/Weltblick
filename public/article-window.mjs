const timezone = 'Europe/Berlin';
const berlinDay = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
const utf8 = new TextEncoder();
export function articleDay(date) {
  const moment = date && new Date(date);
  return moment && Number.isFinite(moment.getTime()) ? berlinDay.format(moment) : null;
}
export const archiveLimitBytes = 512 * 1024;
export const archiveMode = value => value === 'auto' ? 'auto' : ['manual','1'].includes(value) ? 'manual' : 'off';

export function articleDays(now = new Date()) {
  const today = berlinDay.format(now);
  const before = new Date(today + 'T00:00:00Z');
  const day = before.getUTCDate();
  before.setUTCDate(1);
  before.setUTCMonth(before.getUTCMonth() - 3);
  const monthEnd = new Date(Date.UTC(before.getUTCFullYear(), before.getUTCMonth()+1, 0)).getUTCDate();
  before.setUTCDate(Math.min(day, monthEnd));
  return { today, oldest: before.toISOString().slice(0, 10) };
}

export function calendarScope(date, days = articleDays(), limited = false) {
  if (!date) return null;
  const moment = new Date(date);
  if (!Number.isFinite(moment.getTime())) return null;
  const day = berlinDay.format(moment);
  if (day === days.today) return 'today';
  return day < days.today && (!limited || day >= days.oldest) ? 'archive' : null;
}

function safeEntry(article) {
  return {
    id: article.id, title: article.title, date: article.date, url: article.url, sourceId: article.sourceId,
    revision: article.revision, sections: article.sections || [], germanSection: !!article.germanSection,
    relevant: !!article.relevant,
  };
}

export function collectArchive(previous, current, access, eligible, days = articleDays(), maxBytes = archiveLimitBytes,
    { mode='auto', skip={}, clearedAt='' } = {}) {
  const merged = new Map(Object.values(previous).map(a => [a.id, a]));
  for (const article of current) {
    const check = access[article.id];
    const versionMatches = check?.revision === article.revision;
    if (!eligible(article) || skip[article.id] ||
        (clearedAt && article.date <= clearedAt) || (versionMatches && check.kind !== 'free') ||
        (!versionMatches && merged.get(article.id)?.revision !== article.revision)) {
      merged.delete(article.id);
    } else if (versionMatches && check.kind === 'free') {
      merged.set(article.id, safeEntry(article));
    }
  }
  const picked = {};
  let bytes = 2;
  let full = false;
  for (const a of [...merged.values()].filter(a => eligible(a) && !skip[a.id] &&
      (!clearedAt || a.date > clearedAt) && calendarScope(a.date, days, mode==='auto'))
      .sort((a, b) => (Number(!!previous[b.id])-Number(!!previous[a.id])) || Date.parse(b.date)-Date.parse(a.date))) {
    const safe = safeEntry(a);
    const cost = utf8.encode(JSON.stringify(a.id) + ':' + JSON.stringify(safe) + ',').length;
    if (bytes + cost > maxBytes && !previous[a.id]) { full = true; continue; }
    picked[a.id] = safe;
    bytes += cost;
  }
  return {entries:picked, full};
}
