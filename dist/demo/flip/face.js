// 技の再生図：スマホの絵が、いま決めた技と同じ軸・向き・回転数で回る。投稿画像もここから作る
const TAU = Math.PI * 2;
const C = { bg: '#111111', fg: '#f4f4f0', sub: '#9b9b94', on: '#ffd23f', body: '#1d1d1d', back: '#3a3a36' };
const FONT = '"Hiragino Sans","Noto Sans JP",sans-serif';

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// dom：0=縦フリップ 1=横ロール 2=水平スピン。turns：符号つきの回転数
function phone(ctx, cx, cy, h, dom, turns) {
  const w = h * 0.5, a = turns * TAU, c = Math.cos(a);
  ctx.save(); ctx.translate(cx, cy);
  let front = true;
  if (dom === 2) ctx.rotate(a);
  else { front = c >= 0; const k = Math.max(Math.abs(c), 0.05); if (dom === 0) ctx.scale(1, k); else ctx.scale(k, 1); if (!front && dom === 0) ctx.rotate(Math.PI); }
  ctx.lineWidth = h * 0.035; ctx.strokeStyle = C.fg; ctx.fillStyle = front ? C.body : C.back;
  rr(ctx, -w / 2, -h / 2, w, h, w * 0.2); ctx.fill(); ctx.stroke();
  if (front) { // 上の切り欠きと下のバーで上下が分かる
    ctx.fillStyle = C.fg; rr(ctx, -w * 0.16, -h * 0.43, w * 0.32, h * 0.035, h * 0.017); ctx.fill();
    ctx.fillStyle = C.on; rr(ctx, -w * 0.2, h * 0.4, w * 0.4, h * 0.025, h * 0.012); ctx.fill();
  } else { ctx.fillStyle = C.fg; ctx.beginPath(); ctx.arc(-w * 0.22, -h * 0.34, w * 0.11, 0, TAU); ctx.fill(); }
  ctx.restore();
}

// 回転の軸と向きを示す矢印
function arrow(ctx, cx, cy, h, dom, sign) {
  // 縦フリップはスマホの右横に縦長の輪、横ロールは下に横長の輪、水平スピンはスマホを囲む輪
  if (dom === 0) cx += h * 0.5; else if (dom === 1) cy += h * 0.68;
  const rx = dom === 0 ? h * 0.13 : dom === 1 ? h * 0.42 : h * 0.62, ry = dom === 0 ? h * 0.46 : dom === 1 ? h * 0.1 : h * 0.62;
  const from = dom === 0 ? Math.PI * 0.85 : Math.PI * 0.6, sweep = Math.PI * 1.3 * (sign < 0 ? -1 : 1), to = from + sweep;
  ctx.save(); ctx.strokeStyle = C.on; ctx.fillStyle = C.on; ctx.lineWidth = h * 0.03; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, from, to, sweep < 0); ctx.stroke();
  const ex = cx + rx * Math.cos(to), ey = cy + ry * Math.sin(to);
  let tx = -rx * Math.sin(to), ty = ry * Math.cos(to); if (sweep < 0) { tx = -tx; ty = -ty; }
  const ang = Math.atan2(ty, tx), s = h * 0.09;
  ctx.translate(ex, ey); ctx.rotate(ang); ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.6, -s * 0.7); ctx.lineTo(-s * 0.6, s * 0.7); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function wrap(ctx, text, maxW, maxLines) {
  const lines = []; let cur = '';
  for (const ch of text) { if (ctx.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch; } else cur += ch; }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…'; }
  return lines;
}

export class Face {
  constructor(canvas, _unused, onSettle) { this.cv = canvas; this.onSettle = onSettle; this.info = null; this.t = 0; this.raf = 0; }
  setInfo(info) { this.info = info; }
  reset() { cancelAnimationFrame(this.raf); this.info = null; this.t = 0; this.draw(); }
  // いまの技を再生する
  impact() {
    cancelAnimationFrame(this.raf);
    const rev = Math.abs(this.info ? this.info.turns : 0), dur = Math.min(1600, 500 + 260 * rev), t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / dur); this.t = 1 - (1 - k) ** 3; this.draw();
      if (k < 1) this.raf = requestAnimationFrame(step); else if (this.onSettle) this.onSettle();
    };
    this.raf = requestAnimationFrame(step);
  }
  draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3), css = this.cv.clientWidth || 200, S = Math.round(css * dpr);
    if (this.cv.width !== S) { this.cv.width = S; this.cv.height = S; }
    const ctx = this.cv.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, S, S);
    this.figure(ctx, S / 2, S * 0.46, S * 0.56, this.t);
  }
  figure(ctx, cx, cy, h, t) {
    const i = this.info;
    if (!i) { phone(ctx, cx, cy, h, 2, 0); return; }
    phone(ctx, cx, cy, h, i.dom, i.turns * t);
    if (t >= 1) arrow(ctx, cx, cy, h, i.dom, i.turns);
  }
  // 投稿用の画像：技名・レア度・スコア・数字・再生図
  blob(size = 1080) {
    const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d'), S = size, i = this.info;
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = C.on; ctx.fillRect(0, 0, S, S * 0.018);
    if (i) {
      ctx.textBaseline = 'top'; ctx.textAlign = 'left';
      let y = S * 0.07;
      if (i.tierLabel) { ctx.fillStyle = C.on; ctx.font = '800 ' + S * 0.045 + 'px ' + FONT; ctx.fillText(i.tierLabel, S * 0.07, y); y += S * 0.07; }
      ctx.fillStyle = C.fg; ctx.font = '800 ' + S * 0.1 + 'px ' + FONT;
      wrap(ctx, i.name, S * 0.86, 2).forEach((l, k) => ctx.fillText(l, S * 0.07, y + k * S * 0.12));
      this.figure(ctx, S * 0.7, S * 0.6, S * 0.36, 1);
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = C.on; ctx.font = '800 ' + S * 0.2 + 'px ' + FONT; ctx.fillText(String(i.score) + '点', S * 0.065, S * 0.78);
      ctx.fillStyle = C.fg; ctx.font = '700 ' + S * 0.04 + 'px ' + FONT;
      (i.lines || []).forEach((l, k) => ctx.fillText(l, S * 0.07, S * 0.85 + k * S * 0.055));
    }
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'right'; ctx.fillStyle = C.sub; ctx.font = '700 ' + S * 0.036 + 'px ' + FONT; ctx.fillText('スマホフリップ', S * 0.93, S * 0.95);
    return new Promise(res => c.toBlob(res, 'image/png'));
  }
}
