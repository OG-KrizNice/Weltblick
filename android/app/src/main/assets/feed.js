import { feedState, refresh as updateFeed, sources, enqueueArticle, queueState, cancelJob, retryJob, historyStatus, setHistoryMode, removeArchived, clearArchived } from './android.js';
import { categories, researchLinks } from './feed-rules.mjs';
import { articleDays, articleDay } from './article-window.mjs';
import { enqueueHeadlines, headlineResults, translationUsage } from './android.js';
import { germanCatalog } from './german-sources.mjs';
import { initTheme } from './app-theme.mjs';
import { initLocale, localDate, translate as t } from './app-language.mjs';
import { initUpdate } from './app-update.mjs';
initUpdate();
initLocale(()=>render());
initTheme();

const view = document.querySelector('#view');
const status = document.querySelector('#status');
const refresh = document.querySelector('#refresh');
const count = document.querySelector('#queue-count');
const settings = document.querySelector('#settings-panel');
const tabs = { articles: document.querySelector('#news-tab'), queue: document.querySelector('#queue-tab'), sources: document.querySelector('#source-tab'), settings: document.querySelector('#settings-tab') };
const escape = text => String(text ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const date = localDate;
const lookup = Object.fromEntries(sources.map(source => [source.id, source]));
const preparing = new Set();
const active = job => ['queued', 'running', 'cancelling'].includes(job.status);
const jobId = article => article.id + ':' + article.revision;
let model = feedState();
let jobs = [];
const preferencesKey = 'weltblick-feed-filters';
const filters = { category: '', source: '', order: 'newest', query: '', scope: 'all', translated: false, collection: 'world', region: '',
  ...JSON.parse(localStorage.getItem(preferencesKey) || '{}') };
let tab = 'articles';
let period = 'today';
let filtersOpen = false;
let selectedDay;
const headlineKey = 'weltblick-german-headlines-v1';
const headlines = new Map(Object.entries(JSON.parse(localStorage.getItem(headlineKey) || '{}')));
const headline = article => article.translation?.title || headlines.get(jobId(article)) || article.title;
let translatingHeadline = false;
let retryHeadlinesAfter = 0;
const headlineRateWindow = 60_000;
let headlineSessionStart;
const headlineCompletions = [];
let usage = {};
let directory;
const statsKey = 'weltblick-usage-v1';
const stats = JSON.parse(localStorage.getItem(statsKey) || '{}');
stats.days ??= {};
stats.sources ??= {};
function recordUsage(kind, source) {
  const day = stats.days[articleDays().today] ??= {};
  day[kind] = (day[kind] || 0) + 1;
  if (source) stats.sources[source] = (stats.sources[source] || 0) + 1;
  localStorage.setItem(statsKey, JSON.stringify(stats));
}
recordUsage('starts');
const inCollection = article => article.domestic === (filters.collection === 'domestic');
const sourceInCollection = source => (source.collection === 'domestic') === (filters.collection === 'domestic');
const formatDuration = ms => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.ceil(seconds / 60);
  return seconds < 60 ? seconds + ' s' : mins < 60 ? mins + ' min' : Math.floor(mins / 60) + ' h ' + mins % 60 + ' min';
};
function estimate(headlines, parts) {
  if (!headlines && !parts) return 'Fertig';
  if ((headlines && !usage.headlineSamples) || (parts && !usage.articleSamples)) return 'Wird ermittelt …';
  return 'ca. ' + formatDuration((headlines ? headlines * usage.headlineMillis / usage.headlineSamples : 0) +
    (parts ? parts * usage.articleMillis / usage.articleSamples : 0));
}

