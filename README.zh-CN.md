# DSH Next-Turn Ghost

English | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md)

**版本 0.9.2** · MIT · DeepSeek Harness Web/Desktop 插件

由正在回答的同一个模型在回复末尾写入隐藏定义，在空白输入框显示灰色下一句预测。不增加第二次推理、辅助模型、API key、遥测或外部端点。

## 功能

- 模型可给出 2–3 个不同下一步，用 ` ⟂ `（U+27C2）分隔；按键提示显示 `1/3`，用 `↑／↓` 循环选择。旧版单候选仍兼容。
- `Tab`（可设为裸 `→`）只把当前选中的句子插入为可编辑草稿，不自动发送；`Esc` 收起，输入时隐藏，删空后恢复。
- 提示词要求不同的 next action／表达目的，禁止回音式反问和空泛确认排第一；宁少给也不凑相似句。客户端再过滤逐字或字面近似重复。
- 实验性 `actionableOnly` 仅显示带动作词的指令或决定。它会隐藏纯确认、回音问句和非行动观察；全部被过滤时不显示。不是语义分类器，可能误滤合理提问，默认关闭。
- 设置页支持启用、长度 20–300、键帽、Tab/Right、actionableOnly、恢复默认。
- 长度按 Unicode code points 截断；Host 排除子代理／侧边／委派会话；结构化输出省略仅是提示层约束。
- 隐私：预测存在原始 assistant 文本中，可能写入日志、导出和备份；Markdown 隐藏不代表加密或秘密通道。

## 从 GitHub 安装

1. In DeepSeek Harness open **Plugins → Discover → Add index source**.
2. Paste `https://github.com/ryan9611/dsh-next-turn-ghost`.
3. Open **Settings → Next-Turn Ghost** to configure the plugin.

This is currently a self-published GitHub index source, not a confirmed default dshmarket listing. Releases also provide prebuilt `.tgz` assets. No npm publication is required for this install path.

## 设置

| 选项 | Key | 默认 | 说明 |
| --- | --- | --- | --- |
| 启用 | `enabled` | `true` | 关闭后撤回 Host 指示并隐藏灰字。 |
| 长度上限 | `maxPredictionChars` | `140` | 模型软目标＋显示硬上限，20–300 Unicode 字符。 |
| 显示按键提示 | `showKeyHint` | `true` | 只隐藏徽章，不改变键盘接受。 |
| 接受键 | `acceptKey` | `Tab` | `Tab` 或裸 `→`。 |
| 仅显示可行动候选 | `actionableOnly` | `false` | 实验性字面过滤；可能隐藏有价值的讨论式问题。 |

设置通过 volatile Config 即时生效。键盘只在可编辑输入框有焦点时处理，忽略 IME 组合及修饰键。更新 Host 指示需完整重启 DSH；刷新页面只重载客户端。

## 开发

```bash
npm test
npm pack --dry-run
```

测试含敌对 Markdown、稳定 nodes store、React 19 + jsdom 集成、IME 与清理历史。`@deepseek-ai/schemastery` 为 peer dependency，React/jsdom 仅测试使用。详见 [CHANGELOG.md](CHANGELOG.md)、[SECURITY.md](SECURITY.md)、[LICENSE](LICENSE)。
