import { articleDays, calendarScope } from './article-window.mjs';
import { initTheme } from './app-theme.mjs';
import { initLocale, localDate, translate as t } from './app-language.mjs';
import { initUpdate } from './app-update.mjs';
initUpdate(()=>api('update'));
initLocale(()=>{ if(model)render(); });
initTheme();

const status = document.querySelector('#status');
const view = document.querySelector('#view');
const refresh = document.querySelector('#refresh');
const fragment = location.hash.slice(1);
if (/^[\w-]{32}$/.test(fragment)) {
  sessionStorage.setItem('weltblick-key', fragment);
  history.replaceState(null, '', location.pathname);
}
const key = sessionStorage.getItem('weltblick-key');
const android = window.WeltblickNative ? await import('./android.js') : null;
android?.startAndroid();
let model;
let tab = 'home';
let articlePeriod = 'today';
let editor;
const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const date = localDate;
const sourceOf = article => model.sources.find(source => source.id === article.sourceId);
const articleOf = id => model.articles.find(article => article.id === id);
const link = (url, label) => '<a href="' + safe(url) + '" target="_blank" rel="noopener noreferrer">' + safe(label) + ' ↗</a>';
const empty = (title, text) => '<div class="empty"><h3>' + title + '</h3><p>' + text + '</p></div>';

