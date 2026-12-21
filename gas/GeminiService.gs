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
  if (masters.length === 0) {
    throw new Error('食材マスタが空です。まずは「＋ 登録 ＞ 🧊 食材・レシート」から定番食材を登録してください。');
  }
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
