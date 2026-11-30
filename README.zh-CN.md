# paseo-dsh-desktop

在 Paseo 里跑 **DeepSeek Harness**（`dsh`）会话，直接使用 **DeepSeek Harness 桌面应用自己的
`desktop` 配置**——模型路由、API 凭据、技能、MCP 服务器、权限预设和 `AGENTS.md` 规则全部沿用，
不新建 profile，也不用重新配一遍密钥。

[English](./README.md) · **简体中文**

## 它能做什么

- Paseo 的模型选择里多出一个 **`DeepSeek Harness（桌面配置）`** provider，列表就是桌面应用里
  那套真实目录：provider、模型，以及每个模型各自支持的思考档位。
- **一个 Paseo 会话对应桌面 profile 上的一个 DSH 会话**。DSH 的斜杠命令和用户可调用技能会出现在
  Paseo 的 `/` 菜单里，可以附加图片，也可以在生成过程中继续插入指令（steer）。
- **会话可恢复**：插件重载或 daemon 重启后能重新打开；能导入已有的 DSH 会话；能跟随子代理
  （subagent）子会话；也能通过 fork 回退到某条消息之前的对话。
- **原生时间线**：DSH 的工具调用、思考过程和每轮流式统计（首 token、tokens/秒、工具耗时、
  上下文占用）都按 Paseo 的样式渲染，并提供行距、命令块高度的显示设置。
- **DSH Plugins 页面**：查看桌面 profile 的 bundle 清单、启用/停用，以及通过 `dsh plugin`
  安装/更新——带预检查和回滚。
- **不改写你的配置**：插件走 DSH 自己的启动入口，你在桌面应用里改的设置，Paseo 会话同样生效。

## 前置条件

| | |
|---|---|
| 操作系统 | **Windows**（含 `DeepSeek Harness.exe` 和 `resources\app.asar` 的安装目录）或 **macOS**（`/Applications` 或 `~/Applications` 下的 `DeepSeek Harness.app`） |
| Paseo | **≥ 0.16.0**，`paseo` CLI 在 `PATH` 上 |
| DeepSeek Harness | 装好桌面版并**至少启动过一次**，`%USERPROFILE%\.dsh\profiles\desktop`（macOS：`~/.dsh/profiles/desktop`）已存在 |

## 安装

```bash
paseo plugin install <本仓库路径>/paseo-plugin
# `paseo plugin add` 是等价写法
```

Paseo 会提示 *"Plugins are trusted, unsandboxed code…"*——这是正常的：插件是跑在 Paseo daemon
里的未沙箱代码。确认来源可信后同意即可。

装完后新建会话时，选择 **DeepSeek Harness（桌面配置）** 这个 provider。

### 让 Agent 帮你安装

把下面这段提示词贴给能在目标 Windows / macOS 机器上执行命令的编码 Agent（Claude Code、Codex、Zed、
Cursor 等）。把 `<repository>` 换成本仓库的本地路径或 Git 地址。

````text
帮我安装 paseo-dsh-desktop 这个 Paseo 插件。

仓库：<repository>
插件目录：<repository>/paseo-plugin

1. 检查前置条件：
   - 这台机器是 Windows 或 macOS；都不是就停下并告诉我。
   - `paseo --version` 能跑，且版本 >= 0.16.0。
   - DeepSeek Harness 桌面版已安装并至少启动过一次，即
     %USERPROFILE%\.dsh\profiles\desktop\package.json 存在。
   任一项不满足就说明是哪一项并停下。不要换成别的 Paseo 安装，也不要手工创建 desktop profile。

2. 安装：paseo plugin install <repository>/paseo-plugin
   出现 "Plugins are trusted, unsandboxed code" 提示是预期的，确认即可。

3. 验证：
   - `paseo plugin ls` 里能看到插件 id `dsh-paseo-desktop`。
   - `paseo plugin logs dsh-paseo-desktop` 里有
     `[dsh-paseo] desktop profile "desktop" at ...` 这样的行，且没有包含
     `could not provision` 的行。

4. 如果日志说找不到桌面应用：Windows 上找到包含 `DeepSeek Harness.exe` 的目录（通常在
   %LOCALAPPDATA%\Programs\DeepSeek Harness），macOS 上指向 `DeepSeek Harness.app`；
   给 Paseo daemon 设好 DSH_DESKTOP_HOME，执行 `paseo plugin reload dsh-paseo-desktop`，
   再重复第 3 步。

5. 绝对不要修改 %USERPROFILE%\.dsh\profiles\desktop\package.json、cordis.yml 或
   cordis.patch.yml。这个插件只允许写
   %USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\ 里面的文件。
   如果注入失败，请把错误报给我，不要手工去改那几个配置文件。

