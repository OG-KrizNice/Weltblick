export const internationalSources = [
  {
    id: 'bbc', name: 'BBC', country: 'Vereinigtes Königreich', host: 'bbc.com', articleHosts: ['bbc.co.uk'],
    profile: 'Internationaler öffentlich-rechtlicher Rundfunk mit breiten Nachrichten- und Sportressorts.',
    channels: [
      ['https://feeds.bbci.co.uk/news/world/rss.xml', ''],
      ['https://feeds.bbci.co.uk/news/business/rss.xml', 'Wirtschaft'],
      ['https://feeds.bbci.co.uk/sport/rss.xml', 'Sport'],
      ['https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml', 'Kultur']
    ]
  },
  { id: 'aljazeera', name: 'Al Jazeera English', country: 'Katar', host: 'aljazeera.com',
    profile: 'Internationales Medium mit starker Nahost-Berichterstattung.', channels: [['https://www.aljazeera.com/xml/rss/all.xml', '']] },
  { id: 'cna', name: 'CNA', country: 'Singapur', host: 'channelnewsasia.com',
    profile: 'Asiatische Perspektive auf Politik, Gesellschaft und Wirtschaft.',
    channels: [['https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=6511', ''],
      ['https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=6936', 'Wirtschaft']] },
  { id: 'africanews', name: 'Africanews', country: 'Frankreich', host: 'africanews.com', upgradeArticleHttps: true,
    profile: 'Panafrikanische Redaktion mit Sitz in Lyon und Schwerpunkt Subsahara-Afrika.',
    channels: [['https://www.africanews.com/feed/rss', '']] },
  { id: 'agenciabrasil', name: 'Agência Brasil', country: 'Brasilien', host: 'agenciabrasil.ebc.com.br', language: 'Portugiesisch',
    profile: 'Öffentliche Nachrichtenagentur mit brasilianischer und lateinamerikanischer Perspektive.',
    channels: [['https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml', '']] },
  { id: 'carbonbrief', name: 'Carbon Brief', country: 'Vereinigtes Königreich', host: 'carbonbrief.org',
    profile: 'Fachredaktion für Klimawissenschaft, internationale Klimapolitik und Energie.',
    channels: [['https://www.carbonbrief.org/feed', 'Energie & Klima']] },
  { id: 'sciencedaily', name: 'ScienceDaily', country: 'USA', host: 'sciencedaily.com',
    profile: 'Wissenschaftsnachrichten, häufig auf Basis von Mitteilungen der Forschungsinstitutionen.',
    channels: [['https://www.sciencedaily.com/rss/top/science.xml', 'Wissenschaft']] },
  { id: 'nasa', name: 'NASA', country: 'USA', host: 'nasa.gov',
    profile: 'Primärquelle der US-Raumfahrtbehörde für Forschung und Missionen.',
    channels: [['https://www.nasa.gov/news-release/feed/', 'Wissenschaft']] },
  { id: 'arstechnica', name: 'Ars Technica', country: 'USA', host: 'arstechnica.com',
    profile: 'Technische Fachredaktion für Software, Hardware, IT-Sicherheit und Wissenschaft.',
    channels: [['https://feeds.arstechnica.com/arstechnica/index', 'Technologie']] },
  { id: 'ieee', name: 'IEEE Spectrum', country: 'USA', host: 'spectrum.ieee.org',
    profile: 'Fachmagazin des Ingenieurverbands IEEE für Technik und angewandte Forschung.',
    channels: [['https://spectrum.ieee.org/feeds/feed.rss', 'Technik']] },
  { id: 'robotreport', name: 'The Robot Report', country: 'USA', host: 'therobotreport.com',
    profile: 'Fachredaktion für Industrie-, Service- und humanoide Robotik.',
    channels: [['https://www.therobotreport.com/feed/', 'Robotik']] },
  { id: 'techcrunch', name: 'TechCrunch', country: 'USA', host: 'techcrunch.com',
    profile: 'Technologie, Start-ups und KI-Produkte.',
    channels: [['https://techcrunch.com/feed/', 'Technologie'], ['https://techcrunch.com/category/artificial-intelligence/feed/', 'KI-News']] },
  { id: 'github', name: 'GitHub Blog', country: 'USA', host: 'github.blog', articleHosts: ['blog.github.com'],
    profile: 'Herstellerblog zu Softwareentwicklung, Open Source und Entwicklerwerkzeugen.',
    channels: [['https://blog.github.com/feed/', 'Software']] },
  { id: 'espn', name: 'ESPN', country: 'USA', host: 'espn.com',
    profile: 'Großes US-Sportmedium mit internationaler Sportberichterstattung.',
    channels: [['https://www.espn.com/espn/rss/news', 'Sport']] }
];

export const guardianSections = [
  ['https://www.theguardian.com/world/rss', ''],
  ['https://www.theguardian.com/business/banking/rss', 'Finanzen'],
  ['https://www.theguardian.com/uk/environment/rss', 'Energie & Klima'],
  ['https://www.theguardian.com/society/rss', 'Gesellschaft'],
  ['https://www.theguardian.com/uk/culture/rss', 'Kultur']
];
