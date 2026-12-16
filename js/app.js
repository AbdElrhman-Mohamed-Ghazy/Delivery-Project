import { makeCity, buildMatrix, randomStops, nodeXY, edgeKey, GRID } from "./city.js";
import { routeTravel, makeGA, bruteForce } from "./routeOptimizer.js";

const $ = (id) => document.getElementById(id);
const canvas = $("scene"), ctx = canvas.getContext("2d");
let city = makeCity(), stops = randomStops(8, city);
let incidentMode = false, previousRoute = [], planningTimer = null, hoverEdge = null;
let routeNodes = [], visitOrder = [], delivered = new Set(), truck = null, anim = null, lastTotal = null;

// إعدادات الكاميرا المكبّرة (Zoom & Pan) عشان الشوارع والعربية يبانوا بوضوح زي لعبة 3D
let camZoom = 1.32;
let panX = 0, panY = -18;
let isDragging = false, dragStartX = 0, dragStartY = 0, dragMoved = false;
let pulsePhase = 0;

// ---------- إسقاط أيزومتريك (3D Game View) ----------
function project(x, y, z = 0) {
  const baseScale = Math.min(canvas.width, canvas.height) / 10.6;
  const s = baseScale * camZoom;
  return {
    x: canvas.width / 2 + panX * devicePixelRatio + (x - y) * 0.866 * s,
    y: canvas.height * 0.14 + panY * devicePixelRatio + (x + y) * 0.5 * s - z * s,
    s,
  };
}

function poly(points, fill, stroke) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}

const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return `rgb(${c.join(",")})`;
};

