# Mengka Official Plugin Market Registry

**Mengka 官方插件市场注册表**（`plugins.json`），为以下入口提供统一的插件索引、架构安装包元数据与 SHA-256 完整性校验信息：

- **官方网站插件市场**：[`https://mengka.net/plugins.html`](https://mengka.net/plugins.html)（静态索引托管于 `https://mengka.net/registry/plugins.json`）
- **Mengka WebUI 内置市场**：管理后台 `插件服务 → 插件市场` 在线浏览、SHA-256 校验下载与一键导入升级
- **Mengka Windows 桌面版唤起**：支持通过 `mengka://plugins/install?id=<plugin_id>` 协议链接直接唤起本地桌面端确认并安装托管插件

---

## 设计原则：完全兼容现有协议 v3.1 与 `mengka-plugin.json`

本注册表**不改变** Mengka 现有的插件运行与打包规范：

1. **统一通信协议 v3.1**：插件继续使用官方 [Python SDK (`mengka-sdk`)](https://mengka.net/development/python-sdk.html)、[Node.js SDK](https://mengka.net/development/nodejs-sdk.html) 或标准 WebSocket / HTTP / `native-ipc-v1` 协议开发，一套代码同时驱动 `QQbot`（QQ 官方机器人 API v2）、`Android` 与 `Linux` 账号。
2. **托管 IPC 插件 (`mode: "ipc"`)**：安装包根目录保持原有的 `mengka-plugin.json`（`schema: 3`、`framework_api: "3.0.0"`、`runtime.transport: "native-ipc-v1"`）。Linux 框架通过 Docker 容器隔离运行（`linux/amd64`、`linux/arm64`），Windows 框架直接运行原生 `windows/amd64` PE 可执行入口（无需 Docker）。框架在在线安装时先校验 `plugins.json` 中的字节大小与 `sha256`，再交由原有的托管插件导入流水线校验 `mengka-plugin.json`。
3. **独立服务插件 (`mode: "external"`)**：通过正向 WebSocket、反向 WebSocket 或 HTTP API 接入框架的独立进程插件，可在插件市场展示各架构发行包下载、权限说明与接入文档。

---

## 目录结构

```text
Mengka-Plugins-Registry/
├── plugins.json                         # 插件市场主注册表（schema_version: 1）
├── schema/
│   └── plugins.schema.json              # JSON Schema (Draft 2020-12) 规范定义
├── scripts/
│   └── validate-registry.mjs            # 零外部依赖的本地与 CI 校验脚本
└── .github/
    ├── workflows/validate.yml           # PR / Push 自动结构与远程 HEAD 校验
    └── ISSUE_TEMPLATE/submit-plugin.yml # 插件提交与更新表单模板
```

---

## 字段说明

### 分类标识 (`$meta.categories`)

| Category ID | 分类名称 | 说明 |
| --- | --- | --- |
| `official` | 官方与认证 | 官方出品及通过代码审计的认证插件 |
| `bilibili` | B站与直播 | Bilibili 动态、直播推送、舰长互动与账号工具 |
| `group` | 群管与运营 | 入群审核、违禁词拦截、群务自动化与客服运营 |
| `user` | 用户与门户 | 多用户自助门户、账号委托托管与配额管理 |
| `ai` | AI 与对话 | 大语言模型对话、知识库问答与多模态助手 |
| `utility` | 实用工具 | 定时任务、外部 Webhook 桥接与效率工具 |

### 插件条目核心字段

- `plugin_id`：全局唯一标识（仅允许小写字母、数字和单连字符，托管 IPC 插件必须与包内 `mengka-plugin.json` 的 `plugin_id` 完全一致）。
- `badge`：`official`（官方维护）、`verified`（官方认证社区插件）、`community`（社区贡献）。
- `mode`：`ipc`（托管 IPC 插件，支持后台一键安装/升级及 `mengka://` 桌面端唤起）或 `external`（独立进程 WebSocket / HTTP 服务）。
- `platforms`：支持的账号平台数组，取值范围 `["QQbot", "Android", "Linux"]`。
- `permissions`：如实声明插件所需的 `actions` 与 v3.1 `events`（`group_message`、`friend_message`、`group_event`、`friend_event`、`official_interaction`、`official_guild`、`bot_online`、`bot_offline`、`system_event`）。
- `packages`：按目标架构（`windows/amd64`、`linux/amd64`、`linux/arm64`）提供 HTTPS GitHub / Gitee Releases 下载地址（Gitee 须将构建包上传为发行版附件）、精确字节数 `size` 与 64 位小写十六进制 `sha256`。

---

## 如何提交或更新插件

### 方式一：提交 Pull Request（推荐）

1. Fork 本仓库并在你的插件仓库创建正式 **GitHub Release** 或 **Gitee 发行版**，上传构建好的安装包（Gitee 请作为发行版附件上传，勿使用自动生成的源码压缩包）。
2. 计算每个安装包的精确字节数与 SHA-256：

   **Windows PowerShell：**
   ```powershell
   $f = Get-Item .\my-plugin-1.0.0-windows-amd64.zip
   [pscustomobject]@{
     filename = $f.Name
     size     = $f.Length
     sha256   = (Get-FileHash $f.FullName -Algorithm SHA256).Hash.ToLower()
   }
   ```

   **Linux / macOS：**
   ```bash
   stat -c '%n %s' my-plugin-1.0.0-linux-amd64.tar.gz
   sha256sum my-plugin-1.0.0-linux-amd64.tar.gz
   ```

3. 在 `plugins.json` 中新增或更新你的插件条目（社区首次提交请将 `badge` 设为 `"community"`），并更新 `$meta.updated_at`。
4. 在本地运行零依赖校验脚本确认无误后发起 PR：

   ```bash
   # 离线校验 JSON 结构、唯一性、权限名与哈希格式
   node scripts/validate-registry.mjs

   # 连网执行 HTTP HEAD 校验下载链接可达性与文件字节大小一致性
   node scripts/validate-registry.mjs --check-remote
   ```

### 方式二：通过 Issue 表单提交

打开本仓库 [Issues → 提交或更新插件](https://github.com/Carlor-Official/Mengka-Plugins-Registry/issues/new/choose)，按表单填写插件仓库、Release 链接与 SHA-256，由维护者审核后合入。

---

## 安全与审核准则

- **最小权限原则**：仅申请业务实际需要的 API `actions` 和 `events`，严禁无故申请账号凭据提取或与插件功能无关的高敏感接口。
- **不可变版本发布**：同一 `version` 一旦收录，严禁在 GitHub Release 中覆盖替换同名附件（会导致全部客户端 SHA-256 校验拦截）；任何修复必须递增版本号并提交更新 PR。
- **隐私红线**：严禁暗中收集或外传用户登录态、`AppSecret`、服务令牌、`data/` 目录文件或群聊私聊记录。
