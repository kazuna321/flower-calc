// Browser-safe Supabase client for 星嶼資料庫.
// Only the project URL and publishable/anon key belong here. Never add a service-role key.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const config = window.STAR_ISLAND_SUPABASE_CONFIG || {};
const configured = Boolean(config.url && config.anonKey &&
  !String(config.url).includes("YOUR_PROJECT") &&
  !String(config.anonKey).includes("YOUR_SUPABASE"));

export const supabase = configured
  ? createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export const isSupabaseConfigured = configured;
let client = supabase;

function requireClient() {
  if (!client) {
    throw new Error("雲端資料庫尚未設定。請先完成 Supabase 免費專案設定，再填入公開網址與 anon/publishable key。");
  }
  return client;
}

function friendlyError(error) {
  const message = error?.message || "發生未知錯誤，請稍後再試。";
  if (/invalid login credentials/i.test(message)) return "電子郵件或密碼不正確。";
  if (/user already registered|already been registered/i.test(message)) return "這個電子郵件已經註冊。請改用登入，系統會協助合併目前匿名收藏。";
  if (/password should be at least/i.test(message)) return "密碼長度不足，請使用至少 6 個字元。";
  return message;
}

async function unwrap(promise) {
  const { data, error } = await promise;
  if (error) throw new Error(friendlyError(error));
  return data;
}

export async function getSession() {
  const data = await unwrap(requireClient().auth.getSession());
  return data.session;
}

export async function ensureAnonymousSession() {
  const api = requireClient();
  const { data: current } = await api.auth.getSession();
  if (current.session) return current.session;
  const data = await unwrap(api.auth.signInAnonymously());
  return data.session;
}

export async function signUpWithEmail(email, password) {
  const api = requireClient();
  const { data: current } = await api.auth.getSession();
  if (current.session?.user?.is_anonymous) {
    // Supabase links the email identity to the same user, preserving UUID and favorites.
    return await unwrap(api.auth.updateUser({ email, password }));
  }
  return await unwrap(api.auth.signUp({ email, password }));
}

const PENDING_FAVORITE_MERGE_KEY = "star-island-pending-favorite-merge";

function readPendingFavoriteMerges() {
  const raw = window.localStorage.getItem(PENDING_FAVORITE_MERGE_KEY);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  // Accept the earlier single-record format so existing pending merges survive this update.
  const records = Array.isArray(parsed) ? parsed : [parsed];
  return records
    .filter(record => typeof record?.userId === "string" && Array.isArray(record.blueprintIds))
    .map(record => ({
      userId: record.userId,
      blueprintIds: [...new Set(record.blueprintIds.filter(id => typeof id === "string"))],
    }));
}

function writePendingFavoriteMerges(records) {
  if (records.length) {
    window.localStorage.setItem(PENDING_FAVORITE_MERGE_KEY, JSON.stringify(records));
  } else {
    window.localStorage.removeItem(PENDING_FAVORITE_MERGE_KEY);
  }
}

function savePendingFavoriteMerge(userId, blueprintIds) {
  try {
    const records = readPendingFavoriteMerges();
    const existing = records.find(record => record.userId === userId);
    if (existing) {
      existing.blueprintIds = [...new Set([...existing.blueprintIds, ...blueprintIds])];
    } else {
      records.push({ userId, blueprintIds: [...new Set(blueprintIds)] });
    }
    writePendingFavoriteMerges(records);
    return true;
  } catch {
    return false;
  }
}

