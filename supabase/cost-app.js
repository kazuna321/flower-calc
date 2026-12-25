import {
  isSupabaseConfigured, listPublicBlueprints, listBlueprintCategories, listBlueprintTags
} from "./browser-client.js";

const $ = id => document.getElementById(id);
const STORAGE_KEY = "star_island_cost_selection_v1";
const state = { rows: [], categories: [], tags: [], selected: new Set(), category: "", tagsSelected: new Set(), search: "", loading: false };
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
})[ch]);
const collator = new Intl.Collator("zh-Hant", { numeric: true, sensitivity: "base" });
const status = text => { if ($("costSelectionStatus")) $("costSelectionStatus").textContent = text; };
const coverOf = row => (row.images||[]).find(x=>x.is_cover&&x.url) || (row.images||[]).find(x=>x.url);

function saveSelection() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...state.selected])); } catch {}
  $("costSelectedCount").textContent = "已選 " + state.selected.size + " 張";
}
function renderFilters() {
  $("costCategories").innerHTML = [{id:"",name:"全部分類"},...state.categories].map(item=>
    `<button type="button" data-cost-category="${esc(item.id)}" class="rounded-full border px-3 py-1.5 text-xs font-bold ${state.category===item.id?"bg-[#58775D] text-white border-[#58775D]":"bg-white text-[#58775D] border-[#D5DFD0]"}">${esc(item.name)}</button>`
  ).join("");
  $("costCategories").querySelectorAll("[data-cost-category]").forEach(btn=>btn.addEventListener("click",()=>{
    state.category=btn.dataset.costCategory; renderFilters(); renderBlueprints();
  }));
  $("costTags").innerHTML = state.tags.length ? state.tags.map(tag=>
    `<button type="button" data-cost-tag="${esc(tag.id)}" class="rounded-full border px-3 py-1.5 text-xs ${state.tagsSelected.has(tag.id)?"bg-[#E7EEDF] border-[#91A98D] text-[#414C3D] font-bold":"bg-white border-[#D5DFD0] text-[#827568]"}">${esc(tag.name)}</button>`
  ).join("") : '<span class="text-xs text-[#827568]">目前沒有可用標籤。</span>';
  $("costTags").querySelectorAll("[data-cost-tag]").forEach(btn=>btn.addEventListener("click",()=>{
    const id=btn.dataset.costTag; state.tagsSelected.has(id)?state.tagsSelected.delete(id):state.tagsSelected.add(id);
    renderFilters(); renderBlueprints();
  }));
}
function visibleRows() {
  return state.rows.filter(row=>
    (!state.category || row.category?.id===state.category) &&
    (!state.tagsSelected.size || (row.tag_links||[]).some(link=>state.tagsSelected.has(link.tag?.id)))
  );
}
function renderBlueprints() {
  const rows=visibleRows();
  $("costBlueprintGrid").innerHTML=rows.length?rows.map(row=>{
    const cover=coverOf(row), selected=state.selected.has(row.id);
    return `<button type="button" data-cost-select="${esc(row.id)}" aria-pressed="${selected}" class="text-left rounded-2xl overflow-hidden border-2 ${selected?"border-[#58775D] bg-[#F1F5EC]":"border-[#E7EEDF] bg-white"} shadow-sm">
      ${cover?.url?`<img src="${esc(cover.url)}" alt="${esc(row.title)}" loading="lazy" class="w-full aspect-[4/3] object-cover bg-[#E7EEDF]">`:'<div class="w-full aspect-[4/3] bg-[#E7EEDF] flex items-center justify-center text-4xl">🌿</div>'}
      <div class="p-3"><div class="flex items-start justify-between gap-2"><h4 class="font-bold text-sm text-[#414C3D]">${esc(row.title)}</h4><span class="shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${selected?"bg-[#58775D] text-white":"bg-[#F1F4EB] text-[#58775D]"}">${selected?"已選取":"選取"}</span></div>
      <p class="text-xs text-[#827568] mt-1">${esc(row.category?.name||"未分類")} · ${esc(row.author||"作者未提供")}</p></div>
    </button>`;
  }).join(""):'<div class="col-span-full text-center rounded-xl border border-dashed border-[#D5DFD0] p-6 text-sm text-[#827568]">沒有符合條件的藍圖。</div>';
  $("costBlueprintGrid").querySelectorAll("[data-cost-select]").forEach(btn=>btn.addEventListener("click",()=>{
    const id=btn.dataset.costSelect; state.selected.has(id)?state.selected.delete(id):state.selected.add(id);
    saveSelection(); renderBlueprints();
  }));
  status(`找到 ${rows.length} 張藍圖；點選卡片即可加入或取消。`);
}
async function loadBlueprints() {
  if (!isSupabaseConfigured) { status("尚未連接 Supabase。完成免費專案設定後即可載入藍圖。"); return; }
  if (state.loading) return;
  state.loading=true; status("正在載入藍圖資料……");
  try {
    const [categories,tags] = await Promise.all([listBlueprintCategories(),listBlueprintTags()]);
    state.categories=categories; state.tags=tags;
    let offset=0, all=[];
    while(true) {
      const batch=await listPublicBlueprints({search:state.search,limit:100,offset});
      all=all.concat(batch); offset+=batch.length;
      if(batch.length<100 || offset>=2000) break;
    }
    state.rows=all;
    // Preserve selections while the user searches; prune hidden/deleted blueprints
    // only after a complete unfiltered public catalogue refresh.
    if (!state.search.trim() && offset < 2000) {
      const available=new Set(all.map(row=>row.id));
      const before=state.selected.size;
      state.selected=new Set([...state.selected].filter(id=>available.has(id)));
      if(state.selected.size!==before) saveSelection();
    }
    renderFilters(); renderBlueprints();
    if(offset>=2000) status("目前先載入前 2,000 張公開藍圖；如資料量增加，會再擴充分頁。");
  } catch(error) { status("藍圖載入失敗："+error.message); }
  finally { state.loading=false; }
}
function calculate() {
  const selected=state.rows.filter(row=>state.selected.has(row.id));
  if(!selected.length) { $("costResults").classList.add("hidden"); status("請先選擇至少一張藍圖，再開始計算。"); return; }
  const map=new Map();
  selected.forEach(blueprint=>{
    (blueprint.furniture_links||[]).forEach(link=>{
      const f=link.furniture;
      if(!f) return;
      if(!map.has(f.id)) map.set(f.id,{id:f.id,name:f.name,unit_price:f.unit_price,currency:f.currency,quantity:0,sources:[]});
      const item=map.get(f.id);
      item.quantity+=Number(link.quantity)||0;
      item.sources.push({title:blueprint.title,quantity:Number(link.quantity)||0});
    });
  });
  const all=[...map.values()];
  const known=all.filter(x=>x.unit_price!==null && x.unit_price!==undefined);
  const unknown=all.filter(x=>x.unit_price===null || x.unit_price===undefined);
  const totals=new Map();
  known.forEach(item=>{
    const currency=item.currency||"other";
    totals.set(currency,(totals.get(currency)||0)+item.quantity*Number(item.unit_price));
  });
  const currencyName=key=>key==="coins"?"星星幣":key==="footprints"?"足跡":key==="other"?"其他／未知貨幣":key;
  const totalMarkup=[...totals.entries()].sort((a,b)=>collator.compare(currencyName(a[0]),currencyName(b[0]))).map(([currency,total])=>
    `<div class="rounded-2xl border border-[#E7EEDF] bg-white p-4"><div class="text-xs text-[#827568]">${esc(currencyName(currency))}總成本</div><div class="text-xl font-black text-[#414C3D] mt-1">${total.toLocaleString("zh-TW")}</div></div>`
  ).join("") || '<div class="text-sm text-[#827568]">目前沒有可計算的已知價格。</div>';
  $("costTotals").innerHTML=totalMarkup;
  $("costTypeCount").textContent=`共 ${all.length} 種家具`;
  $("costUnknownWarning").classList.toggle("hidden",unknown.length===0);
  $("costUnknownWarningText").textContent=unknown.length?`有 ${unknown.length} 種家具尚未設定價格。`:"";
  $("costKnownItems").innerHTML=known.sort((a,b)=>collator.compare(a.name,b.name)).map(item=>
    `<details class="rounded-xl border border-[#E7EEDF] bg-white p-3"><summary class="cursor-pointer list-none flex items-center justify-between gap-3"><span class="font-semibold text-sm text-[#414C3D]">${esc(item.name)} <span class="text-xs text-[#827568] font-normal">× ${item.quantity}</span></span><span class="text-right"><span class="block text-xs text-[#827568]">${esc(currencyName(item.currency||"other"))} ${Number(item.unit_price).toLocaleString("zh-TW")}／個</span><strong class="text-sm text-[#58775D]">${(item.quantity*Number(item.unit_price)).toLocaleString("zh-TW")}</strong></span></summary><div class="border-t border-[#E7EEDF] mt-3 pt-2 text-xs text-[#827568]"><div class="font-bold mb-1">來源藍圖與數量</div>${item.sources.map(source=>`<div class="flex justify-between gap-3 py-1"><span>${esc(source.title)}</span><span>× ${source.quantity}</span></div>`).join("")}</div></details>`
  ).join("") || '<p class="text-sm text-[#827568]">沒有已知價格的家具項目。</p>';
  $("unknownPriceFurniture").classList.toggle("hidden",unknown.length===0);
  $("costUnknownItems").innerHTML=unknown.sort((a,b)=>collator.compare(a.name,b.name)).map(item=>
    `<details class="rounded-xl border border-[#E9C6C2] bg-[#FFF9F7] p-3"><summary class="cursor-pointer flex justify-between gap-3"><span class="font-semibold text-sm text-[#414C3D]">${esc(item.name)}</span><span class="text-sm font-bold text-[#A34E48]">需要 ${item.quantity} 個 · 未知價格</span></summary><div class="border-t border-[#F0D8D4] mt-3 pt-2 text-xs text-[#827568]">${item.sources.map(source=>`<div class="flex justify-between gap-3 py-1"><span>${esc(source.title)}</span><span>× ${source.quantity}</span></div>`).join("")}</div></details>`
  ).join("");
  $("costResults").classList.remove("hidden");
  $("costResults").scrollIntoView({behavior:"smooth",block:"start"});
  status(`已完成 ${selected.length} 張藍圖的合併計算。`);
}

if($("costBlueprintGrid")) {
  try {
    const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||"[]");
    if(Array.isArray(saved)) state.selected=new Set(saved.filter(x=>typeof x==="string"));
  } catch {}
  saveSelection();
  if(isSupabaseConfigured) loadBlueprints();
  else status("尚未連接 Supabase。完成免費專案設定後即可載入藍圖。");
  $("costBlueprintSearch")?.addEventListener("input",()=>{
    clearTimeout(window.__costSearchTimer);
    window.__costSearchTimer=setTimeout(()=>{state.search=$("costBlueprintSearch").value;loadBlueprints();},300);
  });
  $("costClearSelection")?.addEventListener("click",()=>{
    state.selected.clear(); saveSelection(); renderBlueprints(); $("costResults").classList.add("hidden");
  });
  $("costCalculate")?.addEventListener("click",calculate);
  document.querySelectorAll(".island-nav [data-page], [data-go-page]").forEach(button=>{
    button.addEventListener("click",()=>{if((button.dataset.page||button.dataset.goPage)==="furniture"&&!state.rows.length&&isSupabaseConfigured)loadBlueprints();});
  });
}
