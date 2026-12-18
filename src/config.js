// 兜底静态配置（KV 中查不到时使用）
export const STATIC_USERS = {
  // "demo": "https://example.pages.dev/sub?token=your_token",
};

// KV 保留键与旧版配置前缀（用于自动兼容与清理）
export const CFG_PREFIX = '__cfg__:';
export const ADMIN_PASS_KEY = '__ADMIN_PASS__';

// 常用国家预设
export const PRESET_COUNTRIES = [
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

export const CN_NAME_TO_CC = [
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

export const IATA_TO_CC = {
  NRT: 'JP', KIX: 'JP', HND: 'JP',
  LAX: 'US', SJC: 'US', SEA: 'US', IAD: 'US', ORD: 'US', DFW: 'US', EWR: 'US', MIA: 'US', ATL: 'US', DEN: 'US', PHX: 'US',
  SIN: 'SG', HKG: 'HK', ICN: 'KR', TPE: 'TW', KHH: 'TW',
  LHR: 'GB', MAN: 'GB', FRA: 'DE', MUC: 'DE', AMS: 'NL', ZRH: 'CH',
  CDG: 'FR', MRS: 'FR', YYZ: 'CA', YVR: 'CA', SYD: 'AU', MEL: 'AU',
  RIX: 'LV', IST: 'TR', BOM: 'IN', MAA: 'IN', KUL: 'MY', BKK: 'TH', SGN: 'VN', MNL: 'PH',
};

export const KNOWN_CC_SET = new Set([
  'JP', 'US', 'SG', 'HK', 'KR', 'TW', 'CH', 'GB', 'UK', 'DE', 'NL', 'LV',
  'CA', 'FR', 'AU', 'TR', 'IN', 'MY', 'TH', 'VN', 'PH', 'RU', 'IT', 'ES',
  'SE', 'FI', 'PL', 'BR', 'AR', 'MX', 'AE', 'ZA', 'IE', 'AT', 'BE', 'NO',
  'DK', 'CZ', 'RO', 'UA', 'BG', 'LU', 'PT', 'GR', 'IL', 'NZ',
]);

export function defaultConfig() {
  return {
    mode: 'off',       // 'off' | 'country' | 'custom'
    countries: [],     // 多选国家，不默认 JP
    source: 'cmliu',   // 'cmliu' | 'fxxk' | 'both'
    customText: '',
    port: 443,
    limit: 50,         // 每国抓取上限（custom 模式为总上限），0 表示不限制
    shuffle: true,     // 超过上限时随机抽样
    setProxyIp: true,
    sameEntryExit: true, // 出入口 IP 一致（false 时入口走低延迟优选地址，反代 IP 仅写入 proxyip）
    entryHost: '',       // 低延迟入口优选域名或 IP（留空沿用上游模板原入口）
  };
}

export function parseCountryList(input) {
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

export function sanitizeConfig(raw) {
  const base = defaultConfig();
  if (!raw || typeof raw !== 'object') return base;

  let mode = ['off', 'country', 'custom'].includes(raw.mode) ? raw.mode : 'off';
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

  let limit = base.limit;
  if (raw.limit !== undefined && raw.limit !== null && raw.limit !== '') {
    const limitNum = parseInt(raw.limit, 10);
    if (Number.isInteger(limitNum) && limitNum >= 0 && limitNum <= 200) {
      limit = limitNum;
    }
  }

  const shuffle = raw.shuffle !== false;
  const setProxyIp = raw.setProxyIp !== false;
  const sameEntryExit = raw.sameEntryExit !== false;
  const entryHost = typeof raw.entryHost === 'string' ? raw.entryHost.trim().slice(0, 255) : '';

  return { mode, countries, source, customText, port, limit, shuffle, setProxyIp, sameEntryExit, entryHost };
}

// 解析单条 KV 值：支持新版合并 JSON { url, config }，并无缝兼容旧版纯 URL 字符串
export function parseSubRecord(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{')) {
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj.url === 'string' && obj.url.trim()) {
        return {
          url: obj.url.trim(),
          config: sanitizeConfig(obj.config || {}),
          isLegacy: false,
        };
      }
    } catch (_) {
      return null;
    }
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return {
      url: trimmed,
      config: null,
      isLegacy: true,
    };
  }

  return null;
}

export function serializeSubRecord(url, config) {
  return JSON.stringify({
    url: String(url || '').trim(),
    config: sanitizeConfig(config || {}),
  });
}

export function applyConfigOverrides(cfg, overrideCc = null, overrideLimit = null) {
  let merged = cfg ? { ...cfg } : null;

  if (overrideCc && overrideCc.trim()) {
    const overrideList = parseCountryList(overrideCc);
    if (overrideList.length > 0) {
      merged = {
        ...(merged || defaultConfig()),
        mode: 'country',
        countries: overrideList,
      };
    }
  }

  if (merged && overrideLimit !== null && overrideLimit !== '') {
    const n = parseInt(overrideLimit, 10);
    if (Number.isInteger(n) && n >= 0 && n <= 200) {
      merged.limit = n;
    }
  }

  return merged ? sanitizeConfig(merged) : null;
}

// 单次读取订阅链接与配置（新版单键只需 1 次 KV 读取；旧版纯 URL 自动回退读 __cfg__:）
export async function getSubRecord(env, token, overrideCc = null, overrideLimit = null) {
  let record = null;
  let storage = null;

  if (env.SUB_KV) {
    const raw = await env.SUB_KV.get(token);
    if (raw) {
      record = parseSubRecord(raw);
      if (record) storage = 'kv';
    }
  }

  if (!record && STATIC_USERS[token]) {
    record = parseSubRecord(STATIC_USERS[token]);
    if (record) storage = 'static';
  }

  if (!record) return null;

  let baseCfg = record.config;
  if (!baseCfg && env.SUB_KV) {
    try {
      const legacyRaw = await env.SUB_KV.get(CFG_PREFIX + token);
      if (legacyRaw) baseCfg = sanitizeConfig(JSON.parse(legacyRaw));
    } catch (_) {
      baseCfg = null;
    }
  }

  const finalCfg = applyConfigOverrides(baseCfg || defaultConfig(), overrideCc, overrideLimit);

  return {
    token,
    url: record.url,
    storage,
    config: finalCfg || defaultConfig(),
    isLegacy: record.isLegacy,
  };
}