async function api(path, data) {
  if (android) return android.androidApi(path, data);
  const options = { headers: { Authorization: 'Bearer ' + key } };
  if (data !== undefined) {
    options.method = 'POST';
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(data);
  }
  const response = await fetch('/api/' + path, options);
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
function message(text = '') {
  status.textContent = t(text);
  status.hidden = !text;
}
async function load() {
  model = await api('state');
  refresh.disabled = false;
  render();
}
function report(article, { excerpt = false } = {}) {
  const source = sourceOf(article);
  const german = model.german?.[article.id];
  return `<div class="report">
    <strong data-original>${link(article.url, article.title)}</strong>
    <p class="meta">${safe(source.name)} · ${safe(source.country)} · ${safe(source.language)} · ${date(article.date)}</p>
    <p class="meta">${safe(source.funding)}${article.credit ? ' · ' + safe(article.credit) : ''}</p>
    ${article.hints.length ? `<p class="warning">Agenturhinweis · ${safe(article.hints.join(', '))}</p>` : ''}
    ${article.withdrawn ? '<p class="warning">Zurückgezogen</p>' : ''}
    ${model.blocked[source.id] ? '<p class="warning">Quelle ausgeschlossen</p>' : ''}
    ${german?.revision === article.revision ? `<p class="meta">Grundlage · ${safe(german.basis)}</p>
      <p class="german-text">${safe(german.text || 'Für eine Zusammenfassung ist kein ausreichender Quelltext verfügbar.')}</p>` : ''}
    ${excerpt && article.excerpt ? `<details><summary>Originalauszug</summary><p data-original>${safe(article.excerpt)}</p></details>` : ''}
  </div>`;
}

function home() {
  const stories = model.reviews.filter(item => item.status === 'published').sort((a, b) => b.date.localeCompare(a.date));
  return '<div class="section-head"><h2>Freigegebene Meldungen</h2></div><div class="stack">' +
    (stories.map(story => `<article class="card">
      <p class="meta">${date(story.date)} · <span class="tag">Unabhängig berichtet aus ${story.countries.length} Ländern</span></p>
      <h3 data-original>${safe(story.claim)}</h3>
      <p class="meta">${safe(story.countries.join(' · '))}</p>
      <details>
        <summary>Belege und Einordnung</summary>
        <p><strong>Deutschlandbezug</strong> · ${safe(story.relation)}</p>
        ${story.notes ? '<p>' + safe(story.notes) + '</p>' : ''}
        ${story.evidence.map(item => `<div class="card">${report(articleOf(item.id))}
          ${item.origin ? '<p><strong>Belegursprung</strong> · ' + safe(item.origin) + '</p>' : ''}
          ${item.note ? '<p>' + safe(item.note) + '</p>' : ''}
        </div>`).join('')}
        <div class="actions"><button class="secondary" data-edit="${story.id}">Erneut prüfen</button></div>
      </details>
    </article>`).join('') || empty('Noch keine Meldung freigegeben', 'Unter Prüfung findest du die gesammelten Artikel und Themenvorschläge.')) + '</div>';
}

function sources() {
  return `<div class="section-head"><h2>Quellen und Finanzierung</h2></div>
    <p class="meta">Die Aufnahme beruht auf öffentlichen Unterlagen zu Finanzierung, Eigentum und redaktioneller Kontrolle. Neue Hinweise kannst du zum Ausschluss einer Quelle nutzen.</p>
    <div class="columns">${model.sources.map(source => {
      const feed = model.health[source.id];
      const blocked = model.blocked[source.id];
      return `<article class="card">
        <p class="meta">${safe(source.country)} · ${safe(source.language)}</p><h3>${safe(source.name)}</h3>
        <p><span class="tag">${safe(source.funding)}</span></p><p>${safe(source.review)}</p>
        <p class="meta">Geprüft am ${date(source.checked)} · ${link(source.feed, 'RSS')}</p>
        ${source.refs.map((ref, i) => '<p>' + link(ref, 'Prüfbeleg ' + (i + 1)) + '</p>').join('')}
        <p class="${blocked || feed?.error ? 'warning' : 'meta'}">${blocked ? 'Ausgeschlossen · ' + safe(blocked) : feed ? (feed.error ? 'Abruf fehlgeschlagen · ' + safe(feed.error) : 'Letzter Abruf · ' + date(feed.date) + ' · ' + feed.count + ' mit Deutschlandbezug') : 'Abruf läuft oder steht noch aus.'}</p>
        ${blocked ? '' : `<details><summary>Quelle ausschließen</summary><form class="stack" data-block="${source.id}"><label>Grund<input name="reason" maxlength="300" required></label><div><button>Ausschließen</button></div></form></details>`}
      </article>`;
    }).join('')}</div>`;
}

const evidenceOptions = { unknown: 'Noch offen', supports: 'Stützt die Aussage', shared: 'Übernahme oder geteilter Ursprung', conflicts: 'Widerspricht der Kernaussage' };
function editForm() {
  const selectable = model.articles.filter(article => !article.withdrawn && !model.blocked[article.sourceId] && !editor.evidence.some(item => item.id === article.id));
  const comparisonKey = editor.evidence.map(item => item.id + ':' + articleOf(item.id).revision).sort().join(',');
  const comparison = model.comparisons?.[comparisonKey];
  return `<div class="section-head"><h2>Meldung prüfen</h2><button class="secondary" data-back>Zur Übersicht</button></div>
    ${editor.notice ? '<p class="warning">' + safe(editor.notice) + '</p>' : ''}
    ${android && editor.evidence.length ? `<div class="card">
      <div class="actions"><button type="button" class="secondary" data-german>Auf Deutsch zusammenfassen</button></div>
      ${comparison ? '<p><strong>Gemeinsame Aussage und Unterschiede im Entwurf</strong></p><p class="german-text">' + safe(comparison) + '</p><button class="secondary" data-use-claim>Kernaussage ins Formular übernehmen</button>' : ''}
    </div>` : ''}
    <form id="review-form" class="stack">
      <div class="card stack">
        <label>Gemeinsame Kernaussage auf Deutsch<input name="claim" maxlength="300" value="${safe(editor.claim)}"></label>
        <label>Deutschlandbezug<input name="relation" maxlength="300" value="${safe(editor.relation)}"></label>
        <label>Datum des Ereignisses<input name="date" type="date" value="${safe(editor.date)}"></label>
        <label>Einordnung und Abweichungen<textarea name="notes" maxlength="1500">${safe(editor.notes)}</textarea></label>
        <label class="check"><input name="conflict" type="checkbox" ${editor.conflict ? 'checked' : ''}> Offener Widerspruch zur Kernaussage</label>
      </div>
      <p class="meta">Ordne Übernahmen derselben Agentur oder derselben alleinigen Primärquelle zu. Für die Freigabe müssen zwei Länder mit eigenständigen Belegwegen übrig bleiben.</p>
      ${editor.evidence.map((item, index) => {
        const article = articleOf(item.id);
        const changed = item.revision !== article.revision;
        return `<fieldset class="stack" data-evidence="${item.id}"><legend>Beleg ${index + 1}</legend>
          ${report(article, { excerpt: true })}
          ${changed ? '<p class="warning">Seit der letzten Prüfung geändert. Bitte neu einordnen.</p>' : ''}
          <label>Einordnung<select name="status">${Object.entries(evidenceOptions).map(([value, name]) => `<option value="${value}" ${value === (changed ? 'unknown' : item.status) ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
          <label>Belegursprung<input name="origin" maxlength="200" value="${changed ? '' : safe(item.origin)}" placeholder="z. B. Reuters oder eigene Beobachtung der Redaktion"></label>
          <label>Was stützt der Artikel konkret?<input name="note" maxlength="600" value="${changed ? '' : safe(item.note)}"></label>
          <div class="actions"><button type="button" class="secondary" data-remove="${item.id}">Aus Auswahl entfernen</button>
          ${article.withdrawn ? '' : `<button type="button" class="secondary" data-withdraw="${item.id}">Korrektur oder Rückzug vermerken</button>`}</div>
        </fieldset>`;
      }).join('')}
      ${selectable.length && editor.evidence.length < 12 ? `<div class="card stack"><label>Weiteren Artikel auswählen<select id="add-select"><option value="">Bitte auswählen</option>${selectable.map(article => `<option value="${article.id}">${safe(sourceOf(article).name)} · ${safe(article.title)}</option>`).join('')}</select></label><div><button type="button" class="secondary" data-add>Hinzufügen</button></div></div>` : ''}
      <div class="actions"><button type="submit" value="draft" class="secondary">In Prüfung speichern</button><button type="submit" value="publish">Freigeben</button></div>
    </form>`;
}

function review() {
  if (editor) return editForm();
  const drafts = model.reviews.filter(item => item.status === 'draft');
  const days = articleDays();
  const recent = model.articles.filter(article => !article.withdrawn && !model.blocked[article.sourceId] &&
      (calendarScope(article.date, days) === articlePeriod || (articlePeriod === 'today' && !article.date)))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return `<div class="section-head"><h2>Prüfung</h2></div>
    <div class="stack">
      ${drafts.map(item => `<article class="card"><h3 ${item.claim?'data-original':''}>${safe(item.claim || 'Entwurf ohne Kernaussage')}</h3>${item.notice ? '<p class="warning">' + safe(item.notice) + '</p>' : ''}<div class="actions"><button data-edit="${item.id}">Entwurf öffnen</button></div></article>`).join('')}
      <h3>Themenvorschläge</h3>
      ${model.suggestions.map(pair => `<article class="card"><p class="meta">Gemeinsame Begriffe · ${safe(pair.shared.join(', '))}</p>${pair.ids.map(id => report(articleOf(id))).join('')}<div class="actions"><button data-new="${pair.ids.join(',')}">Belege prüfen</button></div></article>`).join('') ||
      empty('Keine ähnlichen Berichte gefunden', 'Du kannst passende Artikel aus der Sammlung selbst auswählen.')}
      <details class="card" open><summary>Artikelsammlung · ${recent.length}</summary>
        <div class="actions" aria-label="Zeitraum"><button type="button" class="secondary" data-article-period="today" aria-pressed="${articlePeriod === 'today'}">Heute</button><button type="button" class="secondary" data-article-period="archive" aria-pressed="${articlePeriod === 'archive'}">Archiv (ältere Artikel)</button></div>
        <form id="pick" class="stack">${recent.slice(0, 100).map(article => `<label class="check"><input name="article" type="checkbox" value="${article.id}"><span data-original>${safe(article.title)} <small class="meta" data-original>· ${safe(sourceOf(article).name)}</small></span></label>`).join('') || '<p>Hier erscheinen Artikel nach dem Quellenabruf.</p>'}
        ${recent.length ? '<div><button>Auswahl prüfen</button></div>' : ''}</form>
        <details><summary>Originalartikel hinzufügen</summary><form id="import" class="stack">
          <label>HTTPS-Link zum Original<input name="url" type="url" required></label>
          <label>Originaltitel<input name="title" maxlength="400" required></label>
          <div><button>Artikel hinzufügen</button></div>
        </form></details>
      </details>
    </div>`;
}

function render() {
  for (const button of document.querySelectorAll('[data-tab]')) {
    if (button.dataset.tab === tab) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  document.querySelector('#count').textContent = model.reviews.filter(item => item.status === 'draft').length + model.suggestions.length || '';
  view.innerHTML = { home, review, sources }[tab]();
}
function openEditor(ids, saved) {
  tab = 'review';
  editor = saved ? structuredClone(saved) : {
    claim: '', relation: '', date: '', notes: '', conflict: false,
    evidence: ids.map(id => ({ id, revision: articleOf(id).revision, status: 'unknown', origin: '', note: '' }))
  };
  render();
  view.querySelector('h2').scrollIntoView({ block: 'start' });
  view.querySelector('[name="claim"]').focus({ preventScroll: true });
}
function readEditor() {
  const form = document.querySelector('#review-form');
  const fields = new FormData(form);
  return { ...editor, claim: fields.get('claim'), relation: fields.get('relation'), date: fields.get('date'),
    notes: fields.get('notes'), conflict: fields.has('conflict'),
    evidence: [...form.querySelectorAll('[data-evidence]')].map(section => ({
      id: section.dataset.evidence, revision: articleOf(section.dataset.evidence).revision,
      status: section.querySelector('[name="status"]').value, origin: section.querySelector('[name="origin"]').value,
      note: section.querySelector('[name="note"]').value
    })) };
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button || !model) return;
  const data = button.dataset;
  try {
    if (data.articlePeriod) {
      articlePeriod = data.articlePeriod === 'archive' ? 'archive' : 'today';
      render();
    } else if ('tab' in data || 'back' in data) {
      if (editor && document.querySelector('#review-form') && !confirm('Die Prüfansicht verlassen? Ungespeicherte Eingaben gehen verloren.')) return;
      editor = null;
      tab = data.tab || 'review';
      message();
      render();
    } else if (data.edit) {
      message();
      openEditor([], model.reviews.find(item => item.id === data.edit));
    } else if (data.new) {
      message();
      openEditor(data.new.split(','));
    } else if ('german' in data) {
      editor = readEditor();
      const current = editor;
      button.disabled = true;
      message('Gemma liest die Berichte und erstellt deutsche Zusammenfassungen …');
      try {
        await api('german', { ids: editor.evidence.map(item => item.id) });
        if (editor === current) {
          editor = readEditor();
          await load();
          message('Deutsche Zusammenfassungen sind bereit.');
        }
      } finally { button.disabled = false; }
    } else if ('useClaim' in data) {
      const result = view.querySelector('.card .german-text')?.textContent || '';
      document.querySelector('[name="claim"]').value = result.split(/\n\s*\n/)[0].replace(/^\*+|\*+$/g, '').slice(0, 300);
      document.querySelector('[name="claim"]').focus();
    } else if (data.remove || 'add' in data) {
      editor = readEditor();
      if (data.remove) editor.evidence = editor.evidence.filter(item => item.id !== data.remove);
      else {
        const id = document.querySelector('#add-select').value;
        if (!id) return;
        editor.evidence.push({ id, revision: articleOf(id).revision, status: 'unknown', origin: '', note: '' });
      }
      render();
    } else if (data.withdraw) {
      if (!confirm('Artikel für die Belegprüfung sperren? Betroffene Meldungen werden erneut geprüft.')) return;
      editor = readEditor();
      await api('withdraw', { id: data.withdraw });
      const current = editor.id;
      const previousVersion = editor.version;
      await load();
      const saved = model.reviews.find(item => item.id === current);
      if (saved && saved.version !== previousVersion) { editor = saved; render(); }
      message('Artikel als zurückgezogen markiert.');
    }
  } catch (error) { message(error.message); }
});
view.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const fields = new FormData(form);
  const button = event.submitter;
  if (button) button.disabled = true;
  try {
    if (form.id === 'pick') {
      const ids = fields.getAll('article');
      if (!ids.length || ids.length > 12) throw Error('Bitte 1 bis 12 Artikel auswählen.');
      openEditor(ids);
    } else if (form.id === 'review-form') {
      const publish = button?.value === 'publish';
      await api('review', { ...readEditor(), publish });
      editor = null;
      tab = publish ? 'home' : 'review';
      await load();
      message(publish ? 'Meldung freigegeben.' : 'Meldung in Prüfung gespeichert.');
      status.scrollIntoView({ block: 'nearest' });
    } else if (form.id === 'import') {
      const { id } = await api('article', Object.fromEntries(fields));
      await load();
      openEditor([id]);
    } else if (form.dataset.block) {
      await api('source', { id: form.dataset.block, reason: fields.get('reason') });
      await load();
      message('Quelle ausgeschlossen.');
    }
  } catch (error) {
    message(error.message);
    status.scrollIntoView({ block: 'nearest' });
  } finally { if (button) button.disabled = false; }
});
refresh.addEventListener('click', async () => {
  if (editor) editor = readEditor();
  refresh.disabled = true;
  message('Quellen werden abgerufen …');
  try {
    await api('refresh', {});
    await load();
    const errors = model.sources.filter(source => !model.blocked[source.id] && model.health[source.id]?.error).length;
    message(errors ? 'Abruf beendet. Fehlgeschlagene Feeds: ' + errors + '. Details unter Quellen.' : 'Quellen aktualisiert.');
  } catch (error) { message(error.message); }
  finally { refresh.disabled = false; }
});
load().then(() => {
  if (Object.keys(model.health).length) return;
  const firstFetch = setInterval(async () => {
    if (editor || refresh.disabled || tab !== 'home') return;
    try {
      await load();
      if (Object.keys(model.health).length) clearInterval(firstFetch);
    } catch (error) {
      clearInterval(firstFetch);
      message(error.message);
    }
  }, 2000);
  setTimeout(() => clearInterval(firstFetch), 20000);
}).catch(error => { view.innerHTML = empty('Weltblick öffnen', safe(error.message)); });
