/**
 * ============================================================
 * 冷蔵庫管理・レシピ・買い物リスト統合連携アプリ（テスト版）
 * ファイル: AllInOne_Code.gs（1ファイル丸ごとコピペ用）
 * ============================================================
 */

// >>>>>>>>>> Config.gs <<<<<<<<<<

/**
 * 冷蔵庫管理・レシピ・買い物リスト統合連携アプリ（テスト版）
 * ファイル: Config.gs
 * 役割: 定数定義・スクリプトプロパティ管理・初期セットアップ
 *
 * ※既存の「おいしかったレシピ帳」や本番リストには一切書き込みません。
 */

const APP_VERSION = '1.5.0-photo';

// 既存「レシピ集」フォルダ（読み取り専用で参照）
const DEFAULT_RECIPE_FOLDER_ID = '1KIFa8SbU5iCY3l-qWB0KE5dlpeeINkw1';
const RECIPE_JSON_FILENAME = 'recipe.json';

// テスト用デフォルト設定
const DEFAULT_PASSCODE = 'fridge2026';
const DEFAULT_SPREADSHEET_NAME = '【テスト】冷蔵庫管理_共通DB';
const DEFAULT_TASK_LIST_TITLE = '【テスト】買い物リスト';

// スプレッドシートのシート名定義
const SHEET_NAMES = {
  MASTER: '食材マスタ',
  INVENTORY: '冷蔵庫在庫'
};

// ステータス定数（あり／なし の2択のみ）
const STOCK_STATUS = {
  IN_STOCK: 'あり',
  OUT_OF_STOCK: 'なし'
};

// 生鮮カテゴリ（Phase 3 の7日間未更新リセット対象）
const PERISHABLE_CATEGORIES = [
  '肉・魚',
  '野菜・きのこ',
  '乳製品・卵',
  '豆腐・加工品'
];

// スクリプトプロパティキー
const PROP_KEYS = {
  PASSCODE: 'APP_PASSCODE',
  SPREADSHEET_ID: 'SPREADSHEET_ID',
  TASK_LIST_ID: 'TASK_LIST_ID',
  TASK_LIST_TITLE: 'TASK_LIST_TITLE',
  RECIPE_FOLDER_ID: 'RECIPE_FOLDER_ID',
  LAST_TASK_SYNC_AT: 'LAST_TASK_SYNC_AT',
  GEMINI_API_KEY: 'GEMINI_API_KEY'
};

/**
 * 設定値を取得（未設定時は安全なデフォルトを補完）
 */
function getConfig_() {
  const props = PropertiesService.getScriptProperties();
  return {
    passcode: String(props.getProperty(PROP_KEYS.PASSCODE) || DEFAULT_PASSCODE).trim(),
    spreadsheetId: String(props.getProperty(PROP_KEYS.SPREADSHEET_ID) || '').trim(),
    taskListId: String(props.getProperty(PROP_KEYS.TASK_LIST_ID) || '').trim(),
    taskListTitle: String(props.getProperty(PROP_KEYS.TASK_LIST_TITLE) || DEFAULT_TASK_LIST_TITLE).trim(),
    recipeFolderId: String(props.getProperty(PROP_KEYS.RECIPE_FOLDER_ID) || DEFAULT_RECIPE_FOLDER_ID).trim(),
    lastTaskSyncAt: String(props.getProperty(PROP_KEYS.LAST_TASK_SYNC_AT) || '').trim(),
    geminiApiKey: String(props.getProperty(PROP_KEYS.GEMINI_API_KEY) || '').trim()
  };
}

/**
 * 簡易パスコード検証
 */
function verifyPasscode_(provided) {
  const cfg = getConfig_();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty(PROP_KEYS.PASSCODE)) {
    props.setProperty(PROP_KEYS.PASSCODE, DEFAULT_PASSCODE);
  }
  if (String(provided || '').trim() !== cfg.passcode) {
    throw new Error('合言葉（パスコード）が正しくありません。');
  }
}

/**
 * 【初回1回だけ手動実行】テスト用スプレッドシート・50品目マスタ・テスト用ToDoリストを一括作成
 */
function setupTestEnvironment() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty(PROP_KEYS.PASSCODE)) {
    props.setProperty(PROP_KEYS.PASSCODE, DEFAULT_PASSCODE);
  }
  if (!props.getProperty(PROP_KEYS.TASK_LIST_TITLE)) {
    props.setProperty(PROP_KEYS.TASK_LIST_TITLE, DEFAULT_TASK_LIST_TITLE);
  }
  if (!props.getProperty(PROP_KEYS.RECIPE_FOLDER_ID)) {
    props.setProperty(PROP_KEYS.RECIPE_FOLDER_ID, DEFAULT_RECIPE_FOLDER_ID);
  }

  // 1. 共通スプレッドシート（2シート＋初期50品目マスタ）を作成・確認
  const ss = getOrCreateSpreadsheet_();
  const masterCount = ensureMasterAndInventoryInitialized_(ss);

  // 2. テスト用 Google ToDoリストを作成・確認
  const taskList = getOrCreateTaskList_();

  const summary = {
    version: APP_VERSION,
    spreadsheetName: ss.getName(),
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    masterCount: masterCount,
    taskListTitle: taskList.title,
    taskListId: taskList.id,
    recipeFolderId: getConfig_().recipeFolderId,
    passcodeHint: 'スクリプトプロパティ APP_PASSCODE を確認（初期値: ' + DEFAULT_PASSCODE + '）'
  };

  Logger.log('=== テスト環境セットアップ完了 ===');
  Logger.log(JSON.stringify(summary, null, 2));
  return summary;
}

/**
 * 現在時刻をISO文字列で返す
 */
function nowIso_() {
  return new Date().toISOString();
}

/**
 * JSONレスポンス生成ヘルパー
 */
function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}


// >>>>>>>>>> SheetDb.gs <<<<<<<<<<

/**
 * 冷蔵庫管理・レシピ・買い物リスト統合連携アプリ（テスト版）
 * ファイル: SheetDb.gs
 * 役割: 共通スプレッドシート（食材マスタ／冷蔵庫在庫）の初期化・CRUD・表記ゆれ照合
 */

