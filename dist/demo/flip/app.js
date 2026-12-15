import { Session, CFG, partner } from './core.js?v=66c23b1';
import { titleOf, levelOf } from './tricks.js?v=66c23b1';
import { startViewer, VIEWER_HTML } from './holo/viewer.js?v=66c23b1';
import { rollCard, NAMES, HINTS, DEX, TOTAL, WHITE, BLACK, SECRETS, FINAL, dailyOf, dayKey, kindOf, goldBoost, diffMul, PROMOTE, MAXMUL } from './cards.js?v=66c23b1';
import { Face } from './face.js?v=66c23b1';

const PUBLIC_URL = '';            // 公開ドメインが決まったらここに入れる（空なら今開いているURL）
const SE_FILES = {};              // 効果音は後から。例：{ ready:'se/ready.mp3', release:'se/release.mp3', catch:'se/catch.mp3', drop:'se/drop.mp3', rare:'se/rare.mp3' }
const KEY = 'sumahoflip.v1';
const $ = id => document.getElementById(id);
const now = () => performance.now();
const sessionStart = Date.now();
const baseUrl = () => PUBLIC_URL || (location.origin + location.pathname);

// ---- 保存データ（端末内。個人の記録数値と技名だけ）
const fresh = () => ({ v: 1, xp: 0, count: 0, official: 0, best: null, bestCombo: 0, comboThrows: 0, axis: [0, 0, 0],
  pure: 0, cork: 0, mach: 0, hand: 0, drops: 0, pita: 0, floor: 0, bestFloor: null, hold: [0, 0, 0], lastPlay: 0, collected: {}, cards: {}, last2: [], sec: { day: 0, got: [] }, dry: 0, daily: { day: 0, done: false, best: 0 }, streak: 0, streakDay: 0, history: [], sound: true, intro: false, day: '', dayCount: 0, axisMap: 'xyz', cfg: {} });
let st = fresh();
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) st = Object.assign(fresh(), s); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };

// 2026-12-15：点数の基準を半分にした（1回転100点→50点）。前の記録もそろえる
if (!st.scoreV) {
  const h = (n) => Math.round(n / 2);
  if (st.best) st.best.score = h(st.best.score);
  if (st.daily) st.daily.best = h(st.daily.best || 0);
  for (const k in st.cards || {}) if (st.cards[k].view) st.cards[k].view.sc = h(st.cards[k].view.sc);
  (st.history || []).forEach(x => { x.s = h(x.s); });
  st.scoreV = 2; save();
}
const cfg = Object.assign({}, CFG, st.cfg);

// ---- 効果音（ファイルが入るまでは無音）
const audio = {};
for (const k in SE_FILES) { try { audio[k] = new Audio(SE_FILES[k]); audio[k].preload = 'auto'; } catch (e) {} }
function se(name) { if (!st.sound || !audio[name]) return; try { audio[name].currentTime = 0; audio[name].play().catch(() => {}); } catch (e) {} }

// ---- 対戦（3投の合計スコア、コンボ込み）
let battle = null;                // { target:number|null, scores:[] }
const chk = s => Math.floor(hashStr('vs' + s) % 1296).toString(36);
function hashStr(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const vsCode = s => s.toString(36) + '-' + chk(s);
function readVs() {
  const m = /[?&]vs=([0-9a-z]+)-([0-9a-z]+)/.exec(location.search);
  if (!m) return null; const s = parseInt(m[1], 36);
  return Number.isFinite(s) && s >= 0 && s < 1e7 && chk(s) === m[2] ? s : null;
}
const challenge = readVs();
const xUrl = (text, url) => 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url);

