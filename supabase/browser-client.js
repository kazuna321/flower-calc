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

export async function signInWithEmail(email, password) {
  const api = requireClient();
  const { data: before } = await api.auth.getSession();
  let anonymousFavoriteIds = [];
  if (before.session?.user?.is_anonymous) {
    const rows = await unwrap(
      api.from("favorites").select("blueprint_id").eq("user_id", before.session.user.id)
    );
    anonymousFavoriteIds = rows.map(row => row.blueprint_id);
  }

  const signedIn = await unwrap(api.auth.signInWithPassword({ email, password }));

  // Merge only IDs read from the current anonymous user's own RLS-protected rows.
  // Never accept an arbitrary source user ID from the browser.
  if (anonymousFavoriteIds.length) {
    const rows = anonymousFavoriteIds.map(blueprint_id => ({
      user_id: signedIn.user.id,
      blueprint_id,
    }));
    await unwrap(api.from("favorites").upsert(rows, {
      onConflict: "user_id,blueprint_id",
      ignoreDuplicates: true,
    }));
  }
  return signedIn;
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
    tag_links:blueprint_tags(tag:tags(id,name)),
    furniture_links:blueprint_furniture(quantity,furniture:furniture(id,code,name,unit_price,currency,is_active))
  `, { count: "exact" }).eq("status", "public")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (categoryId) query = query.eq("category_id", categoryId);
  if (matchingIds) query = query.in("id", matchingIds);
  if (search.trim()) {
    const term = search.trim().replace(/[,%()]/g, " ");
    const [tagRows, furnitureRows] = await Promise.all([
      unwrap(api.from("tags").select("id").ilike("name", `%${term}%`)),
      unwrap(api.from("furniture").select("id").ilike("name", `%${term}%`))
    ]);
    const [tagLinks, furnitureLinks] = await Promise.all([
      tagRows.length ? unwrap(api.from("blueprint_tags").select("blueprint_id").in("tag_id", tagRows.map(x => x.id))) : [],
      furnitureRows.length ? unwrap(api.from("blueprint_furniture").select("blueprint_id").in("furniture_id", furnitureRows.map(x => x.id))) : []
    ]);
    const extraIds = [...new Set([...tagLinks, ...furnitureLinks].map(x => x.blueprint_id))];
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
    tag_links:blueprint_tags(tag:tags(id,name)),
    furniture_links:blueprint_furniture(quantity,furniture:furniture(id,code,name,unit_price,currency,is_active))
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

export async function getFurnitureCategories() {
  return await unwrap(
    requireClient().from("categories").select("id,name,slug,sort_order")
      .eq("scope", "furniture").eq("is_active", true).order("sort_order")
  );
}

export async function listActiveFurniture({ search = "", categoryId = "" } = {}) {
  let query = requireClient().from("furniture")
    .select("id,code,name,category_id,unit_price,currency,image_path,category:categories(name)")
    .eq("is_active", true).order("name");
  if (categoryId) query = query.eq("category_id", categoryId);
  if (search.trim()) query = query.ilike("name", `%${search.trim()}%`);
  return await unwrap(query);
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


export async function adminListBlueprints() {
  const api = requireClient();
  const rows = await unwrap(api.from("blueprints").select(`
    id,title,author,source_url,blueprint_code,notes,category_id,status,created_at,updated_at,
    category:categories(id,name),
    images:blueprint_images(id,object_path,alt_text,sort_order,is_cover),
    tag_links:blueprint_tags(tag_id),
    furniture_links:blueprint_furniture(furniture_id,quantity)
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
  return await unwrap(requireClient().from("tags").select("id,name").order("name"));
}