// 初期63品目の定番食材マスタ（既存50品目＋Googleドライブ「レシピ集」全27品の不足食材13品目）
const DEFAULT_MASTER_ITEMS = [
  ['ING001', '豚こま肉', '肉・魚', '豚こま,豚小間,豚こま切れ,豚こま切れ肉,ぶたこま,豚肉'],
  ['ING002', '豚バラ肉', '肉・魚', '豚バラ,豚ばら,豚バラスライス,豚バラ薄切り肉,ばら肉'],
  ['ING003', '豚ロース肉', '肉・魚', '豚ロース,ロース肉,豚ロース薄切り,とんかつ用豚肉'],
  ['ING004', '鶏もも肉', '肉・魚', '鶏もも,とりもも,鶏モモ,モモ肉'],
  ['ING005', '鶏むね肉', '肉・魚', '鶏むね,とりむね,鶏ムネ,ムネ肉'],
  ['ING006', '鶏ささみ', '肉・魚', 'ささみ,ササミ'],
  ['ING007', '合いびき肉', '肉・魚', '合挽き肉,合びき肉,合い挽き肉,ひき肉,挽き肉'],
  ['ING008', '豚ひき肉', '肉・魚', '豚挽き肉,ぶたひき肉'],
  ['ING009', '鶏ひき肉', '肉・魚', '鶏挽き肉,とりひき肉'],
  ['ING010', '牛肉', '肉・魚', '牛こま,牛バラ,牛小間,牛ロース,ぎゅうにく'],
  ['ING011', '鮭', '肉・魚', 'さけ,サケ,生鮭,塩鮭,サーモン,冷凍鮭'],
  ['ING012', 'サバ', '肉・魚', 'さば,鯖,塩サバ,塩さば'],
  ['ING013', 'ツナ缶', '肉・魚', 'ツナ,シーチキン,まぐろ油漬け'],
  ['ING014', '玉ねぎ', '野菜・きのこ', 'たまねぎ,タマネギ,玉葱,新玉ねぎ'],
  ['ING015', 'にんじん', '野菜・きのこ', 'ニンジン,人参'],
  ['ING016', 'じゃがいも', '野菜・きのこ', 'ジャガイモ,じゃが芋,男爵,メークイン'],
  ['ING017', 'キャベツ', '野菜・きのこ', 'きゃべつ,春キャベツ,千切りキャベツ'],
  ['ING018', '白菜', '野菜・きのこ', 'はくさい,ハクサイ'],
  ['ING019', 'もやし', '野菜・きのこ', 'モヤシ,緑豆もやし'],
  ['ING020', 'ピーマン', '野菜・きのこ', 'ぴーまん,パプリカ'],
  ['ING021', 'なす', '野菜・きのこ', 'ナス,茄子,長なす'],
  ['ING022', 'きゅうり', '野菜・きのこ', 'キュウリ,胡瓜'],
  ['ING023', 'トマト', '野菜・きのこ', 'とまと,ミニトマト,プチトマト'],
  ['ING024', 'レタス', '野菜・きのこ', 'れたす,サニーレタス'],
  ['ING025', '長ねぎ', '野菜・きのこ', 'ねぎ,ネギ,白ねぎ,青ねぎ,小ねぎ,万能ねぎ,刻みねぎ,刻みネギ'],
  ['ING026', 'にんにく', '野菜・きのこ', 'ニンニク,大蒜,おろしにんにく,にんにくチューブ,すりおろしにんにく'],
  ['ING027', 'しょうが', '野菜・きのこ', 'ショウガ,生姜,おろししょうが,おろし生姜,すりおろししょうが,チューブ生姜'],
  ['ING028', 'ほうれん草', '野菜・きのこ', 'ほうれんそう,ホウレン草,小松菜'],
  ['ING029', '大根', '野菜・きのこ', 'だいこん,ダイコン'],
  ['ING030', 'ブロッコリー', '野菜・きのこ', 'ぶろっこりー'],
  ['ING031', 'しめじ', '野菜・きのこ', 'シメジ,ぶなしめじ'],
  ['ING032', 'えのき', '野菜・きのこ', 'エノキ,えのき茸'],
  ['ING033', 'しいたけ', '野菜・きのこ', 'シイタケ,椎茸,生しいたけ'],
  ['ING034', 'まいたけ', '野菜・きのこ', 'マイタケ,舞茸'],
  ['ING035', '卵', '乳製品・卵', 'たまご,タマゴ,玉子,鶏卵,ゆで卵,溶き卵,卵黄,卵白'],
  ['ING036', '牛乳', '乳製品・卵', 'ミルク,ぎゅうにゅう'],
  ['ING037', 'バター', '乳製品・卵', '有塩バター,無塩バター'],
  ['ING038', 'チーズ', '乳製品・卵', 'ピザ用チーズ,とろけるチーズ,スライスチーズ,粉チーズ'],
  ['ING039', 'ヨーグルト', '乳製品・卵', 'プレーンヨーグルト,水切りヨーグルト'],
  ['ING040', '豆腐', '豆腐・加工品', '木綿豆腐,絹ごし豆腐,絹豆腐,とうふ'],
  ['ING041', '油揚げ', '豆腐・加工品', 'うすあげ,あぶらあげ'],
  ['ING042', '納豆', '豆腐・加工品', 'なっとう'],
  ['ING043', 'ベーコン', '豆腐・加工品', 'ハーフベーコン,厚切りベーコン'],
  ['ING044', 'ウインナー', '豆腐・加工品', 'ソーセージ,シャウエッセン'],
  ['ING045', 'ハム', '豆腐・加工品', 'ロースハム'],
  ['ING046', 'ちくわ', '豆腐・加工品', '竹輪'],
  ['ING047', '米', '主食・乾物', 'お米,白米,ごはん,ご飯,温かいご飯'],
  ['ING048', '食パン', '主食・乾物', 'パン,バゲット,ロールパン'],
  ['ING049', 'うどん', '主食・乾物', '冷凍うどん,ゆでうどん,乾麺うどん'],
  ['ING050', 'パスタ', '主食・乾物', 'スパゲッティ,マカロニ'],
  ['ING051', '長芋', '野菜・きのこ', '長いも,ながいも'],
  ['ING052', 'れんこん', '野菜・きのこ', 'レンコン,蓮根'],
  ['ING053', 'さつまいも', '野菜・きのこ', 'サツマイモ,さつま芋'],
  ['ING054', 'ニラ', '野菜・きのこ', 'にら'],
  ['ING055', '大葉', '野菜・きのこ', '青じそ,しそ,シソ'],
  ['ING056', 'わさび菜', '野菜・きのこ', 'わさびな'],
  ['ING057', 'かいわれ大根', '野菜・きのこ', 'かいわれ,貝割れ大根'],
  ['ING058', 'ミックスベジタブル', '野菜・きのこ', '冷凍ミックスベジタブル'],
  ['ING059', '明太子', '肉・魚', 'めんたいこ,辛子明太子,たらこ'],
  ['ING060', '厚揚げ', '豆腐・加工品', 'あつあげ,生揚げ'],
  ['ING061', 'カニカマ', '豆腐・加工品', 'かにかま,カニ風味かまぼこ'],
  ['ING062', '海苔', '主食・乾物', 'のり,焼きのり,韓国のり'],
  ['ING063', '塩昆布', '主食・乾物', 'しおこんぶ'],
  ['ING064', 'しょうゆ', '調味料', '醤油,濃口醤油,薄口醤油'],
  ['ING065', 'みりん', '調味料', '本みりん,みりん風調味料'],
  ['ING066', '料理酒', '調味料', '酒,調理酒,清酒'],
  ['ING067', '砂糖', '調味料', '上白糖,きび砂糖,グラニュー糖,甘味料'],
  ['ING068', '塩', '調味料', '食塩,あら塩,岩塩'],
  ['ING069', 'こしょう', '調味料', '胡椒,黒こしょう,粗びき黒こしょう,ブラックペッパー'],
  ['ING070', '塩こしょう', '調味料', '塩胡椒,塩コショウ,味塩こしょう'],
  ['ING071', 'ごま油', '調味料', 'ゴマ油,胡麻油'],
  ['ING072', 'サラダ油', '調味料', '油,キャノーラ油,こめ油,オリーブオイル'],
  ['ING073', '片栗粉', '調味料', 'かたくり粉,水溶き片栗粉'],
  ['ING074', '薄力粉', '調味料', '小麦粉,米粉,コーンスターチ'],
  ['ING075', 'パン粉', '調味料', 'ぱん粉'],
  ['ING076', 'マヨネーズ', '調味料', 'マヨ'],
  ['ING077', '酢', '調味料', 'お酢,米酢,穀物酢'],
  ['ING078', 'ポン酢', '調味料', 'ぽん酢,味ぽん'],
  ['ING079', 'めんつゆ', '調味料', '麺つゆ,白だし'],
  ['ING080', '鶏ガラスープの素', '調味料', '鶏がらスープの素,中華だし,ウェイパー'],
  ['ING081', '和風だしの素', '調味料', '顆粒だし,顆粒和風だし,本だし,ほんだし'],
  ['ING082', 'コンソメ', '調味料', '顆粒コンソメ,コンソメキューブ'],
  ['ING083', '味噌', '調味料', 'みそ,合わせ味噌,赤味噌'],
  ['ING084', 'ソース', '調味料', '中濃ソース,ウスターソース,お好みソース'],
  ['ING085', 'ケチャップ', '調味料', 'トマトケチャップ'],
  ['ING086', 'コチュジャン', '調味料', '豆板醤'],
  ['ING087', '白ごま', '調味料', '白いりごま,すりごま,ごま'],
  ['ING088', 'かつお節', '調味料', '鰹節,青のり,わさび,七味唐辛子']
];

/**
 * 共通スプレッドシートを取得（未作成時は新規作成してプロパティに保存）
 */
function getOrCreateSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = String(props.getProperty(PROP_KEYS.SPREADSHEET_ID) || '').trim();
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (err) {
      Logger.log('既存SPREADSHEET_IDを開けないため新規作成します: ' + err.message);
    }
  }

  const ss = SpreadsheetApp.create(DEFAULT_SPREADSHEET_NAME);
  props.setProperty(PROP_KEYS.SPREADSHEET_ID, ss.getId());
  return ss;
}

/**
 * 2シート（食材マスタ／冷蔵庫在庫）とヘッダー・初期50品目を保証する
 */
