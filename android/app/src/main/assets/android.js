import { sources as generalSources } from './sources.mjs';
import { parseFeed } from './news.mjs';
import { businessSources, classify, relevantToGermany, translationParts } from './feed-rules.mjs';
import { inspectArticle } from './article-access.mjs';
import { archiveMode, calendarScope, collectArchive, articleDays } from './article-window.mjs';
import { guardianSections, internationalSources } from './world-sources.mjs';
import { germanSources, articleRegion } from './german-sources.mjs';
const additions = {
  guardian: guardianSections,
  ft: [['https://www.ft.com/rss/home/international', 'Wirtschaft']],
  bloomberg: [['https://www.bloomberg.com/feeds/markets/news.rss', 'Finanzen']]
};
const defaults = { bloomberg: 'Wirtschaft', wsj: 'Wirtschaft' };
export const sources = [
  ...[...businessSources, ...generalSources].map(source => ({
    ...source,
    channels: [[source.feed, defaults[source.id] || '', Boolean(source.topic)], ...(additions[source.id] || [])]
  })),
  ...internationalSources.map(source => ({ language: 'Englisch', ...source })),
  ...germanSources
];
const sourceById = Object.fromEntries(sources.map(source => [source.id, source]));
const archiveKey = 'weltblick-android-data-v1';
const historyKey = 'weltblick-local-archive-v2';
const historyPreference = 'weltblick-archive-enabled';
let history = { entries:{}, skipped:{}, clearedAt:'', full:false };
try {
  const prior = JSON.parse(localStorage.getItem(historyKey) || 'null');
  if (prior?.entries) history = prior;
  else {
    const legacy = JSON.parse(localStorage.getItem('weltblick-14-day-archive-v1') || '{}');
    history.entries = legacy || {};
  }
} catch {}
const translationKey = 'weltblick-translations-v1';
const accessKey = 'weltblick-access-v2';
let state = { articles: {}, health: {}, blocked: {}, ...JSON.parse(localStorage.getItem(archiveKey) || '{}') };
let translations = JSON.parse(localStorage.getItem(translationKey) || '{}');
const access = JSON.parse(localStorage.getItem(accessKey) || '{}');
const hour = 60 * 60 * 1000;
const lifetime = { free: 8 * hour, locked: 24 * hour, unknown: hour };
let sequence = 0;
const pending = new Map();
let refreshing;
const articleBodies = new Map();

window.weltblickNativeResult = (id, result) => {
  const request = pending.get(id);
  if (!request) return;
  pending.delete(id);
  if (result.error) request.reject(Error(result.error));
  else request.resolve(result.value);
};

function native(method, input = '') {
  return new Promise((resolve, reject) => {
    pending.set(++sequence, { resolve, reject });
    WeltblickNative.request(sequence, method, input);
  });
}

function eligible(article) {
  const source = sourceById[article.sourceId];
  return source && !state.blocked[source.id] && !article.withdrawn;
}
function recentlySeen(article) {
  return Date.parse(article.seenAt || article.date) >= Date.now() - 3 * 24 * hour;
}

function currentAccess(article) {
  const check = access[article.id];
  if (check?.revision !== article.revision || !(Date.now() - check.checked < lifetime[check.kind])) return null;
  return check;
}

export function historyStatus() {
  return { mode:archiveMode(localStorage.getItem(historyPreference)), full:!!history.full };
}
function storeHistory(snapshot) {
  localStorage.setItem(historyKey, JSON.stringify(snapshot));
  history = snapshot;
}
export function setHistoryMode(mode) {
  const next=archiveMode(mode);
  if (next !== 'off') persistArchive(next);
  localStorage.setItem(historyPreference,next);
}
export function removeArchived(id) {
  const entries = { ...history.entries };
  delete entries[id];
  storeHistory({ ...history, entries, skipped:{ ...history.skipped, [id]:true }, full:false });
}
export function clearArchived() {
  storeHistory({ entries:{}, skipped:{}, clearedAt:new Date().toISOString(), full:false });
}
function persistArchive(mode=historyStatus().mode) {
  if (mode==='off') return;
  const snapshot=collectArchive(history.entries,Object.values(state.articles),access,eligible,articleDays(),undefined,
    { mode, skip:history.skipped, clearedAt:history.clearedAt });
  storeHistory({...history,...snapshot});
}
export function feedState() {
  const candidates = Object.values(state.articles).filter(eligible);
  const articles = candidates.filter(article => currentAccess(article)?.kind === 'free').map(article => ({ ...article, ...classify(article),
    germany: relevantToGermany(article, sourceById[article.sourceId]),
    image: currentAccess(article).image,
    translation: translations[article.id]?.revision === article.revision &&
      translations[article.id]?.basis === 'Zugänglicher Artikeltext' ? translations[article.id] : null }));
  const mode=historyStatus().mode;
  if (mode!=='off') {
    const days = articleDays();
    for (const article of Object.values(history.entries)) {
      const current = state.articles[article.id];
      if (eligible(article) && (!current || (eligible(current) && current.revision === article.revision)) &&
          calendarScope(article.date, days,mode==='auto') === 'archive') {
        const original=articles.findIndex(a=>a.id===article.id);
        const archived={ ...article, ...classify(current || article), germany: relevantToGermany(current || article, sourceById[article.sourceId]),
          translation: translations[article.id]?.revision === article.revision &&
            translations[article.id]?.basis === 'Zugänglicher Artikeltext' ? translations[article.id] : null, archived:true };
        if (original===-1) articles.push(archived);
        else articles[original]=archived;
      }
    }
  }
  const counts = {};
  for (const article of candidates.filter(recentlySeen)) {
    const source = counts[article.sourceId] ??= { free: 0, locked: 0, unknown: 0, pending: 0 };
    source[currentAccess(article)?.kind || 'pending']++;
  }
  return { articles: articles.map(article => {
    const source = sourceById[article.sourceId];
    return { ...article, domestic: source?.collection === 'domestic',
      region: source?.collection === 'domestic' ? articleRegion(article, source) : '' };
  }), health: state.health, counts };
}

