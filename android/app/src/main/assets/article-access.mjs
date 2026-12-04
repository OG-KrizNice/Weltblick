const locked = value => /^(?:false|0|locked|premium|paid|subscriber(?:-only)?|subscription|metered|paywall)$/i.test(String(value).trim());
const gates = [
  '[data-paywall="true"]', '[data-testid="paywall"]', '[data-testid="article-paywall"]',
  '[data-testid="regwall"]', '#paywall', '#regwall', '[data-testid="paywall-screen"]'
].join(',');
const articleBodies = {
  africanews: '.article__content, .article__body',
  agenciabrasil: '.conteudo-noticia',
  aljazeera: '.wysiwyg--all-content, .article-p-wrapper',
  espn: '.article-body',
  github: 'main .markdown-body, .entry-content',
  ieee: '.body-description',
  nasa: '.usa-article-content .entry-content',
  sciencedaily: '#story_text #text',
  techcrunch: '.entry-content.wp-block-post-content'
};

function restricted(value) {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(restricted);
  if (value.isAccessibleForFree != null && locked(value.isAccessibleForFree)) return true;
  return ['@graph', 'mainEntity', 'hasPart'].some(key => restricted(value[key]));
}

export function inspectArticle(html, status = 200, sourceId) {
  if ([401, 402].includes(status)) return { kind: 'locked' };
  if (status !== 200 || !html) return { kind: 'unknown' };
  const document = new DOMParser().parseFromString(html, 'text/html');
  for (const meta of document.querySelectorAll('meta[property], meta[name]')) {
    const name = (meta.getAttribute('property') || meta.getAttribute('name')).toLowerCase();
    const value = meta.content.trim();
    if (/^(article:content_tier|article:access|content-access|access)$/.test(name) && locked(value)) return { kind: 'locked' };
    if (/^(paywall|article:paywall|subscription_required)$/.test(name) && /^(true|yes|1)$/i.test(value)) return { kind: 'locked' };
  }
  for (const block of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      if (restricted(JSON.parse(block.textContent))) return { kind: 'locked' };
    } catch { /* Andere Metadaten und der sichtbare Text bleiben prüfbar. */ }
  }
  const content = (articleBodies[sourceId] && document.querySelector(articleBodies[sourceId])) ||
    document.querySelector('[itemprop="articleBody"], [data-testid="article-body"], [data-component="article-body"]') ||
    document.querySelector('main article') || document.querySelector('article');
  if (document.querySelector(gates)) return { kind: 'locked' };
  if (!content || content.closest('[hidden], [aria-hidden=true], [inert], template') ||
      /display\s*:\s*none|visibility\s*:\s*hidden/i.test(content.getAttribute('style') || '')) return { kind: 'unknown' };
  for (const node of content.querySelectorAll('aside, [hidden], [aria-hidden=true], nav, footer, script, style, form, template, [inert], noscript, [role=dialog], [data-nosnippet]')) node.remove();
  for (const node of content.querySelectorAll('[style]')) {
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(node.getAttribute('style'))) node.remove();
  }
  const paragraphs = [...content.querySelectorAll('p')].map(node => node.textContent.trim()).filter(line => line.length > 35);
  const boundary = paragraphs.slice(-4).join(' ');
  if (/^(?:subscribe|sign in) to (?:continue|read)|(?:to continue reading|to read the full article),? (?:please )?(?:subscribe|sign in|log in)|(?:this (?:article|story) is (?:only )?for subscribers)|(?:weiterlesen mit abo|um weiterzulesen,? (?:melde|abonnier)|dieser artikel ist (?:nur )?für abonnent)/i.test(boundary) ||
      paragraphs.some(line => /^(?:subscribe|sign in|log in) to (?:continue reading|read the full article)|^continue reading (?:with|by)|^jetzt abonnieren und weiterlesen/i.test(line))) return { kind: 'locked' };
  const body = paragraphs.join('\n\n');
  if (paragraphs.length < 2 || body.length < 350) return { kind: 'unknown' };
  const image = document.querySelector('meta[property="og:image:secure_url"], meta[property="og:image"]')?.content?.trim();
  return { kind: 'free', body, image: image?.startsWith('https://') ? image : undefined };
}