const hash2 = (a, b, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
const lerp = (a, b, t) => a + (b - a) * t;
function grad(from, to, c1, c2) { const g = ctx.createLinearGradient(from.x, from.y, to.x, to.y); g.addColorStop(0, c1); g.addColorStop(1, c2); return g; }

function pill(x, y, w, h) {
  const r = h / 2, l = x - w / 2, t = y - h / 2;
  ctx.beginPath();
  ctx.moveTo(l + r, t); ctx.lineTo(l + w - r, t); ctx.arc(l + w - r, t + r, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(l + r, t + h); ctx.arc(l + r, t + r, r, Math.PI / 2, Math.PI * 1.5); ctx.closePath();
}

function tree(x, y, s, k = 0) {
  const p = project(x, y), r = s * (0.11 + hash2(x * 9, y * 9, k) * 0.045);
  ctx.fillStyle = "rgba(15,23,42,.18)";
  ctx.beginPath(); ctx.ellipse(p.x + r * 0.45, p.y + 1.5, r * 1.05, r * 0.45, 0, 0, 7); ctx.fill();
  ctx.fillStyle = "#7c4a21";
  ctx.fillRect(p.x - r * 0.12, p.y - r * 0.85, r * 0.24, r * 0.85);
  const greens = ["#2f9e44", "#37b24d", "#2b8a3e"];
  [[0, -1.2, 1], [-0.52, -0.9, 0.7], [0.52, -0.9, 0.7]].forEach(([dx, dy, sc], i) => {
    ctx.fillStyle = greens[Math.floor(hash2(x, y, k + i) * 3) % 3];
    ctx.beginPath(); ctx.arc(p.x + dx * r, p.y + dy * r, r * sc, 0, 7); ctx.fill();
  });
  ctx.fillStyle = "rgba(255,255,255,.2)";
  ctx.beginPath(); ctx.arc(p.x - r * 0.28, p.y - r * 1.48, r * 0.3, 0, 7); ctx.fill();
}

function facadeWindows(edgeA, edgeB, h, ky) {
  const floors = Math.max(1, Math.floor(h / 0.24));
  for (let f = 0; f < floors; f++) {
    const z0 = 0.19 + f * 0.24, z1 = z0 + 0.14;
    if (z1 > h - 0.06) break;
    for (let c = 0; c < 3; c++) {
      const t0 = 0.14 + c * 0.27, t1 = t0 + 0.16;
      const pt = (t, z) => project(lerp(edgeA[0], edgeB[0], t), lerp(edgeA[1], edgeB[1], t), z);
      const lit = hash2(edgeA[0] * 31 + edgeB[0], edgeA[1] * 17, f * 7 + c + ky);
      const winFill = lit < 0.25 ? "rgba(253,230,138,.95)" : lit < 0.78 ? "rgba(186,218,238,.95)" : "rgba(30,41,59,.72)";
      poly([pt(t0, z0), pt(t1, z0), pt(t1, z1), pt(t0, z1)], winFill, "rgba(15,23,42,.2)");
    }
  }
}

function drawPark(b, x0, y0, x1, y1) {
  const s = project(b.x, b.y).s;
  const grass = [project(x0, y0), project(x1, y0), project(x1, y1), project(x0, y1)];
  poly(grass, grad(grass[0], grass[2], "#95d575", "#60a848"), "rgba(20,83,45,.32)");
  const hw = 0.048;
  poly([project(b.x + 0.12, b.y + 0.5 - hw), project(b.x + 0.88, b.y + 0.5 - hw), project(b.x + 0.88, b.y + 0.5 + hw), project(b.x + 0.12, b.y + 0.5 + hw)], "#ece2ce");
  poly([project(b.x + 0.5 - hw, b.y + 0.12), project(b.x + 0.5 + hw, b.y + 0.12), project(b.x + 0.5 + hw, b.y + 0.88), project(b.x + 0.5 - hw, b.y + 0.88)], "#ece2ce");
  const flowerColors = ["#f472b6", "#facc15", "#ffffff"];
  for (let i = 0; i < 6; i++) {
    const fx = b.x + 0.18 + hash2(b.x, b.y, 40 + i) * 0.64, fy = b.y + 0.18 + hash2(b.x, b.y, 60 + i) * 0.64;
    const fp = project(fx, fy);
    ctx.fillStyle = flowerColors[i % 3]; ctx.beginPath(); ctx.arc(fp.x, fp.y, Math.max(1.5, s * 0.024), 0, 7); ctx.fill();
  }
  [[0.30, 0.32], [0.68, 0.30], [0.5, 0.62], [0.32, 0.68], [0.70, 0.66]].forEach(([tx, ty], i) => {
    if (hash2(b.x * 3 + i, b.y * 5 + i, 21) < 0.82) tree(b.x + tx, b.y + ty, s, i);
  });
  const bp = project(b.x + 0.56, b.y + 0.44);
  ctx.fillStyle = "#8a5a33"; ctx.fillRect(bp.x - s * 0.06, bp.y - s * 0.025, s * 0.12, s * 0.03);
}

// ساحة المخزن 3D (مستودع + صناديق بضائع)
function drawWarehousePlot(b) {
  const s = project(b.x, b.y).s;
  const x0 = b.x + 0.24, y0 = b.y + 0.24, x1 = b.x + 0.76, y1 = b.y + 0.76, h = 0.42;
  ctx.lineWidth = Math.max(1, s * 0.018);
  // ظل المستودع
  poly([project(x0 + 0.08, y0 + 0.08), project(x1 + 0.08, y0 + 0.08), project(x1 + 0.08, y1 + 0.08), project(x0 + 0.08, y1 + 0.08)], "rgba(15,23,42,.2)");
  // جدران المستودع
  const south = [project(x0, y1), project(x1, y1), project(x1, y1, h), project(x0, y1, h)];
  const east = [project(x1, y0), project(x1, y1), project(x1, y1, h), project(x1, y0, h)];
  poly(south, "#64748b", "rgba(15,23,42,.3)");
  poly(east, "#94a3b8", "rgba(15,23,42,.3)");
  // سقف المستودع
  const roof = [project(x0 - 0.03, y0 - 0.03, h), project(x1 + 0.03, y0 - 0.03, h), project(x1 + 0.03, y1 + 0.03, h), project(x0 - 0.03, y1 + 0.03, h)];
  poly(roof, "#334155", "rgba(15,23,42,.4)");
  // بوابة التحميل المفتوحة
  const pt = (t, z) => project(lerp(x0, x1, t), y1 + 0.005, z);
  poly([pt(0.25, 0), pt(0.75, 0), pt(0.75, 0.28), pt(0.25, 0.28)], "#1e293b", "#cbd5e1");
  // صناديق كرتون قدام المخزن
  const cp = project(x0 + 0.1, y1 + 0.09);
  ctx.fillStyle = "#d97706"; ctx.fillRect(cp.x - s * 0.05, cp.y - s * 0.05, s * 0.08, s * 0.06);
  ctx.strokeStyle = "#78350f"; ctx.strokeRect(cp.x - s * 0.05, cp.y - s * 0.05, s * 0.08, s * 0.06);
}

function drawBuilding(b) {
  if (b.depotPlot) { drawWarehousePlot(b); return; }
  if (b.park) { drawPark(b, b.x + 0.16, b.y + 0.16, b.x + 0.84, b.y + 0.84); return; }

  // هوامش واسعة (0.28) عشان الشوارع تبان عريضة ومريحة ومافيش مباني داخلة في بعض
  const bm = 0.28 + hash2(b.x, b.y, 3) * 0.04;
  const x0 = b.x + bm, y0 = b.y + bm, x1 = b.x + 1 - bm, y1 = b.y + 1 - bm;
  const h = b.h, s = project(b.x, b.y).s;
  ctx.lineWidth = Math.max(1, s * 0.018);

  // ظل المبنى على الرصيف
  const o = 0.09;
  poly([project(x0 + o, y0 + o), project(x1 + o, y0 + o), project(x1 + o, y1 + o), project(x0 + o, y1 + o)], "rgba(15,23,42,.18)");

  // واجهتين بتدرج لوني ناعم
  const south = [project(x0, y1), project(x1, y1), project(x1, y1, h), project(x0, y1, h)];
  const east = [project(x1, y0), project(x1, y1), project(x1, y1, h), project(x1, y0, h)];
  poly(south, grad(south[3], south[0], shade(b.color, 0.86), shade(b.color, 0.70)), "rgba(15,23,42,.26)");
  poly(east, grad(east[3], east[0], shade(b.color, 1.02), shade(b.color, 0.84)), "rgba(15,23,42,.26)");

  // السقف بسور داخلي
  const roof = [project(x0, y0, h), project(x1, y0, h), project(x1, y1, h), project(x0, y1, h)];
  poly(roof, grad(roof[0], roof[2], shade(b.color, 1.18), shade(b.color, 1.02)), "rgba(15,23,42,.28)");
  const q = 0.07;
  poly([project(x0 + q, y0 + q, h), project(x1 - q, y0 + q, h), project(x1 - q, y1 - q, h), project(x0 + q, y1 - q, h)], null, "rgba(15,23,42,.18)");

  // تفاصيل السطح (ألواح شمسية أو تكييف أو خزان)
  const ux = lerp(x0, x1, 0.30 + hash2(b.x, b.y, 5) * 0.28), uy = lerp(y0, y1, 0.30 + hash2(b.x, b.y, 6) * 0.28);
  const us = 0.12, uh = 0.08, roll = hash2(b.x, b.y, 7);
  if (roll < 0.35) {
    // ألواح طاقة شمسية عصرية زي الصورة التخيّلية
    poly([project(ux, uy, h + 0.01), project(ux + 0.18, uy, h + 0.01), project(ux + 0.18, uy + 0.14, h + 0.01), project(ux, uy + 0.14, h + 0.01)], "#1e3a8a", "#93c5fd");
  } else if (roll < 0.7) {
    poly([project(ux, uy + us, h), project(ux + us, uy + us, h), project(ux + us, uy + us, h + uh), project(ux, uy + us, h + uh)], "#b6c2cf", "rgba(15,23,42,.25)");
    poly([project(ux + us, uy, h), project(ux + us, uy + us, h), project(ux + us, uy + us, h + uh), project(ux + us, uy, h + uh)], "#c7d2dd", "rgba(15,23,42,.25)");
    poly([project(ux, uy, h + uh), project(ux + us, uy, h + uh), project(ux + us, uy + us, h + uh), project(ux, uy + us, h + uh)], "#e2e8f0", "rgba(15,23,42,.25)");
  } else {
    const tp = project(ux + us / 2, uy + us / 2, h);
    ctx.fillStyle = "#94a3b8"; ctx.fillRect(tp.x - s * 0.06, tp.y - s * 0.15, s * 0.12, s * 0.15);
    ctx.fillStyle = "#cbd5e1"; ctx.beginPath(); ctx.ellipse(tp.x, tp.y - s * 0.15, s * 0.06, s * 0.028, 0, 0, 7); ctx.fill();
  }

  // الشبابيك
  facadeWindows([x0, y1], [x1, y1], h, 1);
  facadeWindows([x1, y0], [x1, y1], h, 2);

  // باب ومظلة
  const pt = (t, z, dy = 0) => project(lerp(x0, x1, t), y1 + dy, z);
  poly([pt(0.41, 0), pt(0.59, 0), pt(0.59, 0.16), pt(0.41, 0.16)], "#6b4226", "rgba(15,23,42,.35)");
  poly([pt(0.37, 0.20), pt(0.63, 0.20), pt(0.63, 0.16, 0.06), pt(0.37, 0.16, 0.06)], "#c2410c", "rgba(15,23,42,.3)");

  // أشجار زينة صغيرة على الرصيف الواسع جنب المبنى
  if (hash2(b.x, b.y, 11) < 0.55) {
    tree(b.x + 0.16, b.y + 0.84, s * 0.78, 9);
  }
}

// عربية توصيل 3D صفراء مميزة وواضحة وسط الشارع
function drawTruck(x, y, dirx, diry) {
  const p = project(x, y), s = p.s;
  ctx.fillStyle = "rgba(15,23,42,.32)";
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 3, s * 0.34, s * 0.15, 0, 0, 7); ctx.fill();
  const flip = dirx - diry < 0 ? -1 : 1;
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(flip, 1);

  const w = s * 0.56, h = s * 0.36, d = s * 0.18;
  // صندوق الشحن الأصفر الحيوي
  poly([{x:-w/2,y:0},{x:w/2,y:0},{x:w/2,y:-h},{x:-w/2,y:-h}], "#f59e0b", "#b45309");
  poly([{x:-w/2,y:-h},{x:w/2,y:-h},{x:w/2+d,y:-h-d*0.55},{x:-w/2+d,y:-h-d*0.55}], "#fbbf24", "#d97706");
  poly([{x:w/2,y:0},{x:w/2+d,y:-d*0.55},{x:w/2+d,y:-h-d*0.55},{x:w/2,y:-h}], "#d97706");

  // شعار/شريط التوصيل على الجنب
  ctx.fillStyle = "#fef3c7";
  ctx.fillRect(-w * 0.38, -h * 0.72, w * 0.72, h * 0.36);
  ctx.fillStyle = "#dc2626";
  ctx.fillRect(-w / 2, -s * 0.06, w, s * 0.05);

  // الكابينة الأمامية
  poly([{x:w/2,y:0},{x:w/2+s*0.25,y:0},{x:w/2+s*0.25,y:-h*0.64},{x:w/2,y:-h*0.64}], "#f59e0b", "#b45309");
  // زجاج الكابينة
  ctx.fillStyle = "#e0f2fe";
  ctx.fillRect(w/2 + s*0.05, -h*0.58, s*0.16, h*0.30);
  // كشاف أمامي مضيء
  ctx.fillStyle = "#fef08a";
  ctx.beginPath(); ctx.arc(w/2 + s*0.24, -h*0.18, s*0.03, 0, 7); ctx.fill();

  // العجل
  ctx.fillStyle = "#0f172a";
  [[-w*0.32,0],[w*0.32,0],[w/2+s*0.16,0]].forEach(([cx,cy])=>{ctx.beginPath();ctx.arc(cx,cy,s*0.08,0,7);ctx.fill();});
  ctx.fillStyle = "#e2e8f0";
  [[-w*0.32,0],[w*0.32,0],[w/2+s*0.16,0]].forEach(([cx,cy])=>{ctx.beginPath();ctx.arc(cx,cy,s*0.035,0,7);ctx.fill();});
  ctx.restore();
}

function draw() {
  const r = canvas.parentElement.getBoundingClientRect();
  canvas.width = r.width * devicePixelRatio;
  canvas.height = Math.max(560, r.height) * devicePixelRatio;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const s0 = project(0, 0).s;

  // أرضية المدينة الكاملة بقاعدة ثلاثية الأبعاد سميكة
  const ground = [project(-0.65,-0.65), project(GRID-0.35,-0.65), project(GRID-0.35,GRID-0.35), project(-0.65,GRID-0.35)];
  poly(ground.map((p) => ({ x: p.x, y: p.y + s0 * 0.28 })), "rgba(15,23,42,.28)");
  poly(ground, grad(ground[0], ground[2], "#bfe5a4", "#8ec46c"), "rgba(63,115,48,.55)");

  // بلوكات الأرصفة المرتفعة قليلاً تحت المباني
  for (let gx = 0; gx < GRID - 1; gx++) for (let gy = 0; gy < GRID - 1; gy++) {
    const tint = hash2(gx, gy, 31) < .5 ? "#ece7dc" : "#e3ded1";
    poly([
      project(gx + 0.14, gy + 0.14),
      project(gx + 0.86, gy + 0.14),
      project(gx + 0.86, gy + 0.86),
      project(gx + 0.14, gy + 0.86)
    ], tint, "rgba(100,95,80,.28)");
  }

  // الشوارع العريضة والواضحة على طبقات
  const roadGeom = [...city.edges.values()].map((e) => {
    const a = nodeXY(e.a), b = nodeXY(e.b), pa = project(a.x, a.y), pb = project(b.x, b.y);
    const dx = pb.x - pa.x, dy = pb.y - pa.y, len = Math.hypot(dx, dy) || 1;
    return { e, pa, pb, nx: -dy / len, ny: dx / len, angle: Math.atan2(dy, dx) };
  });

  const strokeSeg = (g, color, width, dash) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.setLineDash(dash || []);
    ctx.beginPath(); ctx.moveTo(g.pa.x, g.pa.y); ctx.lineTo(g.pb.x, g.pb.y); ctx.stroke(); ctx.setLineDash([]);
  };

  const nodeDisc = (rFrac, color) => {
    ctx.fillStyle = color;
    for (const n of city.nodes) {
      const p = project(n.x, n.y);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.s * rFrac, 0, 7); ctx.fill();
    }
  };

  // طبقة الرصيف الخارجي العريض
  for (const g of roadGeom) strokeSeg(g, "#dfd9cc", g.pa.s * 0.54);
  nodeDisc(0.27, "#dfd9cc");

  // طبقة الأسفلت الواسع
  for (const g of roadGeom) strokeSeg(g, g.e.closed ? "#6d4c4c" : "#465062", g.pa.s * 0.40);
  nodeDisc(0.21, "#465062");

  // خطوط حواف الشارع البيضاء
  for (const g of roadGeom) {
    if (g.e.closed) continue;
    const off = g.pa.s * 0.165;
    ctx.strokeStyle = "rgba(255,255,255,.58)"; ctx.lineWidth = Math.max(1.3, g.pa.s * 0.016); ctx.lineCap = "round";
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(g.pa.x + g.nx * off * sign, g.pa.y + g.ny * off * sign);
      ctx.lineTo(g.pb.x + g.nx * off * sign, g.pb.y + g.ny * off * sign);
      ctx.stroke();
    }
  }

  // خطوط عبور المشاة (Zebra Crossings) عند التقاطعات الرئيسية
  for (const g of roadGeom) {
    if (g.e.closed) continue;
    const s = g.pa.s, dx = g.pb.x - g.pa.x, dy = g.pb.y - g.pa.y, len = Math.hypot(dx, dy) || 1;
    if (len < s * 0.7) continue;
    const ux = dx / len, uy = dy / len;
    const zDist = s * 0.24;
    ctx.strokeStyle = "rgba(255,255,255,.45)";
    ctx.lineWidth = Math.max(2, s * 0.032);
    ctx.setLineDash([s * 0.035, s * 0.035]);
    for (const end of [0, 1]) {
      const cx = end === 0 ? g.pa.x + ux * zDist : g.pb.x - ux * zDist;
      const cy = end === 0 ? g.pa.y + uy * zDist : g.pb.y - uy * zDist;
      ctx.beginPath();
      ctx.moveTo(cx - g.nx * s * 0.13, cy - g.ny * s * 0.13);
      ctx.lineTo(cx + g.nx * s * 0.13, cy + g.ny * s * 0.13);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // الخط الوسطي المتقطع
  for (const g of roadGeom) {
    const s = g.pa.s, dx = g.pb.x - g.pa.x, dy = g.pb.y - g.pa.y, len = Math.hypot(dx, dy) || 1;
    const trim = Math.min(s * 0.26, len * 0.25), ux = dx / len, uy = dy / len;
    ctx.strokeStyle = g.e.closed ? "#fca5a5" : "#facc15";
    ctx.lineWidth = Math.max(2, s * 0.026); ctx.lineCap = "round";
    ctx.setLineDash([s * 0.15, s * 0.13]);
    ctx.beginPath();
    ctx.moveTo(g.pa.x + ux * trim, g.pa.y + uy * trim);
    ctx.lineTo(g.pb.x - ux * trim, g.pb.y - uy * trim);
    ctx.stroke(); ctx.setLineDash([]);
  }

  // أسهم الاتجاه الواحد وحواجز الحوادث
  for (const g of roadGeom) {
    const s = g.pa.s;
    if (!g.e.closed && g.e.direction !== 'both') {
      const from = g.e.direction === 'ab' ? g.pa : g.pb, to = g.e.direction === 'ab' ? g.pb : g.pa;
      const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2, angle = Math.atan2(to.y - from.y, to.x - from.x);
      ctx.save(); ctx.translate(mx, my); ctx.rotate(angle);
      ctx.fillStyle = "rgba(15,23,42,.45)"; ctx.beginPath(); ctx.moveTo(s * 0.13, 1.5); ctx.lineTo(-s * 0.09, -s * 0.075 + 1.5); ctx.lineTo(-s * 0.09, s * 0.075 + 1.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(s * 0.13, 0); ctx.lineTo(-s * 0.09, -s * 0.075); ctx.lineTo(-s * 0.09, s * 0.075); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    if (g.e.closed) {
      const mx = (g.pa.x + g.pb.x) / 2, my = (g.pa.y + g.pb.y) / 2;
      ctx.save(); ctx.translate(mx, my); ctx.rotate(g.angle + Math.PI / 2);
      ctx.fillStyle = "#f8fafc"; ctx.fillRect(-s * 0.25, -s * 0.045, s * 0.50, s * 0.09);
      ctx.save(); ctx.beginPath(); ctx.rect(-s * 0.25, -s * 0.045, s * 0.50, s * 0.09); ctx.clip();
      ctx.fillStyle = "#dc2626";
      for (let i = -3; i < 4; i += 2) ctx.fillRect(i * s * 0.08, -s * 0.06, s * 0.045, s * 0.12);
      ctx.restore(); ctx.strokeStyle = "rgba(15,23,42,.35)"; ctx.lineWidth = Math.max(1, s * 0.012); ctx.strokeRect(-s * 0.25, -s * 0.045, s * 0.50, s * 0.09);
      ctx.restore();
      ctx.fillStyle = "#dc2626"; ctx.beginPath(); ctx.arc(mx, my - s * 0.17, s * 0.15, 0, 7); ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = Math.max(2, s * 0.03); ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(mx - s * 0.07, my - s * 0.24); ctx.lineTo(mx + s * 0.07, my - s * 0.10);
      ctx.moveTo(mx + s * 0.07, my - s * 0.24); ctx.lineTo(mx - s * 0.07, my - s * 0.10);
      ctx.stroke();
    }
  }

  // المسار السابق (في حالة قفل شارع وإعادة الحساب)
  if (previousRoute.length > 1) {
    ctx.strokeStyle = 'rgba(249,115,22,.65)'; ctx.lineWidth = Math.max(3, s0 * 0.05); ctx.setLineDash([s0 * 0.12, s0 * 0.09]);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); previousRoute.forEach((n, i) => { const p = nodeXY(n), v = project(p.x, p.y); i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y); });
    ctx.stroke(); ctx.setLineDash([]);
  }

  if (incidentMode && hoverEdge) {
    const ha = nodeXY(hoverEdge.a), hb = nodeXY(hoverEdge.b), hp = project(ha.x, ha.y), hq = project(hb.x, hb.y);
    ctx.strokeStyle = hoverEdge.closed ? '#22c55e' : '#ef4444';
    ctx.lineWidth = hp.s * 0.44; ctx.lineCap = 'round'; ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.moveTo(hp.x, hp.y); ctx.lineTo(hq.x, hq.y); ctx.stroke(); ctx.globalAlpha = 1;
  }

  // رسم المسار المضيء باللون الأزرق السماوي النيون (Glowing Cyan Route) فوق الأسفلت وقبل المباني الأمامية
  if (routeNodes.length > 1) {
    const rs = project(0, 0).s;
    const trace = () => {
      ctx.beginPath();
      routeNodes.forEach((n, i) => {
        const { x, y } = nodeXY(n), p = project(x, y, 0.02);
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      });
    };
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    // هالة توهج خارجية
    ctx.shadowColor = "#38bdf8";
    ctx.shadowBlur = rs * 0.25;
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = rs * 0.20;
    trace(); ctx.stroke();

    // قلب الخط المضيء
    ctx.shadowBlur = rs * 0.12;
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = rs * 0.11;
    trace(); ctx.stroke();

    // خط أبيض متحرك في المنتصف يوضح اتجاه السير
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = Math.max(2, rs * 0.032);
    ctx.setLineDash([rs * 0.14, rs * 0.12]);
    ctx.lineDashOffset = -pulsePhase * 18;
    trace(); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // رسم المباني مرتبة من الخلف للأمام
  [...city.buildings].sort((a, b) => a.x + a.y - (b.x + b.y)).forEach(drawBuilding);

  // رسم المخزن ومحطات التوصيل المرقمة بدوائر مضيئة على الأرض
  stops.forEach((n, i) => {
    const { x, y } = nodeXY(n), p = project(x, y), s = p.s;
    const orderIdx = visitOrder.indexOf(i);

    if (i === 0) {
      // حلقة مضيئة تحت نقطة انطلاق المخزن
      ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
      ctx.lineWidth = Math.max(2, s * 0.03);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, s * 0.24, s * 0.12, 0, 0, 7); ctx.stroke();

      // مبنى نقطة الانطلاق / المخزن
      poly([{x:p.x-s*0.24,y:p.y},{x:p.x+s*0.24,y:p.y},{x:p.x+s*0.24,y:p.y-s*0.3},{x:p.x-s*0.24,y:p.y-s*0.3}], "#1e3a8a", "rgba(15,23,42,.45)");
      poly([{x:p.x-s*0.3,y:p.y-s*0.3},{x:p.x+s*0.3,y:p.y-s*0.3},{x:p.x,y:p.y-s*0.52}], "#dc2626", "rgba(15,23,42,.35)");
      ctx.fillStyle = "#bfdbfe"; ctx.fillRect(p.x - s * 0.13, p.y - s * 0.20, s * 0.09, s * 0.09);
      ctx.fillStyle = "#0f172a"; ctx.fillRect(p.x + s * 0.03, p.y - s * 0.16, s * 0.10, s * 0.16);

      // لافتة المخزن
      ctx.fillStyle = "rgba(15,23,42,.92)";
      pill(p.x, p.y - s * 0.68, s * 0.72, s * 0.28); ctx.fill();
      ctx.strokeStyle = "rgba(56,189,248,.6)"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = `bold ${s*0.16}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("المخزن", p.x, p.y - s * 0.67);
    } else {
      const done = delivered.has(i);
      const glowColor = done ? "rgba(34, 197, 94, 0.85)" : "rgba(56, 189, 248, 0.85)";

      // حلقة نيون مضيئة على الأسفلت عند كل محطة
      ctx.fillStyle = done ? "rgba(34, 197, 94, 0.22)" : "rgba(56, 189, 248, 0.22)";
      ctx.beginPath(); ctx.ellipse(p.x, p.y, s * 0.22, s * 0.11, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = Math.max(2, s * 0.028);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, s * 0.22, s * 0.11, 0, 0, 7); ctx.stroke();

      // دبوس المحطة 3D
      ctx.strokeStyle = "#fff"; ctx.lineWidth = Math.max(1.8, s * 0.025);
      ctx.fillStyle = done ? "#16a34a" : "#dc2626";
      poly([{x:p.x-s*0.11,y:p.y-s*0.23},{x:p.x+s*0.11,y:p.y-s*0.23},{x:p.x,y:p.y}], done ? "#16a34a" : "#dc2626", "#fff");
      ctx.beginPath(); ctx.arc(p.x, p.y - s*0.36, s*0.20, 0, 7); ctx.fill(); ctx.stroke();

      ctx.fillStyle = "#fff"; ctx.font = `bold ${s*0.20}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(done ? "✓" : String(orderIdx >= 0 ? orderIdx + 1 : i), p.x, p.y - s * 0.35);
    }
  });

  if (truck) drawTruck(truck.x, truck.y, truck.dx, truck.dy);
}

// تحديث بيانات الشريط السفلي
function updateBottomHud(dist = null, time = null) {
  $("hudStops").textContent = `${delivered.size} / ${Math.max(0, stops.length - 1)}`;
  if (dist !== null) $("hudDist").textContent = `${dist.toFixed(1)} كم`;
  if (time !== null) $("hudTime").textContent = `${Math.round(time)} دقيقة`;
}

// ---------- تشغيل الخوارزميات (نفس المنطق العلمي بالكامل) ----------
function run() {
  cancelAnimationFrame(anim); if (planningTimer) clearInterval(planningTimer);
  delivered = new Set(); truck = null;
  const n = stops.length - 1, F = parseFloat($("traffic").value), closed = $("closed").checked;
  const M = buildMatrix(city, stops, F);              // Dijkstra: مصفوفة الأزمنة
  const inputOrder = Array.from({ length: n }, (_, i) => i + 1);
  const inputTime = routeTravel(inputOrder, M, closed);
  const optimum = bruteForce(M, n, closed);           // تحقق لحد 9 طلبات
  const ga = makeGA(M, n, closed);                    // Genetic Algorithm

  $("hud").textContent = "الـ GA بيجرّب ترتيبات الزيارة…";
  const iv = planningTimer = setInterval(() => {
    const done = ga.step(25);
    $("hud").textContent = `جيل ${ga.gen} من ${ga.GENS} — أحسن وقت ${ga.bestFit.toFixed(1)} دقيقة`;
    if (!done) return;
    clearInterval(iv); planningTimer = null;
    visitOrder = ga.best;
    const seq = [0, ...visitOrder, ...(closed ? [0] : [])];
    routeNodes = seq.flatMap((stopIdx, i) => i === 0 ? [] : M.paths[seq[i - 1]][stopIdx].slice(i === 1 ? 0 : 1));
    const dist = seq.reduce((sum, s, i) => i ? sum + M.distKm[seq[i - 1]][s] : 0, 0);
    const gap = optimum ? ((ga.bestFit / optimum - 1) * 100).toFixed(1) : null;
    const saving = ((1 - ga.bestFit / inputTime) * 100).toFixed(0);

    updateBottomHud(dist, ga.bestFit);

    $("stats").innerHTML = [
      [ga.bestFit.toFixed(1) + " د", "وقت المسار الأمثل"],
      [dist.toFixed(1) + " كم", "المسافة الكلية"],
      [saving + "%", "توفير عن الإدخال"],
      [gap === null ? "—" : gap + "%", "الفرق عن الأمثل"],
    ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("");

    $("orderChips").innerHTML = `<span class="chip">المخزن</span>` +
      visitOrder.map((s, i) => `<span class="chip" id="chip-${s}">${i + 1}. طلب ${s}</span>`).join(" ← ");

    $("incident").disabled = false;
    if (lastTotal !== null && [...city.edges.values()].some(e => e.closed))
      $("hud").textContent = `بعد الحادثة وإعادة التخطيط: ${lastTotal.toFixed(1)} ← ${ga.bestFit.toFixed(1)} دقيقة`;
    lastTotal = ga.bestFit;
    animate(seq);
  }, 40);
}

// ---------- حركة العربية ----------
function animate(seq) {
  const pts = routeNodes.map((n) => nodeXY(n));
  const deliveryPoints = [];
  const remaining = [...seq.slice(1)];
  routeNodes.forEach((node, idx) => {
    const k = remaining.indexOf(stops.indexOf(node));
    if (k === 0 && idx > 0) { deliveryPoints.push({ idx, stop: remaining.shift() }); }
  });
  let seg = 0, t = 0, pauseUntil = 0;

  function frame(now) {
    pulsePhase = now * 0.002;
    const speedBase = 0.016 * parseFloat($("speed").value);
    if (now < pauseUntil) { draw(); anim = requestAnimationFrame(frame); return; }
    if (seg >= pts.length - 1) {
      truck = { ...pts[pts.length - 1], dx: 1, dy: 0 };
      $("hud").textContent = "✅ خلصت كل التسليمات بنجاح";
      updateBottomHud();
      draw(); return;
    }
    t += speedBase;
    if (t >= 1) { t = 0; seg++; }
    const a = pts[seg], b = pts[Math.min(seg + 1, pts.length - 1)];
    truck = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx: b.x - a.x, dy: b.y - a.y };
    const hit = deliveryPoints.find((d) => d.idx === seg + 1 && t > 0.9);
    if (hit && !delivered.has(hit.stop)) {
      delivered.add(hit.stop);
      updateBottomHud();
      document.getElementById("chip-" + hit.stop)?.classList.add("done");
      $("hud").textContent = hit.stop === 0 ? "رجعت العربية للمخزن" : `📦 اتسلّم طلب ${hit.stop} (${delivered.size} من ${visitOrder.length})`;
      pauseUntil = now + 650 / parseFloat($("speed").value);
    }
    draw();
    anim = requestAnimationFrame(frame);
  }
  anim = requestAnimationFrame(frame);
}

// ---------- التفاعل مع الخريطة (Zoom & Pan + الحوادث) ----------
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.1 : 0.91;
  camZoom = Math.max(0.75, Math.min(2.4, camZoom * factor));
  draw();
}, { passive: false });