function ensureMasterAndInventoryInitialized_(ss) {
  const spreadsheet = ss || getOrCreateSpreadsheet_();

  // シート1: 食材マスタ
  let masterSheet = spreadsheet.getSheetByName(SHEET_NAMES.MASTER);
  if (!masterSheet) {
    const first = spreadsheet.getSheets()[0];
    if (first && first.getLastRow() === 0 && first.getName() !== SHEET_NAMES.INVENTORY) {
      masterSheet = first;
      masterSheet.setName(SHEET_NAMES.MASTER);
    } else {
      masterSheet = spreadsheet.insertSheet(SHEET_NAMES.MASTER);
    }
  }

  if (masterSheet.getLastRow() === 0) {
    masterSheet.appendRow(['食材ID', '標準名', 'カテゴリ', '表記ゆれキーワード']);
    masterSheet.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#FFF7ED');
    masterSheet.setFrozenRows(1);
    masterSheet.getRange(2, 1, DEFAULT_MASTER_ITEMS.length, 4).setValues(DEFAULT_MASTER_ITEMS);
  }

  // シート2: 冷蔵庫在庫
  let invSheet = spreadsheet.getSheetByName(SHEET_NAMES.INVENTORY);
  if (!invSheet) {
    invSheet = spreadsheet.insertSheet(SHEET_NAMES.INVENTORY);
  }

  if (invSheet.getLastRow() === 0) {
    invSheet.appendRow(['食材ID', 'ステータス', '最終更新日時']);
    invSheet.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#ECFDF5');
    invSheet.setFrozenRows(1);
    const now = nowIso_();
    const initialRows = DEFAULT_MASTER_ITEMS.map(function (row) {
      return [row[0], STOCK_STATUS.OUT_OF_STOCK, now];
    });
    invSheet.getRange(2, 1, initialRows.length, 3).setValues(initialRows);
  }

  return Math.max(0, masterSheet.getLastRow() - 1);
}

/**
 * 【手動実行可】既存スプレッドシートへ不足分の定番食材マスタ（ING051以降など）と表記ゆれを反映
 */
function updateMasterWithRecipeIngredients() {
  const ss = getOrCreateSpreadsheet_();
  ensureMasterAndInventoryInitialized_(ss);
  const masterSheet = ss.getSheetByName(SHEET_NAMES.MASTER);
  const invSheet = ss.getSheetByName(SHEET_NAMES.INVENTORY);

  const mLast = masterSheet.getLastRow();
  const existingMasterRows = mLast >= 2 ? masterSheet.getRange(2, 1, mLast - 1, 4).getValues() : [];
  const masterRowById = {};
  existingMasterRows.forEach(function (r, idx) {
    masterRowById[String(r[0] || '').trim()] = idx + 2;
  });

  const iLast = invSheet.getLastRow();
  const existingInvIds = {};
  if (iLast >= 2) {
    invSheet.getRange(2, 1, iLast - 1, 1).getValues().forEach(function (r) {
      existingInvIds[String(r[0] || '').trim()] = true;
    });
  }

  const now = nowIso_();
  let added = 0;
  let updated = 0;

  DEFAULT_MASTER_ITEMS.forEach(function (item) {
    const id = item[0];
    if (masterRowById[id]) {
      masterSheet.getRange(masterRowById[id], 1, 1, 4).setValues([item]);
      updated++;
    } else {
      masterSheet.appendRow(item);
      added++;
    }
    if (!existingInvIds[id]) {
      invSheet.appendRow([id, STOCK_STATUS.OUT_OF_STOCK, now]);
    }
  });

  Logger.log('食材マスタ更新完了: 追加=' + added + '件 / キーワード更新=' + updated + '件 / 合計=' + DEFAULT_MASTER_ITEMS.length + '件');
  return { added: added, updated: updated, total: DEFAULT_MASTER_ITEMS.length };
}

/**
 * アプリから新しい定番食材／調味料をマスタへ追加し、初期状態で「あり」にする
 */
function addMasterItem_(rawName, rawCategory, rawAliases, initialInStock) {
  const name = String(rawName || '').trim();
  if (!name) throw new Error('追加する食材名を入力してください。');
  const category = String(rawCategory || '野菜・きのこ').trim() || '野菜・きのこ';
  const aliases = String(rawAliases || '').trim();

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) {
    throw new Error('別の更新処理が実行中です。数秒後にもう一度お試しください。');
  }
  try {
    const ss = getOrCreateSpreadsheet_();
    ensureMasterAndInventoryInitialized_(ss);
    const masterSheet = ss.getSheetByName(SHEET_NAMES.MASTER);
    const invSheet = ss.getSheetByName(SHEET_NAMES.INVENTORY);

    const mLast = masterSheet.getLastRow();
    const existingRows = mLast >= 2 ? masterSheet.getRange(2, 1, mLast - 1, 4).getValues() : [];
    const normNew = normalizeText_(name);

    let maxNum = 0;
    for (let i = 0; i < existingRows.length; i++) {
      const id = String(existingRows[i][0] || '').trim();
      const exName = String(existingRows[i][1] || '').trim();
      const m = id.match(/^ING(\d+)$/i);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
      if (normalizeText_(exName) === normNew) {
        return {
          added: false,
          duplicate: true,
          item: {
            id: id,
            name: exName,
            category: String(existingRows[i][2] || category).trim(),
            aliases: String(existingRows[i][3] || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean)
          }
        };
      }
    }

    const nextNum = maxNum + 1;
    const newId = 'ING' + (nextNum < 100 ? ('00' + nextNum).slice(-3) : String(nextNum));
    const status = initialInStock === false ? STOCK_STATUS.OUT_OF_STOCK : STOCK_STATUS.IN_STOCK;
    const now = nowIso_();

    masterSheet.appendRow([newId, name, category, aliases]);
    invSheet.appendRow([newId, status, now]);
    SpreadsheetApp.flush();

    return {
      added: true,
      duplicate: false,
      item: {
        id: newId,
        name: name,
        category: category,
        aliases: aliases ? aliases.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : [],
        isPerishable: PERISHABLE_CATEGORIES.indexOf(category) !== -1,
        status: status,
        inStock: status === STOCK_STATUS.IN_STOCK,
        updatedAt: now
      }
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 文字列正規化（ひらがな・カタカナ揺れは残しつつ空白・記号・カッコ注記を整理）
 */
function normalizeText_(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[・、,／/!！?？「」『』【】]/g, '')
    .trim();
}

/**
 * 食材マスタ全件を取得
 */
function getMasterItems_() {
  const ss = getOrCreateSpreadsheet_();
  ensureMasterAndInventoryInitialized_(ss);
  const sheet = ss.getSheetByName(SHEET_NAMES.MASTER);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const values = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  const items = [];
  for (let i = 0; i < values.length; i++) {
    const id = String(values[i][0] || '').trim();
    const name = String(values[i][1] || '').trim();
    if (!id || !name) continue;
    const category = String(values[i][2] || 'その他').trim();
    const aliasesRaw = String(values[i][3] || '').trim();
    const aliases = aliasesRaw
      ? aliasesRaw.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
      : [];
    items.push({
      id: id,
      name: name,
      category: category,
      aliases: aliases,
      keywords: [name].concat(aliases),
      isPerishable: PERISHABLE_CATEGORIES.indexOf(category) !== -1
    });
  }
  return items;
}

/**
 * 冷蔵庫在庫マップを取得 ({ [ingredientId]: { status, updatedAt, rowIndex } })
 */
function getInventoryMap_() {
  const ss = getOrCreateSpreadsheet_();
  ensureMasterAndInventoryInitialized_(ss);
  const sheet = ss.getSheetByName(SHEET_NAMES.INVENTORY);
  const lastRow = sheet.getLastRow();
  const map = {};
  if (lastRow < 2) return map;

  const values = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  for (let i = 0; i < values.length; i++) {
    const id = String(values[i][0] || '').trim();
    if (!id) continue;
    const rawStatus = String(values[i][1] || STOCK_STATUS.OUT_OF_STOCK).trim();
    const status = (rawStatus === STOCK_STATUS.IN_STOCK) ? STOCK_STATUS.IN_STOCK : STOCK_STATUS.OUT_OF_STOCK;
    const updatedAt = values[i][2] ? formatCellDateIso_(values[i][2]) : '';
    map[id] = {
      status: status,
      updatedAt: updatedAt,
      rowIndex: i + 2
    };
  }
  return map;
}

function formatCellDateIso_(val) {
  if (val instanceof Date) {
    return val.toISOString();
  }
  const s = String(val || '').trim();
  if (!s) return '';
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toISOString();
}

/**
 * マスタと在庫を結合した一覧を取得
 */
function getInventoryJoined_() {
  const masterItems = getMasterItems_();
  const invMap = getInventoryMap_();
  return masterItems.map(function (item) {
    const inv = invMap[item.id] || { status: STOCK_STATUS.OUT_OF_STOCK, updatedAt: '' };
    return {
      id: item.id,
      name: item.name,
      category: item.category,
      aliases: item.aliases,
      isPerishable: item.isPerishable,
      status: inv.status,
      inStock: inv.status === STOCK_STATUS.IN_STOCK,
      updatedAt: inv.updatedAt
    };
  });
}

/**
 * テキスト（ToDoタスク名・レシピ材料名等）を定番食材マスタと照合
 * 1. 完全一致を最優先
 * 2. 部分一致は長いキーワード優先（誤爆防止）
 */
function matchIngredientByText_(text, masterItems) {
  const normalized = normalizeText_(text);
  if (!normalized) return null;

  const list = masterItems || getMasterItems_();

  // 1. 完全一致
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    for (let j = 0; j < item.keywords.length; j++) {
      if (normalizeText_(item.keywords[j]) === normalized) {
        return item;
      }
    }
  }

  // 2. 部分一致（キーワード長降順）
  let bestMatch = null;
  let bestLen = 0;
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    for (let j = 0; j < item.keywords.length; j++) {
      const kw = normalizeText_(item.keywords[j]);
      if (!kw || kw.length < 2) continue;
      if (normalized.indexOf(kw) !== -1 && kw.length > bestLen) {
        bestMatch = item;
        bestLen = kw.length;
      }
    }
  }
  return bestMatch;
}

