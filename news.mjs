import { createHash, randomUUID } from 'node:crypto';

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = value => value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, key) => {
  if (!key.startsWith('#')) return entities[key] ?? whole;
  const point = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
  return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
});
const strip = value => decode(decode(value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const field = (item, tag) => new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>', 'i').exec(item)?.[1] ?? '';
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 24);

export function articleUrl(value, source) {
  try {
    const url = new URL(value);
    if (source.upgradeArticleHttps && url.protocol === 'http:') url.protocol = 'https:';
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        ![source.host, ...(source.articleHosts || [])].some(host =>
          url.hostname === host || url.hostname.endsWith('.' + host))) return null;
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|cmpid$|at_|ref$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return null;
  }
}

export function parseFeed(xml, source) {
  if (!/<rss[\s>]/i.test(xml) || !/<\/channel\s*>/i.test(xml) || !/<\/rss\s*>/i.test(xml)) throw Error('Ungültiger RSS-Feed');
  const reports = [];
  for (const match of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const item = match[1];
    const url = articleUrl(strip(field(item, 'link')), source);
    const title = strip(field(item, 'title')).slice(0, 400);
    if (!url || !title) continue;
    const excerpt = strip(field(item, 'description')).slice(0, 800);
    const credit = strip(field(item, 'dc:creator') || field(item, 'author')).slice(0, 200);
    const parsedDate = Date.parse(strip(field(item, 'pubDate')));
    const hints = [...new Set((title + ' ' + credit + ' ' + excerpt).match(/\b(?:Reuters|Associated Press|Agence France-Presse|AFP|dpa)\b/gi) || [])];
    if (/\bAP\b/.test(credit)) hints.push('AP');
    const material = [title, excerpt, credit].join('\n');
    const withdrawn = /^(?:\[?withdrawn\]?|retracted|kill notice)\b/i.test(title) ||
      /\b(?:this (?:article|story|report) (?:has been|was) (?:withdrawn|retracted|removed)|do not publish)\b/i.test(excerpt);
    reports.push({
      id: hash(source.id + url), sourceId: source.id, url, title, excerpt, credit, hints, withdrawn,
      revision: hash(material), date: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : null,
      relevant: source.topic || /\b(?:german\w*|deutsch\w*|allemagne|bundes\w*|berlin|munich|münchen|hamburg|frankfurt|cologne|merz)\b/i.test(material)
    });
  }
  return reports;
}

const stop = new Set('about after again against also amid and are been being could from german germany have into more news over said says than that their them there they this through under what when where which while will with would'.split(' '));
function words(title) {
  return new Set((title.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter(word => !stop.has(word)));
}
export function suggestions(articles, sources, reviews) {
  const relevant = articles.filter(article => article.relevant && !article.withdrawn && article.date)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 220);
  const known = new Set(reviews.flatMap(review => review.evidence.flatMap((first, i) =>
    review.evidence.slice(i + 1).map(second => [first.id, second.id].sort().join(':')))));
  const prepared = relevant.map(article => ({ article, words: words(article.title), country: sources[article.sourceId].country }));
  const result = [];
  for (const [i, first] of prepared.entries()) {
    for (const second of prepared.slice(i + 1)) {
      if (first.country === second.country || Date.parse(first.article.date) - Date.parse(second.article.date) > 4 * 86400000) continue;
      const shared = [...first.words].filter(word => second.words.has(word));
      if (shared.length < 2 || shared.length / Math.min(first.words.size, second.words.size) < 0.4) continue;
      const ids = [first.article.id, second.article.id];
      const key = [...ids].sort().join(':');
      if (known.has(key)) continue;
      const group = result.find(group => group.ids.some(id => ids.includes(id)) &&
        group.shared.some(word => shared.includes(word)));
      if (group && group.ids.length < 12) {
        group.ids = [...new Set([...group.ids, ...ids])];
        group.shared = group.shared.filter(word => shared.includes(word));
      } else {
        result.push({ ids, shared, key });
      }
    }
  }
  return result.slice(0, 40);
}

function normalized(value) {
  return value.trim().normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function independentCountries(review, articles, sources) {
  if (review.conflict) return [];
  const paths = new Map();
  for (const item of review.evidence) {
    const article = articles[item.id];
    const source = sources[article?.sourceId];
    if (!source || article.withdrawn || article.revision !== item.revision || item.status !== 'supports') continue;
    const path = normalized(item.origin);
    if (!path) continue;
    if (!paths.has(path)) paths.set(path, new Set());
    paths.get(path).add(source.country);
  }
  return [...new Set([...paths.values()].filter(countries => countries.size === 1).flatMap(countries => [...countries]))];
}

export function recheck(state, sources) {
  for (const review of Object.values(state.reviews)) {
    if (review.status === 'published' && independentCountries(review, state.articles, sources).length < 2) {
      review.status = 'draft';
      review.version = randomUUID();
      review.notice = 'Mindestens ein Beleg hat sich geändert oder wurde zurückgezogen. Bitte erneut prüfen.';
    }
  }
}
