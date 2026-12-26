import {
  isSupabaseConfigured, getAdminStatus, adminListBlueprints, adminListAuditLogs,
  adminListCategories, adminListTags,
  adminSaveBlueprint, adminSaveCategory, adminSaveTag, adminDeleteTag,
  adminDeleteBlueprint, adminDeleteCategory
} from "./browser-client.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
})[ch]);
const cls = "rounded-xl border border-[#D5DFD0] bg-white px-3 py-2 text-sm w-full";
let modal, data = { blueprints: [], blueprintCategories: [], tags: [], auditLogs: [] };
let activeTab = "overview";

function statusLabel(status) {
  return ({ public: "公開", private: "私人", draft: "草稿" })[status] || status;
}
function button(label, id, secondary = false) {
  return `<button type="button" id="${id}" class="rounded-xl px-3 py-2 text-sm font-bold ${secondary ? "border border-[#91A98D] bg-white text-[#58775D]" : "bg-[#58775D] text-white"}">${label}</button>`;
}
async function runAdminMutation(buttonElement, action, successMessage, renderAfter) {
  if (!buttonElement || buttonElement.disabled) return;
  const originalText = buttonElement.textContent;
  buttonElement.disabled = true;
  buttonElement.textContent = "處理中…";
  try {
    await action();
  } catch (error) {
    say(error.message || "操作失敗，請稍後重試。", true);
    buttonElement.disabled = false;
    buttonElement.textContent = originalText;
    return;
  }
  try {
    await reload();
    renderAfter();
    say(successMessage);
  } catch (error) {
    say(`${successMessage}但重新載入資料失敗，請重新整理管理後台確認最新狀態。`, true);
    buttonElement.disabled = false;
    buttonElement.textContent = originalText;
  }
}

