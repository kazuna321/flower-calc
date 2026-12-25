import {
  isSupabaseConfigured, getAdminStatus, adminListBlueprints, adminListAuditLogs,
  adminListCategories, adminListTags, adminListFurniture,
  adminSaveBlueprint, adminSaveCategory, adminSaveTag, adminDeleteTag,
  adminSaveFurniture, adminDeleteBlueprint, adminDeleteFurniture, adminDeleteCategory, adminImportFurnitureRows
} from "./browser-client.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
})[ch]);
const cls = "rounded-xl border border-[#D5DFD0] bg-white px-3 py-2 text-sm w-full";
let modal, data = { blueprints: [], blueprintCategories: [], furnitureCategories: [], tags: [], furniture: [], auditLogs: [] };
let activeTab = "overview";
let furnitureImportRows = [];
let furnitureImportPreview = [];
let furnitureImportReport = null;

function statusLabel(status) {
  return ({ public: "公開", private: "私人", draft: "草稿" })[status] || status;
}
function button(label, id, secondary = false) {
  return `<button type="button" id="${id}" class="rounded-xl px-3 py-2 text-sm font-bold ${secondary ? "border border-[#91A98D] bg-white text-[#58775D]" : "bg-[#58775D] text-white"}">${label}</button>`;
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
  const names = [["overview","總覽"],["blueprints","藍圖管理"],["categories","分類管理"],["tags","標籤管理"],["furniture","家具管理"]];
  modal.querySelector("#adminTabs").innerHTML = names.map(([id,label]) =>
    `<button type="button" data-admin-tab="${id}" class="rounded-xl px-4 py-2 text-sm font-bold ${activeTab === id ? "bg-[#58775D] text-white" : "bg-white border border-[#D5DFD0] text-[#58775D]"}">${label}</button>`
  ).join("");
  modal.querySelectorAll("[data-admin-tab]").forEach(btn => btn.addEventListener("click", () => {
    activeTab = btn.dataset.adminTab; tabs(); renderTab();
  }));
}
async function reload() {
  const [blueprints, blueprintCategories, furnitureCategories, tags, furniture, auditLogs] = await Promise.all([
    adminListBlueprints(), adminListCategories("blueprint"),
    adminListCategories("furniture"), adminListTags(), adminListFurniture(), adminListAuditLogs()
  ]);
  data = { blueprints, blueprintCategories, furnitureCategories, tags, furniture, auditLogs };
}
function renderTab() {
  if (activeTab === "overview") renderOverview();
  if (activeTab === "blueprints") renderBlueprintList();
  if (activeTab === "categories") renderCategories();
  if (activeTab === "tags") renderTags();
  if (activeTab === "furniture") renderFurniture();
}
function renderOverview() {
  const publicCount = data.blueprints.filter(b => b.status === "public").length;
  const privateCount = data.blueprints.filter(b => b.status === "private").length;
  const draftCount = data.blueprints.filter(b => b.status === "draft").length;
  const cards = [
    ["公開藍圖",publicCount],["私人藍圖",privateCount],["草稿",draftCount],
    ["家具資料",data.furniture.length],["藍圖分類",data.blueprintCategories.length],["標籤",data.tags.length],
  ];
  modal.querySelector("#adminContent").innerHTML = `
    <h3 class="font-black text-lg">管理總覽</h3>
    <p class="text-xs text-[#827568] mt-1">快速查看資料庫內容與近期更新。</p>
    <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4">${cards.map(([label,value]) => `<div class="rounded-2xl bg-white border border-[#E7EEDF] p-4"><p class="text-xs text-[#827568]">${label}</p><p class="text-2xl font-black text-[#58775D] mt-1">${value}</p></div>`).join("")}</div>
    <div class="flex flex-wrap gap-2 mt-4">${button("＋ 新增藍圖","overviewNewBlueprint")}${button("管理家具","overviewFurniture",true)}${button("管理分類","overviewCategories",true)}${button("管理標籤","overviewTags",true)}</div>
    <h4 class="font-bold mt-6 mb-2">最近更新的藍圖</h4>
    <div class="space-y-2">${data.blueprints.slice(0,5).map(b => `<div class="rounded-xl bg-white border border-[#E7EEDF] p-3 flex items-center justify-between gap-3"><div class="min-w-0"><p class="font-bold truncate">${esc(b.title)}</p><p class="text-xs text-[#827568]">${statusLabel(b.status)} · ${new Date(b.updated_at).toLocaleDateString("zh-TW")}</p></div><button data-overview-edit="${b.id}" class="text-sm font-bold text-[#58775D]">編輯</button></div>`).join("") || '<p class="text-sm text-[#827568]">尚無藍圖資料。</p>'}</div>
    <h4 class="font-bold mt-6 mb-2">最近管理紀錄</h4>
    <div class="space-y-2">${data.auditLogs.slice(0,8).map(log => `<div class="rounded-xl bg-white border border-[#E7EEDF] p-3"><p class="text-sm font-bold">${({INSERT:"新增",UPDATE:"修改",DELETE:"刪除"})[log.operation] || esc(log.operation)} · ${esc(log.entity_type)}</p><p class="text-xs text-[#827568] mt-1">${new Date(log.created_at).toLocaleString("zh-TW")} · ${esc(log.entity_id || "—")} · ${log.result === "success" ? "成功" : esc(log.result)}</p></div>`).join("") || '<p class="text-sm text-[#827568]">目前沒有管理紀錄。</p>'}</div>`;
  modal.querySelector("#overviewNewBlueprint").addEventListener("click", () => { activeTab="blueprints"; tabs(); renderBlueprintForm(); });
  for (const [id,tab] of [["overviewFurniture","furniture"],["overviewCategories","categories"],["overviewTags","tags"]]) {
    modal.querySelector("#"+id).addEventListener("click", () => { activeTab=tab; tabs(); renderTab(); });
  }
  modal.querySelectorAll("[data-overview-edit]").forEach(btn => btn.addEventListener("click", () => {
    activeTab="blueprints"; tabs(); renderBlueprintForm(data.blueprints.find(b => b.id === btn.dataset.overviewEdit));
  }));
}

