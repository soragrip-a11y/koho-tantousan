// カードの決め方。投げの判定値（core.js の evaluate の結果）から、技名・色・出るカードを決める。
// 白45枚・黒11枚は投げ方だけで決まる。シルバー以上は抽選、シークレットは裏の条件で確定。

const DEG = [180, 360, 540, 720, 900, 1080, 1260, 1440];
const TIMES = [[0.5, 'ハーフ'], [1, ''], [2, 'ダブル'], [3, 'トリプル'], [4, 'クワッド']];
const AX = ['v', 'l', 'h'];                 // 0=縦回転 1=横回転 2=水平回転
const half = (x) => Math.max(0.5, Math.round(x * 2) / 2);
// 向きの符号と呼び名の対応は実機で確かめて、合わなければここだけ入れ替える
const DIRNAME = { v: ['フロント', 'バック'], l: ['キック', 'ヒール'], h: ['フロントサイド', 'バックサイド'] };
const dn = (ax, sign) => DIRNAME[ax][sign >= 0 ? 0 : 1];

// 絵付きカード。fam は回し方（v 縦 / l 横 / h 水平 / tw ひねり）、d は難しさ
export const CARDS = [
  ['whirlwind', 'silver', 'h', 1.5], ['dolphin', 'silver', 'l', 2.2], ['tumbleweed', 'silver', 'l', 1.1],
  ['pillbug', 'silver', 'l', 2.2], ['gurugurubat', 'silver', 'v', 1.3], ['negaeri', 'silver', 'l', 1.1],
  ['typhoon', 'super', 'h', 3.0], ['wheelspider', 'super', 'l', 3.3], ['tornado', 'super', 'h', 3.5],
  ['jupiter', 'super', 'v', 3.9], ['falcon', 'super', 'v', 3.9], ['maelstrom', 'super', 'tw', 4.3],
  ['griffon', 'ultra', 'tw', 4.8], ['magnetar', 'ultra', 'v', 5.2], ['galaxy', 'ultra', 'h', 5.5],
  ['flagella', 'ultra', 'l', 5.9], ['atpsynthase', 'ultra', 'tw', 6.1],
  ['tailchase', 'legend', 'h', 6.5], ['hamster', 'legend', 'v', 6.7], ['earth', 'legend', 'v', 7.7], ['pulsar', 'legend', 'tw', 8.7],
].map(([id, tier, fam, d]) => ({ id, tier, fam, d }));
export const SECRETS = ['nobody', 'kaitenzushi', 'whirlpool', 'cyclone', 'grandma', 'spiral', 'kaitentobira', 'sentakuki', 'bucho', 'mapleseed'];
export const FINAL = 'gyroscope';
export const COLOR = { silver: 'silver', super: 'gold', ultra: 'gold', legend: 'legend' };
export const RATE = { silver: 0.10, super: 0.01, ultra: 0.001, legend: 0.0001 };

