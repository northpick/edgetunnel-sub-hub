import {
  STATIC_USERS,
  CFG_PREFIX,
  ADMIN_PASS_KEY,
  PRESET_COUNTRIES,
  defaultConfig,
  sanitizeConfig,
  parseSubRecord,
  serializeSubRecord,
  getSubRecord,
} from './config.js';
import { detectUpstreamCountries } from './detect.js';
import { resolveConfigEntries } from './sub.js';
import { jsonResp } from './utils.js';

async function getAdminPassword(env) {
  if (env.ADMIN_PASSWORD && String(env.ADMIN_PASSWORD).trim()) {
    return String(env.ADMIN_PASSWORD).trim();
  }
  if (env.SUB_KV) {
    const kvPass = await env.SUB_KV.get(ADMIN_PASS_KEY);
    if (kvPass && kvPass.trim()) return kvPass.trim();
  }
  return null;
}

// 校验登录凭证：匹配管理员密码 -> admin；匹配普通 KV 键名 -> user（严格单键隔离）
async function verifyAuth(request, env) {
  let rawToken = request.headers.get('X-Sub-Token') || '';
  if (!rawToken) {
    const auth = request.headers.get('Authorization') || '';
    if (auth.startsWith('Bearer ')) rawToken = auth.slice(7);
  }

  let token = '';
  try {
    token = decodeURIComponent(rawToken).trim();
  } catch (_) {
    token = rawToken.trim();
  }

  if (!token) {
    return { ok: false, status: 401, error: '请输入订阅标识（KV 键名）或管理员密码' };
  }

  const adminPass = await getAdminPassword(env);
  if (adminPass && token === adminPass) {
    return { ok: true, role: 'admin' };
  }

  if (token.startsWith('__') || /[/?#]/.test(token)) {
    return { ok: false, status: 401, error: '请输入有效的订阅标识（KV 键名）或管理员密码' };
  }

  const rec = await getSubRecord(env, token);
  if (!rec) {
    return { ok: false, status: 401, error: `未找到标识「${token}」对应的订阅，或管理员密码错误` };
  }

  return { ok: true, role: 'user', record: rec };
}

async function listAllSubscriptions(env) {
  const map = new Map();
  let legacyCfgKeys = [];

  for (const [k, v] of Object.entries(STATIC_USERS)) {
    if (!k || k.startsWith('__')) continue;
    const rec = parseSubRecord(v);
    if (rec) {
      map.set(k, {
        token: k,
        url: rec.url,
        config: rec.config || defaultConfig(),
        storage: 'static',
        isLegacy: false,
      });
    }
  }

  if (env.SUB_KV) {
    const allKeyNames = [];
    let cursor = undefined;
    for (let page = 0; page < 20; page++) {
      const res = await env.SUB_KV.list({ cursor, limit: 1000 });
      const keys = Array.isArray(res.keys) ? res.keys : [];
      for (const k of keys) {
        if (k && k.name) allKeyNames.push(k.name);
      }
      if (res.list_complete || !res.cursor) break;
      cursor = res.cursor;
    }

    legacyCfgKeys = allKeyNames.filter((name) => name.startsWith(CFG_PREFIX));
    const userKeys = allKeyNames.filter((name) => !name.startsWith('__'));

    const legacyCfgMap = new Map();
    if (legacyCfgKeys.length > 0) {
      const legacyVals = await Promise.all(legacyCfgKeys.map((name) => env.SUB_KV.get(name)));
      legacyCfgKeys.forEach((name, idx) => {
        if (!legacyVals[idx]) return;
        try {
          legacyCfgMap.set(name.slice(CFG_PREFIX.length), sanitizeConfig(JSON.parse(legacyVals[idx])));
        } catch (_) {
          // 忽略损坏的旧配置
        }
      });
    }

    const values = await Promise.all(userKeys.map((name) => env.SUB_KV.get(name)));
    userKeys.forEach((name, idx) => {
      const rec = parseSubRecord(values[idx]);
      if (!rec) return;
      const cfg = rec.config || legacyCfgMap.get(name) || defaultConfig();
      map.set(name, {
        token: name,
        url: rec.url,
        config: cfg,
        storage: 'kv',
        isLegacy: rec.isLegacy || legacyCfgMap.has(name),
      });
    });
  }

  const entries = Array.from(map.values()).sort((a, b) => a.token.localeCompare(b.token));
  const legacyCount = entries.filter((e) => e.isLegacy).length + legacyCfgKeys.length;
  return { entries, legacyCfgKeys, legacyCount };
}

async function hydrateItem(entry, shouldDetect) {
  const detected = shouldDetect
    ? await detectUpstreamCountries(entry.url)
    : { countries: [], label: 'UNKNOWN', kind: 'unknown' };

  return {
    token: entry.token,
    url: entry.url,
    storage: entry.storage,
    config: entry.config || defaultConfig(),
    isLegacy: Boolean(entry.isLegacy),
    detectedCountries: detected.countries,
    detectedLabel: detected.label,
    detectedKind: detected.kind,
  };
}

export async function handleManagerApi(request, env, url) {
  const auth = await verifyAuth(request, env);
  if (!auth.ok) {
    return jsonResp({ ok: false, error: auth.error }, auth.status);
  }

  // 获取订阅列表与配置（admin 返回全部，user 仅返回自身）
  if (url.pathname === '/api/me' && request.method === 'GET') {
    const shouldDetect = url.searchParams.get('detect') !== '0';

    if (auth.role === 'admin') {
      const { entries, legacyCount } = await listAllSubscriptions(env);
      const items = await Promise.all(entries.map((e) => hydrateItem(e, shouldDetect)));
      return jsonResp({
        ok: true,
        role: 'admin',
        hasKv: Boolean(env.SUB_KV),
        legacyCount,
        presets: PRESET_COUNTRIES,
        items,
      });
    }

    const single = await hydrateItem(auth.record, shouldDetect);
    return jsonResp({
      ok: true,
      role: 'user',
      hasKv: Boolean(env.SUB_KV),
      legacyCount: 0,
      presets: PRESET_COUNTRIES,
      items: [single],
      item: single,
    });
  }

  // 保存订阅国家/数量配置（合并写入单个 KV 键，并自动清理旧 __cfg__: 键）
  if (url.pathname === '/api/config' && request.method === 'POST') {
    if (!env.SUB_KV) {
      return jsonResp({ ok: false, error: '未绑定 SUB_KV，无法保存配置' }, 500);
    }
    const body = await request.json().catch(() => null);
    const targetToken = auth.role === 'admin'
      ? String((body && body.token) || '').trim()
      : auth.record.token;

    if (!targetToken || targetToken.startsWith('__') || /[/?#]/.test(targetToken)) {
      return jsonResp({ ok: false, error: '无效的订阅标识' }, 400);
    }

    const existing = await getSubRecord(env, targetToken);
    if (!existing) {
      return jsonResp({ ok: false, error: `未找到标识「${targetToken}」对应的订阅` }, 404);
    }

    const sanitized = sanitizeConfig(body && body.config ? body.config : {});
    await env.SUB_KV.put(targetToken, serializeSubRecord(existing.url, sanitized));
    // 自动清理该标识残留的旧 __cfg__: 键
    await env.SUB_KV.delete(CFG_PREFIX + targetToken);
    return jsonResp({ ok: true, token: targetToken, config: sanitized });
  }

  // 管理员专属：新增或更新订阅链接（保留已有国家配置，统一存为合并 JSON）
  if (url.pathname === '/api/sub' && request.method === 'POST') {
    if (auth.role !== 'admin') {
      return jsonResp({ ok: false, error: '仅管理员可执行此操作' }, 403);
    }
    if (!env.SUB_KV) {
      return jsonResp({ ok: false, error: '未绑定 SUB_KV，无法写入订阅' }, 500);
    }
    const body = await request.json().catch(() => null);
    const token = String((body && body.token) || '').trim();
    const subUrl = String((body && body.url) || '').trim();

    if (!token || token.startsWith('__') || /[/?#\s]/.test(token)) {
      return jsonResp({ ok: false, error: '标识不能以 __ 开头，且不能包含空格或 / ? #' }, 400);
    }
    if (!/^https?:\/\//i.test(subUrl)) {
      return jsonResp({ ok: false, error: '订阅链接必须以 http:// 或 https:// 开头' }, 400);
    }

    const existing = await getSubRecord(env, token);
    const cfg = existing && existing.config ? existing.config : defaultConfig();
    await env.SUB_KV.put(token, serializeSubRecord(subUrl, cfg));
    await env.SUB_KV.delete(CFG_PREFIX + token);
    return jsonResp({ ok: true, token, url: subUrl, config: cfg });
  }

  // 管理员专属：删除订阅（同时清理旧 __cfg__: 键）
  if (url.pathname === '/api/sub' && request.method === 'DELETE') {
    if (auth.role !== 'admin') {
      return jsonResp({ ok: false, error: '仅管理员可执行此操作' }, 403);
    }
    if (!env.SUB_KV) {
      return jsonResp({ ok: false, error: '未绑定 SUB_KV，无法删除订阅' }, 500);
    }
    const body = await request.json().catch(() => null);
    const token = String(
      url.searchParams.get('token') || (body && body.token) || ''
    ).trim();

    if (!token || token.startsWith('__')) {
      return jsonResp({ ok: false, error: '无效的订阅标识' }, 400);
    }

    await env.SUB_KV.delete(token);
    await env.SUB_KV.delete(CFG_PREFIX + token);
    return jsonResp({ ok: true, token });
  }

  // 管理员专属：一键将所有旧版纯 URL 与 __cfg__: 键合并精简为单键 JSON
  if (url.pathname === '/api/migrate' && request.method === 'POST') {
    if (auth.role !== 'admin') {
      return jsonResp({ ok: false, error: '仅管理员可执行此操作' }, 403);
    }
    if (!env.SUB_KV) {
      return jsonResp({ ok: false, error: '未绑定 SUB_KV' }, 500);
    }

    const { entries, legacyCfgKeys } = await listAllSubscriptions(env);
    let mergedCount = 0;
    for (const e of entries) {
      if (e.storage === 'kv' && e.isLegacy) {
        await env.SUB_KV.put(e.token, serializeSubRecord(e.url, e.config));
        mergedCount++;
      }
    }
    for (const cfgKey of legacyCfgKeys) {
      await env.SUB_KV.delete(cfgKey);
    }

    return jsonResp({
      ok: true,
      mergedCount,
      deletedLegacyCfgCount: legacyCfgKeys.length,
    });
  }

  // 预览当前配置解析出的 IP 列表与数量截断结果
  if (url.pathname === '/api/preview' && request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const cfg = sanitizeConfig(body && body.config ? body.config : {});
    if (cfg.mode === 'off') {
      return jsonResp({ ok: true, mode: 'off', domains: [], entries: [], totalResolved: 0 });
    }
    const resolved = await resolveConfigEntries(cfg);
    return jsonResp({
      ok: true,
      mode: cfg.mode,
      domains: resolved.domains,
      entries: resolved.entries,
      totalResolved: resolved.totalResolved,
      limit: cfg.limit,
    });
  }

  return jsonResp({ ok: false, error: 'Unknown API endpoint' }, 404);
}
