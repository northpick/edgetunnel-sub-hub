const PROXY_PASS_STORAGE = 'edgesub_proxy_pass';
let convertedNodes = '';

(function init() {
  const saved = localStorage.getItem(PROXY_PASS_STORAGE);
  if (saved) {
    const input = document.getElementById('proxyPass');
    if (input) input.value = saved;
  }
})();

async function fetchSubscription() {
  const url = document.getElementById('subscriptionUrl').value.trim();
  const pass = document.getElementById('proxyPass').value.trim();

  if (!url) {
    showMessage('请输入订阅链接', 'error');
    return;
  }
  if (!pass) {
    showMessage('请输入代理密码（KV 中的 __PROXY_PASS__）', 'error');
    return;
  }

  localStorage.setItem(PROXY_PASS_STORAGE, pass);

  const fetchBtn = document.getElementById('fetchBtn');
  const fetchIcon = document.getElementById('fetchIcon');
  const fetchText = document.getElementById('fetchText');
  fetchIcon.innerHTML = '<div class="loading"></div>';
  fetchText.textContent = '获取中...';
  fetchBtn.disabled = true;

  try {
    const response = await fetch('/proxy?url=' + encodeURIComponent(url), {
      headers: {
        'X-Proxy-Pass': encodeURIComponent(pass),
      },
    });

    if (!response.ok) {
      let msg = `HTTP ${response.status}: ${response.statusText}`;
      const errJson = await response.json().catch(() => null);
      if (errJson && errJson.error) msg = errJson.error;
      throw new Error(msg);
    }

    document.getElementById('jsonInput').value = await response.text();
    showMessage('订阅数据获取成功！', 'success');
  } catch (error) {
    showMessage(`获取订阅失败: ${error.message}`, 'error');
  } finally {
    fetchIcon.textContent = '📡';
    fetchText.textContent = '获取订阅';
    fetchBtn.disabled = false;
  }
}

function convertNodes() {
  const input = document.getElementById('jsonInput').value.trim();
  if (!input) {
    showMessage('请输入 JSON 数据或先拉取订阅链接', 'error');
    return;
  }

  try {
    const nodes = JSON.parse(input);
    if (!Array.isArray(nodes)) throw new Error('数据格式错误，应该是一个数组');

    const validNodes = [];
    let vlessCount = 0;
    let trojanCount = 0;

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
    convertedNodes = validNodes.join('\n');
    document.getElementById('output-content').value = convertedNodes;
    document.getElementById('nodeCount').innerHTML =
      `<span style="margin-right:10px;">总计: <strong>${validNodes.length}</strong></span>` +
      `<span style="margin-right:10px;">VLESS: <strong>${vlessCount}</strong></span>` +
      `<span>Trojan: <strong>${trojanCount}</strong></span>`;
    showMessage(`成功转换 ${validNodes.length} 个节点！(VLESS: ${vlessCount}, Trojan: ${trojanCount})`, 'success');
  } catch (error) {
    showMessage(`转换失败: ${error.message}`, 'error');
  }
}

function convertSingleNode(node) {
  try {
    if (!node.outbounds || !Array.isArray(node.outbounds) || node.outbounds.length === 0) return null;
    const outbound = node.outbounds[0];
    const remarks = encodeURIComponent(node.remarks || '');
    if (outbound.protocol === 'vless') {
      const v = outbound.settings.vnext[0];
      return `vless://${v.users[0].id}@${v.address}:${v.port}?${buildParams(outbound.streamSettings).join('&')}#${remarks}`;
    }
    if (outbound.protocol === 'trojan') {
      const s = outbound.settings.servers[0];
      const addr = s.address.replace(/^\[|\]$/g, '');
      return `trojan://${s.password}@${addr}:${s.port}?${buildParams(outbound.streamSettings).join('&')}#${remarks}`;
    }
    return null;
  } catch {
    return null;
  }
}

function buildParams(s) {
  const p = [];
  if (!s) return p;
  if (s.network) p.push(`type=${s.network}`);
  if (s.security) p.push(`security=${s.security}`);
  if (s.tlsSettings && s.tlsSettings.serverName) p.push(`sni=${s.tlsSettings.serverName}`);
  if (s.wsSettings && s.wsSettings.path) p.push(`path=${encodeURIComponent(s.wsSettings.path)}`);
  if (s.wsSettings && s.wsSettings.host) p.push(`host=${s.wsSettings.host}`);
  return p;
}

function copyResult() {
  if (!convertedNodes) {
    showMessage('没有可复制的内容', 'error');
    return;
  }
  navigator.clipboard.writeText(convertedNodes).then(() => {
    showMessage('复制成功！', 'success');
    const copyBtn = document.getElementById('copyBtn');
    const orig = copyBtn.innerHTML;
    copyBtn.innerHTML = '✅ 复制成功';
    setTimeout(() => { copyBtn.innerHTML = orig; }, 2000);
  }).catch(() => showMessage('复制失败，请手动复制', 'error'));
}

function showMessage(text, type) {
  const div = document.getElementById('message');
  div.innerHTML = `<div class="${type}">${text}</div>`;
  setTimeout(() => { div.innerHTML = ''; }, 5000);
}
