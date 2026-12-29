/* Grand écran : accueil, vote, suspense, vidéo du gagnant, résultats, palmarès.
   Tourne sur l'ordinateur de l'admin. Les photos et vidéos restent dans ce navigateur (IndexedDB). */
const Videos = (()=>{
  let dbp = null; const names = new Map(), urls = new Map();
  const show = (k, blob) => { if(urls.has(k)) URL.revokeObjectURL(urls.get(k)); blob ? urls.set(k, URL.createObjectURL(blob)) : urls.delete(k); };
  const open = () => dbp || (dbp = new Promise((ok,ko)=>{ const r = indexedDB.open("oscars",1);
    r.onupgradeneeded = ()=>r.result.createObjectStore("v"); r.onsuccess = ()=>ok(r.result); r.onerror = ()=>ko(r.error); }));
  const tx = async (mode, f) => { const d = await open(); return new Promise((ok,ko)=>{ const t = d.transaction("v",mode), q = f(t.objectStore("v"));
    t.oncomplete = ()=>ok(q && q.result); t.onerror = t.onabort = ()=>ko(t.error); }); };
  const key = (c,k) => c.name + "\n" + c.nominees[k];
  return {
    key, pkey:(c,k) => "photo\n" + key(c,k), name:k => names.get(k), url:(c,k) => urls.get("photo\n" + key(c,k)),
    async load(){ await tx("readonly", s=>{ const q = s.openCursor(); q.onsuccess = ()=>{ const c = q.result; if(c){ names.set(c.key, c.value.name); if(c.key.startsWith("photo\n") && !urls.has(c.key)) show(c.key, c.value.blob); c.continue(); } }; return q; }); },
    async set(k, f, blob){ await tx("readwrite", s=>s.put({name:f.name, blob:blob||f}, k)); names.set(k, f.name); if(blob) show(k, blob); if(navigator.storage && navigator.storage.persist) navigator.storage.persist(); },
    async del(k){ await tx("readwrite", s=>s.delete(k)); names.delete(k); show(k); },
    async get(k){ if(!names.has(k)) return null; const r = await tx("readonly", s=>s.get(k)); return r && r.blob; },
    // Photo redressée et réduite à 1920 px ; null si le navigateur ne sait pas la lire (HEIC)
    shrink: f => new Promise(ok=>{ const im = new Image(), u = URL.createObjectURL(f);
      im.onerror = ()=>{ URL.revokeObjectURL(u); ok(null); };
      im.onload = ()=>{ const z = Math.min(1, 1920/Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
        c.width = Math.round(im.naturalWidth*z); c.height = Math.round(im.naturalHeight*z); const x = c.getContext("2d");
        x.fillStyle = "#17130d"; x.fillRect(0,0,c.width,c.height); x.drawImage(im,0,0,c.width,c.height); URL.revokeObjectURL(u); c.toBlob(ok,"image/jpeg",.88); };
      im.src = u; }),
    // Certains .mov d'iPhone (HEVC) ne se lisent pas dans tous les navigateurs : on vérifie à l'import
    check: f => new Promise(ok=>{ const v = document.createElement("video"), u = URL.createObjectURL(f); let t;
      const end = r => { clearTimeout(t); v.removeAttribute("src"); URL.revokeObjectURL(u); ok(r); };
      t = setTimeout(()=>end(false), 10000); v.muted = true; v.preload = "auto";
      v.onloadeddata = ()=>end(v.videoWidth > 0); v.onerror = ()=>end(false); v.src = u; })
  };
})();

const vidsBox = h("div",{id:"vids"}), big = h("div",{id:"big"}), bigVid = h("video",{id:"bigvid",playsinline:""});
document.body.append(vidsBox, big);

async function openVideos(){
  let msg = "";
  try{ await Videos.load(); }catch(e){ msg = "Ce navigateur refuse d'enregistrer les vidéos (navigation privée ?)."; }
  const isPhoto = f => f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name);
  const add = async (c, k, f) => {
    try{
      if(isPhoto(f)){ const b = await Videos.shrink(f); if(!b) return "« " + f.name + " » ne se lit pas dans ce navigateur. Convertis-la en JPG."; await Videos.set(Videos.pkey(c,k), f, b); return ""; }
      if(!await Videos.check(f)) return "« " + f.name + " » ne se lit pas dans ce navigateur. Convertis-la en MP4 (H.264).";
      await Videos.set(Videos.key(c,k), f); return "";
    }catch(e){ return "« " + f.name + " » n'a pas pu être enregistré (plus de place ?)."; }
  };
  const pick = (accept, multiple, done) => { const i = h("input",{type:"file",accept,multiple}); i.onchange = ()=>done([...i.files]); i.click(); };
  const draw = () => {
    const box = h("div",{class:"card"}, h("h2",null,"🎬 Photos et vidéos des nominés"),
      h("p",{class:"small"},"Photo : affichée au grand écran pendant le vote, puis avec le nom du gagnant. Vidéo : jouée seulement si le nominé gagne. Les deux sont facultatives."),
      h("p",{class:"small"},"Elles restent sur cet ordinateur, dans ce navigateur : choisis-les sur l'appareil que tu projettes."),
      h("p",{class:"small"},"Pour tout importer d'un coup, nomme tes fichiers « catégorie-nominé » : 1-2.jpg et 1-2.mp4 = catégorie 1, nominé 2."),
      h("div",{class:"toolbar"},
        h("button",{class:"btn ghost",onclick:()=>pick("image/*,video/*", true, async fs=>{ const errs = []; let n = 0;
          for(const f of fs){ const m = f.name.match(/^(\d+)\s*[-_]\s*(\d+)/), c = m && cats()[m[1]-1];
            if(!c || c.nominees[m[2]-1] === undefined){ errs.push("« " + f.name + " » : nom non reconnu."); continue; }
            const e = await add(c, m[2]-1, f); e ? errs.push(e) : n++; }
          msg = n + " fichier" + (n>1?"s":"") + " ajouté" + (n>1?"s":"") + ". " + errs.join(" "); draw(); })},"Importer plusieurs"),
        h("button",{class:"btn",onclick:()=>vidsBox.classList.remove("on")},"Terminé")),
      h("div",{class:"err"}, msg));
    cats().forEach((c,i)=>{
      box.append(h("h3",null,(i+1) + ". " + c.name));
      c.nominees.forEach((n,k)=>{ const vk = Videos.key(c,k), pk = Videos.pkey(c,k), src = Videos.url(c,k), vn = Videos.name(vk);
        const choose = accept => ()=>pick(accept, false, async fs=>{ if(fs[0]){ msg = await add(c, k, fs[0]); draw(); } });
        const drop = (key, what) => h("button",{class:"btn dark","aria-label":"Retirer la " + what,onclick:async()=>{ await Videos.del(key); msg = ""; draw(); }},"✕");
        box.append(h("div",{class:"vr"}, src ? h("img",{src,alt:""}) : null, h("div",{class:"n"}, (k+1) + ". " + n, vn ? h("small",null,"🎬 " + vn) : null)),
          h("div",{class:"va"},
            h("button",{class:"btn dark",onclick:choose("image/*")}, src ? "Changer la photo" : "📷 Photo"), src ? drop(pk,"photo") : null,
            h("button",{class:"btn dark",onclick:choose("video/*")}, vn ? "Changer la vidéo" : "🎬 Vidéo"),
            vn ? h("button",{class:"btn dark","aria-label":"Voir la vidéo",onclick:async()=>{ await playVideo(await Videos.get(vk)); }},"▶") : null, vn ? drop(vk,"vidéo") : null)); });
    });
    const y = vidsBox.scrollTop; vidsBox.replaceChildren(h("div",{class:"wrap"}, box)); vidsBox.scrollTop = msg ? 0 : y;
  };
  draw(); vidsBox.classList.add("on");
}