6. 汇报：你执行过的命令、`paseo plugin ls` 里这个插件的那一行、注入日志那一行，以及我接下来
   该做什么（打开 Paseo，选择 "DeepSeek Harness（桌面配置）" provider）。
````

## 工作原理

`dsh --profile desktop` 会被桌面版的 CLI 守卫拒绝——`desktop` 是保留给 Electron 应用的。所以
插件在 profile 里注入一个小桥，并用桌面应用自己的启动入口把它拉起来：

1. 加载时把桥写到 `%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\`，
   同时写入 `desktop-launcher.mjs` 和 `desktop.cordis.patch.yml`。**不会**碰 profile 自己的
   `package.json`、`cordis.yml`、`cordis.patch.yml`，桌面应用下次启动不受影响。
2. 每个 Paseo 会话起一个桥进程：用桌面版自带的二进制以 Node 方式运行
   （`ELECTRON_RUN_AS_NODE=1`），经由 profile 自己的 `runProfile` 启动。
3. 启动时叠一层只为桥服务的 overlay：关掉 web UI 相关条目（`web-startup`、`webserver`、
   `web-runtime`、`connection`）、遥测（`desktop-product-telemetry`、`product-analytics`）、
   `session-title-llm` 和 `hmr`，再插入 `paseo-bridge` 和提问卡用的 `tool-ask-user`。
   因此桥进程**不监听任何端口**，也不和桌面应用抢端口。

更多细节和完整的 provider 能力见 [`paseo-plugin/README.md`](./paseo-plugin/README.md)。

## 配置项

| 变量 | 作用 |
|---|---|
| `DSH_DESKTOP_HOME` | 桌面版安装位置。Windows：含 `DeepSeek Harness.exe` 的目录，默认依次尝试 `%LOCALAPPDATA%\Programs\DeepSeek Harness`、`%PROGRAMFILES%\DeepSeek Harness`、`%LOCALAPPDATA%\DeepSeek Harness`；macOS：`.app` 包（或其 `Contents`），默认依次尝试 `/Applications/DeepSeek Harness.app`、`~/Applications/DeepSeek Harness.app`。 |
| `DSH_PASEO_PROFILE` | 要驱动的 profile 名，默认 `desktop`。一般不用动。 |
| `DSH_HOME` | 存放所有 DSH profile 的根目录，默认 `%USERPROFILE%\.dsh`（macOS：`~/.dsh`）。 |
| `DSH_BINARY` | DSH Plugins 页面调用的 `dsh` 可执行文件。默认用 `PATH` 上的 `dsh`，其次 `~/.local/bin/dsh`。 |

Paseo 内的设置：时间线的行距与命令块高度（Display settings 页），以及插件自己界面的语言
（跟随 Paseo / English / 简体中文）。

## 常见问题

| 现象 | 处理 |
|---|---|
| `the DSH profile "desktop" does not exist` | 先启动一次 DeepSeek Harness 桌面版，再执行 `paseo plugin reload dsh-paseo-desktop`。 |
| `the DeepSeek Harness desktop app was not found` | 把 `DSH_DESKTOP_HOME` 指到含 `DeepSeek Harness.exe` 的目录（Windows）或 `DeepSeek Harness.app`（macOS），然后重载插件。 |
| `the bridge launcher is missing` | 重载插件，让它重新注入 profile。 |
| 模型选择里没有这个 provider | 看 `paseo plugin logs dsh-paseo-desktop`。注入失败时 provider 仍会注册，真正的错误要等开会话时才报出来。 |
| 会话能开，但没有可选模型 | 桌面 profile 里没有配置任何模型路由。在桌面应用里设一个默认模型，目录是从 profile 读的。 |
| 桌面版升级后桥起不来 | 桌面版内部目录结构变了。先更新或重载本插件；仍然失败的话带上日志行开 issue。 |

## 卸载

```bash
paseo plugin remove dsh-paseo-desktop
```

注入到 `%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\` 的桥会留在原地，
想彻底清干净就删掉这个文件夹。无论删不删，桌面应用和它的配置都不受影响。

## 仓库结构

| 路径 | 说明 |
|---|---|
| [`paseo-plugin/`](./paseo-plugin) | 插件本体：provider、注入逻辑、设置、时间线 UI 和 DSH Plugins 页面。 |
| [`dsh-bridge/`](./dsh-bridge) | 每个会话一个的 stdio JSON-RPC 桥，构建时内嵌进插件，由插件自己注入。 |
| [`templates/`](./templates) | 旧的独立 profile 模板，本插件不再使用，保留兼容。 |

## 开发

```bash
cd paseo-plugin
npm install
node scripts/generate-bridge-assets.mjs   # 改了 ../dsh-bridge 之后必须重跑
npx tsc --noEmit
node scripts/check-locales.mjs
```
