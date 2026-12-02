const data = window.REVIEW_DATA;
const byId = id => document.getElementById(id);
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
const modelKeys = Object.keys(data.models);
const resultLabels = { "": "全部结果", pass: "通过", fail: "不通过" };
const compactLabels = { notes2k: "2K", notes4k: "4K" };
const main = byId("main");
let chosen = [...modelKeys];
let scene = "";
let visibleRows = [];
function syncModelOptions() {
  const current = byId("resultModel").value;
  byId("resultModel").innerHTML = chosen.map(model =>
    `<option value="${model}">${escapeHtml(data.models[model])}</option>`
  ).join("");
  if (chosen.includes(current)) byId("resultModel").value = current;
}

function renderFilters(filter, filterModel) {
  byId("statsScope").textContent = scene || "全部样本";
  byId("resultSummary").textContent = resultLabels[filter];
  byId("ratingSummary").textContent = data.models[filterModel];
  byId("modelSummary").textContent = `模型筛选（${chosen.length}）`;
  byId("ratingModelLabel").hidden = !filter || chosen.length < 2;
  byId("resultOptions").querySelectorAll("[data-result]").forEach(button => {
    const selected = button.dataset.result === filter;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", selected);
  });
  byId("ratingOptions").innerHTML = chosen.map(model => {
    const selected = model === filterModel;
    return `<button data-rating="${model}" aria-pressed="${selected}" class="${selected ? "selected" : ""}">${escapeHtml(data.models[model])}</button>`;
  }).join("");
  byId("scenes").querySelectorAll("[data-scene]").forEach(button => {
    const selected = button.dataset.scene === scene;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", selected);
  });
}

function renderStats(rows) {
  byId("stats").innerHTML = modelKeys.map(model => {
    const label = escapeHtml(data.models[model]);
    if (!chosen.includes(model)) {
      return `<div class="stat unselected" data-model="${model}"><b>${label}</b><small>当前未选中该模型</small></div>`;
    }
    const passed = rows.filter(row => row.results[model]).length;
    const rate = (passed * 100 / rows.length).toFixed(1);
    return `<div class="stat" data-model="${model}"><b>${label}</b><strong>${rate}%</strong><small>通过 ${passed} / ${rows.length}组 · 不通过 ${rows.length - passed}组</small></div>`;
  }).join("");
}

function compareButton(row, model, left, label, shortLabel = label) {
  const description = `${row.id} ${data.models[model]} 对比 ${label}`;
  return `<button type="button" data-open="${row.id}" data-kind="${model}" data-left="${left}" aria-label="${escapeHtml(description)}" title="${escapeHtml(label)}">↔ ${escapeHtml(shortLabel)}</button>`;
}

function renderImage(row, key, columnIndex) {
  const isInput = key === "input";
  const label = isInput ? "带框原图" : data.models[key];
  const historical = key === "qwen" && row.images.qwenInput;
  let actions;
  let grade = "";
  if (isInput) {
    actions = `<button type="button" class="detail-button" data-detail="${row.id}">细节对比</button>`;
  } else {
    const pass = row.results[key];
    const status = pass ? "pass" : "fail";
    grade = `<span class="corner-grade ${status}">${resultLabels[status]}</span>`;
    actions = historical
      ? compareButton(row, key, "qwenInput", "对应原图")
      : compareButton(row, key, "input", "带框原图", "原图") +
        chosen.slice(0, columnIndex - 1).map(left => compareButton(row, key, left, data.models[left], compactLabels[left])).join("");
  }
  const reference = historical ? '<span class="historical-reference">旧版原图</span>' : "";
  return `<div class="td"><div class="thumb">
    <img src="${row.thumbs[key]}" alt="${row.id} ${escapeHtml(label)}" data-open="${row.id}" data-kind="${key}" loading="${row.number <= 2 ? "eager" : "lazy"}" decoding="async" title="点击查看大图">
    ${reference}${grade}<div class="thumb-actions">${actions}</div>
  </div></div>`;
}

