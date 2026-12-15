// ==========================================
// 兜底配置：如果你暂时不想用 KV，可以直接在这里配置多用户
// 格式 -> "自定义路径标识": "原始订阅链接（支持 BPB JSON 或 EdgeTunnel 等任意订阅）"
// ==========================================
const STATIC_USERS = {
  // "beishi_secret": "https://example.com/your-bpb-json-sub",
  // "catandfish": "https://catandfish.pages.dev/sub?token=你的token",
};

// KV 内部保留前缀（不会出现在订阅列表里）
const CFG_PREFIX = '__cfg__:';
const PASS_KEY = '__ADMIN_PASS__';

// 常用国家预设（可在 /manager 中多选或自定义任意两位国家代码）
const PRESET_COUNTRIES = [
  { code: 'JP', name: '日本' },
  { code: 'US', name: '美国' },
  { code: 'SG', name: '新加坡' },
  { code: 'HK', name: '香港' },
  { code: 'KR', name: '韩国' },
  { code: 'TW', name: '台湾' },
  { code: 'CH', name: '瑞士' },
  { code: 'GB', name: '英国' },
  { code: 'DE', name: '德国' },
  { code: 'NL', name: '荷兰' },
  { code: 'LV', name: '拉脱维亚' },
];

// 用于从上游订阅自动识别国家代码的辅助映射
const CN_NAME_TO_CC = [
  ['日本', 'JP'], ['东京', 'JP'], ['大阪', 'JP'],
  ['美国', 'US'], ['洛杉矶', 'US'], ['圣何塞', 'US'], ['西雅图', 'US'], ['纽约', 'US'], ['达拉斯', 'US'], ['芝加哥', 'US'],
  ['新加坡', 'SG'], ['狮城', 'SG'],
  ['香港', 'HK'],
  ['韩国', 'KR'], ['首尔', 'KR'],
  ['台湾', 'TW'], ['台北', 'TW'],
  ['瑞士', 'CH'], ['苏黎世', 'CH'],
  ['英国', 'GB'], ['伦敦', 'GB'],
  ['德国', 'DE'], ['法兰克福', 'DE'],
  ['荷兰', 'NL'], ['阿姆斯特丹', 'NL'],
  ['拉脱维亚', 'LV'],
  ['加拿大', 'CA'], ['法国', 'FR'], ['澳大利亚', 'AU'], ['澳洲', 'AU'],
  ['土耳其', 'TR'], ['印度', 'IN'], ['马来西亚', 'MY'], ['泰国', 'TH'],
  ['越南', 'VN'], ['菲律宾', 'PH'], ['俄罗斯', 'RU'], ['意大利', 'IT'],
  ['西班牙', 'ES'], ['瑞典', 'SE'], ['芬兰', 'FI'], ['波兰', 'PL'],
  ['巴西', 'BR'], ['阿根廷', 'AR'], ['爱尔兰', 'IE'], ['卢森堡', 'LU'],
];

const IATA_TO_CC = {
  NRT: 'JP', KIX: 'JP', HND: 'JP',
  LAX: 'US', SJC: 'US', SEA: 'US', IAD: 'US', ORD: 'US', DFW: 'US', EWR: 'US', MIA: 'US', ATL: 'US', DEN: 'US', PHX: 'US',
  SIN: 'SG', HKG: 'HK', ICN: 'KR', TPE: 'TW', KHH: 'TW',
  LHR: 'GB', MAN: 'GB', FRA: 'DE', MUC: 'DE', AMS: 'NL', ZRH: 'CH',
  CDG: 'FR', MRS: 'FR', YYZ: 'CA', YVR: 'CA', SYD: 'AU', MEL: 'AU',
  RIX: 'LV', IST: 'TR', BOM: 'IN', MAA: 'IN', KUL: 'MY', BKK: 'TH', SGN: 'VN', MNL: 'PH',
};