// ---- 表示
function renderWho() { $('who').textContent = titleOf(st) + '　Lv.' + levelOf(st.xp) + (st.best ? '　ベスト ' + st.best.score : ''); }
function renderBattle() {
  if (battle) $('battle').textContent = '対戦中 ' + battle.scores.length + '/3　合計 ' + battle.scores.reduce((a, b) => a + b, 0) + (battle.target != null ? '　相手 ' + battle.target : '');
  else $('battle').textContent = challenge != null ? '挑戦状が届いています：3投合計 ' + challenge + ' 点' : '';
  $('acceptBtn').hidden = !(challenge != null && !battle);
  $('vsBtn').hidden = !!battle;
}
const AXN = ['縦', '横', '水平'];
const HOLDN = ['縦持ち', '横持ち', '平持ち'];
const STATE_TEXT = { idle: '帯に親指を置く', arming: 'そのまま', ready: 'レディ　投げて離す', flight: '', settle: '' };
function onState(state, info) {
  document.body.classList.toggle('flying', state === 'flight' || state === 'settle');
  document.querySelectorAll('.pad').forEach(p => p.classList.remove('on', 'target'));
  if (info.pad != null && state !== 'idle') {
    padEl[info.pad].classList.add('on');
    if (state === 'flight') { padEl[info.pad].classList.add('target'); padEl[partner(info.pad)].classList.add('target'); }
  }
  $('state').classList.remove('err');
  $('state').textContent = STATE_TEXT[state] + (state === 'ready' && info.next != null ? '（次は' + AXN[info.nextDom] + info.next + '回転でコンボ' + (info.combo + 1) + '）' : '');
  if (state === 'flight') { face.reset(); for (const id of ['name', 'tier', 'score', 'stats', 'flags', 'tip']) $(id).textContent = ''; $('xBtn').hidden = true; }
  if (state === 'ready') se('ready');
  if (state === 'flight') se('release');
}

// ---- 主人公審査員の顔と投稿画像
let shareBlob = null, shareText = '';
const face = new Face($('faceCv'), null, () => { face.blob(1080).then(b => { shareBlob = b; }); });
$('xBtn').addEventListener('click', e => { // 画像を添付して共有。使えない端末では文字だけの投稿画面を開く
  if (!shareBlob || !navigator.canShare) return;
  const file = new File([shareBlob], 'sumaho-flip.png', { type: 'image/png' });
  if (!navigator.canShare({ files: [file] })) return;
  e.preventDefault();
  navigator.share({ files: [file], text: shareText + ' ' + baseUrl() }).catch(() => {});
});

