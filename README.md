<div align="center">

# 🌍 EdgeSub-Hub

**基于 Cloudflare Workers + Static Assets 的 EdgeTunnel 订阅聚合、双模式权限管理与多国优选 IP 切换面板**

**Cloudflare Workers + Static Assets Hub for EdgeTunnel Subscription Aggregation, Dual-Mode Management & Multi-Country ProxyIP Switching**

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20Static%20Assets-F38020?style=flat-square&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Version](https://img.shields.io/badge/Version-v1.4.0-8B5CF6?style=flat-square)](./package.json)
[![Clients: v2rayN & v2rayNG](https://img.shields.io/badge/Clients-v2rayN%20%7C%20v2rayNG-0EA5E9?style=flat-square)](https://github.com/2dust/v2rayN)
[![Zero Cost](https://img.shields.io/badge/Cost-Free%20Tier-10B981?style=flat-square)](https://developers.cloudflare.com/workers/platform/pricing/)
[![License: MIT](https://img.shields.io/badge/License-MIT-6366F1?style=flat-square)](./LICENSE)

[简体中文](#-中文说明) · [English](#-english)

</div>

---

## 🇨🇳 中文说明

### 🆕 版本更新记录（v1.1 → v1.4）

- **v1.4（当前）· 出入口 IP 一致开关 & 低延迟优选入口**：
  - 新增 **「出入口 IP 一致」** 复选框（默认勾选，与旧行为一致）。
  - 取消勾选后，客户端入口自动改走 **低延迟 Cloudflare 优选域名/IP**（留空沿用上游模板原入口，也可自定义填入如 `cf.090227.xyz` 或自筛优选 IP），同时后端强制将抓到的目标国家反代 IP 写入 `path` 的 `proxyip`，大幅减少测速 `-1` 的节点。
- **v1.3 · KV 单键合并存储 & 一键迁移**：
  - 将每条订阅的原始链接与国家/数量配置合并为 **单条 KV JSON**（`{"url":"...","config":{...}}`），拉取订阅时 KV 读取次数减半。
  - 无缝兼容旧版纯 URL 与 `__cfg__:<标识>` 键；管理员登录后提供 **「一键合并旧 KV」** 与卡片 **「改链接」** 按钮，日常维护全部在面板完成，无需手写 KV JSON。
- **v1.2 · 双模式权限登录（管理员全局 + 普通用户单键隔离）**：
  - 在同一登录框输入 `__ADMIN_PASS__`（或 Worker 加密变量 `ADMIN_PASSWORD`）进入**管理员模式**，可查看、增删、修改全部订阅。
  - 输入对应 `SUB_KV` 键名（如 `aaa`）进入**单键隔离模式**，仅能查看和修改该订阅配置，避免多人共用时误触他人设置。
- **v1.1 · 多文件模块化 + Static Assets + 自定义抓取上限**：
  - 由单文件 `_worker.js` 重构为 `src/`（模块化后端）+ `public/`（Cloudflare Static Assets），面板页面由边缘直接托管，不消耗每日 10 万次 Worker 请求额度。
  - 根路径 `/` 直接作为管理面板（旧路径 `/manager` 自动 302 重定向到 `/`），移除无关主页与独立转换器，方便挂载独立子域名（如 `sub.example.com`）。
  - 支持每条订阅独立配置每国抓取 IP 上限（默认 `50`，`0` 为不限制）、超限时随机抽样以及 URL 参数 `?limit=N` 临时覆盖；`wrangler.jsonc` 采用自动绑定 `SUB_KV`，不再写死个人 KV ID。

> **从 v1.0 升级提示**：v1.1 起改为多文件工程，请改用 **Cloudflare Git 集成**或 **Wrangler CLI** 部署。原有 `__ADMIN_PASS__` / `ADMIN_PASSWORD` 继续有效；管理员首次登录后点击顶栏 **「一键合并旧 KV」** 即可自动精简旧版 `__cfg__:` 键。

### 💡 核心能力

- **单子域多订阅聚合**：绑定 1 个自定义子域名（如 `sub.example.com`），通过 `/sub/<标识>` 统一分发 KV 中的 EdgeTunnel / BPB 订阅（BPB JSON 订阅自动识别转换为标准节点）。
- **DoH 实时解包反代 IP**：拉取订阅时实时解析 `ProxyIP.<国家>.CMLiussss.net`、`proxyip.<国家>.fxxk.dedyn.io`（支持双源合并去重）或自定义域名/IP，按上限抽样并自动注入路径 `proxyip`。
- **出入口灵活切换**：支持 **出入口 IP 一致**（地区统一）与 **低延迟优选入口 + 反代出口**（高连通率、少 `-1`）两种模式按订阅独立切换。
- **双模式管理面板（`/`）**：支持上游国家自动识别、11 个常用国家预设 + 任意两位 ISO 代码多选、实时 IP 预览与自动保存。
- **纯文本优选 API（`/ips/<标识>`）**：输出 `IP:端口#标签` 列表，支持 `?cc=US,JP&limit=50` 临时覆盖。

> **📱 客户端适配说明**：`/sub/<标识>` 输出标准 **VLESS / Trojan 节点列表（Base64 / 明文）**，主要适配并验证于 **v2rayN（桌面端）** 与 **v2rayNG（Android）**。如需原样透传上游订阅可附加 `?pass=1`。

### 📁 项目目录结构

```text
edgetunnel-sub-hub/
├── wrangler.jsonc        # Cloudflare Workers + Static Assets 配置
├── package.json
├── LICENSE
├── src/
│   ├── index.js          # 主路由入口
│   ├── config.js         # 常量、国家映射、单键 KV 解析与配置校验
│   ├── utils.js          # Base64、IP 判断、随机抽样、JSON 响应
│   ├── sub.js            # BPB 转换、DoH 解包、出入口重写与数量限制
│   ├── detect.js         # 上游订阅国家自动识别
│   └── api.js            # 双模式管理 API (/api/*)
└── public/
    ├── index.html        # 管理面板（直接挂载在根路径 /）
    ├── css/
    │   └── manager.css
    └── js/
        └── manager.js
```

### 🔄 工作原理

```mermaid
flowchart LR
    A["代理客户端 (v2rayN / v2rayNG)"] -->|"GET /sub/你的标识"| B["EdgeSub-Hub Worker"]
    B -->|"1. 单次读取合并 JSON (url + config)"| C[("Cloudflare KV (SUB_KV)")]
    B -->|"2. 拉取上游节点模板"| D["上游 EdgeTunnel / BPB 订阅"]
    B -->|"3. DoH 实时解包并按上限抽样"| E["Cloudflare DoH (1.1.1.1)"]
    B -->|"4. 按出入口模式克隆节点并注入 proxyip"| A
    F["管理面板 (/)"] -->|"管理员全局 / 普通用户单键隔离"| B
```

### 🚀 快速部署

#### 方式 A：GitHub 关联自动部署（推荐）

1. Fork 或推送本仓库到 GitHub。
2. 在 [Cloudflare 控制台](https://dash.cloudflare.com/) → **Workers 和 Pages** → **创建** → **连接到 Git**，选择本仓库直接部署（Cloudflare 会自动创建并绑定 `SUB_KV` 命名空间）。
3. 在 Worker 的 **设置 → 域和路由** 中添加自定义域名（如 `sub.example.com`）。
4. 配置管理员密码（任选其一）：
   - 在 Worker **设置 → 变量和机密** 中添加加密变量 `ADMIN_PASSWORD`（优先级最高）；或
   - 在绑定的 `SUB_KV` 中新增键 `__ADMIN_PASS__` 并填入密码。
5. 访问 `https://sub.example.com/` 输入管理员密码登录，点击 **「+ 新增 / 修改订阅」** 添加你的各条订阅即可。

#### 方式 B：本地 Wrangler CLI 部署

```bash
npm install
npx wrangler login
npx wrangler deploy
```

*(如需复用已有 KV 命名空间，可在本地新建被 `.gitignore` 忽略的 `wrangler.local.jsonc` 填入真实 `id`，并用 `npx wrangler deploy -c wrangler.local.jsonc` 部署。)*

### 🔗 路由与 URL 参数速查

| 路径 / 参数 | 说明 | 示例 |
| :--- | :--- | :--- |
| `/` | 管理面板（支持管理员密码全局管理 / 普通 KV 键名隔离登录） | `https://sub.example.com/` |
| `/manager` | 兼容旧路径，自动 302 重定向到 `/` | `https://sub.example.com/manager` |
| `/sub/<标识>` | 聚合订阅入口（填入 v2rayN / v2rayNG） | `https://sub.example.com/sub/aaa` |
| `/sub/<标识>?cc=US,JP&limit=20` | 临时覆盖目标国家与每国 IP 上限（不改 KV） | `https://sub.example.com/sub/aaa?cc=US,JP&limit=20` |
| `/sub/<标识>?pass=1` | 跳过重写与转换，原样透传上游订阅 | `https://sub.example.com/sub/aaa?pass=1` |
| `/sub/<标识>?b64=1` / `0` | 强制输出 Base64 (`1`) 或明文 (`0`) | `https://sub.example.com/sub/aaa?b64=1` |
| `/ips/<标识>` | 输出纯文本 `IP:端口#标签` 列表（支持 `?cc=&limit=`） | `https://sub.example.com/ips/aaa` |

> **KV 存储结构说明**：每条订阅以**单键合并 JSON** 存储（键名为 `<标识>`，值为 `{"url":"...","config":{...}}`），推荐直接在管理员面板 **「+ 新增 / 修改订阅」** 中增删改，无需手写 JSON。双下划线 `__` 开头的键（如 `__ADMIN_PASS__`）为系统保留键。

### 🛠️ 常见问题（FAQ）

<details>
<summary><b>1. 节点测速出现大量 `-1` 怎么办？</b></summary>

在面板中**取消勾选「出入口 IP 一致」**并保存：客户端入口会改为低延迟 Cloudflare 优选地址（可留空沿用上游模板原入口，或在展开的输入框填写如 `cf.090227.xyz` 等优选域名/IP），反代 IP 会自动写入 `path` 的 `proxyip` 参数，连通率会显著提高。

</details>

<details>
<summary><b>2. 为什么切到美国后 Claude 正常，但 Gemini 提示「未在当前国家推出」？</b></summary>

- **机制原因**：Claude 套了 Cloudflare CDN，会走你配置的美国 ProxyIP；但 Google/Gemini 不走 ProxyIP，而是由当前节点连上的 Cloudflare 边缘机房直接出站。部分 Cloudflare 共享出口 IP 段会被 Google 误判为不支持地区。
- **UDP / QUIC 泄露**：如果客户端只开了系统代理而没开 TUN，Chrome/Edge 访问 Google 会优先走 UDP QUIC，导致直连暴露本地 IP。
- **解决办法**：① 在生成的节点中换一条真连接可用的节点，并用无痕窗口访问 `google.com/ncr` 确认页脚地区；② 在 v2rayN / v2rayNG 开启 **TUN 模式**，或在浏览器 `chrome://flags/#enable-quic` 关闭 QUIC。

</details>

<details>
<summary><b>3. 刚切完国家，立刻更新订阅还是旧地区？</b></summary>

Cloudflare KV 为全球最终一致性存储，同区域通常秒级生效，跨区域偶有 10～30 秒同步延迟。稍等十几秒再刷新一次订阅即可。

</details>

<details>
<summary><b>4. 某些冷门国家解析不出 IP 怎么办？</b></summary>

Worker 会自动为解析不出 A 记录的国家生成 `回退` 节点（使用原域名），不影响其他已选国家。你可以在面板中将「域名来源」改为 **双源合并**，或切到 **自定义域名/IP** 填入自筛的反代 IP。

</details>

---

## 🇺🇸 English

### 🆕 Changelog (v1.1 → v1.4)

- **v1.4 (Current) · Same Entry/Exit IP Toggle & Low-Latency Preferred Entry**:
  - Added the **Same Entry/Exit IP** (`sameEntryExit`) checkbox (checked by default).
  - Unchecking it routes client entry through a **low-latency Cloudflare preferred domain/IP** (reusing the upstream template's original entry by default, or an optional custom `entryHost`) while automatically injecting the target country's ProxyIP into `path` (`proxyip=...`), significantly reducing `-1` unreachable nodes.
- **v1.3 · Single-Key Merged KV Storage & One-Click Migration**:
  - Merged each subscription's upstream URL and config into a single KV JSON entry (`{"url":"...","config":{...}}`), cutting KV reads in half.
  - Seamlessly backward-compatible with legacy plain URLs and `__cfg__:<token>` keys, with a one-click **Merge Legacy KV** button and **Edit URL** action in the admin panel.
- **v1.2 · Dual-Mode Authentication (Admin + Scoped User)**:
  - Sign in with `__ADMIN_PASS__` (or Worker secret `ADMIN_PASSWORD`) for full admin access (view, add, edit, delete all subscriptions).
  - Sign in with an individual `SUB_KV` key name (e.g., `aaa`) for strict single-subscription isolation.
- **v1.1 · Multi-File Workers + Static Assets & Custom IP Fetch Limits**:
  - Refactored from single-file `_worker.js` into modular `src/` + static `public/` served from the edge without consuming daily Worker request quotas.
  - Mounted the manager directly at `/` (legacy `/manager` redirects to `/`), added configurable per-country IP limits (default `50`, `0` = unlimited), random sampling, `?limit=N` overrides, and automatic `SUB_KV` provisioning in `wrangler.jsonc`.

### 🚀 Quick Start

1. Fork or push this repo to GitHub and connect it in **Cloudflare Dashboard → Workers & Pages → Connect to Git** (`SUB_KV` is auto-provisioned).
2. Attach a custom subdomain (e.g., `sub.example.com`) under **Settings → Domains & Routes**.
3. Set an admin password via Worker encrypted secret `ADMIN_PASSWORD` (or KV key `__ADMIN_PASS__`).
4. Visit `https://sub.example.com/`, sign in as admin, and add your subscriptions directly from the panel.

### 🔗 Endpoints & Query Parameters

| Route / Parameter | Description | Example |
| :--- | :--- | :--- |
| `/` | Management panel (admin global mode & per-KV-key isolated mode) | `https://sub.example.com/` |
| `/manager` | Legacy redirect to `/` | `https://sub.example.com/manager` |
| `/sub/<token>` | Unified subscription endpoint for v2rayN / v2rayNG | `https://sub.example.com/sub/aaa` |
| `/sub/<token>?cc=US,JP&limit=20` | One-off country & IP-limit override | `https://sub.example.com/sub/aaa?cc=US,JP&limit=20` |
| `/sub/<token>?pass=1` | Bypass rewriting and forward upstream as-is | `https://sub.example.com/sub/aaa?pass=1` |
| `/sub/<token>?b64=1` / `0` | Force Base64 (`1`) or plain text (`0`) output | `https://sub.example.com/sub/aaa?b64=1` |
| `/ips/<token>` | Plain-text `IP:port#label` list (supports `?cc=&limit=`) | `https://sub.example.com/ips/aaa` |

### 📄 License

Released under the [MIT License](./LICENSE). This project is intended for network research, learning, and lawful personal proxy management only.
