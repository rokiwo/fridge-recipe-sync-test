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
