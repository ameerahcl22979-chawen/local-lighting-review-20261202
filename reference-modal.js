(() => {
 const app=document.body;
 let columns=[],scenes=[],singleState=null,compareState=null,interaction=null,opener=null;
 const preloaded=new Map();
 function preload(url){if(!preloaded.has(url)){const image=new Image();image.decoding='async';image.src=url;preloaded.set(url,image);}return preloaded.get(url);}
  function modalMarkup() {
    return `<div class="modal" role="dialog" aria-modal="true">
      <div class="modal-panel">
        <div class="modal-head"><strong class="modal-title"></strong><div class="view-tools"><button class="prev-group" title="上一组" aria-label="上一组">↑</button><button class="next-group" title="下一组" aria-label="下一组">↓</button><button class="actual-size" title="原始像素比例">1:1</button><button class="fit-size" title="适应窗口">适应</button><a class="source-link" target="_blank" rel="noopener">原文件</a></div><button class="modal-close" aria-label="关闭">×</button></div>
        <div class="stage-wrap"><button class="single-nav single-prev">‹</button><div class="stage"><img class="after" /><div class="before-wrap"><img class="before" /></div><div class="handle">↔</div><input type="range" min="0" max="100" value="50" /><span class="badge left"></span><span class="badge right"></span></div><button class="single-nav single-next">›</button></div>
      </div>
    </div>`;
  }

  function findScene(id) { return scenes.find((scene) => scene.id === id); }
  function setRatio(image, stage) {
    if (image.naturalHeight) stage.style.setProperty("--image-ratio", image.naturalWidth / image.naturalHeight);
  }
  function reset(stage) {
    stage.dataset.zoom = "1";
    stage.dataset.panX = "0";
    stage.dataset.panY = "0";
    stage.dataset.pendingActual = "false";
    stage.style.setProperty("--zoom", 1);
    stage.style.setProperty("--pan-x", "0px");
    stage.style.setProperty("--pan-y", "0px");
  }
  function loadProgressive(target, thumb, full, stage, token) {
    target.onload = null;
    target.dataset.fullReady = "false";
    target.src = thumb;
    const source = preload(full);
    const ready = source.complete && source.naturalWidth
      ? Promise.resolve()
      : new Promise((resolve, reject) => {
          source.addEventListener("load", resolve, { once: true });
          source.addEventListener("error", reject, { once: true });
        });
    ready.then(() => source.decode?.().catch(() => {})).then(() => {
      if (stage.dataset.loadToken !== token) return;
      let swapped = false;
      const finishSwap = () => {
        if (swapped || stage.dataset.loadToken !== token) return;
        swapped = true;
        target.dataset.fullReady = "true";
        if (target.classList.contains("after")) setRatio(target, stage);
        if (target.classList.contains("after") && stage.dataset.pendingActual === "true") {
          stage.dataset.pendingActual = "false";
          setActualSize(stage);
        }
      };
      target.onload = finishSwap;
      target.src = full;
      if (target.complete && target.naturalWidth) finishSwap();
    }).catch(() => {});
  }
  function setActualSize(stage) {
    const image = stage.querySelector(".after");
    stage.dataset.zoom = Math.max(1, image.naturalWidth / stage.clientWidth);
    stage.style.setProperty("--zoom", stage.dataset.zoom);
    clampPan(stage);
  }
  function openCompare(data) {
    compareState = { ...data };
    const scene = findScene(data.compare);
    const modal = app.querySelector(".modal");
    const stage = modal.querySelector(".stage");
    singleState = null;
    modal.classList.remove("single");
    modal.querySelector(".modal-title").textContent = `${String(scene.number).padStart(3, "0")} · ${data.leftLabel} / ${data.rightLabel}`;
    const token = `${scene.id}-${data.left}-${data.right}-${Date.now()}`;
    stage.dataset.loadToken = token;
    loadProgressive(modal.querySelector(".before"), scene.thumbs[data.left], scene.images[data.left], stage, token);
    loadProgressive(modal.querySelector(".after"), scene.thumbs[data.right], scene.images[data.right], stage, token);
    modal.querySelector(".source-link").href = scene.images[data.right];
    modal.querySelector(".badge.left").textContent = data.leftLabel;
    modal.querySelector(".badge.right").textContent = data.rightLabel;
    stage.style.setProperty("--split", "50%");
    modal.querySelector("input").value = 50;
    reset(stage);
    modal.classList.add("open");
  }
  function openSingle(id, key) {
    compareState = null;
    singleState = { id, index: Math.max(0, columns.findIndex(([columnKey]) => columnKey === key)) };
    showSingle();
  }
  function showSingle() {
    const { id, index } = singleState;
    const [key, label] = columns[index];
    const scene = findScene(id);
    const modal = app.querySelector(".modal");
    const stage = modal.querySelector(".stage");
    modal.classList.add("single");
    modal.querySelector(".modal-title").textContent = `${String(scene.number).padStart(3, "0")} · ${label} · ${index + 1}/${columns.length}`;
    const image = modal.querySelector(".after");
    const token = `${scene.id}-${key}-${Date.now()}`;
    stage.dataset.loadToken = token;
    loadProgressive(image, scene.thumbs[key], scene.images[key], stage, token);
    modal.querySelector(".source-link").href = scene.images[key];
    reset(stage);
    modal.classList.add("open");
  }
  function clampPan(stage) {
    const level = Number(stage.dataset.zoom || 1);
    const maxX = stage.clientWidth * Math.max(0, level - 1) / 2;
    const maxY = stage.clientHeight * Math.max(0, level - 1) / 2;
    const x = Math.max(-maxX, Math.min(maxX, Number(stage.dataset.panX || 0)));
    const y = Math.max(-maxY, Math.min(maxY, Number(stage.dataset.panY || 0)));
    stage.dataset.panX = x;
    stage.dataset.panY = y;
    stage.style.setProperty("--pan-x", `${x}px`);
    stage.style.setProperty("--pan-y", `${y}px`);
  }
  function zoom(factor) {
    const stage = app.querySelector(".stage");
    const level = Math.min(5, Math.max(1, Number(stage.dataset.zoom || 1) * factor));
    stage.dataset.zoom = level;
    stage.style.setProperty("--zoom", level);
    clampPan(stage);
  }
  function startInteraction(event) {
    const stage = event.currentTarget;
    if(event.button!==0)return;
    stage.setPointerCapture(event.pointerId);
    const rect = stage.getBoundingClientRect();
    const split = rect.left + rect.width * Number(stage.style.getPropertyValue("--split").replace("%", "") || 50) / 100;
    if (!singleState && Math.abs(event.clientX - split) < 28) {
      interaction = { mode: "split", stage };
      updateSplit(event, stage);
      return;
    }
    if (Number(stage.dataset.zoom || 1) <= 1) return;
    interaction = { mode: "image", stage, x: event.clientX, y: event.clientY, panX: Number(stage.dataset.panX || 0), panY: Number(stage.dataset.panY || 0) };
  }
  function updateSplit(event, stage) {
    const rect = stage.getBoundingClientRect();
    const value = Math.max(0, Math.min(100, (event.clientX - rect.left) / rect.width * 100));
    stage.style.setProperty("--split", `${value}%`);
    const input = stage.querySelector("input");
    if (input) input.value = value;
  }
  function moveInteraction(event) {
    if (!interaction) return;
    if (interaction.mode === "split") {
      updateSplit(event, interaction.stage);
      return;
    }
    const level = Number(interaction.stage.dataset.zoom || 1);
    const maxX = interaction.stage.clientWidth * (level - 1) / 2;
    const maxY = interaction.stage.clientHeight * (level - 1) / 2;
    const x = Math.max(-maxX, Math.min(maxX, interaction.panX + event.clientX - interaction.x));
    const y = Math.max(-maxY, Math.min(maxY, interaction.panY + event.clientY - interaction.y));
    interaction.stage.dataset.panX = x;
    interaction.stage.dataset.panY = y;
    interaction.stage.style.setProperty("--pan-x", `${x}px`);
    interaction.stage.style.setProperty("--pan-y", `${y}px`);
  }
  function endInteraction() { interaction = null; }
  function changeSingle(delta) {
    if (!singleState) return;
    singleState.index = (singleState.index + delta + columns.length) % columns.length;
    showSingle();
  }
  function closeModal() {
    endInteraction();
    app.querySelector(".modal").classList.remove("open");
    singleState = null;
    compareState = null;
  }

  function changeGroup(delta) {
    const id = singleState ? singleState.id : compareState?.compare;
    if (!id) return;
    const index = scenes.findIndex(scene => scene.id === id);
    const next = scenes[(index + delta + scenes.length) % scenes.length];
    if (singleState) {
      singleState.id = next.id;
      showSingle();
    } else {
      openCompare({ ...compareState, compare: next.id });
    }
  }


 app.insertAdjacentHTML('beforeend',modalMarkup());
 const modal=app.querySelector('.modal'),stage=modal.querySelector('.stage');
 modal.setAttribute('aria-label','图片对比');
 modal.querySelector('.modal-close').onclick=()=>{closeModal();opener?.focus();};
 modal.querySelector('.prev-group').onclick=()=>changeGroup(-1);
 modal.querySelector('.next-group').onclick=()=>changeGroup(1);
 modal.querySelector('.single-prev').onclick=()=>changeSingle(-1);
 modal.querySelector('.single-next').onclick=()=>changeSingle(1);
 modal.querySelector('.fit-size').onclick=()=>reset(stage);
 modal.querySelector('.actual-size').onclick=()=>{if(stage.querySelector('.after').dataset.fullReady!=='true')stage.dataset.pendingActual='true';else setActualSize(stage);};
 stage.querySelector('input').oninput=e=>stage.style.setProperty('--split',e.target.value+'%');
 stage.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.15:1/1.15);},{passive:false});
 stage.addEventListener('pointerdown',startInteraction);
 let backgroundPress=null;
 modal.addEventListener('pointerdown',e=>{backgroundPress=e.target===modal&&e.button===0?{x:e.clientX,y:e.clientY,id:e.pointerId}:null;});
 modal.addEventListener('pointerup',e=>{const p=backgroundPress;backgroundPress=null;if(p&&p.id===e.pointerId&&e.target===modal&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<5)closeModal();});
 modal.addEventListener('pointercancel',()=>backgroundPress=null);
 window.addEventListener('pointermove',moveInteraction);window.addEventListener('pointerup',endInteraction);window.addEventListener('pointercancel',endInteraction);
 document.addEventListener('keydown',e=>{if(!modal.classList.contains('open'))return;if(e.key==='Escape')closeModal();if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(singleState&&e.key==='ArrowLeft')changeSingle(-1);if(singleState&&e.key==='ArrowRight')changeSingle(1);if(e.key==='ArrowUp'){e.preventDefault();changeGroup(-1);}if(e.key==='ArrowDown'){e.preventDefault();changeGroup(1);}});
 document.addEventListener('lighting:open',e=>{
  scenes=e.detail.scenes;columns=e.detail.columns;opener=e.detail.opener;
  if(e.detail.mode==='single')openSingle(e.detail.id,e.detail.kind);
  else openCompare({compare:e.detail.id,left:e.detail.left,right:e.detail.kind,leftLabel:e.detail.leftLabel,rightLabel:e.detail.rightLabel});
  modal.querySelector('.modal-close').focus();
 });
})();