// 投げ → 白か黒のカード（技名）。印（スイッチ・スティック・クリーン）はカードを分けずに付ける
export function trickOf(r) {
  const marks = [];
  if (r.hold === 'landscape' || r.hold === 1) marks.push('スイッチ');
  if (r.purity === 'pure' || r.purity === 'clean') marks.push('クリーン');
  if (r.clean) marks.push('スティック');
  const ax = AX[r.dom], sign = r.dirSign || 1, n = half(r.rev[r.dom]);
  const out = (id, name, color, fam) => ({ id, name, color, fam, marks });

  if (r.floor) {
    const deg = [360, 720, 1080, 1440][Math.min(3, Math.max(0, Math.floor(r.rev[r.dom]) - 1))];
    return out('ground-' + (sign >= 0 ? 'fs' : 'bs') + '-' + deg, 'グラウンドスピン・' + dn('h', sign) + deg + (deg === 1440 ? '以上' : ''), 'black', 'h');
  }
  if (r.hand) return out('hand-' + ax, 'ハンド・' + ['縦回転', '横回転', '水平回転'][r.dom], 'black', ax);
  if (r.chaos) return out('mctwist', 'マックツイスト', 'white', 'tw');

  // 2軸：2つ目の軸が半回転以上
  const order = [0, 1, 2].sort((a, b) => r.rev[b] - r.rev[a]), s2 = order[1];
  if (r.rev[s2] >= 0.5) {
    const has = (i) => r.rev[i] >= 0.5, sg = (i) => Math.sign(r.dir ? r.dir[i] : 1) || 1;
    if (has(0) && has(2)) {
      const v = r.rev[0], front = sg(0) >= 0, fs = sg(2) >= 0;
      if (v >= 2) return out('doublecork', 'ダブルコーク', 'white', 'tw');
      if (!front) return out('rodeo', 'ロデオ', 'white', 'tw');
      return fs ? out('cork', 'コーク', 'white', 'tw') : out('misty', 'ミスティ', 'white', 'tw');
    }
    if (has(1) && has(2)) {
      const kick = sg(1) >= 0, fs = sg(2) >= 0;
      if (kick && fs) return out('hardflip', 'ハードフリップ', 'white', 'tw');
      if (kick) return r.rev[2] >= 1 ? out('360flip', '360フリップ', 'white', 'tw') : out('varial', 'バリアル', 'white', 'tw');
      return fs ? out('varial', 'バリアル', 'white', 'tw') : out('inwardheel', 'インワードヒール', 'white', 'tw');
    }
  }
  // 1軸
  if (ax === 'h') {
    const deg = DEG[Math.min(DEG.length - 1, Math.round(n * 2) - 1)];
    return out((sign >= 0 ? 'fs' : 'bs') + '-' + deg, dn('h', sign) + deg, 'white', 'h');
  }
  const t = TIMES.reduce((best, c) => Math.abs(c[0] - Math.min(n, 4)) < Math.abs(best[0] - Math.min(n, 4)) ? c : best);
  const base = ax === 'l' ? dn('l', sign) + 'フリップ' : dn('v', sign) + 'フリップ';
  return out((ax === 'l' ? (sign >= 0 ? 'kick' : 'heel') : (sign >= 0 ? 'front' : 'back')) + '-' + t[0], t[1] + base, 'white', ax);
}

// 難しい投げほど、シルバー以上が出やすい
export function diffMul(r, trick) {
  if (trick.id === 'mctwist') return 5;
  const n = half(r.rev[r.dom]);
  if (n >= 4 || trick.fam === 'tw' || (r.dom === 0 && (r.purity === 'pure' || r.purity === 'clean'))) return 3;
  if (n >= 3 || r.clean) return 2;
  return 1;
}

// ---- 日付と時刻の条件（端末の時計だけで決める）
const SYN = 29.530588853, NEW0 = Date.UTC(2000, 0, 6, 18, 14);
export const moonAge = (d) => { const a = ((d.getTime() - NEW0) / 86400000) % SYN; return a < 0 ? a + SYN : a; };
export function isSeasonDay(d) {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate(), a = y - 1980, b = y - 1900;
  const mar = Math.floor(20.8431 + 0.242194 * a - Math.floor(a / 4)), sep = Math.floor(23.2488 + 0.242194 * a - Math.floor(a / 4));
  const jun = Math.floor(22.2747 + 0.24162603 * b - Math.floor(b / 4)), dec = Math.floor(22.6587 + 0.24274049 * b - Math.floor(b / 4));
  return (m === 3 && day === mar) || (m === 6 && day === jun) || (m === 9 && day === sep) || (m === 12 && day === dec);
}
export function handsOverlap(d) {
  const m = (d.getHours() % 12) * 60 + d.getMinutes();
  for (let k = 0; k < 11; k++) if (Math.floor(k * 720 / 11) === m) return true;
  return false;
}