// ---- カード表示（ホロの画面を重ねて開く）と図鑑
let lastView = null;
let stopViewer = null;
function closeCard() { if (stopViewer) { stopViewer(); stopViewer = null; } $('cardView').hidden = true; $('cardView').textContent = ''; }
function openCard(v) {
  closeCard();
  const q = new URLSearchParams({ embed: 1 }); for (const k in v) q.set(k, v[k]);
  const el = $('cardView'); el.innerHTML = VIEWER_HTML; el.hidden = false;
  try { stopViewer = startViewer(el, q, 'holo/', closeCard); } catch (e) { closeCard(); fail('カードを表示できませんでした'); }
}
const owned = () => Object.keys(st.cards).length;
const isUp = (rec) => rec.n >= PROMOTE && (rec.k ? ['white', 'black', 'silver'].includes(rec.k) : ['white', 'black'].includes(rec.view.c));
const withUp = (rec, extra) => Object.assign({}, rec.view, isUp(rec) ? { up: 1 } : {}, extra || {});
// 今日のお題。友だちの結果はURLで受け取る（サーバーなし）
const dq = (() => { const m = /[?&]dq=(\d{8})\.([0-9a-z]+)-([0-9a-z]+)/.exec(location.search); if (!m) return null; const s = parseInt(m[2], 36); return chk(m[1] + ':' + s) === m[3] ? { day: Number(m[1]), score: s } : null; })();
const dailyUrl = () => baseUrl() + '?dq=' + st.daily.day + '.' + st.daily.best.toString(36) + '-' + chk(st.daily.day + ':' + st.daily.best);
function todayState() { const d = new Date(), k = dayKey(d); if (st.daily.day !== k) st.daily = { day: k, done: false, best: 0 }; return { goal: dailyOf(d), k }; }
function renderGoal() { const { goal } = todayState(); $('goal').innerHTML = '今日のお題：<b></b>' + (st.daily.done ? '　達成' : ''); $('goal').querySelector('b').textContent = goal.name; }
function renderDaily() {
  const { goal, k } = todayState(), el = $('daily'); el.textContent = '';
  const add = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; el.appendChild(e); return e; };
  add('small', '今日のお題（全員同じ・決めるとレア確率×3）'); add('b', goal.name);
  add('span', st.daily.done ? '達成　' + st.daily.best + '点' + (st.streak > 1 ? '　連続' + st.streak + '日' : '') : 'まだ', st.daily.done ? 'ok' : '');
  if (dq && dq.day === k) add('span', '友だちは ' + dq.score + '点' + (st.daily.done ? (st.daily.best > dq.score ? '。あなたの勝ち' : st.daily.best === dq.score ? '。引き分け' : '。あなたの負け') : '。まだ間に合う'));
  if (st.daily.done) {
    const b = add('button', 'お題の結果を友だちに送る'); b.type = 'button';
    b.addEventListener('click', () => { const text = '今日のお題「' + goal.name + '」を ' + st.daily.best + '点で達成' + (st.streak > 1 ? '（連続' + st.streak + '日）' : '') + '｜スマホフリップ #スマホフリップ';
      if (navigator.share) navigator.share({ text, url: dailyUrl() }).catch(() => {}); else window.open(xUrl(text, dailyUrl()), '_blank'); });
  }
}
function renderHome() {
  $('homeStats').innerHTML = '<div><b>' + owned() + '<small> / ' + TOTAL + '</small></b><small>カード</small></div><div><b>' + (st.best ? st.best.score : 0) + '<small>点</small></b><small>ベスト</small></div><div><b>' + st.count + '</b><small>投げた回数</small></div>';
  $('homeMsg').textContent = challenge != null && !battle ? '挑戦状が届いています：3投合計 ' + challenge + ' 点' : battle ? '対戦中：あと ' + (3 - battle.scores.length) + ' 投' : '';
  $('soundBtn').textContent = st.sound ? '音あり' : '音なし';
  renderDaily(); renderGoal();
}
function renderDex() {
  const wn = Object.fromEntries([...WHITE, ...BLACK].map(c => [c.id, c.name])), body = $('dexBody'); body.textContent = '';
  $('dexTotal').textContent = owned() + ' / ' + TOTAL;
  for (const g of DEX) {
    const h = document.createElement('h3'), grid = document.createElement('div'); grid.className = 'grid';
    h.innerHTML = g.label + '<span>' + g.ids.filter(id => st.cards[id]).length + ' / ' + g.ids.length + '</span>';
    for (const id of g.ids) {
      const has = st.cards[id], t = document.createElement('button'), art = !!NAMES[id];
      const kind = id === FINAL ? 'legend' : g.key;
      t.type = 'button'; t.className = 'tile k-' + kind + (has ? ' has' : ' none');
      if (has) {
        t.textContent = art ? NAMES[id] : wn[id];
        if (art) t.style.backgroundImage = 'url(thumbs/' + id + '.webp)';
        if (has.n > 1) { const n = document.createElement('em'); n.textContent = '×' + has.n; t.appendChild(n); }
        if (isUp(has)) { const u = document.createElement('i'); u.textContent = 'HOLO'; t.appendChild(u); }
        t.addEventListener('click', () => openCard(withUp(has)));
      } else t.textContent = id === FINAL ? (SECRETS.every(x => st.cards[x]) ? '？' : '') : HINTS[id] || (art ? '？' : wn[id]);
      if (!has && id === FINAL && !SECRETS.every(x => st.cards[x])) t.style.visibility = 'hidden';
      grid.appendChild(t);
    }
    body.append(h, grid);
  }
}
const logs = [];
function onResult(r) {
  const today = new Date().toISOString().slice(0, 10);
  if (st.day !== today) { st.day = today; st.dayCount = 0; }
  // カードを決める（白・黒は投げ方、シルバー以上は抽選、シークレットは裏の条件）
  const nowD = new Date(), firstToday = st.dayCount === 0;
  const ctx = { now: nowD, score: r.score, total: st.official + (r.official ? 1 : 0), firstToday, prev: st.last2 };
  // 今日のお題（回し方と回転数が合えば達成。その1投はレア確率×3）
  const tkey = dayKey(nowD), goal = dailyOf(nowD);
  if (st.daily.day !== tkey) st.daily = { day: tkey, done: false, best: 0 };
  if (!st.sec || st.sec.day !== tkey) st.sec = { day: tkey, got: [] };
  ctx.secGot = st.sec.got;
  const pre = rollCard(r, ctx, 2), hitGoal = r.official && kindOf(pre.trick) === goal.id;
  ctx.mul = hitGoal ? 3 : 1; ctx.goldBoost = goldBoost(st.dry || 0);
  // はじめの3投のうちに、絵のカードを必ず1枚（3投目までに出ていなければ3投目で）
  const hasArt = Object.keys(st.cards).some(id => NAMES[id]);
  const rnd = r.official && st.official === 2 && !hasArt ? 0.058 : Math.random();
  const res = rollCard(r, ctx, rnd, new Set(Object.keys(st.cards)));
  const tk = res.trick, art = !!NAMES[res.card];
  if (res.secret) st.sec.got.push(res.card);
  if (r.official) st.dry = res.color === 'gold' || res.color === 'legend' ? 0 : (st.dry || 0) + 1;
  if (hitGoal) {
    if (!st.daily.done) { const y = new Date(nowD); y.setDate(y.getDate() - 1); st.streak = st.streakDay === dayKey(y) ? (st.streak || 0) + 1 : 1; st.streakDay = tkey; }
    st.daily.done = true; st.daily.best = Math.max(st.daily.best, r.score);
  }
  const trName = tk.name + tk.marks.map(m => '・' + m).join('');
  const full = art ? NAMES[res.card] + '・' + trName : trName;
  const isNew = !st.cards[res.card];
  // 記録
  st.lastPlay = Date.now(); st.count++; st.dayCount++; st.xp += r.official ? 2 : 1; st.axis[r.dom]++;
  if (r.official) st.official++;
  if (r.purity === 'pure') st.pure++;
  if (r.cork) st.cork++;
  if (r.avgRps >= 3) st.mach++;
  if (r.hand) st.hand++;
  if (r.clean) st.pita = (st.pita || 0) + 1;
  if (r.hold != null) st.hold[r.hold]++;
  if (r.floor) { st.floor = (st.floor || 0) + 1; if (!st.bestFloor || r.totalRev > st.bestFloor) st.bestFloor = Math.round(r.totalRev * 10) / 10; }
  if (r.combo >= 2) st.comboThrows++;
  if (r.combo > st.bestCombo) st.bestCombo = r.combo;
  const hf = (x) => Math.round(x * 2) / 2, sg = (i) => (r.dir && r.dir[i] < 0 ? -1 : 1);
  const view = { c: art ? res.card : res.color, tid: tk.id, n1: art ? NAMES[res.card] : tk.name, n2: art ? trName : tk.marks.join('・'), sc: r.score,
    v: hf(r.rev[0]), l: hf(r.rev[1]), h: hf(r.rev[2]), sv: sg(0), sl: sg(1), sh: sg(2), dir: tk.name, cl: tk.marks.includes('クリーン') ? 1 : 0, st: tk.marks.includes('スティック') ? 1 : 0, rps: Math.round(r.peakRps * 10) / 10 };
  if (view.v + view.l + view.h === 0) view[['v', 'l', 'h'][r.dom]] = 0.5;
  const old = st.cards[res.card];
  if (!old || r.score >= old.view.sc) st.cards[res.card] = { n: (old ? old.n : 0) + 1, k: res.color, view }; else old.n++;
  const rec = st.cards[res.card], promoted = ['white', 'black', 'silver'].includes(res.color) && rec.n === PROMOTE;
  if (r.official) st.last2 = [{ id: tk.id, sign: r.dirSign || 1 }, ...st.last2].slice(0, 2);
  if (r.official && (!st.best || r.score > st.best.score)) st.best = { score: r.score, name: full };
  st.history.unshift({ n: full, s: r.score, t: res.color, o: r.official ? 1 : 0 }); st.history = st.history.slice(0, 20);
  save();
  // 表示
  const COLORN = { white: 'ノーマル', black: 'ブラック', silver: 'シルバー', gold: 'ゴールド', legend: 'レジェンド', secret: 'シークレット' };
  const turn = r.dom === 2 ? (r.dirSign > 0 ? '左回転' : '右回転') : '';
  const sub = (r.clean ? 'ピタ　' : '') + (r.combo >= 2 ? r.combo + 'コンボ　' : '') + (r.floor ? '置き回し ' + turn + ' ' + r.totalRev.toFixed(1) + '回転' : '');
  shareBlob = null;
  const lines = [(r.hold != null && !r.floor ? HOLDN[r.hold] + '・' : '') + AXN[r.dom] + '回転 ' + (turn ? turn + ' ' : '') + r.totalRev.toFixed(1) + '回転　最高' + r.peakRps.toFixed(1) + '回転/秒', sub.trim()].filter(Boolean);
  face.setInfo({ name: full, tierLabel: COLORN[res.color], score: r.score, dom: r.dom, turns: (r.dirSign || 1) * Math.max(r.n, r.floor ? r.totalRev : 0), lines });
  face.impact();
  $('name').textContent = full;
  $('tier').textContent = COLORN[res.color] + (res.secret ? '・シークレット' : '') + (isNew ? '　NEW' : '');
  $('score').innerHTML = r.score + '<small>点</small>';
  $('stats').textContent = (r.hold != null && !r.floor ? HOLDN[r.hold] + '・' + AXN[r.dom] + '回転　' : '') + (turn ? turn + '　' : '') + r.totalRev.toFixed(1) + '回転　最高' + r.peakRps.toFixed(1) + '回転/秒　' + (r.floor ? r.durS.toFixed(1) + '秒' : r.hand ? '手元' : '滞空' + r.airS.toFixed(2) + '秒') + (r.clean ? '　ピタ' : '') + (r.combo >= 2 ? '　コンボ' + r.combo : '');
  $('flags').textContent = (r.hand ? '参考記録（手元）' : r.floor ? '置き回し（別枠）' : '') + (r.sat ? '　センサーの計測上限に達しました' : '');
  $('xBtn').hidden = false;
  shareText = '【' + full + '】' + r.score + '点' + (r.combo >= 2 ? '（' + r.combo + 'コンボ）' : '') + '｜スマホフリップ #スマホフリップ';
  $('xBtn').href = xUrl(shareText, baseUrl());
  lastView = withUp(rec, { badge: promoted ? 'ホロ版に昇格' : isNew ? 'NEW' : '' });
  // 次に何を狙えばいいかを一言
  const mNow = Math.min(MAXMUL, diffMul(r, tk) * ctx.mul);
  const TIPS = ['同じ帯か反対側の帯で取ると、レア確率×2', '3回転以上で、レア確率×2', 'ひねりを入れると、レア確率×3', '今日のお題を決めると、その1投はレア確率×3', '同じカードを' + PROMOTE + '枚でホロ版に昇格', '低く投げても点は下がりません'];
  $('tip').textContent = !r.official ? '手元や置き回しは参考記録。カードは白と黒だけ' : hitGoal ? '今日のお題を達成。この1投はレア確率×' + mNow : mNow > 1 ? 'この1投はレア確率×' + mNow : TIPS[st.count % TIPS.length];
  renderGoal();
  $('cardBtn').hidden = false;
  // シルバー以上は、技の再生が終わったらカードを自動で開く
  if (art || promoted) setTimeout(() => { if (lastView && lastView.c === view.c) openCard(lastView); }, 1500);
  renderWho(); renderHome();
  se(art ? 'rare' : r.clean ? 'catch' : 'drop');
  const tr = { id: res.card, name: full, color: res.color };
  // ログ（調整用）
  const { samples, ...flat } = r;
  logs.unshift({ at: new Date().toISOString(), trick: tr, result: flat, samples }); logs.length = Math.min(logs.length, 10);
  $('last').textContent = '直近：軸ブレ ' + (r.off * 100).toFixed(1) + '%　キャッチのずれ ' + (r.timing.catchLagMs == null ? 'なし' : r.timing.catchLagMs + 'ms') + '　平均' + r.avgRps.toFixed(1) + '回転/秒';
  // 対戦
  if (battle && r.official) {
    battle.scores.push(r.score);
    if (battle.scores.length >= 3) endBattle();
  }
  renderBattle();
}

