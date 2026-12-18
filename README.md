<div align="center">

# 🌍 EdgeSub-Hub

**基于 Cloudflare Workers + Static Assets 的 EdgeTunnel 订阅聚合与单键隔离多国优选 IP 管理面板**

**Cloudflare Workers + Static Assets Hub for EdgeTunnel Subscription Aggregation & Scoped Multi-Country ProxyIP Switching**

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20Static%20Assets-F38020?style=flat-square&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Clients: v2rayN & v2rayNG](https://img.shields.io/badge/Clients-v2rayN%20%7C%20v2rayNG-0EA5E9?style=flat-square)](https://github.com/2dust/v2rayN)
[![Zero Cost](https://img.shields.io/badge/Cost-Free%20Tier-10B981?style=flat-square)](https://developers.cloudflare.com/workers/platform/pricing/)
[![License: MIT](https://img.shields.io/badge/License-MIT-6366F1?style=flat-square)](./LICENSE)

[简体中文](#-中文说明) · [English](#-english)

</div>

---

## 🇨🇳 中文说明

### 🆕 v2.0.0 重大更新（破坏性变更）

- **多文件架构 + Static Assets 托管**：从单文件 `_worker.js` 重构为 `src/`（模块化后端）+ `public/`（纯静态前端）。管理面板页面由边缘直接托管，**不消耗每日 10 万次 Worker 请求额度**；仅 `/api/*`、`/sub/*`、`/ips/*` 触发 Worker。
- **纯净单职责架构（直接访问 `/` 即管理面板）**：移除原内置主页与独立转换器页面，适合直接绑定独立子域名（如 `sub.example.com`）部署，KV 空间完全专用于订阅配置（旧路径 `/manager` 自动 302 重定向到 `/`）。
- **双模式登录（单键隔离 + 管理员全局）**：普通用户输入自己对应的 `SUB_KV` 键名（如 `aaa`）仅能查看和修改该订阅；管理员输入 `__ADMIN_PASS__`（或 Worker 加密变量 `ADMIN_PASSWORD`）可查看、增删并集中管理全部订阅。
- **自定义抓取 IP 数量与随机抽样**：支持为每条订阅单独设置每国抓取上限（默认 `50`，填 `0` 表示不限制）以及超限时随机抽样开关，也支持在订阅链接上临时传参覆盖（如 `/sub/aaa?limit=20`）。
- **开源友好配置**：`wrangler.jsonc` 不写死个人 KV ID，关联 GitHub 部署时支持 Cloudflare 自动创建并绑定 `SUB_KV`。

> **从 v1.x 升级说明**：v2.0.0 改为多文件工程，请使用 **Cloudflare Git 集成**或 **Wrangler CLI** 部署（不再支持控制台粘贴单文件）。原有 `__ADMIN_PASS__` / `ADMIN_PASSWORD` 继续有效，输入后进入管理员全局视图；普通用户直接输入自己的订阅键名即可隔离登录。

### 💡 核心能力

- **单子域多订阅聚合**：绑定 1 个自定义子域名（如 `sub.example.com`），通过 `/sub/<标识>` 统一分发 KV 中的 EdgeTunnel / BPB 订阅（BPB JSON 订阅仍自动识别转换为标准节点）。
- **DoH 实时解包全量反代 IP**：拉取订阅时实时解析 `ProxyIP.<国家>.CMLiussss.net`、`proxyip.<国家>.fxxk.dedyn.io`（支持双源合并去重）或自定义域名/IP，按上限抽样并自动注入路径 `proxyip`。
- **单键隔离管理面板（`/`）**：输入自己的 `SUB_KV` 键名登录，支持上游国家自动识别、11 个常用国家预设 + 任意两位 ISO 代码多选、实时 IP 预览与自动保存。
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
│   ├── config.js         # 常量、国家映射、配置校验与读取
│   ├── utils.js          # Base64、IP 判断、随机抽样、JSON 响应
│   ├── sub.js            # BPB 转换、DoH 解包、数量限制、EdgeTunnel 重写
│   ├── detect.js         # 上游订阅国家自动识别
│   └── api.js            # 单键隔离管理接口 (/api/*)
└── public/
    ├── index.html        # 独立订阅管理面板（根路径 /）
    ├── css/
    │   └── manager.css
    └── js/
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
    F["独立管理面板 (/)"] -->|"单键隔离读写配置"| B
```

### 🚀 快速部署

#### 方式 A：GitHub 关联自动部署（推荐）

1. Fork 或推送本仓库到 GitHub。
2. 在 [Cloudflare 控制台](https://dash.cloudflare.com/) → **Workers 和 Pages** → **创建** → **连接到 Git**，选择本仓库直接部署（Cloudflare 会自动创建并绑定 `SUB_KV` 命名空间）。
3. 在 Worker 的 **设置 → 域和路由** 中添加自定义域名（如 `sub.example.com`）。
4. 打开绑定的 `SUB_KV` 命名空间，添加你的订阅键值对（例如：键 `aaa`，值 `https://你的上游订阅链接`），随后访问 `https://sub.example.com/` 输入 `aaa` 即可管理。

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
| `/` | 单键隔离订阅管理面板（输入 KV 键名登录） | `https://sub.example.com/` |
| `/manager` | 兼容旧路径，自动 302 重定向到 `/` | `https://sub.example.com/manager` |
| `/sub/<标识>` | 聚合订阅入口（填入 v2rayN / v2rayNG） | `https://sub.example.com/sub/aaa` |
| `/sub/<标识>?cc=US,JP&limit=20` | 临时覆盖目标国家与每国 IP 上限（不改 KV） | `https://sub.example.com/sub/aaa?cc=US,JP&limit=20` |
| `/sub/<标识>?pass=1` | 跳过重写与转换，原样透传上游订阅 | `https://sub.example.com/sub/aaa?pass=1` |
| `/sub/<标识>?b64=1` / `0` | 强制输出 Base64 (`1`) 或明文 (`0`) | `https://sub.example.com/sub/aaa?b64=1` |
| `/ips/<标识>` | 输出纯文本 `IP:端口#标签` 列表（支持 `?cc=&limit=`） | `https://sub.example.com/ips/aaa` |

> **KV 存储结构说明**：每条订阅以**单键合并 JSON** 形式存储（键名为 `<标识>`，值为 `{"url":"...","config":{...}}`），建议直接在管理员面板的 **「+ 新增 / 修改订阅」** 中增删改，无需手写 JSON。旧版纯 URL 与 `__cfg__:<标识>` 键自动兼容，管理员登录后可点击 **「一键合并旧 KV」** 自动精简清理。双下划线 `__` 开头的键（如 `__ADMIN_PASS__`）为系统保留键。

### 🛠️ 常见问题（FAQ）

<details>
<summary><b>1. 为什么切到美国后 Claude 正常，但 Gemini 提示「未在当前国家推出」？</b></summary>

- **机制原因**：Claude 套了 Cloudflare CDN，会走你配置的美国 ProxyIP；但 Google/Gemini 不走 ProxyIP，而是由当前节点连上的 Cloudflare 边缘机房直接出站。部分 Cloudflare 共享出口 IP 段会被 Google 误判为不支持地区。
- **UDP / QUIC 泄露**：如果客户端只开了系统代理而没开 TUN，Chrome/Edge 访问 Google 会优先走 UDP QUIC，导致直连暴露本地 IP。
- **解决办法**：① 在生成的节点中换一条真连接可用的节点，并用无痕窗口访问 `google.com/ncr` 确认页脚地区；② 在 v2rayN / v2rayNG 开启 **TUN 模式**，或在浏览器 `chrome://flags/#enable-quic` 关闭 QUIC。

</details>

<details>
<summary><b>2. 刚切完国家，立刻更新订阅还是旧地区？</b></summary>

Cloudflare KV 为全球最终一致性存储，同区域通常秒级生效，跨区域偶有 10～30 秒同步延迟。稍等十几秒再刷新一次订阅即可。

</details>

<details>
<summary><b>3. 某些冷门国家解析不出 IP 怎么办？</b></summary>

Worker 会自动为解析不出 A 记录的国家生成 `回退` 节点（使用原域名），不影响其他已选国家。你可以在面板中将「域名来源」改为 **双源合并**，或切到 **自定义域名/IP** 填入自筛的反代 IP。

</details>

---

## 🇺🇸 English

### 🆕 What's New in v2.0.0 (Breaking Changes)

- **Multi-File Workers + Static Assets**: Refactored from single-file `_worker.js` into modular `src/` + static `public/`. The web UI is served directly from the edge without consuming your daily Worker request quota.
- **Focused Single-Purpose Hub (Panel Directly at `/`)**: Removed the landing page and standalone converter/proxy routes so `edgetunnel-sub-hub` can be mounted cleanly on its own subdomain (e.g., `sub.example.com`) with a dedicated `SUB_KV` namespace. Legacy `/manager` redirects to `/`.
- **Dual-Mode Login (Scoped User + Global Admin)**: Regular users sign in with their own `SUB_KV` key name (e.g., `aaa`) for isolated access; admins sign in with `__ADMIN_PASS__` (or Worker secret `ADMIN_PASSWORD`) to view, add, edit, and delete all subscriptions.
- **Custom IP Limit & Random Sampling**: Configurable per-country IP cap (`50` by default, `0` = unlimited) and random sampling per subscription, or override on the fly via `?limit=20`.
- **Zero-Config Public Repo**: `wrangler.jsonc` omits hardcoded KV IDs and uses Cloudflare automatic provisioning for one-click Git deployments.

### 🚀 Quick Start

1. Fork or push this repo to GitHub and connect it in **Cloudflare Dashboard → Workers & Pages → Connect to Git** (`SUB_KV` will be auto-provisioned).
2. Attach a custom subdomain (e.g., `sub.example.com`) under **Settings → Domains & Routes**.
3. Add your subscription entries in `SUB_KV` (`key = <token>`, `value = <upstream URL>`), then open `https://sub.example.com/` and sign in with `<token>`.

### 🔗 Endpoints & Query Parameters

| Route / Parameter | Description | Example |
| :--- | :--- | :--- |
| `/` | Per-KV-key isolated subscription manager | `https://sub.example.com/` |
| `/manager` | Legacy redirect to `/` | `https://sub.example.com/manager` |
| `/sub/<token>` | Unified subscription endpoint for v2rayN / v2rayNG | `https://sub.example.com/sub/aaa` |
| `/sub/<token>?cc=US,JP&limit=20` | One-off country & IP-limit override | `https://sub.example.com/sub/aaa?cc=US,JP&limit=20` |
| `/sub/<token>?pass=1` | Bypass rewriting and forward upstream as-is | `https://sub.example.com/sub/aaa?pass=1` |
| `/sub/<token>?b64=1` / `0` | Force Base64 (`1`) or plain text (`0`) output | `https://sub.example.com/sub/aaa?b64=1` |
| `/ips/<token>` | Plain-text `IP:port#label` list (supports `?cc=&limit=`) | `https://sub.example.com/ips/aaa` |

### 📄 License

Released under the [MIT License](./LICENSE). This project is intended for network research, learning, and lawful personal proxy management only.
