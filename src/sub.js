import { parseCountryList } from './config.js';
import { isIpAddress, shuffleArray, toBase64Utf8, tryDecodeBase64Utf8 } from './utils.js';

export async function resolveDomainA(domain) {
  try {
    const resp = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=A`,
      { headers: { Accept: 'application/dns-json' } }
    );
    if (!resp.ok) return [];
    const data = await resp.json();
    const answers = Array.isArray(data.Answer) ? data.Answer : [];
    return answers.filter((r) => r.type === 1 && r.data).map((r) => r.data.trim());
  } catch (_) {
    return [];
  }
}

export async function resolveConfigEntries(cfg) {
  const defaultPort = cfg.port || 443;
  const limit = Number.isInteger(cfg.limit) ? cfg.limit : 50;
  const shouldShuffle = cfg.shuffle !== false;

  const domains = [];
  const entries = [];
  const globalSeen = new Set();
  let totalResolved = 0;

  // 多选国家模式：按每国上限截取（0 = 不限）
  if (cfg.mode === 'country') {
    const ccList = parseCountryList(cfg.countries);
    if (ccList.length === 0) {
      return { domains, entries, totalResolved };
    }

    const countryTasks = ccList.map(async (cc) => {
      const ccLower = cc.toLowerCase();
      const ccDomains = [];
      if (cfg.source === 'cmliu' || cfg.source === 'both') {
        ccDomains.push(`ProxyIP.${cc}.CMLiussss.net`);
      }
      if (cfg.source === 'fxxk' || cfg.source === 'both') {
        ccDomains.push(`proxyip.${ccLower}.fxxk.dedyn.io`);
      }
      if (ccDomains.length === 0) {
        ccDomains.push(`ProxyIP.${cc}.CMLiussss.net`);
      }

      const ipArrays = await Promise.all(ccDomains.map((d) => resolveDomainA(d)));
      return { cc, ccDomains, ipArrays };
    });

    const resolvedCountries = await Promise.all(countryTasks);

    for (const { cc, ccDomains, ipArrays } of resolvedCountries) {
      for (const d of ccDomains) domains.push(d);

      // 当前国家去重池
      const countryPool = [];
      for (const ips of ipArrays) {
        for (const ip of ips) {
          const key = `${ip}:${defaultPort}`;
          if (globalSeen.has(key)) continue;
          globalSeen.add(key);
          countryPool.push(ip);
        }
      }

      totalResolved += countryPool.length;

      if (countryPool.length === 0) {
        ccDomains.forEach((d, i) => {
          entries.push({
            host: d,
            port: defaultPort,
            label: `${cc}-回退${i + 1}`,
            isFallback: true,
          });
        });
        continue;
      }

      let selected = countryPool;
      if (limit > 0 && selected.length > limit) {
        selected = shouldShuffle ? shuffleArray(selected).slice(0, limit) : selected.slice(0, limit);
      }

      selected.forEach((ip, idx) => {
        entries.push({
          host: ip,
          port: defaultPort,
          label: `${cc}-${idx + 1}`,
          isFallback: false,
        });
      });
    }

    return { domains, entries, totalResolved };
  }

  // 自定义模式：支持每行填域名、域名:端口、IP、IP:端口（可带 #备注）
  if (cfg.mode === 'custom') {
    const rawLines = (cfg.customText || '')
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('#'));

    const parsedTargets = [];
    for (const line of rawLines) {
      const [addrPart, remarkPart] = line.split('#');
      const cleanAddr = (addrPart || '').trim();
      if (!cleanAddr) continue;

      let host = cleanAddr;
      let port = defaultPort;
      const lastColon = cleanAddr.lastIndexOf(':');
      if (lastColon > 0 && !cleanAddr.includes(']')) {
        const maybePort = parseInt(cleanAddr.slice(lastColon + 1), 10);
        if (Number.isInteger(maybePort) && maybePort > 0 && maybePort <= 65535) {
          host = cleanAddr.slice(0, lastColon).trim();
          port = maybePort;
        }
      }
      parsedTargets.push({ host, port, remark: (remarkPart || '').trim() });
    }

    const resolvedList = await Promise.all(
      parsedTargets.map(async (t) => {
        if (isIpAddress(t.host)) {
          return { target: t, ips: [t.host], fallback: false };
        }
        domains.push(t.host);
        const ips = await resolveDomainA(t.host);
        if (ips.length > 0) {
          return { target: t, ips, fallback: false };
        }
        return { target: t, ips: [t.host], fallback: true };
      })
    );

    const customPool = [];
    for (const { target, ips, fallback } of resolvedList) {
      for (const ip of ips) {
        const key = `${ip}:${target.port}`;
        if (globalSeen.has(key)) continue;
        globalSeen.add(key);
        customPool.push({
          host: ip,
          port: target.port,
          remark: target.remark || '自选',
          isFallback: fallback,
        });
      }
    }

    totalResolved = customPool.length;
    let selected = customPool;
    if (limit > 0 && selected.length > limit) {
      selected = shouldShuffle ? shuffleArray(selected).slice(0, limit) : selected.slice(0, limit);
    }

    selected.forEach((item, idx) => {
      entries.push({
        host: item.host,
        port: item.port,
        label: item.isFallback ? `${item.remark}-回退${idx + 1}` : `${item.remark}-${idx + 1}`,
        isFallback: item.isFallback,
      });
    });

    return { domains, entries, totalResolved };
  }

  return { domains, entries, totalResolved };
}

export async function rewriteEdgeTunnelSub(rawText, cfg, b64Param) {
  let content = (rawText || '').replace(/^\uFEFF/, '').trim();
  let wasBase64 = false;

  if (!/^(vless|trojan):\/\//im.test(content)) {
    const decoded = tryDecodeBase64Utf8(content);
    if (decoded && /^(vless|trojan):\/\//im.test(decoded)) {
      content = decoded;
      wasBase64 = true;
    } else {
      return null;
    }
  }

  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^(vless|trojan):\/\//i.test(l));

  if (lines.length === 0) return null;

  const templateUri = lines.find((l) => /security=tls/i.test(l)) || lines[0];
  const resolved = await resolveConfigEntries(cfg);
  if (resolved.entries.length === 0) return null;

  const cloneOpts = {
    setProxyIp: cfg.setProxyIp !== false,
    sameEntryExit: cfg.sameEntryExit !== false,
    entryHost: cfg.entryHost || '',
  };
  const newNodes = [];
  for (const entry of resolved.entries) {
    const cloned = cloneNodeFromTemplate(templateUri, entry, cloneOpts);
    if (cloned) newNodes.push(cloned);
  }
  if (newNodes.length === 0) return null;

  const plainOutput = newNodes.join('\n');
  if (b64Param === '0') return plainOutput;
  if (b64Param === '1' || wasBase64) return toBase64Utf8(plainOutput);
  return plainOutput;
}

function parseCustomEntry(rawEntry, fallbackHost, fallbackPort) {
  const clean = String(rawEntry || '').trim();
  if (!clean) {
    return { host: fallbackHost, port: fallbackPort };
  }
  if (clean.startsWith('[')) {
    const closeIdx = clean.indexOf(']');
    if (closeIdx > 0) {
      const host = clean.slice(1, closeIdx);
      const rest = clean.slice(closeIdx + 1);
      if (rest.startsWith(':')) {
        const p = parseInt(rest.slice(1), 10);
        if (Number.isInteger(p) && p > 0 && p <= 65535) return { host, port: p };
      }
      return { host, port: fallbackPort };
    }
  }
  const lastColon = clean.lastIndexOf(':');
  if (lastColon > 0 && clean.indexOf(':') === lastColon) {
    const maybePort = parseInt(clean.slice(lastColon + 1), 10);
    if (Number.isInteger(maybePort) && maybePort > 0 && maybePort <= 65535) {
      return { host: clean.slice(0, lastColon).trim(), port: maybePort };
    }
  }
  return { host: clean, port: fallbackPort };
}

function cloneNodeFromTemplate(templateUri, entry, opts) {
  const match = templateUri.match(/^(vless|trojan):\/\/(.*)$/i);
  if (!match) return null;

  const scheme = match[1].toLowerCase();
  let u;
  try {
    u = new URL('http://' + match[2]);
  } catch (_) {
    return null;
  }

  const sameEntryExit = typeof opts === 'object' ? opts.sameEntryExit !== false : true;
  const setProxyIp = typeof opts === 'object' ? opts.setProxyIp !== false : Boolean(opts);
  const customEntryHost = typeof opts === 'object' ? (opts.entryHost || '') : '';

  const origHost = u.hostname;
  const origPort = parseInt(u.port, 10) || entry.port || 443;
  const tlsPorts = new Set([443, 2053, 2083, 2087, 2096, 8443]);

  if (!u.searchParams.get('host') && origHost && !isIpAddress(origHost)) {
    u.searchParams.set('host', origHost);
  }

  // 决定客户端直连的入口地址与端口
  let connectHost = entry.host;
  let connectPort = entry.port;
  if (!sameEntryExit) {
    const parsedEntry = parseCustomEntry(customEntryHost, origHost || entry.host, origPort);
    connectHost = parsedEntry.host;
    connectPort = parsedEntry.port;
  }

  const curSecurity = (u.searchParams.get('security') || '').toLowerCase();
  if (tlsPorts.has(connectPort) && curSecurity !== 'tls' && curSecurity !== 'reality') {
    u.searchParams.set('security', 'tls');
  }
  if ((u.searchParams.get('security') || '').toLowerCase() === 'tls' && !u.searchParams.get('sni')) {
    const fallbackSni = u.searchParams.get('host') || (!isIpAddress(origHost) ? origHost : '');
    if (fallbackSni) u.searchParams.set('sni', fallbackSni);
  }

  // 当取消「出入口 IP 一致」时，必须强制写入 path proxyip，否则反代国家不会生效
  if (setProxyIp || !sameEntryExit) {
    let rawPath = u.searchParams.get('path') || '/';
    if (!rawPath.startsWith('/')) rawPath = '/' + rawPath;
    try {
      const pathUrl = new URL(rawPath, 'http://dummy.local');
      if (/^\/proxyip=/i.test(pathUrl.pathname)) {
        pathUrl.pathname = '/';
      }
      pathUrl.searchParams.set('proxyip', `${entry.host}:${entry.port}`);
      const cleanSearch = pathUrl.search.replace(/%3A/gi, ':');
      u.searchParams.set('path', pathUrl.pathname + cleanSearch);
    } catch (_) {
      u.searchParams.set('path', `/?proxyip=${entry.host}:${entry.port}`);
    }
  }

  const auth = u.password ? `${u.username}:${u.password}` : u.username;
  const hostStr =
    connectHost.includes(':') && !connectHost.startsWith('[')
      ? `[${connectHost}]`
      : connectHost;
  const query = u.searchParams.toString().replace(/\+/g, '%20');
  const remark = sameEntryExit
    ? `${entry.label} | ${entry.host}`
    : `${entry.label} | 优选→${entry.host}`;

  return `${scheme}://${auth}@${hostStr}:${connectPort}?${query}#${encodeURIComponent(remark)}`;
}

// ==========================================
// BPB JSON 识别与转换逻辑
// ==========================================

export function tryParseBpbJsonArray(text) {
  const trimmed = (text || '').replace(/^\uFEFF/, '').trim();
  if (!trimmed.startsWith('[')) return null;

  try {
    const parsed = JSON.parse(trimmed);
    if (
      Array.isArray(parsed) &&
      parsed.some((item) => item && Array.isArray(item.outbounds) && item.outbounds.length > 0)
    ) {
      return parsed;
    }
  } catch (_) {
    // 非 JSON 数组
  }
  return null;
}

export function convertParsedBpbNodes(nodes) {
  const validNodes = [];
  for (const node of nodes) {
    if (!node.remarks) continue;
    const converted = convertSingleNode(node);
    if (converted) validNodes.push(converted);
  }
  if (validNodes.length === 0) {
    throw new Error('没有找到有效的 VLESS 或 Trojan 节点');
  }
  return validNodes.join('\n');
}

function convertSingleNode(node) {
  try {
    if (!node.outbounds || !Array.isArray(node.outbounds) || node.outbounds.length === 0) {
      return null;
    }
    const outbound = node.outbounds[0];
    const remarks = encodeURIComponent(node.remarks || '');
    if (outbound.protocol === 'vless') {
      const vnext = outbound.settings.vnext[0];
      return `vless://${vnext.users[0].id}@${vnext.address}:${vnext.port}?${buildStreamParams(outbound.streamSettings).join('&')}#${remarks}`;
    }
    if (outbound.protocol === 'trojan') {
      const server = outbound.settings.servers[0];
      const address = server.address.replace(/^\[|\]$/g, '');
      return `trojan://${server.password}@${address}:${server.port}?${buildStreamParams(outbound.streamSettings).join('&')}#${remarks}`;
    }
    return null;
  } catch (_) {
    return null;
  }
}

function buildStreamParams(streamSettings) {
  const params = [];
  if (!streamSettings) return params;
  if (streamSettings.network) params.push(`type=${streamSettings.network}`);
  if (streamSettings.security) params.push(`security=${streamSettings.security}`);
  if (streamSettings.tlsSettings && streamSettings.tlsSettings.serverName) {
    params.push(`sni=${streamSettings.tlsSettings.serverName}`);
  }
  if (streamSettings.wsSettings && streamSettings.wsSettings.path) {
    params.push(`path=${encodeURIComponent(streamSettings.wsSettings.path)}`);
  }
  if (streamSettings.wsSettings && streamSettings.wsSettings.host) {
    params.push(`host=${streamSettings.wsSettings.host}`);
  }
  return params;
}