function updateHeadlineProgress(now = performance.now()) {
  const progress = document.querySelector('#headline-progress');
  if (!progress) return;
  const eta = document.querySelector('#headline-eta');
  progress.hidden = eta.hidden = usage.activeTranslation !== 'headline';
  if (progress.hidden) return;
  while (headlineCompletions.length && headlineCompletions[0] <= now - headlineRateWindow) headlineCompletions.shift();
  const candidates = model.articles.filter(article => lookup[article.sourceId]?.language !== 'Deutsch');
  const done = candidates.filter(article => article.translation?.title || headlines.has(jobId(article))).length;
  const minutes = headlineSessionStart == null ? 0 : Math.min(headlineRateWindow, now - headlineSessionStart) / 60_000;
  const rate = minutes > 0 ? headlineCompletions.length / minutes : 0;
  const integer = new Intl.NumberFormat(document.documentElement.lang);
  const decimal = new Intl.NumberFormat(document.documentElement.lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  progress.querySelector('span').textContent = integer.format(done) + ' / ' + integer.format(candidates.length) + ' ' + t('Titel auf Deutsch');
  progress.querySelector('strong').textContent = decimal.format(rate) + ' Ap/min';
  const remaining = Math.max(0, candidates.length - done);
  eta.textContent = 'Geschätzte Restdauer der Schlagzeilen · ' + estimate(remaining, 0);
}
function availableDays() {
  const { today } = articleDays();
  return [...new Set([today, ...model.articles.filter(inCollection).map(article => articleDay(article.date))
    .filter(day => day && day < today)])].sort().reverse();
}
function moveDay(direction) {
  const days = availableDays();
  const index = period === 'archive' ? 0 : Math.max(0, days.indexOf(selectedDay || days[0]));
  const next = index + direction;
  if (next < 0 || next >= days.length) return;
  selectedDay = days[next];
  period = next === 0 ? 'today' : 'day';
  limit = 50;
  render();
  window.scrollTo(0, 0);
}
let reader = null;
let articleScroll = 0;
let limit = 50;
let polling = false;

function announce(text = '') {
  status.textContent = t(text);
  status.hidden = !text;
}
function external(url, name) {
  return `<a href="${escape(url)}">${escape(name)} ↗</a>`;
}
function options(entries, activeValue) {
  return entries.map(([value, name]) => `<option value="${escape(value)}"${value === activeValue ? ' selected' : ''}>${escape(name)}</option>`).join('');
}
function picture(article) {
  return article.image ? `<img class="picture" alt="" loading="lazy" decoding="async" src="/picture?url=${encodeURIComponent(article.image)}">` : '';
}
function queueLabel(job) {
  switch (job.status) {
    case 'running': return t('Übersetzt Abschnitt') + ' ' + Math.min(job.completed + 1, job.total) + ' ' + t('von') + ' ' + job.total;
    case 'cancelling': return job.requeue ? 'Wird nach diesem Abschnitt hinten eingereiht' : 'Stoppt nach dem laufenden Abschnitt';
    case 'queued': return 'Wartet';
    case 'done': return 'Fertig';
    case 'cancelled': return 'Abgebrochen';
    case 'error': return 'Übersetzung unterbrochen';
  }
  return '';
}
function controls(article) {
  if (article.archived) return '';
  const id = jobId(article);
  const job = jobs.find(item => item.id === id);
  if (article.translation) return '';
  if (preparing.has(id)) return '<span class="meta">Artikeltext wird vorbereitet …</span>';
  if (job?.status === 'queued' || job?.status === 'running') {
    return `<span class="meta">${queueLabel(job)}</span><button class="secondary" data-cancel="${id}">Abbrechen</button>`;
  }
  if (job?.status === 'cancelling' || job?.status === 'cancelled' || job?.status === 'error') {
    return `<span class="meta">${queueLabel(job)}</span>
      ${job.requeue ? '' : `<button class="primary" data-retry="${id}">Erneut einreihen</button>`}`;
  }
  return `<button class="primary" data-translate="${article.id}">Auf Deutsch übersetzen</button>`;
}
function articleCard(article) {
  const source = lookup[article.sourceId];
  return `<article class="card" data-id="${article.id}">
    ${picture(article)}
    <span class="tag">${article.category}</span>
    <h3 data-original><button class="story-title" data-read="${article.id}">${escape(headline(article))}</button></h3>
    <p class="meta">${escape(source.name)} · ${date(article.date)}${article.germany ? ' · ' + t('Deutschlandbezug') : ''}</p>
    <div class="actions">${controls(article)}${article.translation ? `<button class="secondary" data-read="${article.id}">Auf Deutsch lesen</button>` : external(article.url, 'Original')}</div>
  </article>`;
}
function renderList() {
  const list = document.querySelector('#results');
  if (!list) return;
  const query = filters.query.trim().toLocaleLowerCase('de');
  const days = articleDays();
  const selected = model.articles.filter(article =>
    inCollection(article) && (!filters.region || article.region === filters.region) &&
    (period === 'archive' ? article.archived : articleDay(article.date) === (period === 'day' ? selectedDay : days.today)) &&
    (!filters.category || article.tags.includes(filters.category)) &&
    (filters.collection === 'domestic' || filters.scope === 'all' || (filters.scope === 'germany') === article.germany) &&
    (!filters.source || article.sourceId === filters.source) &&
    (!filters.translated || article.translation) &&
    (!query || [article.title, headline(article), article.excerpt, article.translation?.body]
      .some(value => value?.toLocaleLowerCase('de').includes(query))))
    .sort((a, b) => {
      if (filters.order === 'translated' && Boolean(a.translation) !== Boolean(b.translation)) {
        return Number(Boolean(b.translation)) - Number(Boolean(a.translation));
      }
      if (!a.date || !b.date) return Number(Boolean(b.date)) - Number(Boolean(a.date));
      return filters.order === 'oldest' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
    });
  document.querySelector('#result-count').textContent = new Intl.NumberFormat(document.documentElement.lang).format(selected.length) + ' ' + t('Artikel');
  updateHeadlineProgress();
  document.querySelector('#archive-capacity').hidden = period!=='archive' || !historyStatus().full;
  list.innerHTML = selected.slice(0, limit).map(articleCard).join('') ||
    (period === 'archive' ? '<div class="empty"><h3>Keine archivierten Artikel</h3><p>Ältere Meldungen erscheinen hier, sobald Weltblick sie erfasst hat.</p></div>' : '<div class="empty"><h3>Keine passenden Artikel</h3><p>Ändere die Filter oder rufe die Quellen neu ab.</p></div>');
  document.querySelector('#more').hidden = limit >= selected.length;
}
function renderReader() {
  const article = model.articles.find(item => item.id === reader);
  if (!article) {
    view.innerHTML = '<div class="empty"><h2>Artikel derzeit ausgeblendet</h2><p>Der freie Lesezugang konnte nicht bestätigt werden.</p><button class="secondary" data-back>Zurück zu den Artikeln</button></div>';
    return;
  }
  const source = lookup[article.sourceId];
  view.innerHTML = `<article class="reader">
    <div class="section-head"><button class="secondary" data-back>Zurück</button>${external(article.url, 'Original öffnen')}</div>
    <p class="eyeline">${article.category}</p>
    <h2 data-original>${escape(headline(article))}</h2>
    <p class="meta">${escape(source.name)} · ${escape(source.country)} · ${date(article.date)}</p>
    ${picture(article)}
    ${article.archived ? '<div class="actions"><p class="meta">Archivlink. Der Lesezugang kann sich geändert haben.</p><button class="secondary" data-remove-archived="'+article.id+'">Aus Archiv löschen</button></div>' : ''}
    ${article.translation ? '<p class="article-text">' + escape(article.translation.body) + '</p>' :
    '<div class="actions">' + controls(article) + '</div>' + (article.excerpt ? '<p data-original>' + escape(article.excerpt) + '</p>' : '')}
    </article>`;
}
function renderQueue() {
  const sorted = [...jobs.filter(active), ...jobs.filter(job => !active(job)).reverse()];
  view.innerHTML = `<div class="section-head"><h2>Warteschlange</h2></div>
    <p class="meta" id="queue-eta" hidden></p><div class="stack queue">
    ${sorted.map(job => {
      const current = model.articles.find(article => article.id === job.articleId && article.revision === job.revision);
      return `<article class="card">
        <p class="state">${escape(queueLabel(job))}</p><h3 data-original>${escape(current?.translation?.title || job.headline)}</h3>
        ${active(job) ? `<progress value="${job.completed}" max="${job.total}" aria-label="Übersetzte Abschnitte"></progress>` : ''}
        ${job.error ? '<p>' + escape(job.error) + '</p>' : ''}
        <div class="actions">
          ${job.status === 'running' || job.status === 'queued' ? `<button class="secondary" data-cancel="${job.id}">Abbrechen</button>` : ''}
          ${['cancelled', 'error', 'cancelling'].includes(job.status) && !job.requeue ? `<button class="primary" data-retry="${job.id}">Erneut einreihen</button>` : ''}
          ${job.status === 'done' && current ? `<button class="primary" data-read="${job.articleId}">Auf Deutsch lesen</button>` : ''}
        </div></article>`;
    }).join('') || '<div class="empty"><h3>Keine Übersetzungen in der Warteschlange</h3><p>Wähle „Auf Deutsch übersetzen“ bei einem Artikel.</p></div>'}
    </div>`;
  updateQueueEstimate();
}
function updateQueueEstimate() {
  const element = document.querySelector('#queue-eta');
  if (!element) return;
  element.hidden = !usage.activeTranslation;
  if (element.hidden) return;
  const headlines = usage.pendingHeadlines || 0;
  const parts = usage.pendingParts || 0;
  element.textContent = 'Geschätzte Restdauer aller Übersetzungen · ' + estimate(headlines, parts);
}
function renderSources() {
  view.innerHTML = `<div class="section-head"><h2>Quellen</h2></div>
    <div class="stack">${sources.filter(sourceInCollection).map(source => {
      const feed = model.health[source.id];
      const counts = model.counts[source.id] || { free: 0, locked: 0, unknown: 0, pending: 0 };
      const description = feed ? feed.error || (t('Beim letzten Abruf') + ' · ' + feed.count + ' ' + t('Meldungen') +
        (feed.german == null ? '' : ' · ' + feed.german + ' ' + t('mit Deutschlandbezug'))) : 'Noch kein Abruf';
      return `<article class="card"><h3>${escape(source.name)}</h3><p class="meta">${escape(source.country)} · ${escape(source.language)} · ${escape(description)}</p>
      ${source.profile ? '<p>' + escape(source.profile) + '</p>' : ''}
      <p class="meta">${counts.free} ${t('frei lesbar')} · ${counts.locked} ${t('mit Paywall')} · ${counts.unknown} ${t('unklar')}${counts.pending ? ' · ' + counts.pending + ' ' + t('ungeprüft') : ''}</p>
      <details><summary>RSS-Feeds${feed?.errors?.length ? ' · ' + feed.errors.length + ' ' + t('fehlgeschlagen') : ''}</summary>
      <ul class="links">${source.channels.map(([url, section, germany]) => '<li>' +
        external(url, germany ? 'Deutschland' : section || 'Nachrichten') + '</li>').join('')}</ul></details></article>`;
    }).join('')}
    ${filters.collection === 'domestic' ? '<section class="card" id="german-directory"></section>' :
      '<section class="card"><h3>Weitere Medien und Primärquellen</h3><ul class="links">' + researchLinks.map(([name, url]) => '<li>' + external(url, name) + '</li>').join('') + '</ul></section>'}</div>`;
  if (filters.collection === 'domestic') {
    directory ??= germanCatalog().catch(error => { directory = null; throw error; });
    const target = document.querySelector('#german-directory');
    directory.then(entries => {
      const groups = Map.groupBy(entries, entry => entry.category);
      target.innerHTML = '<h3>Deutsches Quellenverzeichnis</h3><p class="meta">Direktlinks nach Kategorie und Region</p>' +
        [...groups].map(([category, links]) => '<details><summary>' + escape(category) + ' · ' + links.length +
          '</summary><ul class="links">' + links.map(row => '<li>' + external(row.url, row.name) + '</li>').join('') + '</ul></details>').join('');
    }).catch(error => { target.textContent = error.message; });
  }
}
function render() {
  settings.hidden = tab !== 'settings' || Boolean(reader);
  view.hidden = !settings.hidden;
  for (const [name, button] of Object.entries(tabs)) {
    if (name === tab) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (reader) { renderReader(); return; }
  if (tab === 'settings') return;
  if (tab === 'sources') { renderSources(); return; }
  if (tab === 'queue') { renderQueue(); return; }
  const archive = historyStatus();
  const days = availableDays();
  const dayIndex = period === 'day' ? Math.max(0, days.indexOf(selectedDay)) : 0;
  const domestic = filters.collection === 'domestic';
  const regions = [...new Set(model.articles.filter(inCollection).map(article => article.region).filter(Boolean))].sort();
  view.innerHTML = `<section class="lead"><h1>${domestic ? 'Deutschland' : 'Die Welt'}</h1>
    <p>${domestic ? 'Deutsche Medien und Regionalnachrichten' : 'Nachrichten aus internationalen Quellen'}</p></section>
    <div class="scope-bar" aria-label="Nachrichtensammlung">
      <button data-collection="world" aria-pressed="${!domestic}">Aus aller Welt</button>
      <button data-collection="domestic" aria-pressed="${domestic}">Aus Deutschland</button>
    </div>
    <div class="scope-bar" aria-label="Region und Zeitraum">
      <button class="filter-toggle" data-filter-toggle aria-controls="article-filters" aria-expanded="${filtersOpen}" aria-label="Suche und Filter" title="Suche und Filter"><span aria-hidden="true">⌕</span></button>
      <button data-period="today" aria-pressed="${period === 'today'}">Heute</button>
      ${(domestic ? [] : [['all', 'Alle Meldungen'], ['germany', 'Deutschland'], ['world', 'International']]).map(([value, name]) =>
        `<button data-scope="${value}" aria-pressed="${filters.scope === value}">${name}</button>`).join('')}
      ${archive.mode!=='off' ? `<button data-period="archive" aria-pressed="${period === 'archive'}">Archiv</button>` : ''}
    </div>
    ${domestic ? `<label class="meta">Region<select id="region">${options([['','Alle Regionen'],...regions.map(region=>[region,region])],filters.region)}</select></label>` : ''}
    <div class="day-nav" aria-label="Tage">
      <button class="secondary" data-day="1" ${dayIndex >= days.length - 1 ? 'disabled' : ''}>‹ Älter</button>
      <strong>${period === 'archive' ? 'Archiv' : dayIndex ? date(selectedDay + 'T12:00:00Z') : 'Heute'}</strong>
      <button class="secondary" data-day="-1" ${!dayIndex ? 'disabled' : ''}>Neuer ›</button>
    </div>
    <div class="category-bar" aria-label="Kategorien">
      ${['', ...categories].map(category => `<button data-category="${escape(category)}" aria-pressed="${category === filters.category}">${escape(category || 'Alle Artikel')}</button>`).join('')}
    </div>
    <div id="article-filters" class="filters card" ${filtersOpen ? '' : 'hidden'}>
      <div class="stack"><label>Artikel durchsuchen<input id="query" type="search" value="${escape(filters.query)}" placeholder="Thema, Firma oder Ort"></label>
      <div class="columns"><label>Sortierung<select id="order">${options([['newest', 'Neueste zuerst'], ['oldest', 'Älteste zuerst'], ['translated', 'Übersetzte zuerst']], filters.order)}</select></label>
      <label>Quelle<select id="source">${options([['', 'Alle'], ...sources.filter(sourceInCollection).map(source => [source.id, source.name])], filters.source)}</select></label></div>
      <label>Archiv-Aufbewahrung<select id="archive-mode">${options([['off','Aus'],['auto','Automatisch nach 3 Monaten löschen'],['manual','Nur manuell löschen']],archive.mode)}</select></label>
      ${archive.mode!=='off' ? '<p class="meta">Das Archiv speichert Artikeldaten; vorhandene Übersetzungen bleiben separat erhalten.</p><div><button class="secondary" data-clear-archive>Archiv leeren</button></div>' : ''}
      <label class="translation-filter"><input id="translated" type="checkbox" ${filters.translated ? 'checked' : ''}> Nur übersetzte Artikel</label></div>
    </div>
    <p id="archive-capacity" class="meta" hidden>Archivspeicher ist voll. Vorhandene Einträge bleiben unverändert; für weitere Meldungen bitte Platz schaffen.</p>
    <p id="result-count" class="meta"></p>
    <p id="headline-progress" class="meta" hidden title="Fertige Titel pro Minute, gemessen über bis zu 60 Sekunden"><span></span><strong></strong></p>
    <p id="headline-eta" class="meta" hidden></p>
    <div id="results" class="stack news-list"></div>
    <div class="actions"><button id="more" class="secondary" hidden>Weitere Artikel</button></div>`;
  renderList();
}
function updateCurrent() {
  if (reader) renderReader();
  else if (tab === 'articles') renderList();
  else if (tab === 'queue') renderQueue();
  else if (tab === 'sources') renderSources();
}
async function loadQueue() {
  if (polling) return;
  polling = true;
  try {
    const [current, metrics] = await Promise.all([queueState(), translationUsage()]);
    const changedMetrics = JSON.stringify(metrics) !== JSON.stringify(usage);
    usage = metrics;
    updateHeadlineProgress();
    updateQueueEstimate();
    if (changedMetrics && usageDialog.open) renderUsage();
    if (JSON.stringify(current) !== JSON.stringify(jobs)) {
      jobs = current;
      model = feedState();
      const running = jobs.filter(active).length;
      count.textContent = running;
      count.hidden = !running;
      if (tab !== 'sources') updateCurrent();
    }
  } catch (error) {
    announce(error.message);
  } finally { polling = false; }
}

view.addEventListener('error', event => {
  if (event.target.matches?.('img.picture')) event.target.hidden = true;
}, true);
view.addEventListener('input', event => {
  if (event.target.id === 'archive-mode') {
    const chosen=event.target.value;
    const before=historyStatus().mode;
    if (chosen==='auto' && before==='manual' && !confirm(t('Im Automatik-Modus werden Archiveinträge älter als drei Monate entfernt. Fortfahren?'))) {
      event.target.value=before;return;
    }
    try { setHistoryMode(chosen); announce(); }
    catch (error) { event.target.value = historyStatus().mode; announce('Archiv konnte nicht gespeichert werden.'); }
    if (historyStatus().mode==='off') period = 'today';
    model = feedState();
    limit = 50;
    render();
    filtersOpen = true;
    document.querySelector('#article-filters').hidden = false;
    document.querySelector('[data-filter-toggle]').setAttribute('aria-expanded', 'true');
    return;
  }
  if (!Object.hasOwn(filters, event.target.id)) return;
  filters[event.target.id] = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
  localStorage.setItem(preferencesKey, JSON.stringify(filters));
  limit = 50;
  renderList();
});
view.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.collection) {
    filters.collection = button.dataset.collection;
    filters.source = '';
    filters.region = '';
    period = 'today';
    selectedDay = undefined;
    limit = 50;
    localStorage.setItem(preferencesKey, JSON.stringify(filters));
    render();
    return;
  }
  if ('filterToggle' in button.dataset) {
    filtersOpen = !filtersOpen;
    document.querySelector('#article-filters').hidden = !filtersOpen;
    button.setAttribute('aria-expanded', String(filtersOpen));
    return;
  }
  if (button.dataset.clearArchive!==undefined || button.dataset.removeArchived) {
    const single=button.dataset.removeArchived;
    if (!confirm(t(single ? 'Diesen Eintrag aus dem Archiv löschen?' : 'Alle Einträge aus dem Archiv löschen? Vorhandene Übersetzungen bleiben erhalten.'))) return;
    try {
      if (single) removeArchived(single); else clearArchived();
      reader=null; model=feedState(); render();
    } catch (error) { announce('Archiveintrag konnte nicht gelöscht werden.'); }
    return;
  }
  if (button.dataset.period) {
    period = button.dataset.period === 'archive' && historyStatus().mode!=='off' ? 'archive' : 'today';
    limit = 50;
    render();
    return;
  }
  if (button.dataset.day) { moveDay(Number(button.dataset.day)); return; }
  if (button.id === 'more') { limit += 50; renderList(); return; }
  const filter = 'category' in button.dataset ? 'category' : 'scope' in button.dataset ? 'scope' : '';
  if (filter) {
    filters[filter] = button.dataset[filter];
    localStorage.setItem(preferencesKey, JSON.stringify(filters));
    for (const item of view.querySelectorAll('[data-' + filter + ']')) item.setAttribute('aria-pressed', item === button);
    limit = 50;
    renderList();
    return;
  }
  if (button.dataset.read) {
    const opened = model.articles.find(article => article.id === button.dataset.read);
    if (opened) recordUsage('opens', opened.sourceId);
    if (!reader && tab === 'articles') articleScroll = window.scrollY;
    reader = button.dataset.read;
    render();
    window.scrollTo(0, 0);
    return;
  }
  if ('back' in button.dataset) {
    reader = null;
    render();
    window.scrollTo(0, tab === 'articles' ? articleScroll : 0);
    return;
  }
  if (button.dataset.cancel || button.dataset.retry) {
    button.disabled = true;
    try {
      if (button.dataset.cancel) await cancelJob(button.dataset.cancel);
      else await retryJob(button.dataset.retry);
      await loadQueue();
    } catch (error) { announce(error.message); }
    finally { button.disabled = false; }
    return;
  }
  const article = model.articles.find(item => item.id === button.dataset.translate);
  if (!article || preparing.has(jobId(article))) return;
  const id = jobId(article);
  preparing.add(id);
  updateCurrent();
  try {
    await enqueueArticle(article);
    await loadQueue();
  } catch (error) {
    model = feedState();
    announce(error.message);
  } finally {
    preparing.delete(id);
    updateCurrent();
  }
});
for (const [name, button] of Object.entries(tabs)) {
  button.addEventListener('click', () => { tab = name; reader = null; render(); window.scrollTo(0, 0); });
}
let touch;
view.addEventListener('touchstart', event => {
  touch = tab === 'articles' && !reader && event.touches.length === 1 &&
    !event.target.closest('.category-bar, .filters, input, select') ? event.touches[0] : null;
}, { passive: true });
view.addEventListener('touchcancel', () => { touch = null; });
view.addEventListener('touchend', event => {
  const end = event.changedTouches[0];
  if (touch && end && tab === 'articles' && !reader && !event.touches.length) {
    const horizontal = end.clientX - touch.clientX;
    const vertical = end.clientY - touch.clientY;
    if (Math.abs(horizontal) >= 65 && Math.abs(horizontal) > Math.abs(vertical) * 1.5) {
      moveDay(horizontal < 0 ? 1 : -1);
    }
  }
  touch = null;
}, { passive: true });

