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
