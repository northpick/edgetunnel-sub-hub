const TOKEN_STORAGE_KEY = 'et_scoped_token';
let PRESETS = [];
let CURRENT_ROLE = 'user';
let CURRENT_ITEMS = [];
const saveTimers = {};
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
    errEl.textContent = '请输入订阅标识（KV 键名）或管理员密码';
    return;
  }

  localStorage.setItem(TOKEN_STORAGE_KEY, input);
  const r = await apiFetch('/api/me?detect=0', { method: 'GET' });
  if (r.data && r.data.ok) {
    document.getElementById('loginView').style.display = 'none';
    document.getElementById('mainView').style.display = 'block';
    loadSubs();
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    errEl.textContent = (r.data && r.data.error) || '登录失败';
  }
}

function logout() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  CURRENT_ITEMS = [];
  CURRENT_ROLE = 'user';
  document.getElementById('mainView').style.display = 'none';
  document.getElementById('addSubBox').style.display = 'none';
  document.getElementById('addSubToggleBtn').style.display = 'none';
  document.getElementById('migrateBtn').style.display = 'none';
  document.getElementById('loginView').style.display = 'block';
  document.getElementById('tokenInput').value = '';
  document.getElementById('loginErr').textContent = '';
}

function toggleAddSubForm(forceState) {
  const box = document.getElementById('addSubBox');
  const next = typeof forceState === 'boolean' ? forceState : box.style.display === 'none';
  box.style.display = next ? 'block' : 'none';
  if (next) {
    document.getElementById('newSubToken').focus();
  }
}

async function saveNewSub() {
  const token = document.getElementById('newSubToken').value.trim();
  const url = document.getElementById('newSubUrl').value.trim();
  if (!token || !url) {
    showToast('请填写订阅标识和上游链接', true);
    return;
  }
  const r = await apiFetch('/api/sub', {
    method: 'POST',
    body: JSON.stringify({ token, url }),
  });
  if (r.data && r.data.ok) {
    document.getElementById('newSubToken').value = '';
    document.getElementById('newSubUrl').value = '';
    toggleAddSubForm(false);
    showToast(`已保存订阅「${token}」`);
    loadSubs();
  } else {
    showToast((r.data && r.data.error) || '保存失败', true);
  }
}

