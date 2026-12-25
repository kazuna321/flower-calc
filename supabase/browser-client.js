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
  const assurance = await unwrap(api.auth.mfa.getAuthenticatorAssuranceLevel());
  if (assurance.currentLevel !== "aal2") {
    return { isAdmin: false, needsMfa: assurance.nextLevel === "aal2" };
  }
  const isAdmin = await unwrap(api.rpc("is_current_user_admin"));
  return { isAdmin: Boolean(isAdmin), needsMfa: false };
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
  return await unwrap(requireClient().from("tags").select("id,name").order("name"));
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

export function getConfigurationStatus() {
  return { configured: isSupabaseConfigured };
}
