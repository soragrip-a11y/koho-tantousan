// スマホフリップ 計測コア（画面に依存しない。node でテストできる）
export const G = 9.8;

export const CFG = {
  armMs: 300,          // パッドに指を置いてからレディになるまで
  startRate: 250,      // 回転開始とみなす角速度（度/秒）
  endRate: 120,        // 回転終了とみなす角速度
  endHoldMs: 100,      // endRate 未満がこれだけ続いたら着地
  spinUpResetMs: 150,  // レディ中に回転が止まったら積算をやり直す
  launchWaitMs: 350,   // 指を離してから回転が来るのを待つ時間
  catchBeforeMs: 450,  // 着地よりこれだけ前までのタッチをキャッチとみなす
  catchAfterMs: 350,   // 着地からこの時間以内のタッチをキャッチとみなす（布団落とし対策）
  minRev: 0.4,         // これ未満は技にしない
  minAirS: 0.12,       // これ未満の滞空は「ハンド」
  satRate: 1950,       // ジャイロの頭打ち付近
  maxFlightMs: 5000,
  stepWindowMs: 20000, // 段階コンボ：前の着地から次の離陸までの猶予
  spinMaxMs: 60000,    // 置き回しの最長計測
  floorMinRev: 1,      // 置き回しはこれ未満を無視
  landGuardMs: 100,    // 離してからこの間は着地判定をしない
  landBase: 8,         // 着地とみなす加速度（m/s²）。回転中は遠心力ぶん landK×角速度² を上乗せ
  landK: 0.04,
  landJerk: 60000,     // 着地とみなす角速度の急変（度/秒²）
  heightCapM: 0.5,     // 高さの加点はここで頭打ち
  pureMax: 0.05,       // 軸ブレ率がこれ以下でピュア
  cleanMax: 0.15,      // これ以下でクリーン
  maxSamples: 600
};

export const partner = p => (p + 4) % 8; // 画面中心に対して点対称のパッド

// 生データ → 判定値
export function evaluate(raw, cfg = CFG) {
  const rev = raw.ang.map(a => Math.abs(a) / 360);
  const order = [0, 1, 2].sort((a, b) => rev[b] - rev[a]);
  const dom = order[0];
  const absSum = raw.abs[0] + raw.abs[1] + raw.abs[2] || 1;
  const off = (absSum - raw.abs[dom]) / absSum;
  const totalRev = raw.total / 360;
  const n = Math.max(0.5, Math.round(rev[dom] * 2) / 2);
  const cork = rev[order[1]] >= 1;
  const chaos = rev[order[2]] >= 0.5;
  const twist = rev[order[1]];                      // 2つ目の軸の回転数（ひねりの量）
  const purity = cork || chaos ? 'none' : off <= cfg.pureMax ? 'pure' : off <= cfg.cleanMax ? 'clean' : 'none';
  const floor = !!raw.floor;                       // 床に置いて回した
  const tLand = raw.clean ? raw.tTouch : raw.tStop;
  const airS = floor ? 0 : Math.max(0, (tLand - raw.tRelease) / 1000);
  const hand = !floor && airS < cfg.minAirS;
  const durS = Math.max((raw.tStop - raw.t0) / 1000, 0.05);
  return {
    rev, dir: raw.ang.map(a => a / 360), dirSign: Math.sign(raw.ang[dom]), dom, n, off, totalRev, cork, chaos, twist, floor, durS,
    purity: floor ? 'none' : purity,
    airS, hand, heightM: G * airS * airS / 8,
    peakRps: raw.peak / 360, avgRps: totalRev / durS,
    sat: raw.sat, clean: raw.clean, official: !hand && !floor,   // clean＝同じ指マークでのピタ。落として終わるのは普通の記録
    padStart: raw.padStart, padCatch: raw.padCatch, hold: raw.hold == null ? null : raw.hold
  };
}

// ひねり: 半回転×1.15、1回転×1.3、2回転×1.6、3軸すべて×1.8
export function twistMul(r) {
  if (r.floor) return 1;
  if (r.chaos) return 1.8;
  const t = r.twist == null ? (r.cork ? 1 : 0) : r.twist;
  return t >= 2 ? 1.6 : t >= 1 ? 1.3 : t >= 0.5 ? 1.15 : 1;
}

