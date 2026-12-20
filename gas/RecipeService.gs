/**
 * 冷蔵庫管理・レシピ・買い物リスト統合連携アプリ（テスト版）
 * ファイル: RecipeService.gs
 * 役割: 既存Googleドライブ「レシピ集」フォルダからの読み取り専用レシピ取得
 *       （Phase 2で在庫マッチング・ソート表示を本格連携）
 *
 * ※既存フォルダ・ファイルへの書き込み・変更は一切行いません。
 */

function loadRecipesReadOnly_() {
  const cfg = getConfig_();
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
        savedAt: data.savedAt || ''
      });
    } catch (err) {
      Logger.log('recipe.json 読み取りスキップ (' + sub.getName() + '): ' + err.message);
    }
  }

  recipes.sort(function (a, b) {
    return String(b.savedAt || '').localeCompare(String(a.savedAt || ''));
  });

  return {
    folderId: rootFolder.getId(),
    folderName: rootFolder.getName(),
    count: recipes.length,
    recipes: recipes
  };
}