// シークレットの条件。ctx: { now, score, total(この投げを含む通算), firstToday, prev:[直前, その前] の { id, sign } }
export function secretOf(r, trick, ctx) {
  if (!r.official) return null;
  const d = ctx.now, h = d.getHours(), p = ctx.prev || [], x = r.rev[r.dom], s = r.dirSign || 1;
  const hit = [
    ['grandma', d.getMonth() === 0 && d.getDate() === 1 && h >= 5 && h < 12 && ctx.firstToday],
    ['bucho', ctx.total > 0 && ctx.total % 1000 === 0],
    ['sentakuki', ctx.score % 1000 === 777],
    ['nobody', h === 2 && d.getMinutes() < 30],
    ['cyclone', Math.abs(moonAge(d) - SYN / 2) <= 1 && (h >= 18 || h < 5)],
    ['mapleseed', isSeasonDay(d)],
    ['kaitentobira', handsOverlap(d)],
    ['spiral', x >= 0.99 && Math.abs(x - Math.round(x)) <= 0.02],
    ['kaitenzushi', p.length >= 2 && p[0].id === trick.id && p[1].id === trick.id],
    ['whirlpool', p.length >= 2 && p[0].sign === -s && p[1].sign === s],
  ];
  // 同じシークレットは1日1枚まで（条件が続くあいだ毎投出てしまうのを防ぐ）
  const got = ctx.secGot || [];
  for (const [id, ok] of hit) if (ok && !got.includes(id)) return id;
  return null;
}

// 1投で出るカードを決める。rnd は 0〜1 の乱数、owned は持っているカードの id の集合
export function rollCard(r, ctx, rnd, owned = new Set()) {
  const trick = trickOf(r);
  const base = { card: trick.id, color: trick.color, trick };
  if (!r.official) return base;
  if (SECRETS.every(id => owned.has(id)) && !owned.has(FINAL)) return { card: FINAL, color: 'secret', trick };
  const sec = secretOf(r, trick, ctx);
  if (sec) return { card: sec, color: 'silver', secret: true, trick };
  // ctx.mul：今日のお題などの上乗せ。ctx.goldBoost：ゴールドが長く出ていないときの救済（激レアだけ）
  const m = Math.min(MAXMUL, diffMul(r, trick) * (ctx.mul || 1));   // 上乗せは合計6倍まで
  let acc = 0, tier = null;
  for (const t of ['legend', 'ultra', 'super', 'silver']) { acc += Math.min(RATE[t] * m * (t === 'super' ? (ctx.goldBoost || 1) : 1), 0.5); if (rnd < acc) { tier = t; break; } }
  if (!tier) return base;
  const pool = CARDS.filter(c => c.tier === tier), fam = pool.filter(c => c.fam === trick.fam);
  const from = fam.length ? fam : pool, pick = from[Math.floor(((rnd * 9973) % 1) * from.length)];
  return { card: pick.id, color: COLOR[tier], tier, trick };
}

// ---- 今日のお題：全員同じ。日付だけで決まる。向きは問わない（回し方と回転数だけ）
export const DAILY = [['v-1', '縦回転を1回転'], ['h-360', '水平回転を360'], ['l-1', '横回転を1回転'], ['v-2', '縦回転を2回転'], ['h-540', '水平回転を540'],
  ['l-2', '横回転を2回転'], ['tw', 'ひねり技（コークやバリアル）'], ['h-720', '水平回転を720'], ['v-0.5', '縦回転を半回転'], ['l-0.5', '横回転を半回転']];
export const dayKey = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
export function dailyOf(d) { const n = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5), [id, name] = DAILY[n % DAILY.length]; return { id, name }; }
export function kindOf(trick) {
  if (trick.color === 'black') return 'x';
  if (trick.fam === 'tw') return 'tw';
  const h = /^(fs|bs)-(\d+)$/.exec(trick.id); if (h) return 'h-' + h[2];
  const k = /^(front|back|kick|heel)-([\d.]+)$/.exec(trick.id);
  return k ? (k[1] === 'front' || k[1] === 'back' ? 'v-' : 'l-') + k[2] : 'x';
}
// ゴールドが30投出ていなければ、激レアの確率を1投ごとに1割ずつ上げる（最大5倍）。レジェンドには効かない
export const goldBoost = (dry) => Math.min(5, 1 + Math.max(0, dry - 30) * 0.1);
// 同じカードを5枚でホロ版に昇格（白・黒・シルバー）
export const PROMOTE = 5;
export const MAXMUL = 6;