/**
 * 単一または複数の在庫ステータスを更新
 * @param {Array<{ingredientId?: string, name?: string, status: string}>} updates
 * @param {string=} overrideUpdatedAt 任意で更新日時を指定（ToDo完了時刻の引き継ぎ等）
 */
function bulkSetStockStatus_(updates, overrideUpdatedAt) {
  if (!Array.isArray(updates) || updates.length === 0) {
    return { updated: [], skipped: [] };
  }

  const lock = LockService.getScriptLock();
  let hasLock = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (lock.tryLock(2500)) {
      hasLock = true;
      break;
    }
    Utilities.sleep(300);
  }
  if (!hasLock) {
    throw new Error('別の更新処理が実行中です。数秒後にもう一度お試しください。');
  }
  try {
    const ss = getOrCreateSpreadsheet_();
    let masterSheet = ss.getSheetByName(SHEET_NAMES.MASTER);
    let invSheet = ss.getSheetByName(SHEET_NAMES.INVENTORY);
    if (!masterSheet || !invSheet || masterSheet.getLastRow() === 0 || invSheet.getLastRow() === 0) {
      ensureMasterAndInventoryInitialized_(ss);
      masterSheet = ss.getSheetByName(SHEET_NAMES.MASTER);
      invSheet = ss.getSheetByName(SHEET_NAMES.INVENTORY);
    }
    const mLast = masterSheet.getLastRow();
    const masterItems = [];
    const byId = {};
    if (mLast >= 2) {
      const mValues = masterSheet.getRange(2, 1, mLast - 1, 4).getValues();
      for (let i = 0; i < mValues.length; i++) {
        const id = String(mValues[i][0] || '').trim();
        const name = String(mValues[i][1] || '').trim();
        if (!id || !name) continue;
        const category = String(mValues[i][2] || 'その他').trim();
        const aliasesRaw = String(mValues[i][3] || '').trim();
        const aliases = aliasesRaw
          ? aliasesRaw.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
          : [];
        const obj = {
          id: id,
          name: name,
          category: category,
          aliases: aliases,
          keywords: [name].concat(aliases),
          isPerishable: PERISHABLE_CATEGORIES.indexOf(category) !== -1
        };
        masterItems.push(obj);
        byId[id] = obj;
      }
    }

    const iLast = invSheet.getLastRow();
    const invRows = iLast >= 2 ? invSheet.getRange(2, 1, iLast - 1, 3).getValues() : [];
    const rowIdxById = {};
    for (let i = 0; i < invRows.length; i++) {
      const rid = String(invRows[i][0] || '').trim();
      if (rid) rowIdxById[rid] = i;
    }

    const now = overrideUpdatedAt || nowIso_();
    const updated = [];
    const skipped = [];
    let dirty = false;

    updates.forEach(function (u) {
      if (!u) return;
      let target = null;
      if (u.ingredientId && byId[String(u.ingredientId).trim()]) {
        target = byId[String(u.ingredientId).trim()];
      } else if (u.name) {
        target = matchIngredientByText_(u.name, masterItems);
      }

      if (!target) {
        skipped.push({ input: u.ingredientId || u.name || '', reason: 'not_in_master' });
        return;
      }

      const rawStatus = String(u.status || '').trim();
      const nextStatus = (rawStatus === STOCK_STATUS.IN_STOCK || rawStatus === 'in' || u.inStock === true)
        ? STOCK_STATUS.IN_STOCK
        : STOCK_STATUS.OUT_OF_STOCK;

      const updatedAt = u.updatedAt || now;
      const idx = rowIdxById[target.id];
      let prevStatus = STOCK_STATUS.OUT_OF_STOCK;

      if (idx !== undefined) {
        prevStatus = String(invRows[idx][1] || STOCK_STATUS.OUT_OF_STOCK).trim();
        invRows[idx][1] = nextStatus;
        invRows[idx][2] = updatedAt;
      } else {
        rowIdxById[target.id] = invRows.length;
        invRows.push([target.id, nextStatus, updatedAt]);
      }
      dirty = true;

      updated.push({
        ingredientId: target.id,
        name: target.name,
        category: target.category,
        prevStatus: prevStatus,
        status: nextStatus,
        inStock: nextStatus === STOCK_STATUS.IN_STOCK,
        updatedAt: updatedAt
      });
    });

    if (dirty && invRows.length > 0) {
      invSheet.getRange(2, 1, invRows.length, 3).setValues(invRows);
    }

    return { updated: updated, skipped: skipped };
  } finally {
    if (hasLock) lock.releaseLock();
  }
}


// >>>>>>>>>> TasksService.gs <<<<<<<<<<

/**
 * 冷蔵庫管理・レシピ・買い物リスト統合連携アプリ（テスト版）
 * ファイル: TasksService.gs
 * 役割: Google ToDoリスト（Tasks API v1）との双方向同期
 */

/**
 * 対象のGoogle ToDoリストを取得（テスト時は未存在なら自動作成）
 * 本番切り替え時はスクリプトプロパティ TASK_LIST_ID または TASK_LIST_TITLE を変更するだけ
 */
function getOrCreateTaskList_() {
  const props = PropertiesService.getScriptProperties();
  const cfg = getConfig_();

  if (cfg.taskListId) {
    try {
      const existing = Tasks.Tasklists.get(cfg.taskListId);
      if (existing && existing.id) {
        return existing;
      }
    } catch (err) {
      Logger.log('指定TASK_LIST_IDを取得できないため名前で検索します: ' + err.message);
    }
  }

  const resp = Tasks.Tasklists.list({ maxResults: 100 });
  const lists = (resp && resp.items) ? resp.items : [];
  for (let i = 0; i < lists.length; i++) {
    if (String(lists[i].title || '').trim() === cfg.taskListTitle) {
      props.setProperty(PROP_KEYS.TASK_LIST_ID, lists[i].id);
      return lists[i];
    }
  }

  const created = Tasks.Tasklists.insert({ title: cfg.taskListTitle });
  props.setProperty(PROP_KEYS.TASK_LIST_ID, created.id);
  return created;
}

const PAIRCAL_SHOPPING_TAG = '[PAIRCAL_SHOPPING:1]';
const TASK_TITLE_SUFFIX = '買う';

/**
 * 照合用にタスクタイトル末尾の「買う」などを軽く除去する
 */
function stripTaskActionSuffix_(rawTitle) {
  return String(rawTitle || '')
    .trim()
    .replace(/[\s　]*(?:を)?(?:買う|かう|購入|買ってきて)$/i, '')
    .trim();
}

/**
 * ペアカレ同期用のタスクタイトル（「〇〇買う」）に整形する
 */
function formatShoppingTaskTitle_(rawTitle) {
  const base = stripTaskActionSuffix_(rawTitle);
  if (!base) return String(rawTitle || '').trim();
  return base + TASK_TITLE_SUFFIX;
}

/**
 * ペアカレ認識タグ（[PAIRCAL_SHOPPING:1]）をメモに付与する
 */
function buildShoppingTaskNotes_(rawNotes) {
  const n = String(rawNotes || '').trim();
  if (n.indexOf(PAIRCAL_SHOPPING_TAG) !== -1) return n;
  return n ? (n + '\n' + PAIRCAL_SHOPPING_TAG) : PAIRCAL_SHOPPING_TAG;
}

/**
 * ToDoタスク一覧を取得し、定番食材マスタと照合した情報を付与して返す
 */