const submittedHeadlines = new Set();
let headlineCursor = 0;
async function syncHeadlines() {
  if (translatingHeadline) return;
  translatingHeadline = true;
  try {
    const results = await headlineResults(headlineCursor);
    for (const result of results) headlineCursor = Math.max(headlineCursor, result.finishedAt);
    const fresh = results.filter(result => headlines.get(result.key) !== result.title);
    if (fresh.length) {
      const now = performance.now();
      const wall = Date.now();
      const updated = new Map(headlines);
      for (const result of fresh) updated.set(result.key, result.title);
      localStorage.setItem(headlineKey, JSON.stringify(Object.fromEntries(updated)));
      for (const result of fresh) {
        const age = Math.max(0, wall - result.finishedAt);
        if (!headlines.has(result.key) && age < headlineRateWindow) {
          headlineSessionStart ??= now - headlineRateWindow;
          headlineCompletions.push(now - age);
        }
        headlines.set(result.key, result.title);
      }
      headlineCompletions.sort((a,b) => a-b);
      if (reader) renderReader();
      else if (tab === 'articles') renderList();
    }
    if (document.hidden || Date.now() < retryHeadlinesAfter) return;
    const visible = new Set([...view.querySelectorAll('#results .story-title')].filter(card => {
      const bounds = card.getBoundingClientRect();
      return bounds.bottom >= 0 && bounds.top <= innerHeight * 1.6;
    }).map(card => card.dataset.read));
    const entries = model.articles.filter(article => !article.translation && !headlines.has(jobId(article)) &&
      !submittedHeadlines.has(jobId(article)) && lookup[article.sourceId]?.language !== 'Deutsch')
      .sort((a,b) => Number(visible.has(b.id)) - Number(visible.has(a.id)))
      .slice(0, 1000).map(article => ({ key: jobId(article), title: article.title }));
    if (!entries.length) return;
    await enqueueHeadlines(entries);
    headlineSessionStart ??= performance.now();
    for (const entry of entries) submittedHeadlines.add(entry.key);
  } catch {
    retryHeadlinesAfter = Date.now() + 15000;
  } finally { translatingHeadline = false; }
}
async function reload(manual = false) {
  refresh.disabled = true;
  if (manual) announce('Quellen werden abgerufen …');
  try {
    await updateFeed((done, total) => {
      model = feedState();
      if (!reader && tab === 'articles') renderList();
      void syncHeadlines();
      announce(t('Freier Lesezugang wird geprüft') + ' · ' + done + ' ' + t('von') + ' ' + total);
    });
    model = feedState();
    recordUsage('refreshes');
    if (!reader && tab === 'articles' && filters.collection === 'domestic') render();
    else updateCurrent();
    const errors = Object.values(model.health).reduce((total, feed) => total + (feed.errors?.length ?? Number(Boolean(feed.error))), 0);
    announce(errors === 1 ? 'Ein Feed war nicht erreichbar. Details unter Quellen.' : errors ? errors + ' ' + t('Feeds waren nicht erreichbar. Details unter Quellen.') : '');
  } catch (error) { announce(error.message); }
  finally { refresh.disabled = false; }
}
const usageDialog = document.createElement('dialog');
usageDialog.className = 'theme-dialog';
document.body.append(usageDialog);
function renderUsage() {
  const top = Object.entries(stats.sources).sort((a,b) => b[1]-a[1]).slice(0,8);
  const days = Object.entries(stats.days).sort(([a],[b]) => b.localeCompare(a));
  const totals = days.reduce((out,[,row]) => ({
    starts:out.starts+(row.starts||0), opens:out.opens+(row.opens||0), refreshes:out.refreshes+(row.refreshes||0)
  }),{starts:0,opens:0,refreshes:0});
  const rows = [
    ['App-Starts',totals.starts],['Artikel geöffnet',totals.opens],['Quellenabrufe',totals.refreshes],
    ['Verfügbare Artikel aus aller Welt',model.articles.filter(a=>!a.domestic).length],
    ['Verfügbare Artikel aus Deutschland',model.articles.filter(a=>a.domestic).length],
    ['Gespeicherte deutsche Schlagzeilen',headlines.size],['Fertige Volltexte',usage.articles||0],
    ['Abgebrochene Aufträge',usage.cancelled||0],['Fehlgeschlagene Aufträge',usage.errors||0],
    ['Wartepositionen für Schlagzeilen',usage.pendingHeadlines||0],['Offene Volltextabschnitte',usage.pendingParts||0],
    ['Gemessene Rechenzeit für Schlagzeilen',formatDuration(usage.headlineMillis||0)],['Gemessene Rechenzeit für Volltexte',formatDuration(usage.articleMillis||0)],
    ['Akkustand',usage.battery>=0?usage.battery+' %':'–']
  ];
  usageDialog.innerHTML = '<div class="section-head"><h2>Nutzungsstatistik</h2><form method="dialog"><button class="secondary">Schließen</button></form></div>' +
    '<p class="meta">Lokal auf deinem Gerät. Nutzung wird seit diesem Update erfasst.</p><dl class="usage-grid">' +
    rows.map(([label,value])=>'<dt>'+escape(label)+'</dt><dd>'+escape(value)+'</dd>').join('')+'</dl>' +
    '<h3>Meistgeöffnete Quellen</h3>'+(top.length?'<ol>'+top.map(([id,n])=>'<li>'+escape(lookup[id]?.name||id)+' · '+n+'</li>').join('')+'</ol>':'<p class="meta">Noch keine Öffnungen erfasst.</p>')+
    '<h3>Letzte sieben Tage mit Nutzung</h3><ul>'+days.slice(0,7).map(([day,row])=>'<li>'+escape(date(day+'T12:00:00Z'))+
      ' · '+(row.starts||0)+' Starts · '+(row.opens||0)+' Artikel · '+(row.refreshes||0)+' Abrufe</li>').join('')+'</ul>';
}
document.querySelector('#usage-open').addEventListener('click', () => { renderUsage(); usageDialog.showModal(); });
refresh.addEventListener('click', () => reload(true));
render();
loadQueue();
reload();
setInterval(loadQueue, 1400);
setInterval(syncHeadlines, 1800);
setInterval(updateHeadlineProgress, 1000);
document.addEventListener('visibilitychange', syncHeadlines);
setInterval(() => reload(), 30 * 60 * 1000);
setInterval(() => { if (!reader && tab === 'articles') renderList(); }, 60000);
