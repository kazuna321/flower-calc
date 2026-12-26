import {
  isSupabaseConfigured, listBlueprintCategories, listBlueprintTags,
  listPublicBlueprints, getFavoriteBlueprintIds, setFavorite,
  getPublicBlueprintDetail, listFavorites, ensureAnonymousSession
} from "./browser-client.js";

const $ = id => document.getElementById(id);
const state = {
  category: "", tags: new Set(), search: "", offset: 0, limit: 24,
  rows: [], favorites: [], favoriteIds: new Set(), categories: [], tagsList: [],
  loading: false, loadRequestId: 0, favoriteRequestId: 0, detailRequestId: 0, hasMore: true, activeDetail: null, favoriteCategory: "", favoriteTags: new Set()
};
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
})[ch]);
const money = (value, currency) => value == null ? "價格未知" :
  (currency === "coins" ? "星星幣 " : currency === "footprints" ? "足跡 " : (currency || "") + " ") +
  Number(value).toLocaleString("zh-TW");
const safeHttpUrl = value => { try { const url = new URL(value); return ["https:","http:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } };
const coverOf = row => (row.images || []).find(img => img.is_cover && img.url) ||
  (row.images || []).find(img => img.url);
const status = (id, text, error = false) => {
  const el = $(id);
  if (el) { el.textContent = text; el.className = "text-sm mt-4 " + (error ? "text-[#A34E48]" : "text-[#827568]"); }
};

function renderCategoryFilters() {
  const host = $("blueprintCategories");
  if (!host) return;
  const items = [{id:"",name:"全部分類"}, ...state.categories];
  host.innerHTML = items.map(item => `<button type="button" data-category="${esc(item.id)}"
    class="rounded-full border min-h-10 px-3 py-2 text-xs font-bold ${state.category===item.id ? "bg-[#58775D] text-white border-[#58775D]" : "bg-white text-[#58775D] border-[#D5DFD0]"}">${esc(item.name)}</button>`).join("");
  host.querySelectorAll("[data-category]").forEach(btn => btn.addEventListener("click", () => {
    state.category = btn.dataset.category; state.offset = 0; state.rows = []; state.hasMore = true;
    renderCategoryFilters(); loadBlueprints(true);
  }));
}
function renderTagFilters() {
  const host = $("blueprintTags");
  if (!host) return;
  host.innerHTML = state.tagsList.length ? state.tagsList.map(tag => `<button type="button" data-tag="${esc(tag.id)}"
    class="rounded-full border min-h-10 px-3 py-2 text-xs ${state.tags.has(tag.id) ? "bg-[#E7EEDF] border-[#91A98D] text-[#414C3D] font-bold" : "bg-white border-[#D5DFD0] text-[#827568]"}">${esc(tag.name)}</button>`).join("") : '<span class="text-xs text-[#827568]">目前沒有可用標籤。</span>';
  host.querySelectorAll("[data-tag]").forEach(btn => btn.addEventListener("click", () => {
    const id = btn.dataset.tag;
    state.tags.has(id) ? state.tags.delete(id) : state.tags.add(id);
    state.offset = 0; state.rows = []; state.hasMore = true;
    renderTagFilters(); loadBlueprints(true);
  }));
}
function renderFavoriteFilters() {
  const categories=$("favoriteCategories"), tags=$("favoriteTags");
  if(categories) {
    categories.innerHTML=[{id:"",name:"全部分類"},...state.categories].map(item=>
      `<button type="button" data-fav-category="${esc(item.id)}" class="rounded-full border min-h-10 px-3 py-2 text-xs font-bold ${state.favoriteCategory===item.id?"bg-[#58775D] text-white border-[#58775D]":"bg-white text-[#58775D] border-[#D5DFD0]"}">${esc(item.name)}</button>`
    ).join("");
    categories.querySelectorAll("[data-fav-category]").forEach(btn=>btn.addEventListener("click",()=>{
      state.favoriteCategory=btn.dataset.favCategory; renderFavoriteFilters(); renderFavorites();
    }));
  }
  if(tags) {
    tags.innerHTML=state.tagsList.length?state.tagsList.map(tag=>
      `<button type="button" data-fav-tag="${esc(tag.id)}" class="rounded-full border min-h-10 px-3 py-2 text-xs ${state.favoriteTags.has(tag.id)?"bg-[#E7EEDF] border-[#91A98D] text-[#414C3D] font-bold":"bg-white border-[#D5DFD0] text-[#827568]"}">${esc(tag.name)}</button>`
    ).join(""):'<span class="text-xs text-[#827568]">目前沒有可用標籤。</span>';
    tags.querySelectorAll("[data-fav-tag]").forEach(btn=>btn.addEventListener("click",()=>{
      const id=btn.dataset.favTag; state.favoriteTags.has(id)?state.favoriteTags.delete(id):state.favoriteTags.add(id);
      renderFavoriteFilters(); renderFavorites();
    }));
  }
}
function cardMarkup(row, favoritePage = false) {
  const cover = coverOf(row);
  const tags = (row.tag_links || []).map(link => link.tag?.name).filter(Boolean);
  const favorite = state.favoriteIds.has(row.id);
  return `<article class="rounded-2xl overflow-hidden border border-[#E7EEDF] bg-white shadow-sm flex flex-col">
    <button type="button" data-open="${esc(row.id)}" class="text-left">
      ${cover?.url ? `<img data-card-cover src="${esc(cover.url)}" alt="${esc(cover.alt_text || row.title)}" loading="lazy" class="w-full aspect-[4/3] object-cover bg-[#E7EEDF]">` : '<div class="w-full aspect-[4/3] bg-[#E7EEDF] flex items-center justify-center text-4xl">🌿</div>'}
      <div class="p-3 pb-1"><div class="text-[11px] text-[#827568]">${esc(row.category?.name || "未分類")}</div>
        <h3 class="font-black text-[#414C3D] mt-1">${esc(row.title)}</h3>
        <div class="flex flex-wrap gap-1 mt-2">${tags.slice(0,4).map(tag=>`<span class="rounded-full bg-[#F1F4EB] px-2 py-1 text-[10px] text-[#58775D]">${esc(tag)}</span>`).join("")}</div>
      </div>
    </button>
    <div class="mt-auto px-3 pb-3 pt-2 flex items-center justify-between gap-2">
      <span class="text-[11px] text-[#827568]">${new Date(row.created_at).toLocaleDateString("zh-TW")}</span>
      <button type="button" data-favorite="${esc(row.id)}" aria-pressed="${favorite}" class="rounded-full border px-3 py-1.5 text-xs font-bold ${favorite ? "bg-[#F8E9E6] border-[#E9C6C2] text-[#A34E48]" : "bg-white border-[#D5DFD0] text-[#58775D]"}">${favorite ? "♥ 已收藏" : "♡ 收藏"}</button>
    </div>
  </article>`;
}
function bindCards(host) {
  host.querySelectorAll("img[data-card-cover]").forEach(img => img.addEventListener("error", () => {
    const fallback = document.createElement("div");
    fallback.className = "w-full aspect-[4/3] bg-[#E7EEDF] flex items-center justify-center text-4xl";
    fallback.setAttribute("role", "img");
    fallback.setAttribute("aria-label", "藍圖圖片暫時無法載入");
    fallback.textContent = "🌿";
    img.replaceWith(fallback);
  }, { once: true }));
  host.querySelectorAll("[data-open]").forEach(btn => btn.addEventListener("click", () => openDetail(btn.dataset.open)));
  host.querySelectorAll("[data-favorite]").forEach(btn => btn.addEventListener("click", async () => {
    const id = btn.dataset.favorite, old = state.favoriteIds.has(id), next = !old;
    btn.disabled = true;
    try {
      await setFavorite(id, next);
      next ? state.favoriteIds.add(id) : state.favoriteIds.delete(id);
      btn.setAttribute("aria-pressed", String(next));
      btn.textContent = next ? "♥ 已收藏" : "♡ 收藏";
      btn.className = "rounded-full border px-3 py-1.5 text-xs font-bold " +
        (next ? "bg-[#F8E9E6] border-[#E9C6C2] text-[#A34E48]" : "bg-white border-[#D5DFD0] text-[#58775D]");
      if (host.id === "favoriteGrid" && !next) {
        state.favorites = state.favorites.filter(row => row.id !== id);
        renderFavorites();
      } else if ($("favoriteGrid") && !$("favoriteGrid").classList.contains("hidden")) {
        renderFavorites();
      }
      if (state.activeDetail?.id === id) renderDetail(state.activeDetail);
    } catch (error) {
      status(host.id === "favoriteGrid" ? "favoriteStatus" : "blueprintStatus", "收藏未能更新：" + error.message, true);
    } finally { btn.disabled = false; }
  }));
}
function renderBlueprints() {
  const host = $("blueprintGrid");
  if (!host) return;
  host.innerHTML = state.rows.length ? state.rows.map(row=>cardMarkup(row)).join("") :
    '<div class="col-span-full rounded-2xl border border-dashed border-[#D5DFD0] bg-[#FBFCF8] p-8 text-center text-sm text-[#827568]">目前沒有符合條件的公開藍圖。</div>';
  bindCards(host);
  $("blueprintMore")?.classList.toggle("hidden", !state.hasMore);
}
async function loadBlueprints(reset = false) {
  if (!isSupabaseConfigured) {
    status("blueprintStatus","雲端資料庫尚未設定。完成免費 Supabase 設定後，這裡就會載入公開藍圖。");
    return;
  }
  // A new filter/search request supersedes any older in-flight request.
  // Pagination remains blocked while the current request is still loading.
  if (state.loading && !reset) return;
  if (reset) { state.offset = 0; state.rows = []; state.hasMore = true; }
  const requestId = ++state.loadRequestId;
  const requestOffset = state.offset;
  state.loading = true;
  status("blueprintStatus","正在載入公開藍圖……");
  try {
    const batch = await listPublicBlueprints({
      search: state.search, categoryId: state.category,
      tagIds: [...state.tags], limit: state.limit, offset: requestOffset
    });
    if (requestId !== state.loadRequestId) return;
    state.rows = reset ? batch : [...state.rows, ...batch];
    state.offset = requestOffset + batch.length;
    state.hasMore = batch.length === state.limit;
    renderBlueprints();
    status("blueprintStatus",`目前顯示 ${state.rows.length} 筆藍圖。`);
  } catch (error) {
    if (requestId === state.loadRequestId) {
      status("blueprintStatus","藍圖載入失敗：" + error.message,true);
    }
  } finally {
    if (requestId === state.loadRequestId) state.loading = false;
  }
}
async function refreshFavorites() {
  const requestId = ++state.favoriteRequestId;
  if (!isSupabaseConfigured) {
    status("favoriteStatus","雲端資料庫尚未設定。完成免費 Supabase 設定後，匿名收藏與跨裝置同步即可使用。");
    return;
  }
  status("favoriteStatus","正在載入收藏……");
  try {
    await ensureAnonymousSession();
    if (requestId !== state.favoriteRequestId) return;
    const links = await listFavorites();
    const rows = await Promise.all(links.map(async link => {
      const detail = await getPublicBlueprintDetail(link.blueprint_id);
      return detail ? { ...detail, favorited_at: link.created_at } : null;
    }));
    if (requestId !== state.favoriteRequestId) return;
    state.favorites = rows.filter(Boolean);
    state.favoriteIds = new Set(state.favorites.map(row=>row.id));
    renderFavorites();
  } catch (error) {
    if (requestId === state.favoriteRequestId) status("favoriteStatus","收藏載入失敗：" + error.message,true);
  }
}
function renderFavorites() {
  const host = $("favoriteGrid");
  if (!host) return;
  const term = ($("favoriteSearch")?.value || "").trim().toLocaleLowerCase();
  const rows = state.favorites.filter(row =>
    (!state.favoriteCategory || row.category?.id===state.favoriteCategory) &&
    (!state.favoriteTags.size || (row.tag_links||[]).some(link=>state.favoriteTags.has(link.tag?.id))) &&
    [row.title,row.author,row.notes,
      ...(row.tag_links||[]).map(x=>x.tag?.name),
      ].join(" ").toLocaleLowerCase().includes(term)
  );
  host.innerHTML = rows.length ? rows.map(row=>cardMarkup(row,true)).join("") :
    '<div class="col-span-full rounded-2xl border border-dashed border-[#D5DFD0] bg-[#FBFCF8] p-8 text-center text-sm text-[#827568]">還沒有收藏符合條件的藍圖。到藍圖圖鑑看看吧！</div>';
  bindCards(host);
  status("favoriteStatus",`共收藏 ${state.favorites.length} 筆藍圖。`);
}
async function openDetail(id) {
  if (!isSupabaseConfigured) return;
  const requestId = ++state.detailRequestId;
  try {
    const row = await getPublicBlueprintDetail(id);
    if (requestId !== state.detailRequestId) return;
    if (!row) { status("blueprintStatus","這筆藍圖目前無法公開瀏覽。",true); return; }
    state.activeDetail = row;
    renderDetail(row);
    $("blueprintDetailModal").classList.remove("hidden");
    document.body.classList.add("overflow-hidden");
    history.replaceState(null,"",location.pathname+location.search+"#blueprint="+encodeURIComponent(id));
  } catch (error) { if (requestId === state.detailRequestId) status("blueprintStatus","藍圖詳細資料載入失敗："+error.message,true); }
}
let imageViewer = null, viewerImages = [], viewerIndex = 0, viewerTouchStart = 0, viewerReturnFocus = null;
function ensureImageViewer() {
  if (imageViewer) return;
  imageViewer = document.createElement("div");
  imageViewer.className = "hidden fixed inset-0 z-[130] bg-black/95 p-3 sm:p-6 flex items-center justify-center";
  imageViewer.setAttribute("role", "dialog");
  imageViewer.setAttribute("aria-modal", "true");
  imageViewer.setAttribute("aria-label", "藍圖圖片檢視");
  imageViewer.innerHTML = '<button type="button" data-viewer-close class="absolute top-3 right-3 z-10 w-10 h-10 rounded-full bg-white/15 text-white text-2xl" aria-label="關閉圖片">×</button><button type="button" data-viewer-prev class="absolute left-2 sm:left-5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 text-white text-2xl" aria-label="上一張圖片">‹</button><figure class="w-full h-full flex flex-col items-center justify-center gap-3"><img data-viewer-image class="max-h-[82vh] max-w-full object-contain rounded-lg" alt=""><figcaption data-viewer-caption class="text-sm text-white/80 text-center"></figcaption></figure><button type="button" data-viewer-next class="absolute right-2 sm:right-5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 text-white text-2xl" aria-label="下一張圖片">›</button>';
  document.body.appendChild(imageViewer);
  imageViewer.querySelector("[data-viewer-image]").addEventListener("error", () => {
    imageViewer.querySelector("[data-viewer-caption]").textContent = "圖片暫時無法載入，請稍後重新開啟。";
  });
  imageViewer.querySelector("[data-viewer-close]").addEventListener("click", closeImageViewer);
  imageViewer.addEventListener("click", event => { if (event.target === imageViewer) closeImageViewer(); });
  imageViewer.querySelector("[data-viewer-prev]").addEventListener("click", () => moveViewer(-1));
  imageViewer.querySelector("[data-viewer-next]").addEventListener("click", () => moveViewer(1));
  imageViewer.addEventListener("touchstart", event => { viewerTouchStart = event.changedTouches[0]?.clientX || 0; }, { passive: true });
  imageViewer.addEventListener("touchend", event => { const delta = (event.changedTouches[0]?.clientX || 0) - viewerTouchStart; if (Math.abs(delta) > 55) moveViewer(delta < 0 ? 1 : -1); }, { passive: true });
}
function renderImageViewer() {
  if (!imageViewer || !viewerImages.length) return;
  const image = viewerImages[viewerIndex];
  imageViewer.querySelector("[data-viewer-image]").src = image.url;
  imageViewer.querySelector("[data-viewer-image]").alt = image.alt_text || state.activeDetail?.title || "藍圖圖片";
  imageViewer.querySelector("[data-viewer-caption]").textContent = viewerImages.length > 1 ? (viewerIndex + 1) + " / " + viewerImages.length : "藍圖圖片";
  imageViewer.querySelector("[data-viewer-prev]").classList.toggle("hidden", viewerImages.length < 2);
  imageViewer.querySelector("[data-viewer-next]").classList.toggle("hidden", viewerImages.length < 2);
}
function openImageViewer(images, index) {
  viewerReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  viewerImages = images; viewerIndex = index; ensureImageViewer(); renderImageViewer();
  imageViewer.classList.remove("hidden"); document.body.classList.add("overflow-hidden");
  imageViewer.querySelector("[data-viewer-close]").focus();
}
function moveViewer(direction) {
  if (!viewerImages.length) return;
  viewerIndex = (viewerIndex + direction + viewerImages.length) % viewerImages.length; renderImageViewer();
}
function closeImageViewer() {
  if (!imageViewer || imageViewer.classList.contains("hidden")) return;
  imageViewer.classList.add("hidden");
  if ($("blueprintDetailModal") && !$("blueprintDetailModal").classList.contains("hidden")) document.body.classList.add("overflow-hidden");
  else document.body.classList.remove("overflow-hidden");
  if (viewerReturnFocus?.isConnected) viewerReturnFocus.focus();
  viewerReturnFocus = null;
}
function renderDetail(row) {
  const host = $("blueprintDetailBody");
  const images = (row.images||[]).filter(img=>img.url);
  const tags = (row.tag_links||[]).map(link=>link.tag?.name).filter(Boolean);
  const favorite = state.favoriteIds.has(row.id);
  $("blueprintDetailTitle").textContent = row.title;
  host.innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${images.map((img,index)=>`<button type="button" data-detail-image="${index}" class="block w-full overflow-hidden rounded-xl focus:outline-none focus:ring-2 focus:ring-[#58775D]" aria-label="放大檢視第 ${index+1} 張圖片"><img data-detail-image-content src="${esc(img.url)}" alt="${esc(img.alt_text||row.title)}" loading="lazy" class="w-full aspect-[4/3] object-cover rounded-xl bg-[#E7EEDF]"></button>`).join("") || '<div class="aspect-[4/3] rounded-xl bg-[#E7EEDF] flex items-center justify-center text-5xl">🌿</div>'}</div>
    <div class="flex flex-wrap gap-2 mt-4 items-center"><span class="text-xs rounded-full bg-[#E7EEDF] px-3 py-1 text-[#58775D]">${esc(row.category?.name||"未分類")}</span>${tags.map(tag=>`<span class="text-xs rounded-full bg-white border border-[#D5DFD0] px-3 py-1 text-[#827568]">${esc(tag)}</span>`).join("")}</div>
    <div class="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
      <div><span class="text-xs text-[#827568]">作者</span><p class="font-semibold text-[#414C3D]">${esc(row.author||"未提供")}</p></div>
      <div><span class="text-xs text-[#827568]">建立日期</span><p class="font-semibold text-[#414C3D]">${new Date(row.created_at).toLocaleDateString("zh-TW")}</p></div>
    </div>
    ${row.blueprint_code ? `<div class="mt-4 rounded-xl bg-white border border-[#E7EEDF] p-3"><div class="text-xs text-[#827568]">藍圖代碼</div><div class="font-mono font-bold text-[#414C3D] mt-1">${esc(row.blueprint_code)}</div><button type="button" id="detailCopyCode" class="mt-2 text-xs font-bold text-[#58775D]">複製代碼</button></div>` : ""}
    ${row.notes ? `<div class="mt-4"><h3 class="font-bold text-[#414C3D]">備註</h3><p class="text-sm leading-7 whitespace-pre-wrap text-[#827568] mt-1">${esc(row.notes)}</p></div>` : ""}
    <div class="flex flex-wrap gap-2 mt-5">
      <button type="button" id="detailFavorite" class="rounded-xl px-4 py-2.5 text-sm font-bold ${favorite?"bg-[#F8E9E6] text-[#A34E48]":"bg-[#58775D] text-white"}">${favorite?"♥ 已收藏":"♡ 收藏藍圖"}</button>
      <button type="button" id="detailShare" class="rounded-xl border border-[#91A98D] bg-white px-4 py-2.5 text-sm font-bold text-[#58775D]">分享此藍圖</button>
      ${safeHttpUrl(row.source_url) ? `<a href="${esc(safeHttpUrl(row.source_url))}" target="_blank" rel="noopener noreferrer" class="rounded-xl border border-[#D5DFD0] bg-white px-4 py-2.5 text-sm font-bold text-[#58775D]">查看來源 ↗</a>` : ""}
    </div>`;
  host.querySelectorAll("img[data-detail-image-content]").forEach(img => img.addEventListener("error", () => {
    const fallback = document.createElement("div");
    fallback.className = "w-full aspect-[4/3] rounded-xl bg-[#E7EEDF] flex items-center justify-center text-4xl";
    fallback.setAttribute("role", "img");
    fallback.setAttribute("aria-label", "藍圖圖片暫時無法載入");
    fallback.textContent = "🌿";
    img.replaceWith(fallback);
  }, { once: true }));
  host.querySelectorAll("[data-detail-image]").forEach(btn => btn.addEventListener("click", () => openImageViewer(images, Number(btn.dataset.detailImage))));
  $("detailCopyCode")?.addEventListener("click",async()=>{
    try { await navigator.clipboard.writeText(row.blueprint_code); $("detailCopyCode").textContent="已複製"; }
    catch { status("blueprintStatus","無法自動複製，請手動選取代碼。",true); }
  });
  $("detailShare")?.addEventListener("click",async()=>{
    const url=location.origin+location.pathname+location.search+"#blueprint="+encodeURIComponent(row.id);
    try { await navigator.clipboard.writeText(url); $("detailShare").textContent="連結已複製"; }
    catch { prompt("請複製這個藍圖連結：",url); }
  });
  $("detailFavorite")?.addEventListener("click",async()=>{
    const old=state.favoriteIds.has(row.id), next=!old, btn=$("detailFavorite");
    btn.disabled=true;
    try {
      await setFavorite(row.id,next);
      next?state.favoriteIds.add(row.id):state.favoriteIds.delete(row.id);
      renderDetail(row);
      if (state.favorites.some(x=>x.id===row.id) && !next) {
        state.favorites=state.favorites.filter(x=>x.id!==row.id); renderFavorites();
      } else if (next && !state.favorites.some(x=>x.id===row.id)) {
        state.favorites.unshift(row); renderFavorites();
      }
      renderBlueprints();
    } catch(error) { status("blueprintStatus","收藏未能更新："+error.message,true); }
    finally { btn.disabled=false; }
  });
}
function closeDetail() {
  state.detailRequestId++;
  closeImageViewer();
  $("blueprintDetailModal")?.classList.add("hidden");
  document.body.classList.remove("overflow-hidden");
  if (location.hash.startsWith("#blueprint=")) history.replaceState(null,"",location.pathname+location.search);
  state.activeDetail=null;
}

if ($("blueprintGrid") || $("favoriteGrid")) {
  if (!isSupabaseConfigured) {
    status("blueprintStatus","尚未連接 Supabase。公開圖鑑會在完成免費資料庫設定後顯示內容。");
    status("favoriteStatus","尚未連接 Supabase。收藏功能會在完成免費資料庫設定後啟用。");
  } else {
    Promise.all([
      listBlueprintCategories().then(rows=>{state.categories=rows;renderCategoryFilters();renderFavoriteFilters();}).catch(e=>status("blueprintStatus",e.message,true)),
      listBlueprintTags().then(rows=>{state.tagsList=rows;renderTagFilters();renderFavoriteFilters();}).catch(()=>{})
    ]).then(()=>loadBlueprints(true));
    getFavoriteBlueprintIds().then(ids=>{state.favoriteIds=ids;renderBlueprints();}).catch(()=>{});
  }
  $("blueprintSearch")?.addEventListener("input",()=>{
    state.search=$("blueprintSearch").value;
    clearTimeout(window.__blueprintSearchTimer);
    window.__blueprintSearchTimer=setTimeout(()=>loadBlueprints(true),250);
  });
  $("blueprintClearFilters")?.addEventListener("click",()=>{
    state.category=""; state.tags.clear(); state.search=""; state.offset=0; state.rows=[]; state.hasMore=true;
    if($("blueprintSearch")) $("blueprintSearch").value="";
    renderCategoryFilters(); renderTagFilters(); loadBlueprints(true);
  });
  $("blueprintRefresh")?.addEventListener("click",()=>loadBlueprints(true));
  $("blueprintMore")?.addEventListener("click",()=>loadBlueprints(false));
  $("favoriteSearch")?.addEventListener("input",renderFavorites);
  $("blueprintDetailClose")?.addEventListener("click",closeDetail);
  $("blueprintDetailModal")?.addEventListener("click",event=>{if(event.target.id==="blueprintDetailModal")closeDetail();});
  document.addEventListener("keydown",event=>{ if (imageViewer && !imageViewer.classList.contains("hidden")) { if(event.key==="Escape") closeImageViewer(); else if(event.key==="ArrowLeft") moveViewer(-1); else if(event.key==="ArrowRight") moveViewer(1); else if(event.key==="Tab") { const focusable=[...imageViewer.querySelectorAll("button:not([disabled]):not(.hidden)")]; const first=focusable[0], last=focusable[focusable.length-1]; if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();} else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first?.focus();} } return; } if(event.key==="Escape")closeDetail(); });
  document.querySelectorAll(".island-nav [data-page], [data-go-page]").forEach(button=>{
    button.addEventListener("click",()=>{
      const page=button.dataset.page||button.dataset.goPage;
      if(page==="favorites") refreshFavorites();
      if(page==="blueprints") {
        getFavoriteBlueprintIds().then(ids=>{state.favoriteIds=ids;renderBlueprints();}).catch(error=>status("blueprintStatus","收藏狀態同步失敗："+error.message,true));
        if(!state.rows.length) loadBlueprints(true);
      }
    });
  });
  if (location.hash.startsWith("#blueprint=")) {
    const id=decodeURIComponent(location.hash.slice("#blueprint=".length));
    if(id) openDetail(id);
  }
}
