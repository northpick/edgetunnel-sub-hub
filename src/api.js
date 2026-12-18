import {
  STATIC_USERS,
  CFG_PREFIX,
  PRESET_COUNTRIES,
  defaultConfig,
  sanitizeConfig,
  getTokenConfig,
} from './config.js';
import { detectUpstreamCountries } from './detect.js';
import { resolveConfigEntries } from './sub.js';
import { jsonResp } from './utils.js';

// 从请求头读取并校验当前登录的 KV 订阅标识（严格单键隔离）
async function verifyScopedToken(request, env) {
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

  if (!token || token.startsWith('__') || /[/?#]/.test(token)) {
    return { ok: false, status: 401, error: '请输入有效的订阅标识（KV 键名）' };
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
    return { ok: false, status: 401, error: `未找到标识「${token}」对应的订阅链接` };
  }

  return { ok: true, token, url: subUrl, storage };
}

export async function handleManagerApi(request, env, url) {
  const auth = await verifyScopedToken(request, env);
  if (!auth.ok) {
    return jsonResp({ ok: false, error: auth.error }, auth.status);
  }

  // 获取当前已登录标识的订阅信息、独立配置及上游国家检测
  if (url.pathname === '/api/me' && request.method === 'GET') {
    const cfg = (await getTokenConfig(env, auth.token)) || defaultConfig();
    const shouldDetect = url.searchParams.get('detect') !== '0';
    const detected = shouldDetect
      ? await detectUpstreamCountries(auth.url)
      : { countries: [], label: 'UNKNOWN', kind: 'unknown' };

    return jsonResp({
      ok: true,
      hasKv: Boolean(env.SUB_KV),
      presets: PRESET_COUNTRIES,
      item: {
        token: auth.token,
        url: auth.url,
        storage: auth.storage,
        config: cfg,
        detectedCountries: detected.countries,
        detectedLabel: detected.label,
        detectedKind: detected.kind,
      },
    });
  }

  // 仅允许保存当前登录标识自身的配置，忽略请求体中的其他 token
  if (url.pathname === '/api/config' && request.method === 'POST') {
    if (!env.SUB_KV) {
      return jsonResp({ ok: false, error: '未绑定 SUB_KV，无法保存配置' }, 500);
    }
    const body = await request.json().catch(() => null);
    const sanitized = sanitizeConfig(body && body.config ? body.config : {});
    await env.SUB_KV.put(CFG_PREFIX + auth.token, JSON.stringify(sanitized));
    return jsonResp({ ok: true, token: auth.token, config: sanitized });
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
