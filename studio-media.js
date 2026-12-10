/* 造梦空间站 · 双轨编辑器 / 游戏发布 / 视频播放
 * 不依赖外部模型或第三方 3D 库；几何数据、颜色与人物逻辑均随作品保存。
 */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const EXAMPLE = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
html,body{margin:0;height:100%;overflow:hidden;background:#fff;font-family:system-ui}canvas{display:block;width:100%;height:100%}.hint{position:fixed;left:16px;top:16px;background:#000;color:#fff;padding:10px 14px;border-radius:12px}
</style></head><body><canvas id="game"></canvas><div class="hint">点击画面移动方块</div><script>
const c=document.querySelector('canvas'),x=c.getContext('2d');let px=80,py=80,tx=80,ty=80;
function resize(){c.width=innerWidth;c.height=innerHeight}addEventListener('resize',resize);resize();
c.addEventListener('pointerdown',e=>{tx=e.clientX;ty=e.clientY});
function loop(){px+=(tx-px)*.08;py+=(ty-py)*.08;x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#000';x.fillRect(px-24,py-24,48,48);requestAnimationFrame(loop)}loop();
<\/script></body></html>`;
  const state = { mode: "html", nodes: [], selectedId: "scene", editMode: "point", drag: null, projected: new Map(), initialized: false, dirty: false };
  let canvas, ctx, resizeObserver, previewTimer, serial = 1;

  const meshBox = (sx = 1, sy = 1, sz = 1) => ({
    vertices: [[-sx,-sy,-sz],[sx,-sy,-sz],[sx,sy,-sz],[-sx,sy,-sz],[-sx,-sy,sz],[sx,-sy,sz],[sx,sy,sz],[-sx,sy,sz]],
    faces: [[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[1,5,6,2],[0,3,7,4]]
  });
  function makeMesh(type) {
    if (type === "box") return meshBox(1,1,1);
    if (type === "cuboid") return meshBox(1.5,.7,.8);
    if (type === "triangle") return { vertices: [[-1,-1,-.7],[1,-1,-.7],[0,1,-.7],[-1,-1,.7],[1,-1,.7],[0,1,.7]], faces: [[0,1,2],[3,5,4],[0,3,4,1],[1,4,5,2],[2,5,3,0]] };
    const vertices = [], faces = [], n = 16;
    for (let i=0;i<n;i++) { const a=i/n*Math.PI*2; vertices.push([Math.cos(a)*1.25,Math.sin(a)*1.25,-.18]); }
    for (let i=0;i<n;i++) { const a=i/n*Math.PI*2; vertices.push([Math.cos(a)*1.25,Math.sin(a)*1.25,.18]); }
    faces.push(Array.from({length:n},(_,i)=>n-1-i),Array.from({length:n},(_,i)=>n+i));
    for (let i=0;i<n;i++) faces.push([i,(i+1)%n,(i+1)%n+n,i+n]);
    return { vertices, faces };
  }
  function addNode(type = "object", geometry = "box") {
    const node = { id: `node_${Date.now()}_${serial++}`, type, name: type === "character" ? `人物 ${serial}` : `${geometryName(geometry)} ${serial}`,
      geometry, color: "#111111", position: [0,0,0], rotation: [0,0,0], scale: 1, mesh: makeMesh(geometry), logic: type === "character" ? "// 每帧执行。可修改 node.position、node.rotation、node.color。\n// delta 为上一帧到本帧的秒数。\n" : "" };
    state.nodes.push(node); state.selectedId = node.id; renderTree(); syncInspector(); draw(); return node;
  }
  function geometryName(type) { return ({ box: "正方体", cuboid: "长方体", triangle: "三角体", disc: "圆形" })[type] || "物体"; }
  const selected = () => state.nodes.find(n => n.id === state.selectedId);
  function setMode(mode) {
    state.mode = mode;
    $("htmlStudio").classList.toggle("hidden", mode !== "html"); $("meshStudio").classList.toggle("hidden", mode !== "3d");
    $("htmlModeBtn").classList.toggle("on", mode === "html"); $("meshModeBtn").classList.toggle("on", mode === "3d");
    if (mode === "3d") requestAnimationFrame(resizeCanvas);
  }
  function init() {
    if (state.initialized) { if (state.mode === "3d") resizeCanvas(); return; }
    state.initialized = true;
    $("htmlCode").value = EXAMPLE;
    $("htmlCode").addEventListener("input", () => { clearTimeout(previewTimer); previewTimer = setTimeout(refreshPreview, 350); });
    $("htmlCode").addEventListener("keydown", event => {
      if (event.key === "Tab") { event.preventDefault(); const el=event.target,s=el.selectionStart; el.setRangeText("  ",s,el.selectionEnd,"end"); refreshPreview(); }
    });
    canvas = $("meshCanvas"); ctx = canvas.getContext("2d");
    canvas.addEventListener("pointerdown", pointerDown); canvas.addEventListener("pointermove", pointerMove); canvas.addEventListener("pointerup", pointerUp); canvas.addEventListener("pointercancel", pointerUp);
    resizeObserver = new ResizeObserver(resizeCanvas); resizeObserver.observe(canvas);
    refreshPreview(); renderTree(); syncInspector();
  }
  function refreshPreview() { if ($("htmlPreview")) $("htmlPreview").srcdoc = $("htmlCode").value; }
  function loadExample() { $("htmlCode").value = EXAMPLE; refreshPreview(); }
  function renderTree() {
    const item = n => `<button class="tree-item ${n.id===state.selectedId?"on":""}" onclick="Studio.selectNode('${n.type}','${n.id}')">${esc(n.name)}</button>`;
    $("objectTree").innerHTML = state.nodes.filter(n=>n.type==="object").map(item).join("") || `<p class="hint" style="padding:8px">点击下方几何体新增</p>`;
    $("characterTree").innerHTML = state.nodes.filter(n=>n.type==="character").map(item).join("") || `<p class="hint" style="padding:8px">尚无人物</p>`;
    $("sceneNode").classList.toggle("on", state.selectedId === "scene");
  }
  function selectNode(type, id = "scene") { state.selectedId = id; state.drag = null; renderTree(); syncInspector(); draw(); }
  function syncInspector() {
    const n = selected();
    $("nodeName").value = n ? n.name : "场景"; $("nodeName").disabled = !n;
    $("nodeColor").value = n ? n.color : "#f4f4f4"; $("nodeColor").disabled = !n;
    $("nodeTransform").value = n ? JSON.stringify({ position:n.position,rotation:n.rotation,scale:n.scale }) : JSON.stringify({ position:[0,0,0],rotation:[0,0,0],scale:1 });
    $("nodeTransform").disabled = !n;
    $("characterLogic").disabled = !n || n.type !== "character"; $("characterLogic").classList.toggle("logic-disabled", !n || n.type !== "character");
    $("characterLogic").value = n?.type === "character" ? n.logic : "只有选中左侧「人物」节点后才能编写人物逻辑。";
  }
  function renameSelected(value) { const n=selected(); if(n&&value.trim()){n.name=value.trim().slice(0,30);renderTree();} }
  function setSelectedColor(value) { const n=selected(); if(!n)return; if(!/^#[0-9a-fA-F]{6}$/.test(value))return toast("颜色请使用 #RRGGBB 代码",true); n.color=value; draw(); }
  function applyTransform(value) {
    const n=selected(); if(!n)return;
    try { const t=JSON.parse(value); if(!Array.isArray(t.position)||!Array.isArray(t.rotation)||t.position.length!==3||t.rotation.length!==3)throw new Error();
      n.position=t.position.map(Number);n.rotation=t.rotation.map(Number);n.scale=Math.max(.05,Math.min(20,Number(t.scale)||1));
      if(n.position.some(v=>!Number.isFinite(v))||n.rotation.some(v=>!Number.isFinite(v)))throw new Error(); draw();
    } catch { toast("变换代码格式应为 position[3]、rotation[3]、scale",true); syncInspector(); }
  }
  function setCharacterLogic(value) { const n=selected(); if(n?.type==="character")n.logic=value; }
  function deleteNode() { const n=selected(); if(!n)return toast("场景节点不能删除",true); state.nodes=state.nodes.filter(x=>x.id!==n.id);state.selectedId="scene";renderTree();syncInspector();draw(); }
  function setEditMode(mode) { state.editMode=mode;document.querySelectorAll("[data-edit-mode]").forEach(el=>el.classList.toggle("on",el.dataset.editMode===mode)); }

  function resizeCanvas() {
    if (!canvas) return;
    const rect=canvas.getBoundingClientRect(), dpr=Math.min(devicePixelRatio||1,2);
    if(rect.width<1||rect.height<1)return;
    canvas.width=Math.round(rect.width*dpr);canvas.height=Math.round(rect.height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);draw();
  }
  function rotate(v, r) {
    let [x,y,z]=v;const [rx,ry,rz]=r;
    let c=Math.cos(rx),s=Math.sin(rx);[y,z]=[y*c-z*s,y*s+z*c];
    c=Math.cos(ry);s=Math.sin(ry);[x,z]=[x*c+z*s,-x*s+z*c];
    c=Math.cos(rz);s=Math.sin(rz);[x,y]=[x*c-y*s,x*s+y*c];return[x,y,z];
  }
  function project(node, vertex, width, height) {
    let v=vertex.map(x=>x*node.scale);v=rotate(v,node.rotation);v=v.map((x,i)=>x+node.position[i]);v=rotate(v,[.52,-.62,0]);
    const perspective=6/Math.max(2,6+v[2]), unit=Math.min(width,height)/10;
    return { x:width/2+v[0]*unit*perspective, y:height/2-v[1]*unit*perspective, z:v[2] };
  }
  function rgba(hex, alpha) { const n=parseInt(hex.slice(1),16);return `rgba(${n>>16},${(n>>8)&255},${n&255},${alpha})`; }
  function draw() {
    if(!ctx||!canvas)return;
    const rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height;if(!w||!h)return;
    ctx.clearRect(0,0,w,h);ctx.fillStyle="#f4f4f4";ctx.fillRect(0,0,w,h);
    ctx.strokeStyle="#ddd";ctx.lineWidth=1;
    for(let i=-8;i<=8;i++){ctx.beginPath();ctx.moveTo(w/2+i*32,0);ctx.lineTo(w/2+i*32,h);ctx.stroke();ctx.beginPath();ctx.moveTo(0,h/2+i*32);ctx.lineTo(w,h/2+i*32);ctx.stroke();}
    state.projected.clear();const faces=[];
    for(const n of state.nodes){const points=n.mesh.vertices.map(v=>project(n,v,w,h));state.projected.set(n.id,points);
      n.mesh.faces.forEach((f,fi)=>faces.push({node:n,indices:f,faceIndex:fi,depth:f.reduce((s,i)=>s+points[i].z,0)/f.length}));}
    faces.sort((a,b)=>b.depth-a.depth);
    for(const f of faces){const pts=state.projected.get(f.node.id);ctx.beginPath();f.indices.forEach((i,k)=>k?ctx.lineTo(pts[i].x,pts[i].y):ctx.moveTo(pts[i].x,pts[i].y));ctx.closePath();ctx.fillStyle=rgba(f.node.color,f.node.id===state.selectedId ? .24 : .12);ctx.fill();ctx.strokeStyle=f.node.id===state.selectedId?"#000":"#777";ctx.lineWidth=f.node.id===state.selectedId?2:1;ctx.stroke();}
    const n=selected();if(n){const pts=state.projected.get(n.id)||[];ctx.fillStyle="#fff";ctx.strokeStyle="#000";pts.forEach(p=>{ctx.beginPath();ctx.arc(p.x,p.y,state.editMode==="point"?5:3,0,Math.PI*2);ctx.fill();ctx.stroke();});}
  }
  function pointerPosition(e){const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
  function distanceToSegment(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy;if(!l)return Math.hypot(p.x-a.x,p.y-a.y);const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);}
  function hitTest(p) {
    const n=selected();if(!n)return null;const pts=state.projected.get(n.id)||[];
    if(state.editMode==="point"){let best=-1,d=18;pts.forEach((v,i)=>{const nd=Math.hypot(p.x-v.x,p.y-v.y);if(nd<d){d=nd;best=i;}});return best>=0?{indices:[best]}:null;}
    if(state.editMode==="edge"){let best=null,d=14;const seen=new Set();n.mesh.faces.forEach(f=>f.forEach((a,k)=>{const b=f[(k+1)%f.length],key=[a,b].sort((x,y)=>x-y).join("-");if(seen.has(key))return;seen.add(key);const nd=distanceToSegment(p,pts[a],pts[b]);if(nd<d){d=nd;best=[a,b];}}));return best?{indices:best}:null;}
    let best=null,d=42;n.mesh.faces.forEach((f,fi)=>{const x=f.reduce((s,i)=>s+pts[i].x,0)/f.length,y=f.reduce((s,i)=>s+pts[i].y,0)/f.length,nd=Math.hypot(p.x-x,p.y-y);if(nd<d){d=nd;best={indices:[...f],faceIndex:fi};}});return best;
  }
  function pointerDown(e){if(state.mode!=="3d")return;const p=pointerPosition(e),hit=hitTest(p);if(!hit)return;const n=selected();state.drag={node:n,indices:hit.indices,start:p,original:hit.indices.map(i=>[...n.mesh.vertices[i]])};canvas.setPointerCapture(e.pointerId);e.preventDefault();}
  function pointerMove(e){if(!state.drag)return;const p=pointerPosition(e),d=state.drag,unit=Math.min(canvas.clientWidth,canvas.clientHeight)/10,dx=(p.x-d.start.x)/unit,dy=-(p.y-d.start.y)/unit;d.indices.forEach((vi,k)=>{d.node.mesh.vertices[vi]=[d.original[k][0]+dx/d.node.scale,d.original[k][1]+dy/d.node.scale,d.original[k][2]];});draw();}
  function pointerUp(e){if(state.drag){state.drag=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);}}

  function runtimeRenderer() {
    const c=document.getElementById("world"),x=c.getContext("2d");
    let last=performance.now();
    const keys={};
    function rot(v,r){
      let[a,b,d]=v,c=Math.cos(r[0]),s=Math.sin(r[0]);
      [b,d]=[b*c-d*s,b*s+d*c];
      c=Math.cos(r[1]);s=Math.sin(r[1]);[a,d]=[a*c+d*s,-a*s+d*c];
      c=Math.cos(r[2]);s=Math.sin(r[2]);[a,b]=[a*c-b*s,a*s+b*c];
      return[a,b,d];
    }
    function frame(now){
      const dt=Math.min(.05,(now-last)/1000);last=now;
      for(const n of nodes){
        if(n.type==="character"&&n.run){
          try{n.run(window.game={nodes,keys},n,dt);}catch(e){console.error(e);n.run=null;}
        }
      }
      const w=c.width=innerWidth,h=c.height=innerHeight;
      x.fillStyle="#fff";x.fillRect(0,0,w,h);const faces=[];
      for(const n of nodes){
        n.screen=n.mesh.vertices.map(v=>{
          let p=v.map(a=>a*n.scale);p=rot(p,n.rotation);p=p.map((a,i)=>a+n.position[i]);p=rot(p,[.52,-.62,0]);
          const q=6/Math.max(2,6+p[2]),u=Math.min(w,h)/10;
          return{x:w/2+p[0]*u*q,y:h/2-p[1]*u*q,z:p[2]};
        });
        n.mesh.faces.forEach(f=>faces.push({n,f,z:f.reduce((s,i)=>s+n.screen[i].z,0)/f.length}));
      }
      faces.sort((a,b)=>b.z-a.z);
      for(const a of faces){
        x.beginPath();a.f.forEach((i,k)=>k?x.lineTo(a.n.screen[i].x,a.n.screen[i].y):x.moveTo(a.n.screen[i].x,a.n.screen[i].y));x.closePath();
        x.globalAlpha=.82;x.fillStyle=a.n.color;x.fill();x.globalAlpha=1;x.strokeStyle="#111";x.stroke();
      }
      requestAnimationFrame(frame);
    }
    addEventListener("keydown",e=>keys[e.key.toLowerCase()]=true);
    addEventListener("keyup",e=>keys[e.key.toLowerCase()]=false);
    requestAnimationFrame(frame);
  }
  function build3DHTML() {
    const safeNodes = state.nodes.map(n=>({ ...n, logic: undefined }));
    const logicSources = state.nodes.filter(n=>n.type==="character").map(n=>({id:n.id,logic:n.logic}));
    const data = JSON.stringify(safeNodes).replace(/</g,"\\u003c"), logic = JSON.stringify(logicSources).replace(/</g,"\\u003c");
    return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>3D 作品</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}canvas{display:block}.help{position:fixed;left:12px;top:12px;background:#000;color:#fff;padding:8px 12px;border-radius:10px;font:12px system-ui}</style></head><body><canvas id="world"></canvas><div class="help">造梦空间站 · 3D 作品</div><script>const nodes=${data};const logic=${logic};for(const item of logic){const n=nodes.find(n=>n.id===item.id);if(n)try{n.run=new Function('game','node','delta',item.logic)}catch(e){console.error(e)}}const renderer=${runtimeRenderer.toString()};renderer();<\/script></body></html>`;
  }
  function currentHTML() { return state.mode === "html" ? $("htmlCode").value : build3DHTML(); }
  function exportHTML() {
    const blob=new Blob([currentHTML()],{type:"text/html;charset=utf-8"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`造梦作品-${Date.now()}.html`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  function openPublish() { init();$("workCategory").value=state.mode==="3d"?"3D":"2D";$("workPublishError").textContent="";openModal("publishWorkModal"); }
  async function squareImage(file) {
    if(!file||!file.type.startsWith("image/"))throw new Error("请上传图片头像");
    if(file.size>10*1024*1024)throw new Error("头像图片不能超过 10MB");
    const url=URL.createObjectURL(file),image=new Image();
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error("图片读取失败"));image.src=url;});
    const c=document.createElement("canvas");c.width=c.height=512;const cx=c.getContext("2d");const side=Math.min(image.width,image.height),sx=(image.width-side)/2,sy=(image.height-side)/2;cx.drawImage(image,sx,sy,side,side,0,0,512,512);URL.revokeObjectURL(url);
    const blob=await new Promise(resolve=>c.toBlob(resolve,"image/jpeg",.9));return new File([blob],"avatar.jpg",{type:"image/jpeg"});
  }
  async function submitPublish() {
    const title=$("workTitle").value.trim(),desc=$("workDesc").value.trim(),version=$("workVersion").value.trim(),versionNote=$("workVersionNote").value.trim(),category=$("workCategory").value,avatar=$("workAvatar").files[0],html=currentHTML();
    if(!avatar||!title||!desc||!version||!versionNote)return $("workPublishError").textContent="头像、名字、简介、版本号、版本公告均为必填";
    if(!["2D","3D"].includes(category))return $("workPublishError").textContent="只能单选 2D 或 3D 游戏";
    const done=busyButton($("workPublishBtn"),true,"发布中…");
    try { const square=await squareImage(avatar),avatarUrl=await DreamCloud.upload(square,"game-avatars");
      await DreamCloud.publishWork({title,desc,version,version_note:versionNote,category,avatar_url:avatarUrl,html,pay_enabled:false});
      closeModal("publishWorkModal");$("workAvatar").value="";$("workTitle").value="";$("workDesc").value="";$("workVersionNote").value="";toast("游戏已发布");goPage("plaza");setPlazaTab("game");
    } catch(e){$("workPublishError").textContent=e.message;}finally{done();}
  }
  function busyButton(button,value,text){const old=button.textContent;button.disabled=value;if(value)button.textContent=text;return()=>{button.disabled=false;button.textContent=old;};}
  async function openWork(id) {
    try { const works=await DreamCloud.listWorks(),w=works.find(x=>x.id===String(id));if(!w)return toast("作品不存在",true);
      $("detailContent").innerHTML=`<div class="modal-head"><h2>${esc(w.title)}</h2><div class="sp"></div><button class="close" onclick="closeModal('detailModal')">×</button></div><div class="meta"><span class="tag">${esc(w.category)} 游戏</span><span>${esc(w.authorName)}</span><span>v${esc(w.version)}</span></div><p style="margin:14px 0;line-height:1.7">${esc(w.desc)}</p><p class="hint">版本公告：${esc(w.versionNote||"暂无")}</p><iframe class="game-frame" id="publishedGame" sandbox="allow-scripts" title="${esc(w.title)}"></iframe><div class="modal-actions"><button class="btn" onclick="doTip('${esc(w.uid)}','${esc(w.authorName)}')">打赏创作者</button>${DreamCloud.user?.uid===w.uid?`<button class="btn danger" onclick="Studio.deletePublished('${w.id}')">删除作品</button>`:""}</div>`;
      openModal("detailModal");$("publishedGame").srcdoc=w.html;
    } catch(e){toast(e.message,true);}
  }
  async function deletePublished(id){if(!confirm("确认删除自己的这个作品？此操作只影响该作品，不影响账号或其他数据。"))return;try{await DreamCloud.deleteWork(id);closeModal("detailModal");toast("作品已删除");goPage("plaza");}catch(e){toast(e.message,true);}}
  async function submitVideo() {
    const title=$("videoPublishTitle").value.trim(),desc=$("videoPublishDesc").value.trim(),category=$("videoCategory").value,cover=$("videoCoverFile").files[0],media=$("videoMediaFile").files[0],direct=$("videoUrl").value.trim();
    if(!title||!cover||(!media&&!direct))return $("videoPublishError").textContent="标题、封面和视频文件或直链均为必填";
    if(!DreamCloud.isCloud&&!direct)return $("videoPublishError").textContent="旧接口仅支持视频直链；文件上传请配置 Supabase";
    const button=$("publishVideoModal").querySelector(".btn.primary"),done=busyButton(button,true,"发布中…");
    try { const coverUrl=DreamCloud.isCloud?await DreamCloud.upload(cover,"video-covers"):"";const url=media?await DreamCloud.upload(media,"videos"):direct;
      await DreamCloud.publishVideo({title,desc,category,cover_url:coverUrl,url});closeModal("publishVideoModal");
      ["videoPublishTitle","videoPublishDesc","videoUrl"].forEach(id=>$(id).value="");$("videoCoverFile").value="";$("videoMediaFile").value="";toast("视频已发布");goPage("plaza");setPlazaTab("video");setVideoTab(category);
    } catch(e){$("videoPublishError").textContent=e.message;}finally{done();}
  }

  window.Studio = { init,setMode,loadExample,refreshPreview,addGeometry:type=>addNode("object",type),addCharacter:()=>addNode("character","box"),selectNode,setEditMode,
    renameSelected,setSelectedColor,applyTransform,setCharacterLogic,deleteNode,exportHTML,openPublish,submitPublish,openWork,deletePublished,submitVideo,currentHTML };
})();
