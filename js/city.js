// Random connected road graph with variable intersections, lengths and directions.
export const GRID = 7;
let currentNodes = [];
export const nodeXY = n => currentNodes[n] || {x:3,y:3};
export const edgeKey = (a,b) => Math.min(a,b)+'-'+Math.max(a,b);
let rngState = 1;
export function seedRandom(seed) { rngState = (Math.abs(Math.floor(seed)) % 2147483646)+1; }
function rand() { rngState = rngState * 16807 % 2147483647; return (rngState-1)/2147483646; }
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

export function makeCity(seed=Date.now()) {
  seedRandom(seed);
  const nodes = [];
  // شبكة تقاطعات منتظمة ومستقيمة تمامًا عشان الشوارع تطلع واسعة ومنظمة زي ألعاب الـ 3D
  for(let y=0;y<GRID;y++) for(let x=0;x<GRID;x++) {
    if(rand()<0.14 && !(x===3&&y===3)) continue;
    nodes.push({
      x: Math.max(0, Math.min(6, x + (rand() - 0.5) * 0.04)),
      y: Math.max(0, Math.min(6, y + (rand() - 0.5) * 0.04))
    });
  }
  currentNodes=nodes;
  const edges=new Map(), connected=new Set([0]);
  function add(a,b,backbone=false) {
    const key=edgeKey(a,b); if(a===b || edges.has(key)) return;
    const lengthKm=distance(nodes[a],nodes[b])*(.32+rand()*.48);
    // Backbone roads are two-way to ensure all stops remain reachable.
    const direction=backbone || rand()<.58 ? 'both' : (rand()<.5?'ab':'ba');
    edges.set(key,{a:Math.min(a,b),b:Math.max(a,b),lengthKm,speed:20+rand()*35,direction,closed:false});
  }
  // Streets follow the grid lines (same row or column) so blocks stay rectangular
  // and no street cuts diagonally through a building plot.
  const aligned=(a,b)=>Math.min(Math.abs(nodes[a].x-nodes[b].x),Math.abs(nodes[a].y-nodes[b].y))<0.25;
  // Random geometric spanning tree: connected even if streets are sparse.
  while(connected.size<nodes.length) {
    const choices=[];
    for(const a of connected) for(let b=0;b<nodes.length;b++) if(!connected.has(b)) choices.push({a,b,d:distance(nodes[a],nodes[b])});
    choices.sort((a,b)=>a.d-b.d);
    const straight=choices.filter(c=>aligned(c.a,c.b));
    const pool=straight.length?straight:choices; // fallback keeps the tree connectable
    const pick=pool[Math.floor(rand()*Math.min(5,pool.length))];
    add(pick.a,pick.b,true); connected.add(pick.b);
  }
  // Extra streets, including one-way streets; not every grid connection exists.
  for(let a=0;a<nodes.length;a++) for(let b=a+1;b<nodes.length;b++) {
    if(!aligned(a,b)) continue;
    const d=distance(nodes[a],nodes[b]);
    if(d<1.15 && rand()<.64) add(a,b);
    else if(d<2.15 && rand()<.14) add(a,b);
  }
  const buildings=[],palette=['#e88d5a','#e9c46a','#7cb869','#3da58a','#4a6b82','#e57373','#6a9992','#d96b4e'];
  for(let y=0;y<GRID-1;y++) for(let x=0;x<GRID-1;x++) {
    // نخلي البلوك اللي جنب المخزن (3,3) مميز أو حديقة لطيفة، وباقي البلوكات منظمة بمسافات مريحة
    const isDepotZone = (x === 2 && y === 2);
    if(isDepotZone) {
      buildings.push({x, y, depotPlot: true});
    } else if(rand() < 0.16) {
      buildings.push({x, y, park: true});
    } else {
      buildings.push({
        x, y,
        h: 0.35 + rand() * 0.95,
        color: palette[Math.floor(rand() * palette.length)],
        shrink: 0.24 + rand() * 0.05
      });
    }
  }
  return {nodes,edges,buildings,seed};
}

function neighbours(city,n) {
  const out=[];
  for(const e of city.edges.values()) {
    if(e.closed) continue;
    if(e.a===n && e.direction!=='ba') out.push({to:e.b,edge:e});
    if(e.b===n && e.direction!=='ab') out.push({to:e.a,edge:e});
  }
  return out;
}

export function dijkstra(city,source,trafficF) {
  const N=city.nodes.length,dist=Array(N).fill(Infinity),prev=Array(N).fill(-1),done=Array(N).fill(false);
  dist[source]=0;
  for(let k=0;k<N;k++) {
    let u=-1,best=Infinity;
    for(let i=0;i<N;i++) if(!done[i]&&dist[i]<best){best=dist[i];u=i;}
    if(u<0)break;
    done[u]=true;
    for(const {to,edge} of neighbours(city,u)) {
      const minutes=edge.lengthKm/edge.speed*60*trafficF;
      if(dist[u]+minutes<dist[to]) {dist[to]=dist[u]+minutes;prev[to]=u;}
    }
  }
  const pathTo=target=>{
    if(!Number.isFinite(dist[target]))return [];
    const path=[];let cur=target;
    while(cur!==-1){path.unshift(cur);if(cur===source)break;cur=prev[cur];}
    return path;
  };
  return {dist,pathTo};
}

export function buildMatrix(city,stops,trafficF) {
  const time=[],distKm=[],paths=[];
  for(let i=0;i<stops.length;i++) {
    const {dist,pathTo}=dijkstra(city,stops[i],trafficF);
    time.push([]);distKm.push([]);paths.push([]);
    for(let j=0;j<stops.length;j++) {
      const p=pathTo(stops[j]);paths[i].push(p);
      time[i].push(i===j?0:dist[stops[j]]);
      let km=0;
      for(let k=1;k<p.length;k++)km+=city.edges.get(edgeKey(p[k-1],p[k])).lengthKm;
      distKm[i].push(km);
    }
  }
  return {time,distKm,paths};
}

export function randomStops(count,city) {
  const nodes=city.nodes;
  let depot=0,best=Infinity;
  nodes.forEach((p,i)=>{const d=distance(p,{x:3,y:3});if(d<best){best=d;depot=i;}});
  const candidates=nodes.map((_,i)=>i).filter(i=>i!==depot);
  for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
  return [depot,...candidates.slice(0,Math.min(count,candidates.length))];
}
