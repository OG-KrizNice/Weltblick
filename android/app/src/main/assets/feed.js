import { feedState, refresh as updateFeed, sources, enqueueArticle, queueState, cancelJob, retryJob, historyStatus, setHistoryMode, removeArchived, clearArchived } from './android.js';
import { categories, researchLinks } from './feed-rules.mjs';
import { articleDays, calendarScope } from './article-window.mjs';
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
const tabs = { articles: document.querySelector('#news-tab'), queue: document.querySelector('#queue-tab'), sources: document.querySelector('#source-tab') };
const escape = text => String(text ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const date = localDate;
const lookup = Object.fromEntries(sources.map(source => [source.id, source]));
const preparing = new Set();
const active = job => ['queued', 'running', 'cancelling'].includes(job.status);
const jobId = article => article.id + ':' + article.revision;
let model = feedState();
let jobs = [];
const preferencesKey = 'weltblick-feed-filters';
const filters = { category: '', source: '', order: 'newest', query: '', scope: 'all', translated: false,
  ...JSON.parse(localStorage.getItem(preferencesKey) || '{}') };
let tab = 'articles';
let period = 'today';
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
    <h3><button class="story-title" data-read="${article.id}">${escape(article.translation?.title || article.title)}</button></h3>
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
    (period==='today' ? !article.archived && calendarScope(article.date,days)==='today' : article.archived) &&
    (!filters.category || article.tags.includes(filters.category)) &&
    (filters.scope === 'all' || (filters.scope === 'germany') === article.germany) &&
    (!filters.source || article.sourceId === filters.source) &&
    (!filters.translated || article.translation) &&
    (!query || [article.title, article.excerpt, article.translation?.title, article.translation?.body]
      .some(value => value?.toLocaleLowerCase('de').includes(query))))
    .sort((a, b) => {
      if (filters.order === 'translated' && Boolean(a.translation) !== Boolean(b.translation)) {
        return Number(Boolean(b.translation)) - Number(Boolean(a.translation));
      }
      if (!a.date || !b.date) return Number(Boolean(b.date)) - Number(Boolean(a.date));
      return filters.order === 'oldest' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
    });
  document.querySelector('#result-count').textContent = new Intl.NumberFormat(document.documentElement.lang).format(selected.length) + ' ' + t('Artikel');
  document.querySelector('#archive-capacity').hidden = period!=='archive' || !historyStatus().full;
  list.innerHTML = selected.slice(0, limit).map(articleCard).join('') ||
    (period === 'archive' ? '<div class="empty"><h3>Keine archivierten Artikel</h3><p>Ältere Meldungen erscheinen hier, sobald Weltblick sie erfasst hat.</p></div>' : '<div class="empty"><h3>Keine passenden Artikel von heute</h3><p>Ändere die Filter oder rufe die Quellen neu ab.</p></div>');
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
    <h2 data-original>${escape(article.translation?.title || article.title)}</h2>
    <p class="meta">${escape(source.name)} · ${escape(source.country)} · ${date(article.date)}</p>
    ${picture(article)}
    ${article.archived ? '<div class="actions"><p class="meta">Archivlink. Der Lesezugang kann sich geändert haben.</p><button class="secondary" data-remove-archived="'+article.id+'">Aus Archiv löschen</button></div>' : ''}
    ${article.translation ? '<p class="article-text">' + escape(article.translation.body) + '</p>' :
    '<div class="actions">' + controls(article) + '</div>' + (article.excerpt ? '<p data-original>' + escape(article.excerpt) + '</p>' : '')}
    </article>`;
}
function renderQueue() {
  const sorted = [...jobs.filter(active), ...jobs.filter(job => !active(job)).reverse()];
  view.innerHTML = `<div class="section-head"><h2>Warteschlange</h2></div><div class="stack queue">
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
}
function renderSources() {
  view.innerHTML = `<div class="section-head"><h2>Quellen</h2></div>
    <div class="stack">${sources.map(source => {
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
    <section class="card"><h3>Weitere Medien und Primärquellen</h3><ul class="links">${researchLinks.map(([name, url]) => '<li>' + external(url, name) + '</li>').join('')}</ul></section></div>`;
}
function render() {
  for (const [name, button] of Object.entries(tabs)) {
    if (name === tab) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (reader) { renderReader(); return; }
  if (tab === 'sources') { renderSources(); return; }
  if (tab === 'queue') { renderQueue(); return; }
  const archive = historyStatus();
  view.innerHTML = `<section class="lead"><h1>Welt &amp; Deutschland</h1><p>Nachrichten aus internationalen Quellen</p></section>
    <div class="scope-bar" aria-label="Zeitraum">
      <button data-period="today" aria-pressed="${period === 'today'}">Heute</button>
      ${archive.mode!=='off' ? `<button data-period="archive" aria-pressed="${period === 'archive'}">Archiv</button>` : ''}
    </div>
    <div class="scope-bar" aria-label="Region">
      ${[['all', 'Alle Meldungen'], ['germany', 'Deutschland'], ['world', 'International']].map(([value, name]) =>
        `<button data-scope="${value}" aria-pressed="${filters.scope === value}">${name}</button>`).join('')}
    </div>
    <div class="category-bar" aria-label="Kategorien">
      ${['', ...categories].map(category => `<button data-category="${escape(category)}" aria-pressed="${category === filters.category}">${escape(category || 'Alle Artikel')}</button>`).join('')}
    </div>
    <details class="filters card" ${filters.query || filters.source || filters.translated || filters.order !== 'newest' ? 'open' : ''}><summary>Suche und Filter</summary>
      <div class="stack"><label>Artikel durchsuchen<input id="query" type="search" value="${escape(filters.query)}" placeholder="Thema, Firma oder Ort"></label>
      <div class="columns"><label>Sortierung<select id="order">${options([['newest', 'Neueste zuerst'], ['oldest', 'Älteste zuerst'], ['translated', 'Übersetzte zuerst']], filters.order)}</select></label>
      <label>Quelle<select id="source">${options([['', 'Alle'], ...sources.map(source => [source.id, source.name])], filters.source)}</select></label></div>
      <label>Archiv-Aufbewahrung<select id="archive-mode">${options([['off','Aus'],['auto','Automatisch nach 3 Monaten löschen'],['manual','Nur manuell löschen']],archive.mode)}</select></label>
      ${archive.mode!=='off' ? '<p class="meta">Das Archiv speichert Artikeldaten; vorhandene Übersetzungen bleiben separat erhalten.</p><div><button class="secondary" data-clear-archive>Archiv leeren</button></div>' : ''}
      <label class="translation-filter"><input id="translated" type="checkbox" ${filters.translated ? 'checked' : ''}> Nur übersetzte Artikel</label></div>
    </details>
    <p id="archive-capacity" class="meta" hidden>Archivspeicher ist voll. Vorhandene Einträge bleiben unverändert; für weitere Meldungen bitte Platz schaffen.</p>
    <p id="result-count" class="meta"></p>
    <div id="results" class="stack news-list"></div>
    <div class="actions"><button id="more" class="secondary" hidden>Weitere Artikel</button></div>`;
  renderList();
}
function updateCurrent() {
  if (reader) renderReader();
  else if (tab === 'articles') renderList();
  else if (tab === 'queue') renderQueue();
  else renderSources();
}
async function loadQueue() {
  if (polling) return;
  polling = true;
  try {
    const current = await queueState();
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
    document.querySelector('.filters').open = true;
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
async function reload(manual = false) {
  refresh.disabled = true;
  if (manual) announce('Quellen werden abgerufen …');
  try {
    await updateFeed((done, total) => {
      model = feedState();
      if (!reader && tab === 'articles') renderList();
      announce(t('Freier Lesezugang wird geprüft') + ' · ' + done + ' ' + t('von') + ' ' + total);
    });
    model = feedState();
    updateCurrent();
    const errors = Object.values(model.health).reduce((total, feed) => total + (feed.errors?.length ?? Number(Boolean(feed.error))), 0);
    announce(errors === 1 ? 'Ein Feed war nicht erreichbar. Details unter Quellen.' : errors ? errors + ' ' + t('Feeds waren nicht erreichbar. Details unter Quellen.') : '');
  } catch (error) { announce(error.message); }
  finally { refresh.disabled = false; }
}
refresh.addEventListener('click', () => reload(true));
render();
loadQueue();
reload();
setInterval(loadQueue, 1400);
setInterval(() => reload(), 30 * 60 * 1000);
setInterval(() => { if (!reader && tab === 'articles') renderList(); }, 60000);
