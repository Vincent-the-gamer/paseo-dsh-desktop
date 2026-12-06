# DeepSeek Harness（桌面配置）

在 Paseo 里跑 DeepSeek Harness 会话，用的就是 DeepSeek Harness 桌面应用自己的 `desktop`
配置。Paseo 中会多出一个 **DeepSeek Harness（桌面配置）** provider，模型列表就是该配置的
真实目录：桌面应用里配好的路由和模型，以及每个模型的适配器所声明的推理档位。会话沿用这个
配置里的凭据、技能、MCP 服务器、权限预设和 `AGENTS.md` 规则，不需要在 Paseo 里再配一遍。

## 它提供什么

- **桌面应用的模型目录。** 该配置能提供的路由都会出现在选择器里，包括插件装好之后在桌面
  应用里新加的路由。
- **一个 Paseo 会话对应一个 DSH 会话。** 斜杠命令和可被用户调用的技能出现在 `/` 菜单里，
  可以附加图片，回合运行中可以插入指令，DSH 的权限预设作为审批选项提供。
- **会话可跨重启。** 插件重载或 daemon 重启后能重新打开会话，可以导入已有的 DSH 会话，
  跟随子代理子会话，并通过分叉把对话回退到某条消息之前。
- **原生时间线行**：DSH 的工具调用、推理过程和每回合的流式统计，另有行距与命令块高度的
  显示设置。
- **DSH 插件页**：展示桌面配置的 bundle 清单，支持启用、禁用、安装、更新和移除，带预检与回滚。
- **原生 DSH 插件市场**：浏览、搜索社区目录，npm 插件走 `dsh plugin` 安装；带“已安装”页，
  可启用/停用、更新、卸载并打开 GitHub/主页；不另起 profile。
- **完全一致的 DSH 设置界面**：临时启动桌面应用自己的 Web Host，在 Paseo 内置浏览器里打开
  真实设置页；不发送对话，10 分钟无操作或手动停止即关。

## 它如何工作

DeepSeek Harness 桌面应用独占 `desktop` 配置，其命令行守卫拒绝 `dsh --profile desktop`。
因此插件把一个很小的桥（`dsh-paseo-bridge`）写进该配置自己的 `node_modules` 目录，并用
桌面应用的二进制以 Node 方式运行，经由应用本身使用的同一个入口启动它。

这个进程会叠加一层只作用于本次启动的 patch：关闭浏览器 UI 相关部分、遥测、会话标题和热
重载，然后插入桥。桥通过 stdio 说 JSON-RPC，不监听端口，也不和桌面应用抢端口。插件不会
修改该配置的 `package.json`、`cordis.yml` 或 `cordis.patch.yml`。

## 前置条件与设置

- Windows（含 `DeepSeek Harness.exe` 的安装目录）或 macOS（`DeepSeek Harness.app` 应用包）。
- 已安装 DeepSeek Harness 桌面应用并至少启动过一次，配置位于
  `%USERPROFILE%\.dsh\profiles\desktop` 或 `~/.dsh/profiles/desktop`。
- Paseo 0.16.0 或更高版本。

Paseo 里不需要填账号、令牌或 API Key。模型和凭据都来自桌面配置，与桌面应用的用法一致；
桌面应用用不了的路由，Paseo 也用不了。应用不在默认位置时设置 `DSH_DESKTOP_HOME`，DSH 根目录
不是 `~/.dsh` 时设置 `DSH_HOME`。

在 Paseo 内，插件提供显示设置（时间线行距、命令块高度）以及自身界面语言（跟随自动、
English、简体中文）。

## 数据与权限

Paseo 插件是受信任的、无沙箱的代码。本插件运行在 daemon 进程里，拥有 daemon 用户的权限：
它会启动和停止 DeepSeek Harness 进程，读取 DSH 根目录和桌面配置，并把桥、启动器和 patch 写到
`<DSH 根目录>/profiles/desktop/node_modules/dsh-paseo-bridge/` 下。

Paseo 会话里的提示词、附件和工具结果会交给 DeepSeek Harness 配置，再由该配置按它自己的设定
经对应提供方的网络发出去，和桌面应用里的会话完全相同。对话数据由 DSH 存在 DSH 根目录下的
会话日志里，由 Paseo 存在其自身 daemon 的 agent 记录里。插件本身不发起网络请求，不收集遥测，
也不会向插件作者发送任何内容。

有一处动作会下载软件：DSH 插件页和市场页可以给桌面配置安装、更新和移除 bundle。它们会调用 DeepSeek
Harness 命令行工具作用在该配置上，从 npm 源下载所选包及其依赖到
`<DSH 根目录>/profiles/desktop/node_modules`。只有在用户于该页面检出包信息并主动发起操作时才会
发生。插件会先校验包规格与该包对当前配置的兼容性，不改动配置的其他部分，并在失败时恢复到
操作前的状态。

## 限制

- provider 为每个 Paseo 会话启动一个 DeepSeek Harness 进程，并通过一个短生命周期进程读取
  模型目录；目录缓存五分钟，配置里的文件变化时刷新。
- 提供方没有凭据或未绑定账号的路由不会报告模型。这是 DSH 的行为，不是本插件的过滤。
- 桌面配置归桌面应用所有，所以在那里的改动会作用到 Paseo 会话，而本插件写入的位置仅限于上面
  那个桥目录。
- 桥是无界面运行的。市场页完全在 Paseo 内。设置页通过临时 Host 打开真实 DSH 界面，所以和
  桌面版同时开着时带副作用的插件可能重复连接；页面上可随时停止 Host。
- 桌面应用升级后若内部目录结构变化，启动路径可能失效，此时插件需要更新。