function editSubUrl(idx) {
  const item = CURRENT_ITEMS[idx];
  if (!item) return;
  document.getElementById('newSubToken').value = item.token;
  document.getElementById('newSubUrl').value = item.url;
  toggleAddSubForm(true);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function migrateLegacyKv() {
  if (!confirm('将所有旧版纯 URL 键与 __cfg__: 配置键合并为单键 JSON，并清理冗余 __cfg__: 键？')) return;
  const r = await apiFetch('/api/migrate', { method: 'POST' });
  if (r.data && r.data.ok) {
    showToast(`合并完成：升级 ${r.data.mergedCount} 条订阅，清理 ${r.data.deletedLegacyCfgCount} 条旧配置键`);
    loadSubs();
  } else {
    showToast((r.data && r.data.error) || '合并失败', true);
  }
}

async function deleteSub(idx) {
  const item = CURRENT_ITEMS[idx];
  if (!item) return;
  if (!confirm(`确定删除订阅「${item.token}」及其国家配置吗？`)) return;
  const r = await apiFetch(`/api/sub?token=${encodeURIComponent(item.token)}`, {
    method: 'DELETE',
  });
  if (r.data && r.data.ok) {
    showToast(`已删除订阅「${item.token}」`);
    loadSubs();
  } else {
    showToast((r.data && r.data.error) || '删除失败', true);
  }
}

async function loadSubs() {
  const container = document.getElementById('subContainer');
  container.innerHTML = '<div class="card empty">正在读取配置并自动检测上游国家...</div>';

  const r = await apiFetch('/api/me', { method: 'GET' });
  if (r.status === 401) {
    const errMsg = (r.data && r.data.error) || '凭证无效，请重新输入';
    logout();
    document.getElementById('loginErr').textContent = errMsg;
    return;
  }
  if (!r.data || !r.data.ok) {
    container.innerHTML = `<div class="card empty">加载失败：${escapeHtml((r.data && r.data.error) || '未知错误')}</div>`;
    return;
  }

  PRESETS = r.data.presets || [];
  CURRENT_ROLE = r.data.role || 'user';
  CURRENT_ITEMS = Array.isArray(r.data.items)
    ? r.data.items
    : (r.data.item ? [r.data.item] : []);

  const titleEl = document.getElementById('currentRoleTitle');
  const descEl = document.getElementById('currentRoleDesc');
  const addBtn = document.getElementById('addSubToggleBtn');

  const migrateBtn = document.getElementById('migrateBtn');
  if (CURRENT_ROLE === 'admin') {
    titleEl.textContent = `管理员模式（共 ${CURRENT_ITEMS.length} 条订阅）`;
    descEl.textContent = '当前可查看、增删并修改全部订阅配置，修改后客户端刷新订阅即刻生效';
    addBtn.style.display = 'inline-flex';
    migrateBtn.style.display = (r.data.legacyCount && r.data.legacyCount > 0) ? 'inline-flex' : 'none';
  } else {
    const tok = CURRENT_ITEMS[0] ? CURRENT_ITEMS[0].token : '';
    titleEl.textContent = tok;
    descEl.textContent = '当前仅操作该订阅配置，修改后回到客户端点击更新订阅即刻生效';
    addBtn.style.display = 'none';
    migrateBtn.style.display = 'none';
  }

  renderAllCards();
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
  const entryLabel = cfg.sameEntryExit === false ? '优选入口' : '出入口一致';
  if (cfg.mode === 'custom') return `已生效：自定义 · ${entryLabel} (${limitLabel})`;
  if (cfg.mode === 'country' && cfg.countries && cfg.countries.length > 0) {
    return `已生效：${cfg.countries.join(', ')} · ${entryLabel} · ${limitLabel}`;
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

function buildCardHtml(item, idx) {
  const cfg = item.config || {};
  const selectedList = Array.isArray(cfg.countries) ? cfg.countries : [];
  const subFullUrl = `${window.location.origin}/sub/${encodeURIComponent(item.token)}`;
  const isOn = cfg.mode !== 'off';
  const detectedText = item.detectedKind === 'bpb'
    ? 'UNKNOWN (BPB跳过)'
    : (item.detectedLabel || 'UNKNOWN');
  const limitVal = Number.isInteger(cfg.limit) ? cfg.limit : 50;

  let pillsHtml = `
    <button class="pill ${cfg.mode === 'off' ? 'off-active' : ''}" onclick="turnOffRewrite(${idx})">关闭/原样</button>
  `;
  for (const p of PRESETS) {
    const isSel = cfg.mode === 'country' && selectedList.includes(p.code);
    pillsHtml += `
      <button class="pill ${isSel ? 'active' : ''}" onclick="toggleCountry(${idx}, '${p.code}')">
        ${isSel ? '✓ ' : ''}${escapeHtml(p.name)} ${p.code}
      </button>
    `;
  }
  pillsHtml += `
    <button class="pill ${cfg.mode === 'custom' ? 'active' : ''}" onclick="switchCustomMode(${idx})">自定义域名/IP</button>
  `;

  const adminCardBtns = (CURRENT_ROLE === 'admin' && item.storage === 'kv')
    ? `<button class="btn btn-sm" onclick="editSubUrl(${idx})">改链接</button><button class="btn btn-sm btn-danger" onclick="deleteSub(${idx})">删除</button>`
    : '';

  return `
    <div class="card" id="card_${idx}">
      <div class="card-head">
        <div class="token-title">
          <span class="token-name">${escapeHtml(item.token)}</span>
          <span class="badge">${item.storage === 'kv' ? 'KV' : '静态配置'}</span>
          <span class="badge badge-detect">上游检测：${escapeHtml(detectedText)}</span>
          <span class="badge ${isOn ? 'badge-on' : 'badge-off'}">${escapeHtml(getStatusText(item))}</span>
        </div>
        <div class="actions">
          <button class="btn btn-sm btn-primary" onclick="copySubUrl(${idx})">复制聚合订阅</button>
          <button class="btn btn-sm" onclick="previewIps(${idx})">预览当前 IP</button>
          ${adminCardBtns}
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
          <select id="srcSelect_${idx}">
            <option value="cmliu" ${cfg.source === 'cmliu' ? 'selected' : ''}>CMLiussss (ProxyIP.国家.CMLiussss.net)</option>
            <option value="fxxk" ${cfg.source === 'fxxk' ? 'selected' : ''}>fxxk.dedyn.io (备用池)</option>
            <option value="both" ${cfg.source === 'both' ? 'selected' : ''}>双源合并 (IP 数量最多)</option>
          </select>
        </div>

        <div class="field">
          <label>国家代码（逗号分隔多选）</label>
          <input type="text" id="ccInput_${idx}" value="${escapeHtml(getCountryInputDisplay(item))}" placeholder="UNKNOWN 或填入如 US,JP">
        </div>

        <div class="field">
          <label>每国抓取 IP 上限（0 = 不限制）</label>
          <input type="number" id="limitInput_${idx}" min="0" max="200" value="${limitVal}">
        </div>

        <div class="field">
          <label>端口（反代通常 443）</label>
          <input type="number" id="portInput_${idx}" min="1" max="65535" value="${cfg.port || 443}">
        </div>
      </div>

      <div class="checks-row">
        <div class="check-group">
          <label class="checkbox-row">
            <input type="checkbox" id="shuffleCheck_${idx}" ${cfg.shuffle !== false ? 'checked' : ''}>
            <span>超限时随机抽样（更新订阅自动换新 IP）</span>
          </label>
          <label class="checkbox-row">
            <input type="checkbox" id="sameEntryExitCheck_${idx}" ${cfg.sameEntryExit !== false ? 'checked' : ''} onchange="onSameEntryExitChange(${idx})">
            <span>出入口 IP 一致（取消勾选则入口走低延迟优选，减少 -1）</span>
          </label>
          <label class="checkbox-row">
            <input type="checkbox" id="pyipCheck_${idx}" ${cfg.setProxyIp !== false ? 'checked' : ''}>
            <span>同时写入路径 proxyip</span>
          </label>
        </div>
        <button class="btn btn-success btn-sm" onclick="saveAdvanced(${idx})">保存当前参数</button>
      </div>

      <div id="entryHostWrap_${idx}" style="margin-top:12px;display:${cfg.sameEntryExit === false ? 'block' : 'none'};">
        <div class="field">
          <label>低延迟入口优选域名或 IP（留空则沿用上游模板原入口；如 cf.090227.xyz 或 104.16.x.x:443）</label>
          <input type="text" id="entryHostInput_${idx}" value="${escapeHtml(cfg.entryHost || '')}" placeholder="留空沿用上游原入口，或填优选域名/IP">
        </div>
      </div>

      <div id="customWrap_${idx}" style="margin-top:12px;display:${cfg.mode === 'custom' ? 'block' : 'none'};">
        <div class="field">
          <label>自定义反代域名或 IP（每行一条，支持 域名、IP、IP:端口#备注）</label>
          <textarea id="customText_${idx}" rows="3" placeholder="ProxyIP.US.CMLiussss.net&#10;1.2.3.4:443#自选">${escapeHtml(cfg.customText || '')}</textarea>
        </div>
      </div>

      <div id="previewBox_${idx}" class="preview-box"></div>
    </div>
  `;
}

function renderAllCards() {
  const container = document.getElementById('subContainer');
  if (!CURRENT_ITEMS.length) {
    container.innerHTML = '<div class="card empty">暂无订阅记录，请点击右上角「+ 新增 / 修改订阅」添加</div>';
    return;
  }
  container.innerHTML = CURRENT_ITEMS.map((item, idx) => buildCardHtml(item, idx)).join('');
}

function renderSingleCard(idx) {
  const card = document.getElementById(`card_${idx}`);
  const item = CURRENT_ITEMS[idx];
  if (!card || !item) return;
  const wrapper = document.createElement('div');
  wrapper.innerHTML = buildCardHtml(item, idx).trim();
  card.replaceWith(wrapper.firstElementChild);
}

function onSameEntryExitChange(idx) {
  const chk = document.getElementById(`sameEntryExitCheck_${idx}`);
  const wrap = document.getElementById(`entryHostWrap_${idx}`);
  const pyip = document.getElementById(`pyipCheck_${idx}`);
  if (!chk || !wrap) return;
  const same = chk.checked;
  wrap.style.display = same ? 'none' : 'block';
  if (!same && pyip) pyip.checked = true;
}

function readFormMeta(idx) {
  const prev = (CURRENT_ITEMS[idx] && CURRENT_ITEMS[idx].config) || {};
  const srcEl = document.getElementById(`srcSelect_${idx}`);
  const limitEl = document.getElementById(`limitInput_${idx}`);
  const portEl = document.getElementById(`portInput_${idx}`);
  const shuffleEl = document.getElementById(`shuffleCheck_${idx}`);
  const sameEntryEl = document.getElementById(`sameEntryExitCheck_${idx}`);
  const entryHostEl = document.getElementById(`entryHostInput_${idx}`);
  const pyipEl = document.getElementById(`pyipCheck_${idx}`);
  const customEl = document.getElementById(`customText_${idx}`);

  const parsedLimit = limitEl ? parseInt(limitEl.value, 10) : prev.limit;
  const limit = Number.isInteger(parsedLimit) && parsedLimit >= 0 && parsedLimit <= 200 ? parsedLimit : 50;

  return {
    source: srcEl ? srcEl.value : (prev.source || 'cmliu'),
    limit,
    port: parseInt(portEl ? portEl.value : (prev.port || 443), 10) || 443,
    shuffle: shuffleEl ? shuffleEl.checked : prev.shuffle !== false,
    sameEntryExit: sameEntryEl ? sameEntryEl.checked : prev.sameEntryExit !== false,
    entryHost: entryHostEl ? entryHostEl.value.trim() : (prev.entryHost || ''),
    setProxyIp: pyipEl ? pyipEl.checked : prev.setProxyIp !== false,
    customText: customEl ? customEl.value : (prev.customText || ''),
  };
}

function scheduleAutoSave(idx, tip) {
  const item = CURRENT_ITEMS[idx];
  if (!item) return;
  const key = item.token;
  if (saveTimers[key]) clearTimeout(saveTimers[key]);
  saveTimers[key] = setTimeout(() => {
    persistConfig(idx, CURRENT_ITEMS[idx].config, tip);
  }, 350);
}

async function persistConfig(idx, cfg, tip) {
  const item = CURRENT_ITEMS[idx];
  if (!item) return;
  const r = await apiFetch('/api/config', {
    method: 'POST',
    body: JSON.stringify({ token: item.token, config: cfg }),
  });
  if (r.data && r.data.ok) {
    CURRENT_ITEMS[idx].config = r.data.config;
    renderSingleCard(idx);
    showToast(tip || `「${item.token}」配置已保存，去客户端更新订阅即可`);
  } else {
    showToast((r.data && r.data.error) || '保存失败', true);
  }
}

function toggleCountry(idx, code) {
  const item = CURRENT_ITEMS[idx];
  if (!item) return;
  const meta = readFormMeta(idx);
  const list = (item.config.mode === 'country' && Array.isArray(item.config.countries))
    ? item.config.countries.slice()
    : [];
  const pos = list.indexOf(code);
  if (pos === -1) list.push(code);
  else list.splice(pos, 1);

  item.config = {
    mode: list.length > 0 ? 'country' : 'off',
    countries: list,
    ...meta,
  };
  renderSingleCard(idx);

  const tip = list.length > 0
    ? `「${item.token}」已保存国家：${list.join(', ')}（上限 ${meta.limit === 0 ? '不限' : meta.limit}）`
    : `「${item.token}」已取消全部国家，恢复原样转发`;
  scheduleAutoSave(idx, tip);
}

function turnOffRewrite(idx) {
  const item = CURRENT_ITEMS[idx];
  if (!item) return;
  const meta = readFormMeta(idx);
  const cfg = { mode: 'off', countries: [], ...meta };
  item.config = cfg;
  renderSingleCard(idx);
  persistConfig(idx, cfg, `「${item.token}」已关闭重写（恢复原样转发）`);
}

function switchCustomMode(idx) {
  const item = CURRENT_ITEMS[idx];
  if (!item) return;
  item.config.mode = 'custom';
  renderSingleCard(idx);
  const box = document.getElementById(`customText_${idx}`);
  if (box) box.focus();
  showToast('请输入自定义域名或 IP 后点击「保存当前参数」');
}

function saveAdvanced(idx) {
  const item = CURRENT_ITEMS[idx];
  if (!item) return;
  const meta = readFormMeta(idx);
  const ccEl = document.getElementById(`ccInput_${idx}`);
  const parsedCountries = parseCountriesInput(ccEl ? ccEl.value : '');

  if (item.config.mode === 'custom') {
    persistConfig(idx, { mode: 'custom', countries: parsedCountries, ...meta }, `「${item.token}」已保存自定义配置`);
    return;
  }

  if (parsedCountries.length === 0) {
    showToast('未检测到有效两位国家代码（当前为 UNKNOWN），请先点选或输入如 US,JP', true);
    return;
  }

  persistConfig(
    idx,
    { mode: 'country', countries: parsedCountries, ...meta },
    `「${item.token}」已保存：${parsedCountries.join(', ')}（上限 ${meta.limit === 0 ? '不限' : meta.limit}）`
  );
}

async function previewIps(idx) {
  const item = CURRENT_ITEMS[idx];
  if (!item) return;
  const box = document.getElementById(`previewBox_${idx}`);
  const meta = readFormMeta(idx);
  const ccEl = document.getElementById(`ccInput_${idx}`);
  const parsedCountries = parseCountriesInput(ccEl ? ccEl.value : '');

  const cfg = {
    mode: item.config.mode,
    countries: item.config.mode === 'country'
      ? (parsedCountries.length ? parsedCountries : item.config.countries)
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
    box.textContent = `当前为「关闭/原样」模式（上游检测：${item.detectedLabel || 'UNKNOWN'}），将直接原样转发上游订阅。`;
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

function copySubUrl(idx) {
  const item = CURRENT_ITEMS[idx];
  if (!item) return;
  const url = `${window.location.origin}/sub/${encodeURIComponent(item.token)}`;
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
    loadSubs();
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
})();
