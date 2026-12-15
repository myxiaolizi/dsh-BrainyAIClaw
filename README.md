# dsh-brainyaiclaw

把本机 BrainyAIClaw 的模型网关接入 DSH。

DSH 显示为供应商 **BAC**，取代内置的 DeepSeek API；地址与密钥由 BrainyAIClaw 自动同步且只读，
模型显示名称、启停、输入类型与推理等级可在 **设置 → BAC 模型设置** 中调整，并支持逐模型能力测试。

## 安装

在 DSH 里对 Agent 说一句：

```text
请用 plugin_manager 的 install_bundle 安装插件：github:myxiaolizi/dsh-BrainyAIClaw
```

或在 **插件 → 添加插件** 里填入同一个 spec。

安装后新建会话生效；页面会通过 HMR 载入「设置 → BAC 模型设置」。

## 版本

`0.3.0-rc.1`，与目标 DSH 运行时版本一致；`engines.dsh` 声明为 `>=0.3.0-rc.1`。

## 入口

| 位置 | 内容 |
| --- | --- |
| 设置 → 模型 | **BAC** 供应商行（取代原 DeepSeek API 行） |
| 设置 → BAC 模型设置 | 连接状态、只读地址/密钥、模型显示名、启停、输入类型、推理等级、测试 |
| 插件 → 已安装插件 | **dsh-brainyaiclaw** |

## 说明

- 令牌从 `%APPDATA%\BrainyAiClaw\clawcommon.config.json` 读取，写入 DSH 只写凭据 `BRAINYAICLAW_API_KEY`。
- 端点与请求头来自 BrainyAIClaw 的 `openclaw/state/openclaw.json`，本机代理地址会翻译为公网网关。
- 模型目录同步后写入 `llm-pi-ai` 的 `providers.bac`；BrainyAIClaw 未启动时按缓存继续提供模型。
- 诊断信息写入 `$DSH_HOME/brainyaiclaw-health.json`，不含令牌明文。

## 许可

MIT