function renderBlueprintList() {
  const rows = data.blueprints.map(b => `
    <div class="rounded-xl border border-[#E7EEDF] bg-white p-3 flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0"><div class="font-bold">${esc(b.title)}</div><div class="text-xs text-[#827568] mt-1">${esc(b.category?.name)} · ${statusLabel(b.status)} · ${new Date(b.updated_at).toLocaleDateString("zh-TW")}</div></div>
      <div class="flex gap-2"><button type="button" data-edit-blueprint="${b.id}" class="rounded-lg border border-[#91A98D] px-3 py-2 text-sm font-bold text-[#58775D]">編輯</button><button type="button" data-delete-blueprint="${b.id}" class="rounded-lg border border-[#E6C8C3] px-3 py-2 text-sm font-bold text-[#A34E48]">刪除</button></div>
    </div>`).join("");
  modal.querySelector("#adminContent").innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3"><div><h3 class="font-black text-lg">藍圖資料</h3><p class="text-xs text-[#827568] mt-1">公開、私人與草稿都會列在這裡。</p></div>${button("＋ 新增藍圖","adminNewBlueprint")}</div>
    <div class="space-y-2 mt-4">${rows || '<p class="text-sm text-[#827568] py-6 text-center">目前沒有藍圖資料。</p>'}</div>`;
  modal.querySelector("#adminNewBlueprint").addEventListener("click", () => renderBlueprintForm());
  modal.querySelectorAll("[data-edit-blueprint]").forEach(btn => btn.addEventListener("click", () =>
    renderBlueprintForm(data.blueprints.find(b => b.id === btn.dataset.editBlueprint))));
  modal.querySelectorAll("[data-delete-blueprint]").forEach(btn => btn.addEventListener("click", async () => {
    const blueprint = data.blueprints.find(b => b.id === btn.dataset.deleteBlueprint);
    if (!confirm(`確定刪除藍圖「${blueprint.title}」？這也會移除相關收藏與家具需求，無法復原。`)) return;
    try { await adminDeleteBlueprint(blueprint.id); await reload(); renderBlueprintList(); say("藍圖已刪除。"); }
    catch (error) { say(error.message || "刪除失敗。", true); }
  }));
}
function renderBlueprintForm(item = null) {
  const b = item || {};
  let imageRows = [...(b.images || [])].sort((x, y) => x.sort_order - y.sort_order);
  const categoryOptions = data.blueprintCategories.filter(c => c.is_active).map(c => ({ value:c.id, label:c.name }));
  const selectedTags = new Set((b.tag_links || []).map(x => x.tag_id));
  const selectedFurniture = new Map((b.furniture_links || []).map(x => [x.furniture_id, x.quantity]));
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
      <section><h4 class="font-bold text-sm mb-2">所需家具與數量</h4>
        <div id="bpFurnitureList" class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto rounded-xl border border-[#E7EEDF] bg-white p-3">${data.furniture.filter(f => f.is_active).map(f => `<label class="flex items-center gap-2 text-sm"><input type="checkbox" name="bpFurniture" value="${f.id}" ${selectedFurniture.has(f.id) ? "checked" : ""}><span class="flex-1">${esc(f.name)}</span><input aria-label="${esc(f.name)}數量" data-qty-for="${f.id}" type="number" min="1" value="${selectedFurniture.get(f.id) || 1}" class="w-16 rounded-lg border border-[#D5DFD0] px-2 py-1" ${selectedFurniture.has(f.id) ? "" : "disabled"}></label>`).join("") || '<p class="text-xs text-[#827568]">尚無家具資料。</p>'}</div>
        <div class="mt-3 rounded-xl border border-dashed border-[#91A98D] bg-[#FBFCF8] p-3"><p class="text-xs font-bold text-[#58775D] mb-2">直接新增家具並加入這張藍圖</p><div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${field("家具名稱","bpNewFurName")}
          ${select("家具分類","bpNewFurCategory",data.furnitureCategories.filter(x=>x.is_active).map(x=>({value:x.id,label:x.name})))}
          ${field("單價（留空代表未知）","bpNewFurPrice","","number")}
          ${select("貨幣","bpNewFurCurrency",[{value:"coins",label:"星幣"},{value:"footprints",label:"足跡"},{value:"other",label:"其他／未知"}],"other")}
        </div><button type="button" id="bpAddFurniture" class="mt-2 rounded-xl border border-[#91A98D] px-3 py-2 text-xs font-bold text-[#58775D]">新增並加入藍圖</button></div>
      </section>
      <div class="flex flex-wrap gap-2"><button id="adminSaveBlueprint" type="submit" class="rounded-xl bg-[#58775D] px-5 py-2.5 text-sm font-bold text-white">儲存藍圖</button>${button("取消","adminCancelBlueprint",true)}</div>
    </form>`;
  const imageManager = modal.querySelector("#bpImageManager");
  const renderImageManager = () => {
    const selectedFiles = [...modal.querySelector("#bpImages").files];
    const checkedCover = modal.querySelector('input[name="bpCover"]:checked')?.value;
    const existingMarkup = imageRows.map((image, index) => `
      <div data-existing-image="${image.id}" class="flex items-center gap-3 rounded-xl border border-[#E7EEDF] bg-white p-2">
        <img src="${esc(image.signed_url || "")}" alt="${esc(image.alt_text || "藍圖圖片")}" class="w-16 h-16 rounded-lg object-cover bg-[#F1F0E8]">
        <div class="min-w-0 flex-1"><p class="text-xs font-bold">${image.is_cover ? "目前封面" : "圖片 " + (index + 1)}</p><label class="text-xs mr-3"><input type="radio" name="bpCover" value="${image.id}" ${(checkedCover || (b.images || []).find(x => x.is_cover)?.id) === image.id ? "checked" : ""}> 設為封面</label><label class="text-xs"><input type="checkbox" name="bpDeleteImage" value="${image.id}"> 移除</label></div>
        <div class="flex flex-col gap-1"><button type="button" data-move-image="${image.id}" data-dir="-1" class="rounded-lg border px-2 py-1 text-xs" ${index === 0 ? "disabled" : ""}>上移</button><button type="button" data-move-image="${image.id}" data-dir="1" class="rounded-lg border px-2 py-1 text-xs" ${index === imageRows.length - 1 ? "disabled" : ""}>下移</button></div>
      </div>`).join("");
    const newMarkup = selectedFiles.length ? `
      <div class="rounded-xl border border-dashed border-[#91A98D] bg-white p-3">
        <p class="text-xs font-bold text-[#58775D]">新增的 ${selectedFiles.length} 張圖片</p>
        <label class="text-xs mt-2 inline-flex items-center gap-2"><input type="radio" name="bpCover" value="new:0" ${checkedCover === "new:0" || (!checkedCover && !imageRows.some(x => x.is_cover)) ? "checked" : ""}> 將第一張新增圖片設為封面</label>
      </div>` : "";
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
  modal.querySelectorAll('input[name="bpFurniture"]').forEach(box => box.addEventListener("change", () => {
    const qty = modal.querySelector(`[data-qty-for="${box.value}"]`); qty.disabled = !box.checked;
  }));
  modal.querySelector("#bpAddFurniture").addEventListener("click", async () => {
    const name = modal.querySelector("#bpNewFurName").value.trim();
    const category_id = modal.querySelector("#bpNewFurCategory").value;
    if (!name || !category_id) { say("請填寫家具名稱並選擇分類。", true); return; }
    try {
      const created = await adminSaveFurniture({
        name, category_id,
        unit_price:modal.querySelector("#bpNewFurPrice").value,
        currency:modal.querySelector("#bpNewFurCurrency").value
      });
      await reload();
      const item = data.furniture.find(x => x.id === created.id) || created;
      const row = document.createElement("label");
      row.className = "flex items-center gap-2 text-sm";
      row.innerHTML = `<input type="checkbox" name="bpFurniture" value="${esc(item.id)}" checked><span class="flex-1">${esc(item.name)}</span><input aria-label="${esc(item.name)}數量" data-qty-for="${esc(item.id)}" type="number" min="1" value="1" class="w-16 rounded-lg border border-[#D5DFD0] px-2 py-1">`;
      modal.querySelector("#bpFurnitureList").appendChild(row);
      row.querySelector('input[name="bpFurniture"]').addEventListener("change", e => {
        row.querySelector(`[data-qty-for="${CSS.escape(item.id)}"]`).disabled = !e.target.checked;
      });
      modal.querySelector("#bpNewFurName").value = "";
      modal.querySelector("#bpNewFurPrice").value = "";
      say("家具已新增，並已加入目前藍圖。");
    } catch(error) { say(error.message || "新增家具失敗。", true); }
  });
  modal.querySelector("#bpImages").addEventListener("change", e => {
    modal.querySelector("#bpImageHint").textContent = e.target.files.length ? `已選擇 ${e.target.files.length} 張圖片。` : "";
    renderImageManager();
  });
  modal.querySelector("#adminBlueprintForm").addEventListener("submit", async e => {
    e.preventDefault();
    const save = modal.querySelector("#adminSaveBlueprint");
    save.disabled = true; save.textContent = "儲存中…";
    try {
      const files = [...modal.querySelector("#bpImages").files];
      const newImages = [];
      for (const file of files) newImages.push({ blob: await compressImage(file), altText: file.name.replace(/\.[^.]+$/, "") });
      const tagIds = [...modal.querySelectorAll('input[name="bpTag"]:checked')].map(x => x.value);
      const furnitureItems = [...modal.querySelectorAll('input[name="bpFurniture"]:checked')].map(x => ({
        furniture_id: x.value,
        quantity: Number(modal.querySelector(`[data-qty-for="${x.value}"]`).value)
      }));
      await adminSaveBlueprint({
        id: b.id, title: modal.querySelector("#bpTitle").value,
        author: modal.querySelector("#bpAuthor").value,
        source_url: modal.querySelector("#bpSource").value,
        blueprint_code: modal.querySelector("#bpCode").value,
        notes: modal.querySelector("#bpNotes").value,
        category_id: modal.querySelector("#bpCategory").value,
        status: modal.querySelector("#bpStatus").value,
        tagIds, furnitureItems, newImages,
        imageOrder: [...imageManager.querySelectorAll("[data-existing-image]")].map(el => el.dataset.existingImage),
        coverImageId: modal.querySelector('input[name="bpCover"]:checked')?.value || null,
        deleteImageIds: [...modal.querySelectorAll('input[name="bpDeleteImage"]:checked')].map(el => el.value)
      });
      say("藍圖已儲存。");
      await reload(); renderBlueprintList();
    } catch (err) { say(err.message || "儲存失敗，請檢查資料後重試。", true); }
    finally { save.disabled = false; save.textContent = "儲存藍圖"; }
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
  const all = [...data.blueprintCategories, ...data.furnitureCategories];
  modal.querySelector("#adminContent").innerHTML = `
    <h3 class="font-black text-lg">分類管理</h3><p class="text-xs text-[#827568] mt-1">刪除已使用的分類時，必須先將原有藍圖或家具轉移到同用途的其他分類。</p>
    <form id="adminCategoryForm" class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 mt-4">
      ${select("分類用途","catScope",[{value:"blueprint",label:"藍圖"},{value:"furniture",label:"家具"}],"blueprint")}
      ${field("分類名稱","catName")}
      ${field("英文代碼（slug）","catSlug")}
      ${field("排序","catOrder","0","number")}
      <div class="sm:col-span-2 md:col-span-4">${button("新增分類","adminAddCategory")}</div>
    </form>
    <div class="space-y-2 mt-4">${all.map(category => {
      const alternatives = all.filter(other => other.scope === category.scope && other.id !== category.id && other.is_active);
      return `<div class="rounded-xl bg-white border border-[#E7EEDF] p-3 space-y-2">
        <div class="flex flex-wrap justify-between gap-2 items-center"><div><b>${esc(category.name)}</b><span class="text-xs text-[#827568] ml-2">${category.scope === "blueprint" ? "藍圖" : "家具"} · ${category.is_active ? "啟用" : "停用"}</span></div><div class="flex gap-3"><button data-edit-category="${category.id}" class="text-sm font-bold text-[#58775D]">編輯</button><button data-toggle-category="${category.id}" class="text-sm font-bold text-[#58775D]">${category.is_active ? "停用" : "啟用"}</button></div></div>
        <div class="flex flex-wrap items-center gap-2"><select data-replacement-for="${category.id}" class="rounded-lg border border-[#D5DFD0] bg-white px-2 py-1 text-xs"><option value="">刪除時轉移到…（若有使用中資料）</option>${alternatives.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select><button data-delete-category="${category.id}" class="text-xs font-bold text-[#A34E48]">刪除分類</button></div>
      </div>`;
    }).join("")}</div>`;
  modal.querySelector("#catName").addEventListener("input", e => {
    if (!modal.querySelector("#catSlug").dataset.touched) modal.querySelector("#catSlug").value =
      e.target.value.trim().toLowerCase().replace(/\s+/g,"-").replace(/[^a-z0-9-]/g,"");
  });
  modal.querySelector("#catSlug").addEventListener("input", e => e.target.dataset.touched = "1");
  modal.querySelector("#adminAddCategory").addEventListener("click", async () => {
    try {
      await adminSaveCategory({ scope:modal.querySelector("#catScope").value, name:modal.querySelector("#catName").value, slug:modal.querySelector("#catSlug").value, sort_order:Number(modal.querySelector("#catOrder").value || 0) });
      await reload(); renderCategories(); say("分類已新增。");
    } catch(e) { say(e.message,true); }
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
    try {
      await adminDeleteCategory(category.id, modal.querySelector(`[data-replacement-for="${category.id}"]`).value || null);
      await reload(); renderCategories(); say("分類已刪除。");
    } catch(e) { say(e.message,true); }
  }));
}
function renderTags() {
  modal.querySelector("#adminContent").innerHTML = `
    <h3 class="font-black text-lg">標籤管理</h3>
    <form id="adminTagForm" class="flex flex-wrap gap-2 mt-4"><input id="newTagName" placeholder="輸入標籤名稱" class="flex-1 min-w-[180px] ${cls}">${button("新增標籤","adminAddTag")}</form>
    <div class="flex flex-wrap gap-2 mt-4">${data.tags.map(t => `<span class="inline-flex items-center gap-2 rounded-full bg-white border border-[#D5DFD0] px-3 py-2 text-sm">${esc(t.name)} <span class="text-xs text-[#827568]">${t.tag_links?.[0]?.count ?? 0} 張藍圖</span><button type="button" data-delete-tag="${t.id}" class="text-[#A34E48] font-black" aria-label="刪除${esc(t.name)}">×</button></span>`).join("") || '<p class="text-sm text-[#827568]">目前沒有標籤。</p>'}</div>`;
  modal.querySelector("#adminAddTag").addEventListener("click", async () => {
    try { await adminSaveTag({ name:modal.querySelector("#newTagName").value }); await reload(); renderTags(); say("標籤已新增。"); }
    catch(e) { say(e.message,true); }
  });
  modal.querySelectorAll("[data-delete-tag]").forEach(btn => btn.addEventListener("click", async () => {
    const tag = data.tags.find(t => t.id === btn.dataset.deleteTag);
    if (!confirm(`確定刪除標籤「${tag.name}」？此操作會移除所有藍圖上的這個標籤。`)) return;
    try { await adminDeleteTag(tag.id); await reload(); renderTags(); say("標籤已刪除。"); }
    catch(e) { say(e.message,true); }
  }));
}

function parseFurnitureCsv(source) {
  const text = String(source || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  if (rows.length < 2) throw new Error("CSV 至少需要標題列與一筆資料。");
  const headers = rows.shift().map(value => value.trim().toLowerCase());
  const aliases = {
    name:["name","家具名稱"], category:["category","分類"], subcategory:["subcategory","細分類"],
    set_name:["set_name","set","套組"], acquisition_method:["acquisition_method","acquisition","取得方式"],
    buy_price:["buy_price","unit_price","price","買入價格","單價"], currency:["currency","貨幣"]
  };
  const index = Object.fromEntries(Object.entries(aliases).map(([key, names]) => [key, headers.findIndex(h => names.includes(h))]));
  if (index.name < 0 || index.category < 0) throw new Error("CSV 必須包含 name 與 category 欄位。");
  return rows.map((values, rowIndex) => {
    const get = key => index[key] < 0 ? "" : String(values[index[key]] ?? "").trim();
    return { rowNumber:rowIndex + 2, name:get("name"), sourceCategory:get("category"),
      subcategory:get("subcategory") || null, set_name:get("set_name") || null,
      acquisition_method:get("acquisition_method") || null, priceText:get("buy_price"),
      currencyText:get("currency").toLowerCase() };
  });
}
function downloadFurnitureCsvTemplate() {
  const csv = "name,category,subcategory,set_name,acquisition_method,buy_price,currency\r\n示範家具,Decorative Objects,小物,示範套組,商店購買,120,coins\r\n價格未知家具,Other,,,,,other\r\n免費家具,Plants,,,,0,coins";
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type:"text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = "petit-planet-furniture-template.csv";
  document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
}
function renderFurniture(editing = null) {
  const cats = data.furnitureCategories.filter(c => c.is_active).map(c => ({value:c.id,label:c.name}));
  const f = editing || {};
  modal.querySelector("#adminContent").innerHTML = `
    <h3 class="font-black text-lg">家具管理</h3>
    <p class="text-xs text-[#827568] mt-1">單價留空代表未知；輸入 0 代表免費。已被藍圖使用的家具不可刪除，只能停用。</p>
    <section class="mt-4 rounded-2xl border border-[#D5DFD0] bg-white p-4">
      <div class="flex flex-wrap items-center justify-between gap-2"><div><h4 class="font-bold">家具 CSV 批次匯入</h4><p class="text-xs text-[#827568] mt-1">支援欄位：name、category、subcategory、set_name、acquisition_method、buy_price、currency。</p></div><button type="button" id="downloadFurnitureTemplate" class="text-xs font-bold text-[#58775D] underline">下載 CSV 範本</button></div>
      <div class="mt-3 flex flex-wrap gap-2 items-center"><input id="furnitureCsvFile" type="file" accept=".csv,text/csv" class="text-sm max-w-full"><button type="button" id="previewFurnitureCsv" class="rounded-xl bg-[#58775D] text-white px-3 py-2 text-sm font-bold">讀取並預覽</button></div>
      <div id="furnitureCsvMapping" class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2"></div>
      <div id="furnitureCsvPreview" class="mt-3"></div>
      <div id="furnitureCsvReport" class="mt-3 text-sm"></div>
    </section>
    <form id="adminFurnitureForm" class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 mt-4">
      ${field("家具名稱","furName",f.name || "", "text", true)}
      ${select("分類","furCategory",cats,f.category_id || "")}
      ${field("細分類（選填）","furSubcategory",f.subcategory || "")}
      ${field("套組（選填）","furSetName",f.set_name || "")}
      ${field("取得方式（選填）","furAcquisition",f.acquisition_method || "")}
      ${field("單價（留空代表未知）","furPrice",f.unit_price ?? "","number")}
      ${select("貨幣","furCurrency",[{value:"coins",label:"星幣"},{value:"footprints",label:"足跡"},{value:"other",label:"其他／未知"}],f.currency || "other")}
      <div class="sm:col-span-2 md:col-span-4 flex gap-2">${button(editing ? "儲存修改" : "新增家具","adminAddFurniture")}${editing ? button("取消編輯","adminCancelFurniture",true) : ""}</div>
    </form>
    <div class="space-y-2 mt-4">${data.furniture.map(item => `<div class="rounded-xl border border-[#E7EEDF] bg-white p-3 flex flex-wrap items-center justify-between gap-2"><div><b>${esc(item.code)} · ${esc(item.name)}</b><div class="text-xs text-[#827568] mt-1">${esc(item.category?.name)} · ${item.unit_price === null ? "價格未知" : item.unit_price + "（" + item.currency + "）"} · ${item.is_active ? "啟用" : "停用"}</div></div><div class="flex gap-2"><button data-edit-furniture="${item.id}" class="text-sm font-bold text-[#58775D]">編輯</button><button data-toggle-furniture="${item.id}" class="text-sm font-bold text-[#58775D]">${item.is_active ? "停用" : "啟用"}</button><button data-delete-furniture="${item.id}" class="text-sm font-bold text-[#A34E48]">刪除</button></div></div>`).join("") || '<p class="text-sm text-[#827568]">目前沒有家具資料。</p>'}</div>`;

  modal.querySelector("#downloadFurnitureTemplate").addEventListener("click", downloadFurnitureCsvTemplate);
  if (furnitureImportReport) {
    const failedNames = furnitureImportReport.failures.flatMap(item => item.names);
    modal.querySelector("#furnitureCsvReport").innerHTML =
      '<div class="rounded-xl border border-[#D5DFD0] bg-[#F7FAF3] p-3"><b>上次匯入結果</b><p class="mt-1">成功 ' + furnitureImportReport.inserted.length + ' 件；失敗 ' + failedNames.length + ' 件。</p>' +
      (failedNames.length ? '<p class="mt-2 text-xs text-[#A34E48]">失敗批次包含：' + failedNames.map(esc).join("、") + '<br>請檢查資料後重新匯入；已成功匯入的同名項目會自動跳過。</p>' : "") + '</div>';
  }
  modal.querySelector("#previewFurnitureCsv").addEventListener("click", async () => {
    const file = modal.querySelector("#furnitureCsvFile").files[0];
    if (!file) { say("請先選擇 CSV 檔案。", true); return; }
    try {
      furnitureImportReport = null;
      furnitureImportRows = parseFurnitureCsv(await file.text());
      const uniqueCategories = [...new Set(furnitureImportRows.map(row => row.sourceCategory).filter(Boolean))];
      const categoryOptions = data.furnitureCategories.filter(category => category.is_active).map(category => ({ value:category.id, label:category.name }));
      modal.querySelector("#furnitureCsvMapping").innerHTML = uniqueCategories.map((name,index) => {
        const sourceCategoryMap = {
          "seating":"座椅", "tables & cabinets":"桌子與櫃體", "bedroom & bathroom":"臥室與衛浴",
          "lighting":"照明", "appliances":"家電", "decorative objects":"裝飾擺設",
          "wall and flooring":"牆面與地板", "plants":"植物", "outdoor":"戶外家具", "other":"其他"
        };
        const mappedName = sourceCategoryMap[name.trim().toLowerCase()] || name.trim();
        const exact = data.furnitureCategories.find(category => category.is_active && category.name.trim().toLowerCase() === mappedName.toLowerCase());
        return '<label class="text-xs font-semibold">' + esc(name) + ' 對應分類<select data-csv-category="' + esc(name) + '" class="' + cls + ' mt-1"><option value="">請選擇</option>' +
          categoryOptions.map(option => '<option value="' + esc(option.value) + '" ' + (exact?.id === option.value ? "selected" : "") + '>' + esc(option.label) + '</option>').join("") +
          '</select></label>';
      }).join("");
      modal.querySelector("#furnitureCsvMapping").querySelectorAll("[data-csv-category]").forEach(selectEl => {
        selectEl.addEventListener("change", () => renderFurnitureCsvPreview());
      });
      renderFurnitureCsvPreview();
      say("已讀取 " + furnitureImportRows.length + " 筆資料，請確認分類對應與匯入預覽。");
    } catch(error) { say(error.message || "CSV 讀取失敗。", true); }
  });
  function renderFurnitureCsvPreview() {
    const mapping = Object.fromEntries([...modal.querySelectorAll("[data-csv-category]")].map(el => [el.dataset.csvCategory,el.value]));
    const existing = new Set(data.furniture.map(item => item.name.trim().toLowerCase()));
    const seen = new Set();
    furnitureImportPreview = furnitureImportRows.map(row => {
      const issues = [];
      const category_id = mapping[row.sourceCategory] || null;
      if (!row.name) issues.push("缺少名稱");
      if (!category_id) issues.push("未指定家具分類");
      let unit_price = null;
      if (row.priceText !== "") {
        unit_price = Number(row.priceText);
        if (!Number.isFinite(unit_price) || unit_price < 0) issues.push("價格格式錯誤");
      }
      const key = row.name.trim().toLowerCase();
      if (key && (existing.has(key) || seen.has(key))) issues.push("同名資料，預設跳過");
      if (key) seen.add(key);
      const currencyRaw = row.currencyText;
      const currency = ["coins","coin","星幣"].includes(currencyRaw) ? "coins" :
        ["footprints","footprint","足跡"].includes(currencyRaw) ? "footprints" : "other";
      return { ...row, category_id, unit_price, currency, issues, ready:issues.length === 0 };
    });
    const ready = furnitureImportPreview.filter(row => row.ready);
    const skipped = furnitureImportPreview.length - ready.length;
    const body = furnitureImportPreview.slice(0,40).map(row =>
      '<tr class="border-t border-[#E7EEDF]"><td class="p-2">' + row.rowNumber + '</td><td class="p-2">' + esc(row.name) + '</td><td class="p-2">' + esc(row.sourceCategory) + '</td><td class="p-2">' + (row.priceText === "" ? "未知" : esc(row.priceText)) + '</td><td class="p-2 ' + (row.ready ? 'text-[#58775D]' : 'text-[#A34E48]') + '">' + (row.ready ? "可匯入" : esc(row.issues.join("、"))) + '</td></tr>'
    ).join("");
    modal.querySelector("#furnitureCsvPreview").innerHTML =
      '<div class="flex flex-wrap gap-3 text-sm mb-2"><b>總筆數：' + furnitureImportPreview.length + '</b><span class="text-[#58775D]">可匯入：' + ready.length + '</span><span class="text-[#A34E48]">跳過／需修正：' + skipped + '</span></div>' +
      '<div class="overflow-x-auto rounded-xl border border-[#E7EEDF]"><table class="w-full text-xs text-left"><thead class="bg-[#F5F7F0]"><tr><th class="p-2">列</th><th class="p-2">名稱</th><th class="p-2">原分類</th><th class="p-2">價格</th><th class="p-2">檢查結果</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      (furnitureImportPreview.length > 40 ? '<p class="text-xs text-[#827568] mt-2">目前顯示前 40 筆，匯入檢查涵蓋全部資料。</p>' : "") +
      '<button type="button" id="commitFurnitureCsv" ' + (ready.length ? "" : "disabled") + ' class="mt-3 rounded-xl px-4 py-2 text-sm font-bold bg-[#58775D] text-white disabled:opacity-40">確認匯入 ' + ready.length + ' 筆</button>';
    const commit = modal.querySelector("#commitFurnitureCsv");
    if (commit) commit.addEventListener("click", async () => {
      if (!confirm("確定匯入 " + ready.length + " 件家具？同名資料會跳過，不會覆蓋現有資料。")) return;
      commit.disabled = true; commit.textContent = "匯入中…";
      const payload = ready.map(row => ({
        name:row.name.trim(), category_id:row.category_id,
        subcategory:row.subcategory, set_name:row.set_name,
        acquisition_method:row.acquisition_method,
        unit_price:row.unit_price, currency:row.currency, is_active:true
      }));
      try {
        const result = await adminImportFurnitureRows(payload);
        furnitureImportReport = result;
        await reload(); renderFurniture();
        const failed = result.failures.reduce((sum,item) => sum + item.names.length,0);
        say("匯入完成：成功 " + result.inserted.length + " 件；失敗 " + failed + " 件。" +
          (result.failures[0] ? " 錯誤原因：" + result.failures[0].message : ""), failed > 0);
      } catch(error) { say(error.message || "匯入失敗。", true); commit.disabled = false; }
    });
  }
  modal.querySelector("#adminAddFurniture").addEventListener("click", async () => {
    try {
      await adminSaveFurniture({
        id:f.id, name:modal.querySelector("#furName").value,
        category_id:modal.querySelector("#furCategory").value,
        subcategory:modal.querySelector("#furSubcategory").value || null,
        set_name:modal.querySelector("#furSetName").value || null,
        acquisition_method:modal.querySelector("#furAcquisition").value || null,
        unit_price:modal.querySelector("#furPrice").value,
        currency:modal.querySelector("#furCurrency").value,
        is_active:f.is_active ?? true
      });
      await reload(); renderFurniture(); say(editing ? "家具資料已更新。" : "家具已新增。");
    } catch(e) { say(e.message,true); }
  });
  if (editing) modal.querySelector("#adminCancelFurniture").addEventListener("click", () => renderFurniture());
  modal.querySelectorAll("[data-edit-furniture]").forEach(btn => btn.addEventListener("click", () => {
    renderFurniture(data.furniture.find(item => item.id === btn.dataset.editFurniture));
  }));
  modal.querySelectorAll("[data-toggle-furniture]").forEach(btn => btn.addEventListener("click", async () => {
    const item = data.furniture.find(x => x.id === btn.dataset.toggleFurniture);
    try { await adminSaveFurniture({ ...item, is_active:!item.is_active }); await reload(); renderFurniture(); say("家具狀態已更新。"); }
    catch(e) { say(e.message,true); }
  }));
  modal.querySelectorAll("[data-delete-furniture]").forEach(btn => btn.addEventListener("click", async () => {
    const item = data.furniture.find(x => x.id === btn.dataset.deleteFurniture);
    if (!confirm(`確定刪除家具「${item.name}」？`)) return;
    try { await adminDeleteFurniture(item.id); await reload(); renderFurniture(); say("家具已刪除。"); }
    catch(e) { say(e.message,true); }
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