async function check(article) {
  let result;
  try { result = inspectArticle(await native('download', article.url), 200, article.sourceId); }
  catch (error) {
    const status = Number(/^HTTP (\d+)/.exec(error.message)?.[1]);
    result = inspectArticle('', status);
  }
  access[article.id] = { revision: article.revision, checked: Date.now(), kind: result.kind, image: result.image };
  if (result.kind === 'free') {
    articleBodies.delete(article.id);
    articleBodies.set(article.id, { revision: article.revision, body: result.body, checked: Date.now() });
    if (articleBodies.size > 24) articleBodies.delete(articleBodies.keys().next().value);
  } else {
    articleBodies.delete(article.id);
  }
  return result;
}

async function checkCandidates(onProgress) {
  const candidates = Object.values(state.articles).filter(article => eligible(article) && !currentAccess(article) &&
      recentlySeen(article))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (!candidates.length) return;
  let completed = 0;
  onProgress(0, candidates.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(3, candidates.length) }, async () => {
    while (next < candidates.length) {
      await check(candidates[next++]);
      completed++;
      if (completed % 5 === 0 || completed === candidates.length) {
        localStorage.setItem(accessKey, JSON.stringify(access));
        onProgress(completed, candidates.length);
      }
    }
  }));
}

export function refresh(onProgress = () => {}) {
  if (refreshing) return refreshing;
  refreshing = Promise.all(sources.filter(source => !state.blocked[source.id]).map(readSource)).then(async feeds => {
    const snapshot = structuredClone(state);
    const now = new Date().toISOString();
    for (const { source, items, errors } of feeds) {
      snapshot.health[source.id] = { date: now, errors, count: items.length,
        german: items.filter(item => relevantToGermany(item, source)).length };
      for (const item of items) {
        const previous = snapshot.articles[item.id];
        snapshot.articles[item.id] = { ...item, seenAt: now, withdrawn: item.withdrawn || !!previous?.manualWithdrawal,
          manualWithdrawal: !!previous?.manualWithdrawal };
      }
    }
    localStorage.setItem(archiveKey, JSON.stringify(snapshot));
    state = snapshot;
    try { await checkCandidates(onProgress); } finally { persistArchive(); }
  }).finally(() => { refreshing = undefined; });
  return refreshing;
}

async function readSource(source) {
  const feeds = await Promise.all(source.channels.map(async ([url, section, germanSection = false]) => {
    try {
      const feed = await native('download', url);
      const parsed = parseFeed(feed, source);
      if (!parsed.length && /<item\b/i.test(feed)) throw Error('Artikellinks konnten nicht gelesen werden');
      const items = parsed.filter(article => source.id !== 'aljazeera' || !new URL(article.url).pathname.startsWith('/video/'))
        .map(article => ({ ...article, germanSection, sections: section ? [section] : [] }));
      return { items: items.filter((article, index) => germanSection || index < (source.collection === 'domestic' && url.includes('/inland/regional/') ? 24 : 6) ||
        article.withdrawn || relevantToGermany(article, source)) };
    } catch (error) {
      return { items: [], error: { url, text: error.message } };
    }
  }));
  const merged = new Map();
  for (const { items } of feeds) {
    for (const article of items) {
      const previous = merged.get(article.id);
      if (!previous) merged.set(article.id, article);
      else merged.set(article.id, { ...previous, germanSection: previous.germanSection || article.germanSection,
        withdrawn: previous.withdrawn || article.withdrawn,
        sections: [...new Set([...previous.sections, ...article.sections])] });
    }
  }
  return { source, items: [...merged.values()], errors: feeds.flatMap(feed => feed.error ? [feed.error] : []) };
}

export async function enqueueArticle(article) {
  const cached = articleBodies.get(article.id);
  if (!currentAccess(article) || currentAccess(article)?.kind !== 'free') throw Error('Der Artikel ist derzeit nicht als frei lesbar bestätigt.');
  let body = cached?.revision === article.revision && Date.now() - cached.checked < 5 * 60 * 1000 ? cached.body : '';
  if (!body) {
    const result = await check(article);
    localStorage.setItem(accessKey, JSON.stringify(access));
    if (result.kind !== 'free') throw Error('Der Artikel ist nicht mehr frei lesbar und wurde aus dem Feed entfernt.');
    body = result.body;
  }
  await native('enqueue', JSON.stringify({
    articleId: article.id, revision: article.revision, headline: article.title,
    parts: [article.title, ...translationParts(body, 700)]
  }));
}

export async function queueState() {
  const queue = await native('queue');
  let changed = false;
  for (const job of queue) {
    if (job.status !== 'done' || state.articles[job.articleId]?.revision !== job.revision ||
        translations[job.articleId]?.revision === job.revision) continue;
    const result = await native('result', job.id);
    if (result) {
      translations[job.articleId] = result;
      changed = true;
    }
  }
  if (changed) localStorage.setItem(translationKey, JSON.stringify(translations));
  return queue;
}

export const cancelJob = id => native('cancel', id);
export const retryJob = id => native('retry', id);
export const enqueueHeadlines = entries => native('headlines-enqueue', JSON.stringify(entries));
export const headlineResults = since => native('headlines-results', String(since));
export const translationUsage = () => native('usage');