function endBattle() {
  const total = battle.scores.reduce((a, b) => a + b, 0), target = battle.target, url = baseUrl() + '?vs=' + vsCode(total);
  let title = '3投の合計', text = 'スマホフリップ3投で' + total + '点。受けて立つ？ #スマホフリップ', xLabel = 'Xに投稿して対戦を申し込む';
  if (target != null) {
    const res = total > target ? '勝ち' : total < target ? '負け' : '引き分け';
    title = res; xLabel = '結果をXに投稿';
    text = 'スマホフリップ対戦 ' + total + ' 対 ' + target + ' で' + res + '。次はだれ？ #スマホフリップ';
  }
  $('beTitle').textContent = title; $('beTotal').textContent = total + ' 点';
  $('beDetail').textContent = battle.scores.join(' ＋ ') + (target != null ? '　／　相手 ' + target + ' 点' : '');
  $('beX').textContent = xLabel; $('beX').href = xUrl(text, url);
  $('beCopy').dataset.url = url; $('beCopy').textContent = '対戦URLをコピー';
  $('battleEnd').hidden = false; battle = null;
}

// ---- 計測
const session = new Session(cfg, { onState, onResult });
const padEl = []; document.querySelectorAll('.pad').forEach(el => { padEl[Number(el.dataset.pad)] = el; });
function padAt(x, y) {
  // 上・下・左・右の2割ずつ。番号は 1=上 3=右 5=下 7=左（反対側は +4）
  const w = innerWidth, h = innerHeight;
  if (y <= h * 0.2) return 1; if (y >= h * 0.8) return 5; if (x >= w * 0.8) return 3; if (x <= w * 0.2) return 7;
  return null;
}
const touchPad = new Map();
let motionOn = false, events = 0, lastRaw = 0;
const overlayOpen = () => !$('home').hidden || !$('dex').hidden || !$('cardView').hidden || !$('intro').hidden || !$('battleEnd').hidden || !$('debug').hidden;