// スコア。高さは 50cm で頭打ち（高く投げるほど得、にしない）
export function scoreOf(r, combo, cfg = CFG) {
  const h = Math.min(r.hand ? 0 : r.heightM, cfg.heightCapM);
  const flip = r.dom === 0;
  const pur = r.purity === 'pure' ? (flip ? 2.0 : 1.3) : r.purity === 'clean' ? (flip ? 1.4 : 1.15) : 1;
  const comboMul = Math.min(1 + 0.25 * Math.max(0, combo - 1), 3);
  const s = r.totalRev * 50          // 1回転50点が基準
    * (1 + h * 3)
    * (1 + Math.max(0, r.avgRps - 1) * 0.2)
    * pur
    * twistMul(r)
    * (r.clean ? 1.5 : 1)          // ピタ
    * (r.official ? comboMul : 1)
    * (r.floor ? 0.3 : 1);         // 置き回しは回転数が稼ぎやすいので控えめ
  return Math.round(s);
}

// 状態機械：idle → arming → ready → flight → settle →（結果）→ ready / arming / idle
export class Session {
  constructor(cfg, hooks) {
    this.cfg = cfg; this.hooks = hooks || {};
    this.state = 'idle'; this.lastT = null; this.acc = null;
    this.held = null; this.combo = 0; this.prev = null; this.floor = false; this.hold = null; this.samples = [];
  }
  set(state, info) { this.state = state; if (this.hooks.onState) this.hooks.onState(state, info || {}); }
  startAcc(t) {
    this.acc = { t0: t, ang: [0, 0, 0], abs: [0, 0, 0], total: 0, peak: 0, sat: false };
    this.samples = []; this.lowSince = null;
  }
  touchDown(t, pad) {
    this.held = pad;
    if (this.state === 'idle') { this.armPad = pad; this.armT = t; this.set('arming', { pad }); }
    else if (this.state === 'flight' || this.state === 'settle') this.lastTouch = { t, pad, up: null };
  }
  touchUp(t, pad) {
    if (this.held === pad) this.held = null;
    if (this.state === 'arming' && pad === this.armPad) this.set('idle');
    else if (this.state === 'ready' && pad === this.armPad) {
      this.floor = false; this.pw = null; this.landed = false; this.tRelease = t; this.lastTouch = null; this.launchDeadline = t + this.cfg.launchWaitMs;
      this.set('flight', { pad });
    } else if ((this.state === 'flight' || this.state === 'settle') && this.lastTouch && this.lastTouch.pad === pad) {
      this.lastTouch.up = t;
    }
  }
  motion(t, rx, ry, rz, amag, flat, hold) { // hold：0=縦持ち 1=横持ち 2=平持ち（レディ中の重力の向き）
    const c = this.cfg;
    const dt = this.lastT == null ? 0 : Math.min(Math.max((t - this.lastT) / 1000, 0), 0.05);
    this.lastT = t;
    const w = Math.hypot(rx, ry, rz);
    const integrate = () => {
      const a = this.acc;
      a.ang[0] += rx * dt; a.ang[1] += ry * dt; a.ang[2] += rz * dt;
      a.abs[0] += Math.abs(rx) * dt; a.abs[1] += Math.abs(ry) * dt; a.abs[2] += Math.abs(rz) * dt;
      a.total += w * dt; if (w > a.peak) a.peak = w;
      if (Math.max(Math.abs(rx), Math.abs(ry), Math.abs(rz)) >= c.satRate) a.sat = true;
      if (this.samples.length < c.maxSamples) this.samples.push([Math.round(t - a.t0), Math.round(rx), Math.round(ry), Math.round(rz), amag == null ? -1 : Math.round(amag * 10) / 10]);
    };
    if (this.state === 'idle') { // 置き回し：平らに置いた状態で水平回転が始まったら、指マークなしで計測する
      if (flat && Math.abs(rz) > c.startRate && Math.abs(rz) > 3 * Math.hypot(rx, ry)) {
        this.startAcc(t); this.floor = true; this.tRelease = t; this.armPad = null; this.lastTouch = null; this.set('flight', { floor: true });
      }
    } else if (this.state === 'arming') {
      if (t - this.armT >= c.armMs) { this.acc = null; this.set('ready', this.readyInfo(this.armPad)); }
    } else if (this.state === 'ready') {
      if (hold != null && !this.acc && w < c.startRate) this.hold = hold;   // 回し始める直前の持ち方を覚えておく
      if (!this.acc) { if (w > c.startRate) this.startAcc(t); }
      else {
        integrate();
        if (w < c.endRate) { if (this.lowSince == null) this.lowSince = t; else if (t - this.lowSince >= c.spinUpResetMs) this.acc = null; }
        else this.lowSince = null;
      }
    } else if (this.state === 'flight') {
      if (!this.acc) {
        if (w > c.startRate) this.startAcc(t);
        else if (t > this.launchDeadline) { // 指を離しただけ：何も出さずに戻る
          if (this.held != null) { this.armPad = this.held; this.armT = t; this.set('arming', { pad: this.held, cancelled: true }); }
          else this.set('idle', { cancelled: true });
        }
        return;
      }
      // 着地：衝撃（加速度の跳ね）か、回転の急変で検知。着地後の転がりは回転にも滞空にも数えない
      if (!this.floor && t - this.tRelease > c.landGuardMs) {
        const wr = w * Math.PI / 180, pw = this.pw;
        const hit = (amag != null && amag > c.landBase + c.landK * wr * wr) || (pw && dt > 0 && Math.hypot(rx - pw[0], ry - pw[1], rz - pw[2]) / dt > c.landJerk);
        if (hit) { this.pw = null; this.tStop = t; this.landed = true; this.set('settle'); return; }
      }
      this.pw = [rx, ry, rz];
      integrate();
      if (w < c.endRate) { if (this.lowSince == null) this.lowSince = t; } else this.lowSince = null;
      if (this.lowSince != null && t - this.lowSince >= c.endHoldMs) { this.tStop = this.lowSince; this.set('settle'); }
      else if (t - this.tRelease > (this.floor ? c.spinMaxMs : c.maxFlightMs)) { this.tStop = t; this.set('settle'); }
    } else if (this.state === 'settle') {
      const lt = this.lastTouch;
      const inWindow = lt && lt.t >= this.tStop - c.catchBeforeMs && lt.t <= this.tStop + c.catchAfterMs;
      if (this.floor || (inWindow && lt.up == null) || t >= this.tStop + c.catchAfterMs) this.finish(t);
    }
  }
  finish(t) {
    const c = this.cfg, a = this.acc, lt = this.lastTouch;
    const okPad = lt && this.armPad != null && (lt.pad === this.armPad || lt.pad === partner(this.armPad));
    const clean = !!(lt && okPad && lt.up == null && lt.t >= this.tStop - c.catchBeforeMs && lt.t <= this.tStop + c.catchAfterMs);
    const raw = {
      t0: a.t0, ang: a.ang, abs: a.abs, total: a.total, peak: a.peak, sat: a.sat,
      tRelease: this.tRelease, tStop: this.tStop, tTouch: clean ? lt.t : null, clean,
      padStart: this.armPad, padCatch: clean ? lt.pad : null, floor: this.floor, hold: this.floor ? 2 : (this.hold == null ? null : this.hold)
    };
    const samples = this.samples; this.acc = null; this.floor = false;
    if (a.total / 360 < (raw.floor ? c.floorMinRev : c.minRev)) { this.afterFinish(t, clean, lt); return; } // 回転が足りない：技にしない
    const r = evaluate(raw, c);
    // 段階コンボ：同じ軸で、前の投げより半回転だけ多く回すと続く（1 → 1.5 → 2 → 2.5 …）
    if (r.floor) r.combo = 0;
    else if (r.hand) { this.combo = 0; this.prev = null; r.combo = 0; }
    else {
      const p = this.prev;
      const stepUp = !!p && p.dom === r.dom && r.n === p.n + 0.5 && this.tRelease - p.t <= c.stepWindowMs;
      this.combo = stepUp ? this.combo + 1 : 1; r.combo = this.combo;
      this.prev = { dom: r.dom, n: r.n, t: this.tStop };
    }
    r.next = r.official ? r.n + 0.5 : null;
    r.score = scoreOf(r, r.combo, c); r.samples = samples;
    r.timing = { catchLagMs: lt ? Math.round(lt.t - this.tStop) : null };
    if (this.hooks.onResult) this.hooks.onResult(r);
    this.afterFinish(t, clean, lt);
  }
  readyInfo(pad) { return { pad, combo: this.combo, next: this.prev ? this.prev.n + 0.5 : null, nextDom: this.prev ? this.prev.dom : null }; }
  afterFinish(t, clean, lt) {
    if (clean) { this.armPad = lt.pad; this.set('ready', this.readyInfo(lt.pad)); }
    else if (this.held != null) { this.armPad = this.held; this.armT = t; this.set('arming', { pad: this.held }); }
    else this.set('idle');
  }
}
