<div align="center">

# 🌍 EdgeSub-Hub

**一个自定义域名聚合全部订阅 · `/manager` 子页面集中管理并一键切换 EdgeTunnel 多国优选 IP**

**One Custom Domain for All Subscriptions · Centralized `/manager` Panel for EdgeTunnel Multi-Country ProxyIP Switching**

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2F%20Pages-F38020?style=flat-square&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Clients: v2rayN & v2rayNG](https://img.shields.io/badge/Clients-v2rayN%20%7C%20v2rayNG-0EA5E9?style=flat-square)](https://github.com/2dust/v2rayN)
[![Zero Cost](https://img.shields.io/badge/Cost-Free%20Tier-10B981?style=flat-square)](https://developers.cloudflare.com/workers/platform/pricing/)
[![License: MIT](https://img.shields.io/badge/License-MIT-6366F1?style=flat-square)](./LICENSE)

[简体中文](#-中文说明) · [English](#-english)

</div>

---

## 🇨🇳 中文说明

### 💡 为什么需要 EdgeSub-Hub？（核心解决 4 大痛点）

如果你手里有一堆 **EdgeTunnel**（或混合了 BPB）订阅，大概率被这些问题折磨过：

1. **订阅链接散落各处，每次切国家都要逐个登后台甚至重新部署？**
   👉 **一个自定义域名 + `/manager` 子网页集中掌控全局**：把所有原始订阅收口到**同一个自定义域名**下（`/sub/<你的标识>`），不用再记一堆零散的 `workers.dev` / `pages.dev` 链接，也无需给每个项目单独绑域名。打开 `https://你的域名/manager` 子页面，一个界面就能集中查看、增删并连续更新全部链接的国家配置，**零改动原 EdgeTunnel 后台**，客户端刷新订阅立刻生效。
2. **公共反代域名只生成 1 条节点，刚好抽到失效 IP（测速 `-1`）只能干等？**
   👉 **Cloudflare DoH 实时解包全量 IP**：Worker 在拉取订阅时自动解析 `ProxyIP.<国家>.CMLiussss.net`、`proxyip.<国家>.fxxk.dedyn.io`（支持**双源合并去重**）背后的全部 A 记录，一次性把所有候选 IP 生成独立节点（自动写入路径 `proxyip` 并修复冒号双重编码 `%253A` 问题）。你只需在 **v2rayN / v2rayNG** 中一键更新订阅、全选测真连接，挑延迟最低的节点即可。
3. **多条订阅（自己用 / 家人用 / 分设备用）地区需求不同，改一处全受影响？**
   👉 **按链接独立分国 + 单订阅自由多选**：每条存在 KV 中的订阅都有独立卡片，可以各自勾选任意多个国家（如同时拉 `JP + US + SG`）、切换反代源、改端口或填自定义 IP，彼此完全独立。BPB 的 Xray JSON 订阅会自动识别转换为通用节点并跳过国家重写。
4. **旧订阅太多，根本记不清每条现在到底配的是哪个国家？**
   👉 **上游国家自动识别**：打开 `/manager` 自动并发拉取所有上游订阅，从 `proxyip` 路径、主机名、国旗 Emoji、中文地名及 Cloudflare 三字机场代码（`NRT`/`LAX`/`SIN` 等）中反推当前国家，识别不到则明确标为 `UNKNOWN`，告别盲猜。

> **📱 客户端适配说明**：本项目 `/sub/<标识>` 接口输出标准 **VLESS / Trojan 节点列表（Base64 / 明文）**，目前主要适配并验证于 **v2rayN（Windows / 桌面端）** 与 **v2rayNG（Android）**。暂不直接生成 Clash YAML 或 Sing-box JSON 规则配置（开启 `?pass=1` 时可原样透传上游订阅）。

### ✨ 核心功能一览

- **单域名多订阅聚合**：只需绑定 1 个自定义域名，通过 `/sub/<自定义标识>` 统一分发 KV 中托管的全部订阅，告别直连 `workers.dev` 被阻断的烦恼。
- **`/manager` 集中管理子页面**：密码鉴权登录后，同屏管理所有订阅的增删改查、国家多选（11 个常用预设 + 任意两位 ISO 国家代码如 `CA,FR,TR`）与实时 IP 预览，点选后 350ms 自动写入 KV。
- **多反代源 & 自定义模式**：支持 `CMLiussss`、`fxxk.dedyn.io`、`双源合并` 以及 `自定义域名/IP`（支持 `域名`、`IP:端口#备注` 混填）。
- **节点参数智能补齐**：从上游提取 VLESS / Trojan 模板（完整保留 UUID、SNI、Host、WS Path），自动补全 `host` / `sni` / `tls` 并按原格式返回。
- **附赠纯文本优选 API**：提供 `/ips/<标识>` 接口，可直接给 EdgeTunnel 2.0 的「优选 API」功能使用。
- **内置 JSON 转换器与防跨域代理**：首页 `/` 保留完整的 BPB JSON → 通用节点在线转换工具，支持 `/proxy` 解决前端 CORS 限制。
- **零服务器成本**：单文件 `_worker.js`，完全运行在 Cloudflare 免费套餐内（Workers / Pages 均兼容）。

### 🔄 工作原理

```mermaid
flowchart LR
    A["代理客户端 (v2rayN / v2rayNG)"] -->|"GET /sub/你的标识"| B["EdgeSub-Hub Worker (单自定义域名)"]
    B -->|"1. 读取订阅链接与国家配置"| C[("Cloudflare KV (SUB_KV)")]
    B -->|"2. 拉取上游节点模板"| D["上游 EdgeTunnel / BPB 订阅"]
    B -->|"3. DoH 实时解包全量反代 IP"| E["Cloudflare DoH (1.1.1.1)"]
    B -->|"4. 克隆节点并注入 proxyip 返回"| A
    F["集中管理子网页 (/manager)"] -->|"一站式批量管理全部订阅配置"| B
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
   - 在 **域和路由 (Domains & Routes)** 中绑定你自己的 1 个自定义域名（国内直连强烈建议绑定自定义域，避免 `workers.dev` 被阻断）。

4. **开始使用**
   - 访问 `https://你的域名/manager`，输入密码登录。
   - 点击右上角 **「+ 新增/修改订阅」**，依次添加你的各条原始 EdgeTunnel 订阅链接并设定自定义标识（如 `my_et`）。
   - 在每张卡片上独立点选目标国家（可多选），点击 **「复制聚合订阅」** 粘贴到 **v2rayN** 或 **v2rayNG**，点击更新订阅即可拉取全量节点并测真连接。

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
| `/manager` | 集中管理子网页（密码登录，管理全部 KV 订阅与国家配置） | `https://你的域名/manager` |
| `/sub/<标识>` | 聚合订阅入口（填入 v2rayN / v2rayNG） | `https://你的域名/sub/catandfish` |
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
- **解决办法**：① 在多选生成的节点中换一条真连接可用的节点，并用无痕窗口访问 `google.com/ncr` 确认页脚地区；② 在 v2rayN / v2rayNG 开启 **TUN 模式**，或在浏览器 `chrome://flags/#enable-quic` 关闭 QUIC。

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

Managing multiple **EdgeTunnel** (and BPB) subscriptions usually means juggling scattered URLs, fighting dead public ProxyIPs, and redeploying workers every time you want to change regions. **EdgeSub-Hub** solves this in a single free-tier Cloudflare Worker:

1. **One Custom Domain + Centralized `/manager` Subpage for All Links**: Consolidate all your EdgeTunnel and BPB subscriptions under **one custom domain** (`/sub/<token>`). Open `https://your-domain/manager` to view, add, edit, and update country settings for every subscription in one place—with **zero changes to your upstream EdgeTunnel backends**.
2. **Real-Time DoH IP Unpacking (No More `-1` Dead Nodes)**: Instead of a single domain entry that might resolve to a dead IP, EdgeSub-Hub queries Cloudflare DoH (`1.1.1.1`) in real time to unpack **all** A records behind community ProxyIP pools (`ProxyIP.<CC>.CMLiussss.net`, `proxyip.<cc>.fxxk.dedyn.io`, or both merged & deduplicated), injects `proxyip` into the WS path (fixing `%253A` double-encoding bugs), and lets you batch-test real latency locally in **v2rayN / v2rayNG**.
3. **Per-Subscription Isolation & Multi-Country Selection**: Each KV-stored subscription has its own independent card—pick one or multiple countries per link (e.g., `JP + US + SG`), choose the ProxyIP source, set ports, or enter custom IPs without affecting any other link. BPB Xray JSON arrays are automatically detected, converted, and skipped from country rewriting.
4. **Automatic Upstream Country Detection**: Opening `/manager` concurrently inspects upstream subscriptions (parsing `proxyip` paths, hostnames, flag emojis, city names, and Cloudflare IATA airport codes like `NRT`/`LAX`/`SIN`) and displays detected countries—or `UNKNOWN` when undetectable.

> **📱 Supported Clients**: The `/sub/<token>` endpoint outputs standard **VLESS / Trojan URI lists (Base64 or plain text)** and is currently adapted and tested for **v2rayN (Desktop)** and **v2rayNG (Android)**. Native Clash YAML / Sing-box JSON profile generation is not included (use `?pass=1` to forward upstream profiles as-is).

### ✨ Key Features

- **Single-Domain Subscription Hub**: Bind just 1 custom domain to serve and manage all KV-stored subscriptions via `/sub/<token>`.
- **Centralized `/manager` Panel**: Password-protected dashboard to add/edit/delete subscriptions, multi-select countries (11 presets + arbitrary 2-letter ISO codes like `CA,FR,TR`), and preview resolved IPs with 350ms debounced auto-save.
- **Flexible ProxyIP Sources**: Switch between `CMLiussss`, `fxxk.dedyn.io`, `Dual-Source Merge`, or `Custom Domains/IPs` (`domain`, `IP:port#remark`).
- **Smart Template Cloning**: Extracts your upstream VLESS / Trojan template (preserving UUID, SNI, Host, TLS, WS Path) and preserves Base64 / plain-text encoding automatically.
- **Bonus Plain-Text IP API (`/ips/<token>`)**: Outputs `IP:port#label` lines ready for EdgeTunnel 2.0's *Preferred IP API*.
- **Built-in BPB JSON Converter (`/`)**: Web UI for converting BPB Xray JSON subscriptions to standard VLESS/Trojan URIs, backed by a CORS-friendly `/proxy` endpoint.
- **100% Free-Tier Friendly**: Single-file `_worker.js`, compatible with both Cloudflare Workers and Cloudflare Pages.

### 🚀 Quick Start (3 Minutes)

#### Option 1: Cloudflare Dashboard (No CLI Needed)

1. **Create a KV Namespace**: Go to **Storage & Databases → KV** and create a namespace (e.g., `SUB_KV`). Add an entry with key `__ADMIN_PASS__` and your desired manager password as the value (or set an encrypted Worker secret named `ADMIN_PASSWORD`, which takes precedence).
2. **Deploy the Worker**: Create a new Worker from *Hello World*, click **Edit code**, paste the entire contents of [`_worker.js`](./_worker.js), and click **Deploy**.
3. **Bind KV & Custom Domain**: Under **Settings → Bindings**, bind your KV namespace with the exact variable name `SUB_KV`. Attach a single custom domain under **Domains & Routes**.
4. **Manage Subscriptions**: Visit `https://your-domain.com/manager`, sign in, add all your EdgeTunnel subscription links, pick countries per link, and copy `https://your-domain.com/sub/<token>` into **v2rayN** or **v2rayNG**.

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
| `/manager` | Password-protected centralized manager subpage | `https://your-domain/manager` |
| `/sub/<token>` | Unified subscription endpoint for v2rayN / v2rayNG | `https://your-domain/sub/my_et` |
| `/sub/<token>?cc=US,JP` | One-off multi-country override without editing KV | `https://your-domain/sub/my_et?cc=US,JP` |
| `/sub/<token>?pass=1` | Bypass rewriting/conversion and forward upstream as-is | `https://your-domain/sub/my_et?pass=1` |
| `/sub/<token>?b64=1` / `0` | Force Base64 (`1`) or plain text (`0`) output | `https://your-domain/sub/my_et?b64=1` |
| `/ips/<token>` | Plain-text `IP:port#label` list for Preferred IP APIs | `https://your-domain/ips/my_et` |

### 📄 License

Released under the [MIT License](./LICENSE). This project is intended for network research, learning, and lawful personal proxy management only.