function listTasks_(includeCompleted, masterItems) {
  const taskList = getOrCreateTaskList_();
  const masters = masterItems || getMasterItems_();

  const resp = Tasks.Tasks.list(taskList.id, {
    showCompleted: Boolean(includeCompleted),
    showHidden: Boolean(includeCompleted),
    maxResults: 100
  });

  const rawItems = (resp && resp.items) ? resp.items : [];
  const items = rawItems
    .filter(function (t) { return t && t.title && !t.deleted; })
    .map(function (t) {
      const cleanTitle = stripTaskActionSuffix_(t.title);
      const matched = matchIngredientByText_(cleanTitle, masters) || matchIngredientByText_(t.title, masters);
      return {
        id: t.id,
        title: String(t.title || '').trim(),
        notes: String(t.notes || '').trim(),
        status: t.status || 'needsAction',
        completed: t.status === 'completed',
        completedAt: t.completed || '',
        updatedAt: t.updated || '',
        ingredientId: matched ? matched.id : null,
        standardName: matched ? matched.name : null,
        category: matched ? matched.category : null
      };
    });

  return {
    taskListId: taskList.id,
    taskListTitle: taskList.title,
    items: items
  };
}

/**
 * 重複チェック付きでToDoリストへ買い物項目を追加（「〇〇買う」＋ペアカレ認識タグ付き）
 */
function addTaskIfNotExists_(title, notes) {
  const cleanInput = stripTaskActionSuffix_(title);
  if (!cleanInput) {
    throw new Error('追加する商品名が空です。');
  }

  const masters = getMasterItems_();
  const matchedInput = matchIngredientByText_(cleanInput, masters);
  const taskData = listTasks_(false, masters);
  const normInput = normalizeText_(cleanInput);

  for (let i = 0; i < taskData.items.length; i++) {
    const existing = taskData.items[i];
    const sameId = matchedInput && existing.ingredientId && matchedInput.id === existing.ingredientId;
    const sameTitle = normalizeText_(stripTaskActionSuffix_(existing.title)) === normInput;
    if (sameId || sameTitle) {
      return {
        added: false,
        duplicate: true,
        task: existing,
        taskListTitle: taskData.taskListTitle
      };
    }
  }

  const finalTitle = formatShoppingTaskTitle_(matchedInput ? matchedInput.name : cleanInput);
  const finalNotes = buildShoppingTaskNotes_(notes);

  const inserted = Tasks.Tasks.insert(
    {
      title: finalTitle,
      notes: finalNotes
    },
    taskData.taskListId
  );

  return {
    added: true,
    duplicate: false,
    taskListTitle: taskData.taskListTitle,
    task: {
      id: inserted.id,
      title: inserted.title,
      notes: inserted.notes || '',
      status: inserted.status || 'needsAction',
      completed: false,
      ingredientId: matchedInput ? matchedInput.id : null,
      standardName: matchedInput ? matchedInput.name : null,
      category: matchedInput ? matchedInput.category : null
    }
  };
}

/**
 * タスクを削除する（「もう買わない」操作用）
 */
function deleteTask_(taskId) {
  if (!taskId) throw new Error('taskId が必要です。');
  const taskList = getOrCreateTaskList_();
  Tasks.Tasks.remove(taskList.id, taskId);
  return { deleted: true, taskId: taskId };
}

/**
 * 複数食材を重複チェック付きでToDoリストへ一括追加
 */
function addMultipleTasksIfNotExists_(titles, notes) {
  const results = [];
  if (!Array.isArray(titles)) return results;
  titles.forEach(function (t) {
    const name = String(t || '').trim();
    if (!name) return;
    results.push(addTaskIfNotExists_(name, notes || ''));
  });
  return results;
}

/**
 * 指定タスクを完了にし、定番食材なら冷蔵庫在庫を自動で「あり」にする
 */
function completeTaskAndSyncStock_(taskId, fallbackTitle) {
  const taskList = getOrCreateTaskList_();
  let title = String(fallbackTitle || '').trim();
  let completedAt = nowIso_();

  if (taskId) {
    const current = Tasks.Tasks.get(taskList.id, taskId);
    title = String((current && current.title) || title).trim();
    const patched = Tasks.Tasks.patch(
      {
        status: 'completed',
        completed: completedAt
      },
      taskList.id,
      taskId
    );
    completedAt = (patched && patched.completed) ? patched.completed : completedAt;
  }

  const matched = matchIngredientByText_(stripTaskActionSuffix_(title)) || matchIngredientByText_(title);
  let stockResult = null;
  if (matched) {
    stockResult = bulkSetStockStatus_(
      [{ ingredientId: matched.id, status: STOCK_STATUS.IN_STOCK, updatedAt: completedAt }],
      completedAt
    );
  }

  return {
    taskId: taskId || null,
    title: title,
    completed: true,
    completedAt: completedAt,
    matchedIngredient: matched ? { id: matched.id, name: matched.name, category: matched.category } : null,
    stockUpdated: stockResult ? stockResult.updated : []
  };
}

/**
 * 完了済みタスクを未完了に戻す（誤タップ取り消し用）
 */
function reopenTask_(taskId) {
  if (!taskId) throw new Error('taskId が必要です。');
  const taskList = getOrCreateTaskList_();
  const patched = Tasks.Tasks.patch(
    {
      status: 'needsAction',
      completed: null
    },
    taskList.id,
    taskId
  );
  return {
    taskId: patched.id,
    title: patched.title,
    completed: false,
    status: patched.status
  };
}

/**
 * 完了済みToDoタスクを走査し、冷蔵庫在庫を自動で「あり」へ同期する
 *
 * 【重要】7日自動リセットとの衝突防止ルール：
 *   「完了日時 > 在庫の最終更新日時」かつ「前回同期時刻より新しい完了タスク」のみ反映する。
 *   これにより、過去に完了済みのまま残っている古いタスクが「あり」に復活させない。
 */
function syncCompletedTasksToInventory_() {
  const props = PropertiesService.getScriptProperties();
  const cfg = getConfig_();
  const lastSyncMs = cfg.lastTaskSyncAt ? Date.parse(cfg.lastTaskSyncAt) : 0;

  const masters = getMasterItems_();
  const invMap = getInventoryMap_();
  const taskData = listTasks_(true, masters);

  const syncStartedAt = nowIso_();
  const updatesById = {};

  taskData.items.forEach(function (t) {
    if (!t.completed || !t.ingredientId) return;
    const completedMs = t.completedAt ? Date.parse(t.completedAt) : 0;
    if (!completedMs || isNaN(completedMs)) return;

    // 前回同期より前の完了タスクはスキップ（永続再同期防止）
    if (lastSyncMs && completedMs <= lastSyncMs) return;

    const inv = invMap[t.ingredientId];
    const invUpdatedMs = (inv && inv.updatedAt) ? Date.parse(inv.updatedAt) : 0;

    // 在庫の最終更新より新しい完了イベントのみ反映
    if (invUpdatedMs && completedMs <= invUpdatedMs) return;

    // すでに「あり」なら時刻更新のみスキップ
    if (inv && inv.status === STOCK_STATUS.IN_STOCK) return;

    const prev = updatesById[t.ingredientId];
    if (!prev || completedMs > Date.parse(prev.updatedAt)) {
      updatesById[t.ingredientId] = {
        ingredientId: t.ingredientId,
        status: STOCK_STATUS.IN_STOCK,
        updatedAt: t.completedAt
      };
    }
  });

  const updates = Object.keys(updatesById).map(function (k) { return updatesById[k]; });
  const stockResult = updates.length > 0 ? bulkSetStockStatus_(updates) : { updated: [], skipped: [] };

  props.setProperty(PROP_KEYS.LAST_TASK_SYNC_AT, syncStartedAt);

  return {
    syncedAt: syncStartedAt,
    previousSyncAt: cfg.lastTaskSyncAt || null,
    taskListTitle: taskData.taskListTitle,
    updatedCount: stockResult.updated.length,
    updated: stockResult.updated
  };
}


// >>>>>>>>>> RecipeService.gs <<<<<<<<<<

/**
 * 冷蔵庫管理・レシピ・買い物リスト統合連携アプリ（テスト版）
 * ファイル: RecipeService.gs
 * 役割: 既存Googleドライブ「レシピ集」フォルダからの読み取り専用レシピ取得
 *       （Phase 2で在庫マッチング・ソート表示を本格連携）
 *
 * ※既存フォルダ・ファイルへの書き込み・変更は一切行いません。
 */

const RECIPE_CACHE_KEY = 'fridge_sync_recipes_v2';
const RECIPE_CACHE_TTL_SEC = 1800; // 30分キャッシュ（20秒 → 約1.4秒へ高速化）