let endVideo = null;
function playVideo(blob){
  if(!blob) return Promise.resolve();
  return new Promise(ok=>{
    const u = URL.createObjectURL(blob);
    endVideo = ()=>{ endVideo = null; bigVid.onended = bigVid.onerror = null; bigVid.pause(); bigVid.classList.remove("on"); bigVid.removeAttribute("src"); bigVid.load(); URL.revokeObjectURL(u); ok(); };
    (bigOn ? big : document.body).append(bigVid);
    bigVid.onended = bigVid.onerror = ()=>endVideo && endVideo();
    bigVid.onclick = ()=>endVideo && endVideo();
    bigVid.src = u; bigVid.classList.add("on");
    bigVid.play().catch(()=>endVideo && endVideo());
  });
}

/* ---------- Sons fabriqués par la page ---------- */
let ac = null;
function noise(t, len, gain, freq, type){
  const b = ac.createBuffer(1, Math.ceil(ac.sampleRate*len), ac.sampleRate), d = b.getChannelData(0);
  for(let i=0;i<d.length;i++) d[i] = (Math.random()*2-1) * Math.pow(1-i/d.length, 2.5);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = b; f.type = type; f.frequency.value = freq; g.gain.value = gain; s.connect(f).connect(g).connect(ac.destination); s.start(t);
}
function drumroll(sec){ if(!ac) return; const t0 = ac.currentTime + .05;
  for(let t=0;t<sec;t+=.055){ const p = t/sec; noise(t0+t, .09, .10+.45*p*p, 420+500*p, "lowpass"); } }
