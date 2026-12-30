# smartboard

StatusBoardウィジェット（Scriptable）のWeb版です。
`https://freddiefujiwara.com/smartboard/` で、ウィジェットそっくり
そのままの見た目をPCでも見られます。データは既存の
[statusboard-gas](https://github.com/freddiefujiwara/statusboard-gas)
集約APIをそのまま使います（新しい並行定義は作りません）。

## 認証

ログイン必須です。未ログインではデータは出ません。

- Googleログイン（許可されたアカウントのみ）。30日有効な
  セッションに交換して保存します。
- マジックリンク：ログイン中の画面下部から、ログイン不要で
  1か月使えるURLを発行・無効化できます。再発行すると前の
  リンクは無効になります。
- 集約APIのトークンはこのフロントに埋め込みません。ログイン後
  （またはマジックリンクで入った後）に、statusboard-gasから
  配信を受けてメモリ上でのみ保持します。

リンク先はPC向けのWeb URLです（天気、Googleカレンダー、X、
Instagram、Threads、`/asset`、`/social`、`/health`、Gemini、
ChatGPT、Claude duet）。自動更新は5分ごとです。

## board-json描画（試作）

`?renderer=board-json` を付けると、同じモデル（`src/domain.js`
の `boardModel`）を Board JSON v1（1200×675）に変換して
Canvasで描画し、リンクは透明なオーバーレイで重ねます。
ログインとトークン配信は現行DOMのままです。既定は現行の
DOM描画で、比率は2:1から16:9に変わります。

## 開発

```bash
npm install
npm run dev           # ローカル開発サーバー
npm test              # Vitest（domain / auth はカバレッジ100%必須）
npm run build         # 本番ビルド（base /smartboard/）
npm run build:staging # ステージングビルド（base /smartboard/staging/）
```

環境変数（ビルド時）:

- `VITE_GOOGLE_CLIENT_ID`：Googleログイン用のクライアントID。
- `VITE_GAS_ENDPOINT`：statusboard-gas の `/exec` URLの上書き。
  ステージングビルドで未設定の場合は本番APIを叩かず
  エラー表示になります（fail closed）。

## デプロイ

GitHub Pages（`gh-pages` ブランチ）へデプロイします。

- `main` への push：テストと本番＋ステージングのビルドを行い
  Pages へデプロイします（ステージングは `/smartboard/staging/`）。
- Pull Request：ステージングをデプロイし、Playwright で
  ログインゲートと合成マジックリンクの表示を確認します。

リポジトリに必要な設定:

- Actions variables: `VITE_GOOGLE_CLIENT_ID`、
  `VITE_GAS_ENDPOINT_STAGING`（statusboard-gas ステージングの
  `/exec` URL）
- Pages: `gh-pages` ブランチから公開。

## statusboard-gas 側の前提

- スクリプトプロパティ `AVAILABLE_GMAILS` と
  `GOOGLE_OAUTH_CLIENT_ID` が本番・ステージングに設定されている
  こと（セッションは `SMARTBOARD_*_SESSIONS` に自動保存）。
- データのソース（`<SECTION>_GAS_URL` / `<SECTION>_GAS_TOKEN`）も
  本番・ステージングの両方に設定されていること。ステージング側が
  未設定だと集約APIは `ok:true` のまま全セクション `null` を返し、
  ボードは全項目「—」になります（画面下にその旨を表示します）。
- API契約は statusboard-gas の README「/smartboard のログイン」
  を参照。

## License

MIT
