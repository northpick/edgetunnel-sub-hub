<div align="center">

# 🌍 EdgeSub-Hub

**基于 Cloudflare Workers + Static Assets 的 EdgeTunnel 订阅聚合、单键隔离多国优选 IP 管理与节点转换面板**

**Cloudflare Workers + Static Assets Hub for EdgeTunnel Subscription Aggregation, Scoped Multi-Country ProxyIP Switching & BPB Node Conversion**

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20Static%20Assets-F38020?style=flat-square&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Clients: v2rayN & v2rayNG](https://img.shields.io/badge/Clients-v2rayN%20%7C%20v2rayNG-0EA5E9?style=flat-square)](https://github.com/2dust/v2rayN)
[![Zero Cost](https://img.shields.io/badge/Cost-Free%20Tier-10B981?style=flat-square)](https://developers.cloudflare.com/workers/platform/pricing/)
[![License: MIT](https://img.shields.io/badge/License-MIT-6366F1?style=flat-square)](./LICENSE)

[简体中文](#-中文说明) · [English](#-english)

</div>

---

## 🇨🇳 中文说明

### 🆕 v2.0.0 重大更新（破坏性变更）

- **多文件架构 + Static Assets 托管**：从单文件 `_worker.js` 重构为 `src/`（模块化后端）+ `public/`（纯静态前端）。HTML / CSS / JS 由边缘直接托管，**不消耗每日 10 万次 Worker 请求额度**；仅 `/api/*`、`/proxy`、`/sub/*`、`/ips/*` 触发 Worker。
- **`/manager` 按 KV 键名隔离登录**：废弃全局密码 `__ADMIN_PASS__`。用户输入自己对应的 `SUB_KV` 键名（如 `aaa`）即可独立管理该订阅配置，无法查看或误改其他键。
- **`/proxy` 代理接口加锁**：外部抓取代理强制校验密码，密码存放在 `SUB_KV` 的 `__PROXY_PASS__` 键中（或 Worker 加密变量 `PROXY_PASSWORD`）；未配置时默认拒绝访问，防止被刷额度。
- **自定义抓取 IP 数量与随机抽样**：支持为每条订阅单独设置每国抓取上限（默认 `10`，填 `0` 表示不限制）以及超限时随机抽样开关，也支持在订阅链接上临时传参覆盖（如 `/sub/aaa?limit=8`）。

> **从 v1.x 升级说明**：v2.0.0 改为多文件工程，请使用 **Wrangler CLI** 或 **Cloudflare Git 集成**部署（不再支持在控制台粘贴单文件）。升级后可在 `SUB_KV` 中删除旧键 `__ADMIN_PASS__`，并按需新增 `__PROXY_PASS__`；订阅标识的增删直接在 Cloudflare KV 控制台管理。

### 💡 核心解决 4 大痛点

1. **订阅链接散落各处，切国家要反复改后台？**
   把所有原始 EdgeTunnel / BPB 订阅收口到同一个自定义域名下（`/sub/<你的标识>`），在 `/manager/` 面板里一键切换国家并自动保存，**零改动原 EdgeTunnel 后台**，客户端刷新订阅即刻生效。
2. **公共反代域名只出 1 条节点，抽到失效 IP（`-1`）只能干等？**
   Worker 实时通过 Cloudflare DoH (`1.1.1.1`) 解包 `ProxyIP.<国家>.CMLiussss.net`、`proxyip.<国家>.fxxk.dedyn.io`（支持双源合并去重）背后的 A 记录，按你设定的数量上限与抽样规则生成独立节点，在 **v2rayN / v2rayNG** 中批量测真连接即可。
3. **多人共用或分设备订阅，怕误触别人的配置？**
   `/manager/` 严格按 `SUB_KV` 键名隔离登录：输入 `aaa` 只能查看、检测、预览和修改 `aaa` 对应的配置，互相不可见、互不干扰。
4. **旧订阅太多，记不清上游原本是哪个国家？**
   打开 `/manager/` 自动拉取上游订阅，从 `proxyip` 路径、主机名、国旗 Emoji、中文地名及机场三字码（`NRT`/`LAX`/`SIN` 等）反推当前国家，识别不到则明确标为 `UNKNOWN`。

> **📱 客户端适配说明**：`/sub/<标识>` 输出标准 **VLESS / Trojan 节点列表（Base64 / 明文）**，主要适配并验证于 **v2rayN（桌面端）** 与 **v2rayNG（Android）**。如需原样透传上游订阅可附加 `?pass=1`。

### 📁 项目目录结构

```text
edgetunnel-sub-hub/
├── wrangler.jsonc        # Cloudflare Workers + Static Assets 配置
├── package.json
├── LICENSE
├── src/
│   ├── index.js          # 主路由入口
│   ├── config.js         # 常量、国家映射、配置校验与读取
│   ├── utils.js          # Base64、IP 判断、随机抽样、JSON 响应
│   ├── sub.js            # BPB 转换、DoH 解包、数量限制、EdgeTunnel 重写
│   ├── detect.js         # 上游订阅国家自动识别
│   └── api.js            # /manager 隔离接口与 /proxy 鉴权接口
└── public/
    ├── index.html        # 导航首页
    ├── css/
    │   ├── home.css
    │   ├── converter.css
    │   └── manager.css
    ├── converter/
    │   └── index.html    # BPB JSON 节点转换器
    ├── manager/
    │   └── index.html    # 独立订阅管理面板
    └── js/
        ├── converter.js
        └── manager.js
```

### 🔄 工作原理

```mermaid
flowchart LR
    A["代理客户端 (v2rayN / v2rayNG)"] -->|"GET /sub/你的标识"| B["EdgeSub-Hub Worker"]
    B -->|"1. 读取订阅链接与独立配置"| C[("Cloudflare KV (SUB_KV)")]
    B -->|"2. 拉取上游节点模板"| D["上游 EdgeTunnel / BPB 订阅"]
    B -->|"3. DoH 实时解包并按上限抽样"| E["Cloudflare DoH (1.1.1.1)"]
    B -->|"4. 克隆节点并注入 proxyip 返回"| A
    F["独立管理面板 (/manager/)"] -->|"单键隔离读写配置"| B
```

### 🚀 快速部署

#### 1. 准备 `SUB_KV` 命名空间

在 [Cloudflare 控制台](https://dash.cloudflare.com/) → **存储和数据库** → **KV** 中创建（或复用）命名空间 `SUB_KV`，按需写入以下键值对：

- **订阅记录**：键为自定义标识（如 `aaa`），值为你的原始 EdgeTunnel 或 BPB 订阅链接。
- **代理密码（可选，用于 `/converter/` 远程拉取）**：
  - 键：`__PROXY_PASS__`
  - 值：你设定的代理密码（也可改为 Worker 加密变量 `PROXY_PASSWORD`，环境变量优先级高于 KV）。

#### 2. 部署方式（二选一）

- **方式 A：本地 Wrangler CLI 部署（推荐）**
  1. 编辑 `wrangler.jsonc`，将 `id` 替换为你的 `SUB_KV` 真实命名空间 ID。
  2. 在项目根目录执行：
     ```bash
     npm install
     npx wrangler login
     npx wrangler dev      # 本地预览（可选）
     npx wrangler deploy   # 一键部署 Worker 与静态资源
     ```
- **方式 B：GitHub 关联自动部署**
  1. Fork 或推送本仓库到 GitHub。
  2. 在 Cloudflare 控制台 → **Workers 和 Pages** → **连接到 Git**，选择本仓库。
  3. 在 Worker **设置 → 绑定** 中确认绑定 KV 变量名 `SUB_KV`，并在 **域和路由** 绑定自定义域名。

### 🔗 路由与 URL 参数速查

| 路径 / 参数 | 说明 | 示例 |
| :--- | :--- | :--- |
| `/` | 工具导航首页（静态托管） | `https://你的域名/` |
| `/manager/` | 单键隔离订阅管理面板（输入 KV 键名登录） | `https://你的域名/manager/` |
| `/converter/` | BPB JSON 节点转换器（远程拉取需代理密码） | `https://你的域名/converter/` |
| `/sub/<标识>` | 聚合订阅入口（填入 v2rayN / v2rayNG） | `https://你的域名/sub/aaa` |
| `/sub/<标识>?cc=US,JP&limit=8` | 临时覆盖目标国家与每国 IP 上限（不改 KV） | `https://你的域名/sub/aaa?cc=US,JP&limit=8` |
| `/sub/<标识>?pass=1` | 跳过重写与转换，原样透传上游订阅 | `https://你的域名/sub/aaa?pass=1` |
| `/sub/<标识>?b64=1` / `0` | 强制输出 Base64 (`1`) 或明文 (`0`) | `https://你的域名/sub/aaa?b64=1` |
| `/ips/<标识>` | 输出纯文本 `IP:端口#标签` 列表（支持 `?cc=&limit=`） | `https://你的域名/ips/aaa` |
| `/proxy?url=...` | 受密码保护的远程拉取接口（请求头 `X-Proxy-Pass`） | `https://你的域名/proxy?url=https://...` |

> **KV 保留键说明**：所有双下划线 `__` 开头的键为系统内部键（`__PROXY_PASS__` 存代理密码，`__cfg__:<标识>` 存对应订阅的配置），不可作为订阅标识访问或登录。

### 🛠️ 常见问题（FAQ）

<details>
<summary><b>1. 为什么切到美国后 Claude 正常，但 Gemini 提示「未在当前国家推出」？</b></summary>

- **机制原因**：Claude 套了 Cloudflare CDN，会走你配置的美国 ProxyIP；但 Google/Gemini 不走 ProxyIP，而是由当前节点连上的 Cloudflare 边缘机房直接出站。部分 Cloudflare 共享出口 IP 段会被 Google 误判为不支持地区。
- **UDP / QUIC 泄露**：如果客户端只开了系统代理而没开 TUN，Chrome/Edge 访问 Google 会优先走 UDP QUIC，导致直连暴露本地 IP。
- **解决办法**：① 在生成的节点中换一条真连接可用的节点，并用无痕窗口访问 `google.com/ncr` 确认页脚地区；② 在 v2rayN / v2rayNG 开启 **TUN 模式**，或在浏览器 `chrome://flags/#enable-quic` 关闭 QUIC。

</details>

<details>
<summary><b>2. 刚在 `/manager/` 切完国家，立刻更新订阅还是旧地区？</b></summary>

Cloudflare KV 为全球最终一致性存储，同区域通常秒级生效，跨区域偶有 10～30 秒同步延迟。稍等十几秒再刷新一次订阅即可。

</details>

<details>
<summary><b>3. 某些冷门国家解析不出 IP 怎么办？</b></summary>

Worker 会自动为解析不出 A 记录的国家生成 `回退` 节点（使用原域名），不影响其他已选国家。你可以在面板中将「域名来源」改为 **双源合并**，或切到 **自定义域名/IP** 填入自筛的反代 IP。

</details>

---

## 🇺🇸 English

### 🆕 What's New in v2.0.0 (Breaking Changes)

- **Multi-File Workers + Static Assets**: Refactored from single-file `_worker.js` into modular `src/` + static `public/`. Static HTML/CSS/JS pages are served directly from the edge without consuming your daily Worker request quota; only `/api/*`, `/proxy`, `/sub/*`, and `/ips/*` invoke the Worker.
- **Per-KV-Key Isolated `/manager/` Login**: Global `__ADMIN_PASS__` is removed. Users sign in with their own `SUB_KV` key name (e.g., `aaa`) and can only inspect, preview, and update that specific subscription.
- **Password-Protected `/proxy` Endpoint**: Requires `__PROXY_PASS__` in `SUB_KV` (or Worker secret `PROXY_PASSWORD`). Denied by default when unset to prevent quota abuse.
- **Custom IP Limit & Random Sampling**: Configure a per-country IP cap (`10` by default, `0` = unlimited) and random sampling per subscription, or override on the fly via `?limit=8`.

> **Upgrading from v1.x**: Deploy via **Wrangler CLI** or **Cloudflare Git Integration** instead of pasting `_worker.js`. Remove `__ADMIN_PASS__` from `SUB_KV` and add `__PROXY_PASS__` if you use remote fetching in `/converter/`.

### ✨ Key Features

- **Single-Domain Subscription Hub**: Consolidate all EdgeTunnel and BPB subscriptions under one custom domain via `/sub/<token>`.
- **Scoped `/manager/` Panel**: Key-isolated dashboard with multi-country selection (11 presets + arbitrary 2-letter ISO codes), upstream country auto-detection, live DoH IP preview, and 350ms debounced auto-save.
- **Flexible ProxyIP Sources & Limits**: Supports `CMLiussss`, `fxxk.dedyn.io`, `Dual-Source Merge`, and `Custom Domains/IPs`, with configurable per-country limits and random sampling.
- **Built-in BPB JSON Converter (`/converter/`)**: Converts BPB Xray JSON arrays into standard VLESS/Trojan URIs, backed by the password-protected `/proxy` endpoint.
- **Plain-Text IP API (`/ips/<token>`)**: Outputs `IP:port#label` lines for EdgeTunnel 2.0 Preferred IP APIs.

### 🚀 Quick Start

1. **Configure `SUB_KV`**: Create a KV namespace in Cloudflare, add subscription entries (`key = <token>`, `value = <upstream URL>`), and optionally add `__PROXY_PASS__` for `/converter/` remote fetching.
2. **Deploy with Wrangler CLI** (or connect your GitHub repo in Cloudflare Workers & Pages):
   ```bash
   npm install
   # Edit wrangler.jsonc and fill in your SUB_KV namespace id
   npx wrangler login
   npx wrangler deploy
   ```

### 🔗 Endpoints & Query Parameters

| Route / Parameter | Description | Example |
| :--- | :--- | :--- |
| `/` | Static hub landing page | `https://your-domain/` |
| `/manager/` | Per-KV-key isolated subscription manager | `https://your-domain/manager/` |
| `/converter/` | BPB JSON to VLESS/Trojan converter | `https://your-domain/converter/` |
| `/sub/<token>` | Unified subscription endpoint for v2rayN / v2rayNG | `https://your-domain/sub/aaa` |
| `/sub/<token>?cc=US,JP&limit=8` | One-off country & IP-limit override | `https://your-domain/sub/aaa?cc=US,JP&limit=8` |
| `/sub/<token>?pass=1` | Bypass rewriting and forward upstream as-is | `https://your-domain/sub/aaa?pass=1` |
| `/sub/<token>?b64=1` / `0` | Force Base64 (`1`) or plain text (`0`) output | `https://your-domain/sub/aaa?b64=1` |
| `/ips/<token>` | Plain-text `IP:port#label` list (supports `?cc=&limit=`) | `https://your-domain/ips/aaa` |
| `/proxy?url=...` | Password-protected CORS proxy (`X-Proxy-Pass` header) | `https://your-domain/proxy?url=https://...` |

### 📄 License

Released under the [MIT License](./LICENSE). This project is intended for network research, learning, and lawful personal proxy management only.
