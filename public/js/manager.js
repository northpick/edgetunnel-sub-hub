const TOKEN_STORAGE_KEY = 'et_scoped_token';
let PRESETS = [];
let CURRENT_ITEM = null;
let saveTimer = null;
let toastTimer = null;

function getToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
}

function showToast(msg, isErr) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = isErr ? 'toast err' : 'toast';
  el.style.display = 'block';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3200);
}

async function apiFetch(path, options = {}) {
  const headers = Object.assign({}, options.headers || {}, {
    'X-Sub-Token': encodeURIComponent(getToken()),
  });
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({ ok: false, error: '响应解析失败' }));
  return { status: res.status, data };
}

async function doLogin() {
  const input = document.getElementById('tokenInput').value.trim();
  const errEl = document.getElementById('loginErr');
  errEl.textContent = '';

  if (!input) {
    errEl.textContent = '请输入订阅标识（KV 键名）';
    return;
  }

  localStorage.setItem(TOKEN_STORAGE_KEY, input);
  const r = await apiFetch('/api/me?detect=0', { method: 'GET' });
  if (r.data && r.data.ok) {
    document.getElementById('loginView').style.display = 'none';
    document.getElementById('mainView').style.display = 'block';
    document.getElementById('currentTokenTitle').textContent = r.data.item.token;
    loadCurrentSub();
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    errEl.textContent = (r.data && r.data.error) || '登录失败';
  }
}

function logout() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  CURRENT_ITEM = null;
  document.getElementById('mainView').style.display = 'none';
  document.getElementById('loginView').style.display = 'block';
  document.getElementById('tokenInput').value = '';
  document.getElementById('loginErr').textContent = '';
}