document.addEventListener('touchstart', e => {
  if (overlayOpen()) return;
  let hit = false;
  for (const tc of e.changedTouches) {
    const p = padAt(tc.clientX, tc.clientY);
    if (p == null) continue; hit = true;
    if (motionOn) { touchPad.set(tc.identifier, p); session.touchDown(now(), p); }
  }
  // センサー許可前はタップを通す（許可ダイアログを出すため）。許可後は指マークと計測中のタッチを全部こちらで受ける
  if (motionOn && (hit || session.state !== 'idle')) e.preventDefault();
  // 画面の左右の端から指が入ると、Safariが「戻る」スワイプとして別ページへ飛ぶ。遊び中は端の操作を止める
  else for (const tc of e.changedTouches) if (tc.clientX < 28 || tc.clientX > innerWidth - 28) { e.preventDefault(); break; }
}, { passive: false });
function end(e) {
  for (const tc of e.changedTouches) {
    const p = touchPad.get(tc.identifier);
    if (p != null) { touchPad.delete(tc.identifier); session.touchUp(now(), p); }
    else if (!motionOn && !overlayOpen() && padAt(tc.clientX, tc.clientY) != null) enableMotion();
  }
}
document.addEventListener('touchend', end, { passive: false });
document.addEventListener('touchcancel', end, { passive: false });
document.addEventListener('touchmove', e => { if (!overlayOpen()) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => e.preventDefault());
// それでも「戻る」が起きたら、ページは離れずにホームへ戻す（履歴に1段だけ足場を置く）
history.pushState({ flip: 1 }, '');
addEventListener('popstate', () => {
  history.pushState({ flip: 1 }, '');
  for (const id of ['intro', 'dex', 'battleEnd', 'debug']) $(id).hidden = true;
  closeCard(); renderHome(); $('home').hidden = false;
});

function onMotion(e) {
  const rr = e.rotationRate, ag = e.accelerationIncludingGravity;
  if (!rr || rr.alpha == null) return;
  events++;
  const [rx, ry, rz] = st.axisMap === 'xyz' ? [rr.alpha, rr.beta, rr.gamma] : [rr.beta, rr.gamma, rr.alpha];
  const amag = ag && ag.x != null ? Math.hypot(ag.x, ag.y, ag.z) : null;
  const t = now();
  const flat = amag != null && Math.abs(ag.z) > 8.5 && amag < 11.5;   // 平らに置かれている
  let hold = null;
  if (ag && ag.x != null) { const ax = Math.abs(ag.x), ay = Math.abs(ag.y), az = Math.abs(ag.z); hold = az > ax && az > ay ? 2 : ay >= ax ? 0 : 1; }
  session.motion(t, rx, ry, rz, amag, flat, hold);
  if (!$('debug').hidden && t - lastRaw > 200) {
    lastRaw = t;
    $('raw').textContent = '回転速度 横軸 ' + rx.toFixed(0) + ' / 縦軸 ' + ry.toFixed(0) + ' / 画面軸 ' + rz.toFixed(0) + ' 度/秒\n加速度 ' + (amag == null ? '取得なし' : amag.toFixed(1) + ' m/s²') + '　受信 ' + events + ' 件　状態 ' + session.state;
  }
}
function fail(msg) { $('state').textContent = msg; $('state').classList.add('err'); }
async function enableMotion() {
  if (motionOn) return;
  if (typeof DeviceMotionEvent === 'undefined') return fail('この端末はモーションセンサーに対応していません');
  if (!window.isSecureContext) return fail('https のページで開いてください');
  try {
    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      // 動きと向きの許可は同じ操作の中でまとめて求める（カードの傾きに向きのセンサーも使う）
      const pm = DeviceMotionEvent.requestPermission();
      const po = (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') ? DeviceOrientationEvent.requestPermission().catch(() => 'denied') : null;
      const res = await pm; if (po) await po;
      if (res !== 'granted') return fail('センサーが許可されませんでした。開き直して「許可」を選んでください');
    }
  } catch (err) { return fail('帯を1回タップしてセンサーを許可してください'); }
  window.addEventListener('devicemotion', onMotion);
  motionOn = true; $('state').classList.remove('err'); $('state').textContent = STATE_TEXT.idle;
  setTimeout(() => { if (!events) { motionOn = false; fail('センサーの値が届きません。Safariで開き直してください'); } }, 2500);
  wake();
}
let wakeLock = null;
async function wake() { try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && motionOn) wake(); });

