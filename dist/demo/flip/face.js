// 主人公審査員の顔：回した方向と量で歪み、少しずつ戻りきらない分が残る。投稿画像もここから作る
const N = 14;            // 歪みの網目の細かさ
const RESID = 0.04;      // 1回転あたり残る歪み
const KICK = 0.5;        // 1回転あたりの瞬間の歪み
const MAX_PERM = 2.5, MAX_CUR = 4;
const DELAY = 250, DUR = 1400; // 止まってから衝撃が来るまで／収まるまで（ミリ秒）
const FACE_IMG = '';      // 顔の絵が決まったらファイル名を入れる（例：'face.png'）。空なら仮の顔
const clamp = (v, m) => Math.max(-m, Math.min(m, v));

// u,v は顔の中心を 0 とした -1〜1。def = [縦フリップ, 横ロール, 水平スピン]
export function warp(u, v, def) {
  const [a, b, c] = def;
  if (c) { const th = c * 1.2 * Math.max(0, 1 - Math.hypot(u, v) / 1.1) ** 2, cs = Math.cos(th), sn = Math.sin(th); [u, v] = [u * cs - v * sn, u * sn + v * cs]; }
  if (a) { const s = Math.sign(a), w = (s * v + 1) / 2; v += s * Math.abs(a) * 0.22 * w * w; }
  if (b) { const s = Math.sign(b), w = (s * u + 1) / 2; u += s * Math.abs(b) * 0.22 * w * w; }
  return [u, v];
}

// 仮の顔（デザイン確定後に face.png へ差し替える）
function placeholder() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#e8c39e'; x.beginPath(); x.ellipse(128, 132, 92, 108, 0, 0, 7); x.fill();
  x.fillStyle = '#2b2b2b'; x.beginPath(); x.ellipse(128, 52, 96, 44, 0, Math.PI, 0); x.fill();
  x.fillRect(32, 48, 192, 14);
  x.fillStyle = '#fff'; for (const ex of [92, 164]) { x.beginPath(); x.ellipse(ex, 120, 17, 12, 0, 0, 7); x.fill(); }
  x.fillStyle = '#111'; for (const ex of [92, 164]) { x.beginPath(); x.arc(ex, 121, 6, 0, 7); x.fill(); }
  x.strokeStyle = '#2b2b2b'; x.lineWidth = 6; x.lineCap = 'round';
  x.beginPath(); x.moveTo(72, 96); x.lineTo(112, 100); x.moveTo(184, 96); x.lineTo(144, 100); x.stroke();
  x.beginPath(); x.moveTo(104, 186); x.lineTo(152, 186); x.stroke();
  x.lineWidth = 4; x.beginPath(); x.moveTo(128, 132); x.lineTo(122, 158); x.lineTo(134, 158); x.stroke();
  return c;
}

function tri(ctx, img, p0, p1, p2, t0, t1, t2) {
  const [x0, y0] = p0, [x1, y1] = p1, [x2, y2] = p2, [u0, v0] = t0, [u1, v1] = t1, [u2, v2] = t2;
  const d = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0); if (!d) return;
  const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3, g = 1.04; // 継ぎ目が出ないよう少し広げて切り抜く
  ctx.save(); ctx.beginPath();
  ctx.moveTo(cx + (x0 - cx) * g, cy + (y0 - cy) * g); ctx.lineTo(cx + (x1 - cx) * g, cy + (y1 - cy) * g); ctx.lineTo(cx + (x2 - cx) * g, cy + (y2 - cy) * g);
  ctx.closePath(); ctx.clip();
  const a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / d, b = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / d;
  const c = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / d, e = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / d;
  ctx.transform(a, b, c, e, x0 - a * u0 - c * v0, y0 - b * u0 - e * v0); ctx.drawImage(img, 0, 0); ctx.restore();
}

function wrap(ctx, text, maxW, maxLines) {
  const lines = []; let cur = '';
  for (const ch of text) { if (ctx.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch; } else cur += ch; }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…'; }
  return lines;
}

