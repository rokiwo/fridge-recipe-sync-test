# 冷蔵庫管理・レシピ・買い物リスト統合連携アプリ（テスト版）

既存の「おいしかったレシピ帳」や本番の買い物リストには一切変更を加えず、独立して検証できるテストプロジェクトです。

## ファイル構成（Phase 1〜3 完了）

```text
fridge-recipe-sync-test/
├── appsscript.json                # Tasks API v1 有効化・OAuthスコープ定義
├── gas/
│   ├── Config.gs                  # 定数・設定管理・初期セットアップ
│   ├── SheetDb.gs                 # スプレッドシート（食材マスタ／冷蔵庫在庫）・表記ゆれ照合
│   ├── TasksService.gs            # Google ToDoリスト（Tasks API v1）双方向同期
│   ├── RecipeService.gs           # 既存「レシピ集」読み取り専用リーダー
│   ├── GeminiService.gs           # レシート定番食材抽出・余り食材アレンジ3案生成
│   ├── MaintenanceService.gs      # 定期ToDo同期・生鮮7日間未更新リセット・トリガー登録
│   └── Main.gs                    # doGet / doPost 共通APIルーター・スモークテスト
├── master_seed/
│   └── ingredients_seed.csv       # 初期・定番食材マスタ（50品目）
├── index.html                     # 下部3タブ統合UI（レシピ／冷蔵庫／買い物）
├── styles.css                     # スマホ片手操作向けスタイル
├── app.js                         # 楽観的UI更新・localStorageキャッシュ・レシピ照合・AI連携
├── manifest.json                  # PWAマニフェスト
└── README.md
```

## Phase 2 画面の確認方法（デモモード／GAS連携モード）

1. **デモモードで即確認**：GitHub Pages（`https://rokiwo.github.io/fridge-recipe-sync-test/`）または `index.html` をブラウザで開くだけで、デモデータ（在庫・レシピ・買い物リスト）を使って3タブ操作・楽観的UI・Undo・作ったチェック送信を体験できます。
2. **GASテスト環境と連携**：
   - 画面右上の **⚙（設定）** を開く
   - デプロイしたテストGASの WebアプリURL と合言葉（初期値: `fridge2026`）を入力して「保存して同期」
   - 既存「レシピ集」フォルダのレシピ読み込みと、テスト用スプレッドシート・ToDoリストの双方向同期が有効になります。

## Phase 1 セットアップ手順（テスト環境）

1. Google Apps Script（https://script.google.com/）で **新規プロジェクト** を作成（例: `【テスト】冷蔵庫管理連携API`）。
2. プロジェクト設定で **「appsscript.json」マニフェストファイルをエディタで表示する** を有効にし、本リポジトリの `appsscript.json` の内容を貼り付ける。
3. エディタに `gas/` 以下の5ファイル（`Config.gs`, `SheetDb.gs`, `TasksService.gs`, `RecipeService.gs`, `Main.gs`）を作成・貼り付け（または `clasp push`）。
   - ※左メニュー「サービス」から **Tasks API (v1)** が追加されていることを確認してください。
4. GASエディタ上で `setupTestEnvironment` を実行し、権限を承認する。
   - 自動で以下が作成されます：
     - スプレッドシート `【テスト】冷蔵庫管理_共通DB`（`食材マスタ` 50品目 / `冷蔵庫在庫`）
     - Google ToDoリスト `【テスト】買い物リスト`
5. 続けて `runPhase1SmokeTest` を実行し、実行ログで以下を確認する：
   - 豚こま肉：`あり` → `なし` に更新され、ToDoリストへ自動追加
   - 表記ゆれ「豚小間」の重複追加がスキップされること
   - ToDoタスク完了で「豚こま肉」が自動で `あり` に戻ること
6. 「デプロイ ＞ 新しいデプロイ ＞ ウェブアプリ」でデプロイする（次のユーザーとして実行：自分、アクセスできるユーザー：全員）。
   - 疎通確認：`GET <WebアプリURL>?action=health`
   - 初期データ確認：`GET <WebアプリURL>?action=bootstrap&passcode=fridge2026&syncTasks=1`

## Phase 3 設定手順（Gemini AI・自動メンテナンス）

1. GASの **プロジェクトの設定 ＞ スクリプト プロパティ** に以下を追加：
   - キー: `GEMINI_API_KEY` ／ 値: 取得済みのGemini APIキー
2. GASエディタから `gas/GeminiService.gs` と `gas/MaintenanceService.gs` を追加し、Webアプリを **新バージョンで再デプロイ**。
3. 自動メンテナンスを有効化するには、GASエディタで **`installMaintenanceTriggers`** を1回だけ手動実行：
   - `runHourlyTaskSync`：1時間ごとにGoogle ToDoの完了済みタスクを冷蔵庫「あり」に自動反映
   - `runDailyStaleReset`：毎日早朝4時台に、生鮮カテゴリで7日以上未更新の「あり」食材を自動で「なし」へリセット
   - （手動確認したい場合は `runPhase3MaintenanceTest` を実行）

## 本番リストへの切り替え方法（検証後）

スクリプトプロパティに以下のどちらかを登録するだけで、コード変更なしにペアカレ連携中のGoogle ToDoリストへ切り替えられます。

- `TASK_LIST_TITLE`：本番のリスト名（例：`買い物リスト`）
- または `TASK_LIST_ID`：本番のリストID
