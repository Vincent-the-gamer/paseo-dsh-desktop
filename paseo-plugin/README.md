# DeepSeek Harness（desktop 配置）— Paseo 插件

把 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（`dsh`）接进 Paseo，
**直接使用桌面应用自己的 `desktop` 配置**：模型路由、API 凭据、技能、MCP 服务器、权限预设、
`AGENTS.md` 规则都沿用桌面版那一套，不用在 Paseo 里再配一遍，也不会另建一个空 profile。

[English](#english) 在后半部分。

项目总览与安装入口：[English](../README.md) · [简体中文](../README.zh-CN.md)

---

## 它和原始 paseo-dsh-desktop 的区别

原始 [paseo-dsh-desktop](https://github.com/Vincent-the-gamer/paseo-dsh-desktop) 会为 Paseo 单独建一个 `paseo` profile，
模型和密钥要重新配。这个插件换了个做法：

| | paseo-dsh-desktop | 本插件 |
|---|---|---|
| 会话跑在哪个 profile | 自建 `paseo` profile | 桌面应用已有的 `desktop` profile |
| 模型 / 密钥 | 需要 `npx paseo-dsh-desktop probe` 再配一次 | 直接继承桌面版 `cordis.patch.yml` |
| 技能 / MCP / 权限 | 要重新装 | 全部继承 |
| 桌面版改动 | 无关 | 在桌面版里改配置，Paseo 会话同步生效 |
| 额外 profile 目录 | 会新建 | 不新建 |

## 前置条件

1. 装好 **DeepSeek Harness 桌面版**，并至少启动过一次（这样 `%USERPROFILE%\.dsh\profiles\desktop`
   / `~/.dsh/profiles/desktop` 才存在，里面才有你的模型路由和凭据）。
2. **Paseo ≥ 0.16.0**。
3. 支持 **Windows**（含 `DeepSeek Harness.exe` 的安装目录）和 **macOS**（`DeepSeek Harness.app`）。

## 安装

```bash
paseo plugin install <本插件目录>
# 或者用 add
paseo plugin add <本插件目录>
```

Paseo 会提示一句「Plugins are trusted, unsandboxed code...」——插件是跑在 daemon 进程里的
未沙箱代码，确认来源可信后同意即可。

装完在 Paseo 里挑模型时，会多出一个 **DeepSeek Harness（桌面配置）** provider，模型列表就是
桌面版里的那套路由。

## 它做了什么

1. 加载时把桥（`dsh-bridge`）写到
   `%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\`，并写一个
   `desktop-launcher.mjs` 和 `desktop.cordis.patch.yml`。**不改** profile 自己的
   `package.json` / `cordis.yml` / `cordis.patch.yml`，桌面应用下次启动不受影响。
2. 每次会话用 **DeepSeek Harness 自带的 Electron 二进制**（`ELECTRON_RUN_AS_NODE=1`）跑那个
   launcher，经由 profile 自己的 `runProfile` 启动 `desktop` profile —— 因为 `dsh --profile desktop`
   被桌面版的 CLI 守卫明确拒绝（`desktop` 是保留给 Electron 应用的）。**DSH 设置**页另外临时
   启动桌面应用自己的 Web Host，把真实设置界面开在 Paseo 内置浏览器里；不发送对话，可随时停止。
3. 启动时叠一层只为桥服务的 patch：关掉 web UI 相关条目（`web-startup`/`webserver`/
   `web-runtime`/`connection`）、遥测、`session-title-llm` 与 `hmr`，插入 `paseo-bridge` 和提问卡
   用的 `tool-ask-user`。因此桥进程**不监听任何端口**，也不和桌面应用抢端口。

## 环境变量

| 变量 | 作用 |
|---|---|
| `DSH_DESKTOP_HOME` | 桌面版安装位置。Windows：含 `DeepSeek Harness.exe` 的目录，默认找 `%LOCALAPPDATA%\Programs\DeepSeek Harness` 等位置；macOS：`DeepSeek Harness.app`，默认找 `/Applications`、`~/Applications` |
| `DSH_PASEO_PROFILE` | 覆盖 profile 名，默认 `desktop`（一般不用动） |
| `DSH_HOME` | 覆盖 `~/.dsh` 根目录 |

## 局限

- 桥进程里 web UI 是关闭的：Paseo 只走 stdio 的 direct provider 通道，不需要那个界面。
  **DSH 市场**完全在 Paseo 内读目录并用 `dsh plugin` 安装，并提供已安装列表与 GitHub 链接；
  **DSH 设置**临时启动桌面应用自己的 Web Host，在 Paseo 内置浏览器里打开真实设置页，所以
  模型、IM、皮肤等页面和桌面版完全一致；不发送对话，10 分钟无操作或手动停止即关。
- 需要桌面版安装目录可读；如果挪了位置，设 `DSH_DESKTOP_HOME`。
- 桌面版升级后如果目录结构变化，桥的启动方式要跟着调整。

## 开发

```bash
cd paseo-plugin
npm install
node scripts/generate-bridge-assets.mjs   # 改了 ../dsh-bridge 之后必须重跑
npx tsc --noEmit
node scripts/check-locales.mjs
```

### 发布

发布走 `scripts/publish.mjs`，按 [Paseo 发布文档](https://paseo.sh/zh-CN/docs/plugins/publishing)
逐项校验，再交给插件注册表：

- npm 身份：非 `private`、带 `@scope`、semver 版本、公开 GitHub `repository`、`description`；
- 运行时依赖：本包没有运行时依赖，也就无需 `npm-shrinkwrap.json`；将来若加了，脚本会要求
  `npm install --package-lock-only --ignore-scripts` 加 `npm shrinkwrap`（npm 只发布
  `npm-shrinkwrap.json`，仓库里的 `package-lock.json` 不会随包发布）；
- 展示页：`OVERVIEW.md` 与 `OVERVIEW.<语言>.md` 必须随包发布，且不得出现
  `paseo plugin add`、`npm install`、`npm i`（注册表校验器会直接拒绝）；
- `paseo-plugin.json`：`id` 形态、`requirements.paseo`、`translations` 的语言标签与字段、
  `icon`/`media` 路径；
- tarball 内容：用 `npm pack --dry-run --ignore-scripts --json` 对比运行时真正需要的文件，
  只在仓库里存在的文件到不了用户手上。

```bash
npm run release:check   # 只校验，不上传
npm run release:dry     # 校验 + npm publish --dry-run
npm run release         # 校验、发布、核对已发布的版本，并打印注册表提交信息
```

发布后还有一步才进插件市场：按脚本最后打印的标题、`npm:` 来源和截图 URL 填写
[提交表单](https://github.com/getpaseo/plugins/issues/new?template=submit-plugin.yml)。
审核者会固定通过的版本，之后的 npm 发布会自动跟进。

带界面的插件至少需要一张界面截图：写进 `paseo-plugin.json` 的 `media`，或直接在提交
issue 里给公开图片 URL。缺概览或截图不会阻止审核 PR 开起来，但展示页会更慢。

---

## English

A Paseo plugin that drives DeepSeek Harness through the **`desktop` profile the desktop app already
owns**, so Paseo sessions inherit its model routes, credentials, skills, MCP servers, permission
presets and `AGENTS.md` rules instead of building a separate profile.

**Requirements:** DeepSeek Harness desktop installed and launched at least once, Paseo ≥ 0.16.0,
Windows or macOS.

**Install:** `paseo plugin install <this directory>` and accept the "Plugins are trusted, unsandboxed
code" prompt. A **DeepSeek Harness (Desktop profile)** provider then appears with the desktop app's
model catalog.

**How it works:** `dsh --profile desktop` is refused by the desktop CLI guard (`desktop` is reserved
for the Electron app), so the plugin provisions a small bridge plus launcher inside
`~/.dsh/profiles/desktop/node_modules/` and starts the profile through its own `runProfile` entry,
using the DeepSeek Harness binary as Node (`ELECTRON_RUN_AS_NODE=1`). A loader-only patch layer
disables the web UI entries, telemetry, `session-title-llm` and `hmr`, and inserts the bridge - so the
bridge process opens no ports. The profile's own `package.json`, `cordis.yml` and `cordis.patch.yml`
are never written. The **DSH Market** reads the market's served catalog (or a cached npm catalog)
and installs through `dsh plugin`; the **DSH Settings** screen starts the Desktop Host's own web UI
on a loopback port and opens the real settings pages in Paseo's in-app browser. The Host is
temporary, sends no prompt, and stops after idle or from the screen's Stop button.

**Env:** `DSH_DESKTOP_HOME` (install dir), `DSH_PASEO_PROFILE` (profile name, default `desktop`),
`DSH_HOME`.

## License

MIT. The bridge derives from [paseo-dsh-desktop](https://github.com/Vincent-the-gamer/paseo-dsh-desktop) (MIT); see
`THIRD-PARTY-NOTICES.md`.