function field(label, id, value = "", type = "text", required = false) {
  return `<label class="block text-sm font-semibold text-[#414C3D]">${label}<input id="${id}" type="${type}" value="${esc(value)}" ${required ? "required" : ""} class="mt-1.5 ${cls}"></label>`;
}
function select(label, id, options, value = "") {
  return `<label class="block text-sm font-semibold text-[#414C3D]">${label}<select id="${id}" class="mt-1.5 ${cls}">${options.map(o => `<option value="${esc(o.value)}" ${o.value === value ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select></label>`;
}
function ensureModal() {
  if (modal) return;
  modal = document.createElement("div");
  modal.id = "starIslandAdminModal";
  modal.className = "hidden fixed inset-0 z-[120] bg-black/50 p-2 sm:p-5 overflow-y-auto";
  modal.innerHTML = `
    <div class="max-w-6xl mx-auto my-3 rounded-3xl bg-[#F8F5EA] shadow-2xl p-4 sm:p-6">
      <div class="flex items-start justify-between gap-3"><div><p class="text-xs font-bold tracking-widest text-[#58775D]">ADMIN CONSOLE</p><h2 class="text-2xl font-black mt-1">星嶼資料庫管理後台</h2><p class="text-xs text-[#827568] mt-1">只有完成雙重驗證的管理員可以操作。</p></div><button id="adminClose" class="w-9 h-9 rounded-full bg-white border border-[#D5DFD0] text-xl" aria-label="關閉">×</button></div>
      <nav id="adminTabs" class="flex flex-wrap gap-2 mt-5"></nav>
      <p id="adminStatus" role="status" aria-live="polite" class="text-sm text-[#827568] mt-4"></p>
      <div id="adminContent" class="mt-4"></div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelector("#adminClose").addEventListener("click", close);
  modal.addEventListener("click", e => { if (e.target === modal) close(); });
}
function close() { if (modal) modal.classList.add("hidden"); }
function say(text, error = false) {
  const el = modal?.querySelector("#adminStatus");
  if (el) { el.textContent = text; el.className = "text-sm mt-4 " + (error ? "text-[#A34E48]" : "text-[#58775D]"); }
}
function tabs() {
  const names = [["overview","總覽"],["blueprints","藍圖管理"],["categories","分類管理"],["tags","標籤管理"]];
  modal.querySelector("#adminTabs").innerHTML = names.map(([id,label]) =>
    `<button type="button" data-admin-tab="${id}" class="rounded-xl px-4 py-2 text-sm font-bold ${activeTab === id ? "bg-[#58775D] text-white" : "bg-white border border-[#D5DFD0] text-[#58775D]"}">${label}</button>`
  ).join("");
  modal.querySelectorAll("[data-admin-tab]").forEach(btn => btn.addEventListener("click", () => {
    activeTab = btn.dataset.adminTab; tabs(); renderTab();
  }));
}
async function reload() {
  const [blueprints, blueprintCategories, tags, auditLogs] = await Promise.all([
    adminListBlueprints(), adminListCategories("blueprint"), adminListTags(), adminListAuditLogs()
  ]);
  data = { blueprints, blueprintCategories, tags, auditLogs };
}
function renderTab() {
  if (activeTab === "overview") renderOverview();
  if (activeTab === "blueprints") renderBlueprintList();
  if (activeTab === "categories") renderCategories();
  if (activeTab === "tags") renderTags();
}
function renderOverview() {
  const publicCount = data.blueprints.filter(b => b.status === "public").length;
  const privateCount = data.blueprints.filter(b => b.status === "private").length;
  const draftCount = data.blueprints.filter(b => b.status === "draft").length;
  const cards = [
    ["公開藍圖",publicCount],["私人藍圖",privateCount],["草稿",draftCount],
    ["藍圖分類",data.blueprintCategories.length],["標籤",data.tags.length],
  ];
  modal.querySelector("#adminContent").innerHTML = `
    <h3 class="font-black text-lg">管理總覽</h3>
    <p class="text-xs text-[#827568] mt-1">快速查看資料庫內容與近期更新。</p>
    <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4">${cards.map(([label,value]) => `<div class="rounded-2xl bg-white border border-[#E7EEDF] p-4"><p class="text-xs text-[#827568]">${label}</p><p class="text-2xl font-black text-[#58775D] mt-1">${value}</p></div>`).join("")}</div>
    <div class="flex flex-wrap gap-2 mt-4">${button("＋ 新增藍圖","overviewNewBlueprint")}${button("管理分類","overviewCategories",true)}${button("管理標籤","overviewTags",true)}</div>
    <h4 class="font-bold mt-6 mb-2">最近更新的藍圖</h4>
    <div class="space-y-2">${data.blueprints.slice(0,5).map(b => `<div class="rounded-xl bg-white border border-[#E7EEDF] p-3 flex items-center justify-between gap-3"><div class="min-w-0"><p class="font-bold truncate">${esc(b.title)}</p><p class="text-xs text-[#827568]">${statusLabel(b.status)} · ${new Date(b.updated_at).toLocaleDateString("zh-TW")}</p></div><button data-overview-edit="${b.id}" class="text-sm font-bold text-[#58775D]">編輯</button></div>`).join("") || '<p class="text-sm text-[#827568]">尚無藍圖資料。</p>'}</div>
    <h4 class="font-bold mt-6 mb-2">最近管理紀錄</h4>
    <div class="space-y-2">${data.auditLogs.slice(0,8).map(log => `<div class="rounded-xl bg-white border border-[#E7EEDF] p-3"><p class="text-sm font-bold">${({INSERT:"新增",UPDATE:"修改",DELETE:"刪除"})[log.operation] || esc(log.operation)} · ${esc(log.entity_type)}</p><p class="text-xs text-[#827568] mt-1">${new Date(log.created_at).toLocaleString("zh-TW")} · ${esc(log.entity_id || "—")} · ${log.result === "success" ? "成功" : esc(log.result)}</p></div>`).join("") || '<p class="text-sm text-[#827568]">目前沒有管理紀錄。</p>'}</div>`;
  modal.querySelector("#overviewNewBlueprint").addEventListener("click", () => { activeTab="blueprints"; tabs(); renderBlueprintForm(); });
  for (const [id,tab] of [["overviewCategories","categories"],["overviewTags","tags"]]) {
    modal.querySelector("#"+id).addEventListener("click", () => { activeTab=tab; tabs(); renderTab(); });
  }
  modal.querySelectorAll("[data-overview-edit]").forEach(btn => btn.addEventListener("click", () => {
    activeTab="blueprints"; tabs(); renderBlueprintForm(data.blueprints.find(b => b.id === btn.dataset.overviewEdit));
  }));
}

function renderBlueprintList() {
  const categoryOptions = data.blueprintCategories.map(c =>
    `<option value="${esc(c.id)}">${esc(c.name)}</option>`
  ).join("");
  modal.querySelector("#adminContent").innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3"><div><h3 class="font-black text-lg">藍圖資料</h3><p class="text-xs text-[#827568] mt-1">可搜尋名稱、作者、備註與標籤，並依分類或狀態篩選。</p></div>${button("＋ 新增藍圖","adminNewBlueprint")}</div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-4">
      <input id="adminBlueprintSearch" type="search" placeholder="搜尋藍圖名稱、作者、備註或標籤…" aria-label="搜尋管理中的藍圖" class="${cls} sm:col-span-1">
      <select id="adminBlueprintCategory" aria-label="依分類篩選" class="${cls}"><option value="">全部分類</option>${categoryOptions}</select>
      <select id="adminBlueprintStatus" aria-label="依公開狀態篩選" class="${cls}"><option value="">全部狀態</option><option value="public">公開</option><option value="private">私人</option><option value="draft">草稿</option></select>
    </div>
    <div class="flex items-center justify-between gap-2 mt-3"><p id="adminBlueprintCount" class="text-xs text-[#827568]" role="status" aria-live="polite"></p><button type="button" id="adminBlueprintClear" class="text-xs font-bold text-[#58775D] underline">清除篩選</button></div>
    <div id="adminBlueprintRows" class="space-y-2 mt-3"></div>`;
  const search = modal.querySelector("#adminBlueprintSearch");
  const category = modal.querySelector("#adminBlueprintCategory");
  const status = modal.querySelector("#adminBlueprintStatus");
  const rowsHost = modal.querySelector("#adminBlueprintRows");
  const count = modal.querySelector("#adminBlueprintCount");
  const renderRows = () => {
    const term = search.value.trim().toLocaleLowerCase();
    const filtered = data.blueprints.filter(b => {
      if (category.value && b.category_id !== category.value) return false;
      if (status.value && b.status !== status.value) return false;
      if (!term) return true;
      const searchable = [
        b.title, b.author, b.notes, b.category?.name,
        ...(b.tag_links || []).map(link => data.tags.find(tag => tag.id === link.tag_id)?.name || "")
      ].join(" ").toLocaleLowerCase();
      return searchable.includes(term);
    });
    count.textContent = `顯示 ${filtered.length} / ${data.blueprints.length} 張藍圖`;
    rowsHost.innerHTML = filtered.map(b => `
      <div class="rounded-xl border border-[#E7EEDF] bg-white p-3 flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 flex-1"><div class="font-bold break-words">${esc(b.title)}</div><div class="text-xs text-[#827568] mt-1">${esc(b.category?.name || "未分類")} · ${statusLabel(b.status)} · ${new Date(b.updated_at).toLocaleDateString("zh-TW")}</div></div>
        <div class="flex gap-2 shrink-0"><button type="button" data-edit-blueprint="${b.id}" class="rounded-lg border border-[#91A98D] px-3 py-2 text-sm font-bold text-[#58775D]">編輯</button><button type="button" data-delete-blueprint="${b.id}" class="rounded-lg border border-[#E6C8C3] px-3 py-2 text-sm font-bold text-[#A34E48]">刪除</button></div>
      </div>`).join("") || '<p class="text-sm text-[#827568] py-6 text-center">沒有符合條件的藍圖。</p>';
    rowsHost.querySelectorAll("[data-edit-blueprint]").forEach(btn => btn.addEventListener("click", () =>
      renderBlueprintForm(data.blueprints.find(b => b.id === btn.dataset.editBlueprint))));
    rowsHost.querySelectorAll("[data-delete-blueprint]").forEach(btn => btn.addEventListener("click", async () => {
      const blueprint = data.blueprints.find(b => b.id === btn.dataset.deleteBlueprint);
      if (!blueprint || btn.disabled) return;
      if (!confirm(`確定刪除藍圖「${blueprint.title}」？這也會移除相關收藏，無法復原。`)) return;
      btn.disabled = true;
      btn.textContent = "刪除中…";
      try {
        const result = await adminDeleteBlueprint(blueprint.id);
        try {
          await reload();
          renderBlueprintList();
          say(result.cleanupPending
            ? "藍圖已刪除，但圖片檔清理未完成。資料庫內容已一致，請稍後由管理員清理私有儲存空間中的殘留圖片。"
            : "藍圖已刪除。");
        } catch (refreshError) {
          say("藍圖已成功刪除，但重新載入列表失敗。請重新整理管理後台確認最新資料。", true);
        }
      } catch (error) {
        say(error.message || "刪除失敗。若畫面沒有更新，請重新整理後確認藍圖是否仍存在。", true);
        btn.disabled = false;
        btn.textContent = "刪除";
      }
    }));
  };
  modal.querySelector("#adminNewBlueprint").addEventListener("click", () => renderBlueprintForm());
  [search, category, status].forEach(input => input.addEventListener(input === search ? "input" : "change", renderRows));
  modal.querySelector("#adminBlueprintClear").addEventListener("click", () => {
    search.value = ""; category.value = ""; status.value = ""; renderRows(); search.focus();
  });
  renderRows();
}
function renderBlueprintForm(item = null) {
  const b = item || {};
  let imageRows = [...(b.images || [])].sort((x, y) => x.sort_order - y.sort_order);
  const categoryOptions = data.blueprintCategories.filter(c => c.is_active || c.id === b.category_id).map(c => ({ value:c.id, label:c.is_active ? c.name : `${c.name}（已停用，僅供舊資料保留）` }));
  const selectedTags = new Set((b.tag_links || []).map(x => x.tag_id));
  modal.querySelector("#adminContent").innerHTML = `
    <div class="flex items-center justify-between gap-3"><h3 class="font-black text-lg">${item ? "編輯藍圖" : "新增藍圖"}</h3>${button("返回列表","adminBack",true)}</div>
    <form id="adminBlueprintForm" class="mt-4 space-y-4">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        ${field("藍圖名稱","bpTitle",b.title || "", "text", true)}
        ${select("分類","bpCategory",categoryOptions,b.category_id || "")}
        ${field("作者（選填）","bpAuthor",b.author || "")}
        ${field("來源網址（選填）","bpSource",b.source_url || "","url")}
        ${field("藍圖代碼（選填）","bpCode",b.blueprint_code || "")}
        ${select("公開狀態","bpStatus",[{value:"draft",label:"草稿"},{value:"public",label:"公開"},{value:"private",label:"私人"}],b.status || "draft")}
      </div>
      <label class="block text-sm font-semibold">備註<textarea id="bpNotes" rows="3" class="mt-1.5 ${cls}">${esc(b.notes || "")}</textarea></label>
      <section class="rounded-xl bg-[#FBFCF8] border border-[#E7EEDF] p-3"><h4 class="font-bold text-sm">圖片管理</h4><p class="text-xs text-[#827568] mt-1">可新增多張圖片、調整順序、指定封面或移除圖片。公開藍圖至少需要一張封面。</p><div id="bpImageManager" class="space-y-2 mt-3"></div><input id="bpImages" type="file" accept="image/jpeg,image/png,image/webp" multiple class="mt-3 block w-full text-sm"><p id="bpImageHint" class="text-xs text-[#827568] mt-2"></p></section>
      <section><h4 class="font-bold text-sm mb-2">標籤</h4><div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${data.tags.map(t => `<label class="flex items-center gap-2 text-sm"><input type="checkbox" name="bpTag" value="${t.id}" ${selectedTags.has(t.id) ? "checked" : ""}> ${esc(t.name)}</label>`).join("") || '<p class="text-xs text-[#827568]">尚無標籤，請先到標籤管理新增。</p>'}</div></section>
      <div class="flex flex-wrap gap-2"><button id="adminSaveBlueprint" type="submit" class="rounded-xl bg-[#58775D] px-5 py-2.5 text-sm font-bold text-white">儲存藍圖</button>${button("取消","adminCancelBlueprint",true)}</div>
    </form>`;
  modal.querySelector("#bpCategory").required = true;
  const imageManager = modal.querySelector("#bpImageManager");
  let newImagePreviewUrls = [];
  const renderImageManager = () => {
    newImagePreviewUrls.forEach(url => URL.revokeObjectURL(url));
    newImagePreviewUrls = [];
    const selectedFiles = [...modal.querySelector("#bpImages").files];
    const checkedCover = modal.querySelector('input[name="bpCover"]:checked')?.value;
    const existingMarkup = imageRows.map((image, index) => `
      <div data-existing-image="${image.id}" class="flex items-center gap-3 rounded-xl border border-[#E7EEDF] bg-white p-2">
        <img src="${esc(image.signed_url || "")}" alt="${esc(image.alt_text || "藍圖圖片")}" class="w-16 h-16 rounded-lg object-cover bg-[#F1F0E8]">
        <div class="min-w-0 flex-1"><p class="text-xs font-bold">${image.is_cover ? "目前封面" : "圖片 " + (index + 1)}</p><label class="text-xs mr-3"><input type="radio" name="bpCover" value="${image.id}" ${(checkedCover || (b.images || []).find(x => x.is_cover)?.id) === image.id ? "checked" : ""}> 設為封面</label><label class="text-xs"><input type="checkbox" name="bpDeleteImage" value="${image.id}"> 移除</label></div>
        <div class="flex flex-col gap-1"><button type="button" data-move-image="${image.id}" data-dir="-1" class="rounded-lg border px-2 py-1 text-xs" ${index === 0 ? "disabled" : ""}>上移</button><button type="button" data-move-image="${image.id}" data-dir="1" class="rounded-lg border px-2 py-1 text-xs" ${index === imageRows.length - 1 ? "disabled" : ""}>下移</button></div>
      </div>`).join("");
    const newMarkup = selectedFiles.map((file, index) => {
      const previewUrl = URL.createObjectURL(file);
      newImagePreviewUrls.push(previewUrl);
      const isSelectedCover = checkedCover === `new:${index}` || (!checkedCover && !imageRows.some(x => x.is_cover) && index === 0);
      return `
        <label class="flex items-center gap-3 rounded-xl border border-dashed border-[#91A98D] bg-white p-2">
          <img src="${previewUrl}" alt="${esc(file.name)}" class="w-16 h-16 rounded-lg object-cover bg-[#F1F0E8]">
          <span class="min-w-0 flex-1"><span class="block text-xs font-bold text-[#58775D]">新增圖片 ${index + 1}</span><span class="block text-xs text-[#827568] truncate">${esc(file.name)}</span><span class="block text-xs mt-1"><input type="radio" name="bpCover" value="new:${index}" ${isSelectedCover ? "checked" : ""}> 設為封面</span></span>
        </label>`;
    }).join("");
    imageManager.innerHTML = existingMarkup + newMarkup || '<p class="text-xs text-[#827568]">尚未加入圖片。</p>';
    imageManager.querySelectorAll("[data-move-image]").forEach(btn => btn.addEventListener("click", () => {
      const index = imageRows.findIndex(x => x.id === btn.dataset.moveImage);
      const next = index + Number(btn.dataset.dir);
      if (next < 0 || next >= imageRows.length) return;
      [imageRows[index], imageRows[next]] = [imageRows[next], imageRows[index]];
      renderImageManager();
    }));
  };
  renderImageManager();
  modal.querySelector("#adminBack").addEventListener("click", renderBlueprintList);
  modal.querySelector("#adminCancelBlueprint").addEventListener("click", renderBlueprintList);
  modal.querySelector("#bpImages").addEventListener("change", e => {
    modal.querySelector("#bpImageHint").textContent = e.target.files.length ? `已選擇 ${e.target.files.length} 張圖片。` : "";
    renderImageManager();
  });
  const blueprintForm = modal.querySelector("#adminBlueprintForm");
  let isSaving = false;
  blueprintForm.addEventListener("submit", async e => {
    e.preventDefault();
    if (isSaving) return;
    isSaving = true;
    const save = modal.querySelector("#adminSaveBlueprint");
    const controls = [...blueprintForm.elements];
    const previousDisabled = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    save.textContent = "儲存中…";
    let databaseSaveStarted = false;
    try {
      const files = [...modal.querySelector("#bpImages").files];
      const deletedImageIds = new Set(
        [...modal.querySelectorAll('input[name="bpDeleteImage"]:checked')].map(input => input.value)
      );
      const remainingImages = imageRows.filter(image => !deletedImageIds.has(image.id));
      if (modal.querySelector("#bpStatus").value === "public" && remainingImages.length + files.length === 0) {
        throw new Error("公開藍圖至少需要保留一張圖片，請新增圖片或取消移除。");
      }
      const newImages = [];
      for (const file of files) newImages.push({ blob: await compressImage(file), altText: file.name.replace(/\.[^.]+$/, "") });
      const tagIds = [...modal.querySelectorAll('input[name="bpTag"]:checked')].map(x => x.value);
      databaseSaveStarted = true;
      await adminSaveBlueprint({
        id: b.id, title: modal.querySelector("#bpTitle").value,
        author: modal.querySelector("#bpAuthor").value,
        source_url: modal.querySelector("#bpSource").value,
        blueprint_code: modal.querySelector("#bpCode").value,
        notes: modal.querySelector("#bpNotes").value,
        category_id: modal.querySelector("#bpCategory").value,
        status: modal.querySelector("#bpStatus").value,
        tagIds, newImages,
        imageOrder: [...imageManager.querySelectorAll("[data-existing-image]")].map(el => el.dataset.existingImage),
        coverImageId: modal.querySelector('input[name="bpCover"]:checked')?.value || null,
        deleteImageIds: [...modal.querySelectorAll('input[name="bpDeleteImage"]:checked')].map(el => el.value)
      });
      try {
        await reload();
        renderBlueprintList();
        say("藍圖已成功儲存。");
      } catch (refreshError) {
        // Saving already succeeded; distinguish a list-refresh problem from a save failure.
        say("藍圖已成功儲存，但重新載入列表時發生問題。請稍後重新整理管理後台。", true);
      }
    } catch (err) {
      const message = err.message || "儲存失敗，請檢查資料後重試。";
      say(databaseSaveStarted
        ? `${message} 請先重新整理管理後台，確認藍圖目前狀態後再重試。`
        : message, true);
    } finally {
      isSaving = false;
      controls.forEach((control, index) => { control.disabled = previousDisabled[index]; });
      save.textContent = "儲存藍圖";
    }
  });
}
async function compressImage(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close?.();
  const blob = await new Promise((resolve, reject) => canvas.toBlob(
    result => result ? resolve(result) : reject(new Error("圖片壓縮失敗。")), "image/webp", 0.82
  ));
  if (blob.size > 9 * 1024 * 1024) throw new Error("圖片壓縮後仍超過 9 MB，請改用較小的圖片。");
  return blob;
}
function renderCategories() {
  const all = data.blueprintCategories;
  modal.querySelector("#adminContent").innerHTML = `
    <h3 class="font-black text-lg">分類管理</h3><p class="text-xs text-[#827568] mt-1">刪除已使用的分類時，必須先將原有藍圖轉移到其他分類。</p>
    <form id="adminCategoryForm" class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 mt-4">
      ${field("分類名稱","catName")}
      ${field("英文代碼（slug）","catSlug")}
      ${field("排序","catOrder","0","number")}
      <div class="sm:col-span-2 md:col-span-4">${button("新增分類","adminAddCategory")}</div>
    </form>
    <div class="space-y-2 mt-4">${all.map(category => {
      const alternatives = all.filter(other => other.scope === category.scope && other.id !== category.id && other.is_active);
      return `<div class="rounded-xl bg-white border border-[#E7EEDF] p-3 space-y-2">
        <div class="flex flex-wrap justify-between gap-2 items-center"><div><b>${esc(category.name)}</b><span class="text-xs text-[#827568] ml-2">藍圖 · ${category.is_active ? "啟用" : "停用"}</span></div><div class="flex gap-3"><button data-edit-category="${category.id}" class="text-sm font-bold text-[#58775D]">編輯</button><button data-toggle-category="${category.id}" class="text-sm font-bold text-[#58775D]">${category.is_active ? "停用" : "啟用"}</button></div></div>
        <div class="flex flex-wrap items-center gap-2"><select data-replacement-for="${category.id}" class="rounded-lg border border-[#D5DFD0] bg-white px-2 py-1 text-xs"><option value="">刪除時轉移到…（若有使用中資料）</option>${alternatives.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select><button data-delete-category="${category.id}" class="text-xs font-bold text-[#A34E48]">刪除分類</button></div>
      </div>`;
    }).join("")}</div>`;
  modal.querySelector("#catName").addEventListener("input", e => {
    if (!modal.querySelector("#catSlug").dataset.touched) modal.querySelector("#catSlug").value =
      e.target.value.trim().toLowerCase().replace(/\s+/g,"-").replace(/[^a-z0-9-]/g,"");
  });
  modal.querySelector("#catSlug").addEventListener("input", e => e.target.dataset.touched = "1");
  modal.querySelector("#adminAddCategory").addEventListener("click", async event => {
    const buttonElement = event.currentTarget;
    await runAdminMutation(buttonElement, () => adminSaveCategory({
      scope:"blueprint",
      name:modal.querySelector("#catName").value,
      slug:modal.querySelector("#catSlug").value,
      sort_order:Number(modal.querySelector("#catOrder").value || 0)
    }), "分類已新增。", renderCategories);
  });
  modal.querySelectorAll("[data-edit-category]").forEach(btn => btn.addEventListener("click", async () => {
    const category = all.find(x => x.id === btn.dataset.editCategory);
    const name = prompt("修改分類名稱", category.name);
    if (name === null) return;
    const slug = prompt("修改分類英文代碼（slug）", category.slug);
    if (slug === null) return;
    try { await adminSaveCategory({ ...category, name, slug }); await reload(); renderCategories(); say("分類已更新。"); }
    catch(e) { say(e.message,true); }
  }));
  modal.querySelectorAll("[data-toggle-category]").forEach(btn => btn.addEventListener("click", async () => {
    const category = all.find(x => x.id === btn.dataset.toggleCategory);
    try { await adminSaveCategory({ ...category, is_active:!category.is_active }); await reload(); renderCategories(); say("分類狀態已更新。"); }
    catch(e) { say(e.message,true); }
  }));
  modal.querySelectorAll("[data-delete-category]").forEach(btn => btn.addEventListener("click", async () => {
    const category = all.find(x => x.id === btn.dataset.deleteCategory);
    if (!confirm(`確定刪除分類「${category.name}」？`)) return;
    await runAdminMutation(btn, () => adminDeleteCategory(
      category.id,
      modal.querySelector(`[data-replacement-for="${category.id}"]`).value || null
    ), "分類已刪除。", renderCategories);
  }));
}
function renderTags() {
  modal.querySelector("#adminContent").innerHTML = `
    <h3 class="font-black text-lg">標籤管理</h3>
    <form id="adminTagForm" class="flex flex-wrap gap-2 mt-4"><input id="newTagName" placeholder="輸入標籤名稱" class="flex-1 min-w-[180px] ${cls}">${button("新增標籤","adminAddTag")}</form>
    <div class="flex flex-wrap gap-2 mt-4">${data.tags.map(t => `<span class="inline-flex items-center gap-2 rounded-full bg-white border border-[#D5DFD0] px-3 py-2 text-sm">${esc(t.name)} <span class="text-xs text-[#827568]">${t.tag_links?.[0]?.count ?? 0} 張藍圖</span><button type="button" data-delete-tag="${t.id}" class="text-[#A34E48] font-black" aria-label="刪除${esc(t.name)}">×</button></span>`).join("") || '<p class="text-sm text-[#827568]">目前沒有標籤。</p>'}</div>`;
  modal.querySelector("#adminAddTag").addEventListener("click", async event => {
    const buttonElement = event.currentTarget;
    await runAdminMutation(buttonElement,
      () => adminSaveTag({ name:modal.querySelector("#newTagName").value }),
      "標籤已新增。", renderTags);
  });
  modal.querySelectorAll("[data-delete-tag]").forEach(btn => btn.addEventListener("click", async () => {
    const tag = data.tags.find(t => t.id === btn.dataset.deleteTag);
    const usageCount = tag.tag_links?.[0]?.count ?? 0;
    if (!confirm(`確定刪除標籤「${tag.name}」？目前有 ${usageCount} 張藍圖使用此標籤，刪除後會移除這些標籤關聯，但不會刪除藍圖。`)) return;
    await runAdminMutation(btn, () => adminDeleteTag(tag.id), "標籤已刪除。", renderTags);
  }));
}

async function open() {
  ensureModal();
  modal.classList.remove("hidden");
  say("正在確認管理權限…");
  try {
    if (!isSupabaseConfigured) throw new Error("尚未連接 Supabase，管理後台目前無法使用。");
    const status = await getAdminStatus();
    if (!status.isAdmin) throw new Error(status.needsMfa ? "請先完成雙重驗證，再開啟管理後台。" : "目前帳號沒有管理員權限。");
    await reload();
    tabs(); renderTab(); say("管理員權限已確認。");
  } catch(e) { say(e.message,true); modal.querySelector("#adminContent").innerHTML = ""; }
}
window.addEventListener("star-island-admin-open", open);
document.addEventListener("click", e => {
  if (e.target?.id === "openAdminConsole") open();
});
