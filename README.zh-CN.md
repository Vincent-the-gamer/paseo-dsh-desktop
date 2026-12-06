# paseo-dsh-desktop

在 Paseo 里运行 **DeepSeek Harness**（`dsh`）会话，直接使用 **DeepSeek Harness 桌面应用已经拥有的
`desktop` profile**。模型路由、API 凭据、技能、MCP 服务器、权限预设和 `AGENTS.md` 规则全部继承，
不用新建空 profile，也不用重新输入密钥。

**简体中文** · [English](./README.md)

## 它提供什么

| 界面 | 作用 |
|---|---|
| **Provider** | 在 Paseo 的模型选择里加入 **DeepSeek Harness (native)**。目录来自桌面 profile 的真实 provider、模型和每个模型声明的思考档位。 |
| **会话** | 一个 Paseo 会话对应 `desktop` 上的一个 DSH 会话。斜杠命令和用户可调用技能出现在 Paseo 的 `/` 菜单；可以附加图片；回合运行中可以插话（steer）；会话可跨重启恢复、导入、跟随子代理、通过 fork 回退。 |
| **时间线** | 用 Paseo 原生行渲染 DSH 工具调用、思考过程和每轮流式统计（首 token、tokens/秒、工具耗时、上下文占用），并提供行距和命令块高度的显示设置。 |
| **DSH Plugins** | 查看桌面 profile 的 bundle 清单：启用/停用、通过 `dsh plugin` 安装/更新/卸载，带预检查和回滚。 |
| **DSH 插件市场** | Paseo 内的原生市场。读取 DSH 市场自己的 served catalog（或 npm 目录），支持搜索、分类、分页；**已安装**页支持启用/停用、更新、卸载，以及打开 GitHub/主页。不会启动 DSH 进程。 |
| **DSH 设置** | 在 Paseo 内置浏览器里打开**真正的 DSH 设置界面**。模型、IM、皮肤、电脑操控等所有插件页面都和桌面版完全一致。Host 是临时的，不发送对话，可在页面上停止。 |

## 前置条件

| | |
|---|---|
| 操作系统 | **Windows**（含 `DeepSeek Harness.exe` 和 `resources\app.asar` 的安装目录）或 **macOS**（`/Applications` 或 `~/Applications` 下的 `DeepSeek Harness.app`）。 |
| Paseo | **>= 0.16.0**，`paseo` CLI 在 `PATH` 上。 |
| DeepSeek Harness | 桌面版已安装并**至少启动过一次**，因此 `%USERPROFILE%\.dsh\profiles\desktop`（`~/.dsh/profiles/desktop`）已存在并包含 profile。 |
| 网络 | 只在安装/更新插件（npm 或市场目录）时需要。Paseo 会话使用 DSH profile 已配置的 provider 路由。 |

`desktop` profile 归 Electron 桌面应用所有；本插件不会创建第二个 profile。

## 安装

### 从本地目录安装

```bash
paseo plugin install <本仓库路径>/paseo-plugin
# paseo plugin add 是等价写法
```

Paseo 会提示 *"Plugins are trusted, unsandboxed code..."*。这是正常的：插件在 Paseo daemon
进程里以未沙箱代码运行。确认来源可信后同意即可。

### 从 Git 或 registry 安装

如果仓库已发布到 Paseo registry，直接安装对应的 registry 引用。Git 源则把 Paseo 指向仓库，
安装其中的 `paseo-plugin` 目录。

### 让 Agent 帮你安装

把下面整段提示词贴给能在目标机器上执行命令的编码 Agent（Claude Code、Codex、Zed、Cursor 等）。
把 `<repository>` 换成本仓库的本地路径或 Git 地址。

````text
帮我安装 paseo-dsh-desktop 这个 Paseo 插件。

仓库：<repository>
插件目录：<repository>/paseo-plugin