// ---- ボタン
$('introBtn').addEventListener('click', () => { st.intro = true; save(); $('intro').hidden = true; });
$('playBtn').addEventListener('click', () => { $('home').hidden = true; enableMotion(); if (!st.intro) $('intro').hidden = false; });
$('howBtn').addEventListener('click', () => { $('intro').hidden = false; });
$('homeBtn').addEventListener('click', () => { renderHome(); $('home').hidden = false; });
for (const id of ['dexBtn', 'dexBtn2']) $(id).addEventListener('click', () => { renderDex(); $('dex').hidden = false; });
$('dexClose').addEventListener('click', () => { $('dex').hidden = true; });
$('cardBtn').addEventListener('click', () => { if (lastView) openCard(lastView); });
$('vsBtn').addEventListener('click', () => { battle = { target: null, scores: [] }; renderBattle(); $('home').hidden = true; enableMotion(); });
$('acceptBtn').addEventListener('click', () => { battle = { target: challenge, scores: [] }; renderBattle(); $('home').hidden = true; enableMotion(); });
$('soundBtn').addEventListener('click', () => { st.sound = !st.sound; save(); $('soundBtn').textContent = st.sound ? '音あり' : '音なし'; });
$('beClose').addEventListener('click', () => { $('battleEnd').hidden = true; renderBattle(); });
async function copy(btn, text, done) {
  try { await navigator.clipboard.writeText(text); btn.textContent = done; }
  catch (e) { btn.textContent = 'コピーできませんでした'; }
}
$('beCopy').addEventListener('click', () => copy($('beCopy'), $('beCopy').dataset.url, 'コピーしました'));
$('debugBtn').addEventListener('click', () => { $('debug').hidden = false; });
$('debugClose').addEventListener('click', () => { $('debug').hidden = true; });
$('logBtn').addEventListener('click', () => copy($('logBtn'), JSON.stringify({ ua: navigator.userAgent, axisMap: st.axisMap, cfg, logs }), 'コピーしました（' + logs.length + '投）'));
$('axisMap').value = st.axisMap;
$('axisMap').addEventListener('change', () => { st.axisMap = $('axisMap').value; save(); });
for (const k of ['startRate', 'catchAfterMs', 'pureMax', 'cleanMax']) {
  const el = $('c_' + k); el.value = cfg[k];
  el.addEventListener('change', () => { const v = Number(el.value); if (v > 0) { cfg[k] = v; st.cfg[k] = v; save(); } });
}
$('demoBtn').addEventListener('click', () => { // 0.44秒の滞空で縦2回転＋クリーンキャッチの見本
  const s = new Session(cfg, { onResult });
  let t = 0; const step = (ms, r) => { for (let i = 0; i < ms / 10; i++) { s.motion(t, r[0], r[1], r[2], 9.8); t += 10; } };
  s.touchDown(t, 4); step(400, [0, 0, 0]); step(60, [1440, 40, 20]); s.touchUp(t, 4); step(440, [1440, 40, 20]); s.touchDown(t, 4); step(500, [0, 0, 0]);
  $('debug').hidden = true;
});

