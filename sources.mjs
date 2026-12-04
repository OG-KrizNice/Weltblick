export const sources = [
  {
    id: 'guardian', name: 'The Guardian', country: 'Vereinigtes Königreich', language: 'Englisch',
    host: 'theguardian.com', topic: true, feed: 'https://www.theguardian.com/world/germany/rss',
    funding: 'Privat finanziert · Scott Trust',
    review: 'Guardian Media Group gehört dem Scott Trust. Die veröffentlichten Abschlüsse beschreiben Einnahmen unter anderem aus Leserschaft und Werbung. Das Mandat des Trusts schützt die redaktionelle Eigenständigkeit.',
    refs: ['https://www.theguardian.com/gnm-press-office/2026/sep/10/guardian-media-group-publishes-202526-statutory-accounts', 'https://www.theguardian.com/info/2025/sep/11/the-scott-trust-corporate-governance-and-financial-reports']
  },
  {
    id: 'france24', name: 'France 24', country: 'Frankreich', language: 'Englisch',
    host: 'france24.com', feed: 'https://www.france24.com/en/europe/rss',
    funding: 'Öffentlich finanziert · französischer Staat als Eigentümer',
    review: 'Teil des öffentlichen Konzerns France Médias Monde. Finanzierung überwiegend aus französischen Steuermitteln. Der Konzern dokumentiert seine redaktionellen Sicherungen und projektbezogene Zusatzfinanzierung. Die öffentlichen Unterlagen weisen keinen konkreten deutschen staatlichen Zuschuss für France 24 aus.',
    refs: ['https://www.francemediasmonde.com/en/the-group/financing/', 'https://www.francemediasmonde.com/en/the-group/independence/', 'https://www.francemediasmonde.com/nos-medias/france-24/']
  },
  {
    id: 'cbc', name: 'CBC News', country: 'Kanada', language: 'Englisch',
    host: 'cbc.ca', feed: 'https://www.cbc.ca/webfeed/rss/rss-world',
    funding: 'Öffentlich finanziert · Kanada',
    review: 'CBC/Radio-Canada ist Kanadas nationaler öffentlich-rechtlicher Rundfunk. Die Berichte dokumentieren kanadische Parlamentsmittel und eigene Erlöse. Die journalistischen Standards regeln redaktionelle Eigenständigkeit.',
    refs: ['https://cbc.radio-canada.ca/en/impact-and-accountability/finance/annual-reports', 'https://cbc.radio-canada.ca/en/vision/strategy/corporate-plan', 'https://cbc.radio-canada.ca/en/vision/governance/journalistic-standards-and-practices/conflict-of-interest']
  }
].map(source => ({ ...source, checked: '2026-12-04' }));