export async function signInWithEmail(email, password) {
  const api = requireClient();
  const { data: before } = await api.auth.getSession();
  let anonymousFavoriteIds = [];
  if (before.session?.user?.is_anonymous) {
    const rows = await unwrap(
      api.from("favorites").select("blueprint_id").eq("user_id", before.session.user.id)
    );
    anonymousFavoriteIds = [...new Set(rows.map(row => row.blueprint_id))];
  }

  const signedIn = await unwrap(api.auth.signInWithPassword({ email, password }));

  // Keep retryable copies per destination account. A failed merge for one account
  // must not be overwritten if the user later signs in to a different account.
  if (anonymousFavoriteIds.length) {
    const saved = savePendingFavoriteMerge(signedIn.user.id, anonymousFavoriteIds);
    if (saved) return { ...signedIn, favoriteMergePending: true };

    // If browser storage is unavailable, still make a best-effort immediate merge.
    try {
      await unwrap(api.from("favorites").upsert(anonymousFavoriteIds.map(blueprint_id => ({
        user_id: signedIn.user.id, blueprint_id,
      })), { onConflict: "user_id,blueprint_id", ignoreDuplicates: true }));
      return { ...signedIn, favoriteMergePending: false };
    } catch (mergeError) {
      return { ...signedIn, favoriteMergeError: mergeError.message || "收藏同步失敗，且無法保存重試資料。" };
    }
  }
  return { ...signedIn, favoriteMergePending: false };
}

export async function retryPendingFavoriteMerge() {
  const api = requireClient();
  const { data } = await api.auth.getSession();
  const user = data.session?.user;
  if (!user || user.is_anonymous) return { status: "none" };

  let records;
  try {
    records = readPendingFavoriteMerges();
  } catch {
    return { status: "error", message: "無法讀取待同步的收藏資料。" };
  }
  const pending = records.find(record => record.userId === user.id);
  if (!pending) return { status: "none" };

  try {
    if (pending.blueprintIds.length) {
      await unwrap(api.from("favorites").upsert(pending.blueprintIds.map(blueprint_id => ({
        user_id: user.id, blueprint_id,
      })), { onConflict: "user_id,blueprint_id", ignoreDuplicates: true }));
    }
    writePendingFavoriteMerges(records.filter(record => record.userId !== user.id));
    return { status: "success", count: pending.blueprintIds.length };
  } catch (error) {
    return { status: "error", message: error.message || "收藏同步失敗。" };
  }
}

export async function deleteMyAccount() {
  const api = requireClient();
  const { data: sessionData } = await api.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) throw new Error("目前沒有登入中的帳號。");

  // The Edge Function derives the target user from the verified bearer token.
  // No user ID or privileged key is accepted from the browser.
  const { data: result, error: invokeError } = await api.functions.invoke("delete-account", { method: "POST" });
  if (invokeError) {
    let serverMessage = "";
    try {
      const response = invokeError.context;
      if (response && typeof response.json === "function") {
        const payload = await response.json();
        serverMessage = payload?.error || "";
      }
    } catch {
      // Fall back to the SDK error if the response body is unavailable.
    }
    throw new Error(serverMessage || friendlyError(invokeError));
  }

  try {
    const pending = readPendingFavoriteMerges();
    writePendingFavoriteMerges(pending.filter(record => record.userId !== userId));
  } catch {
    // A malformed local retry record must not prevent local sign-out.
  }
  await unwrap(api.auth.signOut({ scope: "local" }));
  return result;
}

export async function signOut() {
  return await unwrap(requireClient().auth.signOut());
}

export async function sendPasswordReset(email, redirectTo = window.location.origin) {
  return await unwrap(requireClient().auth.resetPasswordForEmail(email, { redirectTo }));
}

export async function updatePassword(password) {
  return await unwrap(requireClient().auth.updateUser({ password }));
}

export async function getAdminStatus() {
  const api = requireClient();
  const { data: sessionData } = await api.auth.getSession();
  if (!sessionData.session) return { isAdmin: false, needsMfa: false };
  const isAdminAccount = await unwrap(api.rpc("is_admin_account"));
  if (!isAdminAccount) return { isAdmin: false, needsMfa: false };
  const assurance = await unwrap(api.auth.mfa.getAuthenticatorAssuranceLevel());
  if (assurance.currentLevel !== "aal2") {
    return { isAdmin: false, needsMfa: true };
  }
  const isAdmin = await unwrap(api.rpc("is_current_user_admin"));
  return { isAdmin: Boolean(isAdmin), needsMfa: false };
}

export async function enrollMfa() {
  return await unwrap(requireClient().auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "星嶼資料庫管理員驗證",
  }));
}