function cymbal(){ if(!ac) return; noise(ac.currentTime, 2.2, .35, 5000, "highpass"); noise(ac.currentTime, .4, .9, 160, "lowpass"); }

/* ---------- Déroulé ---------- */
let bigOn = false, busy = false, ended = false, wake = null;
const wait = ms => new Promise(r=>setTimeout(r,ms));
async function keepAwake(){ try{ if(!document.hidden && navigator.wakeLock) wake = await navigator.wakeLock.request("screen"); }catch(e){} }
document.addEventListener("visibilitychange", ()=>{ if(bigOn) keepAwake(); });

function openBig(){
  bigOn = true; ended = false; big.classList.add("on");
  try{ ac = ac || new (window.AudioContext||window.webkitAudioContext)(); ac.resume(); }catch(e){}
  if(big.requestFullscreen) big.requestFullscreen().catch(()=>{});
  keepAwake(); Videos.load().then(()=>refresh(true)).catch(()=>{}); if(document.activeElement) document.activeElement.blur(); refresh(true);
}
function closeBig(){
  if(busy) return;
  bigOn = false; big.classList.remove("on"); if(wake) wake.release().catch(()=>{});
  if(document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  if(room) refresh(true);
}

async function bigReveal(pick){
  const i = room.state.current;
  if(busy || (pick === undefined && !Object.keys(votesFor(i)).length)) return;
  busy = true; big.classList.add("busy");
  if(pick === undefined){
    room.state = {current:i, revealed:0, locked:true}; changed();
    drawBig("And the Oscar goes to…");
    const cards = [...big.querySelectorAll(".nom")], T = 9000, t0 = Date.now();
    drumroll(T/1000);
    for(let k=0, p=0; p<1; k++){ p = (Date.now()-t0)/T; cards.forEach((c,x)=>c.classList.toggle("hot", x === k % cards.length)); await wait(90 + 650*p*p*p); }
  }
  big.classList.add("black"); cymbal(); await wait(900);
  const w = pick !== undefined ? [pick] : winners(tally(i));
  if(w.length === 1){ let b = null; try{ b = await Videos.get(Videos.key(cats()[i], w[0])); }catch(e){} drawBig(); await playVideo(b); }
  busy = false; big.classList.remove("busy","black");
  room.state = {current:i, revealed:Date.now(), ...(pick !== undefined ? {pick} : {})};
  changed(); confetti();
}

function mainAction(){
  if(zoom) return unzoom();
  if(busy){ if(endVideo) endVideo(); return; }
  const st = room.state, n = cats().length;
  if(ended) return;
  if(st.current < 0) return openCat(Math.max(0, cats().findIndex((c,k)=>!Object.keys(votesFor(k)).length)));
  if(!st.revealed) return bigReveal();
  if(st.current+1 < n) return openCat(st.current+1);
  ended = true; closeCat();
}
document.addEventListener("keydown", e=>{
  if(!bigOn) return;
  if([" ","ArrowRight","Enter","PageDown"].includes(e.key)){ e.preventDefault(); if(!e.repeat) mainAction(); }
  else if(e.key === "Escape" && !document.fullscreenElement) closeBig();
});

const face = (c,k) => { const u = Videos.url(c,k); return u ? h("img",{src:u,alt:""}) : null; };
let zoom = null;   // photo agrandie pendant le vote
function zoomPhoto(u){ unzoom(); zoom = h("img",{id:"zoom",src:u,alt:"",onclick:unzoom}); big.parentNode.append(zoom); if(bigOn) big.append(zoom); }
function unzoom(){ if(zoom){ zoom.remove(); zoom = null; } }
const joinLink = () => { const u = new URL(location.href); u.searchParams.set("room", code); return u.href; };
function drawBig(over){
  const st = room.state, i = st.current, c = cats()[i], stage = h("div",{class:"stage"}); let label = "";
  const here = Object.entries(room.players).filter(([id,p])=>online(p) || votesFor(i)[id]);
  if(ended){
    const pal = h("div",{class:"pal"});
    cats().forEach((x,k)=>{ const w = room.picks && room.picks[k] !== undefined ? [room.picks[k]] : winners(tally(k)); if(w.length) pal.append(h("div",null, x.name + " : ", h("b",null, w.map(y=>x.nominees[y]).join(" & ")))); });
    stage.append(h("div",{class:"ttl"},"🏆 Le palmarès"), pal);
  } else if(!c){
    const q = qrcode(0,"M"); q.addData(joinLink()); q.make();
    const qr = h("div",{class:"qr"}); qr.innerHTML = q.createSvgTag({cellSize:4,margin:0,scalable:true});
    stage.append(h("div",{class:"ttl"},"🏆 Les Oscars de la bande"),
      h("div",{class:"lobby"}, qr, h("div",null, h("div",{class:"over"},"Scanne, ou entre le code"), h("div",{class:"bigcode"}, code),
        h("div",{class:"count"}, h("b",null,here.length), here.length>1 ? " votants connectés" : " votant connecté"))),
      h("div",{class:"names"}, ...here.map(([,p])=>h("span",{class:"pill ok"},p.name))));
    label = "Commencer";
  } else if(st.revealed){
    const t = tally(i), w = winners(t, st.pick), tie = w.length > 1;
    stage.append(h("div",{class:"over"}, c.name), (w.length === 1 && face(c,w[0])) || h("div",{class:"cup"},"🏆"));
    if(tie) stage.append(h("div",{class:"champ"},"Égalité !"), h("p",null,"Départagez-les à l'applaudimètre, puis cliquez sur le gagnant."),
      h("div",{class:"cards"}, ...w.map(k=>h("button",{class:"nom",onclick:()=>bigReveal(k)}, face(c,k), h("span",null,c.nominees[k])))));
    else stage.append(h("div",{class:"champ"}, w.length ? c.nominees[w[0]] : "Aucun vote"), h("div",{class:"res"}, bars(c.nominees, t, st.pick)));
    label = i+1 < cats().length ? "Catégorie suivante ›" : "Voir le palmarès ›";
  } else {
    const nb = Object.keys(votesFor(i)).length;
    stage.append(h("div",{class:"over"}, over ? c.name : "Catégorie " + (i+1) + " / " + cats().length),
      h("div",{class:"ttl"}, over || c.name),
      h("div",{class:"cards"+(c.nominees.length>4?" many":"")}, ...c.nominees.map((n,k)=>{ const u = Videos.url(c,k); return h("div",{class:"nom"+(u?" zoomable":""), onclick:u && !over ? ()=>zoomPhoto(u) : null}, face(c,k), h("span",null,n)); })));
    if(!over) stage.append(h("div",{class:"count"}, h("b",null, nb + " / " + here.length), nb>1 ? " ont voté" : " a voté"),
      h("div",{class:"names"}, ...here.map(([id,p])=>h("span",{class:"pill"+(votesFor(i)[id]?" ok":"")}, (votesFor(i)[id]?"✓ ":"") + p.name))));
    label = nb || busy ? "🥁 Révéler" : "En attente des votes…";
  }
  big.replaceChildren(stage, ...(zoom ? [zoom] : []), h("div",{class:"ctrl"},
    h("button",{class:"btn dark",onclick:closeBig},"☰ Admin"),
    label && h("button",{class:"btn",onclick:mainAction}, busy ? "Passer la vidéo" : label)));
}
