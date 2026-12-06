import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sources } from './sources.mjs';
import { parseRelease } from './public/app-update.mjs';
import { articleUrl, parseFeed, suggestions, independentCountries, recheck } from './news.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const dir = process.env.WELTBLICK_DATA || join(root, 'data');
mkdirSync(dir, { recursive: true });
const path = join(dir, 'weltblick.json');
const tokenPath = join(dir, 'access-key');
if (!existsSync(tokenPath)) writeFileSync(tokenPath, randomBytes(24).toString('base64url'), { flag: 'wx', mode: 0o600 });
const token = readFileSync(tokenPath, 'utf8').trim();
let state = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { articles: {}, reviews: {}, health: {}, blocked: {} };
state.blocked ??= {};
const sourceById = Object.fromEntries(sources.map(source => [source.id, source]));
const allowedSources = (snapshot = state) => Object.fromEntries(sources.filter(source => !snapshot.blocked[source.id]).map(source => [source.id, source]));
const port = Number(process.env.WELTBLICK_PORT || 4177);
const assets = {
  '/article-window.mjs': ['article-window.mjs', 'text/javascript'],
  '/app-theme.mjs': ['app-theme.mjs', 'text/javascript'],
  '/canva-themes.mjs': ['canva-themes.mjs', 'text/javascript'],
  '/app-language.mjs': ['app-language.mjs', 'text/javascript'],
  '/app-update.mjs': ['app-update.mjs', 'text/javascript'],
  '/weltblick.svg': ['weltblick.svg', 'image/svg+xml'],
  '/app-theme.css': ['app-theme.css', 'text/css'], '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'] };
let refreshPromise;

function commit(change) {
  const snapshot = structuredClone(state);
  change(snapshot);
  recheck(snapshot, allowedSources(snapshot));
  writeFileSync(path + '.tmp', JSON.stringify(snapshot, null, 2));
  renameSync(path + '.tmp', path);
  state = snapshot;
}

async function download(source) {
  try {
    const response = await fetch(source.feed, { headers: { 'User-Agent': 'Weltblick/1.0 RSS reader' }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw Error('HTTP ' + response.status);
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 2_000_000) throw Error('Feed ist zu groß');
      chunks.push(chunk);
    }
    const items = parseFeed(Buffer.concat(chunks).toString('utf8'), source);
    return { source, items, error: '' };
  } catch (error) {
    return { source, items: [], error: error.cause?.code || error.message };
  }
}

function refresh() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = Promise.all(Object.values(allowedSources()).map(download)).then(results => {
    commit(snapshot => {
      for (const { source, items, error } of results) {
        snapshot.health[source.id] = { date: new Date().toISOString(), error, count: items.filter(item => item.relevant).length };
        for (const item of items) {
          const previous = snapshot.articles[item.id];
          if (item.relevant || previous) snapshot.articles[item.id] = { ...item, withdrawn: item.withdrawn || !!previous?.manualWithdrawal, manualWithdrawal: !!previous?.manualWithdrawal };
        }
      }
    });
  }).finally(() => { refreshPromise = undefined; });
  return refreshPromise;
}

function fail(message, code = 400) {
  throw Object.assign(new Error(message), { code });
}
async function body(req) {
  if (req.headers['content-type'] !== 'application/json') fail('JSON erwartet.', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 50_000) fail('Anfrage zu groß.', 413);
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || Array.isArray(value) || typeof value !== 'object') fail('Ungültige Eingabe.');
    return value;
  } catch { fail('Ungültige Eingabe.'); }
}
const clean = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

function saveReview(data, snapshot) {
  const old = data.id && Object.hasOwn(snapshot.reviews, data.id) && snapshot.reviews[data.id];
  if (data.id && (!old || old.version !== data.version)) fail('Die Meldung wurde inzwischen geändert. Bitte neu öffnen.', 409);
  if (!Array.isArray(data.evidence) || !data.evidence.length || data.evidence.length > 12) fail('Bitte 1 bis 12 Artikel auswählen.');
  const used = new Set();
  const evidence = data.evidence.map(item => {
    const article = item && Object.hasOwn(snapshot.articles, item.id) && snapshot.articles[item.id];
    if (!article || used.has(item.id)) fail('Die Artikelauswahl ist ungültig.');
    if (article.revision !== item.revision) fail('Der Artikel wurde geändert. Bitte erneut öffnen und prüfen.', 409);
    used.add(item.id);
    const status = ['supports', 'shared', 'conflicts', 'unknown'].includes(item.status) ? item.status : 'unknown';
    return { id: article.id, revision: article.revision, status, origin: clean(item.origin, 200), note: clean(item.note, 600) };
  });
  const review = {
    id: old?.id || randomUUID(), version: randomUUID(), claim: clean(data.claim, 300),
    relation: clean(data.relation, 300), notes: clean(data.notes, 1500), evidence,
    conflict: data.conflict === true || evidence.some(item => item.status === 'conflicts'),
    date: /^\d{4}-\d{2}-\d{2}$/.test(data.date) && Number.isFinite(Date.parse(data.date)) ? data.date : '',
    status: data.publish === true ? 'published' : 'draft',
    publishedAt: data.publish === true ? old?.publishedAt || new Date().toISOString() : null
  };
  if (data.publish === true && (!review.claim || !review.relation || !review.date ||
      independentCountries(review, snapshot.articles, allowedSources(snapshot)).length < 2)) {
    fail('Zur Freigabe brauche ich eine deutsche Kernaussage, Datum, Deutschlandbezug und unabhängige Belege aus zwei Ländern ohne offenen Widerspruch.');
  }
  snapshot.reviews[review.id] = review;
  return review;
}