export async function listMfaFactors() {
  return await unwrap(requireClient().auth.mfa.listFactors());
}

export async function unenrollMfa(factorId) {
  return await unwrap(requireClient().auth.mfa.unenroll({ factorId }));
}

export async function challengeMfa(factorId) {
  return await unwrap(requireClient().auth.mfa.challenge({ factorId }));
}

export async function verifyMfa(factorId, challengeId, code) {
  return await unwrap(requireClient().auth.mfa.verify({
    factorId, challengeId, code: String(code).trim(),
  }));
}

export async function listBlueprintCategories() {
  return await unwrap(
    requireClient().from("categories").select("id,name,slug,sort_order")
      .eq("scope", "blueprint").eq("is_active", true).order("sort_order")
  );
}

export async function listBlueprintTags() {
  return await unwrap(requireClient().from("tags").select("id,name,tag_links:blueprint_tags(count)").order("name"));
}

export async function listPublicBlueprints({ search = "", categoryId = "", tagIds = [], limit = 24, offset = 0 } = {}) {
  const api = requireClient();
  let matchingIds = null;
  if (tagIds.length) {
    const links = await unwrap(
      api.from("blueprint_tags").select("blueprint_id").in("tag_id", tagIds)
    );
    matchingIds = [...new Set(links.map(link => link.blueprint_id))];
    if (!matchingIds.length) return [];
  }

  let query = api.from("blueprints").select(`
    id,title,author,source_url,blueprint_code,notes,status,created_at,updated_at,
    category:categories(id,name),
    images:blueprint_images(id,object_path,alt_text,sort_order,is_cover),
    tag_links:blueprint_tags(tag:tags(id,name))
  `, { count: "exact" }).eq("status", "public")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (categoryId) query = query.eq("category_id", categoryId);
  if (matchingIds) query = query.in("id", matchingIds);
  if (search.trim()) {
    const term = search.trim().replace(/[,%()]/g, " ");
    const tagRows = await unwrap(api.from("tags").select("id").ilike("name", `%${term}%`));
    const tagLinks = tagRows.length
      ? await unwrap(api.from("blueprint_tags").select("blueprint_id").in("tag_id", tagRows.map(x => x.id)))
      : [];
    const extraIds = [...new Set(tagLinks.map(x => x.blueprint_id))];
    const conditions = [
      `title.ilike.%${term}%`, `author.ilike.%${term}%`, `notes.ilike.%${term}%`
    ];
    if (extraIds.length) conditions.push(`id.in.(${extraIds.join(",")})`);
    query = query.or(conditions.join(","));
  }

  const rows = await unwrap(query);
  return await Promise.all(rows.map(async row => {
    const images = await Promise.all((row.images || [])
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(async image => {
        const signed = await api.storage.from("catalog-images")
          .createSignedUrl(image.object_path, 60 * 30);
        return { ...image, url: signed.error ? null : signed.data.signedUrl };
      }));
    return { ...row, images };
  }));
}


export async function getFavoriteBlueprintIds() {
  const api = requireClient();
  const session = await ensureAnonymousSession();
  const rows = await unwrap(api.from("favorites").select("blueprint_id")
    .eq("user_id", session.user.id));
  return new Set(rows.map(row => row.blueprint_id));
}

export async function getPublicBlueprintDetail(blueprintId) {
  const api = requireClient();
  const rows = await unwrap(api.from("blueprints").select(`
    id,title,author,source_url,blueprint_code,notes,status,created_at,updated_at,
    category:categories(id,name),
    images:blueprint_images(id,object_path,alt_text,sort_order,is_cover),
    tag_links:blueprint_tags(tag:tags(id,name))
  `).eq("id", blueprintId).eq("status", "public").limit(1));
  if (!rows.length) return null;
  const row = rows[0];
  const signed = await Promise.all((row.images || []).sort((a,b) => a.sort_order-b.sort_order).map(async image => {
    const result = await api.storage.from("catalog-images").createSignedUrl(image.object_path, 1800);
    return { ...image, url: result.error ? null : result.data.signedUrl };
  }));
  return { ...row, images: signed };
}

