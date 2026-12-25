import {
  isSupabaseConfigured, getSession, ensureAnonymousSession,
  signUpWithEmail, signInWithEmail, signOut, sendPasswordReset,
  updatePassword, getAdminStatus, listMfaFactors, challengeMfa, verifyMfa,
  getConfigurationStatus
} from "./browser-client.js";

const root = document.getElementById("accountPanel");
if (!root) {
  // No account panel in this page version; the data client remains available for later features.
} else {
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[ch]);
  const field = (id, label, type = "text", autocomplete = "") =>
    `<label class="block text-sm font-semibold text-[#414C3D]">${label}
      <input id="${id}" type="${type}" ${autocomplete ? `autocomplete="${autocomplete}"` : ""}
        class="mt-1.5 w-full rounded-xl border border-[#D5DFD0] bg-white px-3 py-2.5 text-sm"
        required />
    </label>`;
  const button = (id, label, secondary = false) =>
    `<button id="${id}" type="button" class="rounded-xl px-4 py-2.5 text-sm font-bold ${secondary ? "border border-[#91A98D] text-[#58775D] bg-white" : "bg-[#58775D] text-white"}">${label}</button>`;

  root.innerHTML = `
    <div class="rounded-2xl border border-[#E8D69E] bg-[#FFF9E8] p-4 mb-4">
      <div class="font-bold text-[#6B5A2C]">雲端帳號功能尚未啟用</div>
      <p id="supabaseConfigHint" class="text-sm text-[#827568] mt-1">尚未設定 Supabase 專案。完成免費專案設定後，這裡就能使用匿名收藏與帳號同步。</p>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <section class="rounded-2xl border border-[#E7EEDF] bg-[#FBFCF8] p-4 space-y-3">
        <h3 class="font-bold text-[#414C3D]">建立帳號／綁定匿名收藏</h3>
        <p class="text-xs leading-5 text-[#827568]">如果目前使用匿名收藏，使用新電子郵件註冊會保留同一個帳號與收藏。</p>
        ${field("accountEmail","電子郵件","email","email")}
        ${field("accountPassword","密碼","password","new-password")}
        ${button("accountSignUp","註冊／綁定電子郵件")}
      </section>
      <section class="rounded-2xl border border-[#E7EEDF] bg-[#FBFCF8] p-4 space-y-3">
        <h3 class="font-bold text-[#414C3D]">登入既有帳號</h3>
        ${field("loginEmail","電子郵件","email","username")}
        ${field("loginPassword","密碼","password","current-password")}
        <div class="flex flex-wrap gap-2">${button("accountSignIn","登入")}${button("accountReset","忘記密碼",true)}</div>
      </section>
    </div>
    <section id="accountSession" class="rounded-2xl border border-[#E7EEDF] bg-white p-4 mt-4 space-y-2">
      <div class="font-bold text-[#414C3D]">目前狀態</div>
      <p id="accountSessionText" class="text-sm text-[#827568]">正在確認設定……</p>
      <div id="accountSessionActions" class="flex flex-wrap gap-2"></div>
    </section>
    <p id="accountMessage" role="status" aria-live="polite" class="text-sm mt-3 text-[#58775D]"></p>
  `;

  const $ = id => document.getElementById(id);
  const message = (text, error = false) => {
    $("accountMessage").textContent = text;
    $("accountMessage").className = "text-sm mt-3 " + (error ? "text-[#A34E48]" : "text-[#58775D]");
  };
  const busy = (ids, state) => ids.forEach(id => { if ($(id)) $(id).disabled = state; });
  const email = id => $(id).value.trim();
  const password = id => $(id).value;

  async function refreshSession() {
    if (!isSupabaseConfigured) {
      $("accountSessionText").textContent = "尚未連接雲端資料庫。花朵計算器仍可離線使用。";
      $("supabaseConfigHint").textContent = "目前使用範例設定，沒有任何雲端資料會被傳送。";
      return;
    }
    try {
      const session = await getSession();
      if (!session) {
        $("accountSessionText").textContent = "尚未登入。瀏覽公開藍圖不需要帳號；第一次收藏時會自動建立匿名帳號。";
        $("accountSessionActions").innerHTML = button("accountGuest","以匿名身分開始收藏",true);
        $("accountGuest").addEventListener("click", async () => {
          try { await ensureAnonymousSession(); message("匿名收藏已啟用。"); await refreshSession(); }
          catch (e) { message(e.message, true); }
        });
        return;
      }
      const user = session.user;
      const admin = await getAdminStatus();
      $("accountSessionText").textContent =
        (user.is_anonymous ? "匿名使用中" : "已登入") +
        (user.email ? " · " + user.email : "") +
        (admin.isAdmin ? " · 管理員" : "");
      const actions = [];
      if (!user.is_anonymous) actions.push(button("accountChangePassword","變更密碼",true));
      actions.push(button("accountLogout","登出",true));
      $("accountSessionActions").innerHTML = actions.join("");
      $("accountLogout")?.addEventListener("click", async () => {
        try { await signOut(); message("已登出。"); await refreshSession(); }
        catch (e) { message(e.message, true); }
      });
      $("accountChangePassword")?.addEventListener("click", async () => {
        const next = prompt("請輸入新的密碼（至少 6 個字元）：");
        if (!next) return;
        try { await updatePassword(next); message("密碼已更新。"); }
        catch (e) { message(e.message, true); }
      });
      if (admin.needsMfa) {
        const mfa = document.createElement("div");
        mfa.className = "mt-3 p-3 rounded-xl bg-[#FFF9E8] text-sm";
        mfa.textContent = "此帳號需要完成雙重驗證，才能進入管理員功能。";
        $("accountSession").appendChild(mfa);
        const factors = await listMfaFactors();
        const factor = (factors.totp || []).find(item => item.status === "verified");
        if (factor) {
          const start = document.createElement("button");
          start.type = "button"; start.className = "mt-2 rounded-xl px-4 py-2 bg-[#58775D] text-white font-bold";
          start.textContent = "輸入驗證碼";
          start.addEventListener("click", async () => {
            try {
              const challenge = await challengeMfa(factor.id);
              const code = prompt("請輸入驗證器 App 顯示的 6 位數驗證碼：");
              if (!code) return;
              await verifyMfa(factor.id, challenge.id, code);
              message("雙重驗證完成。"); await refreshSession();
            } catch (e) { message(e.message, true); }
          });
          mfa.appendChild(start);
        }
      }
      if (admin.isAdmin) {
        const adminArea = document.createElement("div");
        adminArea.className = "mt-3 rounded-xl border border-[#D5DFD0] bg-[#FBFCF8] p-3";
        adminArea.innerHTML = '<p class="text-sm font-bold text-[#58775D]">管理員權限已由資料庫確認。</p><button id="openAdminConsole" type="button" class="mt-2 rounded-xl bg-[#58775D] text-white px-4 py-2.5 text-sm font-bold">開啟管理後台</button>';
        $("accountSession").appendChild(adminArea);
      }
    } catch (e) {
      message(e.message, true);
    }
  }

  $("accountSignUp").addEventListener("click", async () => {
    busy(["accountSignUp","accountSignIn"], true);
    try {
      const result = await signUpWithEmail(email("accountEmail"), password("accountPassword"));
      message(result.user?.identities?.length === 0
        ? "這個電子郵件可能已註冊，請改用登入。"
        : "註冊／綁定請求已送出。若 Supabase 專案要求驗證，請查看電子郵件。");
      await refreshSession();
    } catch (e) { message(e.message, true); }
    finally { busy(["accountSignUp","accountSignIn"], false); }
  });
  $("accountSignIn").addEventListener("click", async () => {
    busy(["accountSignUp","accountSignIn"], true);
    try {
      await signInWithEmail(email("loginEmail"), password("loginPassword"));
      message("登入成功；若原本有匿名收藏，已嘗試合併至此帳號。");
      await refreshSession();
    } catch (e) { message(e.message, true); }
    finally { busy(["accountSignUp","accountSignIn"], false); }
  });
  $("accountReset").addEventListener("click", async () => {
    try {
      const address = email("loginEmail") || email("accountEmail");
      if (!address) { message("請先輸入電子郵件。", true); return; }
      await sendPasswordReset(address);
      message("如果這個電子郵件已註冊，系統會寄送密碼重設信。");
    } catch (e) { message(e.message, true); }
  });

  refreshSession();
}
