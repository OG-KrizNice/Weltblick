export const germanSources = [
  ['tagesschau','tagesschau','tagesschau.de','','https://www.tagesschau.de/xml/rss2','https://www.tagesschau.de/inland/regional/index~rss2.xml'],
  ['dlf','Deutschlandfunk','deutschlandfunk.de','','https://www.deutschlandfunk.de/nachrichten-100.rss'],
  ['mdr','MDR Nachrichten','mdr.de','Mitteldeutschland','https://www.mdr.de/nachrichten/index~rss2.xml'],
  ['hessen','hessenschau','hessenschau.de','Hessen','https://www.hessenschau.de/index.rss'],
  ['rbb','rbb24','rbb24.de','Berlin/Brandenburg','https://www.rbb24.de/index.xml/feed=rss.xml'],
  ['ndr','NDR','ndr.de','Niedersachsen','https://www.ndr.de/nachrichten/niedersachsen/index~rss2.xml'],
  ['ntv','n-tv','n-tv.de','','https://www.n-tv.de/rss'],
  ['spiegel','Der Spiegel','spiegel.de','','https://www.spiegel.de/schlagzeilen/index.rss'],
  ['taz','taz','taz.de','','https://taz.de/!p4608;rss/'],
  ['golem','Golem','golem.de','','https://rss.golem.de/rss.php?feed=RSS2.0'],
  ['merkur','Münchner Merkur','merkur.de','Bayern','https://www.merkur.de/rssfeed.rdf'],
  ['ruhr24','Ruhr24','ruhr24.de','Nordrhein-Westfalen','https://www.ruhr24.de/rssfeed.rdf']
].map(([id,name,host,region,...feeds]) => ({
  id:'de-'+id,name,host,region,channels:feeds.map(url=>[url,id==='golem'?'Technik':'']),
  country:'Deutschland',language:'Deutsch',collection:'domestic'
}));

const states = {
  badenwuerttemberg:'Baden-Württemberg',bayern:'Bayern',berlin:'Berlin',brandenburg:'Brandenburg',
  bremen:'Bremen',hamburg:'Hamburg',hessen:'Hessen',mecklenburgvorpommern:'Mecklenburg-Vorpommern',
  niedersachsen:'Niedersachsen',nordrheinwestfalen:'Nordrhein-Westfalen',rheinlandpfalz:'Rheinland-Pfalz',
  saarland:'Saarland',sachsen:'Sachsen',sachsenanhalt:'Sachsen-Anhalt',schleswigholstein:'Schleswig-Holstein',thueringen:'Thüringen'
};
export function articleRegion(article, source) {
  const section = new URL(article.url).pathname.match(/\/(?:regional|nachrichten)\/([a-z-]+)\//i)?.[1];
  return states[section?.replace(/-/g,'')] || source.region || 'Überregional';
}
export async function germanCatalog() {
  const response = await fetch('/dequelle.txt');
  if (!response.ok) throw Error('Quellenverzeichnis konnte nicht geladen werden.');
  return (await response.text()).trim().split(/\r?\n/).slice(1).flatMap(line => {
    const [name,url,category] = line.split(';').map(value=>value.trim());
    if (!name || !category || !/^https:\/\//.test(url || '')) return [];
    return [{name,url,category}];
  });
}
