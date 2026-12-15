<div align="center">

# 🌍 EdgeSub-Hub

**基于 Cloudflare Workers + KV 的 EdgeTunnel 多国优选 IP 动态切换与订阅聚合面板**

**All-in-One EdgeTunnel Multi-Country ProxyIP Switcher & Subscription Aggregator on Cloudflare Workers**

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2F%20Pages-F38020?style=flat-square&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Zero Cost](https://img.shields.io/badge/Cost-Free%20Tier-10B981?style=flat-square)](https://developers.cloudflare.com/workers/platform/pricing/)
[![License: MIT](https://img.shields.io/badge/License-MIT-6366F1?style=flat-square)](./LICENSE)

[简体中文](#-中文说明) · [English](#-english)

</div>

---

## 🇨🇳 中文说明

### 💡 为什么需要 EdgeSub-Hub？（核心解决 4 大痛点）

如果你在用 **EdgeTunnel**（或同时维护多条 EdgeTunnel / BPB 订阅），大概率被这些问题折磨过：

1. **想切日本 / 美国 / 新加坡，却要反复改 EdgeTunnel 后台甚至重新部署？**
   👉 **零改动原项目**：把订阅托管到 EdgeSub-Hub 后，打开 `/manager` 点一下目标国家（**支持单订阅自由多选**，如同时勾选 `JP + US + SG`），客户端点一下「更新订阅」，拉下来的节点瞬间全换成目标国家。
2. **公共反代域名只生成 1 条节点，刚好抽到失效 IP（测速 `-1`）只能干等？**
   👉 **Cloudflare DoH 实时解包全量 IP**：Worker 在拉取订阅时自动解析 `ProxyIP.<国家>.CMLiussss.net`、`proxyip.<国家>.fxxk.dedyn.io`（支持**双源合并去重**）背后的全部 A 记录，一次性把所有候选 IP 生成独立节点（自动写入路径 `proxyip` 并修复冒号双重编码 `%253A` 坑），你只需在本地全选测真连接，挑延迟最低的用。
3. **手里有好几条订阅（自己用 / 家人用 / 分设备用），地区需求各不相同？**
   👉 **按链接完全独立管理**：每条存放在 KV 中的订阅都有独立卡片，各自设置国家组合、反代池来源、端口或自定义 IP 列表，互不干扰。BPB 的 Xray JSON 订阅会自动识别转换并跳过国家重写。
4. **不知道每条旧订阅现在到底配的是哪个国家？**
   👉 **上游国家自动识别**：打开 `/manager` 自动并发抓取上游订阅，从 `proxyip` 路径、主机名、国旗 Emoji、中文地名及 Cloudflare 三字机场代码（`NRT`/`LAX`/`SIN` 等）中反推当前国家，识别不到则明确标为 `UNKNOWN`，告别盲猜。

### ✨ 核心功能一览

- **多国一键切换与多选合并**：内置 11 个常用地区预设 + 支持任意两位 ISO 国家代码（如 `CA,FR,TR`），点击后 350ms 防抖自动写入 KV。
- **多反代源 & 自定义模式**：支持 `CMLiussss`、`fxxk.dedyn.io`、`双源合并` 以及 `自定义域名/IP`（支持 `域名`、`IP:端口#备注` 混填）。
- **节点参数智能补齐**：从上游提取你的 VLESS / Trojan 模板（完整保留 UUID、SNI、Host、WS Path），自动补全 `host` / `sni` / `tls` 并按原格式（Base64 或明文）返回。
- **附赠纯文本优选 API**：提供 `/ips/<标识>` 接口，可直接给 EdgeTunnel 2.0 的「优选 API」功能使用。
- **内置 JSON 转换器与防跨域代理**：首页 `/` 保留完整的 BPB JSON → 通用节点在线转换工具，支持 `/proxy` 解决前端 CORS 限制。
- **零服务器成本**：单文件 `_worker.js`，完全运行在 Cloudflare 免费套餐内（Workers / Pages 均兼容）。

### 🔄 工作原理

```mermaid
flowchart LR
    A["代理客户端 (v2rayN / Clash / Shadowrocket)"] -->|"GET /sub/你的标识"| B["EdgeSub-Hub Worker"]
    B -->|"1. 读取订阅链接与国家配置"| C[("Cloudflare KV (SUB_KV)")]
    B -->|"2. 拉取上游节点模板"| D["上游 EdgeTunnel / BPB 订阅"]
    B -->|"3. DoH 实时解包全量反代 IP"| E["Cloudflare DoH (1.1.1.1)"]
    B -->|"4. 克隆节点并注入 proxyip 返回"| A
    F["Web 管理面板 (/manager)"] -->|"密码鉴权读写配置"| B
```

### 🚀 3 分钟快速部署

#### 方式一：Cloudflare 控制台直接部署（最省事，无需命令行）

1. **创建 KV 命名空间**
   - 登录 [Cloudflare 控制台](https://dash.cloudflare.com/) → **存储和数据库 (Storage & Databases)** → **KV** → 创建一个新命名空间（例如 `SUB_KV`）。
   - 在该 KV 中新增一条密码记录（用于登录 `/manager`）：
     - **键 (Key)**：`__ADMIN_PASS__`（前后各两个英文下划线，全大写）
     - **值 (Value)**：你设定的管理密码（例如 `MyStrongPass2026!`）
   - *(可选)* 也可以不在 KV 存密码，改在 Worker 的 **设置 → 变量和机密** 中添加加密变量 `ADMIN_PASSWORD`（环境变量优先级高于 KV）。

2. **创建并部署 Worker**
   - 进入 **Workers 和 Pages** → **创建 (Create)** → **从 Hello World 开始** → 点击 **部署** → **编辑代码**。
   - 将本仓库的 [`_worker.js`](./_worker.js) 全量粘贴覆盖并点击 **部署 (Deploy)**。

3. **绑定 KV 与自定义域名**
   - 进入 Worker 的 **设置 (Settings)** → **绑定 (Bindings)** → 添加 **KV 命名空间**：
     - **变量名称**：必须填 `SUB_KV`
     - **KV 命名空间**：选择第 1 步创建的命名空间
   - 在 **域和路由 (Domains & Routes)** 中绑定你自己的自定义域名（国内直连建议绑定自定义域，避免 `workers.dev` 被阻断）。

4. **开始使用**
   - 访问 `https://你的域名/manager`，输入密码登录。
   - 点击右上角 **「+ 新增/修改订阅」**，填入自定义标识（如 `my_et`）和原始 EdgeTunnel 订阅链接。
   - 点选想拉取的国家（可多选），点击 **「复制聚合订阅」** 粘贴到 v2rayN / Shadowrocket 等客户端，点击更新订阅即可！

#### 方式二：GitHub 关联部署 / Wrangler CLI

本仓库已内置 [`wrangler.toml`](./wrangler.toml) 与 [`package.json`](./package.json)：

- **Cloudflare Pages / Workers Git 集成**：Fork 或上传本仓库到你的 GitHub，在 Cloudflare 控制台直接连接仓库，绑定变量名为 `SUB_KV` 的 KV 命名空间并设置 `ADMIN_PASSWORD` 即可自动持续部署。
- **本地 Wrangler CLI**：
  ```bash
  npm install
  # 编辑 wrangler.toml，填入你的 SUB_KV namespace id
  npx wrangler secret put ADMIN_PASSWORD
  npm run deploy
  ```

### 🔗 路由与 URL 参数速查

| 路径 / 参数 | 说明 | 示例 |
| :--- | :--- | :--- |
| `/` | 在线 BPB JSON 节点转换器首页 | `https://你的域名/` |
| `/manager` | 独立多国管理面板（需密码登录） | `https://你的域名/manager` |
| `/sub/<标识>` | 聚合订阅入口（客户端填入此地址） | `https://你的域名/sub/catandfish` |
| `/sub/<标识>?cc=US,JP` | 不改后台配置，临时按指定多国拉取一次 | `https://你的域名/sub/catandfish?cc=US,JP` |
| `/sub/<标识>?pass=1` | 临时跳过重写与转换，原样透传上游订阅 | `https://你的域名/sub/catandfish?pass=1` |
| `/sub/<标识>?b64=1` / `0` | 强制输出 Base64 (`1`) 或明文 (`0`) | `https://你的域名/sub/catandfish?b64=1` |
| `/ips/<标识>` | 输出纯文本 `IP:端口#标签` 列表（可供优选 API 用） | `https://你的域名/ips/catandfish` |

> **KV 保留键说明**：所有双下划线 `__` 开头的键为系统内部键（`__ADMIN_PASS__` 存密码，`__cfg__:<标识>` 存对应链接的国家配置），管理面板会自动隐藏，不会干扰你的订阅列表。

### 🛠️ 常见问题（FAQ）

<details>
<summary><b>1. 为什么切到美国后 Claude 正常，但 Gemini 提示「未在当前国家推出」？</b></summary>

- **机制原因**：Claude 套了 Cloudflare CDN，会走你配置的美国 ProxyIP；但 Google/Gemini 不走 ProxyIP，而是由当前节点连上的 Cloudflare 边缘机房直接出站。部分 Cloudflare 共享出口 IP 段会被 Google 误判为不支持地区。
- **UDP / QUIC 泄露**：如果客户端只开了系统代理而没开 TUN，Chrome/Edge 访问 Google 会优先走 UDP QUIC，导致直连暴露本地 IP。
- **解决办法**：① 在多选生成的节点中换一条真连接可用的节点，并用无痕窗口访问 `google.com/ncr` 确认页脚地区；② 在客户端开启 **TUN 模式**，或在浏览器 `chrome://flags/#enable-quic` 关闭 QUIC。

</details>

<details>
<summary><b>2. 刚在 /manager 切完国家，立刻更新订阅还是旧地区？</b></summary>

Cloudflare KV 为全球最终一致性存储，同区域通常秒级生效，跨区域偶有 10～30 秒同步延迟。稍等十几秒再刷新一次订阅即可。

</details>

<details>
<summary><b>3. 某些冷门国家解析不出 IP 怎么办？</b></summary>

Worker 会自动为解析不出 A 记录的国家生成 `回退` 节点（使用原域名），不影响其他已选国家。你可以在卡片中将「域名来源」改为 **双源合并**，或切到 **自定义域名/IP** 填入自筛的反代 IP。

</details>

---

## 🇺🇸 English

### 💡 Why EdgeSub-Hub? (4 Real Pain Points Solved)

Managing **EdgeTunnel** (and mixed EdgeTunnel / BPB) subscriptions usually means fighting dead public ProxyIPs, editing Cloudflare environment variables over and over, and redeploying workers just to switch countries. **EdgeSub-Hub** fixes all of that in a single free-tier Cloudflare Worker:

1. **Zero-Touch Country Switching with Multi-Select**: Never edit or redeploy your upstream EdgeTunnel workers again. Open `/manager`, toggle one or multiple countries per subscription (e.g., `JP + US + SG`), hit *Update Subscription* in your proxy client, and every node switches instantly.
2. **Real-Time DoH IP Unpacking (No More `-1` Dead Nodes)**: Instead of a single domain entry that might resolve to a dead IP, EdgeSub-Hub queries Cloudflare DoH (`1.1.1.1`) in real time to unpack **all** A records behind community ProxyIP pools (`ProxyIP.<CC>.CMLiussss.net`, `proxyip.<cc>.fxxk.dedyn.io`, or both merged & deduplicated), injects `proxyip` into the WS path (fixing `%253A` double-encoding bugs), and lets you batch-test real latency locally.
3. **Per-Subscription Isolation**: Host unlimited subscriptions under one custom domain in Cloudflare KV. Each token has its own independent country list, ProxyIP source, port, or custom IP list. BPB Xray JSON arrays are automatically detected, converted, and left untouched by country rewriting.
4. **Automatic Upstream Country Detection**: Opening `/manager` concurrently inspects your upstream subscriptions (parsing `proxyip` paths, hostnames, flag emojis, city names, and Cloudflare IATA airport codes like `NRT`/`LAX`/`SIN`) and displays detected countries—or `UNKNOWN` when undetectable.

### ✨ Key Features

- **Per-Link Multi-Country Picker**: 11 built-in country presets + arbitrary 2-letter ISO codes (`CA,FR,TR`), with 350ms debounced auto-save to KV.
- **Flexible ProxyIP Sources**: Switch between `CMLiussss`, `fxxk.dedyn.io`, `Dual-Source Merge`, or `Custom Domains/IPs` (`domain`, `IP:port#remark`).
- **Smart Template Cloning**: Extracts your upstream VLESS / Trojan node template (preserving UUID, SNI, Host, TLS, WS Path) and preserves Base64 / plain-text encoding automatically.
- **Bonus Plain-Text IP API (`/ips/<token>`)**: Outputs `IP:port#label` lines ready for EdgeTunnel 2.0's *Preferred IP API*.
- **Built-in BPB JSON Converter (`/`)**: Keeps a clean web UI for converting BPB Xray JSON subscriptions to standard VLESS/Trojan URIs, backed by a CORS-friendly `/proxy` endpoint.
- **100% Free-Tier Friendly**: Single-file `_worker.js`, compatible with both Cloudflare Workers and Cloudflare Pages.

### 🚀 Quick Start (3 Minutes)

#### Option 1: Cloudflare Dashboard (No CLI Needed)

1. **Create a KV Namespace**: Go to **Storage & Databases → KV** and create a namespace (e.g., `SUB_KV`). Add an entry with key `__ADMIN_PASS__` and your desired manager password as the value (or set an encrypted Worker secret named `ADMIN_PASSWORD`, which takes precedence).
2. **Deploy the Worker**: Create a new Worker from *Hello World*, click **Edit code**, paste the entire contents of [`_worker.js`](./_worker.js), and click **Deploy**.
3. **Bind KV & Custom Domain**: Under **Settings → Bindings**, bind your KV namespace with the exact variable name `SUB_KV`. Attach a custom domain under **Domains & Routes**.
4. **Manage Subscriptions**: Visit `https://your-domain.com/manager`, sign in, add your EdgeTunnel subscription links, pick countries, and copy `https://your-domain.com/sub/<token>` into v2rayN, Clash, or Shadowrocket.

#### Option 2: Wrangler CLI / Git Integration

```bash
npm install
# Edit wrangler.toml and set your SUB_KV namespace id
npx wrangler secret put ADMIN_PASSWORD
npm run deploy
```

### 🔗 Endpoints & Query Parameters

| Route / Parameter | Description | Example |
| :--- | :--- | :--- |
| `/` | Web-based BPB JSON node converter | `https://your-domain/` |
| `/manager` | Password-protected multi-country manager UI | `https://your-domain/manager` |
| `/sub/<token>` | Unified subscription endpoint for proxy clients | `https://your-domain/sub/my_et` |
| `/sub/<token>?cc=US,JP` | One-off multi-country override without editing KV | `https://your-domain/sub/my_et?cc=US,JP` |
| `/sub/<token>?pass=1` | Bypass rewriting/conversion and forward upstream as-is | `https://your-domain/sub/my_et?pass=1` |
| `/sub/<token>?b64=1` / `0` | Force Base64 (`1`) or plain text (`0`) output | `https://your-domain/sub/my_et?b64=1` |
| `/ips/<token>` | Plain-text `IP:port#label` list for Preferred IP APIs | `https://your-domain/ips/my_et` |

### 📄 License

Released under the [MIT License](./LICENSE). This project is intended for network research, learning, and lawful personal proxy management only.
