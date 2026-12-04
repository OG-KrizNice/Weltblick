export const businessSources = [
  { id: 'ft', name: 'Financial Times', country: 'Vereinigtes Königreich', language: 'Englisch', host: 'ft.com', topic: true, feed: 'https://www.ft.com/germany?format=rss' },
  { id: 'bloomberg', name: 'Bloomberg', country: 'USA', language: 'Englisch', host: 'bloomberg.com', feed: 'https://www.bloomberg.com/feeds/economics/news.rss' },
  { id: 'wsj', name: 'The Wall Street Journal', country: 'USA', language: 'Englisch', host: 'wsj.com', feed: 'https://feeds.a.dj.com/rss/WSJcomUSBusiness.xml' }
];
export const researchLinks = [
  ['Reuters', 'https://www.reuters.com/'],
  ['CNN International', 'https://edition.cnn.com/'],
  ['Nikkei Asia', 'https://asia.nikkei.com/'],
  ['South China Morning Post', 'https://www.scmp.com/'],
  ['Focus Taiwan', 'https://focustaiwan.tw/'],
  ['Unternehmensregister', 'https://www.unternehmensregister.de/'],
  ['Bundesanzeiger', 'https://www.bundesanzeiger.de/'],
  ['Insolvenzbekanntmachungen', 'https://www.insolvenzbekanntmachungen.de/'],
  ['BaFin', 'https://www.bafin.de/'],
  ['Bundeskartellamt', 'https://www.bundeskartellamt.de/'],
  ['EU-Kommission · Wettbewerbsfälle', 'https://competition-cases.ec.europa.eu/search'],
  ['Ad-hoc-Mitteilungen · EQS News', 'https://www.eqs-news.com/']
];

const rules = [
  ['Finanzen', /\b(?:bank(?:s|ing|ruptcy)?|bafin|bundesbank|ecb|ezb|interest rates?|zins\w*|aktien|stocks?|shares|bonds?|rentenfonds|hedge funds?|inflation|credit|kredit\w*|finanz\w*|financ\w*|market yields?|anleihen|börs\w*|boerse|capital market|steuern|taxes?)\b/giu],
  ['Wirtschaft', /\b(?:econom\w*|wirtschaft\w*|industr\w*|gdp|bip|manufactur\w*|factories|factory|production|produktion|plants?|standort\w*|acqui\w*|übernahm\w*|mergers?|fusion\w*|companies|company|unternehmen\w*|invest\w*|export\w*|tariff\w*|trade|handel\w*|insolven\w*|layoffs?|entlassung\w*|automaker\w*|lieferketten|supply chains?)\b/giu],
  ['Politik', /\b(?:government|regierung\w*|bundestag|bundesrat|election\w*|wahlen?|coalition|koalition\w*|parliament|parlament\w*|chancellor|kanzler\w*|minister\w*|embass\w*|botschaft\w*|military|defen[cs]e|verteidigung|militär|diplomac\w*|diplomat\w*|sanction\w*|sanktion\w*)\b/giu],
  ['Technologie', /\b(?:tech(?:nology|nologies|nologie\w*)?|digital\w*|cyber\w*|startups?|smartphones?|electronics?|data cent(?:er|re)s?)\b/giu],
  ['Wissenschaft', /\b(?:science|scientis\w*|wissenschaft\w*|astronom\w*|biolog\w*|genom\w*|physic\w*|physik|chemistr\w*|ecolog\w*|forschung|researchers?|nasa|james webb|telescope\w*|teleskop\w*)\b/giu],
  ['Technik', /\b(?:chips?|semiconduct\w*|halbleiter\w*|hardware|engineer\w*|flugzeug\w*|aerospace|aeronaut\w*|rocket\w*|raket\w*|satellit\w*|sensors?|sensoren|engineering|elektrotechnik|akkus?)\b/giu],
  ['Robotik', /\b(?:robot\w*|humanoid\w*|cobots?|industrial automation|industrieautomation|autonomous robots?)\b/giu],
  ['Software', /\b(?:software|linux|windows|android|ios|kernel|operating system|betriebssystem\w*|open.source|github|javascript|python|developer tools|entwicklerwerkzeug\w*|bug\w*|frameworks?|programmiersprach\w*)\b/giu],
  ['KI-News', /\b(?:ai|artificial intelligence|künstliche intelligenz|ki-modell\w*|large language model\w*|language model\w*|machine learning|chatgpt|openai|deepseek|gemini|llms?|agentic)\b/giu],
  ['Energie & Klima', /\b(?:energy|energie\w*|climate|klima\w*|renewable\w*|solar|wind power|gas supply|gaspreis\w*|strom\w*|nuclear|kernkraft|emissions?)\b/giu],
  ['Gesellschaft', /\b(?:school\w*|schul\w*|universit\w*|migration|refugee\w*|flüchtling\w*|health\w*|gesundheit\w*|hospitals?|krankenhaus|housing|wohnungs\w*|social|sozial\w*)\b/giu],
  ['Sport', /\b(?:football|fußball|soccer|bundesliga|champions league|olympic\w*|olympia|sport\w*)\b/giu],
  ['Kultur', /\b(?:museum\w*|music|musik|theat\w*|opera|kino|cinema|literatur\w*|films?)\b/giu]
];
export const categories = [...rules.map(([name]) => name), 'Weitere'];
const germany = /\b(?:german\w*|deutsch\w*|allemagne|alemania|alemanha|alemães|bundestag|bundesrat|bundesbank|bundeskartellamt|bafin|berli[mn]|munich|münchen|hamburg|stuttgart|düsseldorf|duesseldorf|cologne|köln|frankfurt|leipzig|dresden|wolfsburg|bavari[an]*|baden.württemberg|rhine.land|nordrhein.westfalen|volkswagen|mercedes.benz|bmw|deutsche bank|commerzbank|rheinmetall|thyssenkrupp|lufthansa|siemens|dax|merz)\b|德国|德國|ドイツ/iu;
const portuguese = {
  Finanzen: /\b(?:juros|bolsa|bancos?|orçamento|dólar|inflação)\b/giu,
  Wirtschaft: /\b(?:economia|investimento\w*|indústria|empresas?|comércio)\b/giu,
  Politik: /\b(?:governo|eleições|presidente|congresso|parlamento|prefeitura|senado)\b/giu,
  Wissenschaft: /\b(?:ciência|cientistas?|pesquisa\w*|universidade\w*)\b/giu,
  Technologie: /\b(?:tecnologia\w*|digital\w*)\b/giu,
  Robotik: /\b(?:robótica|robôs?)\b/giu,
  'KI-News': /\b(?:inteligência artificial)\b/giu,
  'Energie & Klima': /\b(?:energia|petróleo|clima|ambiental|emissões)\b/giu,
  Gesellschaft: /\b(?:saúde|educação|sociedade|habitação|escolas?)\b/giu,
  Sport: /\b(?:futebol|esporte\w*|campeonato)\b/giu,
  Kultur: /\b(?:cultura|cinema|música|teatro|literatura)\b/giu
};