const json = (res, value, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
};
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  const route = (req.url || '').split('?')[0];
  try {
    if (req.method === 'GET' && Object.hasOwn(assets, route)) {
      const [file, type] = assets[route];
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
      return res.end(readFileSync(join(root, 'public', file)));
    }
    if (req.headers.authorization !== 'Bearer ' + token) return json(res, { error: 'Zugangslink vom Weltblick-Startfenster öffnen.' }, 401);
    if (route === '/api/update' && req.method === 'GET') {
      try {
        const response = await fetch('https://api.github.com/repos/OG-KrizNice/Weltblick/releases/latest', {signal: AbortSignal.timeout(8000),redirect:'error',headers:{Accept:'application/vnd.github+json','User-Agent':'Weltblick-Updater'}});
        if(!response.ok)throw Error('update');
        if((Number(response.headers.get('content-length'))||0)>1_000_000)throw Error('update');
        const payload=await response.text(); if(payload.length>1_000_000)throw Error('update');
        return json(res,parseRelease(JSON.parse(payload)));
      } catch {return json(res,{error:'Update konnte nicht geprüft oder verifiziert werden.'},502);}
    }
    if (req.method === 'GET' && route === '/api/state') {
      const enabled = allowedSources();
      const reviews = Object.values(state.reviews).map(review => ({ ...review, countries: independentCountries(review, state.articles, enabled) }));
      const articles = Object.values(state.articles);
      return json(res, { sources, health: state.health, blocked: state.blocked, articles, reviews,
        suggestions: suggestions(articles.filter(article => enabled[article.sourceId]), enabled, reviews) });
    }
    if (req.method === 'POST' && route === '/api/refresh') {
      await refresh();
      return json(res, { ok: true });
    }
    if (req.method === 'POST' && route === '/api/review') {
      const data = await body(req);
      let review;
      commit(snapshot => { review = saveReview(data, snapshot); });
      return json(res, review);
    }
    if (req.method === 'POST' && route === '/api/source') {
      const data = await body(req);
      if (!Object.hasOwn(sourceById, data.id)) fail('Unbekannte Quelle.');
      const reason = clean(data.reason, 300);
      if (!reason) fail('Bitte einen Ausschlussgrund eintragen.');
      commit(snapshot => { snapshot.blocked[data.id] = reason; });
      return json(res, { ok: true });
    }
    if (req.method === 'POST' && route === '/api/withdraw') {
      const data = await body(req);
      if (!Object.hasOwn(state.articles, data.id)) fail('Unbekannter Artikel.');
      commit(snapshot => {
        snapshot.articles[data.id].withdrawn = true;
        snapshot.articles[data.id].manualWithdrawal = true;
      });
      return json(res, { ok: true });
    }
    if (req.method === 'POST' && route === '/api/article') {
      const data = await body(req);
      const source = Object.values(allowedSources()).find(candidate => articleUrl(data.url, candidate));
      const title = clean(data.title, 400);
      if (!source || !title) fail('Bitte Titel und einen HTTPS-Originalartikel einer zugelassenen Quelle eintragen.');
      const url = articleUrl(data.url, source);
      const id = createHash('sha256').update(source.id + url).digest('hex').slice(0, 24);
      commit(snapshot => {
        if (snapshot.articles[id]) return;
        snapshot.articles[id] = { id, url, title, sourceId: source.id, date: null, credit: '', hints: [], excerpt: '',
          withdrawn: false, relevant: true, revision: randomUUID() };
      });
      return json(res, { id });
    }
    json(res, { error: 'Seite nicht gefunden.' }, 404);
  } catch (error) {
    const status = Number.isInteger(error.code) ? error.code : 500;
    if (status === 500) console.error(error);
    if (!res.headersSent) json(res, { error: status === 500 ? 'Vorgang fehlgeschlagen.' : error.message }, status);
    else res.end();
  }
});
const backgroundRefresh = () => refresh().catch(error => console.error('Feed-Abruf:', error.message));
server.listen(port, process.env.WELTBLICK_HOST || '0.0.0.0', () => {
  const addresses = ['localhost', ...Object.values(networkInterfaces()).flat().filter(item => item.family === 'IPv4' && !item.internal).map(item => item.address)];
  console.log('Weltblick · private Zugangslinks\n' + addresses.map(host => 'http://' + host + ':' + server.address().port + '/#' + token).join('\n'));
  if (!process.env.WELTBLICK_NO_REFRESH) {
    backgroundRefresh();
    setInterval(backgroundRefresh, 30 * 60 * 1000).unref();
  }
});
