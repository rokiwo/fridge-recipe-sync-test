(() => {
  'use strict';

  // ============================================================
  // 定数・キャッシュキー
  // ============================================================
  const STORAGE_KEYS = {
    SETTINGS: 'fridgeSync.settings.v1',
    CACHE: 'fridgeSync.cache.v1'
  };

  const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbzfYYspQG0LhzXlICqpn4-CHUOtJBpO-95k53GMiHKZcr48U9NN6eIzi7mbDWBe1Lme3g/exec';
  const DEFAULT_PASSCODE = 'fridge2026';

  const GEMINI_ARRANGE_SKILL_PROMPT = [
    'あなたは家族専用の「レシピ作成・余り食材アレンジ・レシピ登録」アシスタントです。',
    'Googleドライブ共有フォルダ「レシピ集」の過去レシピ（★評価・お気に入り・感想メモ）から家族の好みを踏まえて提案します。',
    '',
    '【普段の会話・提案モード】',
    '・冷蔵庫の「あり」食材だけ（＋基本調味料）を使い、買い足し不要で15〜20分程度で作れる案を3案提案する。',
    '・合わせ調味料（2種類以上）は必ず【A】（2組目は【B】）でグループ化する。',
    '',
    '【レシピ帳への登録モード】',
    'ユーザーから「これ登録して」「登録して」と言われたら、以下のコードブロック1つだけを出力する：',
    '```text',
    '# [レシピ帳] （料理名）',
    'カテゴリ: （主菜 / 副菜 / 汁物 / ご飯・麺 / スイーツ）',
    '調理時間: （例: 15分）',
    '人数: （例: 2人分）',
    '絵文字: （例: 🍳）',
    '評価: 5',
    'タグ: （カンマ区切り）',
    '出典: Gemini',
    'メモ: （感想・アレンジポイント）',
    '',
    '[材料]',
    '- （食材名） | （分量）',
    '- [A] （合わせ調味料1） | （分量）',
    '',
    '[作り方]',
    '1. （手順1）',
    '2. 混ぜ合わせた【A】を加えて絡める。',
    '```'
  ].join('\n');

  const GEMINI_RECEIPT_SKILL_PROMPT = [
    '【自動起動トリガー】',
    'ユーザーからレシート画像（レシートの写真・スクリーンショット・購入明細）が送信されたら、追加の指示がなくても必ずこの手順を自動で実行すること。',
    '',
    '添付したレシート画像から「冷蔵庫やキッチンで管理する食材・調味料だけ」を抽出してください。',
    '',
    '【必ず除外するもの】',
    '・総菜、弁当、揚げ物、完成品の冷凍食品',
    '・お菓子、スイーツ、アイス、スナック',
    '・日用品（洗剤、ティッシュ、ラップ、ゴミ袋、レジ袋など）',
    '・飲料、お酒、コーヒー、お茶',
    '・値引き、割引、ポイント、消費税、合計行',
    '',
    '【出力ルール（厳守）】',
    '説明文や箇条書きは書かず、一般的な食材名・調味料名だけを「読点（、）」区切りで1行だけ出力してください。',
    '出力例：豚こま肉、玉ねぎ、にんじん、卵、牛乳、しょうゆ'
  ].join('\n');

  const CATEGORY_ORDER = [
    '肉・魚',
    '野菜・きのこ',
    '乳製品・卵',
    '豆腐・加工品',
    '主食・乾物',
    '調味料',
    '調味料・その他'
  ];

  const SEASONING_CATEGORIES = new Set(['調味料', '調味料・その他']);

  // ============================================================
  // デモデータ（GAS URL 未設定時の動作確認用）
  // ============================================================
  function buildDemoState() {
    const now = new Date().toISOString();
    const inventory = [];
    const tasks = [];

    const recipes = [
      {
        id: 'demo-r1',
        emoji: '🥘',
        title: '豚こまとキャベツの甘辛炒め',
        category: '主菜',
        cookTime: '15分',
        servings: '2人分',
        ingredients: [
          { name: '豚こま肉', amount: '200g' },
          { name: 'キャベツ', amount: '1/4玉' },
          { name: '玉ねぎ', amount: '1/2個' },
          { name: 'しょうゆ', amount: '大さじ2' }
        ],
        steps: ['豚こま肉と野菜を食べやすく切る。', 'フライパンで肉を炒めて色が変わったら野菜を加える。', '甘辛ダレを絡めて完成。']
      },
      {
        id: 'demo-r2',
        emoji: '🍲',
        title: '豆腐と卵のとろみスープ',
        category: '汁物',
        cookTime: '10分',
        servings: '2人分',
        ingredients: [
          { name: '豆腐', amount: '1/2丁' },
          { name: '卵', amount: '2個' },
          { name: '長ねぎ', amount: '1/3本' },
          { name: '鶏ガラスープの素', amount: '小さじ2' }
        ],
        steps: ['鍋に湯とスープの素を沸かし、豆腐を入れる。', '溶き卵を回し入れて長ねぎを散らす。']
      },
      {
        id: 'demo-r3',
        emoji: '🍛',
        title: '基本の肉じゃが',
        category: '主菜',
        cookTime: '25分',
        servings: '2人分',
        ingredients: [
          { name: '豚こま肉', amount: '150g' },
          { name: 'じゃがいも', amount: '3個' },
          { name: '玉ねぎ', amount: '1個' },
          { name: 'にんじん', amount: '1本' }
        ],
        steps: ['具材を切って炒め、だしと調味料で15分煮込む。']
      },
      {
        id: 'demo-r4',
        emoji: '🍝',
        title: 'ベーコンとしめじのクリームパスタ',
        category: 'ご飯・麺',
        cookTime: '20分',
        servings: '2人分',
        ingredients: [
          { name: 'パスタ', amount: '200g' },
          { name: 'ベーコン', amount: '4枚' },
          { name: 'しめじ', amount: '1袋' },
          { name: '牛乳', amount: '200ml' }
        ],
        steps: ['パスタを茹でながらベーコンとしめじを炒める。', '牛乳を加えて軽く煮詰め、パスタを絡める。']
      }
    ];

    return {
      inventory,
      tasks,
      taskListTitle: '【デモ】買い物リスト',
      recipes,
      lastSyncedAt: now
    };
  }

  // ============================================================
  // アプリ状態
  // ============================================================
  const CATEGORY_ICONS = {
    '肉・魚': '🥩',
    '野菜・きのこ': '🥬',
    '乳製品・卵': '🥚',
    '豆腐・加工品': '🧈',
    '主食・乾物': '🍚',
    '調味料': '🧂',
    '調味料・その他': '🧂'
  };

  let settings = loadSettings();
  let state = loadCache() || buildDemoState();
  let currentTab = 'catalog';
  let catalogCategory = 'すべて';
  let readyCategory = 'すべて';
  let fridgeKindFilter = 'all'; // 'all' | 'food' | 'seasoning'
  let settingsFridgeKindFilter = 'all'; // 'all' | 'food' | 'seasoning'
  const openFridgeCats = new Set(); // 初期は全カテゴリ閉じた状態
  const openRestockCats = new Set(); // 初期は全カテゴリ閉じた状態
  const pendingStockUpdates = new Map(); // { ingredientId -> { ingredientId, status, updatedAt } }
  let batchTimer = null;
  let isFlushingBatch = false;
  let toastTimer = null;
  let toastUndoHandler = null;
  let toastAltHandler = null;
  let activeRecipeId = null;
  let registerPhotoDataUrl = '';
  let photoCache = {};
  let isHydratingPhotos = false;
  let hydrateQueued = false;
  let photoIdbPromise = null;
  let photoIdbLoadedPromise = null;

  // ============================================================
  // IndexedDB 写真キャッシュ（localStorage 5MB上限を撤廃 → 2回目以降ノータイム表示）
  // ============================================================
  function openPhotoIdb() {
    if (photoIdbPromise) return photoIdbPromise;
    photoIdbPromise = new Promise((resolve) => {
      if (!window.indexedDB) { resolve(null); return; }
      try {
        const req = indexedDB.open('FridgeSyncPhotoDB', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('photos')) {
            db.createObjectStore('photos');
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return photoIdbPromise;
  }

  function loadAllPhotosFromIdb() {
    if (photoIdbLoadedPromise) return photoIdbLoadedPromise;
    photoIdbLoadedPromise = (async () => {
      const db = await openPhotoIdb();
      if (!db) return;
      await new Promise((resolve) => {
        try {
          const tx = db.transaction('photos', 'readonly');
          const store = tx.objectStore('photos');
          const req = store.openCursor();
          let loaded = 0;
          req.onsuccess = (ev) => {
            const cursor = ev.target.result;
            if (cursor) {
              photoCache[cursor.key] = cursor.value;
              loaded++;
              cursor.continue();
            } else {
              if (loaded > 0) {
                Object.entries(photoCache).forEach(([fid, dataUrl]) => {
                  document.querySelectorAll(`img[data-gas-photo-id="${CSS.escape(fid)}"]`).forEach(el => {
                    applyPhotoToElement(el, dataUrl);
                  });
                });
              }
              resolve();
            }
          };
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    })();
    return photoIdbLoadedPromise;
  }

  async function savePhotoToIdb(fid, dataUrl) {
    if (!fid || !dataUrl) return;
    const db = await openPhotoIdb();
    if (!db) return;
    try {
      const tx = db.transaction('photos', 'readwrite');
      tx.objectStore('photos').put(dataUrl, fid);
    } catch {
      // ignore
    }
  }

  function savePhotoCache() {
    // IndexedDB 個別保存へ移行済み
  }

  function resolveRecipePhotoInfo(recipe) {
    const url = String((recipe && recipe.photoUrl) || '').trim();
    const fid = String((recipe && recipe.photoFileId) || '').trim();
    if (url && (url.startsWith('data:image/') || url.startsWith('https://') || url.startsWith('http://'))) {
      return { src: url, gasFileId: '' };
    }
    const id = fid || (url.startsWith('gas-photo://') ? url.replace('gas-photo://', '') : '');
    if (id) {
      return { src: photoCache[id] || '', gasFileId: id };
    }
    return { src: '', gasFileId: '' };
  }

  function renderPhotoBoxHtml(recipe, cls) {
    const info = resolveRecipePhotoInfo(recipe);
    const emoji = escapeHtml(recipe.emoji || '🍳');
    if (info.src) {
      return `<div class="${cls}"><img src="${escapeHtml(info.src)}" alt="${escapeHtml(recipe.title)}" loading="lazy" /></div>`;
    }
    if (info.gasFileId) {
      return `<div class="${cls}"><img data-gas-photo-id="${escapeHtml(info.gasFileId)}" data-emoji="${emoji}" alt="${escapeHtml(recipe.title)}" style="display:none;" /><span class="photo-fallback">${emoji}</span></div>`;
    }
    return `<div class="${cls}">${emoji}</div>`;
  }

  function applyPhotoDataToDom(fid, dataUrl) {
    if (!dataUrl) return;
    photoCache[fid] = dataUrl;
    savePhotoToIdb(fid, dataUrl);
    document.querySelectorAll(`img[data-gas-photo-id="${CSS.escape(fid)}"]`).forEach(el => {
      applyPhotoToElement(el, dataUrl);
    });
  }

  async function hydrateVisiblePhotos() {
    if (!isLiveMode()) return;
    // 必ず IndexedDB の復元完了を待ってから未キャッシュ分だけを判定する
    await loadAllPhotosFromIdb();
    if (isHydratingPhotos) {
      hydrateQueued = true;
      return;
    }

    const imgs = [...document.querySelectorAll('img[data-gas-photo-id]')].filter(el => {
      const fid = el.getAttribute('data-gas-photo-id');
      return fid && !el.getAttribute('src');
    });
    if (imgs.length === 0) return;

    // すでにキャッシュにあるものを即時反映
    const missingIds = [];
    imgs.forEach(img => {
      const fid = img.getAttribute('data-gas-photo-id');
      if (photoCache[fid]) {
        applyPhotoToElement(img, photoCache[fid]);
      } else if (!missingIds.includes(fid)) {
        missingIds.push(fid);
      }
    });
    if (missingIds.length === 0) return;

    isHydratingPhotos = true;
    hydrateQueued = false;
    try {
      // タイムアウト防止のため 5枚ずつ、最大3並列で高速取得（約3倍速）
      const chunks = [];
      for (let i = 0; i < missingIds.length; i += 5) {
        chunks.push(missingIds.slice(i, i + 5));
      }
      const totalMissing = missingIds.length;
      let doneCount = 0;
      setSyncState('syncing', `写真読み込み中… (0 / ${totalMissing})`);

      const loadChunk = async (chunk) => {
        let chunkOk = false;
        try {
          const resp = await apiGet('photos', { ids: chunk.join(',') });
          const map = (resp && resp.photos) || {};
          let updated = false;
          chunk.forEach(fid => {
            if (map[fid]) {
              applyPhotoDataToDom(fid, map[fid]);
              updated = true;
            }
          });
          if (updated) savePhotoCache();
          chunkOk = true;
        } catch {
          chunkOk = false;
        }

        const stillMissing = chunkOk ? chunk.filter(fid => !photoCache[fid]) : chunk;
        for (const fid of stillMissing) {
          try {
            const single = await apiGet('photo', { id: fid });
            if (single && single.dataUrl) {
              applyPhotoDataToDom(fid, single.dataUrl);
              savePhotoCache();
            }
          } catch {
            // 個別エラーはスキップ
          }
        }
        doneCount += chunk.length;
        setSyncState('syncing', `写真読み込み中… (${Math.min(doneCount, totalMissing)} / ${totalMissing})`);
      };

      for (let i = 0; i < chunks.length; i += 3) {
        await Promise.all(chunks.slice(i, i + 3).map(loadChunk));
      }
      setSyncState('idle', '');
    } finally {
      isHydratingPhotos = false;
      if (hydrateQueued) {
        hydrateQueued = false;
        setTimeout(hydrateVisiblePhotos, 80);
      }
    }
  }

  function applyPhotoToElement(imgEl, dataUrl) {
    imgEl.src = dataUrl;
    imgEl.style.display = 'block';
    const fb = imgEl.parentElement && imgEl.parentElement.querySelector('.photo-fallback');
    if (fb) fb.style.display = 'none';
  }

  // ============================================================
  // 設定・キャッシュ読み書き
  // ============================================================
  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!raw) return { apiUrl: DEFAULT_API_URL, passcode: DEFAULT_PASSCODE };
      const parsed = JSON.parse(raw);
      return {
        apiUrl: String(parsed.apiUrl || DEFAULT_API_URL).trim(),
        passcode: String(parsed.passcode || DEFAULT_PASSCODE).trim()
      };
    } catch {
      return { apiUrl: DEFAULT_API_URL, passcode: DEFAULT_PASSCODE };
    }
  }

  function saveSettings(next) {
    settings = next;
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  }

  function loadCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CACHE);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveCache() {
    try {
      localStorage.setItem(STORAGE_KEYS.CACHE, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }

  function isLiveMode() {
    return Boolean(settings.apiUrl);
  }

  // ============================================================
  // 文字列正規化 & 定番食材マスタ照合
  // ============================================================
  function normalizeText(raw) {
    return String(raw || '')
      .replace(/^\s*(?:\[[A-Za-z0-9]\]|【[A-Za-z0-9]】)\s*/g, '')
      .toLowerCase()
      .replace(/[\s\u3000]+/g, '')
      .replace(/[（(][^）)]*[）)]/g, '')
      .replace(/[・、,／/!！?？「」『』【】\[\]]/g, '')
      .trim();
  }

  function matchIngredient(text) {
    const norm = normalizeText(text);
    if (!norm) return null;

    // 1. 完全一致
    for (const item of state.inventory) {
      const kws = [item.name].concat(item.aliases || []);
      for (const kw of kws) {
        if (normalizeText(kw) === norm) return item;
      }
    }

    // 2. 長いキーワード優先の部分一致
    let best = null;
    let bestLen = 0;
    for (const item of state.inventory) {
      const kws = [item.name].concat(item.aliases || []);
      for (const kw of kws) {
        const nkw = normalizeText(kw);
        if (!nkw || nkw.length < 2) continue;
        if (norm.includes(nkw) && nkw.length > bestLen) {
          best = item;
          bestLen = nkw.length;
        }
      }
    }
    return best;
  }

  // ============================================================
  // GAS API 通信
  // ============================================================
  async function apiGet(action, extraParams = {}) {
    const url = new URL(settings.apiUrl);
    url.searchParams.set('action', action);
    url.searchParams.set('passcode', settings.passcode);
    Object.entries(extraParams).forEach(([k, v]) => url.searchParams.set(k, String(v)));

    const res = await fetch(url.toString(), { method: 'GET' });
    const data = await res.json();
    if (data.status !== 'ok') {
      throw new Error(data.message || 'API通信エラー');
    }
    return data;
  }

  // POST 送信を必ず1本ずつ直列化し、連続タップ時の GAS ロック競合・ロールバックを完全に防ぐ
  let postQueueChain = Promise.resolve();

  function apiPost(action, payload = {}, retryCount = 0) {
    const run = async () => {
      const res = await fetch(settings.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // GAS CORSプリフライト回避
        body: JSON.stringify({
          action,
          passcode: settings.passcode,
          ...payload
        })
      });
      const data = await res.json();
      if (data.status !== 'ok') {
        const msg = String(data.message || 'API更新エラー');
        if (retryCount < 2 && /ロック|lock|実行中/i.test(msg)) {
          await new Promise(r => setTimeout(r, 900 + retryCount * 700));
          return apiPostRaw_(action, payload, retryCount + 1);
        }
        throw new Error(msg);
      }
      return data;
    };

    const next = postQueueChain.then(run, run);
    postQueueChain = next.catch(() => {});
    return next;
  }

  async function apiPostRaw_(action, payload = {}, retryCount = 0) {
    const res = await fetch(settings.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action,
        passcode: settings.passcode,
        ...payload
      })
    });
    const data = await res.json();
    if (data.status !== 'ok') {
      const msg = String(data.message || 'API更新エラー');
      if (retryCount < 2 && /ロック|lock|実行中/i.test(msg)) {
        await new Promise(r => setTimeout(r, 900 + retryCount * 700));
        return apiPostRaw_(action, payload, retryCount + 1);
      }
      throw new Error(msg);
    }
    return data;
  }

  const RECIPE_LOCAL_TTL_MS = 30 * 60 * 1000; // 30分以内は端末キャッシュのレシピを即利用

  async function syncAllFromServer({ silent = false, forceRecipes = false } = {}) {
    if (!isLiveMode()) {
      updateModeBadge();
      return;
    }
    setSyncState('syncing', silent ? '' : '同期中…');
    try {
      // 1. まず軽い bootstrap（在庫＋ToDo）だけ取得して即反映・クルクル解除！
      const boot = await apiGet('bootstrap', { syncTasks: '1', includeCompleted: '1' });

      const serverInventory = boot.inventory || state.inventory;
      // 未送信バッチ変更がある食材はローカル状態を優先して消失を防ぐ
      if (pendingStockUpdates.size > 0) {
        state.inventory = serverInventory.map(item => {
          const pend = pendingStockUpdates.get(item.id);
          if (!pend) return item;
          return {
            ...item,
            status: pend.status,
            inStock: pend.status === 'あり',
            updatedAt: pend.updatedAt
          };
        });
      } else {
        state.inventory = serverInventory;
      }
      state.tasks = (boot.tasks && boot.tasks.items) ? boot.tasks.items : [];
      state.taskListTitle = (boot.tasks && boot.tasks.taskListTitle) || '買い物リスト';
      if (boot.aiUsage) state.aiUsage = boot.aiUsage;
      state.lastSyncedAt = new Date().toISOString();
      saveCache();
      renderAll();

      const syncedCount = boot.syncResult ? boot.syncResult.updatedCount : 0;
      const autoCreated = (boot.syncResult && Array.isArray(boot.syncResult.autoCreated)) ? boot.syncResult.autoCreated : [];
      if (autoCreated.length > 0) {
        showToast(`買い物完了から ${syncedCount}件反映（新規マスタ: ${autoCreated.join('・')}）`);
      } else if (syncedCount > 0) {
        showToast(`買い物完了から ${syncedCount}件 を冷蔵庫「あり」に反映しました`);
      }
      setSyncState('idle', '');

      // 2. 重い「レシピ集」は初回・手動強制・30分経過時・または写真ID欠落時のみ裏側で更新
      const lastRecipeMs = state.lastRecipesSyncedAt ? Date.parse(state.lastRecipesSyncedAt) : 0;
      const hasMissingPhotoMeta = Array.isArray(state.recipes) && state.recipes.some(r => r && !r.photoFileId && !String(r.photoUrl || '').startsWith('data:'));
      const needRecipes = forceRecipes ||
        hasMissingPhotoMeta ||
        !Array.isArray(state.recipes) ||
        state.recipes.length <= 4 ||
        !lastRecipeMs ||
        (Date.now() - lastRecipeMs) > RECIPE_LOCAL_TTL_MS;

      if (needRecipes) {
        apiGet('recipes', forceRecipes ? { refresh: '1' } : {})
          .then(recipeResp => {
            if (Array.isArray(recipeResp.recipes) && recipeResp.recipes.length > 0) {
              state.recipes = recipeResp.recipes;
              state.lastRecipesSyncedAt = new Date().toISOString();
              saveCache();
              renderNavCounts();
              if (currentTab === 'recipes') renderRecipesTab();
              if (currentTab === 'catalog') renderCatalogTab();
            }
          })
          .catch(() => {});
      }
    } catch (err) {
      setSyncState('error', '同期エラー: ' + err.message);
      if (!silent) showToast('同期に失敗しました: ' + err.message);
    }
  }

  // ============================================================
  // UI 補助（同期バー・トースト・Undo）
  // ============================================================
  function setSyncState(mode, text) {
    const bar = document.getElementById('syncBar');
    const icon = document.getElementById('syncIcon');
    bar.className = 'sync-bar';
    icon.classList.remove('spinning');

    if (mode === 'syncing') {
      icon.classList.add('spinning');
      if (text) {
        bar.textContent = text;
        bar.classList.add('active');
      }
    } else if (mode === 'error') {
      bar.textContent = text;
      bar.classList.add('error');
    } else {
      bar.textContent = '';
    }
  }

  function stripTaskActionSuffix(rawTitle) {
    return String(rawTitle || '')
      .trim()
      .replace(/[\s　]*(?:を)?(?:買う|かう|購入|買ってきて|買った|かった|購入済み|買ったよ)$/i, '')
      .trim();
  }

  function formatShoppingTaskTitle(rawTitle) {
    const base = stripTaskActionSuffix(rawTitle);
    return base || String(rawTitle || '').trim();
  }

  function showToast(message, undoFn = null, altOption = null) {
    const el = document.getElementById('toast');
    const textEl = document.getElementById('toastText');
    const undoBtn = document.getElementById('toastUndoBtn');
    const altBtn = document.getElementById('toastAltBtn');

    textEl.textContent = message;
    toastUndoHandler = undoFn;
    toastAltHandler = altOption ? altOption.onClick : null;

    undoBtn.hidden = !undoFn;
    if (altBtn) {
      altBtn.hidden = !altOption;
      if (altOption) altBtn.textContent = altOption.label || '買わない';
    }
    el.hidden = false;

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
      toastUndoHandler = null;
      toastAltHandler = null;
    }, (undoFn || altOption) ? 5500 : 2800);
  }

  function updateModeBadge() {
    const badge = document.getElementById('modeBadge');
    const pill = document.getElementById('settingsBtn');
    if (badge) badge.textContent = '設定';
    if (pill) {
      pill.classList.toggle('live', isLiveMode());
      pill.title = isLiveMode() ? '設定（連携中）' : '設定（デモ）';
    }
  }

  // ============================================================
  // 楽観的UIアクション
  // ============================================================
  function cloneObj(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function addTaskLocally(title, ingredient) {
    const base = stripTaskActionSuffix(title);
    const norm = normalizeText(base);
    const exists = state.tasks.some(t =>
      !t.completed && (
        (ingredient && t.ingredientId === ingredient.id) ||
        normalizeText(stripTaskActionSuffix(t.title)) === norm
      )
    );
    if (exists) return { added: false, duplicate: true };

    const tempTask = {
      id: 'tmp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      title: formatShoppingTaskTitle(ingredient ? ingredient.name : base),
      notes: '[PAIRCAL_SHOPPING:1]',
      completed: false,
      ingredientId: ingredient ? ingredient.id : null,
      standardName: ingredient ? ingredient.name : null,
      category: ingredient ? ingredient.category : null
    };
    state.tasks.unshift(tempTask);
    return { added: true, duplicate: false, task: tempTask };
  }

  async function removeTaskOnly(taskId, labelName) {
    if (!taskId) return;
    state.tasks = state.tasks.filter(t => t.id !== taskId);
    saveCache();
    renderAll();
    showToast(`「${labelName}」はなしのまま買い物から外しました`);

    if (!isLiveMode() || taskId.startsWith('tmp-')) return;
    try {
      await apiPost('deleteTask', { taskId });
    } catch (err) {
      showToast('買い物リストからの削除に失敗: ' + err.message);
    }
  }

  async function markOutOfStockWithAutoTask(ingredientId) {
    const target = state.inventory.find(i => i.id === ingredientId);
    if (!target || !target.inStock) return;

    const prevSnapshot = cloneObj({ inventory: state.inventory, tasks: state.tasks });

    // 1. 即画面反映（楽観的UI更新）
    target.inStock = false;
    target.status = 'なし';
    target.updatedAt = new Date().toISOString();
    const localTaskRes = addTaskLocally(target.name, target);
    saveCache();
    renderAll();

    showToast(
      localTaskRes.added
        ? `「${target.name}」なし → 買い物リストに追加`
        : `「${target.name}」をなしに変更（買い物登録済み）`,
      () => restoreStockAndRemoveTempTask(target.id, localTaskRes.task?.id),
      localTaskRes.added
        ? { label: '買わない', onClick: () => removeTaskOnly(localTaskRes.task?.id, target.name) }
        : null
    );

    // 2. 裏側でGAS同期
    if (!isLiveMode()) return;
    setSyncState('syncing', '');
    try {
      const resp = await apiPost('setStock', {
        ingredientId: target.id,
        status: 'なし',
        addToTask: true
      });
      if (resp.taskResult && resp.taskResult.task && localTaskRes.task) {
        localTaskRes.task.id = resp.taskResult.task.id;
        saveCache();
      }
      setSyncState('idle', '');
    } catch (err) {
      state.inventory = prevSnapshot.inventory;
      state.tasks = prevSnapshot.tasks;
      saveCache();
      renderAll();
      setSyncState('error', '更新失敗: ' + err.message);
      showToast('通信エラーのため元に戻しました');
    }
  }

  async function restoreStockAndRemoveTempTask(ingredientId, taskId) {
    const target = state.inventory.find(i => i.id === ingredientId);
    if (!target) return;
    target.inStock = true;
    target.status = 'あり';
    target.updatedAt = new Date().toISOString();
    if (taskId) {
      state.tasks = state.tasks.filter(t => t.id !== taskId);
    }
    saveCache();
    renderAll();

    if (!isLiveMode()) return;
    try {
      await apiPost('setStock', { ingredientId, status: 'あり', addToTask: false });
      if (taskId && !taskId.startsWith('tmp-')) {
        await apiPost('deleteTask', { taskId });
      }
    } catch (err) {
      showToast('取り消し同期に失敗: ' + err.message);
    }
  }

  function updateBatchStatusUi() {
    const el = document.getElementById('batchStatus');
    if (!el) return;
    const n = pendingStockUpdates.size;
    if (isFlushingBatch) {
      el.textContent = `⏳ まとめて保存中…（${n}件）`;
      el.hidden = false;
    } else if (n > 0) {
      el.textContent = `📝 連続入力をまとめて送信待機中（${n}件）`;
      el.hidden = false;
    } else {
      el.textContent = '';
      el.hidden = true;
    }
  }

  function queueStockUpdate(ingredientId, status) {
    const now = new Date().toISOString();
    pendingStockUpdates.set(ingredientId, { ingredientId, status, updatedAt: now });
    updateBatchStatusUi();
    if (!isLiveMode()) {
      pendingStockUpdates.clear();
      updateBatchStatusUi();
      return;
    }
    clearTimeout(batchTimer);
    batchTimer = setTimeout(flushPendingStockUpdates, 650);
  }

  async function flushPendingStockUpdates() {
    if (isFlushingBatch || pendingStockUpdates.size === 0 || !isLiveMode()) return;
    isFlushingBatch = true;
    const entries = [...pendingStockUpdates.values()];
    updateBatchStatusUi();
    setSyncState('syncing', '');

    try {
      await apiPost('bulkSetStock', {
        items: entries.map(e => ({ ingredientId: e.ingredientId, status: e.status }))
      });
      // 送信完了した同一バージョンだけをキューから削除（送信中の追加タップを残す）
      entries.forEach(e => {
        const cur = pendingStockUpdates.get(e.ingredientId);
        if (cur && cur.updatedAt === e.updatedAt) {
          pendingStockUpdates.delete(e.ingredientId);
        }
      });
      setSyncState('idle', '');
    } catch (err) {
      setSyncState('error', '一括保存エラー: ' + err.message);
      showToast('一部の保存に失敗しました（↻で再試行）: ' + err.message);
    } finally {
      isFlushingBatch = false;
      updateBatchStatusUi();
      if (pendingStockUpdates.size > 0) {
        clearTimeout(batchTimer);
        batchTimer = setTimeout(flushPendingStockUpdates, 800);
      }
    }
  }

  async function toggleStockFromRestock(ingredientId) {
    const target = state.inventory.find(i => i.id === ingredientId);
    if (!target) return;
    const nextIn = !target.inStock;
    target.inStock = nextIn;
    target.status = nextIn ? 'あり' : 'なし';
    target.updatedAt = new Date().toISOString();
    saveCache();
    renderAll();
    // 連続タップ時は 0.65秒後に1回の bulkSetStock にまとめて送信（消失・タイムアウト防止）
    queueStockUpdate(ingredientId, target.status);
  }

  function isSeasoningItem(item) {
    return SEASONING_CATEGORIES.has(item.category);
  }

  function matchesFridgeKindFilter(item) {
    if (fridgeKindFilter === 'food') return !isSeasoningItem(item);
    if (fridgeKindFilter === 'seasoning') return isSeasoningItem(item);
    return true;
  }

  function splitVoiceItems(transcript) {
    const cleaned = String(transcript || '').replace(/[。．！!？?]/g, '').trim();
    if (!cleaned) return [];

    // レシートスキル出力（読点・カンマ・改行・中黒区切り）の場合は「と」で分割しない（「さといも」「とまと」等の誤分割防止）
    const hasDelimiter = /[、,・\/\n\r]/.test(cleaned);
    const parts = hasDelimiter
      ? cleaned.split(/[、,・\/\n\r\u3000]+/)
      : cleaned.split(/[\s\u3000]+|と(?=(?:[^\s]|$))/g);

    return parts
      .map(s => stripTaskActionSuffix(s).trim())
      .filter(Boolean);
  }

  function startVoiceInput(buttonEl, onRecognized) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('このブラウザは音声入力に未対応です（Android Chrome推奨）');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'ja-JP';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    buttonEl.classList.add('listening');
    const origText = buttonEl.textContent;
    if (buttonEl.id === 'fridgeVoiceBtn') {
      buttonEl.textContent = '🎤 聴き取り中…（例：豚こまと卵としょうゆ）';
    }

    const cleanup = () => {
      buttonEl.classList.remove('listening');
      if (buttonEl.id === 'fridgeVoiceBtn') buttonEl.textContent = origText;
    };

    rec.onresult = (e) => {
      const transcript = (e.results && e.results[0] && e.results[0][0] && e.results[0][0].transcript) || '';
      cleanup();
      if (!transcript) {
        showToast('音声を認識できませんでした');
        return;
      }
      onRecognized(transcript);
    };
    rec.onerror = (e) => {
      cleanup();
      showToast('音声入力エラー: ' + (e.error || 'マイク権限を確認してください'));
    };
    rec.onend = cleanup;

    try {
      rec.start();
    } catch (err) {
      cleanup();
      showToast('音声入力を開始できませんでした');
    }
  }

  function guessIngredientCategory(name) {
    const s = String(name || '');
    if (/ソース|たれ|タレ|オイル|油|だし|ダシ|スープ|酢|ポン酢|つゆ|味噌|みそ|しょうゆ|醤油|みりん|酒|砂糖|塩|こしょう|胡椒|粉|マヨ|ケチャップ|ドレッシング|ごま|ゴマ|わさび|からし|七味|スパイス|ハーブ|コンソメ|コチュジャン|豆板醤/.test(s)) {
      return '調味料';
    }
    if (/肉|豚|鶏|牛|ささみ|ひき|挽き|鮭|さけ|サケ|サバ|さば|魚|マグロ|えび|海老|いか|たこ|タコ|貝|あさり|しらす|明太|たらこ|ツナ/.test(s)) {
      return '肉・魚';
    }
    if (/卵|たまご|牛乳|ミルク|チーズ|バター|ヨーグルト|クリーム/.test(s)) {
      return '乳製品・卵';
    }
    if (/豆腐|厚揚げ|油揚げ|納豆|ベーコン|ウインナー|ソーセージ|ハム|ちくわ|かまぼこ|カニカマ|こんにゃく/.test(s)) {
      return '豆腐・加工品';
    }
    if (/米|パン|うどん|そば|パスタ|スパゲッティ|麺|ラーメン|海苔|のり|昆布|わかめ|ひじき|春雨/.test(s)) {
      return '主食・乾物';
    }
    return '野菜・きのこ';
  }

  function handleFridgeVoiceResult(transcript, options = {}) {
    const autoCreateMaster = Boolean(options.autoCreateMaster);
    const parts = splitVoiceItems(transcript);
    const matchedIds = [];
    const matchedNames = [];
    const completedIds = new Set();
    const completedTaskNames = [];
    const unmatched = [];

    parts.forEach(p => {
      const m = matchIngredient(p);
      if (m) {
        if (!matchedIds.includes(m.id)) {
          matchedIds.push(m.id);
          matchedNames.push(m.name);
        }
        // 買い物リスト（未完了タスク）に同じ定番食材があれば自動で完了にする
        const normName = normalizeText(m.name);
        const matchingTask = state.tasks.find(t =>
          !t.completed && (
            t.ingredientId === m.id ||
            normalizeText(stripTaskActionSuffix(t.title)) === normName
          )
        );
        if (matchingTask) {
          completedIds.add(m.id);
          completedTaskNames.push(matchingTask.title);
          completeShoppingTask(matchingTask.id);
        }
      } else if (!unmatched.some(u => normalizeText(u) === normalizeText(p))) {
        unmatched.push(p);
      }
    });

    if (matchedIds.length === 0 && unmatched.length === 0) {
      showToast('食材を読み取れませんでした');
      return;
    }

    if (matchedIds.length > 0) {
      const now = new Date().toISOString();
      matchedIds.forEach(id => {
        const item = state.inventory.find(i => i.id === id);
        if (item) {
          item.inStock = true;
          item.status = 'あり';
          item.updatedAt = now;
          openFridgeCats.add(item.category);
          if (!completedIds.has(id)) {
            queueStockUpdate(item.id, 'あり');
          }
        }
      });
      saveCache();
      renderAll();
    }

    // レシート貼付時は、未登録の食材・調味料も自動でカテゴリ判定してマスタ作成＋「あり」登録
    if (autoCreateMaster && unmatched.length > 0) {
      unmatched.forEach(u => handleAddMasterItem(u, guessIngredientCategory(u)));
      const doneText = completedTaskNames.length > 0 ? `（タスク完了: ${completedTaskNames.join('・')}）` : '';
      showToast(`登録完了: ${matchedNames.concat(unmatched).join('・')}${doneText}`);
      return;
    }

    const doneText = completedTaskNames.length > 0 ? `（タスク完了: ${completedTaskNames.join('・')}）` : '';
    if (matchedIds.length === 0 && unmatched.length > 0) {
      showToast(
        `未登録: 「${unmatched.join('・')}」`,
        null,
        {
          label: 'マスタに追加',
          onClick: () => {
            unmatched.forEach(u => handleAddMasterItem(u, guessIngredientCategory(u)));
          }
        }
      );
    } else if (unmatched.length > 0) {
      showToast(
        `「${matchedNames.join('・')}」をありに登録${doneText}／未登録: ${unmatched.join('・')}`,
        null,
        {
          label: '未登録も追加',
          onClick: () => {
            unmatched.forEach(u => handleAddMasterItem(u, guessIngredientCategory(u)));
          }
        }
      );
    } else {
      showToast(`「${matchedNames.join('・')}」を「あり」に登録${doneText}`);
    }
  }

  async function handleAddMasterItem(name, category) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return;

    const existing = state.inventory.find(i => normalizeText(i.name) === normalizeText(cleanName));
    if (existing) {
      if (!existing.inStock) {
        existing.inStock = true;
        existing.status = 'あり';
        existing.updatedAt = new Date().toISOString();
        openFridgeCats.add(existing.category);
        saveCache();
        renderAll();
        queueStockUpdate(existing.id, 'あり');
      }
      showToast(`「${existing.name}」は登録済みのため「あり」にしました`);
      return;
    }

    const tempId = 'TMP_' + Date.now();
    const now = new Date().toISOString();
    const newItem = {
      id: tempId,
      name: cleanName,
      category,
      aliases: [],
      isPerishable: !SEASONING_CATEGORIES.has(category) && category !== '主食・乾物',
      status: 'あり',
      inStock: true,
      updatedAt: now
    };
    state.inventory.push(newItem);
    openFridgeCats.add(category);
    openRestockCats.add(category);
    saveCache();
    renderAll();
    showToast(`「${cleanName}」を定番マスタに追加して「あり」にしました`);

    if (!isLiveMode()) return;
    try {
      const resp = await apiPost('addMasterItem', { name: cleanName, category, inStock: true });
      if (resp.result && resp.result.item) {
        const idx = state.inventory.findIndex(i => i.id === tempId);
        if (idx !== -1) {
          state.inventory[idx] = {
            ...newItem,
            ...resp.result.item,
            inStock: true,
            status: 'あり'
          };
          saveCache();
          renderAll();
        }
      }
    } catch (err) {
      showToast('マスタ保存に失敗（GASを最新版に更新してください）: ' + err.message);
    }
  }

  async function quickAddMissingToShopping(ingredientName) {
    const matched = matchIngredient(ingredientName);
    const prevTasks = cloneObj(state.tasks);
    const res = addTaskLocally(ingredientName, matched);
    saveCache();
    renderAll();

    if (res.duplicate) {
      showToast(`「${matched ? matched.name : ingredientName}」はすでに買い物リストにあります`);
      return;
    }
    showToast(`「${matched ? matched.name : ingredientName}」を買い物リストに追加`);

    if (!isLiveMode()) return;
    try {
      const resp = await apiPost('addTask', {
        title: matched ? matched.name : ingredientName,
        notes: 'レシピ不足食材から追加'
      });
      if (resp.result && resp.result.task && res.task) {
        res.task.id = resp.result.task.id;
        saveCache();
      }
    } catch (err) {
      state.tasks = prevTasks;
      saveCache();
      renderAll();
      showToast('追加失敗: ' + err.message);
    }
  }

  async function completeShoppingTask(taskId) {
    const task = state.tasks.find(t => t.id === taskId);
    if (!task) return;

    const prevSnapshot = cloneObj({ inventory: state.inventory, tasks: state.tasks });
    task.completed = true;
    task.completedAt = new Date().toISOString();

    let matchedItem = null;
    if (task.ingredientId) {
      matchedItem = state.inventory.find(i => i.id === task.ingredientId);
    } else {
      matchedItem = matchIngredient(task.title);
    }
    if (matchedItem) {
      matchedItem.inStock = true;
      matchedItem.status = 'あり';
      matchedItem.updatedAt = task.completedAt;
    }

    saveCache();
    renderAll();
    showToast(
      matchedItem
        ? `「${task.title}」完了 → 冷蔵庫を「あり」にしました`
        : `「${task.title}」を完了にしました`,
      () => reopenShoppingTask(task.id)
    );

    if (!isLiveMode() || taskId.startsWith('tmp-')) return;
    try {
      await apiPost('completeTask', { taskId: task.id, title: task.title });
    } catch (err) {
      state.inventory = prevSnapshot.inventory;
      state.tasks = prevSnapshot.tasks;
      saveCache();
      renderAll();
      showToast('完了同期に失敗したため戻しました');
    }
  }

  async function reopenShoppingTask(taskId) {
    const task = state.tasks.find(t => t.id === taskId);
    if (!task) return;
    task.completed = false;
    task.completedAt = '';
    saveCache();
    renderAll();

    if (!isLiveMode() || taskId.startsWith('tmp-')) return;
    try {
      await apiPost('reopenTask', { taskId: task.id });
    } catch (err) {
      showToast('復元に失敗しました: ' + err.message);
    }
  }

  async function submitRecipeCooked(recipe, usedIds, addToTask = true) {
    if (usedIds.length === 0) {
      closeRecipeSheet();
      showToast(`「${recipe.title}」お疲れさま！在庫変更なし`);
      return;
    }

    const prevSnapshot = cloneObj({ inventory: state.inventory, tasks: state.tasks });
    const now = new Date().toISOString();
    usedIds.forEach(id => {
      const item = state.inventory.find(i => i.id === id);
      if (item) {
        item.inStock = false;
        item.status = 'なし';
        item.updatedAt = now;
        if (addToTask) addTaskLocally(item.name, item);
      }
    });
    saveCache();
    closeRecipeSheet();
    renderAll();
    showToast(
      addToTask
        ? `${usedIds.length}品を「なし」＆「〇〇買う」に追加しました`
        : `${usedIds.length}品を「なし」にしました（買い物は追加なし）`
    );

    if (!isLiveMode()) return;
    try {
      await apiPost('recipeDone', {
        usedIds,
        recipeTitle: recipe.title,
        addToTask
      });
    } catch (err) {
      state.inventory = prevSnapshot.inventory;
      state.tasks = prevSnapshot.tasks;
      saveCache();
      renderAll();
      showToast('更新に失敗しました: ' + err.message);
    }
  }

  // ============================================================
  // レシピ照合ロジック
  // ============================================================
  function evaluateRecipe(recipe) {
    const rawIngs = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
    const matched = [];
    const seenIds = new Set();

    rawIngs.forEach(ing => {
      const name = typeof ing === 'string' ? ing : (ing && ing.name) || '';
      const m = matchIngredient(name);
      if (m && !seenIds.has(m.id)) {
        seenIds.add(m.id);
        matched.push(m);
      }
    });

    // 判定（「今すぐ作れる／あと1品」）はメイン食材のみで行い、調味料は不足カウントから除外する
    const requiredFood = matched.filter(m => !isSeasoningItem(m));
    const missing = requiredFood.filter(m => !m.inStock);
    let bucket = 'other';
    if (requiredFood.length > 0 && missing.length === 0) {
      bucket = 'ready';
    } else if (missing.length === 1) {
      bucket = 'almost';
    }

    return { recipe, matched, missing, bucket };
  }

  // ============================================================
  // 描画
  // ============================================================
  function renderAll() {
    updateModeBadge();
    renderNavCounts();
    renderRecipesTab();
    renderCatalogTab();
    renderFridgeTab();
    renderShoppingTab();
  }

  function renderNavCounts() {
    const inStockCount = state.inventory.filter(i => i.inStock).length;
    const activeTaskCount = state.tasks.filter(t => !t.completed).length;
    const catalogCount = state.recipes.length;
    const readyCount = state.recipes.map(evaluateRecipe).filter(e => e.bucket === 'ready').length;

    const cBadge = document.getElementById('navCatalogCount');
    if (cBadge) {
      cBadge.textContent = String(catalogCount);
      cBadge.hidden = catalogCount === 0;
    }

    const rBadge = document.getElementById('navReadyCount');
    if (rBadge) {
      rBadge.textContent = String(readyCount);
      rBadge.hidden = readyCount === 0;
    }

    const fBadge = document.getElementById('navFridgeCount');
    if (fBadge) {
      fBadge.textContent = String(inStockCount);
      fBadge.hidden = inStockCount === 0;
    }

    const readyFridgeBadge = document.getElementById('readyFridgeBadge');
    if (readyFridgeBadge) readyFridgeBadge.textContent = String(inStockCount);

    const sBadge = document.getElementById('navShoppingCount');
    if (sBadge) {
      sBadge.textContent = String(activeTaskCount);
      sBadge.hidden = activeTaskCount === 0;
    }

    const segIn = document.getElementById('segInStockCount');
    if (segIn) segIn.textContent = String(inStockCount);
    const segAll = document.getElementById('segAllCount');
    if (segAll) segAll.textContent = String(state.inventory.length);
  }

  function createRecipeGridCardElement(entry) {
    const { recipe, missing, bucket } = entry;
    const kind = bucket === 'ready' ? 'ready' : bucket === 'almost' ? 'almost' : 'other';
    const tagText = bucket === 'ready' ? '作れる' : bucket === 'almost' ? 'あと1品' : (missing.length > 0 ? `食材不足${missing.length}` : '');
    const stars = recipe.rating ? '★'.repeat(Math.min(5, Number(recipe.rating))) : '';
    const info = resolveRecipePhotoInfo(recipe);
    const emoji = escapeHtml(recipe.emoji || '🍳');

    const imgHtml = info.src
      ? `<img src="${escapeHtml(info.src)}" alt="${escapeHtml(recipe.title)}" loading="lazy" />`
      : info.gasFileId
        ? `<img data-gas-photo-id="${escapeHtml(info.gasFileId)}" data-emoji="${emoji}" alt="${escapeHtml(recipe.title)}" style="display:none;" /><span class="photo-fallback">${emoji}</span>`
        : `<span>${emoji}</span>`;

    const card = document.createElement('article');
    card.className = 'recipe-grid-card';
    card.addEventListener('click', () => openRecipeSheet(recipe));
    card.innerHTML = `
      <div class="grid-photo-wrap">
        ${imgHtml}
        ${tagText ? `<span class="grid-badge-overlay ${kind}">${tagText}</span>` : ''}
        ${recipe.isFavorite ? '<span class="grid-fav-overlay" aria-label="お気に入り">❤️</span>' : ''}
      </div>
      <div class="grid-card-body">
        <h4 class="grid-card-title">${escapeHtml(recipe.title)}</h4>
        <div class="grid-card-sub">
          <span>${escapeHtml(recipe.cookTime || recipe.category || '')}</span>
          ${stars ? `<span class="recipe-stars">${stars}</span>` : ''}
        </div>
      </div>
    `;
    return card;
  }

  function createRecipeCardElement(entry, activeTaskNorms) {
    const { recipe, missing, bucket } = entry;
    const kind = bucket === 'ready' ? 'ready' : bucket === 'almost' ? 'almost' : 'other';
    const tagText = bucket === 'ready' ? '今すぐ作れる' : bucket === 'almost' ? 'あと1品' : `食材不足${missing.length}品`;
    const metaParts = [recipe.category, recipe.cookTime, recipe.servings].filter(Boolean);
    const stars = recipe.rating ? '★'.repeat(Math.min(5, Number(recipe.rating))) : '';
    const fav = recipe.isFavorite ? ' ❤️' : '';

    const card = document.createElement('article');
    card.className = 'recipe-card';
    card.addEventListener('click', () => openRecipeSheet(recipe));
    card.innerHTML = `
      <div class="recipe-card-inner">
        ${renderPhotoBoxHtml(recipe, 'recipe-thumb')}
        <div class="recipe-card-main">
          <div class="recipe-card-top">
            <h4 class="recipe-card-title">${escapeHtml(recipe.title)}${fav}</h4>
            <span class="status-tag ${kind}">${tagText}</span>
          </div>
          <div class="recipe-meta">${escapeHtml(metaParts.join(' ・ '))}</div>
          ${stars ? `<div class="recipe-stars">${stars}</div>` : ''}
        </div>
      </div>
    `;

    if (missing.length > 0) {
      const badgesWrap = document.createElement('div');
      badgesWrap.className = 'missing-badges';
      missing.forEach(m => {
        const isAdded = activeTaskNorms.has(m.id) || activeTaskNorms.has(normalizeText(m.name));
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'missing-badge' + (isAdded ? ' added' : '');
        btn.textContent = isAdded ? `✓ ${m.name}` : `＋ ${m.name}`;
        btn.title = '1タップで買い物リストに追加';
        btn.addEventListener('click', ev => {
          ev.stopPropagation();
          quickAddMissingToShopping(m.name);
        });
        badgesWrap.appendChild(btn);
      });
      card.appendChild(badgesWrap);
    }
    return card;
  }

  function getActiveTaskNorms() {
    return new Set(
      state.tasks.filter(t => !t.completed).map(t => t.ingredientId || normalizeText(t.title))
    );
  }

  function renderRecipesTab() {
    const catBar = document.getElementById('readyCategoryBar');
    const searchEl = document.getElementById('readySearchInput');
    const q = normalizeText(searchEl ? searchEl.value : '');

    const categories = ['すべて', '主菜', '副菜', '汁物', 'ご飯・麺', 'スイーツ'];
    const extras = [...new Set(state.recipes.map(r => r.category).filter(c => c && !categories.includes(c)))];
    const allCats = categories.concat(extras);
    if (!allCats.includes(readyCategory)) readyCategory = 'すべて';

    if (catBar) {
      catBar.innerHTML = '';
      allCats.forEach(cat => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cat-filter-chip' + (cat === readyCategory ? ' active' : '');
        btn.textContent = cat;
        btn.addEventListener('click', () => {
          readyCategory = cat;
          renderRecipesTab();
        });
        catBar.appendChild(btn);
      });
    }

    const filteredRecipes = state.recipes.filter(r => {
      if (readyCategory !== 'すべて' && r.category !== readyCategory) return false;
      if (!q) return true;
      const inTitle = normalizeText(r.title).includes(q);
      const inTags = (r.tags || []).some(t => normalizeText(t).includes(q));
      const inIng = (r.ingredients || []).some(ing => {
        const name = typeof ing === 'string' ? ing : (ing && ing.name) || '';
        return normalizeText(name).includes(q);
      });
      return inTitle || inTags || inIng;
    });

    const evaluated = filteredRecipes.map(evaluateRecipe);
    const ready = evaluated.filter(e => e.bucket === 'ready');
    const almost = evaluated.filter(e => e.bucket === 'almost');

    const summaryEl = document.getElementById('recipeSummary');
    summaryEl.innerHTML = `
      <span class="summary-pill ready">今すぐ作れる ${ready.length}</span>
      <span class="summary-pill almost">あと1品 ${almost.length}</span>
      <span class="summary-pill">対象 ${evaluated.length}品</span>
    `;

    const container = document.getElementById('recipeListContainer');
    container.innerHTML = '';

    if (state.recipes.length === 0) {
      container.innerHTML = `<div class="empty-state">レシピが見つかりません。⚙設定からGAS URLを連携してください。</div>`;
      return;
    }

    const activeTaskNorms = getActiveTaskNorms();
    const renderGroup = (title, list) => {
      if (list.length === 0) return;
      const heading = document.createElement('h3');
      heading.className = 'recipe-section-title';
      heading.textContent = `${title}（${list.length}）`;
      container.appendChild(heading);
      list.forEach(entry => container.appendChild(createRecipeCardElement(entry, activeTaskNorms)));
    };

    renderGroup('✅ 今すぐ作れるレシピ', ready);
    renderGroup('🛒 あと1品で買えるレシピ', almost);

    if (ready.length === 0 && almost.length === 0) {
      container.innerHTML = `<div class="empty-state">${(q || readyCategory !== 'すべて') ? '絞り込み条件に一致する作れるレシピはありません。' : '今すぐ作れる・あと1品のレシピはまだありません。'}<br>下の「レシピ一覧をすべて見る」から全レシピを確認できます。</div>`;
    }
    setTimeout(hydrateVisiblePhotos, 50);
  }

  function renderCatalogTab() {
    const catBar = document.getElementById('catalogCategoryBar');
    const container = document.getElementById('catalogListContainer');
    const metaEl = document.getElementById('catalogMeta');
    if (!catBar || !container || !metaEl) return;

    const categories = ['すべて', '主菜', '副菜', '汁物', 'ご飯・麺', 'スイーツ'];
    const extras = [...new Set(state.recipes.map(r => r.category).filter(c => c && !categories.includes(c)))];
    const allCats = categories.concat(extras);
    if (!allCats.includes(catalogCategory)) catalogCategory = 'すべて';

    catBar.innerHTML = '';
    allCats.forEach(cat => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cat-filter-chip' + (cat === catalogCategory ? ' active' : '');
      btn.textContent = cat;
      btn.addEventListener('click', () => {
        catalogCategory = cat;
        renderCatalogTab();
      });
      catBar.appendChild(btn);
    });

    const q = normalizeText((document.getElementById('catalogSearchInput') || {}).value || '');
    const filtered = state.recipes.filter(r => {
      if (catalogCategory !== 'すべて' && r.category !== catalogCategory) return false;
      if (!q) return true;
      const inTitle = normalizeText(r.title).includes(q);
      const inTags = (r.tags || []).some(t => normalizeText(t).includes(q));
      const inIng = (r.ingredients || []).some(ing => {
        const name = typeof ing === 'string' ? ing : (ing && ing.name) || '';
        return normalizeText(name).includes(q);
      });
      return inTitle || inTags || inIng;
    });

    metaEl.textContent = `表示中: ${filtered.length} / ${state.recipes.length}件（カテゴリ: ${catalogCategory}）`;
    container.innerHTML = '';

    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state">条件に一致するレシピはありません。</div>`;
      return;
    }

    filtered
      .map(evaluateRecipe)
      .forEach(entry => container.appendChild(createRecipeGridCardElement(entry)));
    setTimeout(hydrateVisiblePhotos, 50);
  }

  function renderFridgeTab() {
    document.querySelectorAll('#fridgeTypeFilter .kind-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.kind === fridgeKindFilter);
    });

    const searchEl = document.getElementById('fridgeSearchInput');
    const q = normalizeText(searchEl ? searchEl.value : '');
    renderFridgeInStockList(q);

    // 設定シート内の全品目編集リストも常に最新化
    if (!document.getElementById('settingsBackdrop').hidden) {
      renderRestockGrid();
    }
  }

  function renderFridgeInStockList(q) {
    const container = document.getElementById('fridgeChipsContainer');
    container.innerHTML = '';

    const inStockItems = state.inventory.filter(i => {
      if (!i.inStock || !matchesFridgeKindFilter(i)) return false;
      if (!q) return true;
      return normalizeText(i.name).includes(q) || (i.aliases || []).some(a => normalizeText(a).includes(q));
    });

    if (inStockItems.length === 0) {
      const kindLabel = fridgeKindFilter === 'food' ? '食材' : fridgeKindFilter === 'seasoning' ? '調味料' : '定番食材・調味料';
      container.innerHTML = `<div class="empty-state">${q ? '検索条件に一致する「あり」食材はありません。' : `「あり」の${kindLabel}がありません。`}<br>上の「追加・編集」または「🎤 音声登録」から追加できます。</div>`;
      return;
    }

    const grouped = new Map();
    inStockItems.forEach(item => {
      if (!grouped.has(item.category)) grouped.set(item.category, []);
      grouped.get(item.category).push(item);
    });

    const cats = CATEGORY_ORDER.filter(c => grouped.has(c))
      .concat([...grouped.keys()].filter(c => !CATEGORY_ORDER.includes(c)));

    cats.forEach(cat => {
      const items = grouped.get(cat);
      const acc = document.createElement('details');
      acc.className = 'fridge-accordion';
      acc.open = Boolean(q) || openFridgeCats.has(cat);
      acc.addEventListener('toggle', () => {
        if (!q) {
          if (acc.open) openFridgeCats.add(cat);
          else openFridgeCats.delete(cat);
        }
      });

      const icon = CATEGORY_ICONS[cat] || '📦';
      const summary = document.createElement('summary');
      summary.innerHTML = `
        <span class="acc-title-left"><span>${icon}</span><span>${escapeHtml(cat)}</span></span>
        <span class="acc-meta"><span class="acc-pill">${items.length}品</span><span class="acc-arrow">▾</span></span>
      `;
      acc.appendChild(summary);

      const grid = document.createElement('div');
      grid.className = 'chip-grid';
      items.forEach(item => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'fridge-chip';
        chip.innerHTML = `<span>${escapeHtml(item.name)}</span><span class="chip-x">✕</span>`;
        chip.addEventListener('click', () => markOutOfStockWithAutoTask(item.id));
        grid.appendChild(chip);
      });
      acc.appendChild(grid);
      container.appendChild(acc);
    });
  }

  function renderRestockGrid() {
    const container = document.getElementById('restockGrid');
    if (!container) return;
    container.innerHTML = '';

    document.querySelectorAll('#settingsFridgeTypeFilter .kind-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.kind === settingsFridgeKindFilter);
    });

    const searchEl = document.getElementById('settingsFridgeSearchInput');
    const q = normalizeText(searchEl ? searchEl.value : '');

    const filtered = state.inventory.filter(i => {
      if (settingsFridgeKindFilter === 'food' && isSeasoningItem(i)) return false;
      if (settingsFridgeKindFilter === 'seasoning' && !isSeasoningItem(i)) return false;
      if (!q) return true;
      return normalizeText(i.name).includes(q) || (i.aliases || []).some(a => normalizeText(a).includes(q));
    });

    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state" style="padding:16px;">該当なし。下のフォームから新規追加できます。</div>`;
      return;
    }

    const grouped = new Map();
    filtered.forEach(item => {
      if (!grouped.has(item.category)) grouped.set(item.category, []);
      grouped.get(item.category).push(item);
    });

    const cats = CATEGORY_ORDER.filter(c => grouped.has(c))
      .concat([...grouped.keys()].filter(c => !CATEGORY_ORDER.includes(c)));

    cats.forEach(cat => {
      const items = grouped.get(cat);
      const inCount = items.filter(i => i.inStock).length;
      const acc = document.createElement('details');
      acc.className = 'fridge-accordion';
      acc.open = Boolean(q) || openRestockCats.has(cat);
      acc.addEventListener('toggle', () => {
        if (!q) {
          if (acc.open) openRestockCats.add(cat);
          else openRestockCats.delete(cat);
        }
      });

      const icon = CATEGORY_ICONS[cat] || '📦';
      const summary = document.createElement('summary');
      summary.innerHTML = `
        <span class="acc-title-left"><span>${icon}</span><span>${escapeHtml(cat)}</span></span>
        <span class="acc-meta"><span class="acc-pill ${inCount === 0 ? 'muted' : ''}">あり ${inCount}/${items.length}</span><span class="acc-arrow">▾</span></span>
      `;
      acc.appendChild(summary);

      const grid = document.createElement('div');
      grid.className = 'restock-grid';
      items.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'restock-chip' + (item.inStock ? ' in-stock' : '');
        btn.textContent = (item.inStock ? '✓ ' : '＋ ') + item.name;
        btn.addEventListener('click', () => toggleStockFromRestock(item.id));
        grid.appendChild(btn);
      });
      acc.appendChild(grid);
      container.appendChild(acc);
    });
  }

  function renderShoppingTab() {
    const active = state.tasks.filter(t => !t.completed);
    const completed = state.tasks.filter(t => t.completed);

    document.getElementById('taskListMeta').textContent =
      `同期リスト: ${state.taskListTitle || '買い物リスト'}（未完了 ${active.length}件）`;

    const activeEl = document.getElementById('activeTaskList');
    activeEl.innerHTML = '';
    if (active.length === 0) {
      activeEl.innerHTML = `<li class="empty-state">買うものはありません 🎉</li>`;
    } else {
      active.forEach(t => activeEl.appendChild(createTaskRow(t, false)));
    }

    document.getElementById('completedSummary').textContent = `完了済み（${completed.length}）`;
    const completedEl = document.getElementById('completedTaskList');
    completedEl.innerHTML = '';
    completed.forEach(t => completedEl.appendChild(createTaskRow(t, true)));
  }

  function createTaskRow(task, isCompleted) {
    const li = document.createElement('li');
    li.className = 'task-item';

    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'task-check';
    check.textContent = isCompleted ? '✓' : '';
    check.setAttribute('aria-label', isCompleted ? '未完了に戻す' : '完了にする');
    check.addEventListener('click', () => {
      if (isCompleted) reopenShoppingTask(task.id);
      else completeShoppingTask(task.id);
    });

    const body = document.createElement('div');
    body.className = 'task-body';
    body.innerHTML = `
      <div class="task-title">${escapeHtml(task.title)}</div>
      ${task.notes ? `<div class="task-sub">${escapeHtml(task.notes)}</div>` : ''}
    `;

    li.appendChild(check);
    li.appendChild(body);

    if (task.ingredientId) {
      const tag = document.createElement('span');
      tag.className = 'task-tag';
      tag.textContent = '定番';
      li.appendChild(tag);
    }
    return li;
  }

  // ============================================================
  // ボトムシート（レシピ詳細・設定・AIアレンジ）
  // ============================================================
  function openRecipeSheet(recipe) {
    activeRecipeId = recipe.id;
    const { matched } = evaluateRecipe(recipe);
    document.getElementById('sheetRecipeTitle').textContent = `${recipe.emoji || '🍳'} ${recipe.title}`;

    const body = document.getElementById('sheetRecipeBody');
    const footer = document.getElementById('sheetRecipeFooter');

    const ingListHtml = (recipe.ingredients || []).map((ing, idx) => {
      const name = typeof ing === 'string' ? ing : (ing && ing.name) || '';
      const amount = typeof ing === 'string' ? '' : (ing && ing.amount) || '';
      const m = matchIngredient(name);
      const isSeason = m && isSeasoningItem(m);
      const statusHtml = m
        ? m.inStock
          ? `<span class="ing-status in">あり</span>`
          : isSeason
            ? `<button type="button" class="ing-status season-out" data-add-ing="${escapeHtml(m.name)}" title="調味料（不足カウント対象外）">調味＋</button>`
            : `<button type="button" class="ing-status out" data-add-ing="${escapeHtml(m.name)}">＋買う</button>`
        : '';
      return `
        <div class="cook-ing-row" data-ing-idx="${idx}">
          <div class="cook-ing-left">
            <span class="cook-ing-dot">✓</span>
            <span>${escapeHtml(name)}</span>
          </div>
          <div class="cook-ing-right">
            <span class="ing-amount">${escapeHtml(amount)}</span>
            ${statusHtml}
          </div>
        </div>
      `;
    }).join('');

    const stepsHtml = (recipe.steps || []).length > 0
      ? `<h3 class="recipe-section-title">👩‍🍳 作り方（タップで進行チェック）</h3>
         <div class="cook-steps-list">
           ${recipe.steps.map((s, idx) => `
             <div class="cook-step-card" data-step-idx="${idx}">
               <span class="cook-step-num">${idx + 1}</span>
               <div>${escapeHtml(s)}</div>
             </div>
           `).join('')}
         </div>`
      : '';

    const stars = recipe.rating ? '★'.repeat(Math.min(5, Number(recipe.rating))) : '';
    const fav = recipe.isFavorite ? ' ❤️ お気に入り' : '';
    const memoHtml = recipe.memo
      ? `<div class="recipe-memo-box">📝 ${escapeHtml(recipe.memo)}</div>`
      : '';

    body.innerHTML = `
      ${renderPhotoBoxHtml(recipe, 'recipe-hero')}
      <div class="recipe-meta" style="margin-bottom:4px">${escapeHtml([recipe.category, recipe.cookTime, recipe.servings].filter(Boolean).join(' ・ '))}${fav}</div>
      ${stars ? `<div class="recipe-stars" style="font-size:0.92rem;margin-bottom:8px;">${stars}</div>` : ''}
      ${memoHtml}
      <h3 class="recipe-section-title" style="margin-top:8px;">🧺 材料（タップで準備チェック）</h3>
      <div class="cook-ing-list">${ingListHtml}</div>
      ${stepsHtml}
    `;

    // 材料行タップで準備チェック／なしボタンは買い物リストへ即追加
    body.querySelectorAll('.cook-ing-row').forEach(row => {
      row.addEventListener('click', ev => {
        const addBtn = ev.target.closest('[data-add-ing]');
        if (addBtn) {
          ev.stopPropagation();
          quickAddMissingToShopping(addBtn.getAttribute('data-add-ing'));
          addBtn.textContent = '✓追加済';
          addBtn.className = 'ing-status in';
          return;
        }
        row.classList.toggle('checked');
      });
    });

    // 手順カードタップで完了チェック
    body.querySelectorAll('.cook-step-card').forEach(card => {
      card.addEventListener('click', () => card.classList.toggle('done'));
    });

    // 下部固定フッターに「作った」ボタンを配置
    footer.innerHTML = `
      <button type="button" class="btn-primary full" id="showCookedCheckBtn">🍳 作った（使い切った食材を更新）</button>
      <div id="cookedCheckContainer" hidden></div>
    `;

    document.getElementById('showCookedCheckBtn').addEventListener('click', () => {
      const wrap = document.getElementById('cookedCheckContainer');
      const btn = document.getElementById('showCookedCheckBtn');
      if (!wrap.hidden) {
        wrap.hidden = true;
        btn.textContent = '🍳 作った（使い切った食材を更新）';
        return;
      }
      wrap.hidden = false;
      btn.textContent = '▲ 使い切りチェックを閉じる';
      const inStockMatched = matched.filter(m => m.inStock);
      if (inStockMatched.length === 0) {
        wrap.innerHTML = `
          <div class="cooked-box">
            <div style="font-size:0.84rem;font-weight:700;">「あり」の定番食材は該当ありません。</div>
          </div>
        `;
        return;
      }
      wrap.innerHTML = `
        <div class="cooked-box">
          <div style="font-size:0.82rem;font-weight:800;">使い切った食材にチェック（→「なし」に更新）</div>
          <div class="cooked-check-list">
            ${inStockMatched.map(m => `
              <label class="cooked-check-item">
                <input type="checkbox" value="${escapeHtml(m.id)}" />
                <span>${escapeHtml(m.name)}</span>
              </label>
            `).join('')}
          </div>
          <label class="cooked-check-item" style="margin:4px 0 10px;padding-top:8px;border-top:1px dashed #fdba74;font-size:0.8rem;color:#9a3412;display:flex;">
            <input type="checkbox" id="cookedAddToTaskChk" checked />
            <span>🛒 買い物リストにも追加する</span>
          </label>
          <button type="button" class="btn-primary full" id="submitCookedBtn">チェックした食材を更新</button>
        </div>
      `;
      document.getElementById('submitCookedBtn').addEventListener('click', () => {
        const usedIds = [...wrap.querySelectorAll('.cooked-check-list input[type="checkbox"]:checked')].map(el => el.value);
        const addChk = document.getElementById('cookedAddToTaskChk');
        const addToTask = addChk ? addChk.checked : true;
        submitRecipeCooked(recipe, usedIds, addToTask);
      });
    });

    setTimeout(hydrateVisiblePhotos, 30);
    document.getElementById('recipeSheetBackdrop').hidden = false;
    pushModalHistory('recipe');
  }

  function closeAllModalsInternal() {
    document.getElementById('recipeSheetBackdrop').hidden = true;
    document.getElementById('settingsBackdrop').hidden = true;
    document.getElementById('aiSheetBackdrop').hidden = true;
    const reg = document.getElementById('registerSheetBackdrop');
    if (reg) reg.hidden = true;
    activeRecipeId = null;
  }

  function hasOpenModal() {
    return !document.getElementById('recipeSheetBackdrop').hidden ||
      !document.getElementById('settingsBackdrop').hidden ||
      !document.getElementById('aiSheetBackdrop').hidden ||
      !(document.getElementById('registerSheetBackdrop') || { hidden: true }).hidden;
  }

  function pushModalHistory(modalName) {
    try {
      history.pushState({ tab: currentTab, modal: modalName }, '');
    } catch {
      // ignore
    }
  }

  function closeModalWithHistory(backdropId) {
    const el = document.getElementById(backdropId);
    if (!el || el.hidden) return;
    el.hidden = true;
    if (backdropId === 'recipeSheetBackdrop') activeRecipeId = null;
    if (history.state && history.state.modal) {
      try { history.back(); } catch {}
    }
  }

  function closeRecipeSheet() {
    closeModalWithHistory('recipeSheetBackdrop');
  }

  async function handleNaturalVoiceInput(transcript) {
    // AI有効時は自然文コマンド（購入＋消費＋買い物追加を同時処理）をGAS経由で実行
    if (isLiveMode() && state.aiUsage && state.aiUsage.enabled && state.aiUsage.remaining > 0) {
      setSyncState('syncing', '音声をAI解析中…');
      showToast(`「${transcript}」を解析しています…`);
      try {
        const resp = await apiPost('voiceCommand', { transcript });
        if (resp.aiUsage) state.aiUsage = resp.aiUsage;
        if (Array.isArray(resp.inventory)) state.inventory = resp.inventory;
        if (resp.tasks && Array.isArray(resp.tasks.items)) state.tasks = resp.tasks.items;
        saveCache();
        renderAll();
        setSyncState('idle', '');

        const msgs = [];
        if (resp.purchasedNames && resp.purchasedNames.length) msgs.push(`あり: ${resp.purchasedNames.join('・')}`);
        if (resp.consumedNames && resp.consumedNames.length) msgs.push(`なし: ${resp.consumedNames.join('・')}`);
        if (resp.completedTasks && resp.completedTasks.length) msgs.push(`完了: ${resp.completedTasks.join('・')}`);
        if (resp.addedTasks && resp.addedTasks.length) msgs.push(`買物追加: ${resp.addedTasks.join('・')}`);
        showToast(msgs.length ? msgs.join(' ／ ') : '音声を処理しました');
        return;
      } catch (err) {
        setSyncState('idle', '');
        // 上限超過や未対応時はローカル音声登録にフォールバック
      }
    }
    handleFridgeVoiceResult(transcript, { autoCreateMaster: false });
  }

  function openSettingsSheet() {
    document.getElementById('settingApiUrl').value = settings.apiUrl;
    document.getElementById('settingPasscode').value = settings.passcode;
    const skillEl = document.getElementById('geminiSkillPromptText');
    if (skillEl) skillEl.value = GEMINI_ARRANGE_SKILL_PROMPT;
    const recSkillEl = document.getElementById('receiptSkillPromptText');
    if (recSkillEl) recSkillEl.value = GEMINI_RECEIPT_SKILL_PROMPT;
    const usageEl = document.getElementById('aiUsageStatusText');
    if (usageEl) {
      const u = state.aiUsage;
      usageEl.textContent = u
        ? (u.enabled ? `本日のAI利用: ${u.used} / ${u.limit}回（2人共有・0時リセット）` : '本日のAI利用: GEMINI_API_KEY 未設定')
        : '本日のAI利用: 同期後に表示（上限70回/日）';
    }
    renderRestockGrid();
    document.getElementById('settingsBackdrop').hidden = false;
    pushModalHistory('settings');
  }

  function closeSettingsSheet() {
    closeModalWithHistory('settingsBackdrop');
  }

  function buildArrangePromptText(includeSeasonings, extraHint) {
    const targetItems = state.inventory.filter(i => i.inStock && (includeSeasonings || !isSeasoningItem(i)));
    const names = targetItems.map(i => i.name);
    if (names.length === 0) {
      return '冷蔵庫に「あり」の食材がまだ登録されていません。まずは冷蔵庫タブから食材を追加してください。';
    }
    return [
      `いま冷蔵庫にある食材（${names.join('、')}）だけを使って、買い足し不要ですぐ作れるレシピを3案提案してください。`,
      extraHint ? `希望・条件：${extraHint}` : '※15〜20分で作れる平日向けの時短メニューを優先してください。'
    ].join('\n');
  }

  function openAiArrangeSheet() {
    const foodCount = state.inventory.filter(i => i.inStock && !isSeasoningItem(i)).length;
    const allCount = state.inventory.filter(i => i.inStock).length;

    const bodyEl = document.getElementById('aiSheetBody');
    const aiEnabled = isLiveMode() && (!state.aiUsage || state.aiUsage.enabled !== false);
    bodyEl.innerHTML = `
      <p class="field-help" style="margin-bottom:8px;">
        いま冷蔵庫「あり」の食材（食材 <strong>${foodCount}品</strong> / 調味料込み <strong>${allCount}品</strong>）× 既存レシピ集の好みから、<strong>今晩のおすすめ3案（代用食材アイデア付き）</strong>を提案します。
      </p>
      <label class="field-label" style="margin-bottom:8px;">
        ひとこと希望（任意）
        <input type="text" id="aiHintInput" class="text-input" placeholder="例：さっぱり系、15分以内、子ども向け" />
      </label>
      ${aiEnabled && allCount > 0
        ? `<button type="button" class="btn-primary full" id="runTonightAiBtn" style="margin-bottom:10px;">✨ AIで今晩のおすすめ3案を即生成</button>`
        : ''}
      <div id="aiTonightResults"></div>
      <details style="margin-top:10px;border-top:1px dashed var(--border);padding-top:10px;">
        <summary style="font-size:0.8rem;font-weight:700;color:var(--text-muted);cursor:pointer;">📋 プロンプトをコピーして普段のGeminiアプリで開く（\$0）</summary>
        <label class="cooked-check-item" style="margin:8px 0;font-size:0.8rem;">
          <input type="checkbox" id="aiIncludeSeasoningsChk" />
          <span>調味料もプロンプトに含める</span>
        </label>
        <textarea class="ai-prompt-box" id="aiPromptText"></textarea>
        <div class="settings-actions">
          <button type="button" class="btn-secondary full" id="copyAndOpenGeminiBtn">📋 コピーしてGeminiを開く</button>
          <button type="button" class="btn-secondary full" id="copyAiPromptBtn">プロンプトだけコピー</button>
        </div>
      </details>
    `;

    const incChk = document.getElementById('aiIncludeSeasoningsChk');
    const hintInput = document.getElementById('aiHintInput');
    const promptTa = document.getElementById('aiPromptText');

    const refreshPrompt = () => {
      promptTa.value = buildArrangePromptText(incChk.checked, hintInput.value.trim());
    };
    refreshPrompt();
    incChk.addEventListener('change', refreshPrompt);
    hintInput.addEventListener('input', refreshPrompt);

    const runBtn = document.getElementById('runTonightAiBtn');
    if (runBtn) {
      runBtn.addEventListener('click', async () => {
        runBtn.disabled = true;
        runBtn.textContent = '✨ レシピ集と在庫から提案中…';
        const resEl = document.getElementById('aiTonightResults');
        resEl.innerHTML = '';
        try {
          const resp = await apiPost('suggestTonight', { hint: hintInput.value.trim() });
          if (resp.aiUsage) state.aiUsage = resp.aiUsage;
          const list = (resp.result && resp.result.suggestions) || [];
          if (list.length === 0) {
            resEl.innerHTML = `<div class="empty-state">提案が返りませんでした。もう一度お試しください。</div>`;
          } else {
            resEl.innerHTML = list.map(s => `
              <div class="recipe-card" style="cursor:default;margin-bottom:8px;">
                <div class="recipe-card-top">
                  <h4 class="recipe-card-title">✨ ${escapeHtml(s.title)}</h4>
                  <span class="status-tag ready">${escapeHtml(s.cookTime || '15分')}</span>
                </div>
                ${s.basedOnRecipe ? `<div class="recipe-meta">📖 ベース: ${escapeHtml(s.basedOnRecipe)}</div>` : ''}
                <div class="recipe-meta">🧺 使う食材: ${escapeHtml((s.usedIngredients || []).join('・'))}</div>
                ${s.substituteTip ? `<div style="margin-top:4px;font-size:0.78rem;color:#059669;font-weight:700;">🔄 ${escapeHtml(s.substituteTip)}</div>` : ''}
                <ol style="margin:6px 0 4px;padding-left:18px;font-size:0.82rem;">
                  ${(s.steps || []).map(st => `<li>${escapeHtml(st)}</li>`).join('')}
                </ol>
                ${s.point ? `<div style="font-size:0.78rem;color:#9a3412;">💡 ${escapeHtml(s.point)}</div>` : ''}
              </div>
            `).join('');
          }
        } catch (err) {
          resEl.innerHTML = `<div class="empty-state" style="color:#dc2626;">生成エラー: ${escapeHtml(err.message)}</div>`;
        } finally {
          runBtn.disabled = false;
          runBtn.textContent = '✨ もう一度3案を生成';
        }
      });
    }

    const copyText = async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        promptTa.select();
        return document.execCommand('copy');
      }
    };

    document.getElementById('copyAndOpenGeminiBtn').addEventListener('click', async () => {
      await copyText(promptTa.value);
      showToast('コピーしました！Geminiを開きます');
      window.open('https://gemini.google.com/app', '_blank', 'noopener');
    });

    document.getElementById('copyAiPromptBtn').addEventListener('click', async () => {
      await copyText(promptTa.value);
      showToast('プロンプトをコピーしました');
    });

    document.getElementById('aiSheetBackdrop').hidden = false;
    pushModalHistory('ai');
  }

  async function compressImageToBase64(file, maxWidth = 1280, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('画像の読み込みに失敗しました'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('画像のデコードに失敗しました'));
        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve({
            base64: dataUrl.replace(/^data:image\/jpeg;base64,/, ''),
            mimeType: 'image/jpeg'
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleReceiptFileSelected(file) {
    if (!isLiveMode()) {
      showToast('レシートAI解析は⚙設定でGAS URLとGEMINI_API_KEYを連携すると動作します');
      return;
    }

    setSyncState('syncing', 'レシート解析中（Gemini）…');
    showToast('レシートから定番食材を抽出しています…');
    try {
      const { base64, mimeType } = await compressImageToBase64(file);
      const resp = await apiPost('scanReceipt', { imageBase64: base64, mimeType });
      if (resp.aiUsage) state.aiUsage = resp.aiUsage;

      if (Array.isArray(resp.inventory)) {
        state.inventory = resp.inventory;
      } else {
        const now = new Date().toISOString();
        (resp.matchedItems || []).forEach(m => {
          const item = state.inventory.find(i => i.id === m.ingredientId);
          if (item) {
            item.inStock = true;
            item.status = 'あり';
            item.updatedAt = now;
          }
        });
      }
      if (Array.isArray(resp.completedTasks) && resp.completedTasks.length > 0) {
        const doneNorms = new Set(resp.completedTasks.map(t => normalizeText(stripTaskActionSuffix(t))));
        state.tasks.forEach(t => {
          if (!t.completed && doneNorms.has(normalizeText(stripTaskActionSuffix(t.title)))) {
            t.completed = true;
            t.completedAt = new Date().toISOString();
          }
        });
      }

      saveCache();
      renderAll();
      setSyncState('idle', '');

      const matched = resp.matchedItems || [];
      if (matched.length === 0) {
        showToast(`食材・調味料は見つかりませんでした（除外 ${resp.excludedCount || 0}件）`);
      } else {
        const names = matched.map(m => m.name).join('・');
        const doneInfo = (resp.completedTasks && resp.completedTasks.length) ? `／タスク完了:${resp.completedTasks.length}件` : '';
        showToast(`「${names}」を登録${doneInfo}（除外 ${resp.excludedCount || 0}件）`);
      }
    } catch (err) {
      setSyncState('error', 'レシート解析エラー: ' + err.message);
      showToast('レシート解析に失敗: ' + err.message);
    }
  }

  function closeAiArrangeSheet() {
    closeModalWithHistory('aiSheetBackdrop');
  }

  // ============================================================
  // タブ切り替え
  // ============================================================
  function switchTab(tabName, pushHistory = true) {
    if (pushHistory && tabName !== currentTab) {
      try {
        history.pushState({ tab: tabName, modal: null }, '');
      } catch {
        // ignore
      }
    }
    currentTab = tabName;
    document.querySelectorAll('.tab-panel').forEach(p => {
      p.classList.toggle('active', p.id === `tab-${tabName}`);
    });
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    const titles = { catalog: 'レシピ一覧', recipes: '作れるレシピ', fridge: '冷蔵庫', shopping: '買い物' };
    document.getElementById('headerTitle').textContent = titles[tabName] || 'レシピ一覧';
    if (tabName === 'catalog' || tabName === 'recipes') {
      setTimeout(hydrateVisiblePhotos, 30);
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ============================================================
  // イベント配線
  // ============================================================
  function bindEvents() {
    document.querySelectorAll('.nav-btn[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('syncBtn').addEventListener('click', () => syncAllFromServer());
    document.getElementById('settingsBtn').addEventListener('click', openSettingsSheet);
    document.getElementById('closeSettingsBtn').addEventListener('click', closeSettingsSheet);
    document.getElementById('settingsBackdrop').addEventListener('click', e => {
      if (e.target.id === 'settingsBackdrop') closeSettingsSheet();
    });

    document.getElementById('settingsForm').addEventListener('submit', e => {
      e.preventDefault();
      saveSettings({
        apiUrl: document.getElementById('settingApiUrl').value.trim(),
        passcode: document.getElementById('settingPasscode').value.trim() || 'fridge2026'
      });
      closeSettingsSheet();
      if (isLiveMode()) {
        syncAllFromServer();
      } else {
        updateModeBadge();
        showToast('デモモードで動作中');
      }
    });

    document.getElementById('resetDemoBtn').addEventListener('click', () => {
      saveSettings({ apiUrl: '', passcode: 'fridge2026' });
      state = buildDemoState();
      saveCache();
      closeSettingsSheet();
      renderAll();
      showToast('デモデータに切り替えました');
    });

    const copyGeminiSkillBtn = document.getElementById('copyGeminiSkillBtn');
    if (copyGeminiSkillBtn) {
      copyGeminiSkillBtn.addEventListener('click', async () => {
        const ta = document.getElementById('geminiSkillPromptText');
        try {
          await navigator.clipboard.writeText(GEMINI_ARRANGE_SKILL_PROMPT);
          showToast('Gemini用アレンジスキルプロンプトをコピーしました');
        } catch {
          if (ta) {
            ta.select();
            document.execCommand('copy');
          }
          showToast('Gemini用アレンジスキルプロンプトをコピーしました');
        }
      });
    }

    document.getElementById('closeRecipeSheetBtn').addEventListener('click', closeRecipeSheet);
    document.getElementById('recipeSheetBackdrop').addEventListener('click', e => {
      if (e.target.id === 'recipeSheetBackdrop') closeRecipeSheet();
    });

    document.getElementById('aiArrangeTopBtn').addEventListener('click', openAiArrangeSheet);
    document.getElementById('closeAiSheetBtn').addEventListener('click', closeAiArrangeSheet);
    document.getElementById('aiSheetBackdrop').addEventListener('click', e => {
      if (e.target.id === 'aiSheetBackdrop') closeAiArrangeSheet();
    });

    document.getElementById('receiptBtn').addEventListener('click', () => {
      document.getElementById('receiptFileInput').click();
    });
    document.getElementById('receiptFileInput').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      e.target.value = '';
      handleReceiptFileSelected(file);
    });

    const fridgeSearchInput = document.getElementById('fridgeSearchInput');
    if (fridgeSearchInput) fridgeSearchInput.addEventListener('input', renderFridgeTab);

    const settingsFridgeSearchInput = document.getElementById('settingsFridgeSearchInput');
    if (settingsFridgeSearchInput) settingsFridgeSearchInput.addEventListener('input', renderRestockGrid);

    document.querySelectorAll('#settingsFridgeTypeFilter .kind-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        settingsFridgeKindFilter = btn.dataset.kind || 'all';
        renderRestockGrid();
      });
    });

    const openFridgeFromReadyBtn = document.getElementById('openFridgeFromReadyBtn');
    if (openFridgeFromReadyBtn) {
      openFridgeFromReadyBtn.addEventListener('click', () => switchTab('fridge'));
    }

    const openFridgeInitFromPanelBtn = document.getElementById('openFridgeInitFromPanelBtn');
    if (openFridgeInitFromPanelBtn) {
      openFridgeInitFromPanelBtn.addEventListener('click', () => {
        openSettingsSheet();
        const r = document.getElementById('restockGrid');
        if (r) setTimeout(() => r.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
      });
    }

    document.querySelectorAll('#fridgeTypeFilter .kind-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        fridgeKindFilter = btn.dataset.kind || 'all';
        renderFridgeTab();
      });
    });

    const fridgeVoiceBtn = document.getElementById('fridgeVoiceBtn');
    if (fridgeVoiceBtn) {
      fridgeVoiceBtn.addEventListener('click', () => startVoiceInput(fridgeVoiceBtn, handleNaturalVoiceInput));
    }

    const shoppingVoiceBtn = document.getElementById('shoppingVoiceBtn');
    if (shoppingVoiceBtn) {
      shoppingVoiceBtn.addEventListener('click', () => {
        startVoiceInput(shoppingVoiceBtn, (transcript) => {
          const parts = splitVoiceItems(transcript);
          if (parts.length === 0) return;
          parts.forEach(p => quickAddMissingToShopping(p));
        });
      });
    }

    const addMasterForm = document.getElementById('addMasterForm');
    if (addMasterForm) {
      addMasterForm.addEventListener('submit', e => {
        e.preventDefault();
        const nameInput = document.getElementById('newMasterName');
        const catSelect = document.getElementById('newMasterCategory');
        const name = nameInput.value.trim();
        if (!name) return;
        nameInput.value = '';
        handleAddMasterItem(name, catSelect.value);
      });
    }
    const catalogSearch = document.getElementById('catalogSearchInput');
    if (catalogSearch) catalogSearch.addEventListener('input', renderCatalogTab);
    const readySearch = document.getElementById('readySearchInput');
    if (readySearch) readySearch.addEventListener('input', renderRecipesTab);
    const openCatalogBtn = document.getElementById('openCatalogBtn');
    if (openCatalogBtn) openCatalogBtn.addEventListener('click', () => switchTab('catalog'));

    const openRegisterBtn = document.getElementById('openRegisterBtn');
    const regBackdrop = document.getElementById('registerSheetBackdrop');
    const closeRegisterBtn = document.getElementById('closeRegisterSheetBtn');
    const regPhotoInput = document.getElementById('registerPhotoInput');
    const regForm = document.getElementById('registerRecipeForm');

    const regTabRecipeBtn = document.getElementById('regTabRecipeBtn');
    const regTabFoodBtn = document.getElementById('regTabFoodBtn');
    const regPanelRecipe = document.getElementById('regPanelRecipe');
    const regPanelFood = document.getElementById('regPanelFood');
    const switchRegisterTab = (tab) => {
      const isFood = tab === 'food';
      if (regTabRecipeBtn) regTabRecipeBtn.classList.toggle('active', !isFood);
      if (regTabFoodBtn) regTabFoodBtn.classList.toggle('active', isFood);
      if (regPanelRecipe) regPanelRecipe.hidden = isFood;
      if (regPanelFood) regPanelFood.hidden = !isFood;
    };
    if (regTabRecipeBtn) regTabRecipeBtn.addEventListener('click', () => switchRegisterTab('recipe'));
    if (regTabFoodBtn) regTabFoodBtn.addEventListener('click', () => switchRegisterTab('food'));

    if (openRegisterBtn && regBackdrop) {
      openRegisterBtn.addEventListener('click', () => {
        // 冷蔵庫・買い物タブから開いたら「食材登録」、レシピ系タブから開いたら「レシピ登録」を初期表示
        switchRegisterTab((currentTab === 'fridge' || currentTab === 'shopping') ? 'food' : 'recipe');
        regBackdrop.hidden = false;
        pushModalHistory('register');
      });
    }

    const regPasteFoodBtn = document.getElementById('regPasteFoodBtn');
    if (regPasteFoodBtn) {
      regPasteFoodBtn.addEventListener('click', async () => {
        let text = '';
        try {
          text = await navigator.clipboard.readText();
        } catch {
          showToast('下の入力欄に長押しで貼り付けてください');
          return;
        }
        text = String(text || '').trim();
        if (!text) { showToast('クリップボードが空です'); return; }
        handleFridgeVoiceResult(text, { autoCreateMaster: true });
        closeModalWithHistory('registerSheetBackdrop');
      });
    }

    const regVoiceFoodBtn = document.getElementById('regVoiceFoodBtn');
    if (regVoiceFoodBtn) {
      regVoiceFoodBtn.addEventListener('click', () => {
        startVoiceInput(regVoiceFoodBtn, (transcript) => {
          handleNaturalVoiceInput(transcript);
        });
      });
    }

    const regManualFoodForm = document.getElementById('regManualFoodForm');
    if (regManualFoodForm) {
      regManualFoodForm.addEventListener('submit', e => {
        e.preventDefault();
        const input = document.getElementById('regManualFoodInput');
        const text = (input ? input.value : '').trim();
        if (!text) return;
        input.value = '';
        handleFridgeVoiceResult(text, { autoCreateMaster: true });
        closeModalWithHistory('registerSheetBackdrop');
      });
    }
    if (closeRegisterBtn && regBackdrop) {
      closeRegisterBtn.addEventListener('click', () => closeModalWithHistory('registerSheetBackdrop'));
    }
    if (regBackdrop) {
      regBackdrop.addEventListener('click', e => {
        if (e.target.id === 'registerSheetBackdrop') closeModalWithHistory('registerSheetBackdrop');
      });
    }
    if (regPhotoInput) {
      regPhotoInput.addEventListener('change', async e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const { base64, mimeType } = await compressImageToBase64(file, 900, 0.78);
          registerPhotoDataUrl = `data:${mimeType};base64,${base64}`;
          const wrap = document.getElementById('registerPhotoPreviewWrap');
          const img = document.getElementById('registerPhotoPreview');
          if (img && wrap) {
            img.src = registerPhotoDataUrl;
            wrap.hidden = false;
          }
        } catch (err) {
          showToast('写真の読み込みに失敗: ' + err.message);
        }
      });
    }
    const copyReceiptSkillBtn = document.getElementById('copyReceiptSkillBtn');
    if (copyReceiptSkillBtn) {
      copyReceiptSkillBtn.addEventListener('click', async () => {
        const ta = document.getElementById('receiptSkillPromptText');
        try {
          await navigator.clipboard.writeText(GEMINI_RECEIPT_SKILL_PROMPT);
          showToast('レシート読取スキルプロンプトをコピーしました');
        } catch {
          if (ta) { ta.select(); document.execCommand('copy'); }
          showToast('レシート読取スキルプロンプトをコピーしました');
        }
      });
    }

    const fridgePasteBtn = document.getElementById('fridgePasteBtn');
    if (fridgePasteBtn) {
      fridgePasteBtn.addEventListener('click', async () => {
        let text = '';
        try {
          text = await navigator.clipboard.readText();
        } catch {
          text = window.prompt('Geminiが出力した食材リストを貼り付けてください（例：豚こま肉、玉ねぎ、卵）') || '';
        }
        text = String(text || '').trim();
        if (!text) {
          showToast('クリップボードが空です');
          return;
        }
        handleFridgeVoiceResult(text, { autoCreateMaster: true });
      });
    }

    const openGeminiForRecipeBtn = document.getElementById('openGeminiForRecipeBtn');
    if (openGeminiForRecipeBtn) {
      openGeminiForRecipeBtn.addEventListener('click', () => {
        window.open('https://gemini.google.com/app', '_blank', 'noopener');
      });
    }

    function fillRegisterFormFromParsed(parsed) {
      if (!parsed) return;
      const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
      setVal('regEmoji', parsed.emoji || '🍳');
      setVal('regTitle', parsed.title || '');
      setVal('regCategory', parsed.category || '主菜');
      setVal('regCookTime', parsed.cookTime || '');
      setVal('regServings', parsed.servings || '2人分');
      setVal('regRating', String(parsed.rating || 5));
      const favEl = document.getElementById('regFavorite');
      if (favEl) favEl.checked = Boolean(parsed.isFavorite);
      setVal('regTags', Array.isArray(parsed.tags) ? parsed.tags.join(', ') : '');
      setVal('regSource', parsed.source || 'Gemini');
      setVal('regMemo', parsed.memo || '');
      const ings = Array.isArray(parsed.ingredients)
        ? parsed.ingredients.map(i => (typeof i === 'string' ? i : `${i.name || ''} | ${i.amount || ''}`)).join('\n')
        : '';
      setVal('regIngredients', ings);
      const steps = Array.isArray(parsed.steps)
        ? parsed.steps.map((s, idx) => `${idx + 1}. ${s}`).join('\n')
        : '';
      setVal('regSteps', steps);
    }

    const pasteRecipeClipboardBtn = document.getElementById('pasteRecipeClipboardBtn');
    if (pasteRecipeClipboardBtn) {
      pasteRecipeClipboardBtn.addEventListener('click', async () => {
        try {
          const text = await navigator.clipboard.readText();
          if (text && text.trim()) {
            const parsed = parseRecipeInputText(text);
            fillRegisterFormFromParsed(parsed);
            showToast(`「${parsed.title}」をフォームへ自動入力しました`);
          } else {
            showToast('クリップボードが空です');
          }
        } catch {
          showToast('「手動で貼って読み込む」欄に貼り付けてください');
        }
      });
    }

    const parseManualTextBtn = document.getElementById('parseManualTextBtn');
    if (parseManualTextBtn) {
      parseManualTextBtn.addEventListener('click', () => {
        const raw = (document.getElementById('registerJsonInput') || {}).value || '';
        if (!raw.trim()) {
          showToast('テキストを貼り付けてください');
          return;
        }
        const parsed = parseRecipeInputText(raw);
        fillRegisterFormFromParsed(parsed);
        showToast(`「${parsed.title}」をフォームへ反映しました`);
      });
    }

    function parseRecipeInputText(raw) {
      const cleaned = String(raw || '')
        .replace(/^```(?:json|text|markdown)?\s*/i, '')
        .replace(/```\s*$/, '')
        .trim();

      // 1. JSON 形式
      if (cleaned.startsWith('{')) {
        try {
          return JSON.parse(cleaned);
        } catch {
          // fallback below
        }
      }

      // 2. 元の「おいしかったレシピ帳」公式テキスト形式 (# [レシピ帳] ...)
      if (cleaned.includes('[材料]') || cleaned.includes('[作り方]') || /^#\s*\[レシピ帳\]/m.test(cleaned)) {
        const lines = cleaned.split(/\r?\n/).map(l => l.trim());
        const out = { title: '無題のレシピ', emoji: '🍳', category: '主菜', cookTime: '', servings: '2人分', rating: 5, tags: [], source: 'Gemini', memo: '', ingredients: [], steps: [] };
        let section = 'meta';
        for (const line of lines) {
          if (!line) continue;
          if (/^#\s*\[レシピ帳\]\s*(.+)/.test(line)) {
            out.title = line.replace(/^#\s*\[レシピ帳\]\s*/, '').trim();
            continue;
          }
          if (line === '[材料]') { section = 'ing'; continue; }
          if (line === '[作り方]') { section = 'step'; continue; }

          if (section === 'meta') {
            const m = line.match(/^([^:：]+)[:：]\s*(.*)$/);
            if (m) {
              const k = m[1].trim();
              const v = m[2].trim();
              if (k === 'カテゴリ') out.category = v || out.category;
              else if (k === '調理時間') out.cookTime = v;
              else if (k === '人数') out.servings = v || out.servings;
              else if (k === '絵文字') out.emoji = v || out.emoji;
              else if (k === '評価') out.rating = Number(v) || 5;
              else if (k === 'タグ') out.tags = v ? v.split(/[,、]/).map(s => s.trim()).filter(Boolean) : [];
              else if (k === '出典') out.source = v || out.source;
              else if (k === 'メモ') out.memo = v;
            }
          } else if (section === 'ing') {
            const body = line.replace(/^[-・*]\s*/, '').trim();
            if (!body) continue;
            const parts = body.split('|').map(s => s.trim());
            out.ingredients.push({ name: parts[0] || body, amount: parts[1] || '' });
          } else if (section === 'step') {
            const step = line.replace(/^\d+[.)．]\s*/, '').trim();
            if (step) out.steps.push(step);
          }
        }
        return out;
      }

      // 3. タイトルのみフォールバック
      return { title: cleaned.slice(0, 60), category: '主菜', cookTime: '', ingredients: [], steps: [] };
    }

    if (regForm) {
      regForm.addEventListener('submit', e => {
        e.preventDefault();
        const title = (document.getElementById('regTitle').value || '').trim();
        if (!title) return;

        const ingLines = (document.getElementById('regIngredients').value || '')
          .split(/\r?\n/)
          .map(l => l.replace(/^[-・*]\s*/, '').trim())
          .filter(Boolean)
          .map(l => {
            const p = l.split('|').map(s => s.trim());
            return { name: p[0] || l, amount: p[1] || '' };
          });

        const stepLines = (document.getElementById('regSteps').value || '')
          .split(/\r?\n/)
          .map(l => l.replace(/^\d+[.)．]\s*/, '').trim())
          .filter(Boolean);

        const tagsRaw = (document.getElementById('regTags').value || '').trim();
        const newRecipe = {
          id: 'local-' + Date.now(),
          title,
          emoji: (document.getElementById('regEmoji').value || '🍳').trim(),
          category: document.getElementById('regCategory').value || '主菜',
          cookTime: (document.getElementById('regCookTime').value || '').trim(),
          servings: (document.getElementById('regServings').value || '2人分').trim(),
          rating: Number(document.getElementById('regRating').value || 5),
          isFavorite: Boolean(document.getElementById('regFavorite').checked),
          tags: tagsRaw ? tagsRaw.split(/[,、]/).map(s => s.trim()).filter(Boolean) : [],
          source: (document.getElementById('regSource').value || 'Gemini').trim(),
          ingredients: ingLines,
          steps: stepLines,
          memo: (document.getElementById('regMemo').value || '').trim(),
          photoUrl: registerPhotoDataUrl || '',
          photoFileId: '',
          savedAt: new Date().toISOString()
        };

        state.recipes.unshift(newRecipe);
        saveCache();
        renderAll();
        registerPhotoDataUrl = '';
        regForm.reset();
        const wrap = document.getElementById('registerPhotoPreviewWrap');
        if (wrap) wrap.hidden = true;
        closeModalWithHistory('registerSheetBackdrop');
        showToast(`「${newRecipe.title}」をレシピ帳に登録しました`);
      });
    }

    // Android の「戻る」ボタン対応（モーダルを閉じる → 前のタブへ戻る）
    try {
      history.replaceState({ tab: currentTab, modal: null }, '');
    } catch {}
    window.addEventListener('popstate', (ev) => {
      if (hasOpenModal()) {
        closeAllModalsInternal();
        return;
      }
      const targetTab = (ev.state && ev.state.tab) ? ev.state.tab : 'catalog';
      if (targetTab !== currentTab) {
        switchTab(targetTab, false);
      }
    });

    document.getElementById('quickAddForm').addEventListener('submit', e => {
      e.preventDefault();
      const input = document.getElementById('quickAddInput');
      const val = input.value.trim();
      if (!val) return;
      input.value = '';
      quickAddMissingToShopping(val);
    });

    document.getElementById('toastUndoBtn').addEventListener('click', () => {
      const fn = toastUndoHandler;
      toastUndoHandler = null;
      toastAltHandler = null;
      document.getElementById('toast').hidden = true;
      if (fn) fn();
    });

    const toastAltBtn = document.getElementById('toastAltBtn');
    if (toastAltBtn) {
      toastAltBtn.addEventListener('click', () => {
        const fn = toastAltHandler;
        toastUndoHandler = null;
        toastAltHandler = null;
        document.getElementById('toast').hidden = true;
        if (fn) fn();
      });
    }
  }

  // 初期化（一部失敗してもUI操作を止めない）
  try {
    bindEvents();
  } catch (err) {
    setSyncState('error', '初期化エラー(bind): ' + err.message);
  }
  try {
    renderAll();
  } catch (err) {
    setSyncState('error', '初期化エラー(render): ' + err.message);
  }
  async function prefetchMissingRecipePhotos() {
    if (!isLiveMode() || isHydratingPhotos) return;
    const allIds = [...new Set(
      (state.recipes || [])
        .map(r => resolveRecipePhotoInfo(r).gasFileId)
        .filter(fid => fid && !photoCache[fid])
    )];
    if (allIds.length === 0) return;

    isHydratingPhotos = true;
    try {
      const chunks = [];
      for (let i = 0; i < allIds.length; i += 5) {
        chunks.push(allIds.slice(i, i + 5));
      }
      for (let i = 0; i < chunks.length; i += 3) {
        await Promise.all(chunks.slice(i, i + 3).map(async (chunk) => {
          try {
            const resp = await apiGet('photos', { ids: chunk.join(',') });
            const map = (resp && resp.photos) || {};
            chunk.forEach(fid => {
              if (map[fid]) applyPhotoDataToDom(fid, map[fid]);
            });
          } catch {
            // ignore background prefetch errors
          }
        }));
      }
    } finally {
      isHydratingPhotos = false;
    }
  }

  // IndexedDB から全写真をノータイム復元してから不足分だけサーバー取得
  loadAllPhotosFromIdb().then(() => {
    hydrateVisiblePhotos().then(() => {
      setTimeout(prefetchMissingRecipePhotos, 800);
    });
  });
  // 起動時の1回だけ自動同期（それ以降はユーザーが緑の「↻ 更新」ボタンで任意更新）
  if (isLiveMode()) {
    syncAllFromServer({ silent: true });
  }
})();