export function relevantToGermany(article, source) {
  return Boolean((article.germanSection ?? source.topic) || germany.test(article.title + ' ' + article.excerpt));
}

export function classify(article) {
  const title = article.title || '';
  const excerpt = article.excerpt || '';
  const dedicated = new Set(article.sections || []);
  const score = expression => expression ? [...title.matchAll(expression)].length * 3 + [...excerpt.matchAll(expression)].length : 0;
  const scores = rules.map(([name, pattern]) => [name, score(pattern) +
    (article.sourceId === 'agenciabrasil' ? score(portuguese[name]) : 0) + (dedicated.has(name) ? 5 : 0)])
    .filter(([, score]) => score > 0).sort((a, b) => b[1] - a[1]);
  const tags = scores.filter(([, score]) => score >= 3).map(([name]) => name);
  if (tags.some(name => ['Technik', 'Robotik', 'Software', 'KI-News'].includes(name)) && !tags.includes('Technologie')) tags.push('Technologie');
  const category = scores[0]?.[0] || 'Weitere';
  return { category, tags: [...new Set([category, ...tags])] };
}

export function translationParts(text, max = 1800) {
  const parts = [];
  let remaining = text.trim();
  while (remaining.length > max) {
    const near = remaining.slice(0, max);
    let point = Math.max(near.lastIndexOf('\n'), near.lastIndexOf('. ') + 1);
    if (point < max / 2) point = near.lastIndexOf(' ');
    if (point < max / 2) point = max;
    if (/[\uD800-\uDBFF]/.test(remaining[point - 1])) point--;
    parts.push(remaining.slice(0, point).trim());
    remaining = remaining.slice(point).trimStart();
  }
  if (remaining) parts.push(remaining);
  return parts;
}