function render() {
  const previous = main.querySelector(".showcase");
  const scrollTop = previous?.scrollTop || 0;
  const scrollLeft = previous?.scrollLeft || 0;
  const filter = byId("result").value;
  const filterModel = byId("resultModel").value;
  const query = byId("search").value.trim().toLowerCase();
  const sceneRows = scene ? data.rows.filter(row => row.category === scene) : data.rows;
  visibleRows = sceneRows.filter(row => {
    return (!query || `${row.id} ${row.task}`.toLowerCase().includes(query))
      && (!filter || row.results[filterModel] === (filter === "pass"));
  });
  renderFilters(filter, filterModel);
  renderStats(sceneRows);
  const columns = ["input", ...chosen];
  const headers = columns.map(key =>
    `<div class="th th-${key}">${escapeHtml(key === "input" ? "带框原图" : data.models[key])}</div>`
  ).join("");
  const rows = visibleRows.map(row =>
    `<div class="td index-cell"><span>${row.id.slice(-3)}</span></div><div class="td task-cell"><p>${escapeHtml(row.task)}</p></div>` +
    columns.map((key, index) => renderImage(row, key, index)).join("")
  ).join("");
  main.innerHTML = `<section class="showcase"><div class="table-grid" style="--result-cols:${columns.length}"><div class="th th-index">序号</div><div class="th th-task">指令</div>${headers}${rows}</div></section>`;
  const showcase = main.querySelector(".showcase");
  showcase.scrollTop = scrollTop;
  showcase.scrollLeft = scrollLeft;
  byId("empty").hidden = visibleRows.length > 0;
}

function openViewer(row, button) {
  const kind = button.dataset.kind;
  const left = button.dataset.left || "input";
  const comparing = button.tagName !== "IMG";
  const original = ["input", "带框原图"];
  const allColumns = chosen.map(model => [model, data.models[model]]);
  const historical = kind === "qwen" && row.images.qwenInput;
  const columns = historical
    ? [["qwenInput", "对应原图"], ["qwen", data.models.qwen]]
    : [original, ...allColumns.filter(([model]) => !row.images.qwenInput || model !== "qwen")];
  const viewerRows = historical
    ? [row]
    : visibleRows.filter(item => !(item.images.qwenInput && columns.some(([key]) => key === "qwen")));
  const leftLabel = left === "input" ? "带框原图" : left === "qwenInput" ? "对应原图" : data.models[left];
  document.dispatchEvent(new CustomEvent("lighting:open", { detail: {
    id: row.id, kind, left, mode: comparing ? "compare" : "single",
    leftLabel, rightLabel: data.models[kind], columns, scenes: viewerRows, opener: button
  } }));
}

function openDetails(id) {
  const row = visibleRows.find(item => item.id === id);
  const activeModels = chosen.filter(model => !row.images.qwenInput || model !== "qwen");
  const columns = [["original", "带框原图"], ...activeModels.map(model => [model, data.models[model]])];
  const scenes = visibleRows
    .filter(item => !item.images.qwenInput || !activeModels.includes("qwen"))
    .map(item => ({
      ...item,
      images: { ...item.images, original: item.images.input },
      thumbs: { ...item.thumbs, original: item.thumbs.input },
    }));
  document.dispatchEvent(new CustomEvent("review:details", { detail: { scenes, id, columns } }));
}

byId("models").innerHTML = modelKeys.map(model =>
  `<label><input type="checkbox" value="${model}" checked>${escapeHtml(data.models[model])}</label>`
).join("");
byId("scenes").innerHTML = ["", ...data.scenes].map(name => {
  const count = name ? data.rows.filter(row => row.category === name).length : data.rows.length;
  return `<button type="button" data-scene="${escapeHtml(name)}"><b>${escapeHtml(name || "全部样本")}</b><span><strong>${count}</strong>组</span></button>`;
}).join("");
syncModelOptions();

byId("models").addEventListener("change", event => {
  const checked = [...byId("models").querySelectorAll("input:checked")];
  if (!checked.length) {
    event.target.checked = true;
    return;
  }
  chosen = checked.map(box => box.value);
  syncModelOptions();
  render();
});
byId("scenes").addEventListener("click", event => {
  const button = event.target.closest("[data-scene]");
  if (!button) return;
  scene = button.dataset.scene;
  render();
});
byId("search").addEventListener("input", render);
byId("resultOptions").addEventListener("click", event => {
  const button = event.target.closest("[data-result]");
  if (!button) return;
  byId("result").value = button.dataset.result;
  byId("resultFilter").open = false;
  byId("resultSummary").focus();
  render();
});
byId("ratingOptions").addEventListener("click", event => {
  const button = event.target.closest("[data-rating]");
  if (!button) return;
  byId("resultModel").value = button.dataset.rating;
  byId("ratingModelLabel").open = false;
  byId("ratingSummary").focus();
  render();
});
document.addEventListener("pointerdown", event => {
  document.querySelectorAll(".filter-menu[open]").forEach(menu => {
    if (!menu.contains(event.target)) menu.open = false;
  });
}, true);
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  const openFilters = [...document.querySelectorAll(".filter-menu[open]")];
  openFilters.forEach(menu => { menu.open = false; });
  openFilters[0]?.querySelector("summary").focus();
});
main.addEventListener("click", event => {
  const button = event.target.closest("[data-open]");
  if (button) return openViewer(visibleRows.find(row => row.id === button.dataset.open), button);
  const detail = event.target.closest("[data-detail]");
  if (detail) openDetails(detail.dataset.detail);
});
render();