1. 检查前置条件：
   - 这台机器是 Windows 或 macOS；都不是就停下并告诉我。
   - `paseo --version` 能跑，且版本 >= 0.16.0。
   - DeepSeek Harness 桌面版已安装并至少启动过一次，即
     %USERPROFILE%\.dsh\profiles\desktop\package.json（~/.dsh/profiles/desktop/package.json）
     存在。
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

5. 不要手工修改 %USERPROFILE%\.dsh\profiles\desktop\package.json、cordis.yml 或
   cordis.patch.yml。这个插件把自己的桥写在
   %USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\ 里；Plugins/Market
   页面通过 `dsh plugin`（或 DSH 自己使用的同一把锁下改 manifest）来变更 bundle。
   如果注入失败，请把错误报给我，不要手工去改那几个配置文件。

6. 汇报：你执行过的命令、`paseo plugin ls` 里这个插件的那一行、注入日志那一行，以及我接下来
   该做什么（打开 Paseo，选择 "DeepSeek Harness (native)" provider）。
````

## 怎么用

### 会话

新建 Paseo agent 时选择 **DeepSeek Harness (native)**。模型选择器就是桌面 profile 的目录；
每个模型会显示其 adapter 声明的思考档位。

- 斜杠命令和用户可调用技能出现在 `/` 菜单。
- 可以附加图片，并按所选路由的模态投递。
- composer 里有 Build/Plan 和权限预设；它们映射到 DSH 自己的模式、沙箱和审批设置。
- 插件重载或 daemon 重启后可以重新打开会话；可以导入已有 DSH 会话；会跟随子代理子会话；
  可以通过 fork 回退对话。

### DSH 插件市场

市场有两个标签：

- **发现**：搜索目录、按分类过滤、安装 npm 条目。卡片显示版本、stars、downloads、分类、
  描述，以及 **详情** 和 **GitHub** 链接。
- **已安装**：列出桌面 profile 上所有已安装 bundle，显示版本、更新状态、是否带浏览器界面，
  并提供启用/停用、更新、卸载（二次确认）以及打开 GitHub/主页。

安装/卸载复用 DSH Plugins 页同一个 `dsh plugin` 任务，包括预检和回滚。目录里的 Git-only
条目会显示但不能在这个页面安装，因为 manager 的安装通道只走 npm；请直接用 `dsh plugin`
安装 Git 源。

目录来源按顺序：

1. DSH 市场自己的 served cache：`<DSH home>/dsh-market/catalog-served/v1/*.json`
   （信息最全：stars、downloads、分类）。
2. 本地缓存：`<DSH home>/paseo-market/catalog.json`。
3. 公共 npm 目录：`https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json`，首次拉取后缓存。

### DSH 设置

设置页是 DSH 客户端 bundle，写在 DSH 自己的 renderer 上。用 Paseo 控件重做不可能“完全一样”，
所以这个页面会临时启动桌面应用自己的 Host 入口（随机本机端口），把带认证的 URL 交给
**Paseo 内置浏览器**。

- 这个页面不创建 agent、不发送 prompt，因此不消耗模型 token。
- 在打开的 DSH 界面里点设置（齿轮），就是桌面版完全相同的菜单：通用设置、模型、内置插件、
  电脑操控、Agent 预设、IM、表情包、费用、桌宠、Our Free Model、网络代理、bili 设置、皮肤管理。
- Host 是临时的：设置页 10 分钟没有轮询会自动停止，也可以点 **停止 DSH 界面** 立即关闭。
- Host 会加载完整 desktop profile。运行期间，带副作用的插件（IM 桥、端口监听）可能与桌面版
  重复连接；页面会提示。在打开的 DSH 界面里聊天会创建正常的 DSH 会话，可能消耗 token；
  设置页本身不会。

## 工作原理

`dsh --profile desktop` 会被桌面版的 CLI 守卫拒绝：`desktop` 是保留给 Electron 应用的。因此
插件在 profile 里注入一个小桥，并用桌面应用自己的启动入口把它拉起来。

