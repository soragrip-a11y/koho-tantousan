// キャラ表示：表情の絵を切り替え、1投ごとに回した方向と量で絵ごと歪ませる。次の投げでリセット。投稿画像もここから作る
const N = 16;            // 歪みの網目の細かさ
const HOLD = 0.45;       // 1回転あたりの歪み（結果が出ている間そのまま残る）
const OVER = 1.6;        // 衝撃の瞬間は HOLD の何倍まで行くか
const MAX_CUR = 2.2;
const DELAY = 250, DUR = 1400; // 止まってから衝撃が来るまで／収まるまで（ミリ秒）
const BG = ['#1f8a90', '#125a61', '#082b30']; // 投稿画像の水の色（上→下）
export const EXPRS = ['idle', 'sulk', 'glance', 'angry', 'dizzy', 'praise', 'shock', 'teary'];
const clamp = (v, m) => Math.max(-m, Math.min(m, v));

// u,v は絵の中心を 0 とした -1〜1。def = [縦フリップ, 横ロール, 水平スピン]
export function warp(u, v, def) {
  const [a, b, c] = def;
  if (c) { const th = c * 1.2 * Math.max(0, 1 - Math.hypot(u, v) / 1.1) ** 2, cs = Math.cos(th), sn = Math.sin(th); [u, v] = [u * cs - v * sn, u * sn + v * cs]; }
  if (a) { const s = Math.sign(a), w = (s * v + 1) / 2; v += s * Math.abs(a) * 0.34 * w * w; }
  if (b) { const s = Math.sign(b), w = (s * u + 1) / 2; u += s * Math.abs(b) * 0.34 * w * w; }
  return [u, v];
}

function tri(ctx, img, p0, p1, p2, t0, t1, t2) {
  const [x0, y0] = p0, [x1, y1] = p1, [x2, y2] = p2, [u0, v0] = t0, [u1, v1] = t1, [u2, v2] = t2;
  const d = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0); if (!d) return;
  const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3, g = 1.05; // 継ぎ目が出ないよう少し広げて切り抜く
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
  constructor(canvas, dir, onSettle) {
    this.cv = canvas; this.onSettle = onSettle;
    this.perm = [0, 0, 0]; this.cur = [0, 0, 0]; this.info = null; this.raf = 0; this.expr = 'idle'; this.imgs = {};
    for (const n of EXPRS) { const img = new Image(); img.onload = () => { this.imgs[n] = img; if (n === this.expr) this.draw(); }; img.src = (dir || 'chara/') + n + '.webp'; }
  }
  setInfo(info) { this.info = info; }
  reset(expr) { cancelAnimationFrame(this.raf); this.perm = [0, 0, 0]; this.cur = [0, 0, 0]; this.info = null; this.expr = expr || 'idle'; this.draw(); }
  // dir：軸ごとの符号つき回転数。expr：衝撃が来た瞬間に切り替える表情
  impact(dir, expr) {
    cancelAnimationFrame(this.raf);
    const target = dir.map(d => clamp(d * HOLD, MAX_CUR));
    const kick = target.map(v => v * (OVER - 1));
    const t0 = performance.now(); let switched = false;
    const step = now => {
      const t = now - t0 - DELAY;
      if (t < 0) this.cur = [0, 0, 0];
      else {
        if (!switched) { switched = true; if (expr) this.expr = expr; }
        if (t < DUR) { const k = Math.exp(-t / 260) * Math.cos(t / 70); this.cur = target.map((p, i) => clamp(p + kick[i] * k, MAX_CUR * OVER)); }
        else { this.cur = target; this.perm = target; this.draw(); if (this.onSettle) this.onSettle(); return; }
      }
      this.draw(); this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3), css = this.cv.clientWidth || 220, S = Math.round(css * dpr);
    if (this.cv.width !== S) { this.cv.width = S; this.cv.height = S; }
    this.render(this.cv.getContext('2d'), S, this.cur, false);
  }
  render(ctx, S, def, share) { // share：投稿画像（背景と文字つき）。画面上は彼女だけ描く
    const info = this.info, font = '"Hiragino Sans","Noto Sans JP",sans-serif', src = this.imgs[this.expr];
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, S, S);
    if (share) { const g = ctx.createLinearGradient(0, 0, 0, S); g.addColorStop(0, BG[0]); g.addColorStop(0.45, BG[1]); g.addColorStop(1, BG[2]); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S); }
    if (src) {
      const h = S / 2, sw = src.width, sh = src.height, P = [];
      if (!def[0] && !def[1] && !def[2]) ctx.drawImage(src, 0, 0, S, S);
      else {
        for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const [u, v] = warp(i / N * 2 - 1, j / N * 2 - 1, def); P.push([h + u * h, h + v * h]); }
        const T = (i, j) => [i / N * sw, j / N * sh], at = (i, j) => P[j * (N + 1) + i];
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          tri(ctx, src, at(i, j), at(i + 1, j), at(i, j + 1), T(i, j), T(i + 1, j), T(i, j + 1));
          tri(ctx, src, at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), T(i + 1, j), T(i + 1, j + 1), T(i, j + 1));
        }
      }
    }
    // 文字（技名・レア度・スコアだけ）。読めるよう上下に帯を敷く
    if (info && share) {
      ctx.fillStyle = 'rgba(8,30,34,.72)'; ctx.fillRect(0, 0, S, S * (info.tierLabel ? 0.21 : 0.17)); ctx.fillRect(0, S * 0.8, S, S * 0.2);
      ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillStyle = '#ff9a3c';
      ctx.font = '700 ' + S * 0.045 + 'px ' + font;
      if (info.tierLabel) ctx.fillText(info.tierLabel, S * 0.05, S * 0.025);
      ctx.fillStyle = '#f2f2f2'; ctx.font = '800 ' + S * 0.075 + 'px ' + font;
      wrap(ctx, info.name, S * 0.9, 1).forEach(l => ctx.fillText(l, S * 0.05, S * (info.tierLabel ? 0.085 : 0.04)));
      ctx.textBaseline = 'alphabetic';
      if (info.sub) { ctx.fillStyle = '#f2f2f2'; ctx.font = '700 ' + S * 0.045 + 'px ' + font; ctx.fillText(info.sub, S * 0.05, S * 0.9); }
      ctx.fillStyle = '#ffb347'; ctx.font = '800 ' + S * 0.12 + 'px ' + font; ctx.textAlign = 'right'; ctx.fillText(String(info.score), S * 0.95, S * 0.93);
      ctx.fillStyle = '#b9d6d8'; ctx.font = '600 ' + S * 0.032 + 'px ' + font; ctx.fillText('スマホフリップ', S * 0.95, S * 0.98);
    }
  }
  // 投稿用の画像
  blob(size = 1080) {
    const c = document.createElement('canvas'); c.width = c.height = size; this.render(c.getContext('2d'), size, this.perm, true);
    return new Promise(res => c.toBlob(res, 'image/png'));
  }
}
