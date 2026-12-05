const URL_SCHEME_REGEX = /\bhttps?:\/\/([^\s<>"')]+)/gi;
const BARE_DOMAIN_REGEX =
  /\b([a-z0-9\u00a1-\uffff-]{1,63}(?:\.[a-z0-9\u00a1-\uffff-]{1,63})+)(?::\d{1,5})?(\/[^\s<>"')]*)?/gi;

const KNOWN_TLDS = new Set([
  'com',
  'net',
  'org',
  'edu',
  'gov',
  'np',
  'xyz',
  'top',
  'click',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'vip',
  'buzz',
  'info',
  'io',
  'co',
  'ly',
  'me',
  'in',
  'app',
  'site',
  'online',
  'live',
  'club',
  'icu',
  'work',
  'link',
  'win',
  'loan',
]);

export function defangUrl(rawUrl: string): string {
  let out = rawUrl.trim();
  out = out.replace(/^https:\/\//i, 'hxxps://');
  out = out.replace(/^http:\/\//i, 'hxxp://');

  const schemeIdx = out.indexOf('://');
  if (schemeIdx !== -1) {
    const prefix = out.slice(0, schemeIdx + 3);
    const rest = out.slice(schemeIdx + 3);
    const slashIdx = rest.search(/[/?#]/);
    const authority = slashIdx === -1 ? rest : rest.slice(0, slashIdx);
    const pathPart = slashIdx === -1 ? '' : rest.slice(slashIdx);
    return prefix + authority.replace(/\./g, '[.]') + pathPart;
  }

  const slashIdx = out.search(/[/?#]/);
  const authority = slashIdx === -1 ? out : out.slice(0, slashIdx);
  const pathPart = slashIdx === -1 ? '' : out.slice(slashIdx);
  return authority.replace(/\./g, '[.]') + pathPart;
}

export function defangText(text: string): string {
  if (!text) return '';

  let result = text.replace(URL_SCHEME_REGEX, (match) => defangUrl(match));

  result = result.replace(BARE_DOMAIN_REGEX, (full, host: string) => {
    // Skip already defanged tokens or decimal numbers like 1.50 or Rs. 25
    if (host.includes('[.]') || /^\d+(?:\.\d+)+$/.test(host)) {
      return full;
    }
    const parts = host.toLowerCase().split('.');
    const tld = parts[parts.length - 1];
    if (!KNOWN_TLDS.has(tld)) {
      return full;
    }
    return defangUrl(full);
  });

  return result;
}
