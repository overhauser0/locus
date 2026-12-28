# Locus

当社教室（教室・候補・閉校）・小中高マスタ・他塾（競合）を一元管理し、商圏分析とAIエージェントによるエリア他塾調査を行う Docker Compose モノレポアプリです。

## 構成（Atlas 準拠）

| サービス | 技術スタック | ポート |
| :--- | :--- | :--- |
| `db` (`locus-db`) | PostgreSQL 16 + PostGIS (`postgis/postgis:16-3.4-alpine`) | `5684` |
| `locus-server` | Hono + TypeScript + Kysely + Zod + Gemini SDK + MCP SDK | `5685` |
| `locus` | Next.js 15 (standalone) + React 18 + Tailwind CSS v4 + Leaflet | `5686` |
| `packages/shared` | 共通型・ガッコムURL生成・CSVパーサ・BFFセッション/プロキシ (`@locus/shared`) | — |

## セットアップ & 起動

### 1. 環境変数の設定
`.env.example` を `.env` にコピーし、パスワード・APIキー・セッションシークレットを設定してください。

```powershell
Copy-Item .env.example .env
```

### 2. Docker Compose で起動
```powershell
docker compose up -d --build
```

### 3. 初期データ投入（7,174校・78教室・ガッコムURL）
静的HTML版（`C:\piova\schoolmap\data`）から PostgreSQL へ一括投入します（冪等実行可能）。

```powershell
$env:DATABASE_URL="postgresql://locus:<DB_PASSWORD>@localhost:5684/locus"
npm run seed
```

### 4. アクセス
ブラウザで `http://localhost:5686` を開き、`.env` の `LOCUS_PASSWORD` でログインします。

## AIエージェント連携

1. **アプリ内蔵AI他塾調査**：画面上部の「AI他塾調査」ボタンからエリア・半径を指定して実行すると、Gemini Search Grounding（および設定時は Google Places API）で他塾を調査し、**承認待ち（`ai_draft`）** として地図へ登録します。担当者が地図上で確認して **確定／却下** できます。
2. **MCPサーバー（`/mcp`）**：`Atlas` と同じ Streamable HTTP MCP エンドポイントを提供します。
   - 認証：`Authorization: Bearer <MCP_API_KEY>` または `X-API-KEY`
   - 書き込みツール（`upsert_competitor_draft` / `update_school_note`）は `.env` で `MCP_ALLOW_WRITE=true` にしたときのみ有効になります。

## 開発コマンド

```powershell
npm run typecheck   # locus-server + locus の型チェック
npm test            # Vitest ユニットテスト
npm run build:server
npm run build:locus
```