export class Face {
  constructor(canvas, saved, onSettle) {
    this.cv = canvas; this.onSettle = onSettle;
    this.perm = Array.isArray(saved) && saved.length === 3 ? saved.map(v => clamp(Number(v) || 0, MAX_PERM)) : [0, 0, 0];
    this.cur = [...this.perm]; this.info = null; this.src = placeholder(); this.raf = 0;
    if (FACE_IMG) { const img = new Image(); img.onload = () => { this.src = img; this.draw(); }; img.src = FACE_IMG; }
  }
  setInfo(info) { this.info = info; }
  // dir：軸ごとの符号つき回転数。dropped：落とした
  impact(dir, dropped) {
    cancelAnimationFrame(this.raf);
    const from = [...this.perm];
    const target = from.map((p, i) => clamp(p + dir[i] * RESID, MAX_PERM));
    const kick = dir.map(d => clamp(d * KICK * (dropped ? 1.6 : 1), MAX_CUR));
    const t0 = performance.now();
    const step = now => {
      const t = now - t0 - DELAY;
      if (t < 0) this.cur = from;
      else if (t < DUR) { const k = Math.exp(-t / 260) * Math.cos(t / 70); this.cur = target.map((p, i) => clamp(p + kick[i] * k, MAX_CUR)); }
      else { this.cur = target; this.perm = target; this.draw(); if (this.onSettle) this.onSettle(); return; }
      this.draw(); this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3), css = this.cv.clientWidth || 220, S = Math.round(css * dpr);
    if (this.cv.width !== S) { this.cv.width = S; this.cv.height = S; }
    this.render(this.cv.getContext('2d'), S, this.cur);
  }
  render(ctx, S, def) {
    const info = this.info, font = '"Hiragino Sans","Noto Sans JP",sans-serif';
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#1b1b1b'; ctx.fillRect(0, 0, S, S);
    // 顔
    const cx = S / 2, cy = S * 0.5, h = S * 0.24, sw = this.src.width, sh = this.src.height, P = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const [u, v] = warp(i / N * 2 - 1, j / N * 2 - 1, def); P.push([cx + u * h, cy + v * h]);
    }
    const T = (i, j) => [i / N * sw, j / N * sh], at = (i, j) => P[j * (N + 1) + i];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      tri(ctx, this.src, at(i, j), at(i + 1, j), at(i, j + 1), T(i, j), T(i + 1, j), T(i, j + 1));
      tri(ctx, this.src, at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), T(i + 1, j), T(i + 1, j + 1), T(i, j + 1));
    }
    // 文字（技名・レア度・スコアだけ）
    ctx.textBaseline = 'top'; ctx.fillStyle = '#ffd23f';
    if (info) {
      ctx.font = '700 ' + S * 0.045 + 'px ' + font; ctx.textAlign = 'left';
      if (info.tierLabel) ctx.fillText(info.tierLabel, S * 0.06, S * 0.05);
      ctx.fillStyle = '#f2f2f2'; ctx.font = '800 ' + S * 0.085 + 'px ' + font;
      wrap(ctx, info.name, S * 0.88, 2).forEach((l, k) => ctx.fillText(l, S * 0.06, S * (info.tierLabel ? 0.105 : 0.06) + k * S * 0.1));
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#f2f2f2'; ctx.font = '700 ' + S * 0.06 + 'px ' + font; ctx.fillText('「' + info.line + '」', S * 0.05, S * 0.9);
      ctx.fillStyle = '#ffd23f'; ctx.font = '800 ' + S * 0.13 + 'px ' + font; ctx.textAlign = 'right'; ctx.fillText(String(info.score), S * 0.94, S * 0.91);
    }
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'right'; ctx.fillStyle = '#8a8a8a'; ctx.font = '600 ' + S * 0.035 + 'px ' + font;
    ctx.fillText('スマホフリップ', S * 0.94, S * 0.965);
  }
  // 投稿用の画像
  blob(size = 1080) {
    const c = document.createElement('canvas'); c.width = c.height = size; this.render(c.getContext('2d'), size, this.perm);
    return new Promise(res => c.toBlob(res, 'image/png'));
  }
}
