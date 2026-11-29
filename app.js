(function(){
"use strict";
const D = window.CRASHES, C = D.cols, N = D.n, DICT = D.dict, RD = window.ROADS;
const $ = s => document.querySelector(s);
const fmt = n => n.toLocaleString("en-IN");
const pct = (a,b) => b ? Math.round(100*a/b) + "%" : "–";
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const ix = (k, v) => DICT[k].indexOf(v);

/* ---------- precomputed per-crash fields ---------- */
const LAT0 = 9.0, LON0 = 76.8, KX = 111320*Math.cos(LAT0*Math.PI/180), KY = 110574;
const X = new Float64Array(N), Y = new Float64Array(N);
for (let i=0;i<N;i++){ X[i]=(C.lon[i]-LON0)*KX; Y[i]=(C.lat[i]-LAT0)*KY; }
const SEV = DICT.sev; const S_F = ix("sev","Fatal"), S_G = ix("sev","Grievous"), S_M = ix("sev","Minor");
const isFG = i => C.sev[i]===S_F || C.sev[i]===S_G;
const YEARS = [...new Set(C.yr)].sort();

const V_SPEED = ix("viol","Over Speeding");
const V_BEHAV = ["Driving on Wrong Side","Drunken driving","Jumping Red Light","Use of mobile phone"].map(v=>ix("viol",v));
const CO_PED = ix("coll","Hit Pedestrian"), CO_HEAD = ix("coll","Head on Collision");
const DV_NO = ix("div","No divider"), LN_SINGLE = ix("lanes","Single");
const FACTORS = [
  {id:"night", label:"Dark hours, 7 pm to 6 am", t:i=>C.hour[i]>=19||(C.hour[i]>=0&&C.hour[i]<6)},
  {id:"speed", label:"Over-speeding", t:i=>C.viol[i]===V_SPEED},
  {id:"behav", label:"Wrong side, drunk, red light or phone", t:i=>V_BEHAV.includes(C.viol[i])},
  {id:"tw",    label:"Two-wheeler involved", t:i=>(C.vm[i]&1)===1},
  {id:"ped",   label:"Pedestrian hit", t:i=>C.coll[i]===CO_PED||C.ped[i]===1},
  {id:"head",  label:"Head-on collision", t:i=>C.coll[i]===CO_HEAD},
  {id:"nodiv", label:"No median or divider", t:i=>C.div[i]===DV_NO},
  {id:"single",label:"Single-lane road", t:i=>C.lanes[i]===LN_SINGLE},
];
const FM = new Uint16Array(N);
for (let i=0;i<N;i++){ let m=0; FACTORS.forEach((f,b)=>{ if(f.t(i)) m|=1<<b; }); FM[i]=m; }
const BANDS = [["Night, 0–6 h",0,6],["Morning, 6–10 h",6,10],["Midday, 10–16 h",10,16],["Evening, 16–20 h",16,20],["Late evening, 20–24 h",20,24],["Time not recorded",-1,0]];
const band = i => { const h=C.hour[i]; if(h<0) return 5; for(let b=0;b<5;b++) if(h>=BANDS[b][1]&&h<BANDS[b][2]) return b; return 5; };
const BAND = new Uint8Array(N); for (let i=0;i<N;i++) BAND[i]=band(i);

/* ---------- filter definitions ---------- */
const VARS = [
  {k:"band", label:"Time of day", vals:BANDS.map(b=>b[0]), get:i=>BAND[i]},
  {k:"viol", label:"Violation", vals:DICT.viol, get:i=>C.viol[i]},
  {k:"veh",  label:"Vehicle type (any involved)", vals:D.veh, multi:true},
  {k:"coll", label:"Collision type", vals:DICT.coll, get:i=>C.coll[i]},
  {k:"lanes",label:"Number of lanes", vals:DICT.lanes, get:i=>C.lanes[i]},
  {k:"div",  label:"Median or divider", vals:DICT.div, get:i=>C.div[i]},
  {k:"area", label:"Area", vals:DICT.area, get:i=>C.area[i]},
  {k:"dist", label:"Police district", vals:DICT.dist, get:i=>C.dist[i]},
];
const DEFAULTS = {years:YEARS.slice(), winFrom:Math.max(YEARS[0],YEARS[YEARS.length-1]-2), winTo:YEARS[YEARS.length-1]};
const st = { years:new Set(YEARS), sev:new Set(SEV.map((_,i)=>i)), road:new Set(DICT.road.map((_,i)=>i)), vars:{}, sus:true };
VARS.forEach(v=>st.vars[v.k]=new Set(v.vals.map((_,i)=>i)));

function counts(get){ const c=new Map(); for(let i=0;i<N;i++){const k=get(i); c.set(k,(c.get(k)||0)+1);} return c; }

/* ---------- build controls ---------- */
function chipGroup(el, labels, set, colors, cnt){
  el.innerHTML = "";
  labels.forEach((l,i)=>{
    const b=document.createElement("button"); b.className="chip"; b.type="button";
    b.setAttribute("aria-pressed", set.has(i));
    b.innerHTML = (colors?`<span class="sw" style="background:${colors[i]}"></span>`:"")+esc(l)+(cnt?` <small class="note">${fmt(cnt.get(i)||0)}</small>`:"");
    b.onclick=()=>{ set.has(i)?set.delete(i):set.add(i); b.setAttribute("aria-pressed", set.has(i)); schedule(); };
    el.appendChild(b);
  });
}
const SEVCOL = () => [css("--fatal"),css("--griev"),css("--minor"),css("--noinj")];
function sevColors(){ return SEV.map(s=>({Fatal:css("--fatal"),Grievous:css("--griev"),Minor:css("--minor")}[s]||css("--noinj"))); }

function buildControls(){
  const yc=$("#f-years"); yc.innerHTML="";
  YEARS.forEach(y=>{ const b=document.createElement("button"); b.className="chip"; b.type="button"; b.textContent=y;
    b.setAttribute("aria-pressed", st.years.has(y));
    b.onclick=()=>{ st.years.has(y)?st.years.delete(y):st.years.add(y); b.setAttribute("aria-pressed",st.years.has(y)); schedule(); }; yc.appendChild(b); });
  ["#win-from","#win-to"].forEach((s,j)=>{ const el=$(s); el.innerHTML=YEARS.map(y=>`<option>${y}</option>`).join(""); el.value=j?DEFAULTS.winTo:DEFAULTS.winFrom; el.onchange=schedule; });
  chipGroup($("#f-sev"), SEV, st.sev, sevColors(), counts(i=>C.sev[i]));
  chipGroup($("#f-road"), DICT.road, st.road, null, counts(i=>C.road[i]));
  const fv=$("#f-vars"); fv.innerHTML="";
  VARS.forEach(v=>{
    const cnt = v.multi ? (()=>{const m=new Map(); for(let i=0;i<N;i++) for(let b=0;b<v.vals.length;b++) if(C.vm[i]&(1<<b)) m.set(b,(m.get(b)||0)+1); return m;})() : counts(v.get);
    const d=document.createElement("details"); d.className="var";
    d.innerHTML=`<summary>${esc(v.label)}<em id="sum-${v.k}">all</em></summary><div class="opts"><div class="mini"><button type="button" data-a="all">All</button><button type="button" data-a="none">None</button></div>${
      v.vals.map((l,i)=>`<label><input type="checkbox" id="fv-${v.k}-${i}" data-i="${i}" ${st.vars[v.k].has(i)?"checked":""}> ${esc(l)}<small>${fmt(cnt.get(i)||0)}</small></label>`).join("")}</div>`;
    d.querySelectorAll("input").forEach(inp=>inp.onchange=()=>{ const i=+inp.dataset.i; inp.checked?st.vars[v.k].add(i):st.vars[v.k].delete(i); varSummary(v); schedule(); });
    d.querySelectorAll(".mini button").forEach(b=>b.onclick=()=>{ const all=b.dataset.a==="all";
      d.querySelectorAll("input").forEach(inp=>{ inp.checked=all; const i=+inp.dataset.i; all?st.vars[v.k].add(i):st.vars[v.k].delete(i); }); varSummary(v); schedule(); });
    fv.appendChild(d); varSummary(v);
  });
  const fc=$("#c-factors"); fc.innerHTML = FACTORS.map((f,b)=>`<div class="row"><label for="w-${f.id}">${esc(f.label)}</label><input type="number" id="w-${f.id}" value="${f.id==="behav"?2:1}" min="0" step="0.5"></div>`).join("");
  document.querySelectorAll(".rail input[type=number], .rail select").forEach(el=>el.addEventListener("input",schedule));
  $("#f-sus").onchange=()=>{ st.sus=$("#f-sus").checked; schedule(); };
  let sc=0; for(let i=0;i<N;i++) sc+=C.sus[i]; $("#susnote").textContent=`(${fmt(sc)} crashes)`;
}
function varSummary(v){ const s=st.vars[v.k]; $("#sum-"+v.k).textContent = s.size===v.vals.length?"all":s.size===0?"none":`${s.size} of ${v.vals.length}`; }

/* ---------- parameters ---------- */
function P(){
  const n=s=>+$(s).value||0;
  return { len:n("#c-len"), R:n("#c-len")/2, mfg:n("#c-mfg"), mk:n("#c-mk"), mnh:$("#c-mnh").checked,
    wf:n("#c-wf"), wg:n("#c-wg"), wm:n("#c-wm"), csi:n("#c-csi"), rthr:n("#c-rthr"),
    w:FACTORS.map(f=>n("#w-"+f.id)), rank:$("#c-rank").value, show:$("#c-show").value,
    from:Math.min(n("#win-from"),n("#win-to")), to:Math.max(n("#win-from"),n("#win-to")) };
}
function passBase(i){
  if(!st.years.has(C.yr[i])||!st.sev.has(C.sev[i])||!st.road.has(C.road[i])) return false;
  if(st.sus && C.sus[i]) return false;
  for(const v of VARS){
    const s=st.vars[v.k];
    if(v.multi){ if(s.size<v.vals.length){ let ok=false; for(const b of s) if(C.vm[i]&(1<<b)){ok=true;break;} if(!ok) return false; } }
    else if(!s.has(v.get(i))) return false;
  }
  return true;
}

/* ---------- spatial helpers ---------- */
function grid(list, cell){ const g=new Map(); for(const i of list){ const k=key(Math.floor(X[i]/cell),Math.floor(Y[i]/cell)); let a=g.get(k); if(!a) g.set(k,a=[]); a.push(i);} return g; }
const key=(gx,gy)=>(gx+20000)*100000+(gy+20000);
function near(g, cell, x, y, r){ const out=[]; const gx=Math.floor(x/cell), gy=Math.floor(y/cell), s=Math.ceil(r/cell), r2=r*r;
  for(let a=gx-s;a<=gx+s;a++) for(let b=gy-s;b<=gy+s;b++){ const arr=g.get(key(a,b)); if(!arr) continue; for(const j of arr){ const dx=X[j]-x, dy=Y[j]-y; if(dx*dx+dy*dy<=r2) out.push(j);} } return out; }

/* ---------- aggregate stats for a set of crashes ---------- */
function agg(list, p){
  const a={n:0,fc:0,gc:0,mc:0,killed:0,gp:0,fg:0,fac:new Array(FACTORS.length).fill(0)};
  for(const i of list){ a.n++; a.killed+=C.k[i]; a.gp+=C.g[i];
    const s=C.sev[i]; if(s===S_F)a.fc++; else if(s===S_G)a.gc++; else if(s===S_M)a.mc++;
    if(s===S_F||s===S_G){ a.fg++; for(let b=0;b<FACTORS.length;b++) if(FM[i]&(1<<b)) a.fac[b]++; } }
  a.csi = p.wf*a.fc + p.wg*a.gc + p.wm*a.mc;
  a.roadar = a.csi + a.fac.reduce((s,v,b)=>s+v*p.w[b],0);
  return a;
}
const rankKey=(a,p)=>p.rank==="csi"?a.csi:p.rank==="roadar"?a.roadar:p.rank==="fg"?a.fg:a.killed;

/* ---------- max-heap ---------- */
class Heap{ constructor(){this.a=[];} push(k,v){const a=this.a;a.push([k,v]);let i=a.length-1;while(i>0){const p=(i-1)>>1;if(a[p][0]>=a[i][0])break;[a[p],a[i]]=[a[i],a[p]];i=p;}}
  pop(){const a=this.a,t=a[0],l=a.pop();if(a.length){a[0]=l;let i=0;for(;;){let m=i;const L=2*i+1,R=L+1;if(L<a.length&&a[L][0]>a[m][0])m=L;if(R<a.length&&a[R][0]>a[m][0])m=R;if(m===i)break;[a[m],a[i]]=[a[i],a[m]];i=m;}}return t;}
  get size(){return this.a.length;} top(){return this.a[0];} }

/* ---------- black spot detection ---------- */
let base=[], win=[], spots=[], allClusters=[], sel=null, risk=null;
const NH = ix("road","National Highway");
function mode(list, col, skip){ const m=new Map(); for(const i of list){ const v=C[col][i]; if(skip!=null&&v===skip) continue; m.set(v,(m.get(v)||0)+1);} let b=-1,bv=null; for(const [v,c] of m) if(c>b){b=c;bv=v;} return bv; }
function modeStr(list){ const m=new Map(); for(const i of list){ const v=(C.place[i]||"").trim(); if(!v) continue; m.set(v,(m.get(v)||0)+1);} let b=-1,bv=""; for(const [v,c] of m) if(c>b){b=c;bv=v;} return bv; }

function analyze(){
  const p=P();
  base=[]; win=[];
  for(let i=0;i<N;i++) if(passBase(i)){ base.push(i); if(C.yr[i]>=p.from&&C.yr[i]<=p.to) win.push(i); }
  const R=p.R, g=grid(win,R);
  const nb=new Map(); for(const i of win) nb.set(i, near(g,R,X[i],Y[i],R));
  const used=new Uint8Array(N), heap=new Heap();
  for(const i of win){ const k=rankKey(agg(nb.get(i),p),p); if(k>0) heap.push(k,i); }
  const clusters=[];
  while(heap.size && clusters.length<2500){
    const [k,i]=heap.pop(); if(used[i]) continue;
    const mem=nb.get(i).filter(j=>!used[j]); const a=agg(mem,p); const k2=rankKey(a,p);
    if(k2<=0) continue;
    if(heap.size && k2<heap.top()[0]-1e-9){ heap.push(k2,i); continue; }
    for(const j of mem) used[j]=1;
    let sx=0,sy=0; for(const j of mem){sx+=X[j];sy+=Y[j];}
    const cx=sx/mem.length, cy=sy/mem.length;
    a.members=mem; a.x=cx; a.y=cy; a.lat=LAT0+cy/KY; a.lon=LON0+cx/KX;
    clusters.push(a);
  }
  // labels, flags, history
  const gb=grid(base,R);
  const names=DICT.rname, notRec=names.indexOf("Not recorded");
  for(const a of clusters){
    a.road=DICT.road[mode(a.members,"road")]; a.ps=DICT.ps[mode(a.members,"ps")];
    const rn=mode(a.members,"rname",notRec); a.rname=rn==null?"":names[rn];
    const rno=mode(a.members,"roadno",DICT.roadno.indexOf("Not recorded")); a.roadno=rno==null?"":DICT.roadno[rno];
    a.place=modeStr(a.members)||a.rname||"Unnamed stretch";
    a.isNH = a.road==="National Highway";
    a.morth = (a.fg>=p.mfg || a.killed>=p.mk) && (!p.mnh || a.isNH);
    a.csiOK = a.csi>=p.csi; a.roadarOK = a.roadar>=p.rthr;
    a.any = a.morth||a.csiOK||a.roadarOK;
    const hist=near(gb,R,a.x,a.y,R); a.hist=hist;
    a.byYear=YEARS.map(y=>{ let n=0,fg=0,k=0; for(const j of hist) if(C.yr[j]===y){n++; if(isFG(j))fg++; k+=C.k[j];} return {y,n,fg,k}; });
  }
  allClusters=clusters;
  const flt={any:a=>a.any,morth:a=>a.morth,csi:a=>a.csiOK,roadar:a=>a.roadarOK,all:()=>true}[p.show];
  spots=clusters.filter(flt).sort((a,b)=>rankKey(b,p)-rankKey(a,p)||b.csi-a.csi||b.n-a.n);
  if(p.show==="all") spots=spots.slice(0,300);
  spots.forEach((s,r)=>s.rank=r+1);
  if(sel && !spots.includes(sel)) sel=null;
  risk=riskModel(p);
  render(p);
}

/* ---------- risk outlook: Empirical Bayes on road cells ---------- */
const CLS_RANK={NH:4,SH:3,MDR:2};
let roadCells=null, roadCellSize=0;
function rasterRoads(cell){
  if(roadCells&&roadCellSize===cell) return roadCells;
  const m=new Map();
  for(const cls of RD.classes){ const r=CLS_RANK[cls];
    for(const line of RD.roads[cls]) for(let s=0;s<line.length-1;s++){
      const x1=(line[s][1]-LON0)*KX,y1=(line[s][0]-LAT0)*KY,x2=(line[s+1][1]-LON0)*KX,y2=(line[s+1][0]-LAT0)*KY;
      const L=Math.hypot(x2-x1,y2-y1), steps=Math.max(1,Math.ceil(L/(cell/3)));
      for(let t=0;t<=steps;t++){ const x=x1+(x2-x1)*t/steps,y=y1+(y2-y1)*t/steps; const k=key(Math.floor(x/cell),Math.floor(y/cell)); if((m.get(k)||0)<r) m.set(k,r); }
    } }
  roadCells=m; roadCellSize=cell; return m;
}
const GROUPS=["Off the road network","Other roads","Major district roads (MDR)","State highways (SH)","National highways (NH)"];
function ebFit(cells, yearsUsed){
  // cells: Map key -> {grp, n}; returns per-cell EB annual rate
  const byG=GROUPS.map(()=>[]); for(const c of cells.values()) byG[c.grp].push(c.n);
  const par=byG.map(arr=>{ const k=arr.length||1, m=arr.reduce((s,v)=>s+v,0)/k, v=arr.reduce((s,x)=>s+(x-m)*(x-m),0)/Math.max(1,k-1);
    const phi = v>m ? m*m/(v-m) : 1e6; return {m, phi, w: 1/(1+m/phi), cells:arr.length}; });
  for(const c of cells.values()){ const q=par[c.grp]; c.eb=q.w*q.m+(1-q.w)*c.n; c.rate=c.eb/yearsUsed; }
  return par;
}
function buildCells(list, cell, yrs){
  const rc=rasterRoads(cell), cells=new Map();
  for(const [k,r] of rc) cells.set(k,{k,grp:r,n:0,by:{}});
  for(const i of list){ if(!isFG(i)||!yrs.includes(C.yr[i])) continue;
    const k=key(Math.floor(X[i]/cell),Math.floor(Y[i]/cell)); let c=cells.get(k);
    if(!c){ c={k,grp:0,n:0,by:{}}; cells.set(k,c); }
    c.n++; c.by[C.yr[i]]=(c.by[C.yr[i]]||0)+1; }
  return cells;
}
function riskModel(p){
  const cell=p.len, yrs=YEARS.filter(y=>st.years.has(y)); if(!yrs.length) return null;
  const cells=buildCells(base,cell,yrs); const par=ebFit(cells,yrs.length);
  const arr=[...cells.values()].filter(c=>c.n>0||c.rate>0).sort((a,b)=>b.rate-a.rate);
  arr.forEach(c=>{ const gx=Math.floor(c.k/100000)-20000, gy=c.k%100000-20000; c.gx=gx; c.gy=gy;
    c.lat=LAT0+(gy+.5)*cell/KY; c.lon=LON0+(gx+.5)*cell/KX; });
  const spotNear=c=>spots.some(s=>Math.hypot(s.x-(c.gx+.5)*cell,s.y-(c.gy+.5)*cell)<cell);
  const next=arr.filter(c=>!spotNear(c)).slice(0,15);
  const last=yrs[yrs.length-1], prev=yrs.slice(0,-1);
  const rising=prev.length?arr.filter(c=>{ const l=c.by[last]||0, pm=prev.reduce((s,y)=>s+(c.by[y]||0),0)/prev.length; return l>=3 && l>=2*pm; }).sort((a,b)=>(b.by[last]||0)-(a.by[last]||0)).slice(0,10):[];
  const near1=allClusters.filter(a=>!a.morth && a.fg>=Math.max(1,p.mfg-2) && a.fg<p.mfg).sort((a,b)=>b.fg-a.fg||b.csi-a.csi).slice(0,10);
  // backtest: train on all but last 2 selected years, test on last 2
  let bt=null;
  if(yrs.length>=4){
    const tr=yrs.slice(0,-2), te=yrs.slice(-2);
    const ct=buildCells(base,cell,tr); ebFit(ct,tr.length);
    const testN=new Map(); let tot=0;
    for(const i of base){ if(!isFG(i)||!te.includes(C.yr[i])) continue; const k=key(Math.floor(X[i]/cell),Math.floor(Y[i]/cell)); testN.set(k,(testN.get(k)||0)+1); tot++; }
    const K=50, roadCount=[...ct.values()].filter(c=>c.grp>0).length||ct.size;
    const cap=sorter=>{ const top=[...ct.values()].sort(sorter).slice(0,K); return top.reduce((s,c)=>s+(testN.get(c.k)||0),0); };
    bt={tr,te,K,tot,eb:cap((a,b)=>b.rate-a.rate||b.n-a.n),raw:cap((a,b)=>b.n-a.n||b.rate-a.rate),cells:roadCount};
  }
  return {cells:arr,par,next,rising,near1,bt,yrs,cell};
}

/* ---------- map ---------- */
const map=L.map("map",{preferCanvas:true,zoomControl:true,attributionControl:true}).setView([8.98,76.78],10);
const canvas=L.canvas({padding:.3});
const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap contributors"});
const L_roads=L.layerGroup(), L_bnd=L.layerGroup(), L_crash=L.layerGroup(), L_spots=L.layerGroup(), L_risk=L.layerGroup();
map.attributionControl.addAttribution("Roads: Road details GeoPackage (KPWD + NH)");
const LAYERS=[["tiles","Street map tiles (needs internet)",tiles,false],["roads","Road network",L_roads,true],["bnd","District boundary",L_bnd,true],
  ["crash","Crashes",L_crash,true],["spots","Black spots",L_spots,true],["risk","Risk outlook cells",L_risk,false]];
function buildLayerBox(){
  $("#layers").innerHTML=`<details id="ly-box" ${innerWidth>900?"open":""}><summary>Map layers</summary><div class="lyopts">${LAYERS.map(([id,l,,on])=>`<label class="toggle"><input type="checkbox" id="ly-${id}" ${on?"checked":""}> ${l}</label>`).join("")}</div></details>`;
  LAYERS.forEach(([id,,layer,on])=>{ if(on) layer.addTo(map); $("#ly-"+id).onchange=e=>{ e.target.checked?layer.addTo(map):map.removeLayer(layer); legend(); }; });
}
function drawStatic(){
  L_roads.clearLayers(); L_bnd.clearLayers();
  const style={NH:[css("--road-trunk"),2.6],SH:[css("--road-primary"),2],MDR:[css("--road-secondary"),1.4]};
  for(const cls of [...RD.classes].reverse()){ const [c,w]=style[cls]; L.polyline(RD.roads[cls],{color:c,weight:w,opacity:.9,renderer:canvas,interactive:false}).addTo(L_roads); }
  L.polygon(RD.boundary,{color:css("--boundary"),weight:1.4,dashArray:"5 4",fill:false,interactive:false}).addTo(L_bnd);
}
function drawCrashes(){
  L_crash.clearLayers(); const col=sevColors(); const z=map.getZoom(), r=z>=14?4:z>=12?2.4:1.3;
  // draw least severe first so fatal dots sit on top
  const order=base.slice().sort((a,b)=>C.sev[b]-C.sev[a]);
  for(const i of order){ L.circleMarker([C.lat[i],C.lon[i]],{renderer:canvas,radius:C.sev[i]===S_F?r+1:r,stroke:false,fillColor:col[C.sev[i]],fillOpacity:C.sev[i]===S_F?.85:.45})
    .bindPopup(()=>crashPopup(i)).addTo(L_crash); }
}
function crashPopup(i){
  const v=D.veh.filter((_,b)=>C.vm[i]&(1<<b)).join(", ")||"Not recorded";
  return `<b>${esc(C.place[i]||"Unnamed place")}</b><br>${esc(C.date[i])} · ${C.hour[i]>=0?String(C.hour[i]).padStart(2,"0")+":00 h":"time not recorded"}<br>
  ${esc(SEV[C.sev[i]])} · killed ${C.k[i]}, grievous ${C.g[i]}<br>${esc(DICT.coll[C.coll[i]])} · ${esc(DICT.viol[C.viol[i]])}<br>Vehicles: ${esc(v)}<br>
  ${esc(DICT.road[C.road[i]])}${DICT.rname[C.rname[i]]!=="Not recorded"?" · "+esc(DICT.rname[C.rname[i]]):""}<br><span style="color:var(--muted)">${esc(C.id[i])}${C.sus[i]?" · stacked GPS point":""}</span>`;
}
const spotColor=s=>s.morth?css("--morth"):s.csiOK?css("--csi"):s.roadarOK?css("--roadar"):css("--noinj");
function drawSpots(p){
  L_spots.clearLayers();
  for(const s of spots.slice().reverse()){
    const c=spotColor(s);
    L.circle([s.lat,s.lon],{radius:p.R,color:c,weight:s===sel?3.5:2,fillColor:c,fillOpacity:s===sel?.28:.14}).on("click",()=>select(s,true)).addTo(L_spots);
    if(s.rank<=30) L.marker([s.lat,s.lon],{icon:L.divIcon({className:"",html:`<div class="rank-label" style="--c:${c}">${s.rank}</div>`,iconSize:[22,18],iconAnchor:[11,9]}),keyboard:false})
      .on("click",()=>select(s,true)).addTo(L_spots);
  }
}
function drawRisk(){
  L_risk.clearLayers(); if(!risk) return; const top=risk.cells.slice(0,300); if(!top.length) return;
  const mx=top[0].rate, cell=risk.cell, col=css("--risk");
  for(const c of top){ const la=LAT0+c.gy*cell/KY, lo=LON0+c.gx*cell/KX;
    L.rectangle([[la,lo],[la+cell/KY,lo+cell/KX]],{renderer:canvas,weight:.5,color:col,fillColor:col,fillOpacity:.08+.45*c.rate/mx})
      .bindPopup(`<b>Risk outlook cell</b><br>Expected fatal or grievous crashes a year: <b>${c.rate.toFixed(2)}</b><br>Observed: ${c.n} in ${risk.yrs.length} years<br>${GROUPS[c.grp]}`).addTo(L_risk); }
}
function legend(){
  const sc=sevColors(); const rows=[];
  if(map.hasLayer(L_crash)) rows.push(SEV.map((s,i)=>`<div><i style="background:${sc[i]}"></i>${esc(s)} crash</div>`).join(""));
  if(map.hasLayer(L_spots)) rows.push(`<div><i class="ring" style="border-color:${css("--morth")}"></i>Meets MoRTH</div><div><i class="ring" style="border-color:${css("--csi")}"></i>Meets CSI only</div><div><i class="ring" style="border-color:${css("--roadar")}"></i>Meets Roadar only</div>`);
  if(map.hasLayer(L_risk)) rows.push(`<div><i class="sq" style="background:${css("--risk")}"></i>Risk outlook, darker is higher</div>`);
  $("#legend").innerHTML=rows.join("")||"<div>No layers on</div>";
}
map.on("zoomend",()=>{ drawCrashes(); });

/* ---------- panels ---------- */
function render(p){
  let k=0,g=0; for(const i of base){k+=C.k[i];g+=C.g[i];}
  $("#k-crashes").textContent=fmt(base.length); $("#k-killed").textContent=fmt(k); $("#k-griev").textContent=fmt(g);
  $("#k-spots").textContent=fmt(allClusters.filter(s=>s.morth).length); $("#k-csi").textContent=fmt(allClusters.filter(s=>s.csiOK).length); $("#k-roadar").textContent=fmt(allClusters.filter(s=>s.roadarOK).length);
  drawCrashes(); drawSpots(p); drawRisk(); legend();
  renderRank(p); renderSpot(p); renderHist(); renderRisk(p); renderMethod(p);
}
const badges=s=>`<span class="badges"><span class="b ${s.morth?"m":"off"}">MoRTH</span><span class="b ${s.csiOK?"c":"off"}">CSI</span><span class="b ${s.roadarOK?"r":"off"}">Roadar</span></span>`;
function renderRank(p){
  const v=$("#v-rank"); const nAny=spots.filter(s=>s.any).length;
  const cnt={m:spots.filter(s=>s.morth).length,c:spots.filter(s=>s.csiOK).length,r:spots.filter(s=>s.roadarOK).length};
  v.innerHTML=`<p class="note"><b>${fmt(nAny)}</b> stretches of ${p.len} m meet at least one criterion in ${p.from}–${p.to}: <b>${cnt.m}</b> MoRTH, <b>${cnt.c}</b> CSI, <b>${cnt.r}</b> Roadar. Ranked by ${$("#c-rank").selectedOptions[0].text}. Select a row or a circle for detail.</p>
  <div class="btnrow"><button class="btn" id="cp-csv">Copy table as CSV</button><button class="btn" id="dl-csv">Download CSV</button><button class="btn" id="dl-geo">Download GeoJSON</button></div>
  <p class="note" id="exp-msg"></p>
  ${spots.length?`<div class="tablewrap"><table><thead><tr><th>#</th><th>Stretch</th><th title="Fatal + grievous crashes">F+G</th><th>Killed</th><th>CSI</th><th>Roadar</th></tr></thead><tbody>
  ${spots.slice(0,150).map(s=>`<tr class="spot${s===sel?" sel":""}" data-r="${s.rank}"><td>${s.rank}</td><td class="name">${esc(s.place)}<small>${esc(s.rname||s.road)}${s.roadno&&s.roadno!=="Not recorded"?" · "+esc(s.roadno):""} · ${esc(s.ps)}</small>${badges(s)}</td><td>${s.fg}</td><td>${s.killed}</td><td>${s.csi}</td><td>${Math.round(s.roadar)}</td></tr>`).join("")}
  </tbody></table></div>${spots.length>150?`<p class="note">Showing the top 150 of ${spots.length}. All are on the map and in the export.</p>`:""}`:`<div class="empty">No stretch meets the criteria with these filters. Lower a threshold or widen the filters.</div>`}`;
  v.querySelectorAll("tr.spot").forEach(tr=>tr.onclick=()=>select(spots[+tr.dataset.r-1],true));
  const csv=()=>["rank,place,road_name,road_no,road_type,police_station,lat,lon,crashes,fatal_crashes,grievous_crashes,fg_crashes,killed,grievous_injured,csi,roadar_index,morth,csi_met,roadar_met"]
    .concat(spots.map(s=>[s.rank,s.place,s.rname,s.roadno,s.road,s.ps,s.lat.toFixed(5),s.lon.toFixed(5),s.n,s.fc,s.gc,s.fg,s.killed,s.gp,s.csi,Math.round(s.roadar),s.morth,s.csiOK,s.roadarOK].map(x=>/[",]/.test(String(x))?`"${String(x).replace(/"/g,'""')}"`:x).join(","))).join("\n");
  const msg=t=>$("#exp-msg").textContent=t;
  $("#cp-csv").onclick=()=>{ navigator.clipboard.writeText(csv()).then(()=>msg("Copied "+spots.length+" rows."),()=>msg("Copy was blocked here. Use Download from the local copy.")); };
  const dl=(name,text,type)=>{ try{ const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([text],{type})); a.download=name; document.body.appendChild(a); a.click(); a.remove(); msg("Download started. If nothing appears, open the copy in your Road Safety folder."); }catch(e){ msg("Download is blocked here. Open the copy in your Road Safety folder."); } };
  $("#dl-csv").onclick=()=>dl(`kollam_black_spots_${p.from}-${p.to}.csv`,csv(),"text/csv");
  $("#dl-geo").onclick=()=>dl(`kollam_black_spots_${p.from}-${p.to}.geojson`,JSON.stringify({type:"FeatureCollection",features:spots.map(s=>({type:"Feature",geometry:{type:"Point",coordinates:[+s.lon.toFixed(5),+s.lat.toFixed(5)]},properties:{rank:s.rank,place:s.place,road_name:s.rname,road_type:s.road,police_station:s.ps,crashes:s.n,fg_crashes:s.fg,killed:s.killed,csi:s.csi,roadar_index:Math.round(s.roadar),morth:s.morth,csi_met:s.csiOK,roadar_met:s.roadarOK,stretch_m:p.len}}))}),"application/geo+json");
}
function select(s,fly){
  sel=s; const p=P(); drawSpots(p);
  document.querySelectorAll("#v-rank tr.spot").forEach(tr=>tr.classList.toggle("sel",+tr.dataset.r===s.rank));
  if(fly) map.flyTo([s.lat,s.lon],Math.max(map.getZoom(),15),{duration:.6});
  renderSpot(p); tab("spot");
}
function yearBars(rows, w, h, keyA, keyB, labA, labB){
  const mx=Math.max(1,...rows.map(r=>r[keyA])); const bw=(w-40)/rows.length;
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Crashes by year">
  ${[0,.5,1].map(t=>`<line x1="36" x2="${w}" y1="${h-18-(h-34)*t}" y2="${h-18-(h-34)*t}" stroke="var(--line)"/><text x="32" y="${h-15-(h-34)*t}" text-anchor="end">${Math.round(mx*t)}</text>`).join("")}
  ${rows.map((r,j)=>{ const x=38+j*bw, ha=(h-34)*r[keyA]/mx, hb=(h-34)*r[keyB]/mx;
    return `<rect x="${x+bw*.18}" y="${h-18-ha}" width="${bw*.64}" height="${ha}" fill="var(--griev)" opacity=".45"/><rect x="${x+bw*.18}" y="${h-18-hb}" width="${bw*.64}" height="${hb}" fill="var(--fatal)"/>
    <text x="${x+bw/2}" y="${h-4}" text-anchor="middle">${r.y}</text><text class="val" x="${x+bw/2}" y="${h-22-ha}" text-anchor="middle">${r[keyA]}</text>`; }).join("")}
  </svg><p class="note"><span style="color:var(--griev)">■</span> ${labA} &nbsp; <span style="color:var(--fatal)">■</span> ${labB}</p>`;
}
function renderSpot(p){
  const v=$("#v-spot");
  if(!sel){ v.innerHTML=`<div class="empty">Select a black spot on the map or in Rankings to see its history and crash pattern.</div>`; return; }
  const s=sel; const tot=s.fg||1;
  // district baseline shares among F+G crashes in window
  const bf=new Array(FACTORS.length).fill(0); let bt=0; for(const i of win) if(isFG(i)){ bt++; for(let b=0;b<FACTORS.length;b++) if(FM[i]&(1<<b)) bf[b]++; }
  const met=[]; if(s.morth) met.push(`MoRTH (${s.fg} fatal or grievous crashes${s.killed>=p.mk?`, ${s.killed} killed`:""})`); if(s.csiOK) met.push(`CSI ${s.csi} ≥ ${p.csi}`); if(s.roadarOK) met.push(`Roadar ${Math.round(s.roadar)} ≥ ${p.rthr}`);
  const pattern=FACTORS.map((f,b)=>({f,share:s.fac[b]/tot,lift:bt?(s.fac[b]/tot)/((bf[b]||1)/bt):0})).filter(x=>x.share>=.4&&x.lift>=1.15).sort((a,b)=>b.lift-a.lift).slice(0,3);
  const tops=(col,dict)=>{ const m=new Map(); for(const i of s.members) m.set(C[col][i],(m.get(C[col][i])||0)+1); return [...m].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k,c])=>`${esc(DICT[dict][k])} (${c})`).join(", "); };
  const list=s.hist.slice().sort((a,b)=>C.date[b].localeCompare(C.date[a])).slice(0,60);
  v.innerHTML=`<div class="card"><h3>#${s.rank} ${esc(s.place)}</h3>
    <p class="note">${esc(s.rname||"Unnamed road")} · ${esc(s.road)}${s.roadno&&s.roadno!=="Not recorded"?" "+esc(s.roadno):""} · ${esc(s.ps)} · <a href="https://www.google.com/maps?q=${s.lat.toFixed(5)},${s.lon.toFixed(5)}" target="_blank" rel="noopener" style="color:var(--accent)">${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}</a></p>
    ${badges(s)}
    <p class="note">${met.length?"Meets "+met.join("; ")+".":"Meets none of the criteria at the current thresholds."}</p>
    <div class="stats"><div><b>${s.n}</b><span>Crashes</span></div><div><b style="color:var(--fatal)">${s.killed}</b><span>Killed</span></div><div><b>${s.fg}</b><span>Fatal + grievous</span></div><div><b>${s.csi}</b><span>CSI</span></div></div>
    <p class="note">Counts are for ${p.from}–${p.to} inside this ${p.len} m stretch.</p></div>
  <div class="group"><h2>History, ${YEARS[0]}–${YEARS[YEARS.length-1]}, within ${p.R} m of the centre</h2>${yearBars(s.byYear,400,150,"n","fg","All crashes","Fatal + grievous")}</div>
  <div class="group"><h2>Crash pattern against the district</h2>
    <p class="note">${pattern.length?"Stands out for: <b>"+pattern.map(x=>esc(x.f.label.toLowerCase())).join(", ")+"</b>.":"No factor stands out strongly against the district average."} Bars show the share of this spot's fatal and grievous crashes. The black tick is the district share.</p>
    <div class="bars">${FACTORS.map((f,b)=>{ const sh=s.fac[b]/tot, bs=bt?bf[b]/bt:0; return `<div class="bar"><span class="lbl" title="${esc(f.label)}">${esc(f.label)}</span><span class="track"><span class="fill" style="width:${(100*sh).toFixed(0)}%;display:block"></span><span class="base" style="left:${(100*bs).toFixed(0)}%"></span></span><span class="num">${s.fac[b]} · ${pct(s.fac[b],tot)}</span></div>`; }).join("")}</div>
    <p class="note">Main collisions: ${tops("coll","coll")}. Violations: ${tops("viol","viol")}.</p></div>
  <div class="group"><h2>Crashes here, newest first</h2><div class="tablewrap"><table><thead><tr><th>Date</th><th>Collision · violation</th><th>Killed</th><th>Griev.</th></tr></thead><tbody>
    ${list.map(i=>`<tr><td>${esc(C.date[i])}</td><td class="name">${esc(DICT.coll[C.coll[i]])}<small>${esc(DICT.viol[C.viol[i]])} · ${esc(D.veh.filter((_,b)=>C.vm[i]&(1<<b)).join(", ")||"vehicle not recorded")}${C.hour[i]>=0?" · "+String(C.hour[i]).padStart(2,"0")+" h":""}</small></td><td>${C.k[i]}</td><td>${C.g[i]}</td></tr>`).join("")}
  </tbody></table></div>${s.hist.length>60?`<p class="note">Newest 60 of ${s.hist.length}.</p>`:""}</div>`;
}
function breakdown(title, get, labels, limit){
  const m=new Map(), kf=new Map(); for(const i of base){ const ks=get(i); for(const k of (Array.isArray(ks)?ks:[ks])){ m.set(k,(m.get(k)||0)+1); if(C.sev[i]===S_F) kf.set(k,(kf.get(k)||0)+1);} }
  const rows=[...m].sort((a,b)=>b[1]-a[1]).slice(0,limit||8); const mx=rows.length?rows[0][1]:1;
  return `<div class="group"><h2>${title}</h2><div class="bars">${rows.map(([k,c])=>`<div class="bar"><span class="lbl" title="${esc(labels[k])}">${esc(labels[k])}</span><span class="track"><span class="fill" style="width:${(100*c/mx).toFixed(1)}%;display:block"></span></span><span class="num">${fmt(c)} · ${pct(kf.get(k)||0,c)}</span></div>`).join("")}</div></div>`;
}
function renderHist(){
  const v=$("#v-hist");
  const yr=YEARS.map(y=>{ let n=0,fg=0,k=0; for(const i of base) if(C.yr[i]===y){n++; if(isFG(i))fg++; k+=C.k[i];} return {y,n,fg,k}; });
  const hm=Array.from({length:7},()=>new Array(24).fill(0)); let hmx=1;
  for(const i of base) if(C.hour[i]>=0&&C.dow[i]>=0){ const c=++hm[C.dow[i]][C.hour[i]]; if(c>hmx)hmx=c; }
  const days=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], cw=15, ch=15;
  const heat=`<svg viewBox="0 0 ${34+24*cw} ${20+7*ch}" width="100%" role="img" aria-label="Crashes by hour and weekday">
    ${hm.map((row,d)=>row.map((c,h)=>`<rect x="${34+h*cw}" y="${d*ch}" width="${cw-1}" height="${ch-1}" fill="var(--fatal)" opacity="${(0.04+0.96*c/hmx).toFixed(2)}"><title>${days[d]} ${h}:00, ${c} crashes</title></rect>`).join("")+`<text x="28" y="${d*ch+11}" text-anchor="end">${days[d]}</text>`).join("")}
    ${[0,6,12,18,23].map(h=>`<text x="${34+h*cw+cw/2}" y="${7*ch+13}" text-anchor="middle">${h}h</text>`).join("")}</svg>`;
  const mo=new Array(12).fill(0); for(const i of base) if(C.mo[i]>0) mo[C.mo[i]-1]++; const mmx=Math.max(1,...mo);
  const MN=["J","F","M","A","M","J","J","A","S","O","N","D"];
  const season=`<svg viewBox="0 0 400 90" width="100%" role="img" aria-label="Crashes by month">${mo.map((c,j)=>{const h=60*c/mmx;return `<rect x="${8+j*32}" y="${70-h}" width="24" height="${h}" fill="var(--accent)" opacity=".8"/><text x="${20+j*32}" y="84" text-anchor="middle">${MN[j]}</text><text class="val" x="${20+j*32}" y="${66-h}" text-anchor="middle">${c}</text>`}).join("")}</svg>`;
  v.innerHTML=`<p class="note">Everything here follows the filters on the left. Percent after each count is the share of those crashes that were fatal.</p>
  <div class="group"><h2>Crashes by year</h2>${yearBars(yr,400,160,"n","fg","All crashes","Fatal + grievous")}
   <p class="note">Killed by year: ${yr.map(r=>`${r.y} <b>${r.k}</b>`).join(" · ")}</p></div>
  <div class="group"><h2>Hour of day and weekday</h2>${heat}</div>
  <div class="group"><h2>Month of the year, all years together</h2>${season}</div>
  ${breakdown("Collision type",i=>C.coll[i],DICT.coll)}
  ${breakdown("Violation",i=>C.viol[i],DICT.viol)}
  ${breakdown("Vehicle involved",i=>D.veh.map((_,b)=>b).filter(b=>C.vm[i]&(1<<b)),D.veh)}
  ${breakdown("Road type",i=>C.road[i],DICT.road)}
  ${breakdown("Lanes",i=>C.lanes[i],DICT.lanes)}
  ${breakdown("Median or divider",i=>C.div[i],DICT.div)}
  ${breakdown("Time of day",i=>BAND[i],BANDS.map(b=>b[0]))}
  ${breakdown("Police station, top 10",i=>C.ps[i],DICT.ps,10)}`;
}
function renderRisk(p){
  const v=$("#v-risk");
  if(!risk){ v.innerHTML=`<div class="empty">Pick at least one year.</div>`; return; }
  const r=risk, bt=r.bt;
  const fgBase=base.filter(isFG), gF=grid(fgBase,p.len);
  const label=c=>{ const crs=near(gF,p.len,(c.gx+.5)*p.len,(c.gy+.5)*p.len,p.len*.75); return modeStr(crs)||"Unnamed place"; };
  v.innerHTML=`<div class="warn"><b>Method sketch, not a forecast.</b> This ranks ${p.len} m road cells by how many fatal or grievous crashes a year they would have if conditions stay as they were in ${r.yrs[0]}–${r.yrs[r.yrs.length-1]}. It has no traffic volumes, so it cannot tell a dangerous road from a busy one.</div>
  ${bt?`<div class="card"><h3>How well does it work? Backtest</h3>
   <p class="note">Fitted on ${bt.tr.join(", ")} only, then checked against ${bt.te.join(" and ")}. The top ${bt.K} cells (about ${pct(bt.K,bt.cells)} of the major road cells) held:</p>
   <div class="stats"><div><b>${pct(bt.eb,bt.tot)}</b><span>With smoothing</span></div><div><b>${pct(bt.raw,bt.tot)}</b><span>Raw counts</span></div><div><b>${fmt(bt.tot)}</b><span>Test crashes</span></div><div><b>${bt.K}</b><span>Cells flagged</span></div></div>
   <p class="note">Share of the later years' fatal and grievous crashes that fell in the flagged cells.</p></div>`:""}
  <div class="group"><h2>Likely next black spots</h2><p class="note">Highest expected rate among cells that are not yet a black spot at the current criteria.</p>
   <div class="tablewrap"><table><thead><tr><th>#</th><th>Place</th><th>Rate / yr</th><th>Seen</th></tr></thead><tbody>
   ${r.next.map((c,j)=>`<tr class="spot" data-lat="${c.lat}" data-lon="${c.lon}"><td>${j+1}</td><td class="name">${esc(label(c))}<small>${GROUPS[c.grp]}</small></td><td>${c.rate.toFixed(2)}</td><td>${c.n}</td></tr>`).join("")}</tbody></table></div></div>
  <div class="group"><h2>One or two crashes from a MoRTH black spot</h2>
   ${r.near1.length?`<div class="tablewrap"><table><thead><tr><th>#</th><th>Stretch</th><th>F+G</th><th>Killed</th></tr></thead><tbody>${r.near1.map((a,j)=>`<tr class="spot" data-lat="${a.lat}" data-lon="${a.lon}"><td>${j+1}</td><td class="name">${esc(a.place)}<small>${esc(a.rname||a.road)} · ${esc(a.ps)}</small></td><td>${a.fg}</td><td>${a.killed}</td></tr>`).join("")}</tbody></table></div>`:`<p class="note">None at these settings.</p>`}</div>
  <div class="group"><h2>Rising in ${r.yrs[r.yrs.length-1]}</h2><p class="note">Cells with at least 3 fatal or grievous crashes last year and at least double their earlier yearly average.</p>
   ${r.rising.length?`<div class="tablewrap"><table><thead><tr><th>#</th><th>Place</th><th>Last yr</th><th>Before / yr</th></tr></thead><tbody>${r.rising.map((c,j)=>{const last=r.yrs[r.yrs.length-1],prev=r.yrs.slice(0,-1);return `<tr class="spot" data-lat="${c.lat}" data-lon="${c.lon}"><td>${j+1}</td><td class="name">${esc(label(c))}<small>${GROUPS[c.grp]}</small></td><td>${c.by[last]||0}</td><td>${(prev.reduce((s,y)=>s+(c.by[y]||0),0)/prev.length).toFixed(1)}</td></tr>`}).join("")}</tbody></table></div>`:`<p class="note">None at these settings.</p>`}</div>
  <div class="group method"><h2>How the outlook is worked out</h2><ul>
   <li>The district is cut into ${p.len} m squares. Each square on a trunk, primary, secondary or tertiary road from OpenStreetMap is kept, even with zero crashes.</li>
   <li>Squares are grouped by their main road class. For each group the mean and spread of fatal and grievous crashes give a group baseline.</li>
   <li>Each square's own count is pulled toward its group baseline (Empirical Bayes). Squares with few years of crashes are pulled more. This corrects regression to the mean: a square with one bad year will usually calm down on its own.</li>
   <li>Turn on <b>Risk outlook cells</b> on the map to see the top 300 squares.</li></ul>
   <h3>Limits</h3><ul>
   <li>No traffic counts (AADT), speeds or road geometry, so busy roads score high partly because they are busy.</li>
   <li>Minor roads are only counted where a crash happened, which overstates their baseline.</li>
   <li>GPS from crash forms can be off by hundreds of metres. Stacked points are left out by default.</li>
   <li>New works (bypasses, widening, signals) after a crash change the risk, and the data cannot see that.</li></ul>
   <h3>Next steps to make it predictive</h3><ul>
   <li>Add traffic volume per road link and fit a negative binomial safety performance function, the method in the Highway Safety Manual.</li>
   <li>Add road features from OpenStreetMap: junction density, curvature, school and market locations, bus stops.</li>
   <li>Use Roadar citizen reports of over-speeding and wrong-side driving as an early warning signal for stretches before crashes show up.</li>
   <li>Re-run the backtest every year and keep the version that captures the most later crashes.</li></ul></div>`;
  v.querySelectorAll("tr.spot").forEach(tr=>tr.onclick=()=>{ if(!map.hasLayer(L_risk)){ L_risk.addTo(map); $("#ly-risk").checked=true; legend(); } map.flyTo([+tr.dataset.lat,+tr.dataset.lon],15,{duration:.6}); });
}
function renderMethod(p){
  let sus=0; const sp=new Set(); for(let i=0;i<N;i++) if(C.sus[i]){ sus++; sp.add(C.lat[i]+","+C.lon[i]); }
  $("#v-method").innerHTML=`<h3>Data</h3>
  <p>${esc(D.source)}. One row per person, so crashes are counted once by Crash ID. ${fmt(N)} crashes have a GPS point inside Kollam district and are on the map; 80 with points outside the district or at 0,0 were left out.</p>
  <p>${fmt(sus)} crashes sit on ${sp.size} GPS points that each carry five or more crashes with three or more different place names. These look like a copied or default location, not a real cluster. They are left out by default; untick the box to include them.</p>
  <p>Year is the police record year. About 1,000 crashes were registered in the January after they happened.</p>
  <h3>Finding stretches</h3>
  <p>The data has no reliable road chainage, so a ${p.len} m stretch is a circle of ${p.R} m radius around crashes. The method takes the crash whose ${p.R} m neighbourhood has the highest ranking score, makes it a stretch, removes those crashes, and repeats. Each crash belongs to one stretch only.</p>
  <h3><span class="b m">MoRTH</span> criterion</h3>
  <p>The Ministry of Road Transport and Highways calls a stretch of about 500 m a black spot when, over three calendar years, it had <b>${p.mfg} or more crashes with deaths or grievous injuries</b>, or <b>${p.mk} or more deaths</b>. MoRTH applies this to national highways. Kerala applies it to all roads, which is the default here; tick "National highways only" for the strict version.</p>
  <h3><span class="b c">CSI</span> NATPAC crash severity index</h3>
  <p><code>CSI = ${p.wf} × fatal crashes + ${p.wg} × grievous crashes${p.wm?` + ${p.wm} × minor crashes`:""}</code>. Each crash counts once at its worst outcome. A stretch is a black spot when CSI ≥ <b>${p.csi}</b>. NATPAC uses CSI to rank stretches; the cut-off is yours to set.</p>
  <h3><span class="b r">Roadar</span> your criteria</h3>
  <p><code>Roadar index = CSI + Σ weight × (fatal or grievous crashes with the factor)</code>. Factors come from your key variables: time of day, violation, vehicle type, collision type, median or divider and lanes. Severity and road type are filters, and also act through CSI. Current weights: ${FACTORS.map((f,b)=>`${esc(f.label.toLowerCase())} ${p.w[b]}`).join(", ")}. A stretch qualifies when the index ≥ <b>${p.rthr}</b>.</p>
  <p>The index lifts stretches where crashes share a fixable cause: dark hours point to lighting, over-speeding to enforcement and calming, pedestrians to crossings and footpaths, head-on and no divider to a median.</p>
  <h3>Sources</h3><ul>
  <li>Crash records: Kerala Police, Kollam City and Kollam Rural, 2021–2025.</li>
  <li>Road network: Road details GeoPackage (KPWD sections and National Highways), 26 named roads, 443 km.</li>
  <li>District boundary: Census 2011, via the geohacker/kerala dataset.</li>
  <li>Street tiles: OpenStreetMap. They load when this page is opened from your folder with internet.</li></ul>`;
}
function tab(t){ document.querySelectorAll(".tabs button").forEach(b=>b.setAttribute("aria-selected",b.dataset.tab===t)); ["rank","spot","hist","risk","method"].forEach(x=>$("#v-"+x).hidden=x!==t); try{localStorage.setItem("kbs-tab",t);}catch(e){} }
document.querySelectorAll(".tabs button").forEach(b=>b.onclick=()=>tab(b.dataset.tab));

let timer=null; function schedule(){ clearTimeout(timer); timer=setTimeout(analyze,180); }
$("#reset").onclick=()=>{ st.years=new Set(YEARS); st.sev=new Set(SEV.map((_,i)=>i)); st.road=new Set(DICT.road.map((_,i)=>i)); VARS.forEach(v=>st.vars[v.k]=new Set(v.vals.map((_,i)=>i)));
  st.sus=true; $("#f-sus").checked=true; $("#c-len").value="500"; $("#c-mfg").value=5; $("#c-mk").value=10; $("#c-mnh").checked=false; $("#c-wf").value=7; $("#c-wg").value=3; $("#c-wm").value=0; $("#c-csi").value=60; $("#c-rthr").value=120; $("#c-rank").value="csi"; $("#c-show").value="any";
  buildControls(); analyze(); };
$("#srcnote").textContent=`${fmt(N)} crashes mapped`;
buildControls(); buildLayerBox(); drawStatic(); analyze();
try{ const t=localStorage.getItem("kbs-tab"); if(t&&t!=="spot") tab(t); }catch(e){}
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change",()=>{ drawStatic(); render(P()); });
new MutationObserver(()=>{ drawStatic(); render(P()); }).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
window.__kbs={analyze,select,get spots(){return spots;},get sel(){return sel;},get win(){return win;},get base(){return base;},FM,FACTORS,get risk(){return risk;},P,C,DICT,X,Y};
})();