1. 加载时把桥写到 `%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\`
   （`~/.dsh/profiles/desktop/node_modules/dsh-paseo-bridge/`），同时写入
   `desktop-launcher.mjs` 和 `desktop.cordis.patch.yml`。注入过程不写 profile 自己的
   `cordis.yml` / `cordis.patch.yml`，桌面应用不受影响。
2. 每个 Paseo 会话用桌面版自带的二进制以 Node 方式（`ELECTRON_RUN_AS_NODE=1`）启动一个桥进程，
   经由 profile 自己的 `runProfile` 启动。
3. 启动时叠一层只为桥服务的 overlay：关掉浏览器 UI 栈（`web-startup`、`webserver`、
   `web-runtime`、`connection`）、遥测（`desktop-product-telemetry`、`product-analytics`）、
   `session-title-llm` 和 `hmr`，再插入桥和提问卡用的 `tool-ask-user`。桥**不监听任何端口**，
   也不和桌面应用抢端口。
4. **DSH 插件市场**是 Paseo 原生 UI：读目录并把安装交给 `dsh plugin`，不启动 DSH 进程。
5. **DSH 设置**使用桌面应用的 `dsh-desktop-host` 入口：在本机端口上提供真实 Web UI，并通过
   IPC 报告带认证的 URL。设置页把它开在 Paseo 内置浏览器里，并在手动停止或空闲后关掉 Host。

更细的 provider 契约见 [`paseo-plugin/README.md`](./paseo-plugin/README.md)。

## 配置项

| 变量 | 作用 |
|---|---|
| `DSH_DESKTOP_HOME` | 桌面版安装位置。Windows：含 `DeepSeek Harness.exe` 的目录，默认依次尝试 `%LOCALAPPDATA%\Programs\DeepSeek Harness`、`%PROGRAMFILES%\DeepSeek Harness`、`%LOCALAPPDATA%\DeepSeek Harness`。macOS：`.app` 包（或其 `Contents`），默认依次尝试 `/Applications/DeepSeek Harness.app`、`~/Applications/DeepSeek Harness.app`。 |
| `DSH_PASEO_PROFILE` | 要驱动的 profile 名，默认 `desktop`。一般不用动。 |
| `DSH_HOME` | 存放所有 DSH profile 的根目录，默认 `%USERPROFILE%\.dsh`（macOS：`~/.dsh`）。 |
| `DSH_BINARY` | Plugins/Market 页面调用的 `dsh` 可执行文件。默认用 `PATH` 上的 `dsh`，其次 `~/.local/bin/dsh`。 |

Paseo 内的设置：时间线的行距与命令块高度（Display settings 页），以及插件自己界面的语言
（跟随 Paseo / English / 简体中文）。

## 数据、权限与网络

Paseo 插件是可信、未沙箱的代码。本插件在 daemon 进程里以 daemon 用户的权限运行：启动和停止
DeepSeek Harness 进程，读取 DSH home 和 desktop profile，写
`<DSH home>/profiles/desktop/node_modules/dsh-paseo-bridge/` 下的桥/launcher/overlay，以及写
`<DSH home>/paseo-market/` 下的市场目录缓存。

Paseo 会话里的提示词、附件和工具结果会交给 DSH profile，再由该 profile 按它自己的配置发往
模型 provider。对话数据由 DSH 存在自己的会话日志里，由 Paseo 存在自己的 agent 记录里。插件
本身不做遥测，也不会向插件作者发送任何内容。

市场在没有本地目录时会从 `cdn.jsdelivr.net` 拉取公共目录。安装或更新插件会从 npm 把包下载到
desktop profile 的 `node_modules`；只有你在市场或 Plugins 页主动发起操作时才会发生。DSH 设置
Host 只监听随机本机端口，并在页面停止时关闭。

## 常见问题

| 现象 | 处理 |
|---|---|
| `the DSH profile "desktop" does not exist` | 先启动一次 DeepSeek Harness 桌面版，再执行 `paseo plugin reload dsh-paseo-desktop`。 |
| `the DeepSeek Harness desktop app was not found` | 把 `DSH_DESKTOP_HOME` 指到含 `DeepSeek Harness.exe` 的目录（Windows）或 `DeepSeek Harness.app`（macOS），然后重载插件。 |
| `the bridge launcher is missing` | 重载插件，让它重新注入桥。 |
| 模型选择里没有这个 provider | 看 `paseo plugin logs dsh-paseo-desktop`；注入失败时 provider 仍会注册，真正的错误要等开会话时才报出来。 |
| 会话能开，但没有可选模型 | 桌面 profile 里没有配置任何模型路由。在桌面应用里设一个默认模型，目录是从 profile 读的。 |
| 桌面版升级后桥起不来 | 桌面版内部目录结构变了。更新或重载本插件；仍然失败就带上日志行开 issue。 |
| DSH 设置 Host 起不来 | 看页面错误和 `paseo plugin logs dsh-paseo-desktop`。应用挪了位置就设 `DSH_DESKTOP_HOME`；有副作用插件占端口就先关掉桌面版再试。 |
| DSH 设置打开了但没有设置菜单 | 在打开的 DSH 界面里点设置（齿轮）。Host 打开的是 DSH 首页，不是深链。 |
| 市场第一次搜索很慢 | 第一次可能拉取约 1.9 MB 的 npm 目录；之后会使用 DSH 市场缓存或本地缓存。 |
| 市场安装提示不是 bundle | 目录里可能包含没有 `dsh.bundle` 的包，manager 会拒绝。换 bundle 条目，或用 `dsh plugin` 安装 Git 源。 |

## 限制与取舍

- 设置页之所以完全一致，是因为它就是 DSH 自己的 UI，不是原生重做。它在 Paseo 内置浏览器里
  打开；Paseo 插件 screen 不能内嵌任意 WebView。
- 设置 Host 运行时是同一个 desktop profile 上的第二个进程。桌面版也开着时，IM 桥和端口监听
  可能重复连接。配置完请停止 Host；它也会在 10 分钟空闲后自动停止。
- 桥是无界面运行的，不监听端口。设置 Host 是例外：只在设置页打开期间监听随机本机端口。
- 市场只安装 npm 条目。Git-only 条目会显示，但需要 `dsh plugin`。
- 桌面应用升级后若内部目录结构变化，启动路径可能失效，此时插件需要更新。

## 卸载

```bash
paseo plugin remove dsh-paseo-desktop
```

注入的桥会留在 `%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\`
（`~/.dsh/profiles/desktop/node_modules/dsh-paseo-bridge/`）。想彻底清干净就删掉这个文件夹。
无论删不删，桌面应用和它的配置都不受影响。市场缓存位于 `<DSH home>/paseo-market/`，可以安全删除。

## 仓库结构

| 路径 | 说明 |
|---|---|
| [`paseo-plugin/`](./paseo-plugin) | 插件本体：provider、注入、时间线、设置页、市场页和 DSH Plugins 页。 |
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

插件直接发布 TypeScript 源码，Paseo 加载时自行编译；客户端和服务端没有单独的构建步骤。桥资产
已提交，Git 安装不需要执行脚本。

## 贡献

欢迎 issue 和 PR。改 provider 契约、桥协议或语言目录时保持同步；提交 PR 前跑类型检查和语言
检查。行为改动请附上你用来验证的命令或场景。

## 许可证与致谢

MIT。桥和最初的 desktop-profile 方案来自
[paseo-dsh-desktop](https://github.com/Vincent-the-gamer/paseo-dsh-desktop)（MIT）。见插件目录下的
`THIRD-PARTY-NOTICES.md`。