function findFirstImageInFolderSafe_(folder) {
  try {
    const files = folder.getFiles();
    let newest = null;
    while (files.hasNext()) {
      const f = files.next();
      if (f.isTrashed()) continue;
      const mime = String(f.getMimeType() || '');
      if (mime.indexOf('image/') === 0) {
        if (!newest || f.getLastUpdated().getTime() > newest.getLastUpdated().getTime()) {
          newest = f;
        }
      }
    }
    return newest;
  } catch (err) {
    return null;
  }
}

function getPhotoDataUrlById_(rawFileId) {
  const fileId = String(rawFileId || '').trim();
  if (!fileId) {
    throw new Error('画像IDが指定されていません。');
  }
  const file = DriveApp.getFileById(fileId);
  if (file.isTrashed()) {
    throw new Error('画像ファイルは削除されています。');
  }
  const blob = file.getBlob();
  const mime = blob.getContentType() || 'image/jpeg';
  const b64 = Utilities.base64Encode(blob.getBytes());
  return {
    status: 'ok',
    id: fileId,
    dataUrl: 'data:' + mime + ';base64,' + b64
  };
}

function getPhotosBatchByIds_(rawIdsCsv) {
  const ids = String(rawIdsCsv || '')
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(Boolean)
    .slice(0, 10);
  const photos = {};
  ids.forEach(function (fid) {
    try {
      const res = getPhotoDataUrlById_(fid);
      if (res && res.dataUrl) photos[fid] = res.dataUrl;
    } catch (err) {
      Logger.log('バッチ画像取得スキップ (' + fid + '): ' + err.message);
    }
  });
  return { status: 'ok', photos: photos };
}

function loadRecipesReadOnly_(forceRefresh) {
  const cfg = getConfig_();
  const cache = CacheService.getScriptCache();

  if (!forceRefresh) {
    try {
      const cachedRaw = cache.get(RECIPE_CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (parsed && Array.isArray(parsed.recipes)) {
          parsed.cached = true;
          return parsed;
        }
      }
    } catch (err) {
      Logger.log('レシピキャッシュ読込スキップ: ' + err.message);
    }
  }

  let rootFolder;
  try {
    rootFolder = DriveApp.getFolderById(cfg.recipeFolderId);
    if (rootFolder.isTrashed()) {
      throw new Error('指定された「レシピ集」フォルダがゴミ箱に入っています。');
    }
  } catch (err) {
    return {
      folderId: cfg.recipeFolderId,
      folderName: '',
      warning: 'レシピ集フォルダを読み取れませんでした: ' + err.message,
      recipes: []
    };
  }

  const folders = rootFolder.getFolders();
  const recipes = [];

  while (folders.hasNext()) {
    const sub = folders.next();
    if (sub.isTrashed()) continue;
    const files = sub.getFilesByName(RECIPE_JSON_FILENAME);
    if (!files.hasNext()) continue;

    try {
      const text = files.next().getBlob().getDataAsString('UTF-8');
      const data = JSON.parse(text);
      if (!data || !data.id) continue;
      let photoFileId = String(data.photoFileId || '').trim();
      let photoUrl = String(data.photoUrl || '').trim();
      if (!photoFileId) {
        const orphanImg = findFirstImageInFolderSafe_(sub);
        if (orphanImg) {
          photoFileId = orphanImg.getId();
          photoUrl = 'gas-photo://' + photoFileId;
        }
      } else if (!photoUrl || photoUrl.indexOf('lh3.googleusercontent.com') !== -1) {
        photoUrl = 'gas-photo://' + photoFileId;
      }

      recipes.push({
        id: data.id,
        title: data.title || sub.getName(),
        emoji: data.emoji || '🍳',
        category: data.category || '主菜',
        cookTime: data.cookTime || '',
        servings: data.servings || '2人分',
        rating: data.rating || 0,
        isFavorite: Boolean(data.isFavorite),
        tags: Array.isArray(data.tags) ? data.tags : [],
        ingredients: Array.isArray(data.ingredients) ? data.ingredients : [],
        steps: Array.isArray(data.steps) ? data.steps : [],
        memo: data.memo || '',
        source: data.source || '',
        photoFileId: photoFileId,
        photoUrl: photoUrl,
        savedAt: data.savedAt || ''
      });
    } catch (err) {
      Logger.log('recipe.json 読み取りスキップ (' + sub.getName() + '): ' + err.message);
    }
  }

  recipes.sort(function (a, b) {
    return String(b.savedAt || '').localeCompare(String(a.savedAt || ''));
  });

  const payload = {
    folderId: rootFolder.getId(),
    folderName: rootFolder.getName(),
    count: recipes.length,
    cached: false,
    recipes: recipes
  };

  // CacheService の1キー上限（約100KB）未満なら保存
  try {
    const serialized = JSON.stringify(payload);
    if (serialized.length < 95000) {
      cache.put(RECIPE_CACHE_KEY, serialized, RECIPE_CACHE_TTL_SEC);
    }
  } catch (err) {
    Logger.log('レシピキャッシュ保存スキップ: ' + err.message);
  }

  return payload;
}


// >>>>>>>>>> GeminiService.gs <<<<<<<<<<

/**
 * 冷蔵庫管理・レシピ・買い物リスト統合連携アプリ（テスト版）
 * ファイル: GeminiService.gs
 * 役割: Gemini API 連携
 *   1. レシート画像からの定番食材抽出（総菜・菓子・日用品・特売品を自動除外）
 *   2. 現在の「あり」食材を前提にしたアレンジレシピ提案
 *
 * ※スクリプトプロパティ GEMINI_API_KEY を設定して使用します。
 */

const GEMINI_MODEL = 'gemini-2.5-flash';

function requireGeminiApiKey_() {
  const key = getConfig_().geminiApiKey;
  if (!key) {
    throw new Error('スクリプトプロパティ GEMINI_API_KEY が未設定です。');
  }
  return key;
}

function callGeminiJson_(parts, responseSchema, temperature) {
  const apiKey = requireGeminiApiKey_();
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    GEMINI_MODEL + ':generateContent?key=' + encodeURIComponent(apiKey);

  const payload = {
    contents: [{ parts: parts }],
    generationConfig: {
      temperature: (typeof temperature === 'number') ? temperature : 0.2,
      responseMimeType: 'application/json',
      responseSchema: responseSchema
    }
  };

  const resp = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const code = resp.getResponseCode();
  const text = resp.getContentText('UTF-8');
  if (code < 200 || code >= 300) {
    throw new Error('Gemini API エラー (' + code + '): ' + text.slice(0, 300));
  }

  const json = JSON.parse(text);
  const raw = json &&
    json.candidates &&
    json.candidates[0] &&
    json.candidates[0].content &&
    json.candidates[0].content.parts &&
    json.candidates[0].content.parts[0] &&
    json.candidates[0].content.parts[0].text;

  if (!raw) {
    throw new Error('Gemini API から空のレスポンスが返りました。');
  }
  return JSON.parse(raw);
}

/**
 * レシート画像から「食材マスタに登録された定番食材だけ」を抽出する
 * @param {string} base64Image dataURLではなく純粋なBase64文字列
 * @param {string} mimeType 例: 'image/jpeg'
 * @param {Array} masterItems getMasterItems_() の戻り値
 */