export async function listFavorites() {
  const api = requireClient();
  const session = await ensureAnonymousSession();
  return await unwrap(
    api.from("favorites").select("blueprint_id,created_at,blueprint:blueprints!inner(id,title,author,status,created_at,category:categories(name),images:blueprint_images(id,object_path,sort_order,is_cover))")
      .eq("user_id", session.user.id)
      .eq("blueprint.status", "public")
      .order("created_at", { ascending: false })
  );
}

export async function setFavorite(blueprintId, shouldFavorite) {
  const api = requireClient();
  const session = await ensureAnonymousSession();
  if (shouldFavorite) {
    await unwrap(api.from("favorites").insert({
      user_id: session.user.id, blueprint_id: blueprintId,
    }));
  } else {
    await unwrap(api.from("favorites").delete()
      .eq("user_id", session.user.id).eq("blueprint_id", blueprintId));
  }
  return true;
}

// Upload only compressed image blobs to the private bucket. The caller must create
// blueprint metadata first and use a unique object path for each image.
export async function uploadBlueprintImage(path, blob, contentType = "image/webp") {
  return await unwrap(requireClient().storage.from("catalog-images").upload(path, blob, {
    contentType, upsert: false, cacheControl: "3600",
  }));
}

export async function deleteBlueprintImage(path) {
  return await unwrap(requireClient().storage.from("catalog-images").remove([path]));
}


const PENDING_IMAGE_CLEANUP_KEY = "star-island-pending-image-cleanup";

function isManagedBlueprintImagePath(path) {
  return typeof path === "string"
    && /^blueprints\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/i.test(path);
}

function readImageCleanupQueue() {
  const parsed = JSON.parse(window.localStorage.getItem(PENDING_IMAGE_CLEANUP_KEY) || "[]");
  return Array.isArray(parsed) ? parsed.filter(isManagedBlueprintImagePath) : [];
}

function queueImageCleanup(paths) {
  try {
    const existing = readImageCleanupQueue();
    const additions = paths.filter(isManagedBlueprintImagePath);
    window.localStorage.setItem(PENDING_IMAGE_CLEANUP_KEY, JSON.stringify([...new Set([...existing, ...additions])]));
  } catch {
    // Cleanup remains private and can be retried manually if browser storage is unavailable.
  }
}

function unqueueImageCleanup(paths) {
  try {
    const remove = new Set(paths);
    const remaining = readImageCleanupQueue().filter(path => !remove.has(path));
    if (remaining.length) window.localStorage.setItem(PENDING_IMAGE_CLEANUP_KEY, JSON.stringify(remaining));
    else window.localStorage.removeItem(PENDING_IMAGE_CLEANUP_KEY);
  } catch {
    // A stale queue entry is harmless; retries verify database references first.
  }
}

async function retryPendingImageCleanup() {
  const api = requireClient();
  let paths;
  try { paths = readImageCleanupQueue(); }
  catch { return; }
  if (!paths.length) return;
  const remaining = [];
  for (const path of [...new Set(paths)]) {
    try {
      const references = await unwrap(api.from("blueprint_images").select("id").eq("object_path", path).limit(1));
      if (references.length) {
        remaining.push(path);
        continue;
      }
      await unwrap(api.storage.from("catalog-images").remove([path]));
    } catch {
      remaining.push(path);
    }
  }
  try {
    if (remaining.length) window.localStorage.setItem(PENDING_IMAGE_CLEANUP_KEY, JSON.stringify(remaining));
    else window.localStorage.removeItem(PENDING_IMAGE_CLEANUP_KEY);
  } catch {
    // Keep the pending list when storage is unavailable.
  }
}

