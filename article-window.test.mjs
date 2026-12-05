import test from 'node:test';
import assert from 'node:assert/strict';
import { articleDays, calendarScope, collectArchive, archiveMode } from './public/article-window.mjs';
import { parseFeed } from './news.mjs';

const days=articleDays(new Date('2026-03-29T22:30:00Z'));
const sample={id:'a',title:'Artikel',url:'https://example.test/a',sourceId:'ex',revision:'r1',date:'2026-03-29T20:00:00Z',
  excerpt:'RSS-Auszug', original:'Volltext', translation:{body:'Übersetzung'},sections:['Wirtschaft']};
const check={revision:'r1',kind:'free'};
const allowed=a=>!a.withdrawn;
test('Berlin and three-calendar-month boundaries; manual mode includes older articles',()=>{
 assert.deepEqual(days,{today:'2026-03-30',oldest:'2025-12-30'});
 assert.deepEqual(articleDays(new Date('2026-05-31T12:00Z')),{today:'2026-05-31',oldest:'2026-02-28'});
 assert.equal(calendarScope('2026-03-29T22:00:00Z',days),'today');
 assert.equal(calendarScope('2026-03-29T21:59:59Z',days,true),'archive');
 assert.equal(calendarScope('2025-12-29T23:00:00Z',days,true),'archive');
 assert.equal(calendarScope('2025-12-29T22:59:59Z',days,true),null);
 assert.equal(calendarScope('2025-12-29T22:59:59Z',days),'archive');
 assert.equal(calendarScope('2026-03-30T22:00:00Z',days),null);
 assert.equal(calendarScope('bad',days),null);
 assert.equal(archiveMode(null),'off');
 assert.equal(archiveMode('1'),'manual');
});
test('archive saves verified metadata without copying texts; updates, withdrawal and explicit exclusions hide old entries',()=>{
 const snapshot=collectArchive({},[sample],{a:check},allowed,days).entries;
 assert.equal(snapshot.a.title,'Artikel');
 for(const prop of ['excerpt','original','translation'])assert.ok(!(prop in snapshot.a));
 assert.deepEqual(collectArchive(snapshot,[{...sample,revision:'r2'}],{},allowed,days).entries,{});
 assert.deepEqual(collectArchive(snapshot,[{...sample,withdrawn:true}],{},allowed,days).entries,{});
 assert.deepEqual(collectArchive(snapshot,[sample],{a:{...check,kind:'locked'}},allowed,days).entries,{});
 assert.deepEqual(collectArchive(snapshot,[sample],{a:check},allowed,days,undefined,{mode:'manual',skip:{a:true}}).entries,{});
 assert.deepEqual(collectArchive(snapshot,[sample],{a:check},allowed,days,undefined,{mode:'manual',clearedAt:'2026-03-30T00:00:00Z'}).entries,{});
 const later=articleDays(new Date('2026-08-30'));
 assert.deepEqual(collectArchive(snapshot,[],{},allowed,later).entries,{});
 assert.equal(collectArchive(snapshot,[],{},allowed,later,undefined,{mode:'manual'}).entries.a.title,'Artikel');
});
test('at capacity the existing manual entry is not silently discarded to fit a newer article',()=>{
 const older={...sample,id:'b',date:'2026-03-27T20:00:00Z'};
 const previous=collectArchive({},[older],{b:check},allowed,days).entries;
 const result=collectArchive(previous,[sample,older],{a:check,b:check},allowed,days,240,{mode:'manual'});
 assert.deepEqual(Object.keys(result.entries),['b']);
 assert.equal(result.full,true);
 assert.ok(Buffer.byteLength(JSON.stringify(result.entries))<=240);
});
test('measure synthetic RSS metadata and realistic-length localized article bodies', t=>{
 const rss='<rss><channel><item><title>Europe expands rail routes as passengers return to regional services</title><link>https://example.test/news/europe-expands-regional-rail-services</link><pubDate>Sun, 29 Mar 2026 18:00:00 GMT</pubDate><author>Staff reporter</author><description>' +
    'The latest changes will add new links between regions. Officials say the plan includes phased improvements and more frequent daily service. '.repeat(3) + '</description></item></channel></rss>';
 const [article]=parseFeed(rss,{id:'sample',host:'example.test'});
 const a={...article,seenAt:'2026-03-29T18:00:00Z',sections:['Wirtschaft'],germanSection:false,manualWithdrawal:false};
 const entry=collectArchive({},[a],{[a.id]:{revision:a.revision,kind:'free'}},allowed,days).entries[a.id];
 const original='Regional transport planners said the revised timetable would increase the number of daily services. A report outlines expected costs and priorities for stations. '.repeat(34).trim();
 const translation={revision:article.revision,basis:'Zugänglicher Artikeltext',title:'Europa baut die regionalen Bahnverbindungen aus',body:'Die Verkehrsplaner erklärten, dass der neue Fahrplan mehr tägliche Verbindungen ermöglicht. Ein Bericht nennt die erwarteten Kosten für Bahnhöfe und nächste Schritte. '.repeat(34).trim()};
 const kb=x=>Buffer.byteLength(JSON.stringify(x));
 t.diagnostic(JSON.stringify({archiveMetadata:kb(entry),rssMetadata:kb(a),withOriginal:kb({...a,original}),withSavedTranslation:kb({...a,translation}),withBoth:kb({...a,original,translation}),originalWords:original.split(/\s+/).length}));
 assert.ok(kb(entry)<kb(a) && kb(a)<kb({...a,translation}));
});