export async function adminListFurniture() {
  return await unwrap(requireClient().from("furniture")
    .select("id,code,name,category_id,subcategory,set_name,acquisition_method,unit_price,currency,image_path,is_active,category:categories(name)")
    .order("code"));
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

export async function adminSaveFurniture({ id, name, category_id, subcategory = null, set_name = null, acquisition_method = null, unit_price = null, currency = "other", is_active = true }) {
  const api = requireClient();
  const values = {
    name: name.trim(), category_id, subcategory, set_name, acquisition_method,
    unit_price: unit_price === "" || unit_price === null ? null : Number(unit_price),
    currency, is_active,
  };
  const query = id
    ? api.from("furniture").update(values).eq("id", id).select().single()
    : api.from("furniture").insert(values).select().single();
  return await unwrap(query);
}

export async function adminDeleteBlueprint(id) {
  const api = requireClient();
  const images = await unwrap(api.from("blueprint_images").select("object_path").eq("blueprint_id", id));
  await unwrap(api.from("blueprints").delete().eq("id", id));
  if (images.length) {
    await api.storage.from("catalog-images").remove(images.map(image => image.object_path));
  }
}

export async function adminImportFurnitureRows(rows, chunkSize = 50) {
  const api = requireClient();
  const inserted = [];
  const failures = [];
  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const { data, error } = await api.from("furniture").insert(chunk).select("id,code,name");
    if (error) {
      failures.push({ names: chunk.map(row => row.name), message: error.message });
    } else {
      inserted.push(...data);
    }
  }
  return { inserted, failures };
}

export async function adminDeleteFurniture(id) {
  const api = requireClient();
  const usage = await unwrap(api.from("blueprint_furniture").select("blueprint_id").eq("furniture_id", id).limit(1));
  if (usage.length) throw new Error("這件家具仍被藍圖使用，請先停用，不可直接刪除。");
  await unwrap(api.from("furniture").delete().eq("id", id));
}

export async function adminSaveBlueprint({ id, title, author, source_url, blueprint_code, notes, category_id, status, tagIds = [], furnitureItems = [], newImages = [], imageOrder = [], coverImageId = null, deleteImageIds = [] }) {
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
    await uploadBlueprintImage(path, image.blob, "image/webp");
    try {
      const row = await unwrap(api.from("blueprint_images").insert({
        blueprint_id: blueprintId, object_path: path,
        alt_text: image.altText || null,
        sort_order: currentImages.length + index,
        is_cover: false,
      }).select("id,object_path,is_cover,sort_order").single());
      uploadedRows.push(row);
    } catch (error) {
      await deleteBlueprintImage(path).catch(() => {});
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
  if (!chosenCover) {
    throw new Error("每張藍圖都需要封面圖片，請先上傳並指定封面。");
  }

  // Clear the previous cover before assigning another one (partial unique index).
  if (currentImages.some(image => image.is_cover)) {
    await unwrap(api.from("blueprint_images").update({ is_cover: false })
      .eq("blueprint_id", blueprintId).eq("is_cover", true));
  }
  if (chosenCover) {
    await unwrap(api.from("blueprint_images").update({ is_cover: true })
      .eq("id", chosenCover).eq("blueprint_id", blueprintId));
  }
  for (let index = 0; index < orderedIds.length; index++) {
    await unwrap(api.from("blueprint_images").update({ sort_order: index })
      .eq("id", orderedIds[index]).eq("blueprint_id", blueprintId));
  }
  for (const imageId of removed) {
    const image = allImages.find(item => item.id === imageId);
    if (!image) continue;
    await unwrap(api.from("blueprint_images").delete().eq("id", imageId));
    await deleteBlueprintImage(image.object_path).catch(() => {});
  }

  await unwrap(api.from("blueprint_tags").delete().eq("blueprint_id", blueprintId));
  if (tagIds.length) {
    await unwrap(api.from("blueprint_tags").insert(tagIds.map(tag_id => ({
      blueprint_id: blueprintId, tag_id,
    }))));
  }

  await unwrap(api.from("blueprint_furniture").delete().eq("blueprint_id", blueprintId));
  const validFurniture = furnitureItems.filter(item => item.furniture_id && Number(item.quantity) > 0);
  if (validFurniture.length) {
    await unwrap(api.from("blueprint_furniture").insert(validFurniture.map(item => ({
      blueprint_id: blueprintId,
      furniture_id: item.furniture_id,
      quantity: Number(item.quantity),
    }))));
  }

  // Publish only after all metadata and a cover image are safely registered.
  await unwrap(api.from("blueprints").update({ status }).eq("id", blueprintId));
  return blueprintId;
}

export function getConfigurationStatus() {
  return { configured: isSupabaseConfigured };
}