export async function adminListBlueprints() {
  const api = requireClient();
  await retryPendingImageCleanup();
  const rows = await unwrap(api.from("blueprints").select(`
    id,title,author,source_url,blueprint_code,notes,category_id,status,created_at,updated_at,
    category:categories(id,name),
    images:blueprint_images(id,object_path,alt_text,sort_order,is_cover),
    tag_links:blueprint_tags(tag_id)
  `).order("updated_at", { ascending: false }));
  return await Promise.all(rows.map(async row => {
    const images = await Promise.all((row.images || []).map(async item => {
      try {
        const signed = await unwrap(api.storage.from("catalog-images").createSignedUrl(item.object_path, 1800));
        return { ...item, signed_url: signed.signedUrl };
      } catch { return { ...item, signed_url: null }; }
    }));
    return { ...row, images };
  }));
}

export async function adminListAuditLogs(limit = 20) {
  return await unwrap(requireClient().from("admin_audit_logs")
    .select("id,operation,entity_type,entity_id,result,created_at")
    .order("created_at", { ascending: false }).limit(limit));
}

export async function adminListCategories(scope) {
  return await unwrap(requireClient().from("categories")
    .select("id,scope,name,slug,sort_order,is_active")
    .eq("scope", scope).order("sort_order").order("name"));
}

export async function adminListTags() {
  return await unwrap(requireClient().from("tags")
    .select("id,name,tag_links:blueprint_tags(count)").order("name"));
}

export async function adminSaveCategory({ id, scope, name, slug, sort_order = 0, is_active = true }) {
  const api = requireClient();
  const values = { scope, name: name.trim(), slug: slug.trim(), sort_order, is_active };
  const query = id
    ? api.from("categories").update(values).eq("id", id).select().single()
    : api.from("categories").insert(values).select().single();
  return await unwrap(query);
}

export async function adminDeleteCategory(id, replacementId = null) {
  const api = requireClient();
  const category = await unwrap(api.from("categories").select("id,scope").eq("id", id).single());
  const table = category.scope === "blueprint" ? "blueprints" : "furniture";
  const usage = await unwrap(api.from(table).select("id").eq("category_id", id));
  if (usage.length) {
    if (!replacementId) throw new Error("這個分類仍被資料使用，請先選擇要轉移到的分類。");
    const replacement = await unwrap(api.from("categories").select("id,scope").eq("id", replacementId).single());
    if (replacement.scope !== category.scope || replacement.id === id) throw new Error("替代分類必須是相同用途的其他分類。");
    await unwrap(api.from(table).update({ category_id: replacementId }).eq("category_id", id));
  }
  await unwrap(api.from("categories").delete().eq("id", id));
}

export async function adminSaveTag({ id, name }) {
  const api = requireClient();
  const query = id
    ? api.from("tags").update({ name: name.trim() }).eq("id", id).select().single()
    : api.from("tags").insert({ name: name.trim() }).select().single();
  return await unwrap(query);
}

export async function adminDeleteTag(id) {
  return await unwrap(requireClient().from("tags").delete().eq("id", id));
}

export async function adminDeleteBlueprint(id) {
  const api = requireClient();
  const images = await unwrap(api.from("blueprint_images").select("object_path").eq("blueprint_id", id));
  const paths = images.map(image => image.object_path).filter(isManagedBlueprintImagePath);
  // Queue before the database request so even an ambiguous network response is recoverable.
  queueImageCleanup(paths);
  // Delete the database record first. Retries verify that no metadata still references each file.
  const deleted = await unwrap(api.from("blueprints").delete().eq("id", id).select("id").maybeSingle());
  if (!deleted) throw new Error("找不到這筆藍圖，可能已經被刪除或更新。");
  if (!paths.length) return { deleted: true, cleanupPending: false };
  try {
    await unwrap(api.storage.from("catalog-images").remove(paths));
    unqueueImageCleanup(paths);
    return { deleted: true, cleanupPending: false };
  } catch (error) {
    return {
      deleted: true,
      cleanupPending: true,
      cleanupError: error.message || "圖片檔清理失敗。",
    };
  }
}

