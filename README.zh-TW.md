# DSH Next-Turn Ghost

English | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md)

**版本 0.9.2** · MIT · DeepSeek Harness Web/Desktop 外掛

由正在回答的同一個模型在回覆末端隱藏定義中預測下一句，於空白輸入框顯示灰字。沒有第二次推理、輔助模型路線、API key、遙測或外部端點。

## 功能

- **多個排序候選**：模型可用 ` ⟂ `（U+27C2）分隔 2–3 個不同下一步；鍵帽顯示 `1/3`，用 `↑／↓` 循環選擇。舊版單候選仍兼容。
- **只採納目前選中的句子**：預設 `Tab`，可改裸 `→`；只插入為可編輯草稿，不自動送出。`Esc` 收起，打字覆蓋、刪空恢復。
- **有用的排序與多樣性**：要求不同下一步／說話目的，禁止回音反問、空泛確認霸佔第一；相差太少時寧可少給。Client 過濾逐字重複及字面近似句。
- **實驗性「只顯示可行動候選」**：`actionableOnly` 以保守動作詞規則隱藏確認詞、回音問句及非行動觀察；全部不合格就不顯示。這不是語意分類器，可能誤刪合理討論，預設關閉。
- **設定頁**：啟用、長度 20–300、鍵帽、Tab/Right 採納鍵、只顯示可行動候選、恢復預設。
- **安全邊界**：長度以 Unicode code points 截斷；Host 排除子代理／側邊／委派；結構化輸出省略只屬提示層約束。
- **隱私**：預測是原始 assistant 文字的一部分，可能留在 session、日誌、匯出及備份，即使 Markdown 不顯示；不是秘密通道。

## 從 GitHub 安裝

1. In DeepSeek Harness open **Plugins → Discover → Add index source**.
2. Paste `https://github.com/ryan9611/dsh-next-turn-ghost`.
3. Open **Settings → Next-Turn Ghost** to configure the plugin.

This is currently a self-published GitHub index source, not a confirmed default dshmarket listing. Releases also provide prebuilt `.tgz` assets. No npm publication is required for this install path.

## 設定

| 選項 | Key | 預設 | 說明 |
| --- | --- | --- | --- |
| 啟用 | `enabled` | `true` | 關閉時撤回 Host 指示並即時隱藏灰字。 |
| 長度上限 | `maxPredictionChars` | `140` | 模型軟目標＋每次 render 硬上限，20–300 Unicode 字元。 |
| 顯示鍵帽 | `showKeyHint` | `true` | 只隱藏徽章，不影響鍵盤採納。 |
| 採納鍵 | `acceptKey` | `Tab` | `Tab` 或裸右方向鍵 `→`。 |
| 只顯示可行動候選 | `actionableOnly` | `false` | 實驗性字面過濾，可能藏掉合理但非指令的提問。 |

設定以 volatile Config 即時套用；恢復預設會 unset 五個覆寫。鍵盤只在 editable composer 有焦點時處理，避開 IME 組字及修飾鍵，不在 composer 外偷按鍵。

## 已知限制

行動性及語意多樣性主要是提示詞加字面啟發式，不是 embedding／LLM 分類器；結構化輸出沒有 adapter 硬閘門；模型漏寫定義時當輪不顯示，正常答案不受影響。更新 Host 指示需完整重開 DSH；只重新整理頁面只更新 Client。

## 開發

```bash
npm test
npm pack --dry-run
```

包含 parser／selector、實際 React 19 + jsdom 整合、設定競態、IME/焦點與清理測試。`@deepseek-ai/schemastery` 是 peer dependency；React/jsdom 僅測試用。詳見 [CHANGELOG.md](CHANGELOG.md)、[SECURITY.md](SECURITY.md)、[LICENSE](LICENSE)。
