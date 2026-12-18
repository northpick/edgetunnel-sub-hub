import { CN_NAME_TO_CC, IATA_TO_CC, KNOWN_CC_SET } from './config.js';
import { tryParseBpbJsonArray } from './sub.js';
import { tryDecodeBase64Utf8 } from './utils.js';

export async function detectUpstreamCountries(subUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const resp = await fetch(subUrl.trim(), {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'v2rayN/6.0' },
    });
    if (!resp.ok) {
      return { countries: [], label: 'UNKNOWN', kind: 'error' };
    }

    const rawText = await resp.text();
    if (tryParseBpbJsonArray(rawText)) {
      return { countries: [], label: 'UNKNOWN', kind: 'bpb' };
    }

    let content = (rawText || '').replace(/^\uFEFF/, '').trim();
    if (!/^(vless|trojan):\/\//im.test(content)) {
      const decoded = tryDecodeBase64Utf8(content);
      if (decoded && /^(vless|trojan):\/\//im.test(decoded)) {
        content = decoded;
      } else {
        return { countries: [], label: 'UNKNOWN', kind: 'unknown' };
      }
    }

    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^(vless|trojan):\/\//i.test(l))
      .slice(0, 60);

    if (lines.length === 0) {
      return { countries: [], label: 'UNKNOWN', kind: 'unknown' };
    }

    const found = new Set();
    for (const line of lines) {
      extractCountriesFromNodeUri(line, found);
    }

    const list = Array.from(found);
    return {
      countries: list,
      label: list.length > 0 ? list.join(',') : 'UNKNOWN',
      kind: 'edgetunnel',
    };
  } catch (_) {
    return { countries: [], label: 'UNKNOWN', kind: 'error' };
  } finally {
    clearTimeout(timer);
  }
}

function extractCountriesFromNodeUri(uri, foundSet) {
  const match = uri.match(/^(vless|trojan):\/\/(.*)$/i);
  if (!match) return;

  let u;
  try {
    u = new URL('http://' + match[2]);
  } catch (_) {
    return;
  }

  const rawPath = u.searchParams.get('path') || '';
  const pathDomainMatch = rawPath.match(
    /proxyip[=.][^&/?#\s]*?\.([a-z]{2})\.(?:cmliussss\.net|fxxk\.dedyn\.io)/i
  );
  if (pathDomainMatch) {
    foundSet.add(pathDomainMatch[1].toUpperCase());
  }

  const hostDomainMatch = u.hostname.match(/^proxyip\.([a-z]{2})\./i);
  if (hostDomainMatch) {
    foundSet.add(hostDomainMatch[1].toUpperCase());
  }

  let remark = '';
  try {
    remark = decodeURIComponent((u.hash || '').replace(/^#/, ''));
  } catch (_) {
    remark = (u.hash || '').replace(/^#/, '');
  }
  if (!remark) return;

  const cps = Array.from(remark).map((ch) => ch.codePointAt(0));
  for (let i = 0; i < cps.length - 1; i++) {
    if (
      cps[i] >= 0x1f1e6 && cps[i] <= 0x1f1ff &&
      cps[i + 1] >= 0x1f1e6 && cps[i + 1] <= 0x1f1ff
    ) {
      const cc =
        String.fromCharCode(65 + (cps[i] - 0x1f1e6)) +
        String.fromCharCode(65 + (cps[i + 1] - 0x1f1e6));
      if (cc !== 'CN') foundSet.add(cc);
      i++;
    }
  }

  for (const [kw, cc] of CN_NAME_TO_CC) {
    if (remark.includes(kw)) foundSet.add(cc);
  }

  const upperRemark = remark.toUpperCase();
  const iataMatches = upperRemark.match(/(?:^|[^A-Z])([A-Z]{3})(?=$|[^A-Z])/g) || [];
  for (const m of iataMatches) {
    const code3 = m.replace(/[^A-Z]/g, '');
    if (IATA_TO_CC[code3]) foundSet.add(IATA_TO_CC[code3]);
  }

  const ccMatches = upperRemark.match(/(?:^|[^A-Z])([A-Z]{2})(?=$|[^A-Z])/g) || [];
  for (const m of ccMatches) {
    const code2 = m.replace(/[^A-Z]/g, '');
    if (KNOWN_CC_SET.has(code2)) {
      foundSet.add(code2 === 'UK' ? 'GB' : code2);
    }
  }
}