// ---- ホームの絵：3層の奥行き。傾けると手前ほど大きく動き、何もしなくても主役はふわふわ浮く
const hl = { scene: $('hScene'), bg: $('hBg'), mid: $('hMid'), fg: $('hFg') }, ht = { x: 0, y: 0, tx: 0, ty: 0, at: 0, b0: null, g0: null };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
function homeTilt(gx, gy) {   // 角度（度）。持ち方を基準に、ゆっくり中心を合わせ直す
  if (ht.b0 == null) { ht.b0 = gy; ht.g0 = gx; }
  ht.b0 += (gy - ht.b0) * .01; ht.g0 += (gx - ht.g0) * .01;
  ht.tx = Math.max(-1, Math.min(1, (gx - ht.g0) / 18)); ht.ty = Math.max(-1, Math.min(1, (gy - ht.b0) / 18)); ht.at = performance.now();
}
let oriSeen = 0;
addEventListener('deviceorientation', e => { if (e.beta == null) return; oriSeen = performance.now(); homeTilt(e.gamma, e.beta); });
addEventListener('devicemotion', e => {
  if (performance.now() - oriSeen < 1000) return;
  const g = e.accelerationIncludingGravity; if (!g || g.x == null) return;
  const k = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function' ? 1 : -1, cl = v => Math.max(-1, Math.min(1, v));
  homeTilt(Math.asin(cl(k * g.x / 9.81)) * 57.3, Math.asin(cl(-k * g.y / 9.81)) * 57.3);
});
// iPhoneはセンサーの許可が要る。ホームのどこかに触れたら、その場で許可を求める（ボタン以外）
let askedHome = false;
async function askSensors() {
  if (askedHome) return; askedHome = true;
  try {
    const pm = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function' ? DeviceMotionEvent.requestPermission() : null;
    const po = typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function' ? DeviceOrientationEvent.requestPermission() : null;
    await Promise.all([pm, po].filter(Boolean).map(p => p.catch(() => 'denied')));
  } catch (e) {}
  $('tiltHint').textContent = '';
}
$('home').addEventListener('pointerdown', e => { if (!e.target.closest('button')) askSensors(); });
if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') $('tiltHint').textContent = '画面に触れると、傾きで奥行きが動きます';
// ブラウザのままだと指がはみ出したときに画面が飛ぶ。ホーム画面に追加すれば、アドレス欄も戻るスワイプも無い全画面になる
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
if (!standalone) $('pwaHint').innerHTML = /iPhone|iPad|iPod/.test(navigator.userAgent)
  ? '<b>おすすめ：</b>共有ボタン →「ホーム画面に追加」で、アプリのように全画面で遊べます（指がはみ出しても飛びません）'
  : '<b>おすすめ：</b>メニュー →「ホーム画面に追加」で、アプリのように全画面で遊べます';
