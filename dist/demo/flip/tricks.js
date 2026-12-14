// 技名 100 種・レア度・審査員・称号
const AX = ['フリップ', 'ロール', 'スピン']; // 縦回転 / 横転 / 水平回転
const DEG = ['ハーフ', '360', '540', '720', '900', '1080', '1260', 'ギガ']; // 0.5〜4回転以上
const CORK = ['コーク', 'ダブルコーク', 'トリプルコーク', 'ギガコーク'];

// ノーマル 50：回転の種類だけで決まる
export const NORMAL = [];
for (const a of AX) for (const d of DEG) NORMAL.push(d + a);                 // 24
for (const a of AX) for (const k of CORK) NORMAL.push(k + a);                // 12
for (const a of AX) NORMAL.push('ハンド' + a, 'ハンドぶん回し' + a);          // 6
for (const a of AX) NORMAL.push('マッハ' + a, 'マッハギガ' + a);              // 6
NORMAL.push('グチャグチャ', '大グチャグチャ');                               // 2

export function normalIndex(r) {
  if (r.chaos) return 48 + (Math.min(...r.rev) >= 1 ? 1 : 0);
  if (r.hand) return 36 + r.dom * 2 + (r.n > 1 ? 1 : 0);
  if (r.cork) return 24 + r.dom * 4 + (r.n <= 1.5 ? 0 : r.n <= 2.5 ? 1 : r.n <= 3.5 ? 2 : 3);
  if (r.avgRps >= 3) return 42 + r.dom * 2 + (r.n > 2 ? 1 : 0);
  return r.dom * 8 + Math.min(7, Math.round(r.n * 2) - 1);
}

// レア以上 50（本人確認待ちの案）
export const RARE = [
  '回転寿司フリップ', '親指の反乱', '深夜のテンション', 'スマホ保険未加入', '画面バキバキ予備軍',
  'とりあえず回した', '母ちゃんに怒られるやつ', '充電3%の覚悟', '既読スルースピン', '終電ダッシュロール',
  'ねむいフリップ', '机の角こわい', 'ケースが本体', 'フィルム貼りたて', '利き手じゃない方',
  '寝る前の一投', '二度見スピン', 'なんか出た', 'うっかりナイス', '布団ありがとう'
];
export const SUPER = [
  'くるくるくるくるくる', 'やばやばやばやばい', '回回回回回', 'すごすごすごすごい', 'フリフリフリフリップ',
  'ぐるんぐるんぐるん', 'おおおおおおおお', 'まわるまわるまわるよ', 'え？え？え？え？', 'もう一回もう一回もう一回',
  'とんだとんだとんだ', 'ああああああああ', 'ナイスナイスナイスナイス', 'うおおおおおおお', 'ぬるぬるぬるぬる',
  'ぴたぴたぴたぴたっ', 'しゅばばばばばば', 'どりゃどりゃどりゃ', 'はいはいはいはいはい', '神神神神神'
];
export const ULTRA = ['冷蔵庫の裏から来た男', '月曜日を三枚おろし', '味噌汁は飲み物フリップ', '祖父のWi-Fi', '税込みの夕焼け'];
export const LEGEND = ['宇宙のはじまりを見た親指', 'ゴッド・オブ・布団', '全審査員退職', '伝説の伝説の伝説', 'スマホフリップそのもの'];

export const TIERS = ['normal', 'rare', 'super', 'ultra', 'legend'];
export const TIER_LABEL = { normal: '', rare: 'レア', super: '激レア', ultra: '超激レア', legend: 'レジェンド' };
const POOL = { rare: RARE, super: SUPER, ultra: ULTRA, legend: LEGEND };

// 文字列 → 0以上1未満（裏の固有数値をまとめて1つの数にする）
export function hash01(str, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h += 0x6D2B79F5; let t = Math.imul(h ^ (h >>> 15), 1 | h);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// レア度の抽選。レジェンド 10万回に1回、超激レア 0.1%、激レア 1%、レア 10%
export function rollTier(u, m) {
  let pL = 1e-5, pU = 1e-3, pS = 1e-2, pR = 0.10;
  if (!m.official) { pL = 0; pU = 0; pS = 0; }           // 激レア以上はクリーンキャッチした投げだけ
  if (m.pureFlip) { pS *= 2; pU *= 2; }                  // 捻りなしの縦フリップは少し出やすい
  if (m.hour >= 2 && m.hour < 5) pR *= 1.5;              // 深夜
  if (m.sessionMin >= 20) pR *= 1.2;                     // 遊び続けている
  if (u < pL) return 'legend';
  if (u < pL + pU) return 'ultra';
  if (u < pL + pU + pS) return 'super';
  if (u < pL + pU + pS + pR) return 'rare';
  return 'normal';
}

// 結果 → 技名。box は裏の固有数値（画面には出さない）
export function nameTrick(r, box) {
  const idx = normalIndex(r);
  const base = NORMAL[idx];
  const key = [box.hour, box.sessionMin, box.count, box.dayCount, box.pad, box.ms, Math.round(r.airS * 1000), Math.round(r.totalRev * 1000)].join('|');
  const tier = rollTier(hash01(key, 1), { official: r.official, pureFlip: r.purity === 'pure' && r.dom === 0, hour: box.hour, sessionMin: box.sessionMin });
  const prefix = r.purity === 'pure' ? '真・' : r.purity === 'clean' ? 'クリーン・' : '';
  if (tier === 'normal') return { id: 'n' + idx, tier, name: prefix + base, base };
  const pool = POOL[tier], i = Math.floor(hash01(key, 2) * pool.length);
  return { id: tier[0] + i, tier, name: pool[i], base: prefix + base };
}

// 語彙力のない審査員 3 人
export function judges(r, tier) {
  if (tier === 'legend') return ['帰ります', '……', '見てなかった'];
  if (tier === 'ultra') return ['は？', 'え？', '何？'];
  if (!r.clean && !r.hand) return ['あ', '落ちた', '布団ナイス'];
  if (r.purity === 'pure' && r.dom === 0) return ['……', '……', '……'];
  const s = r.score;
  if (s < 150) return ['ふーん', 'まあ', 'うん'];
  if (s < 400) return ['すげえ', 'おー', 'いいね'];
  if (s < 800) return ['やば', 'すげえ', 'え、やば'];
  if (s < 1500) return ['やばすぎ', 'は？', 'やば'];
  return ['……', 'やば', '……'];
}

// レベルと称号
export function levelOf(xp) { return Math.floor(Math.sqrt(xp / 2)) + 1; }
export function titleOf(st) {
  const lv = levelOf(st.xp);
  const rank = lv < 3 ? '見習い' : lv < 6 ? 'ルーキー' : lv < 10 ? 'アマ' : lv < 15 ? 'セミプロ' : lv < 22 ? 'プロ' : lv < 30 ? '達人' : '仙人';
  const n = Math.max(1, st.count);
  let style = 'なんでも屋';
  const axMax = Math.max(...st.axis), axI = st.axis.indexOf(axMax);
  if (st.drops / n > 0.5) style = '布団の民';
  else if (st.bestCombo >= 5 && st.comboThrows / n > 0.3) style = 'コンボ中毒';
  else if (st.pure / n > 0.2) style = 'ピュアの人';
  else if (st.cork / n > 0.3) style = '捻り魔';
  else if (st.mach / n > 0.3) style = 'マッハ族';
  else if (st.hand / n > 0.5) style = '手元の人';
  else if (axMax / n > 0.6) style = ['フリップ職人', 'ロール屋', 'スピン番長'][axI];
  return rank + 'の' + style;
}