function extractReceiptIngredientsWithGemini_(base64Image, mimeType, masterItems) {
  const cleanBase64 = String(base64Image || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanBase64) {
    throw new Error('レシート画像データが空です。');
  }

  const masters = masterItems || getMasterItems_();
  const masterListText = masters.map(function (m) {
    return m.id + ':' + m.name + (m.aliases.length ? '(' + m.aliases.join('/') + ')' : '');
  }).join('\n');
  const validIds = masters.map(function (m) { return m.id; });

  const promptText = [
    'あなたは日本のスーパーのレシートから「冷蔵庫で在庫管理する定番食材だけ」を抽出するAIです。',
    '添付されたレシート画像を読み取り、以下の【厳守ルール】に従ってJSONのみ出力してください。',
    '',
    '【厳守ルール】',
    '1. 出力の matchedItems には、下記の【定番食材マスタ】に明確に一致する定番食材のみを含めること。',
    '2. 以下は絶対に matchedItems に含めず、自動で除外すること：',
    '   - 総菜・弁当・揚げ物・カット済み完成品・冷凍食品の完成メニュー',
    '   - お菓子・スイーツ・アイス・スナック・パン菓子',
    '   - 日用品（洗剤・ティッシュ・ラップ・ゴミ袋・レジ袋など）',
    '   - 飲料・お酒・コーヒー・お茶',
    '   - マスタに存在しないその日限りの特売品・調味料の買い足し',
    '   - 値引き・割引・ポイント・消費税・合計行',
    '3. ingredientId は必ず【定番食材マスタ】に存在するIDのみを使うこと。',
    '4. 同じ ingredientId は重複させず1件にまとめること。',
    '5. excludedCount には、レシート上で除外した商品行のおおよその件数を入れること。',
    '',
    '【定番食材マスタ】',
    masterListText
  ].join('\n');

  const schema = {
    type: 'OBJECT',
    properties: {
      storeName: { type: 'STRING', description: '店舗名（不明なら空文字）' },
      matchedItems: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            ingredientId: { type: 'STRING', enum: validIds },
            receiptText: { type: 'STRING', description: 'レシート上の表記' }
          },
          required: ['ingredientId', 'receiptText']
        }
      },
      excludedCount: { type: 'INTEGER', description: '総菜・菓子・日用品など除外した概算件数' }
    },
    required: ['matchedItems', 'excludedCount']
  };

  const parts = [
    { text: promptText },
    {
      inline_data: {
        mime_type: mimeType || 'image/jpeg',
        data: cleanBase64
      }
    }
  ];

  const parsed = callGeminiJson_(parts, schema, 0.1);
  const byId = {};
  masters.forEach(function (m) { byId[m.id] = m; });

  const seen = {};
  const deduped = [];
  (parsed.matchedItems || []).forEach(function (item) {
    if (!item || !item.ingredientId || !byId[item.ingredientId]) return;
    if (seen[item.ingredientId]) return;
    seen[item.ingredientId] = true;
    deduped.push({
      ingredientId: item.ingredientId,
      name: byId[item.ingredientId].name,
      category: byId[item.ingredientId].category,
      receiptText: String(item.receiptText || '').trim()
    });
  });

  return {
    storeName: String(parsed.storeName || '').trim(),
    matchedItems: deduped,
    excludedCount: Number(parsed.excludedCount || 0)
  };
}

/**
 * 現在の「あり」食材を前提に、買い足し不要のアレンジレシピ案を3案生成する
 */
function generateArrangeRecipesWithGemini_(inStockNames, hint) {
  const names = Array.isArray(inStockNames) ? inStockNames.filter(Boolean) : [];
  if (names.length === 0) {
    throw new Error('冷蔵庫に「あり」の定番食材がありません。');
  }

  const promptText = [
    'あなたは日本の家庭料理が得意な時短シェフAIです。',
    'いま冷蔵庫にある以下の食材だけ（＋一般的な基本調味料）を使い、買い足し不要ですぐ作れるアレンジレシピを3案提案してください。',
    '',
    '【いまある食材】: ' + names.join('、'),
    hint ? ('【希望・条件】: ' + String(hint).trim()) : '',
    '',
    '各レシピは「忙しい平日でも15〜20分程度で作れる」実用的な内容にしてください。'
  ].filter(Boolean).join('\n');

  const schema = {
    type: 'OBJECT',
    properties: {
      suggestions: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            cookTime: { type: 'STRING' },
            usedIngredients: { type: 'ARRAY', items: { type: 'STRING' } },
            steps: { type: 'ARRAY', items: { type: 'STRING' } },
            point: { type: 'STRING' }
          },
          required: ['title', 'cookTime', 'usedIngredients', 'steps', 'point']
        }
      }
    },
    required: ['suggestions']
  };

  const parsed = callGeminiJson_([{ text: promptText }], schema, 0.6);
  return {
    usedStockCount: names.length,
    suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 3) : []
  };
}


// >>>>>>>>>> MaintenanceService.gs <<<<<<<<<<

/**
 * 冷蔵庫管理・レシピ・買い物リスト統合連携アプリ（テスト版）
 * ファイル: MaintenanceService.gs
 * 役割: 裏側の自動メンテナンス
 *   1. Google ToDoリスト完了済みタスクの定期同期（→ 在庫「あり」）
 *   2. 生鮮カテゴリで7日以上未更新の「あり」食材を自動で「なし」へリセット
 */

const STALE_RESET_DAYS = 7;

/**
 * 生鮮カテゴリで指定日数以上更新されていない「あり」食材を「なし」に戻す
 */
function resetStalePerishables_(days) {
  const limitDays = (typeof days === 'number' && days > 0) ? days : STALE_RESET_DAYS;
  const thresholdMs = Date.now() - limitDays * 24 * 60 * 60 * 1000;

  const joined = getInventoryJoined_();
  const staleUpdates = [];

  joined.forEach(function (item) {
    if (!item.inStock || !item.isPerishable) return;
    const updatedMs = item.updatedAt ? Date.parse(item.updatedAt) : 0;
    if (!updatedMs || isNaN(updatedMs) || updatedMs <= thresholdMs) {
      staleUpdates.push({
        ingredientId: item.id,
        status: STOCK_STATUS.OUT_OF_STOCK
      });
    }
  });

  const res = staleUpdates.length > 0
    ? bulkSetStockStatus_(staleUpdates)
    : { updated: [], skipped: [] };

  return {
    checkedAt: nowIso_(),
    limitDays: limitDays,
    resetCount: res.updated.length,
    resetItems: res.updated.map(function (u) { return { id: u.ingredientId, name: u.name, category: u.category }; })
  };
}

/**
 * 【定期トリガー用】1時間ごとに実行：完了済みToDoタスクを在庫「あり」に自動反映
 */
function runHourlyTaskSync() {
  const res = syncCompletedTasksToInventory_();
  Logger.log('[runHourlyTaskSync] updated=' + res.updatedCount + ' / at=' + res.syncedAt);
  return res;
}

/**
 * 【定期トリガー用】毎日早朝に実行：7日間未更新の生鮮食材を自動リセット
 */
function runDailyStaleReset() {
  const res = resetStalePerishables_(STALE_RESET_DAYS);
  Logger.log('[runDailyStaleReset] reset=' + res.resetCount + ' / at=' + res.checkedAt);
  return res;
}

/**
 * 【初回1回だけ手動実行】自動メンテナンス用の時間主導トリガーを重複なく登録する
 */
