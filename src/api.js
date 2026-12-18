import {
  STATIC_USERS,
  CFG_PREFIX,
  PROXY_PASS_KEY,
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

// 受密码保护的外部代理接口（密码存放在 SUB_KV 的 __PROXY_PASS__）
async function getProxyPassword(env) {
  if (env.PROXY_PASSWORD && String(env.PROXY_PASSWORD).trim()) {
    return String(env.PROXY_PASSWORD).trim();
  }
  if (env.SUB_KV) {
    const kvPass = await env.SUB_KV.get(PROXY_PASS_KEY);
    if (kvPass && kvPass.trim()) return kvPass.trim();
  }
  return null;
}

export async function handleProxy(request, env, url) {
  const realPass = await getProxyPassword(env);
  if (!realPass) {
    return jsonResp(
      {
        ok: false,
        error: `代理接口未启用：请在 SUB_KV 中添加键 ${PROXY_PASS_KEY} 并设置密码。`,
      },
      503
    );
  }

  let provided = request.headers.get('X-Proxy-Pass') || '';
  if (provided) {
    try {
      provided = decodeURIComponent(provided).trim();
    } catch (_) {
      provided = provided.trim();
    }
  } else {
    provided = (url.searchParams.get('pass') || '').trim();
  }

  if (!provided || provided !== realPass) {
    return jsonResp({ ok: false, error: '代理密码错误或未填写' }, 401);
  }

  const targetUrl = (url.searchParams.get('url') || '').trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    return jsonResp({ ok: false, error: '无效的 URL 参数，必须以 http:// 或 https:// 开头' }, 400);
  }

  try {
    const response = await fetch(targetUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': request.headers.get('User-Agent') || 'v2rayN/6.0',
      },
    });
    const data = await response.text();
    return new Response(data, {
      status: response.status,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
        'Content-Type': response.headers.get('Content-Type') || 'text/plain; charset=utf-8',
      },
    });
  } catch (error) {
    return jsonResp({ ok: false, error: `Proxy error: ${error.message}` }, 500);
  }
}