export async function adminSaveBlueprint({ id, title, author, source_url, blueprint_code, notes, category_id, status, tagIds = [], newImages = [], imageOrder = [], coverImageId = null, deleteImageIds = [] }) {
  const api = requireClient();
  const values = {
    title: title.trim(),
    author: author.trim() || null,
    source_url: source_url.trim() || null,
    blueprint_code: blueprint_code.trim() || null,
    notes: notes.trim() || null,
    category_id,
  };
  let blueprintId = id;
  if (blueprintId) {
    await unwrap(api.from("blueprints").update(values).eq("id", blueprintId));
  } else {
    const created = await unwrap(api.from("blueprints")
      .insert({ ...values, status: "draft" }).select("id").single());
    blueprintId = created.id;
  }

  const currentImages = await unwrap(api.from("blueprint_images")
    .select("id,object_path,is_cover,sort_order").eq("blueprint_id", blueprintId).order("sort_order"));
  const uploadedRows = [];
  for (let index = 0; index < newImages.length; index++) {
    const image = newImages[index];
    const path = `blueprints/${blueprintId}/${crypto.randomUUID()}.webp`;
    try {
      await uploadBlueprintImage(path, image.blob, "image/webp");
      const row = await unwrap(api.from("blueprint_images").insert({
        blueprint_id: blueprintId, object_path: path,
        alt_text: image.altText || null,
        sort_order: currentImages.length + index,
        is_cover: false,
      }).select("id,object_path,is_cover,sort_order").single());
      uploadedRows.push(row);
    } catch (error) {
      // A failed upload response can still leave an object behind if the request
      // reached Storage; attempt cleanup for both upload and metadata failures.
      try { await deleteBlueprintImage(path); }
      catch { queueImageCleanup([path]); }
      throw error;
    }
  }

  const allImages = [...currentImages, ...uploadedRows];
  const removed = new Set(deleteImageIds);
  const available = allImages.filter(image => !removed.has(image.id));
  const orderedIds = [...imageOrder.filter(id => available.some(image => image.id === id)),
    ...available.map(image => image.id).filter(id => !imageOrder.includes(id))];
  const requestedCover = typeof coverImageId === "string" && coverImageId.startsWith("new:")
    ? uploadedRows[Number(coverImageId.slice(4))]?.id
    : coverImageId;
  const chosenCover = requestedCover && orderedIds.includes(requestedCover)
    ? requestedCover
    : (available.find(image => image.is_cover)?.id || orderedIds[0] || null);
  if (!chosenCover && status === "public") {
    throw new Error("公開藍圖需要至少一張圖片並指定封面；草稿或私人藍圖可以暫時沒有圖片。");
  }

  // Change the cover atomically. The database function suppresses the
  // unpublish trigger only inside this transaction, so normal edits do not
  // temporarily hide a public blueprint or erase its favorites.
  await unwrap(api.rpc("admin_set_blueprint_cover", {
    target_blueprint_id: blueprintId,
    target_image_id: chosenCover,
  }));
  for (let index = 0; index < orderedIds.length; index++) {
    await unwrap(api.from("blueprint_images").update({ sort_order: index })
      .eq("id", orderedIds[index]).eq("blueprint_id", blueprintId));
  }
  for (const imageId of removed) {
    const image = allImages.find(item => item.id === imageId);
    if (!image) continue;
    // Queue first to recover even if the metadata-delete response is ambiguous.
    queueImageCleanup([image.object_path]);
    await unwrap(api.from("blueprint_images").delete().eq("id", imageId));
    try {
      await deleteBlueprintImage(image.object_path);
      unqueueImageCleanup([image.object_path]);
    } catch {
      // The next admin catalogue load retries after verifying no metadata reference remains.
    }
  }

  await unwrap(api.from("blueprint_tags").delete().eq("blueprint_id", blueprintId));
  if (tagIds.length) {
    await unwrap(api.from("blueprint_tags").insert(tagIds.map(tag_id => ({
      blueprint_id: blueprintId, tag_id,
    }))));
  }

  // Publish only after all metadata and a cover image are safely registered.
  await unwrap(api.from("blueprints").update({ status }).eq("id", blueprintId));
  return blueprintId;
}

export function getConfigurationStatus() {
  return { configured: isSupabaseConfigured };
}