// 冠の名前（カードの表に出る）
export const NAMES = { whirlwind: 'ワールウィンド', dolphin: 'ドルフィン', tumbleweed: 'タンブルウィード', pillbug: 'ピルバグ', gurugurubat: 'グルグルバット', negaeri: 'ネガエリ',
  typhoon: 'タイフーン', wheelspider: 'ホイールスパイダー', tornado: 'トルネード', jupiter: 'ジュピター', falcon: 'ファルコン', maelstrom: 'メイルストロム',
  griffon: 'グリフォン', magnetar: 'マグネター', galaxy: 'ギャラクシー', flagella: 'フラジェラ', atpsynthase: 'ATPシンターゼ',
  tailchase: 'テイルチェイス', hamster: 'ハムスター', earth: 'ジ・アース', pulsar: 'パルサー',
  nobody: 'ノーバディ', kaitenzushi: 'カイテンズシ', whirlpool: 'ワールプール', cyclone: 'サイクロン', grandma: 'グランマ', spiral: 'スパイラル',
  kaitentobira: 'カイテントビラ', sentakuki: 'センタクキ', bucho: 'ブチョウ', mapleseed: 'メープルシード', gyroscope: 'ジャイロスコープ' };
// 図鑑に出すヒント（条件そのものは書かない）
export const HINTS = { nobody: '草木も眠るころに', kaitenzushi: '同じ皿が、また来る', whirlpool: '行って、戻って、また行く', cyclone: '月が見ている夜に',
  grandma: '一年のはじまりに', spiral: 'ぴったり、きっちり', kaitentobira: '針と針が出会うとき', sentakuki: '数字がそろうと', bucho: '節目の一投', mapleseed: '季節の変わり目に',
  gyroscope: '？？？' };
// 図鑑の並び：白45・黒11・シルバー17・ゴールド11・レジェンド4
const each = (a, f) => a.flatMap(f);
export const WHITE = [
  ...each(['fs', 'bs'], d => DEG.map(g => [d + '-' + g, (d === 'fs' ? 'フロントサイド' : 'バックサイド') + g])),
  ...each([['kick', 'キックフリップ'], ['heel', 'ヒールフリップ'], ['front', 'フロントフリップ'], ['back', 'バックフリップ']], ([k, n]) => TIMES.map(([t, p]) => [k + '-' + t, p + n])),
  ['varial', 'バリアル'], ['360flip', '360フリップ'], ['hardflip', 'ハードフリップ'], ['inwardheel', 'インワードヒール'],
  ['cork', 'コーク'], ['doublecork', 'ダブルコーク'], ['rodeo', 'ロデオ'], ['misty', 'ミスティ'], ['mctwist', 'マックツイスト'],
].map(([id, name]) => ({ id, name }));
export const BLACK = [
  ...each(['fs', 'bs'], d => [360, 720, 1080, 1440].map(g => ['ground-' + d + '-' + g, 'グラウンドスピン・' + (d === 'fs' ? 'フロントサイド' : 'バックサイド') + g + (g === 1440 ? '以上' : '')])),
  ['hand-v', 'ハンド・縦回転'], ['hand-l', 'ハンド・横回転'], ['hand-h', 'ハンド・水平回転'],
].map(([id, name]) => ({ id, name }));
export const DEX = [
  { key: 'legend', label: 'レジェンド', ids: CARDS.filter(c => c.tier === 'legend').map(c => c.id) },
  { key: 'gold', label: 'ゴールド', ids: CARDS.filter(c => c.tier === 'super' || c.tier === 'ultra').map(c => c.id) },
  { key: 'silver', label: 'シルバー', ids: [...CARDS.filter(c => c.tier === 'silver').map(c => c.id), ...SECRETS, FINAL] },
  { key: 'white', label: 'ノーマル', ids: WHITE.map(c => c.id) },
  { key: 'black', label: 'ブラック', ids: BLACK.map(c => c.id) },
];
export const TOTAL = DEX.reduce((a, g) => a + g.ids.length, 0);