const KNOWN_CC_SET = new Set([
  'JP', 'US', 'SG', 'HK', 'KR', 'TW', 'CH', 'GB', 'UK', 'DE', 'NL', 'LV',
  'CA', 'FR', 'AU', 'TR', 'IN', 'MY', 'TH', 'VN', 'PH', 'RU', 'IT', 'ES',
  'SE', 'FI', 'PL', 'BR', 'AR', 'MX', 'AE', 'ZA', 'IE', 'AT', 'BE', 'NO',
  'DK', 'CZ', 'RO', 'UA', 'BG', 'LU', 'PT', 'GR', 'IL', 'NZ',
]);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 1. 原主页面
    if (url.pathname === '/') {
      return new Response(HTML_CONTENT, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    // 2. EdgeTunnel 国家管理面板 (/manager)
    if (url.pathname === '/manager' || url.pathname === '/manager/') {
      return new Response(MANAGER_HTML, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    // 3. 处理 CORS 预检请求
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        },
      });
    }

    // 4. 管理面板后端 API (/api/*)
    if (url.pathname.startsWith('/api/')) {
      return handleManagerApi(request, env, url);
    }

    // 5. 按标识输出优选 IP 纯文本 (/ips/你的标识，支持 ?cc=US,JP 临时覆盖)
    if (url.pathname.startsWith('/ips/')) {
      const token = decodeURIComponent(url.pathname.slice(5)).trim();
      if (!token) return new Response('Missing token', { status: 400 });

      const cfg = await getTokenConfig(env, token, url.searchParams.get('cc'));
      if (!cfg || cfg.mode === 'off') {
        return new Response('# 当前标识未开启国家切换，请在 /manager 中设置', {
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }

      const resolved = await resolveConfigEntries(cfg);
      const lines = resolved.entries.map((e) => `${e.host}:${e.port}#${e.label}`);
      return new Response(lines.join('\n'), {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    // 6. 原代理订阅请求（供首页解决 CORS 问题）
    if (url.pathname === '/proxy') {
      const targetUrl = url.searchParams.get('url');
      if (!targetUrl) {
        return new Response('Missing URL parameter', { status: 400 });
      }

      try {
        const response = await fetch(targetUrl, {
          headers: {
            'User-Agent': request.headers.get('User-Agent') || 'v2rayN/6.0',
          },
        });
        const data = await response.text();

        return new Response(data, {
          status: response.status,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Content-Type': response.headers.get('Content-Type') || 'text/plain; charset=utf-8',
          },
        });
      } catch (error) {
        return new Response(`Proxy error: ${error.message}`, { status: 500 });
      }
    }

    // 7. 统一订阅入口：/sub/你的自定义标识
    // - BPB JSON 数组：保持原转换逻辑，不受国家配置影响
    // - EdgeTunnel 订阅：若在 /manager 中配置了一个或多个国家，自动解析全部 IP 并合并重写
    // - 支持 URL 参数：?pass=1 强制原样转发；?cc=US,JP 临时多国覆盖；?b64=1 / ?b64=0 控制 Base64
    if (url.pathname.startsWith('/sub/')) {
      const token = decodeURIComponent(url.pathname.slice(5)).trim();
      if (!token || token.startsWith('__')) {
        return new Response('Missing or invalid subscription token', { status: 400 });
      }

      let targetUrl = null;
      if (env.SUB_KV) {
        targetUrl = await env.SUB_KV.get(token);
      }
      if (!targetUrl && STATIC_USERS[token]) {
        targetUrl = STATIC_USERS[token];
      }

      if (!targetUrl) {
        return new Response('Subscription not found', { status: 404 });
      }

      try {
        const upstreamRes = await fetch(targetUrl.trim(), {
          redirect: 'follow',
          headers: {
            'User-Agent': request.headers.get('User-Agent') || 'v2rayN/6.0',
          },
        });

        if (!upstreamRes.ok) {
          return new Response(`Upstream error: HTTP ${upstreamRes.status}`, { status: 502 });
        }

        const rawText = await upstreamRes.text();

        const respHeaders = new Headers({
          'Cache-Control': 'no-store',
        });

        const passThroughHeaders = [
          'subscription-userinfo',
          'profile-update-interval',
          'content-disposition',
          'profile-title',
          'profile-web-page-url',
        ];
        for (const h of passThroughHeaders) {
          const val = upstreamRes.headers.get(h);
          if (val) respHeaders.set(h, val);
        }

        const forcePass = url.searchParams.get('pass') === '1';

        // 7.1 BPB JSON 数组兼容逻辑（保持原样）
        const bpbNodes = forcePass ? null : tryParseBpbJsonArray(rawText);
        if (bpbNodes) {
          const convertedText = convertParsedBpbNodes(bpbNodes);
          respHeaders.set('Content-Type', 'text/plain; charset=utf-8');
          const isBase64 = url.searchParams.get('b64') === '1';
          const body = isBase64 ? toBase64Utf8(convertedText) : convertedText;
          return new Response(body, { headers: respHeaders });
        }

        // 7.2 EdgeTunnel 独立多国重写逻辑
        if (!forcePass) {
          const cfg = await getTokenConfig(env, token, url.searchParams.get('cc'));
          if (cfg && cfg.mode && cfg.mode !== 'off') {
            const rewritten = await rewriteEdgeTunnelSub(rawText, cfg, url.searchParams.get('b64'));
            if (rewritten !== null) {
              respHeaders.set('Content-Type', 'text/plain; charset=utf-8');
              return new Response(rewritten, { status: 200, headers: respHeaders });
            }
          }
        }

        // 7.3 默认原样转发
        respHeaders.set(
          'Content-Type',
          upstreamRes.headers.get('Content-Type') || 'text/plain; charset=utf-8'
        );
        return new Response(rawText, {
          status: upstreamRes.status,
          headers: respHeaders,
        });
      } catch (error) {
        return new Response(`Forward error: ${error.message}`, { status: 500 });
      }
    }

    return new Response('Not Found', { status: 404 });
  },
};

// ==========================================
// 管理面板鉴权与 API 处理
// ==========================================
function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function getAdminPassword(env) {
  if (env.ADMIN_PASSWORD && String(env.ADMIN_PASSWORD).trim()) {
    return String(env.ADMIN_PASSWORD).trim();
  }
  if (env.SUB_KV) {
    const kvPass = await env.SUB_KV.get(PASS_KEY);
    if (kvPass && kvPass.trim()) return kvPass.trim();
  }
  return null;
}

async function checkAuth(request, env) {
  const realPass = await getAdminPassword(env);
  if (!realPass) {
    return {
      ok: false,
      status: 503,
      body: {
        ok: false,
        unconfigured: true,
        error: '尚未设置管理密码。请在 SUB_KV 中新增键 __ADMIN_PASS__（值为你的密码），或配置环境变量 ADMIN_PASSWORD。',
      },
    };
  }

  const authHeader = request.headers.get('Authorization') || '';
  const provided = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!provided || provided !== realPass) {
    return {
      ok: false,
      status: 401,
      body: { ok: false, error: '密码错误或未登录' },
    };
  }

  return { ok: true };
}

async function handleManagerApi(request, env, url) {
  const auth = await checkAuth(request, env);
  if (!auth.ok) {
    return jsonResp(auth.body, auth.status);
  }

  if (url.pathname === '/api/verify' && request.method === 'GET') {
    return jsonResp({ ok: true, hasKv: Boolean(env.SUB_KV) });
  }

  // 获取所有订阅、独立配置，并并发自动检测上游当前国家
  if (url.pathname === '/api/subs' && request.method === 'GET') {
    const rawItems = [];
    const seen = new Set();

    if (env.SUB_KV) {
      let cursor = undefined;
      const allKeys = [];
      do {
        const listRes = await env.SUB_KV.list({ cursor, limit: 1000 });
        for (const k of listRes.keys) {
          if (!k.name.startsWith('__')) {
            allKeys.push(k.name);
          }
        }
        cursor = listRes.list_complete ? undefined : listRes.cursor;
      } while (cursor);

      const kvItems = await Promise.all(
        allKeys.map(async (token) => {
          const [subUrl, cfg] = await Promise.all([
            env.SUB_KV.get(token),
            getTokenConfig(env, token),
          ]);
          return {
            token,
            url: subUrl || '',
            storage: 'kv',
            config: cfg || defaultConfig(),
          };
        })
      );
      for (const item of kvItems) {
        seen.add(item.token);
        rawItems.push(item);
      }
    }

    for (const [token, subUrl] of Object.entries(STATIC_USERS)) {
      if (seen.has(token)) continue;
      const cfg = await getTokenConfig(env, token);
      rawItems.push({
        token,
        url: subUrl,
        storage: 'static',
        config: cfg || defaultConfig(),
      });
    }

    // 并发检测各上游链接当前实际使用的国家（失败或无法识别统一返回 UNKNOWN）
    const shouldDetect = url.searchParams.get('detect') !== '0';
    const items = await Promise.all(
      rawItems.map(async (item) => {
        if (!shouldDetect || !item.url) {
          return {
            ...item,
            detectedCountries: [],
            detectedLabel: 'UNKNOWN',
            detectedKind: 'unknown',
          };
        }
        const info = await detectUpstreamCountries(item.url);
        return {
          ...item,
          detectedCountries: info.countries,
          detectedLabel: info.label,
          detectedKind: info.kind,
        };
      })
    );

    items.sort((a, b) => a.token.localeCompare(b.token));
    return jsonResp({
      ok: true,
      hasKv: Boolean(env.SUB_KV),
      presets: PRESET_COUNTRIES,
      items,
    });
  }

  // 保存单个链接的国家/优选配置
  if (url.pathname === '/api/config' && request.method === 'POST') {
    if (!env.SUB_KV) {
      return jsonResp({ ok: false, error: '未绑定 SUB_KV，无法保存配置' }, 500);
    }
    const body = await request.json().catch(() => null);
    const token = body && typeof body.token === 'string' ? body.token.trim() : '';
    if (!token || token.startsWith('__')) {
      return jsonResp({ ok: false, error: '无效的订阅标识' }, 400);
    }

    const sanitized = sanitizeConfig(body.config);
    await env.SUB_KV.put(CFG_PREFIX + token, JSON.stringify(sanitized));
    return jsonResp({ ok: true, token, config: sanitized });
  }

  // 新增或修改 KV 中的订阅链接
  if (url.pathname === '/api/sub' && request.method === 'POST') {
    if (!env.SUB_KV) {
      return jsonResp({ ok: false, error: '未绑定 SUB_KV，无法写入订阅' }, 500);
    }
    const body = await request.json().catch(() => null);
    const token = body && typeof body.token === 'string' ? body.token.trim() : '';
    const subUrl = body && typeof body.url === 'string' ? body.url.trim() : '';

    if (!token || token.startsWith('__') || /[/?#]/.test(token)) {
      return jsonResp({ ok: false, error: '标识不能为空，不能以 __ 开头，也不能包含 / ? #' }, 400);
    }
    if (!/^https?:\/\//i.test(subUrl)) {
      return jsonResp({ ok: false, error: '原始订阅链接必须以 http:// 或 https:// 开头' }, 400);
    }

    await env.SUB_KV.put(token, subUrl);
    return jsonResp({ ok: true, token, url: subUrl });
  }

  // 删除 KV 中的订阅链接及其国家配置
  if (url.pathname === '/api/sub' && request.method === 'DELETE') {
    if (!env.SUB_KV) {
      return jsonResp({ ok: false, error: '未绑定 SUB_KV' }, 500);
    }
    const body = await request.json().catch(() => null);
    const token = body && typeof body.token === 'string' ? body.token.trim() : '';
    if (!token || token.startsWith('__')) {
      return jsonResp({ ok: false, error: '无效的订阅标识' }, 400);
    }

    await Promise.all([
      env.SUB_KV.delete(token),
      env.SUB_KV.delete(CFG_PREFIX + token),
    ]);
    return jsonResp({ ok: true, token });
  }

  // 实时预览某个链接当前能解析出哪些 IP
  if (url.pathname === '/api/preview' && request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const cfg = sanitizeConfig(body && body.config ? body.config : {});
    if (cfg.mode === 'off') {
      return jsonResp({ ok: true, mode: 'off', domains: [], entries: [] });
    }
    const resolved = await resolveConfigEntries(cfg);
    return jsonResp({
      ok: true,
      mode: cfg.mode,
      domains: resolved.domains,
      entries: resolved.entries,
    });
  }

  return jsonResp({ ok: false, error: 'Unknown API endpoint' }, 404);
}

// ==========================================
// 自动检测上游 EdgeTunnel 订阅当前国家
// ==========================================
async function detectUpstreamCountries(subUrl) {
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

  // 1. 检查 path 中的 proxyip 参数（例如 ProxyIP.US.CMLiussss.net）
  const rawPath = u.searchParams.get('path') || '';
  const pathDomainMatch = rawPath.match(/proxyip[=.][^&/?#\s]*?\.([a-z]{2})\.(?:cmliussss\.net|fxxk\.dedyn\.io)/i);
  if (pathDomainMatch) {
    foundSet.add(pathDomainMatch[1].toUpperCase());
  }

  // 2. 检查服务器域名本身
  const hostDomainMatch = u.hostname.match(/^proxyip\.([a-z]{2})\./i);
  if (hostDomainMatch) {
    foundSet.add(hostDomainMatch[1].toUpperCase());
  }

  // 3. 检查节点备注 (#remark)
  let remark = '';
  try {
    remark = decodeURIComponent((u.hash || '').replace(/^#/, ''));
  } catch (_) {
    remark = (u.hash || '').replace(/^#/, '');
  }
  if (!remark) return;

  // 3.1 国旗 Emoji -> 两位 ISO 国家代码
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

  // 3.2 中文地名匹配
  for (const [kw, cc] of CN_NAME_TO_CC) {
    if (remark.includes(kw)) {
      foundSet.add(cc);
    }
  }

  // 3.3 Cloudflare 常见三字机场代码匹配
  const upperRemark = remark.toUpperCase();
  const iataMatches = upperRemark.match(/(?:^|[^A-Z])([A-Z]{3})(?=$|[^A-Z])/g) || [];
  for (const m of iataMatches) {
    const code3 = m.replace(/[^A-Z]/g, '');
    if (IATA_TO_CC[code3]) {
      foundSet.add(IATA_TO_CC[code3]);
    }
  }

  // 3.4 常见两位国家代码标识匹配（如 US-1 / [JP] / SG_01）
  const ccMatches = upperRemark.match(/(?:^|[^A-Z])([A-Z]{2})(?=$|[^A-Z])/g) || [];
  for (const m of ccMatches) {
    const code2 = m.replace(/[^A-Z]/g, '');
    if (KNOWN_CC_SET.has(code2)) {
      foundSet.add(code2 === 'UK' ? 'GB' : code2);
    }
  }
}

// ==========================================
// 国家配置读取、多国 DoH 域名解包与 EdgeTunnel 节点重写
// ==========================================
function defaultConfig() {
  return {
    mode: 'off', // 'off' | 'country' | 'custom'
    countries: [], // 多选国家列表，默认为空（不默认 JP）
    source: 'cmliu', // 'cmliu' | 'fxxk' | 'both'
    customText: '',
    port: 443,
    setProxyIp: true,
  };
}

function parseCountryList(input) {
  let parts = [];
  if (Array.isArray(input)) {
    parts = input;
  } else if (typeof input === 'string') {
    parts = input.split(/[\s,，;/|+]+/);
  }
  const seen = new Set();
  const list = [];
  for (const item of parts) {
    const clean = String(item || '').trim().toUpperCase();
    if (!clean || clean === 'UNKNOWN' || clean === 'UNKNOW') continue;
    if (/^[A-Z]{2}$/.test(clean) && !seen.has(clean)) {
      seen.add(clean);
      list.push(clean);
    }
  }
  return list;
}

function sanitizeConfig(raw) {
  const base = defaultConfig();
  if (!raw || typeof raw !== 'object') return base;

  let mode = ['off', 'country', 'custom'].includes(raw.mode) ? raw.mode : 'off';
  // 兼容旧版单国字段 raw.country
  let countries = parseCountryList(raw.countries);
  if (countries.length === 0 && raw.country) {
    countries = parseCountryList(raw.country);
  }
  if (mode === 'country' && countries.length === 0) {
    mode = 'off';
  }

  const source = ['cmliu', 'fxxk', 'both'].includes(raw.source) ? raw.source : 'cmliu';
  const customText = typeof raw.customText === 'string' ? raw.customText.slice(0, 4000) : '';
  const portNum = parseInt(raw.port, 10);
  const port = Number.isInteger(portNum) && portNum > 0 && portNum <= 65535 ? portNum : 443;
  const setProxyIp = raw.setProxyIp !== false;

  return { mode, countries, source, customText, port, setProxyIp };
}

async function getTokenConfig(env, token, overrideCc = null) {
  let cfg = null;
  if (env.SUB_KV) {
    try {
      const raw = await env.SUB_KV.get(CFG_PREFIX + token);
      if (raw) cfg = sanitizeConfig(JSON.parse(raw));
    } catch (_) {
      cfg = null;
    }
  }

  if (overrideCc && overrideCc.trim()) {
    const overrideList = parseCountryList(overrideCc);
    if (overrideList.length > 0) {
      return sanitizeConfig({
        ...(cfg || defaultConfig()),
        mode: 'country',
        countries: overrideList,
      });
    }
  }
  return cfg;
}

async function resolveDomainA(domain) {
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

function isIpv4(str) {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(str);
}

function isIpAddress(str) {
  return isIpv4(str) || str.includes(':');
}

async function resolveConfigEntries(cfg) {
  const defaultPort = cfg.port || 443;
  const domains = [];
  const entries = [];
  const seen = new Set();

  // 多选国家模式：并发解包每个所选国家对应的反代域名并合并去重
  if (cfg.mode === 'country') {
    const ccList = parseCountryList(cfg.countries);
    if (ccList.length === 0) {
      return { domains, entries };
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

      let idx = 1;
      let addedForCountry = 0;
      for (const ips of ipArrays) {
        for (const ip of ips) {
          const key = `${ip}:${defaultPort}`;
          if (seen.has(key)) continue;
          seen.add(key);
          entries.push({
            host: ip,
            port: defaultPort,
            label: `${cc}-${idx++}`,
            isFallback: false,
          });
          addedForCountry++;
        }
      }

      // 该国家解析不出 A 记录时，保留域名回退，不影响其他已选国家
      if (addedForCountry === 0) {
        ccDomains.forEach((d, i) => {
          entries.push({
            host: d,
            port: defaultPort,
            label: `${cc}-回退${i + 1}`,
            isFallback: true,
          });
        });
      }
    }

    return { domains, entries };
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

    let idx = 1;
    for (const item of resolvedList) {
      const { target, ips, fallback } = item;
      for (const ip of ips) {
        const key = `${ip}:${target.port}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const baseLabel = target.remark || '自选';
        entries.push({
          host: ip,
          port: target.port,
          label: fallback ? `${baseLabel}-回退${idx++}` : `${baseLabel}-${idx++}`,
          isFallback: fallback,
        });
      }
    }

    return { domains, entries };
  }

  return { domains, entries };
}

async function rewriteEdgeTunnelSub(rawText, cfg, b64Param) {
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

  // 优先挑选带 TLS 的模板节点，保留原 UUID、SNI、Host、WS Path 等参数
  const templateUri = lines.find((l) => /security=tls/i.test(l)) || lines[0];

  const resolved = await resolveConfigEntries(cfg);
  if (resolved.entries.length === 0) return null;

  const newNodes = [];
  for (const entry of resolved.entries) {
    const cloned = cloneNodeFromTemplate(templateUri, entry, cfg.setProxyIp !== false);
    if (cloned) newNodes.push(cloned);
  }

  if (newNodes.length === 0) return null;

  const plainOutput = newNodes.join('\n');
  if (b64Param === '0') return plainOutput;
  if (b64Param === '1' || wasBase64) return toBase64Utf8(plainOutput);
  return plainOutput;
}

function cloneNodeFromTemplate(templateUri, entry, setProxyIp) {
  const match = templateUri.match(/^(vless|trojan):\/\/(.*)$/i);
  if (!match) return null;

  const scheme = match[1].toLowerCase();
  const rest = match[2];

  let u;
  try {
    u = new URL('http://' + rest);
  } catch (_) {
    return null;
  }

  const origHost = u.hostname;
  const tlsPorts = new Set([443, 2053, 2083, 2087, 2096, 8443]);

  if (!u.searchParams.get('host') && origHost && !isIpAddress(origHost)) {
    u.searchParams.set('host', origHost);
  }

  const curSecurity = (u.searchParams.get('security') || '').toLowerCase();
  if (tlsPorts.has(entry.port) && curSecurity !== 'tls' && curSecurity !== 'reality') {
    u.searchParams.set('security', 'tls');
  }
  if ((u.searchParams.get('security') || '').toLowerCase() === 'tls' && !u.searchParams.get('sni')) {
    const fallbackSni = u.searchParams.get('host') || (!isIpAddress(origHost) ? origHost : '');
    if (fallbackSni) u.searchParams.set('sni', fallbackSni);
  }

  // 自动写入 proxyip 参数，同时还原冒号避免部分 EdgeTunnel 分支因 %253A 解析失败
  if (setProxyIp) {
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
    entry.host.includes(':') && !entry.host.startsWith('[')
      ? `[${entry.host}]`
      : entry.host;
  const query = u.searchParams.toString().replace(/\+/g, '%20');
  const remark = `${entry.label} | ${entry.host}`;

  return `${scheme}://${auth}@${hostStr}:${entry.port}?${query}#${encodeURIComponent(remark)}`;
}

// ==========================================
// BPB JSON 识别与转换逻辑（保持原有逻辑不变）
// ==========================================
function tryParseBpbJsonArray(text) {
  const trimmed = (text || '').replace(/^\uFEFF/, '').trim();
  if (!trimmed.startsWith('[')) {
    return null;
  }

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

function convertParsedBpbNodes(nodes) {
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
    const protocol = outbound.protocol;
    const remarks = encodeURIComponent(node.remarks || '');
    if (protocol === 'vless') return convertVlessNode(outbound, remarks);
    if (protocol === 'trojan') return convertTrojanNode(outbound, remarks);
    return null;
  } catch (_) {
    return null;
  }
}

function convertVlessNode(outbound, remarks) {
  const vnext = outbound.settings.vnext[0];
  const params = buildStreamParams(outbound.streamSettings);
  return `vless://${vnext.users[0].id}@${vnext.address}:${vnext.port}?${params.join('&')}#${remarks}`;
}

function convertTrojanNode(outbound, remarks) {
  const server = outbound.settings.servers[0];
  const address = server.address.replace(/^\[|\]$/g, '');
  const params = buildStreamParams(outbound.streamSettings);
  return `trojan://${server.password}@${address}:${server.port}?${params.join('&')}#${remarks}`;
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

// ==========================================
// UTF-8 Base64 编解码工具
// ==========================================
function toBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function tryDecodeBase64Utf8(str) {
  try {
    const cleaned = str.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!cleaned || !/^[A-Za-z0-9+/=]+$/.test(cleaned)) return null;
    const padded = cleaned.padEnd(Math.ceil(cleaned.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch (_) {
    return null;
  }
}

// ==========================================
// 管理面板前端页面 (/manager) - 支持多选与上游检测
// ==========================================
const MANAGER_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>EdgeTunnel 订阅多国管理</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #0f172a;
      color: #e2e8f0;
      min-height: 100vh;
      padding: 16px;
      line-height: 1.5;
    }
    .wrap { max-width: 1040px; margin: 0 auto; }
    .topbar {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
      gap: 12px; margin-bottom: 20px; padding: 16px 20px;
      background: #1e293b; border: 1px solid #334155; border-radius: 14px;
    }
    .topbar h1 { font-size: 1.25rem; color: #f8fafc; }
    .topbar p { font-size: 0.85rem; color: #94a3b8; margin-top: 2px; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .btn {
      padding: 8px 14px; border: 1px solid transparent; border-radius: 8px;
      font-size: 13px; font-weight: 600; cursor: pointer; transition: all 0.15s ease;
      background: #334155; color: #f8fafc;
    }
    .btn:hover { background: #475569; }
    .btn-primary { background: #6366f1; color: #fff; }
    .btn-primary:hover { background: #4f46e5; }
    .btn-success { background: #10b981; color: #fff; }
    .btn-success:hover { background: #059669; }
    .btn-danger { background: #7f1d1d; color: #fecaca; border-color: #991b1b; }
    .btn-danger:hover { background: #991b1b; }
    .btn-sm { padding: 5px 10px; font-size: 12px; }
    .card {
      background: #1e293b; border: 1px solid #334155; border-radius: 14px;
      padding: 18px; margin-bottom: 16px;
    }
    .login-box { max-width: 420px; margin: 80px auto; text-align: center; }
    .login-box h2 { margin-bottom: 8px; font-size: 1.3rem; }
    .login-box p { font-size: 0.85rem; color: #94a3b8; margin-bottom: 18px; }
    input[type="text"], input[type="password"], input[type="number"], select, textarea {
      width: 100%; padding: 9px 12px; border-radius: 8px;
      border: 1px solid #475569; background: #0f172a; color: #f8fafc;
      font-size: 13px; outline: none;
    }
    input:focus, select:focus, textarea:focus { border-color: #6366f1; }
    .card-head {
      display: flex; flex-wrap: wrap; justify-content: space-between;
      align-items: center; gap: 10px; margin-bottom: 12px;
      padding-bottom: 12px; border-bottom: 1px solid #334155;
    }
    .token-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .token-name { font-size: 1.1rem; font-weight: 700; color: #fff; }
    .badge {
      font-size: 11px; padding: 2px 8px; border-radius: 999px; font-weight: 600;
      background: #334155; color: #cbd5e1;
    }
    .badge-on { background: #064e3b; color: #6ee7b7; border: 1px solid #047857; }
    .badge-off { background: #334155; color: #94a3b8; }
    .badge-detect { background: #1e3a5f; color: #93c5fd; border: 1px solid #2563eb; }
    .url-row {
      font-size: 12px; color: #94a3b8; margin-bottom: 12px;
      word-break: break-all; display: flex; flex-direction: column; gap: 4px;
    }
    .url-row code { color: #a5b4fc; background: #0f172a; padding: 2px 6px; border-radius: 5px; }
    .section-label { font-size: 12px; color: #94a3b8; margin-bottom: 8px; font-weight: 600; }
    .pills { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
    .pill {
      padding: 6px 11px; border-radius: 8px; font-size: 12px; font-weight: 600;
      background: #0f172a; color: #cbd5e1; border: 1px solid #334155;
      cursor: pointer; transition: all 0.15s ease; user-select: none;
    }
    .pill:hover { border-color: #6366f1; color: #fff; }
    .pill.active { background: #6366f1; color: #fff; border-color: #818cf8; }
    .pill.off-active { background: #475569; color: #fff; border-color: #64748b; }
    .adv-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
      gap: 10px; align-items: end; padding-top: 12px; border-top: 1px dashed #334155;
    }
    .field label { display: block; font-size: 12px; color: #94a3b8; margin-bottom: 4px; }
    .checkbox-row {
      display: flex; align-items: center; gap: 8px; font-size: 12px; color: #cbd5e1;
      padding: 8px 0; cursor: pointer;
    }
    .checkbox-row input { width: auto; }
    .preview-box {
      margin-top: 12px; padding: 10px 12px; background: #0f172a; border: 1px solid #334155;
      border-radius: 8px; font-family: Consolas, Monaco, monospace; font-size: 12px;
      color: #a7f3d0; max-height: 200px; overflow-y: auto; white-space: pre-wrap;
      display: none;
    }
    .add-panel { display: none; }
    .add-grid { display: grid; grid-template-columns: 1fr 2fr auto; gap: 10px; align-items: end; }
    @media (max-width: 700px) { .add-grid { grid-template-columns: 1fr; } }
    .toast {
      position: fixed; right: 18px; bottom: 18px; padding: 11px 16px; border-radius: 10px;
      font-size: 13px; font-weight: 600; color: #fff; background: #10b981;
      box-shadow: 0 10px 25px rgba(0,0,0,0.4); z-index: 999; display: none;
      max-width: 90vw;
    }
    .toast.err { background: #ef4444; }
    .empty { text-align: center; color: #94a3b8; padding: 36px 12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <!-- 登录视图 -->
    <div id="loginView" class="card login-box">
      <h2>🔐 管理面板登录</h2>
      <p>输入你在 SUB_KV 中设置的 <code>__ADMIN_PASS__</code> 密码</p>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <input type="password" id="passInput" placeholder="请输入管理密码">
        <button class="btn btn-primary" onclick="doLogin()">进入管理面板</button>
      </div>
      <div id="loginErr" style="color:#f87171;font-size:12px;margin-top:12px;"></div>
    </div>

    <!-- 主面板视图 -->
    <div id="mainView" style="display:none;">
      <div class="topbar">
        <div>
          <h1>🌍 EdgeTunnel 多国独立管理</h1>
          <p>支持每个订阅自由多选国家，点选后自动保存，客户端更新订阅即可拉取所选国家全部反代 IP</p>
        </div>
        <div class="actions">
          <button class="btn btn-primary" onclick="toggleAddPanel()">+ 新增/修改订阅</button>
          <button class="btn" onclick="loadSubs()">刷新并重检</button>
          <button class="btn btn-danger" onclick="logout()">退出</button>
        </div>
      </div>

      <!-- 新增/编辑 KV 订阅面板 -->
      <div id="addPanel" class="card add-panel">
        <div class="section-label">新增或覆盖 KV 中的订阅链接</div>
        <div class="add-grid">
          <div class="field">
            <label>自定义路径标识 (例如 catandfish)</label>
            <input type="text" id="newToken" placeholder="输入标识名称">
          </div>
          <div class="field">
            <label>原始 EdgeTunnel 订阅链接</label>
            <input type="text" id="newUrl" placeholder="https://xxx.pages.dev/sub?token=...">
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-success" onclick="saveSubLink()">保存</button>
            <button class="btn" onclick="toggleAddPanel(false)">取消</button>
          </div>
        </div>
      </div>

      <div id="subList"></div>
    </div>
  </div>

  <div id="toast" class="toast"></div>

  <script>
    var AUTH_KEY = 'et_mgr_pass';
    var PRESETS = [];
    var SUB_ITEMS = [];
    var SAVE_TIMERS = {};
    var toastTimer = null;

    function getPass() {
      return localStorage.getItem(AUTH_KEY) || '';
    }

    function showToast(msg, isErr) {
      var el = document.getElementById('toast');
      el.textContent = msg;
      el.className = isErr ? 'toast err' : 'toast';
      el.style.display = 'block';
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function() { el.style.display = 'none'; }, 3200);
    }

    async function apiFetch(path, options) {
      var opts = options || {};
      opts.headers = opts.headers || {};
      opts.headers['Authorization'] = 'Bearer ' + getPass();
      if (opts.body && !opts.headers['Content-Type']) {
        opts.headers['Content-Type'] = 'application/json';
      }
      var res = await fetch(path, opts);
      var data = await res.json().catch(function() { return { ok: false, error: '响应解析失败' }; });
      return { status: res.status, data: data };
    }

    async function doLogin() {
      var input = document.getElementById('passInput').value.trim();
      var errEl = document.getElementById('loginErr');
      errEl.textContent = '';
      if (!input) { errEl.textContent = '请输入密码'; return; }
      localStorage.setItem(AUTH_KEY, input);
      var r = await apiFetch('/api/verify', { method: 'GET' });
      if (r.data && r.data.ok) {
        document.getElementById('loginView').style.display = 'none';
        document.getElementById('mainView').style.display = 'block';
        loadSubs();
      } else {
        localStorage.removeItem(AUTH_KEY);
        errEl.textContent = (r.data && r.data.error) || '登录失败';
      }
    }

    function logout() {
      localStorage.removeItem(AUTH_KEY);
      document.getElementById('mainView').style.display = 'none';
      document.getElementById('loginView').style.display = 'block';
      document.getElementById('passInput').value = '';
    }

    function toggleAddPanel(forceState) {
      var panel = document.getElementById('addPanel');
      var show = typeof forceState === 'boolean' ? forceState : panel.style.display !== 'block';
      panel.style.display = show ? 'block' : 'none';
      if (show) document.getElementById('newToken').focus();
    }

    function editSubLink(idx) {
      var item = SUB_ITEMS[idx];
      if (!item) return;
      document.getElementById('newToken').value = item.token;
      document.getElementById('newUrl').value = item.url;
      toggleAddPanel(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    async function saveSubLink() {
      var token = document.getElementById('newToken').value.trim();
      var url = document.getElementById('newUrl').value.trim();
      if (!token || !url) { showToast('请填写完整标识和订阅链接', true); return; }
      var r = await apiFetch('/api/sub', {
        method: 'POST',
        body: JSON.stringify({ token: token, url: url })
      });
      if (r.data && r.data.ok) {
        showToast('已保存订阅：' + token);
        document.getElementById('newToken').value = '';
        document.getElementById('newUrl').value = '';
        toggleAddPanel(false);
        loadSubs();
      } else {
        showToast((r.data && r.data.error) || '保存失败', true);
      }
    }

    async function deleteSubLink(idx) {
      var item = SUB_ITEMS[idx];
      if (!item) return;
      if (!confirm('确定要从 KV 中删除订阅「' + item.token + '」及其国家配置吗？')) return;
      var r = await apiFetch('/api/sub', {
        method: 'DELETE',
        body: JSON.stringify({ token: item.token })
      });
      if (r.data && r.data.ok) {
        showToast('已删除：' + item.token);
        loadSubs();
      } else {
        showToast((r.data && r.data.error) || '删除失败', true);
      }
    }

    async function loadSubs() {
      var listEl = document.getElementById('subList');
      listEl.innerHTML = '<div class="card empty">正在加载 KV 订阅并自动检测上游国家...</div>';
      var r = await apiFetch('/api/subs', { method: 'GET' });
      if (r.status === 401 || r.status === 503) {
        logout();
        document.getElementById('loginErr').textContent = (r.data && r.data.error) || '鉴权失败';
        return;
      }
      if (!r.data || !r.data.ok) {
        listEl.innerHTML = '<div class="card empty">加载失败：' + escapeHtml((r.data && r.data.error) || '未知错误') + '</div>';
        return;
      }
      PRESETS = r.data.presets || [];
      SUB_ITEMS = r.data.items || [];
      renderList();
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function parseCountriesInput(val) {
      var parts = String(val || '').split(/[\\s,，;/|+]+/);
      var out = [];
      var seen = {};
      for (var i = 0; i < parts.length; i++) {
        var c = parts[i].trim().toUpperCase();
        if (!c || c === 'UNKNOWN' || c === 'UNKNOW') continue;
        if (/^[A-Z]{2}$/.test(c) && !seen[c]) {
          seen[c] = true;
          out.push(c);
        }
      }
      return out;
    }

    function getStatusText(item) {
      var cfg = item.config || {};
      if (cfg.mode === 'custom') return '已生效：自定义域名/IP';
      if (cfg.mode === 'country' && cfg.countries && cfg.countries.length > 0) {
        return '已生效：' + cfg.countries.join(', ') + ' (' + (cfg.source || 'cmliu') + ')';
      }
      return '原样转发（未重写）';
    }

    function getCountryInputDisplay(item) {
      var cfg = item.config || {};
      if (cfg.mode === 'country' && cfg.countries && cfg.countries.length > 0) {
        return cfg.countries.join(',');
      }
      return item.detectedLabel || 'UNKNOWN';
    }

    function renderList() {
      var listEl = document.getElementById('subList');
      if (SUB_ITEMS.length === 0) {
        listEl.innerHTML = '<div class="card empty">SUB_KV 里还没有订阅链接，点击右上角「+ 新增/修改订阅」添加。</div>';
        return;
      }

      var origin = window.location.origin;
      var html = '';

      for (var i = 0; i < SUB_ITEMS.length; i++) {
        var item = SUB_ITEMS[i];
        var cfg = item.config || { mode: 'off', countries: [], source: 'cmliu', customText: '', port: 443, setProxyIp: true };
        var selectedList = Array.isArray(cfg.countries) ? cfg.countries : [];
        var subFullUrl = origin + '/sub/' + encodeURIComponent(item.token);
        var isOn = cfg.mode !== 'off';
        var detectedText = item.detectedLabel || 'UNKNOWN';
        if (item.detectedKind === 'bpb') detectedText = 'UNKNOWN (BPB跳过)';

        html += '<div class="card" id="card-' + i + '">';
        html += '  <div class="card-head">';
        html += '    <div class="token-title">';
        html += '      <span class="token-name">' + escapeHtml(item.token) + '</span>';
        html += '      <span class="badge">' + (item.storage === 'kv' ? 'KV' : '静态配置') + '</span>';
        html += '      <span class="badge badge-detect">上游检测：' + escapeHtml(detectedText) + '</span>';
        html += '      <span class="badge ' + (isOn ? 'badge-on' : 'badge-off') + '">' + escapeHtml(getStatusText(item)) + '</span>';
        html += '    </div>';
        html += '    <div class="actions">';
        html += '      <button class="btn btn-sm btn-primary" onclick="copyText(' + i + ')">复制聚合订阅</button>';
        html += '      <button class="btn btn-sm" onclick="previewIps(' + i + ')">预览当前IP</button>';
        if (item.storage === 'kv') {
          html += '    <button class="btn btn-sm" onclick="editSubLink(' + i + ')">改链接</button>';
          html += '    <button class="btn btn-sm btn-danger" onclick="deleteSubLink(' + i + ')">删除</button>';
        }
        html += '    </div>';
        html += '  </div>';

        html += '  <div class="url-row">';
        html += '    <div>聚合地址：<code>' + escapeHtml(subFullUrl) + '</code></div>';
        html += '    <div>上游来源：' + escapeHtml(item.url) + '</div>';
        html += '  </div>';

        html += '  <div class="section-label">优选国家（可多选，点选后自动保存）</div>';
        html += '  <div class="pills">';
        html += '    <button class="pill ' + (cfg.mode === 'off' ? 'off-active' : '') + '" onclick="turnOffRewrite(' + i + ')">关闭/原样</button>';
        for (var j = 0; j < PRESETS.length; j++) {
          var p = PRESETS[j];
          var isSelected = cfg.mode === 'country' && selectedList.indexOf(p.code) !== -1;
          html += '  <button class="pill ' + (isSelected ? 'active' : '') + '" onclick="toggleCountry(' + i + ', \\'' + p.code + '\\')">' + (isSelected ? '✓ ' : '') + escapeHtml(p.name) + ' ' + p.code + '</button>';
        }
        html += '    <button class="pill ' + (cfg.mode === 'custom' ? 'active' : '') + '" onclick="switchCustomMode(' + i + ')">自定义域名/IP</button>';
        html += '  </div>';

        html += '  <div class="adv-grid">';
        html += '    <div class="field">';
        html += '      <label>域名来源</label>';
        html += '      <select id="src-' + i + '">';
        html += '        <option value="cmliu"' + (cfg.source === 'cmliu' ? ' selected' : '') + '>CMLiussss (ProxyIP.国家.CMLiussss.net)</option>';
        html += '        <option value="fxxk"' + (cfg.source === 'fxxk' ? ' selected' : '') + '>fxxk.dedyn.io (备用池)</option>';
        html += '        <option value="both"' + (cfg.source === 'both' ? ' selected' : '') + '>双源合并 (IP 数量最多)</option>';
        html += '      </select>';
        html += '    </div>';
        html += '    <div class="field">';
        html += '      <label>国家代码（支持多选，逗号分隔）</label>';
        html += '      <input type="text" id="cc-' + i + '" value="' + escapeHtml(getCountryInputDisplay(item)) + '" placeholder="UNKNOWN 或填入如 US,SG,CA">';
        html += '    </div>';
        html += '    <div class="field">';
        html += '      <label>端口 (反代通常 443)</label>';
        html += '      <input type="number" id="port-' + i + '" value="' + (cfg.port || 443) + '">';
        html += '    </div>';
        html += '    <div class="field">';
        html += '      <label class="checkbox-row">';
        html += '        <input type="checkbox" id="pyip-' + i + '"' + (cfg.setProxyIp !== false ? ' checked' : '') + '>';
        html += '        <span>同时写入路径 proxyip</span>';
        html += '      </label>';
        html += '      <button class="btn btn-success btn-sm" style="width:100%;" onclick="saveAdvanced(' + i + ')">保存当前参数</button>';
        html += '    </div>';
        html += '  </div>';

        html += '  <div id="custom-wrap-' + i + '" style="margin-top:10px;display:' + (cfg.mode === 'custom' ? 'block' : 'none') + ';">';
        html += '    <div class="field">';
        html += '      <label>自定义反代域名或 IP（每行一条，支持 域名、IP、IP:端口#备注）</label>';
        html += '      <textarea id="custom-' + i + '" rows="3" placeholder="ProxyIP.US.CMLiussss.net&#10;1.2.3.4:443#自选">' + escapeHtml(cfg.customText || '') + '</textarea>';
        html += '    </div>';
        html += '  </div>';

        html += '  <div id="preview-' + i + '" class="preview-box"></div>';
        html += '</div>';
      }

      listEl.innerHTML = html;
    }

    function readFormMeta(idx) {
      var prev = (SUB_ITEMS[idx] && SUB_ITEMS[idx].config) || {};
      var srcEl = document.getElementById('src-' + idx);
      var portEl = document.getElementById('port-' + idx);
      var pyipEl = document.getElementById('pyip-' + idx);
      var customEl = document.getElementById('custom-' + idx);
      return {
        source: srcEl ? srcEl.value : (prev.source || 'cmliu'),
        port: parseInt(portEl ? portEl.value : (prev.port || 443), 10) || 443,
        setProxyIp: pyipEl ? pyipEl.checked : true,
        customText: customEl ? customEl.value : (prev.customText || '')
      };
    }

    function scheduleAutoSave(idx, tip) {
      var token = SUB_ITEMS[idx].token;
      if (SAVE_TIMERS[token]) clearTimeout(SAVE_TIMERS[token]);
      SAVE_TIMERS[token] = setTimeout(function() {
        persistConfig(idx, SUB_ITEMS[idx].config, tip);
      }, 350);
    }

    async function persistConfig(idx, cfg, tip) {
      var item = SUB_ITEMS[idx];
      if (!item) return;
      var r = await apiFetch('/api/config', {
        method: 'POST',
        body: JSON.stringify({ token: item.token, config: cfg })
      });
      if (r.data && r.data.ok) {
        SUB_ITEMS[idx].config = r.data.config;
        renderList();
        showToast(tip || ('已更新「' + item.token + '」，去客户端更新订阅即可'));
      } else {
        showToast((r.data && r.data.error) || '保存配置失败', true);
      }
    }

    function toggleCountry(idx, code) {
      var item = SUB_ITEMS[idx];
      if (!item) return;
      var meta = readFormMeta(idx);
      var list = (item.config.mode === 'country' && Array.isArray(item.config.countries))
        ? item.config.countries.slice()
        : [];
      var pos = list.indexOf(code);
      if (pos === -1) {
        list.push(code);
      } else {
        list.splice(pos, 1);
      }

      item.config = {
        mode: list.length > 0 ? 'country' : 'off',
        countries: list,
        source: meta.source,
        port: meta.port,
        setProxyIp: meta.setProxyIp,
        customText: meta.customText
      };

      renderList();
      var tip = list.length > 0
        ? '已保存「' + item.token + '」国家：' + list.join(', ')
        : '已取消全部国家，「' + item.token + '」恢复原样转发';
      scheduleAutoSave(idx, tip);
    }

    function turnOffRewrite(idx) {
      var item = SUB_ITEMS[idx];
      if (!item) return;
      var meta = readFormMeta(idx);
      var cfg = {
        mode: 'off',
        countries: [],
        source: meta.source,
        port: meta.port,
        setProxyIp: meta.setProxyIp,
        customText: meta.customText
      };
      item.config = cfg;
      renderList();
      persistConfig(idx, cfg, '已关闭「' + item.token + '」重写（恢复原样）');
    }

    function switchCustomMode(idx) {
      var item = SUB_ITEMS[idx];
      if (!item) return;
      item.config.mode = 'custom';
      renderList();
      var box = document.getElementById('custom-' + idx);
      if (box) box.focus();
      showToast('请输入自定义域名或 IP 后点击「保存当前参数」');
    }

    function saveAdvanced(idx) {
      var item = SUB_ITEMS[idx];
      if (!item) return;
      var meta = readFormMeta(idx);
      var ccEl = document.getElementById('cc-' + idx);
      var parsedCountries = parseCountriesInput(ccEl ? ccEl.value : '');

      var targetMode = item.config.mode;
      if (targetMode === 'custom') {
        var cfgCustom = {
          mode: 'custom',
          countries: parsedCountries,
          source: meta.source,
          port: meta.port,
          setProxyIp: meta.setProxyIp,
          customText: meta.customText
        };
        persistConfig(idx, cfgCustom, '已保存「' + item.token + '」自定义配置');
        return;
      }

      if (parsedCountries.length === 0) {
        showToast('未检测到有效两位国家代码（当前为 UNKNOWN），请先点选或输入国家代码如 US,SG', true);
        return;
      }

      var cfg = {
        mode: 'country',
        countries: parsedCountries,
        source: meta.source,
        port: meta.port,
        setProxyIp: meta.setProxyIp,
        customText: meta.customText
      };
      persistConfig(idx, cfg, '已保存「' + item.token + '」：' + parsedCountries.join(', '));
    }

    async function previewIps(idx) {
      var item = SUB_ITEMS[idx];
      var box = document.getElementById('preview-' + idx);
      var meta = readFormMeta(idx);
      var ccEl = document.getElementById('cc-' + idx);
      var parsedCountries = parseCountriesInput(ccEl ? ccEl.value : '');

      var cfg = {
        mode: item.config.mode,
        countries: item.config.mode === 'country' ? (parsedCountries.length ? parsedCountries : item.config.countries) : [],
        source: meta.source,
        port: meta.port,
        setProxyIp: meta.setProxyIp,
        customText: meta.customText
      };

      box.style.display = 'block';
      box.textContent = '正在通过 Cloudflare DoH 解析当前配置...';
      var r = await apiFetch('/api/preview', {
        method: 'POST',
        body: JSON.stringify({ config: cfg })
      });
      if (!r.data || !r.data.ok) {
        box.textContent = '解析失败：' + ((r.data && r.data.error) || '未知错误');
        return;
      }
      if (r.data.mode === 'off') {
        box.textContent = '当前为「关闭/原样」模式（上游检测：' + (item.detectedLabel || 'UNKNOWN') + '），将直接原样转发上游订阅。';
        return;
      }
      var lines = [];
      lines.push('解析域名：' + (r.data.domains.length ? r.data.domains.join(', ') : '直接 IP'));
      lines.push('共生成节点：' + r.data.entries.length + ' 条');
      lines.push('----------------------------------------');
      for (var k = 0; k < r.data.entries.length; k++) {
        var e = r.data.entries[k];
        lines.push(e.host + ':' + e.port + '  #' + e.label);
      }
      box.textContent = lines.join('\\n');
    }

    function copyText(idx) {
      var url = window.location.origin + '/sub/' + encodeURIComponent(SUB_ITEMS[idx].token);
      navigator.clipboard.writeText(url).then(function() {
        showToast('已复制聚合订阅：' + url);
      }).catch(function() {
        showToast('复制失败，请手动复制', true);
      });
    }

    document.getElementById('passInput').addEventListener('keydown', function(e) {
      if (e.key === 'Enter') doLogin();
    });

    (async function init() {
      if (!getPass()) return;
      var r = await apiFetch('/api/verify', { method: 'GET' });
      if (r.data && r.data.ok) {
        document.getElementById('loginView').style.display = 'none';
        document.getElementById('mainView').style.display = 'block';
        loadSubs();
      } else {
        localStorage.removeItem(AUTH_KEY);
      }
    })();
  </script>
</body>
</html>`;

// ==========================================
// 原有前端页面（保持不变）
// ==========================================
const HTML_CONTENT = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>北拾的转换器</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            padding: 10px;
            font-size: 14px;
            line-height: 1.5;
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: rgba(255, 255, 255, 0.95);
            border-radius: 15px;
            box-shadow: 0 20px 40px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }
        .header {
            background: linear-gradient(135deg, #4f46e5, #7c3aed);
            color: white;
            text-align: center;
            padding: 20px 15px;
        }
        .header h1 { font-size: 1.8rem; margin-bottom: 8px; font-weight: 700; line-height: 1.2; }
        .header p { font-size: 0.95rem; opacity: 0.9; line-height: 1.3; }
        .content { padding: 20px 15px; }
        .input-section { margin-bottom: 25px; }
        .input-section h3 { margin-bottom: 12px; color: #374151; font-size: 1.1rem; }
        .input-group { display: flex; flex-direction: column; gap: 10px; margin-bottom: 15px; }
        @media (min-width: 400px) { .input-group { flex-direction: row; align-items: center; } }
        input[type="text"] {
            flex: 1; padding: 12px 14px; border: 2px solid #e5e7eb; border-radius: 10px;
            font-size: 16px; transition: all 0.3s ease; min-width: 0;
        }
        input[type="text"]:focus, textarea:focus {
            outline: none; border-color: #4f46e5; box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.1);
        }
        textarea {
            width: 100%; min-height: 150px; padding: 14px; border: 2px solid #e5e7eb;
            border-radius: 10px; font-size: 14px; font-family: 'Consolas', 'Monaco', monospace;
            resize: vertical; transition: all 0.3s ease; line-height: 1.4;
        }
        @media (max-width: 768px) {
            textarea { min-height: 120px; }
            #output-content { min-height: 200px; max-height: 250px; }
        }
        .btn {
            padding: 12px 20px; border: none; border-radius: 10px; font-size: 14px; font-weight: 600;
            cursor: pointer; transition: all 0.3s ease; display: inline-flex; align-items: center;
            justify-content: center; gap: 6px; min-height: 44px; white-space: nowrap; text-align: center;
        }
        @media (max-width: 480px) {
            .btn { width: 100%; padding: 14px 20px; font-size: 15px; }
            .input-group .btn { width: auto; min-width: 100px; }
        }
        .btn-primary { background: linear-gradient(135deg, #4f46e5, #7c3aed); color: white; }
        .btn-primary:hover { transform: translateY(-1px); box-shadow: 0 8px 16px rgba(79, 70, 229, 0.3); }
        .btn-success { background: linear-gradient(135deg, #10b981, #059669); color: white; }
        .btn-success:hover { transform: translateY(-1px); box-shadow: 0 8px 16px rgba(16, 185, 129, 0.3); }
        .output-section { margin-top: 25px; }
        .output-header { display: flex; flex-direction: column; gap: 12px; margin-bottom: 15px; }
        @media (min-width: 768px) { .output-header { flex-direction: row; justify-content: space-between; align-items: center; } }
        .output-header h3 { font-size: 1.1rem; color: #374151; }
        .header-controls { display: flex; flex-direction: column; gap: 10px; align-items: stretch; }
        @media (min-width: 500px) { .header-controls { flex-direction: row; align-items: center; gap: 15px; } }
        .node-count {
            background: #f3f4f6; padding: 10px 16px; border-radius: 20px; font-size: 13px;
            color: #374151; border: 2px solid #e5e7eb; text-align: center; white-space: nowrap; overflow-x: auto;
        }
        .node-count strong { color: #4f46e5; font-weight: 700; }
        .error { background: #fef2f2; border: 1px solid #fca5a5; color: #dc2626; padding: 12px 14px; border-radius: 8px; margin-top: 10px; font-size: 13px; }
        .success { background: #f0fdf4; border: 1px solid #86efac; color: #16a34a; padding: 12px 14px; border-radius: 8px; margin-top: 10px; font-size: 13px; }
        .loading { display: inline-block; width: 16px; height: 16px; border: 2px solid #f3f3f3; border-top: 2px solid #4f46e5; border-radius: 50%; animation: spin 1s linear infinite; }
        @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        .break-words { word-break: break-all; overflow-wrap: break-word; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🚀节点转换器</h1>
            <p>将 JSON 订阅转换为通用格式</p>
        </div>
        <div class="content">
            <div class="input-section">
                <h3>📥 输入订阅链接或JSON数据</h3>
                <div class="input-group">
                    <input type="text" id="subscriptionUrl" placeholder="输入订阅链接 (可选)" class="break-words">
                    <button class="btn btn-primary" onclick="fetchSubscription()">
                        <span id="fetchIcon">📡</span>
                        <span id="fetchText">获取订阅</span>
                    </button>
                </div>
                <textarea id="jsonInput" placeholder="或者直接粘贴 JSON 数据到这里..."></textarea>
                <button class="btn btn-primary" onclick="convertNodes()" style="margin-top: 15px;">🔄 转换节点</button>
            </div>
            <div class="output-section">
                <div class="output-header">
                    <h3>📤 转换结果</h3>
                    <div class="header-controls">
                        <span class="node-count" id="nodeCount">等待转换...</span>
                        <button class="btn btn-success" onclick="copyResult()">📋 一键复制全部</button>
                    </div>
                </div>
                <textarea id="output-content" placeholder="转换后的节点链接将显示在这里..." readonly></textarea>
            </div>
            <div id="message"></div>
        </div>
    </div>
    <script>
        let convertedNodes = '';
        async function fetchSubscription() {
            const url = document.getElementById('subscriptionUrl').value.trim();
            if (!url) { showMessage('请输入订阅链接', 'error'); return; }
            const fetchBtn = document.querySelector('.btn-primary');
            const fetchIcon = document.getElementById('fetchIcon');
            const fetchText = document.getElementById('fetchText');
            fetchIcon.innerHTML = '<div class="loading"></div>';
            fetchText.textContent = '获取中...';
            fetchBtn.disabled = true;
            try {
                const response = await fetch('/proxy?url=' + encodeURIComponent(url));
                if (!response.ok) throw new Error(\`HTTP \${response.status}: \${response.statusText}\`);
                document.getElementById('jsonInput').value = await response.text();
                showMessage('订阅数据获取成功！', 'success');
            } catch (error) {
                showMessage(\`获取订阅失败: \${error.message}\`, 'error');
            } finally {
                fetchIcon.textContent = '📡';
                fetchText.textContent = '获取订阅';
                fetchBtn.disabled = false;
            }
        }
        function convertNodes() {
            const input = document.getElementById('jsonInput').value.trim();
            if (!input) { showMessage('请输入 JSON 数据或订阅链接', 'error'); return; }
            try {
                const nodes = JSON.parse(input);
                if (!Array.isArray(nodes)) throw new Error('数据格式错误，应该是一个数组');
                const validNodes = [];
                let vlessCount = 0, trojanCount = 0;
                for (const node of nodes) {
                    if (!node.remarks) continue;
                    const converted = convertSingleNode(node);
                    if (converted) {
                        validNodes.push(converted);
                        if (converted.startsWith('vless://')) vlessCount++;
                        else if (converted.startsWith('trojan://')) trojanCount++;
                    }
                }
                if (validNodes.length === 0) throw new Error('没有找到有效的节点');
                convertedNodes = validNodes.join('\\n');
                document.getElementById('output-content').value = convertedNodes;
                document.getElementById('nodeCount').innerHTML = \`<span style="margin-right:10px;">总计: <strong>\${validNodes.length}</strong></span><span style="margin-right:10px;">VLESS: <strong>\${vlessCount}</strong></span><span>Trojan: <strong>\${trojanCount}</strong></span>\`;
                showMessage(\`成功转换 \${validNodes.length} 个节点！(VLESS: \${vlessCount}, Trojan: \${trojanCount})\`, 'success');
            } catch (error) {
                showMessage(\`转换失败: \${error.message}\`, 'error');
            }
        }
        function convertSingleNode(node) {
            try {
                if (!node.outbounds || !Array.isArray(node.outbounds) || node.outbounds.length === 0) return null;
                const outbound = node.outbounds[0];
                const remarks = encodeURIComponent(node.remarks || '');
                if (outbound.protocol === 'vless') return convertVlessNode(outbound, remarks);
                if (outbound.protocol === 'trojan') return convertTrojanNode(outbound, remarks);
                return null;
            } catch { return null; }
        }
        function buildParams(s) {
            const p = [];
            if (!s) return p;
            if (s.network) p.push(\`type=\${s.network}\`);
            if (s.security) p.push(\`security=\${s.security}\`);
            if (s.tlsSettings && s.tlsSettings.serverName) p.push(\`sni=\${s.tlsSettings.serverName}\`);
            if (s.wsSettings && s.wsSettings.path) p.push(\`path=\${encodeURIComponent(s.wsSettings.path)}\`);
            if (s.wsSettings && s.wsSettings.host) p.push(\`host=\${s.wsSettings.host}\`);
            return p;
        }
        function convertVlessNode(outbound, remarks) {
            const v = outbound.settings.vnext[0];
            return \`vless://\${v.users[0].id}@\${v.address}:\${v.port}?\${buildParams(outbound.streamSettings).join('&')}#\${remarks}\`;
        }
        function convertTrojanNode(outbound, remarks) {
            const s = outbound.settings.servers[0];
            const addr = s.address.replace(/^\\[|\\]$/g, '');
            return \`trojan://\${s.password}@\${addr}:\${s.port}?\${buildParams(outbound.streamSettings).join('&')}#\${remarks}\`;
        }
        function copyResult() {
            if (!convertedNodes) { showMessage('没有可复制的内容', 'error'); return; }
            navigator.clipboard.writeText(convertedNodes).then(() => {
                showMessage('复制成功！', 'success');
                const copyBtn = document.querySelector('.btn-success');
                const orig = copyBtn.innerHTML;
                copyBtn.innerHTML = '✅ 复制成功';
                setTimeout(() => { copyBtn.innerHTML = orig; }, 2000);
            }).catch(() => showMessage('复制失败，请手动复制', 'error'));
        }
        function showMessage(text, type) {
            const div = document.getElementById('message');
            div.innerHTML = \`<div class="\${type}">\${text}</div>\`;
            setTimeout(() => { div.innerHTML = ''; }, 5000);
        }
    </script>
</body>
</html>`;
