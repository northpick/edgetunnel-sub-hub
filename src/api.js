import {
  STATIC_USERS,
  CFG_PREFIX,
  ADMIN_PASS_KEY,
  PRESET_COUNTRIES,
  defaultConfig,
  sanitizeConfig,
  getTokenConfig,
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

// 校验登录凭证：匹配管理员密码 -> admin（查看管理全部订阅）；匹配普通 KV 键名 -> user（严格单键隔离）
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

  // 1. 优先校验管理员密码（环境变量 ADMIN_PASSWORD 或 KV 中的 __ADMIN_PASS__）
  const adminPass = await getAdminPassword(env);
  if (adminPass && token === adminPass) {
    return { ok: true, role: 'admin' };
  }

  // 2. 普通用户按 KV 键名校验（严格单键隔离）
  if (token.startsWith('__') || /[/?#]/.test(token)) {
    return { ok: false, status: 401, error: '请输入有效的订阅标识（KV 键名）或管理员密码' };
  }

  let subUrl = null;
  let storage = null;

  if (env.SUB_KV) {
    const kvVal = await env.SUB_KV.get(token);
    if (kvVal) {
      subUrl = kvVal;
      storage = 'kv';
    }
  }
  if (!subUrl && STATIC_USERS[token]) {
    subUrl = STATIC_USERS[token];
    storage = 'static';
  }

  if (!subUrl) {
    return { ok: false, status: 401, error: `未找到标识「${token}」对应的订阅，或管理员密码错误` };
  }

  return { ok: true, role: 'user', token, url: subUrl, storage };
}

async function listAllSubscriptions(env) {
  const map = new Map();

  // 先加载静态兜底配置
  for (const [k, v] of Object.entries(STATIC_USERS)) {
    if (!k || k.startsWith('__')) continue;
    map.set(k, { token: k, url: v, storage: 'static' });
  }

  // 再读取 SUB_KV 中全部非系统键（自动分页）
  if (env.SUB_KV) {
    let cursor = undefined;
    for (let page = 0; page < 20; page++) {
      const res = await env.SUB_KV.list({ cursor, limit: 1000 });
      const keys = Array.isArray(res.keys) ? res.keys : [];
      const userKeys = keys.map((k) => k.name).filter((name) => name && !name.startsWith('__'));
      const values = await Promise.all(userKeys.map((name) => env.SUB_KV.get(name)));
      userKeys.forEach((name, idx) => {
        if (values[idx]) {
          map.set(name, { token: name, url: values[idx], storage: 'kv' });
        }
      });
      if (res.list_complete || !res.cursor) break;
      cursor = res.cursor;
    }
  }

  return Array.from(map.values()).sort((a, b) => a.token.localeCompare(b.token));
}

async function hydrateItem(env, entry, shouldDetect) {
  const cfg = (await getTokenConfig(env, entry.token)) || defaultConfig();
  const detected = shouldDetect
    ? await detectUpstreamCountries(entry.url)
    : { countries: [], label: 'UNKNOWN', kind: 'unknown' };

  return {
    token: entry.token,
    url: entry.url,
    storage: entry.storage,
    config: cfg,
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
      const allEntries = await listAllSubscriptions(env);
      const items = await Promise.all(allEntries.map((e) => hydrateItem(env, e, shouldDetect)));
      return jsonResp({
        ok: true,
        role: 'admin',
        hasKv: Boolean(env.SUB_KV),
        presets: PRESET_COUNTRIES,
        items,
      });
    }

    const single = await hydrateItem(
      env,
      { token: auth.token, url: auth.url, storage: auth.storage },
      shouldDetect
    );
    return jsonResp({
      ok: true,
      role: 'user',
      hasKv: Boolean(env.SUB_KV),
      presets: PRESET_COUNTRIES,
      items: [single],
      item: single,
    });
  }

  // 保存订阅国家/数量配置（user 强制锁定自身 token，admin 可指定任意 token）
  if (url.pathname === '/api/config' && request.method === 'POST') {
    if (!env.SUB_KV) {
      return jsonResp({ ok: false, error: '未绑定 SUB_KV，无法保存配置' }, 500);
    }
    const body = await request.json().catch(() => null);
    let targetToken = auth.role === 'admin'
      ? String((body && body.token) || '').trim()
      : auth.token;

    if (!targetToken || targetToken.startsWith('__') || /[/?#]/.test(targetToken)) {
      return jsonResp({ ok: false, error: '无效的订阅标识' }, 400);
    }

    const sanitized = sanitizeConfig(body && body.config ? body.config : {});
    await env.SUB_KV.put(CFG_PREFIX + targetToken, JSON.stringify(sanitized));
    return jsonResp({ ok: true, token: targetToken, config: sanitized });
  }

  // 管理员专属：新增或更新订阅链接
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

    await env.SUB_KV.put(token, subUrl);
    return jsonResp({ ok: true, token, url: subUrl });
  }

  // 管理员专属：删除订阅及其独立配置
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