function installMaintenanceTriggers() {
  const targets = ['runHourlyTaskSync', 'runDailyStaleReset'];
  const existing = ScriptApp.getProjectTriggers();
  existing.forEach(function (t) {
    if (targets.indexOf(t.getHandlerFunction()) !== -1) {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger('runHourlyTaskSync')
    .timeBased()
    .everyHours(1)
    .create();

  ScriptApp.newTrigger('runDailyStaleReset')
    .timeBased()
    .everyDays(1)
    .atHour(4)
    .create();

  Logger.log('自動メンテナンストリガーを登録しました: runHourlyTaskSync（1時間毎）, runDailyStaleReset（毎日4時台）');
}

/**
 * 手動確認用：メンテナンス2種を今すぐ1回実行してログ出力
 */
function runPhase3MaintenanceTest() {
  const syncRes = runHourlyTaskSync();
  const resetRes = runDailyStaleReset();
  Logger.log('=== Phase 3 メンテナンス実行結果 ===');
  Logger.log(JSON.stringify({ syncRes: syncRes, resetRes: resetRes }, null, 2));
}


// >>>>>>>>>> Main.gs <<<<<<<<<<

/**
 * 冷蔵庫管理・レシピ・買い物リスト統合連携アプリ（テスト版）
 * ファイル: Main.gs
 * 役割: Webアプリ共通APIルーター（doGet / doPost）および Phase 1 動作確認テスト関数
 */

// ============================================================
// Webアプリ エントリポイント
// ============================================================

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const action = String(params.action || 'health').trim();

    if (action === 'health') {
      return jsonResponse_({
        status: 'ok',
        version: APP_VERSION,
        timestamp: nowIso_()
      });
    }

    verifyPasscode_(params.passcode || '');

    if (action === 'bootstrap') {
      const shouldSync = params.syncTasks === '1' || params.syncTasks === 'true';
      const syncResult = shouldSync ? syncCompletedTasksToInventory_() : null;
      const inventory = getInventoryJoined_();
      const tasks = listTasks_(params.includeCompleted === '1');
      return jsonResponse_({
        status: 'ok',
        version: APP_VERSION,
        syncResult: syncResult,
        inventory: inventory,
        inStockCount: inventory.filter(function (i) { return i.inStock; }).length,
        tasks: tasks
      });
    }

    if (action === 'inventory') {
      const inventory = getInventoryJoined_();
      return jsonResponse_({
        status: 'ok',
        version: APP_VERSION,
        inventory: inventory,
        inStockCount: inventory.filter(function (i) { return i.inStock; }).length
      });
    }

    if (action === 'tasks') {
      const includeCompleted = params.includeCompleted === '1' || params.includeCompleted === 'true';
      const tasks = listTasks_(includeCompleted);
      return jsonResponse_({
        status: 'ok',
        version: APP_VERSION,
        tasks: tasks
      });
    }

    if (action === 'photo') {
      return jsonResponse_(getPhotoDataUrlById_(params.id || ''));
    }

    if (action === 'photos') {
      return jsonResponse_(getPhotosBatchByIds_(params.ids || ''));
    }

    if (action === 'recipes') {
      const force = params.refresh === '1' || params.rebuild === '1';
      const data = loadRecipesReadOnly_(force);
      return jsonResponse_({
        status: 'ok',
        version: APP_VERSION,
        folderId: data.folderId,
        folderName: data.folderName,
        count: data.count || 0,
        cached: Boolean(data.cached),
        warning: data.warning || null,
        recipes: data.recipes
      });
    }

    throw new Error('未対応の GET action です: ' + action);
  } catch (err) {
    return jsonResponse_({ status: 'error', message: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const result = handlePostAction_(body);
    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ status: 'error', message: err.message || String(err) });
  }
}

// ============================================================
// POST アクションディスパッチャ
// ============================================================

function handlePostAction_(body) {
  verifyPasscode_(body.passcode || '');
  const action = String(body.action || '').trim();

  // 1. 単一在庫更新（「あり→なし」＋ addToTask=true でToDoリスト自動追加）
  if (action === 'setStock') {
    const res = bulkSetStockStatus_([
      {
        ingredientId: body.ingredientId || '',
        name: body.name || '',
        status: body.status
      }
    ]);

    let taskResult = null;
    if (body.addToTask && res.updated.length > 0 && !res.updated[0].inStock) {
      taskResult = addTaskIfNotExists_(res.updated[0].name, '冷蔵庫から自動追加');
    }

    return {
      status: 'ok',
      version: APP_VERSION,
      updated: res.updated,
      skipped: res.skipped,
      taskResult: taskResult
    };
  }

  // 2. 一括在庫更新（レシート登録等の土台）
  if (action === 'bulkSetStock') {
    const res = bulkSetStockStatus_(body.items || []);
    return {
      status: 'ok',
      version: APP_VERSION,
      updatedCount: res.updated.length,
      updated: res.updated,
      skipped: res.skipped
    };
  }

  // 3. ToDoリストへ項目追加（重複チェック付き）
  if (action === 'addTask') {
    const taskRes = addTaskIfNotExists_(body.title || body.name || '', body.notes || '');
    return {
      status: 'ok',
      version: APP_VERSION,
      result: taskRes
    };
  }

  // 4. ToDoタスク完了 → 該当定番食材を自動で「あり」に更新
  if (action === 'completeTask') {
    const completeRes = completeTaskAndSyncStock_(body.taskId || '', body.title || '');
    return {
      status: 'ok',
      version: APP_VERSION,
      result: completeRes
    };
  }

  // 5. 完了済みタスクを未完了に戻す（誤タップ復元用）
  if (action === 'reopenTask') {
    const reopenRes = reopenTask_(body.taskId || '');
    return {
      status: 'ok',
      version: APP_VERSION,
      result: reopenRes
    };
  }

  // 5b. タスク削除（「買わない」操作用）
  if (action === 'deleteTask') {
    const delRes = deleteTask_(body.taskId || '');
    return {
      status: 'ok',
      version: APP_VERSION,
      result: delRes
    };
  }

  // 6. 完了済みToDoタスクを走査して在庫「あり」を同期（起動時・定期トリガー共用）
  if (action === 'syncCompletedTasks') {
    const syncRes = syncCompletedTasksToInventory_();
    return {
      status: 'ok',
      version: APP_VERSION,
      result: syncRes
    };
  }

  // 7. 「作った」実行（使い切った食材を「なし」更新＋ToDo追加を同時実行）
  if (action === 'recipeDone') {
    const usedIds = Array.isArray(body.usedIds) ? body.usedIds : [];
    const updates = usedIds.map(function (id) {
      return { ingredientId: id, status: STOCK_STATUS.OUT_OF_STOCK };
    });
    const stockRes = bulkSetStockStatus_(updates);
    let taskResults = [];
    if (body.addToTask !== false && stockRes.updated.length > 0) {
      const names = stockRes.updated.map(function (u) { return u.name; });
      taskResults = addMultipleTasksIfNotExists_(names, body.recipeTitle ? 'レシピ「' + body.recipeTitle + '」で消費' : 'レシピ消費で自動追加');
    }
    return {
      status: 'ok',
      version: APP_VERSION,
      updated: stockRes.updated,
      skipped: stockRes.skipped,
      taskResults: taskResults
    };
  }

  // 8. レシート画像から定番食材のみ抽出して一括「あり」更新（Phase 3）
  if (action === 'scanReceipt') {
    const masters = getMasterItems_();
    const extracted = extractReceiptIngredientsWithGemini_(
      body.imageBase64 || '',
      body.mimeType || 'image/jpeg',
      masters
    );
    const updates = extracted.matchedItems.map(function (item) {
      return { ingredientId: item.ingredientId, status: STOCK_STATUS.IN_STOCK };
    });
    const stockRes = updates.length > 0 ? bulkSetStockStatus_(updates) : { updated: [], skipped: [] };
    return {
      status: 'ok',
      version: APP_VERSION,
      storeName: extracted.storeName,
      matchedItems: extracted.matchedItems,
      excludedCount: extracted.excludedCount,
      updatedCount: stockRes.updated.length,
      updated: stockRes.updated
    };
  }

  // 9. 余り食材でGeminiアレンジレシピ提案（Phase 3）
  if (action === 'arrangeRecipes') {
    const inStockNames = getInventoryJoined_()
      .filter(function (i) { return i.inStock; })
      .map(function (i) { return i.name; });
    const result = generateArrangeRecipesWithGemini_(inStockNames, body.hint || '');
    return {
      status: 'ok',
      version: APP_VERSION,
      result: result
    };
  }

  // 10. 7日未更新の生鮮食材リセットを手動実行（テスト用）
  if (action === 'resetStale') {
    const days = Number(body.days || STALE_RESET_DAYS);
    const resetRes = resetStalePerishables_(days);
    return {
      status: 'ok',
      version: APP_VERSION,
      result: resetRes
    };
  }

  // 11. アプリから新しい定番食材／調味料をマスタへ追加
  if (action === 'addMasterItem') {
    const res = addMasterItem_(
      body.name || '',
      body.category || '野菜・きのこ',
      body.aliases || '',
      body.inStock !== false
    );
    return {
      status: 'ok',
      version: APP_VERSION,
      result: res
    };
  }

  throw new Error('未対応の POST action です: ' + action);
}

// ============================================================
// Phase 1 動作確認用スモークテスト（GASエディタから手動実行可）
// ============================================================

function runPhase1SmokeTest() {
  Logger.log('--- Step 1: テスト環境初期化 ---');
  const setup = setupTestEnvironment();
  Logger.log('マスタ件数: ' + setup.masterCount + ' / ToDoリスト: ' + setup.taskListTitle);

  Logger.log('--- Step 2: 豚こま肉を「あり」→「なし（ToDo自動追加）」 ---');
  const setIn = bulkSetStockStatus_([{ name: '豚こま', status: STOCK_STATUS.IN_STOCK }]);
  Logger.log('あり更新: ' + JSON.stringify(setIn.updated));

  const pass = getConfig_().passcode;
  const setOut = handlePostAction_({
    passcode: pass,
    action: 'setStock',
    name: '豚こま',
    status: STOCK_STATUS.OUT_OF_STOCK,
    addToTask: true
  });
  Logger.log('なし更新+ToDo追加: ' + JSON.stringify(setOut));

  Logger.log('--- Step 3: 重複追加がスキップされることを確認 ---');
  const dup = addTaskIfNotExists_('豚バラ肉', '');
  const dup2 = addTaskIfNotExists_('豚小間', '');
  Logger.log('豚バラ追加: added=' + dup.added + ' / 豚小間(重複): duplicate=' + dup2.duplicate);

  Logger.log('--- Step 4: ToDo完了 → 在庫「あり」自動反映を確認 ---');
  const taskId = (setOut.taskResult && setOut.taskResult.task) ? setOut.taskResult.task.id : '';
  const comp = completeTaskAndSyncStock_(taskId, '豚こま肉');
  Logger.log('完了同期結果: ' + JSON.stringify(comp));

  Logger.log('=== Phase 1 スモークテスト完了 ===');
}
