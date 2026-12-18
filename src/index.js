import { STATIC_USERS, getTokenConfig } from './config.js';
import { handleManagerApi } from './api.js';
import {
  resolveConfigEntries,
  tryParseBpbJsonArray,
  convertParsedBpbNodes,
  rewriteEdgeTunnelSub,
} from './sub.js';
import { toBase64Utf8 } from './utils.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 1. CORS 预检
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Sub-Token',
        },
      });
    }

    // 2. 兼容旧路径 /manager -> 重定向到根路径 /
    if (url.pathname === '/manager' || url.pathname === '/manager/') {
      return Response.redirect(new URL('/', url.origin).toString(), 302);
    }

    // 3. 管理面板隔离 API (/api/*)
    if (url.pathname.startsWith('/api/')) {
      return handleManagerApi(request, env, url);
    }

    // 4. 优选 IP 纯文本接口 (/ips/标识?cc=US,JP&limit=50)
    if (url.pathname.startsWith('/ips/')) {
      const token = decodeURIComponent(url.pathname.slice(5)).trim();
      if (!token || token.startsWith('__')) {
        return new Response('Missing or invalid token', { status: 400 });
      }

      const cfg = await getTokenConfig(
        env,
        token,
        url.searchParams.get('cc'),
        url.searchParams.get('limit')
      );
      if (!cfg || cfg.mode === 'off') {
        return new Response('# 当前标识未开启国家切换，请在管理面板中设置', {
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }

      const resolved = await resolveConfigEntries(cfg);
      const lines = resolved.entries.map((e) => `${e.host}:${e.port}#${e.label}`);
      return new Response(lines.join('\n'), {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    // 5. 统一订阅入口 (/sub/标识?pass=1&cc=US,JP&limit=50&b64=1)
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
        const respHeaders = new Headers({ 'Cache-Control': 'no-store' });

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

        // 5.1 BPB JSON 数组转换（保持兼容）
        const bpbNodes = forcePass ? null : tryParseBpbJsonArray(rawText);
        if (bpbNodes) {
          const convertedText = convertParsedBpbNodes(bpbNodes);
          respHeaders.set('Content-Type', 'text/plain; charset=utf-8');
          const isBase64 = url.searchParams.get('b64') === '1';
          const body = isBase64 ? toBase64Utf8(convertedText) : convertedText;
          return new Response(body, { headers: respHeaders });
        }

        // 5.2 EdgeTunnel 多国与数量重写
        if (!forcePass) {
          const cfg = await getTokenConfig(
            env,
            token,
            url.searchParams.get('cc'),
            url.searchParams.get('limit')
          );
          if (cfg && cfg.mode && cfg.mode !== 'off') {
            const rewritten = await rewriteEdgeTunnelSub(
              rawText,
              cfg,
              url.searchParams.get('b64')
            );
            if (rewritten !== null) {
              respHeaders.set('Content-Type', 'text/plain; charset=utf-8');
              return new Response(rewritten, { status: 200, headers: respHeaders });
            }
          }
        }

        // 5.3 默认原样转发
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

    // 6. 静态资源兜底（/ 即管理面板）
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
