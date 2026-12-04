import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, suggestions, independentCountries, recheck } from './news.mjs';
import { sources } from './sources.mjs';

const catalog = Object.fromEntries(sources.map(source => [source.id, source]));
function sample(source, title = 'German MPs approve major infrastructure spending', extra = '') {
  return parseFeed('<rss><channel><item><title>' + title + '</title><link>https://www.' + source.host +
    '/news/vote?utm_source=feed</link><pubDate>Tue, 18 Mar 2025 15:00:00 GMT</pubDate>' + extra + '</item></channel></rss>', source)[0];
}
const guardian = sample(sources[0]);
const france = sample(sources[1], 'German parliament votes to approve major infrastructure spending');
const cbc = sample(sources[2], 'German minister announces football infrastructure funding');
const articles = Object.fromEntries([guardian, france, cbc].map(item => [item.id, item]));
const evidence = (article, origin) => ({ id: article.id, revision: article.revision, status: 'supports', origin });

test('RSS: strips markup, preserves attribution, detects withdrawal, rejects unsafe links', () => {
  const item = sample(sources[0], 'German vote &amp; spending', '<description><![CDATA[<p>Reuters: This article has been withdrawn.</p>]]></description>');
  assert.equal(item.title, 'German vote & spending');
  assert.equal(item.url, 'https://www.theguardian.com/news/vote');
  assert.deepEqual(item.hints, ['Reuters']);
  assert.equal(item.withdrawn, true);
  assert.throws(() => parseFeed('<html>maintenance</html>', sources[0]));
  assert.equal(parseFeed('<rss><channel><item><link>https://another.test/</link><title>Germany</title></item></channel></rss>', sources[0]).length, 0);
});

test('automatically proposes close matches across countries', () => {
  assert.deepEqual(suggestions(Object.values(articles), catalog, []).map(pair => pair.ids), [[guardian.id, france.id]]);
});

test('shared wire copy and same sole primary source cannot corroborate the statement', () => {
  for (const [a, b] of [['Reuters', ' reuters '], ['Bundestag-Protokoll', 'Bundestag Protokoll']]) {
    assert.deepEqual(independentCountries({ evidence: [evidence(guardian, a), evidence(france, b)] }, articles, catalog), []);
  }
});

test('two distinct origins and no unresolved contradiction are required', () => {
  const review = { evidence: [evidence(guardian, 'Korrespondentin vor Ort'), evidence(france, 'Eigenes Interview')] };
  assert.equal(independentCountries(review, articles, catalog).length, 2);
  assert.equal(independentCountries({ ...review, conflict: true }, articles, catalog).length, 0);
  assert.equal(independentCountries(review, articles, { guardian: catalog.guardian }).length, 1);
});

test('updated or withdrawn evidence takes a published story back to review', () => {
  for (const change of [{ revision: 'new-version' }, { withdrawn: true }]) {
    const review = { status: 'published', evidence: [evidence(guardian, 'A'), evidence(france, 'B')] };
    recheck({ articles: { ...articles, [guardian.id]: { ...guardian, ...change } }, reviews: { example: review } }, catalog);
    assert.equal(review.status, 'draft');
    assert.match(review.notice, /erneut prüfen/);
  }
});