canvas.addEventListener("mousedown", (e) => {
  isDragging = true;
  dragMoved = false;
  dragStartX = e.clientX - panX;
  dragStartY = e.clientY - panY;
});

window.addEventListener("mousemove", (e) => {
  if (isDragging) {
    const nx = e.clientX - dragStartX;
    const ny = e.clientY - dragStartY;
    if (Math.hypot(nx - panX, ny - panY) > 4) dragMoved = true;
    panX = nx;
    panY = ny;
    draw();
  }
});

window.addEventListener("mouseup", () => { isDragging = false; });

$("zoomIn").onclick = () => { camZoom = Math.min(2.4, camZoom * 1.15); draw(); };
$("zoomOut").onclick = () => { camZoom = Math.max(0.75, camZoom * 0.87); draw(); };
$("zoomReset").onclick = () => { camZoom = 1.32; panX = 0; panY = -18; draw(); };
$("togglePanel").onclick = () => { document.querySelector(".app-shell").classList.toggle("panel-collapsed"); setTimeout(draw, 220); };

// مزامنة أزرار السرعة في الشريط السفلي مع القائمة الجانبية
$("speedPills").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-speed]");
  if (!btn) return;
  $("speed").value = btn.dataset.speed;
  document.querySelectorAll("#speedPills button").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
});
$("speed").addEventListener("change", (e) => {
  document.querySelectorAll("#speedPills button").forEach(b => {
    b.classList.toggle("active", b.dataset.speed === e.target.value);
  });
});

