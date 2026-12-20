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
      const matched = matchIngredientByText_(t.title, masters);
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
 * 重複チェック付きでToDoリストへ買い物項目を追加
 */
function addTaskIfNotExists_(title, notes) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    throw new Error('追加する商品名が空です。');
  }

  const masters = getMasterItems_();
  const matchedInput = matchIngredientByText_(cleanTitle, masters);
  const taskData = listTasks_(false, masters);
  const normInput = normalizeText_(cleanTitle);

  for (let i = 0; i < taskData.items.length; i++) {
    const existing = taskData.items[i];
    const sameId = matchedInput && existing.ingredientId && matchedInput.id === existing.ingredientId;
    const sameTitle = normalizeText_(existing.title) === normInput;
    if (sameId || sameTitle) {
      return {
        added: false,
        duplicate: true,
        task: existing,
        taskListTitle: taskData.taskListTitle
      };
    }
  }

  const inserted = Tasks.Tasks.insert(
    {
      title: matchedInput ? matchedInput.name : cleanTitle,
      notes: String(notes || '').trim()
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

  const matched = matchIngredientByText_(title);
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
