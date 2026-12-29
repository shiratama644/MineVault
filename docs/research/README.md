# docs/research — 調査結果

競合・関連技術・手法などの調査結果を置く場所です。調査の結論を仕様へ採用する場合は、`../arch/` へ反映してから作業に入ります。

## 書き方

- ファイル名: `<TOPIC>_RESEARCH.md`（例: `pricing-models_RESEARCH.md`）
- 含めるもの: 調査の目的、調べ方（情報源と日付）、結論、採否の判断、未確認の点
- 情報源には URL と確認日を書く。推測と事実を分けて書く（`AGENTS.md §7.3`）。

## 構成

```
research/
├── README.md          ← 本ファイル（調査一覧）
└── <TOPIC>_RESEARCH.md   # 個別の調査
```

## 調査一覧

- [`M0_FINDINGS_RESEARCH.md`](./M0_FINDINGS_RESEARCH.md) — M0a ブロッカー検証（§15.2 項目 1・2・4・5・9）の一次情報調査。Modrinth API の UA 必須・レート制限・`projects?ids=` バッチ上限・Chromium UA 設定可能性・Terms・競合環境。結論: 項目 1 は NG 方向（UA 必須）、項目 2 は既定運用 50 件を維持、項目 4 は未 ship。実 API 負荷測定は未実施。
