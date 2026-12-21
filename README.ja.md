# DSH Next-Turn Ghost

[English](README.md) | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md)

**バージョン 0.11.0** · MIT · DeepSeek Harness Web/Desktop プラグイン

回答中の同じモデルが返信末尾の隠し Markdown 定義に次の入力を書く、追加推論なしのゴーストテキスト。別モデル、API キー、テレメトリ、外部エンドポイントはありません。
- **ローカル個人化（v0.10）**：下位候補の能動選択と、グーストが出ていなくても自分で入力して送信したすべての文から学習します。localStorage には数値特徴の重み・回数のみを保存し、生テキストは保存しません。3 件未満では並べ替えず、設定画面で学習内容の確認・消去が可能です。

## 機能

- 最大 2–3 件の異なる候補を ` ⟂ `（U+27C2）区切りで提示。キーキャップは `1/3` などを表示し、`↑／↓` で循環選択。単一候補の旧形式も対応。
- デフォルト `Tab`、設定で裸の `→`。選択中の候補だけを編集可能な下書きに挿入し、自動送信しません。`Esc` で閉じ、入力中は隠れ、削除すると戻ります。
- プロンプトは異なる next action／発話目的を要求し、オウム返しの疑問・曖昧な相槌を上位から排除。似た埋め草より少ない候補を優先し、クライアントも字面上の重複を除去します。
- 実験的 `actionableOnly` は動作を表す語句を含む実行可能な候補のみ表示。単なる相槌・反復質問・非行動的観察を除外し、残らなければ何も表示しません。意味分類器ではないため有用な質問を隠す場合があります。既定は無効。
- 設定画面：有効、長さ 20–300、キーキャップ、Tab/Right、actionableOnly、初期化。
- Unicode code point 単位の安全な切り詰め。Host は subagent/side/delegated を除外。構造化出力の省略はプロンプト指示のみ。
- プライバシー：予測は生の assistant テキストに含まれ、ログ・エクスポート・バックアップに残る可能性があります。秘密チャネルではありません。

## GitHub からインストール

1. DeepSeek Harness の **Plugins → Discover → Add index source** を開く。
2. `https://github.com/ryan9611/dsh-next-turn-ghost` を貼る。
3. **Settings → Next-Turn Ghost** を開く。

現在は GitHub の自己公開インデックスであり、dshmarket の既定掲載は未確認です。npm 公開は不要です。

## 設定

| 設定 | Key | 既定 | 備考 |
| --- | --- | --- | --- |
| 有効 | `enabled` | `true` | 無効時は指示撤回とゴースト非表示。 |
| 最大長 | `maxPredictionChars` | `140` | ソフト目標かつ表示上限、20–300。 |
| キーキャップ表示 | `showKeyHint` | `true` | バッジのみ制御。 |
| 採用キー | `acceptKey` | `Tab` | `Tab` または `Right` →。 |
| 行動可能候補のみ | `actionableOnly` | `false` | 実験的字句フィルター。 |

volatile Config で即時反映。キーボードは編集可能なコンポーザーにフォーカスがある時だけ処理し、IME 中・修飾キー付き入力は奪いません。Host 指示の変更は DSH の完全再起動が必要です。

## 開発

`npm test` は敵対的 Markdown、スナップショット、React 19 + jsdom 統合、IME、履歴クリーンアップを検証します。詳細は [CHANGELOG.md](CHANGELOG.md)、[SECURITY.md](SECURITY.md)、[LICENSE](LICENSE)。
