import { Session, CFG, partner } from './core.js';
import { nameTrick, titleOf, levelOf, TIER_LABEL } from './tricks.js';
import { Face } from './face.js';

const PUBLIC_URL = '';            // 公開ドメインが決まったらここに入れる（空なら今開いているURL）
const SE_FILES = {};              // 効果音は後から。例：{ ready:'se/ready.mp3', release:'se/release.mp3', catch:'se/catch.mp3', drop:'se/drop.mp3', rare:'se/rare.mp3' }
const KEY = 'sumahoflip.v1';
const $ = id => document.getElementById(id);
const now = () => performance.now();
const sessionStart = Date.now();
const baseUrl = () => PUBLIC_URL || (location.origin + location.pathname);

// ---- 保存データ（端末内。個人の記録数値と技名だけ）
const fresh = () => ({ v: 1, xp: 0, count: 0, official: 0, best: null, bestCombo: 0, comboThrows: 0, axis: [0, 0, 0],
  pure: 0, cork: 0, mach: 0, hand: 0, drops: 0, pita: 0, floor: 0, bestFloor: null, hold: [0, 0, 0], lastPlay: 0, collected: {}, history: [], sound: true, intro: false, day: '', dayCount: 0, axisMap: 'xyz', cfg: {} });
let st = fresh();
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) st = Object.assign(fresh(), s); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };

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
const STATE_TEXT = { idle: '指マークに親指を置く', arming: 'そのまま', ready: 'レディ　投げて離す', flight: '', settle: '' };
function onState(state, info) {
  document.body.classList.toggle('flying', state === 'flight' || state === 'settle');
  document.querySelectorAll('.pad').forEach(p => p.classList.remove('on', 'target'));
  if (info.pad != null && state !== 'idle') {
    padEl[info.pad].classList.add('on');
    if (state === 'flight') { padEl[info.pad].classList.add('target'); padEl[partner(info.pad)].classList.add('target'); }
  }
  $('state').classList.remove('err');
  $('state').textContent = STATE_TEXT[state] + (state === 'ready' && info.next != null ? '（次は' + AXN[info.nextDom] + info.next + '回転でコンボ' + (info.combo + 1) + '）' : '');
  if (state === 'flight') { face.reset('glance'); for (const id of ['name', 'tier', 'score', 'stats', 'flags']) $(id).textContent = ''; $('xBtn').hidden = true; }
  else if ((state === 'arming' || state === 'ready') && Date.now() - lastResultAt > 2500) face.reset('glance');
  else if (state === 'idle' && Date.now() - lastResultAt > 2500) face.reset(restExpr());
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

// ---- キャラの機嫌：目回り度（回すほど上がり、時間で下がる）と、放置時間
let dizzy = 0, dizzyAt = Date.now(), lastResultAt = 0;
function dizzyNow() { const n = Date.now(); dizzy = Math.max(0, dizzy - (n - dizzyAt) / 4000); dizzyAt = n; return dizzy; }
function restExpr() { const h = st.lastPlay ? (Date.now() - st.lastPlay) / 3600000 : 0; return h >= 24 ? 'teary' : h >= 3 ? 'sulk' : 'idle'; }
function exprFor(r, tier) {
  if (tier !== 'normal') return 'shock';
  if (dizzyNow() >= 12 || (r.floor && r.totalRev >= 10)) return 'dizzy';
  if (r.clean || r.combo >= 3) return 'praise';
  return 'angry';
}

const logs = [];
function onResult(r) {
  const today = new Date().toISOString().slice(0, 10);
  if (st.day !== today) { st.day = today; st.dayCount = 0; }
  const box = { hour: new Date().getHours(), sessionMin: Math.floor((Date.now() - sessionStart) / 60000), count: st.count, dayCount: st.dayCount, pad: r.padStart + '/' + r.hold, ms: Math.round(now() * 1000) + Date.now() };
  const tr = nameTrick(r, box);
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
  st.collected[tr.id] = (st.collected[tr.id] || 0) + 1;
  if (r.official && (!st.best || r.score > st.best.score)) st.best = { score: r.score, name: tr.name };
  st.history.unshift({ n: tr.name, s: r.score, t: tr.tier, o: r.official ? 1 : 0 }); st.history = st.history.slice(0, 20);
  save();
  // 表示
  const turn = r.dom === 2 ? (r.dirSign > 0 ? '左回転' : '右回転') : '';
  const sub = (r.clean ? 'ピタ　' : '') + (r.combo >= 2 ? r.combo + 'コンボ　' : '') + (r.floor ? '置き回し ' + turn + ' ' + r.totalRev.toFixed(1) + '回転' : '');
  shareBlob = null;
  face.setInfo({ name: tr.name, tierLabel: TIER_LABEL[tr.tier], score: r.score, sub: sub.trim() });
  dizzyNow(); dizzy += r.totalRev; lastResultAt = Date.now();
  face.impact(r.dir, exprFor(r, tr.tier));
  $('name').textContent = tr.name;
  $('tier').textContent = TIER_LABEL[tr.tier] + (tr.tier !== 'normal' ? '　' + tr.base : '');
  $('score').textContent = r.score;
  $('stats').textContent = (r.hold != null && !r.floor ? HOLDN[r.hold] + '・' + AXN[r.dom] + '回転　' : '') + (turn ? turn + '　' : '') + r.totalRev.toFixed(1) + '回転　最高' + r.peakRps.toFixed(1) + '回転/秒　' + (r.floor ? r.durS.toFixed(1) + '秒' : r.hand ? '手元' : '滞空' + r.airS.toFixed(2) + '秒') + (r.clean ? '　ピタ' : '') + (r.combo >= 2 ? '　コンボ' + r.combo : '');
  $('flags').textContent = (r.hand ? '参考記録（手元）' : r.floor ? '置き回し（別枠）' : '') + (r.sat ? '　センサーの計測上限に達しました' : '');
  $('xBtn').hidden = false;
  shareText = '【' + tr.name + '】' + r.score + '点' + (r.combo >= 2 ? '（' + r.combo + 'コンボ）' : '') + '｜スマホフリップ #スマホフリップ';
  $('xBtn').href = xUrl(shareText, baseUrl());
  renderWho();
  se(tr.tier !== 'normal' ? 'rare' : r.clean ? 'catch' : 'drop');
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
const padEl = [...document.querySelectorAll('.pad')].sort((a, b) => a.dataset.pad - b.dataset.pad);
function padAt(x, y) {
  for (const el of padEl) { const r = el.getBoundingClientRect(); if (x >= r.left - 14 && x <= r.right + 14 && y >= r.top - 14 && y <= r.bottom + 14) return Number(el.dataset.pad); }
  return null;
}
const touchPad = new Map();
let motionOn = false, events = 0, lastRaw = 0;
const overlayOpen = () => !$('intro').hidden || !$('battleEnd').hidden || !$('debug').hidden;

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
      const res = await DeviceMotionEvent.requestPermission();
      if (res !== 'granted') return fail('センサーが許可されませんでした。開き直して「許可」を選んでください');
    }
  } catch (err) { return fail('指マークを1回タップしてセンサーを許可してください'); }
  window.addEventListener('devicemotion', onMotion);
  motionOn = true; $('state').classList.remove('err'); $('state').textContent = STATE_TEXT.idle;
  setTimeout(() => { if (!events) { motionOn = false; fail('センサーの値が届きません。Safariで開き直してください'); } }, 2500);
  wake();
}
let wakeLock = null;
async function wake() { try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && motionOn) wake(); });

// ---- ボタン
$('introBtn').addEventListener('click', () => { st.intro = true; save(); $('intro').hidden = true; enableMotion(); });
$('vsBtn').addEventListener('click', () => { battle = { target: null, scores: [] }; renderBattle(); });
$('acceptBtn').addEventListener('click', () => { battle = { target: challenge, scores: [] }; renderBattle(); });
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

// ---- 起動
$('soundBtn').textContent = st.sound ? '音あり' : '音なし';
renderWho(); renderBattle(); face.reset(restExpr());
if (!st.intro) $('intro').hidden = false;
else $('state').textContent = '指マークを1回タップ（センサーの許可）';