async function loadCurrentSub() {
  const container = document.getElementById('subContainer');
  container.innerHTML = '<div class="card empty">正在读取配置并自动检测上游国家...</div>';

  const r = await apiFetch('/api/me', { method: 'GET' });
  if (r.status === 401) {
    const errMsg = (r.data && r.data.error) || '标识无效，请重新输入';
    logout();
    document.getElementById('loginErr').textContent = errMsg;
    return;
  }
  if (!r.data || !r.data.ok) {
    container.innerHTML = `<div class="card empty">加载失败：${escapeHtml((r.data && r.data.error) || '未知错误')}</div>`;
    return;
  }

  PRESETS = r.data.presets || [];
  CURRENT_ITEM = r.data.item;
  document.getElementById('currentTokenTitle').textContent = CURRENT_ITEM.token;
  renderCard();
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseCountriesInput(val) {
  const parts = String(val || '').split(/[\s,，;/|+]+/);
  const out = [];
  const seen = new Set();
  for (const raw of parts) {
    const c = raw.trim().toUpperCase();
    if (!c || c === 'UNKNOWN' || c === 'UNKNOW') continue;
    if (/^[A-Z]{2}$/.test(c) && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  }
  return out;
}

function getStatusText(item) {
  const cfg = item.config || {};
  const limitLabel = cfg.limit > 0 ? `上限 ${cfg.limit}` : '不限数量';
  if (cfg.mode === 'custom') return `已生效：自定义 (${limitLabel})`;
  if (cfg.mode === 'country' && cfg.countries && cfg.countries.length > 0) {
    return `已生效：${cfg.countries.join(', ')} · ${limitLabel}`;
  }
  return '原样转发（未重写）';
}

function getCountryInputDisplay(item) {
  const cfg = item.config || {};
  if (cfg.mode === 'country' && cfg.countries && cfg.countries.length > 0) {
    return cfg.countries.join(',');
  }
  return item.detectedLabel || 'UNKNOWN';
}

function renderCard() {
  const container = document.getElementById('subContainer');
  if (!CURRENT_ITEM) return;

  const item = CURRENT_ITEM;
  const cfg = item.config || {};
  const selectedList = Array.isArray(cfg.countries) ? cfg.countries : [];
  const subFullUrl = `${window.location.origin}/sub/${encodeURIComponent(item.token)}`;
  const isOn = cfg.mode !== 'off';
  const detectedText = item.detectedKind === 'bpb'
    ? 'UNKNOWN (BPB跳过)'
    : (item.detectedLabel || 'UNKNOWN');
  const limitVal = Number.isInteger(cfg.limit) ? cfg.limit : 10;

  let pillsHtml = `
    <button class="pill ${cfg.mode === 'off' ? 'off-active' : ''}" onclick="turnOffRewrite()">关闭/原样</button>
  `;
  for (const p of PRESETS) {
    const isSel = cfg.mode === 'country' && selectedList.includes(p.code);
    pillsHtml += `
      <button class="pill ${isSel ? 'active' : ''}" onclick="toggleCountry('${p.code}')">
        ${isSel ? '✓ ' : ''}${escapeHtml(p.name)} ${p.code}
      </button>
    `;
  }
  pillsHtml += `
    <button class="pill ${cfg.mode === 'custom' ? 'active' : ''}" onclick="switchCustomMode()">自定义域名/IP</button>
  `;

  container.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div class="token-title">
          <span class="token-name">${escapeHtml(item.token)}</span>
          <span class="badge">${item.storage === 'kv' ? 'KV' : '静态配置'}</span>
          <span class="badge badge-detect">上游检测：${escapeHtml(detectedText)}</span>
          <span class="badge ${isOn ? 'badge-on' : 'badge-off'}">${escapeHtml(getStatusText(item))}</span>
        </div>
        <div class="actions">
          <button class="btn btn-sm btn-primary" onclick="copySubUrl()">复制聚合订阅</button>
          <button class="btn btn-sm" onclick="previewIps()">预览当前 IP</button>
        </div>
      </div>

      <div class="url-row">
        <div>聚合地址：<code>${escapeHtml(subFullUrl)}</code></div>
        <div>上游来源：${escapeHtml(item.url)}</div>
      </div>

      <div class="section-label">优选国家（可多选，点选后自动保存）</div>
      <div class="pills">${pillsHtml}</div>

      <div class="adv-grid">
        <div class="field">
          <label>域名来源</label>
          <select id="srcSelect">
            <option value="cmliu" ${cfg.source === 'cmliu' ? 'selected' : ''}>CMLiussss (ProxyIP.国家.CMLiussss.net)</option>
            <option value="fxxk" ${cfg.source === 'fxxk' ? 'selected' : ''}>fxxk.dedyn.io (备用池)</option>
            <option value="both" ${cfg.source === 'both' ? 'selected' : ''}>双源合并 (IP 数量最多)</option>
          </select>
        </div>

        <div class="field">
          <label>国家代码（逗号分隔多选）</label>
          <input type="text" id="ccInput" value="${escapeHtml(getCountryInputDisplay(item))}" placeholder="UNKNOWN 或填入如 US,JP">
        </div>

        <div class="field">
          <label>每国抓取 IP 上限（0 = 不限制）</label>
          <input type="number" id="limitInput" min="0" max="200" value="${limitVal}">
        </div>

        <div class="field">
          <label>端口（反代通常 443）</label>
          <input type="number" id="portInput" min="1" max="65535" value="${cfg.port || 443}">
        </div>
      </div>

      <div class="checks-row">
        <div class="check-group">
          <label class="checkbox-row">
            <input type="checkbox" id="shuffleCheck" ${cfg.shuffle !== false ? 'checked' : ''}>
            <span>超限时随机抽样（更新订阅自动换新 IP）</span>
          </label>
          <label class="checkbox-row">
            <input type="checkbox" id="pyipCheck" ${cfg.setProxyIp !== false ? 'checked' : ''}>
            <span>同时写入路径 proxyip</span>
          </label>
        </div>
        <button class="btn btn-success btn-sm" onclick="saveAdvanced()">保存当前参数</button>
      </div>

      <div id="customWrap" style="margin-top:12px;display:${cfg.mode === 'custom' ? 'block' : 'none'};">
        <div class="field">
          <label>自定义反代域名或 IP（每行一条，支持 域名、IP、IP:端口#备注）</label>
          <textarea id="customText" rows="3" placeholder="ProxyIP.US.CMLiussss.net&#10;1.2.3.4:443#自选">${escapeHtml(cfg.customText || '')}</textarea>
        </div>
      </div>

      <div id="previewBox" class="preview-box"></div>
    </div>
  `;
}

function readFormMeta() {
  const prev = (CURRENT_ITEM && CURRENT_ITEM.config) || {};
  const srcEl = document.getElementById('srcSelect');
  const limitEl = document.getElementById('limitInput');
  const portEl = document.getElementById('portInput');
  const shuffleEl = document.getElementById('shuffleCheck');
  const pyipEl = document.getElementById('pyipCheck');
  const customEl = document.getElementById('customText');

  const parsedLimit = limitEl ? parseInt(limitEl.value, 10) : prev.limit;
  const limit = Number.isInteger(parsedLimit) && parsedLimit >= 0 && parsedLimit <= 200 ? parsedLimit : 10;

  return {
    source: srcEl ? srcEl.value : (prev.source || 'cmliu'),
    limit,
    port: parseInt(portEl ? portEl.value : (prev.port || 443), 10) || 443,
    shuffle: shuffleEl ? shuffleEl.checked : prev.shuffle !== false,
    setProxyIp: pyipEl ? pyipEl.checked : prev.setProxyIp !== false,
    customText: customEl ? customEl.value : (prev.customText || ''),
  };
}

function scheduleAutoSave(tip) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    persistConfig(CURRENT_ITEM.config, tip);
  }, 350);
}

async function persistConfig(cfg, tip) {
  const r = await apiFetch('/api/config', {
    method: 'POST',
    body: JSON.stringify({ config: cfg }),
  });
  if (r.data && r.data.ok) {
    CURRENT_ITEM.config = r.data.config;
    renderCard();
    showToast(tip || '配置已保存，去客户端更新订阅即可');
  } else {
    showToast((r.data && r.data.error) || '保存失败', true);
  }
}

function toggleCountry(code) {
  if (!CURRENT_ITEM) return;
  const meta = readFormMeta();
  const list = (CURRENT_ITEM.config.mode === 'country' && Array.isArray(CURRENT_ITEM.config.countries))
    ? CURRENT_ITEM.config.countries.slice()
    : [];
  const idx = list.indexOf(code);
  if (idx === -1) list.push(code);
  else list.splice(idx, 1);

  CURRENT_ITEM.config = {
    mode: list.length > 0 ? 'country' : 'off',
    countries: list,
    ...meta,
  };
  renderCard();

  const tip = list.length > 0
    ? `已保存国家：${list.join(', ')}（每国上限 ${meta.limit === 0 ? '不限' : meta.limit}）`
    : '已取消全部国家，恢复原样转发';
  scheduleAutoSave(tip);
}

function turnOffRewrite() {
  if (!CURRENT_ITEM) return;
  const meta = readFormMeta();
  const cfg = { mode: 'off', countries: [], ...meta };
  CURRENT_ITEM.config = cfg;
  renderCard();
  persistConfig(cfg, '已关闭重写（恢复原样转发）');
}

function switchCustomMode() {
  if (!CURRENT_ITEM) return;
  CURRENT_ITEM.config.mode = 'custom';
  renderCard();
  const box = document.getElementById('customText');
  if (box) box.focus();
  showToast('请输入自定义域名或 IP 后点击「保存当前参数」');
}

function saveAdvanced() {
  if (!CURRENT_ITEM) return;
  const meta = readFormMeta();
  const ccEl = document.getElementById('ccInput');
  const parsedCountries = parseCountriesInput(ccEl ? ccEl.value : '');

  if (CURRENT_ITEM.config.mode === 'custom') {
    persistConfig({ mode: 'custom', countries: parsedCountries, ...meta }, '已保存自定义配置');
    return;
  }

  if (parsedCountries.length === 0) {
    showToast('未检测到有效两位国家代码（当前为 UNKNOWN），请先点选或输入如 US,JP', true);
    return;
  }

  persistConfig(
    { mode: 'country', countries: parsedCountries, ...meta },
    `已保存：${parsedCountries.join(', ')}（上限 ${meta.limit === 0 ? '不限' : meta.limit}）`
  );
}

async function previewIps() {
  if (!CURRENT_ITEM) return;
  const box = document.getElementById('previewBox');
  const meta = readFormMeta();
  const ccEl = document.getElementById('ccInput');
  const parsedCountries = parseCountriesInput(ccEl ? ccEl.value : '');

  const cfg = {
    mode: CURRENT_ITEM.config.mode,
    countries: CURRENT_ITEM.config.mode === 'country'
      ? (parsedCountries.length ? parsedCountries : CURRENT_ITEM.config.countries)
      : [],
    ...meta,
  };

  box.style.display = 'block';
  box.textContent = '正在通过 Cloudflare DoH 解析当前配置...';

  const r = await apiFetch('/api/preview', {
    method: 'POST',
    body: JSON.stringify({ config: cfg }),
  });

  if (!r.data || !r.data.ok) {
    box.textContent = `解析失败：${(r.data && r.data.error) || '未知错误'}`;
    return;
  }
  if (r.data.mode === 'off') {
    box.textContent = `当前为「关闭/原样」模式（上游检测：${CURRENT_ITEM.detectedLabel || 'UNKNOWN'}），将直接原样转发上游订阅。`;
    return;
  }

  const lines = [
    `解析域名：${r.data.domains.length ? r.data.domains.join(', ') : '直接 IP'}`,
    `原始解析共 ${r.data.totalResolved} 条 → 按当前上限输出 ${r.data.entries.length} 条`,
    '----------------------------------------',
    ...r.data.entries.map((e) => `${e.host}:${e.port}  #${e.label}`),
  ];
  box.textContent = lines.join('\n');
}

function copySubUrl() {
  if (!CURRENT_ITEM) return;
  const url = `${window.location.origin}/sub/${encodeURIComponent(CURRENT_ITEM.token)}`;
  navigator.clipboard.writeText(url).then(() => {
    showToast(`已复制聚合订阅：${url}`);
  }).catch(() => showToast('复制失败，请手动复制', true));
}

document.getElementById('tokenInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doLogin();
});

(async function init() {
  if (!getToken()) return;
  const r = await apiFetch('/api/me?detect=0', { method: 'GET' });
  if (r.data && r.data.ok) {
    document.getElementById('loginView').style.display = 'none';
    document.getElementById('mainView').style.display = 'block';
    loadCurrentSub();
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
})();