(function homeLoop(t) {
  requestAnimationFrame(homeLoop);
  if ($('home').hidden) return;
  const live = t - ht.at < 1500;
  if (!live) { ht.tx = reduce ? 0 : Math.sin(t / 2600) * .55; ht.ty = reduce ? 0 : Math.cos(t / 3400) * .35; }
  ht.x += (ht.tx - ht.x) * .1; ht.y += (ht.ty - ht.y) * .1;
  const k = reduce ? .5 : 1, x = ht.x * k, y = ht.y * k, sm = innerHeight < 740 ? .62 : .74;
  const bob = reduce ? 0 : Math.sin(t / 1300) * 9, spin = reduce ? 0 : Math.sin(t / 2100) * 3, drift = reduce ? 0 : Math.sin(t / 4200) * 18;
  hl.scene.style.transform = 'rotateY(' + (x * 6) + 'deg) rotateX(' + (-y * 5) + 'deg)';
  hl.bg.style.transform = 'translate3d(' + (-x * 18) + 'px,' + (-y * 14) + 'px,-60px) scale(1.07)';
  hl.mid.style.transform = 'translate3d(' + (x * 34) + 'px,' + (y * 26 + bob - innerHeight * .03) + 'px,40px) rotate(' + (x * 4 + spin) + 'deg) scale(' + sm + ')';
  hl.fg.style.transform = 'translate3d(' + (x * 70 + drift * .4) + 'px,' + (y * 55 + drift) + 'px,90px)';
})(0);

// ---- 起動
$('soundBtn').textContent = st.sound ? '音あり' : '音なし';
renderWho(); renderBattle(); renderHome(); face.reset();
$('acceptBtn').hidden = !(challenge != null);