// ---------- الأزرار ----------
$("count").addEventListener("input", (e) => {
  $("countLabel").textContent = e.target.value;
  stops = randomStops(+e.target.value, city);
  reset();
});
$("newCity").onclick = () => { city = makeCity(); stops = randomStops(+$("count").value, city); reset(); };
$("newOrders").onclick = () => { stops = randomStops(+$("count").value, city); reset(); };
$("run").onclick = run;
$("calcOnly").onclick = run;
$("hudAction").onclick = run;
$("resetBtn").onclick = reset;

const closedCount = () => [...city.edges.values()].filter(e => e.closed).length;

function nearestEdge(e) {
  const rect = canvas.getBoundingClientRect();
  const px = (e.clientX - rect.left) * canvas.width / rect.width, py = (e.clientY - rect.top) * canvas.height / rect.height;
  let selected = null, best = Infinity;
  for (const edge of city.edges.values()) {
    const na = nodeXY(edge.a), nb = nodeXY(edge.b), p = project(na.x, na.y), q = project(nb.x, nb.y);
    const dx = q.x - p.x, dy = q.y - p.y, t = Math.max(0, Math.min(1, ((px - p.x) * dx + (py - p.y) * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(px - (p.x + t * dx), py - (p.y + t * dy));
    if (d < best) { best = d; selected = edge; }
  }
  return best <= Math.max(18, project(0, 0).s * .32) ? selected : null;
}

$("incident").onclick = () => {
  incidentMode = !incidentMode; hoverEdge = null;
  canvas.style.cursor = incidentMode ? 'pointer' : 'grab';
  $("incident").textContent = incidentMode ? '✔ خلاص، اخترت مكان الحادثة' : '⚠ اختار مكان الحادثة قبل التشغيل';
  $("hud").textContent = incidentMode
    ? 'مرّر على أي شارع واضغط عليه عشان تقفله، واضغط عليه تاني عشان تفتحه'
    : (closedCount() ? `فيه ${closedCount()} شارع مقفول، اضغط «بدء المحاكاة»` : 'تم إلغاء اختيار الحادثة');
  draw();
};

canvas.addEventListener('mousemove', e => {
  if (!incidentMode || isDragging) return;
  const edge = nearestEdge(e);
  if (edge !== hoverEdge) { hoverEdge = edge; draw(); }
});

canvas.addEventListener('mouseleave', () => { if (hoverEdge) { hoverEdge = null; draw(); } });

canvas.addEventListener('click', e => {
  if (!incidentMode || dragMoved) return;
  const selected = nearestEdge(e);
  if (!selected) { $("hud").textContent = 'اضغط أقرب لشارع ظاهر'; return; }
  if (selected.closed) {
    selected.closed = false;
    $("hud").textContent = closedCount() ? `اتفتح الشارع، لسه فيه ${closedCount()} شارع مقفول` : 'اتفتح الشارع، مفيش حوادث دلوقتي';
    draw(); return;
  }
  selected.closed = true;
  const M = buildMatrix(city, stops, 1);
  const isolated = M.time.some((row, i) => row.some((t, j) => i !== j && !isFinite(t)));
  if (isolated) {
    selected.closed = false;
    $("hud").textContent = 'الشارع ده قفله هيعزل طلب عن المدينة، اختار شارع تاني';
    draw(); return;
  }
  if (routeNodes.length > 1) {
    const wasOnRoute = routeNodes.some((n, i) => i > 0 && edgeKey(routeNodes[i - 1], n) === edgeKey(selected.a, selected.b));
    previousRoute = [...routeNodes]; incidentMode = false; hoverEdge = null;
    canvas.style.cursor = 'grab';
    $("incident").textContent = '⚠ اختار مكان الحادثة قبل التشغيل';
    $("hud").textContent = wasOnRoute ? 'الشارع كان على المسار، جاري حساب طريق بديل' : 'الشارع خارج المسار الحالي، جاري إعادة الحساب';
    run();
  } else {
    $("hud").textContent = `اتقفل شارع (${closedCount()} مقفول). اختار شوارع تانية أو اضغط «بدء المحاكاة»`;
    draw();
  }
});

function reset() {
  cancelAnimationFrame(anim); if (planningTimer) clearInterval(planningTimer); planningTimer = null;
  incidentMode = false; previousRoute = []; hoverEdge = null; canvas.style.cursor = "grab";
  $("incident").textContent = "⚠ اختار مكان الحادثة قبل التشغيل";
  routeNodes = []; visitOrder = []; delivered = new Set(); truck = null; lastTotal = null;
  $("stats").innerHTML = ""; $("orderChips").innerHTML = "";
  $("incident").disabled = false;
  $("hudDist").textContent = "— كم";
  $("hudTime").textContent = "— دقيقة";
  updateBottomHud();
  $("hud").textContent = "اضغط «حساب أحسن مسار» لبدء المحاكاة";
  draw();
}

updateBottomHud();
addEventListener("resize", draw);
draw();
