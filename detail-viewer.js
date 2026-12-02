(() => {
  let columns = [['original','带框原图']];
  const fullCache = new Map();
  let dialog;
  let scenes = [];
  let sceneIndex = 0;
  let zoom = 1;
  let centerX = 0.5;
  let centerY = 0.5;
  let drag = null;
  let opener = null;
  let loadToken = 0;

  function init() {
    dialog = document.createElement("div");
    dialog.className = "sync-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "同步细节对比");
    dialog.innerHTML = `<div class="sync-panel"><div class="sync-header">
      <strong class="sync-title"></strong><span class="sync-instruction"></span>
      <button type="button" class="sync-export" data-action="export" title="导出当前缩放和位置的对比截图（JPG）"><svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M10 2v10m-4-4 4 4 4-4M3 12v5h14v-5"/></svg>导出当前对比图</button>
      <div class="sync-controls">
        <button type="button" data-action="prev" title="上一组" aria-label="上一组">‹</button>
        <button type="button" data-action="next" title="下一组" aria-label="下一组">›</button>
        <button type="button" data-action="out" title="缩小" aria-label="缩小">−</button>
        <button type="button" data-action="actual" title="原尺寸，同步定位">1:1</button>
        <button type="button" data-action="in" title="放大" aria-label="放大">+</button>
        <button type="button" data-action="fit" title="适应窗口">适应</button>
        <span class="sync-readout">100%</span>
      </div>
      <button type="button" class="sync-close" data-action="close" title="关闭" aria-label="关闭">×</button>
    </div><div class="sync-grid">${columns.map(([key, label]) => `<figure class="sync-column"><figcaption>${label}</figcaption><div class="sync-viewport" data-key="${key}" tabindex="0"><img alt="${label}" draggable="false"></div></figure>`).join("")}</div></div>`;
    document.body.append(dialog);
    let backgroundPress=null;
    dialog.addEventListener('pointerdown',e=>{backgroundPress=e.target===dialog&&e.button===0?{x:e.clientX,y:e.clientY,id:e.pointerId}:null;});
    dialog.addEventListener('pointerup',e=>{const p=backgroundPress;backgroundPress=null;if(p&&p.id===e.pointerId&&e.target===dialog&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<5)close();});
    dialog.addEventListener('pointercancel',()=>backgroundPress=null);

    dialog.addEventListener("click", (event) => {

      const action = event.target.closest("[data-action]")?.dataset.action;
      if (action === "close") close();
      if (action === "export") exportComparison();
      if (action === "prev") changeScene(-1);
      if (action === "next") changeScene(1);
      if (action === "in") setZoom(zoom * 1.25);
      if (action === "out") setZoom(zoom / 1.25);
      if (action === "fit") reset();
      if (action === "actual") actualSize();
    });

    dialog.querySelectorAll(".sync-viewport").forEach((view) => {
      view.addEventListener("wheel", (event) => {
        event.preventDefault();
        setZoom(zoom * (event.deltaY < 0 ? 1.2 : 1 / 1.2), view, event.clientX, event.clientY);
      }, { passive: false });
      view.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || zoom <= 1) return;
        drag = { pointerId: event.pointerId, view, x: event.clientX, y: event.clientY, centerX, centerY };
        view.setPointerCapture(event.pointerId);
        view.classList.add("dragging");
      });
      view.addEventListener("pointermove", (event) => {
        if (!drag || drag.pointerId !== event.pointerId || drag.view !== view) return;
        const fit = fittedSize(view);
        centerX = drag.centerX - (event.clientX - drag.x) / (fit.width * zoom);
        centerY = drag.centerY - (event.clientY - drag.y) / (fit.height * zoom);
        renderTransform();
      });
      ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => view.addEventListener(type, (event) => {
        if (drag?.pointerId !== event.pointerId) return;
        drag = null;
        view.classList.remove("dragging");
        if (type !== "lostpointercapture" && view.hasPointerCapture(event.pointerId)) view.releasePointerCapture(event.pointerId);
      }));
      view.querySelector("img").addEventListener("load", renderTransform);
    });
    window.addEventListener("resize", () => {
      if (dialog.classList.contains("open")) renderTransform();
    });
  }

  function fittedSize(view) {
    const image = view.querySelector("img");
    const width = image.naturalWidth || 16;
    const height = image.naturalHeight || 9;
    const scale = Math.min(view.clientWidth / width, view.clientHeight / height);
    return { width: width * scale, height: height * scale };
  }

  async function exportComparison() {
    const button=dialog.querySelector('[data-action="export"]');
    if(button.disabled)return;
    const panel=dialog.querySelector('.sync-panel'),bounds=panel.getBoundingClientRect();
    const current=scenes[sceneIndex],token=loadToken,ratio=Math.min(window.devicePixelRatio||1,2);
    // Freeze the actual visible DOM geometry and current image sources before any asynchronous work.
    const box=e=>{const r=e.getBoundingClientRect();return {x:r.left-bounds.left,y:r.top-bounds.top,w:r.width,h:r.height};};
    const fill=e=>({box:box(e),color:getComputedStyle(e).backgroundColor,border:getComputedStyle(e).borderBottomColor});
    const header=fill(dialog.querySelector('.sync-header'));
    const pictures=[...dialog.querySelectorAll('.sync-column')].map(col=>{
      const view=col.querySelector('.sync-viewport'),image=view.querySelector('img'),label=col.querySelector('figcaption');
      return {label:fill(label),view:fill(view),image:box(image),src:image.currentSrc||image.src};
    });
    const text=[];
    const captureText=el=>{
      const style=getComputedStyle(el),clip=box(el);
      for(const node of el.childNodes){
        if(node.nodeType!==Node.TEXT_NODE||!node.textContent.trim())continue;
        const range=document.createRange();range.selectNodeContents(node);const r=range.getBoundingClientRect();
        text.push({value:node.textContent.trim(),x:r.left-bounds.left,y:r.top-bounds.top,w:r.width,h:r.height,font:style.font,color:style.color,clip,ellipsis:style.textOverflow==='ellipsis'});
      }
    };
    dialog.querySelectorAll('.sync-title,.sync-instruction,.sync-readout,.sync-header button,.sync-column figcaption').forEach(captureText);
    const icons=[...dialog.querySelectorAll('.sync-header svg')].map(el=>({box:box(el),source:new XMLSerializer().serializeToString(el).replace(/currentColor/g,getComputedStyle(el).color)}));
    button.disabled=true;
    try{
      const load=src=>new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('当前图片读取失败'));image.src=src;});
      const images=await Promise.all(pictures.map(p=>load(p.src)));
      const svgImages=await Promise.all(icons.map(i=>load('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(i.source))));
      const canvas=document.createElement('canvas');canvas.width=Math.round(bounds.width*ratio);canvas.height=Math.round(bounds.height*ratio);
      const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);ctx.fillStyle='#fff';ctx.fillRect(0,0,bounds.width,bounds.height);
      const paint=(r,color)=>{ctx.fillStyle=color;ctx.fillRect(r.x,r.y,r.w,r.h);};
      paint(header.box,header.color);
      pictures.forEach((p,i)=>{
        paint(p.label.box,p.label.color);paint(p.view.box,p.view.color);
        ctx.save();ctx.beginPath();ctx.rect(p.view.box.x,p.view.box.y,p.view.box.w,p.view.box.h);ctx.clip();
        ctx.drawImage(images[i],p.image.x,p.image.y,p.image.w,p.image.h);ctx.restore();
        ctx.fillStyle=p.label.border;ctx.fillRect(p.label.box.x,p.label.box.y+p.label.box.h-1,p.label.box.w,1);
      });
      text.forEach(t=>{
        ctx.save();ctx.beginPath();ctx.rect(t.clip.x,t.clip.y,t.clip.w,t.clip.h);ctx.clip();ctx.font=t.font;ctx.fillStyle=t.color;ctx.textAlign='left';ctx.textBaseline='alphabetic';
        const metrics=ctx.measureText(t.value),ascent=metrics.fontBoundingBoxAscent||metrics.actualBoundingBoxAscent,descent=metrics.fontBoundingBoxDescent||metrics.actualBoundingBoxDescent;
        let value=t.value;
        if(t.ellipsis&&ctx.measureText(value).width>t.clip.w){while(value.length&&ctx.measureText(value+'…').width>t.clip.w)value=value.slice(0,-1);value+='…';}
        ctx.fillText(value,t.x,t.y+(t.h-ascent-descent)/2+ascent);ctx.restore();
      });
      icons.forEach((i,n)=>ctx.drawImage(svgImages[n],i.box.x,i.box.y,i.box.w,i.box.h));
      ctx.strokeStyle=getComputedStyle(panel).borderColor;ctx.lineWidth=1;ctx.strokeRect(.5,.5,bounds.width-1,bounds.height-1);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('截图生成失败')),'image/jpeg',.95));
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='局部灯光_'+String(current.number).padStart(3,'0')+'_当前界面对比.jpg';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
      button.title='当前界面对比图已导出（JPG）';
    }catch(error){button.title='导出失败：'+error.message;alert('导出失败，请重试：'+error.message);}
    finally{if(token===loadToken)button.disabled=false;else if(button.isConnected)button.disabled=false;}
  }


  function renderTransform() {
    if (!dialog?.classList.contains("open")) return;
    const views = [...dialog.querySelectorAll(".sync-viewport")];
    const limits = views.map((view) => {
      const fit = fittedSize(view);
      return {
        x: Math.max(0, (fit.width * zoom - view.clientWidth) / (2 * fit.width * zoom)),
        y: Math.max(0, (fit.height * zoom - view.clientHeight) / (2 * fit.height * zoom)),
      };
    });
    const maxX = Math.min(...limits.map((limit) => limit.x));
    const maxY = Math.min(...limits.map((limit) => limit.y));
    centerX = Math.max(0.5 - maxX, Math.min(0.5 + maxX, centerX));
    centerY = Math.max(0.5 - maxY, Math.min(0.5 + maxY, centerY));
    views.forEach((view) => {
      const fit = fittedSize(view);
      const image = view.querySelector("img");
      image.style.width = `${fit.width}px`;
      image.style.height = `${fit.height}px`;
      image.style.transform = `translate(${(0.5 - centerX) * fit.width * zoom}px, ${(0.5 - centerY) * fit.height * zoom}px) scale(${zoom})`;
    });
    dialog.querySelector(".sync-readout").textContent = `${Math.round(zoom * 100)}%`;
  }

  function setZoom(next, view, clientX, clientY) {
    const updated = Math.max(1, Math.min(16, next));
    if (view && updated !== zoom) {
      const fit = fittedSize(view);
      const rect = view.getBoundingClientRect();
      const offsetX = clientX - rect.left - rect.width / 2;
      const offsetY = clientY - rect.top - rect.height / 2;
      centerX += offsetX / (fit.width * zoom) - offsetX / (fit.width * updated);
      centerY += offsetY / (fit.height * zoom) - offsetY / (fit.height * updated);
    }
    zoom = updated;
    if (zoom === 1) centerX = centerY = 0.5;
    renderTransform();
    if (zoom >= 2.25) ensureFullImages();
  }

  function reset() {
    zoom = 1;
    centerX = centerY = 0.5;
    renderTransform();
  }

  function preload(src) {
    if (fullCache.has(src)) return fullCache.get(src);
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = "high";
    const promise = new Promise((resolve, reject) => {
      image.onload = () => resolve(src);
      image.onerror = reject;
      image.src = src;
    });
    promise.image = image;
    fullCache.set(src, promise);
    promise.catch(() => fullCache.delete(src));
    return promise;
  }

  async function ensureFullImages() {
    const token = loadToken;
    const current = scenes[sceneIndex];
    if (!current) return;
    const tasks = columns.map(([key]) => async () => {
      const view = dialog.querySelector(`[data-key="${key}"]`);
      const image = view.querySelector("img");
      if (image.dataset.fullReady === "true") return;
      view.classList.add("loading-full");
      try {
        await preload(current.images[key]);
        if (token !== loadToken) return;
        image.src = current.images[key];
        image.dataset.fullReady = "true";
        if (image.decode) await image.decode().catch(() => {});
      } finally {
        if (token === loadToken) view.classList.remove("loading-full");
      }
    });
    let next = 0;
    async function worker() {
      while (next < tasks.length && token === loadToken) {
        await tasks[next++]().catch(() => {});
      }
    }
    await Promise.all([worker(), worker()]);
    if (token === loadToken) renderTransform();
  }

  async function actualSize() {
    await ensureFullImages();
    const view = dialog.querySelector('[data-key="original"]');
    const image = view.querySelector("img");
    if (image.dataset.fullReady === "true" && image.naturalWidth) {
      setZoom(image.naturalWidth / fittedSize(view).width);
    }
  }

  function showScene() {
    const current = scenes[sceneIndex];
    if (!current) return;
    loadToken += 1;
    dialog.querySelector(".sync-title").textContent = `${String(current.number).padStart(3, "0")}组 · 同步细节对比`;
    dialog.querySelector(".sync-instruction").textContent = "指令："+(current.task||"");
    columns.forEach(([key]) => {
      const view = dialog.querySelector(`[data-key="${key}"]`);
      const image = view.querySelector("img");
      view.classList.remove("loading-full");
      image.dataset.fullReady = "false";
      image.src = current.thumbs[key];
    });
    dialog.querySelector('[data-action="prev"]').disabled = sceneIndex <= 0;
    dialog.querySelector('[data-action="next"]').disabled = sceneIndex >= scenes.length - 1;
    reset();
  }

  function changeScene(delta) {
    const next = Math.max(0, Math.min(scenes.length - 1, sceneIndex + delta));
    if (next === sceneIndex) return;
    sceneIndex = next;
    showScene();
  }

  function close() {
    loadToken += 1;
    dialog.classList.remove("open");
    drag = null;
    opener?.focus();
  }

  document.addEventListener("review:details", (event) => {
    const nextColumns = event.detail.columns || columns;
    if (JSON.stringify(nextColumns) !== JSON.stringify(columns) && dialog) { dialog.remove(); dialog = null; }
    columns = nextColumns;
    if (!dialog) init();
    dialog.querySelector('.sync-grid').style.gridTemplateColumns = 'repeat('+columns.length+',minmax(0,1fr))';
    scenes = event.detail.scenes;
    sceneIndex = Math.max(0, scenes.findIndex((scene) => scene.id === event.detail.id));
    opener = document.querySelector(`[data-detail="${event.detail.id}"]`);
    dialog.classList.add("open");
    showScene();
    dialog.querySelector(".sync-close").focus();
  });

  document.addEventListener("keydown", (event) => {
    if (!dialog?.classList.contains("open")) return;
    if (event.key === "Escape") close();
    if (event.key === "ArrowLeft") changeScene(-1);
    if (event.key === "ArrowRight") changeScene(1);
  });
})();
