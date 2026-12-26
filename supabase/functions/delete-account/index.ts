// Deletes only the currently authenticated user's account.
// The service-role key is read from the Edge Function runtime and is never exposed to browsers.
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://kazuna321.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

function jsonResponse(body: Record<string, unknown>, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
    },
  });
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin") ?? "";
  if (!allowedOrigins.has(origin)) {
    return new Response("Origin not allowed", { status: 403 });
  }

  if (request.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin",
      },
    });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, origin);
  }

  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) {
    return jsonResponse({ error: "請先登入，再刪除帳號。" }, 401, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("Account deletion function is missing required runtime secrets.");
    return jsonResponse({ error: "帳號刪除服務尚未完成伺服器設定。" }, 503, origin);
  }

  try {
    const accessToken = authorization.slice("Bearer ".length);
    const callerClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await callerClient.auth.getUser(accessToken);
    if (userError || !userData.user) {
      return jsonResponse({ error: "登入狀態已失效，請重新登入後再試。" }, 401, origin);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // There is a single administrator. Never allow the only admin to remove
    // their own role/account through the ordinary account settings screen.
    const { data: role, error: roleError } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id)
      .maybeSingle();
    if (roleError) {
      console.error("Could not verify account role before deletion:", roleError.message);
      return jsonResponse({ error: "目前無法確認帳號權限，為保護資料，暫時不能刪除。" }, 503, origin);
    }
    if (role?.role === "admin") {
      return jsonResponse({
        error: "這是資料庫管理員帳號。請先安全移交管理員權限，再處理帳號刪除。",
      }, 409, origin);
    }

    // The target ID comes only from the validated bearer token, never request data.
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(userData.user.id);
    if (deleteError) {
      console.error("Auth user deletion failed:", deleteError.message);
      return jsonResponse({ error: "帳號刪除失敗，請稍後再試或聯絡管理員。" }, 500, origin);
    }

    return jsonResponse({ success: true }, 200, origin);
  } catch (error) {
    console.error("Unexpected account deletion error:", error);
    return jsonResponse({ error: "帳號刪除時發生錯誤，請稍後再試。" }, 500, origin);
  }
});
