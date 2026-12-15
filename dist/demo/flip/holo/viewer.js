// ホログラムカードの表示。ゲーム本体（同じページ内）と、単独の見本ページの両方から使う。
// 枠（iframe）は使わない：サイトが枠内表示を禁止しているため、同じページに直接描く。
export const VIEWER_HTML = "<canvas id=\"gl\"></canvas>\n<div id=\"msg\"></div>\n<div id=\"cnt\"></div>\n<button id=\"share\">シェアする</button>\n<div id=\"bar\">\n  <button id=\"prev\">＜</button>\n  <button id=\"again\">もう一度</button>\n  <button id=\"next\">＞</button>\n  <button id=\"close\" hidden>とじる</button>\n</div>\n<div id=\"start\">\n  <div>ホログラム見本</div>\n  <button id=\"go\">ひらく</button>\n  <small>スマホを傾けると光と奥行きが動きます。<br>PCではマウスを動かしてください。</small>\n</div>";
const VIEWER_CSS = ".hv canvas#gl{position:fixed;inset:0;width:100%;height:100%;display:block}\n.hv #bar{position:fixed;left:0;right:0;bottom:max(14px,calc(env(safe-area-inset-bottom) + 8px));display:flex;gap:8px;justify-content:center;font:600 14px/1 -apple-system,\"Hiragino Sans\",\"Noto Sans JP\",sans-serif}\n.hv #bar button{appearance:none;border:1px solid #55554f;background:rgba(17,17,17,.72);color:#f4f4f0;border-radius:999px;padding:11px 16px;font:inherit}\n.hv #share{display:none;position:fixed;left:50%;transform:translateX(-50%);bottom:max(68px,calc(env(safe-area-inset-bottom) + 62px));appearance:none;border:0;background:#ffd23f;color:#111;border-radius:999px;padding:14px 34px;font:700 16px/1 -apple-system,\"Hiragino Sans\",\"Noto Sans JP\",sans-serif}\n.hv #share.on{display:block}\n.hv #bar button.on{border-color:#ffd23f;color:#ffd23f}\n.hv #start{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(11,11,13,.86);color:#f4f4f0;font:600 16px/1.6 -apple-system,\"Hiragino Sans\",\"Noto Sans JP\",sans-serif;text-align:center;padding:24px}\n.hv #start button{appearance:none;border:0;background:#ffd23f;color:#111;border-radius:999px;padding:15px 30px;font:700 17px/1 inherit}\n.hv #start small{color:#9b9b94;font-weight:400;font-size:13px}\n.hv #cnt{position:fixed;top:max(28px,calc(env(safe-area-inset-top) + 18px));left:0;right:0;text-align:center;color:#9b9b94;font:600 13px/1.4 -apple-system,\"Hiragino Sans\",sans-serif;pointer-events:none}\n.hv #msg{position:fixed;top:max(10px,env(safe-area-inset-top));left:0;right:0;text-align:center;color:#9b9b94;font:12px/1.4 -apple-system,\"Hiragino Sans\",sans-serif;pointer-events:none}\n.hv #bar button,.hv #share,.hv #start button{width:auto;display:inline-block;touch-action:manipulation}\n.hv #share{display:none}\n.hv #share.on{display:block}";
export function startViewer(root, Q, BASE, onClose) {
  if (!document.getElementById('hv-style')) { const st = document.createElement('style'); st.id = 'hv-style'; st.textContent = VIEWER_CSS; document.head.appendChild(st); }
  root.classList.add('hv');
  const $id = (i) => root.querySelector('#' + i);
  let dead = false; const offs = [];
  const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); offs.push(() => t.removeEventListener(ev, fn, opt)); };

const cv = $id('gl');
const gl = cv.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false });
const msg = $id('msg');

const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS = `
precision highp float;
uniform vec2 R; uniform vec2 C; uniform vec2 T; uniform float time; uniform float legend; uniform float holo; uniform float dim; uniform float flip; uniform sampler2D back; uniform vec2 hoff;
uniform float sc; uniform float rot; uniform float flash; uniform vec2 shake; uniform float burst;
uniform sampler2D bg, mid, fg, ui;
vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float inb(vec2 u){ return step(0.,u.x)*step(u.x,1.)*step(0.,u.y)*step(u.y,1.); }
// glitter: each cell has its own facet direction and lights up when the tilt lines up with it
float glit(vec2 u, float n, out float hue){
  vec2 g = floor(u*n), c = fract(u*n)-.5;
  float h = hash(g); hue = hash(g+3.1);
  vec2 d = vec2(hash(g+1.3),hash(g+7.7))*2.-1.;
  float s = pow(max(0.,1.-length(d - T*1.15)*1.9),5.);
  s *= step(.45,h) * smoothstep(.46,.08,length(c)*(1.+h));
  return s;
}
void main(){
  vec2 f = vec2(gl_FragCoord.x, R.y-gl_FragCoord.y);
  vec2 px = f - R*.5 - shake;
  float cr = cos(rot), sr = sin(rot);
  px = vec2(cr*px.x + sr*px.y, -sr*px.x + cr*px.y) / sc;
  float cfl = cos(flip*3.14159265);
  px.x /= max(abs(cfl), .03);
  float front = step(0., cfl);
  vec2 p = px / C;
  float w = 1. + .10*(p.x*T.x + p.y*T.y);
  vec2 q = p / w;                    // card space, -1..1 inside the card
  vec2 qp = q*C;
  float rad = C.x*.075;
  vec2 dd = abs(qp) - (C - rad);
  float sd = length(max(dd,0.)) + min(max(dd.x,dd.y),0.) - rad;
  float inCard = smoothstep(1.2,-1.2,sd);
  float bw = C.x*.045;
  float frame = inCard * smoothstep(-bw-1.2,-bw+1.2,sd);

  // backdrop
  float vg = length((f-R*.5)/R.y);
  vec3 col = mix(vec3(.075,.072,.085), vec3(.02,.02,.026), smoothstep(.1,.8,vg));
  float halo = exp(-max(sd,0.)/(C.x*.22));
  vec3 haloC = mix(mix(vec3(.62,.72,.85), vec3(1.,.62,.12), holo), hsv(time*.08 + atan(p.y,p.x)/6.283), legend);
  col += haloC * halo * (.20 + .10*legend) * (1.-inCard);
  float ray = pow(.5 + .5*sin(atan(p.y,p.x)*9. + time*.55), 3.) * exp(-max(sd,0.)/(C.x*.55));
  col += hsv(atan(p.y,p.x)/6.283 - time*.05) * ray * .22 * legend * (1.-inCard);
  col *= 1. - .55*exp(-max(sd,0.)/(C.x*.07))*(1.-inCard);

  // art uv (art is 3:4, cover the card)
  vec2 a = q*.5; a.x *= (C.x/C.y)/.75;
  vec2 ub = a/mix(1.,1.14,holo) + .5 - T*vec2(.034,.028)*holo;
  // hero pops out of the card: bigger than the frame and nearer than the card plane
  float pop = mix(1.03, 1.26, smoothstep(.55,1.,burst)*holo);
  vec2 um = a/pop + .5 + hoff + T*vec2(.026,.022)*holo;
  vec3 cb = texture2D(bg, clamp(ub,0.,1.)).rgb;
  // push the far plate back so the hero separates from it
  cb = mix(cb, cb*vec3(.62,.66,.86), dim);
  vec4 cm = texture2D(mid, um) * inb(um) * front;
  float lumB = dot(cb, vec3(.3,.59,.11));

  // rainbow foil on the far plate
  float ang = q.x*.85 + q.y*.55 + T.x*1.5 - T.y*1.1;
  vec3 rb = hsv(ang*.75 + .06*sin(q.y*9. + T.x*3.));
  float st = .5 + .5*sin((q.x + q.y*.45)*46. + T.x*13. - T.y*9.);
  float foil = (.16 + .30*st) * smoothstep(.12,.75,lumB) * (1. + 1.3*legend);
  vec3 art = cb + rb*foil*.75*holo;
  // glitter
  float h1, h2;
  float g1 = glit(ub + 3., 150., h1), g2 = glit(ub*1.7 + 9., 150., h2);
  float gAmt = (.35 + 1.65*legend)*holo;
  art += (mix(vec3(1.), hsv(h1), .55)*g1 + mix(vec3(1.), hsv(h2), .55)*g2*.8) * gAmt * 1.6;
  // legend: prismatic wash across the whole plate
  art = mix(art, art*.55 + hsv(ang*.5 + time*.03)*.55, legend*.45);

  // hero with a soft drop shadow on the plate
  vec2 us = um - vec2(.020,.026) - T*vec2(.012,.010);
  float shA = texture2D(mid, us).a * inb(us) * front;
  art *= 1. - .45*shA;

  // moving light bar
  float band = exp(-pow((q.x*.7 + q.y - (T.x*1.7 - T.y*1.7))*2.3, 2.));
  art += band * mix(vec3(1.,.93,.78), rb, .35) * .20;

  // back face: details drawn on a 2D canvas, with a little foil on the bright parts
  vec4 bk = texture2D(back, q*.5 + .5);
  vec3 ba = bk.rgb + rb*(.10 + .22*legend)*holo*smoothstep(.45,1.,dot(bk.rgb,vec3(.33))) + band*.08;
  art = mix(ba, art, front);

  // metallic frame
  float m = .5 + .5*sin((q.x*1.3 - q.y*.9)*5. + T.x*5. - T.y*4.);
  vec3 gold = mix(mix(vec3(.30,.33,.38), vec3(.95,.97,1.), m), mix(vec3(.42,.27,.05), vec3(1.,.88,.46), m), holo) + band*.5;
  vec3 prism = hsv(ang*.9 + m*.25) * .85 + band*.5;
  vec3 fr = mix(gold, prism, legend);
  float hf; fr += glit(q*.5 + 5., 90., hf) * (.5 + legend) * holo;
  art = mix(art, fr, frame);

  col = mix(col, art, inCard);

  // hero over the frame and past the card edge, with a shadow on whatever is behind it
  col *= 1. - .40*shA*(1.-inCard)*halo;
  float edge = cm.a * (1. - texture2D(mid, um - T*vec2(.010,.008)).a);
  vec3 hero = cm.rgb + (vec3(1.,.8,.4) + rb*.5)*edge*.3 + band*.10;
  col = mix(col, hero, cm.a);

  // near layer: bigger than the card, so the debris leaves the frame
  vec2 af = p*.5; af.x *= (C.x/C.y)/.75;
  vec2 uf = af/(1.52*burst) + .5 + T*vec2(.085,.07);
  vec2 ef = smoothstep(vec2(0.),vec2(.07),uf) * smoothstep(vec2(0.),vec2(.07),1.-uf);
  vec4 cf = texture2D(fg, uf) * inb(uf) * ef.x * ef.y;
  float shF = texture2D(fg, uf - vec2(.014,.018)).a * inb(uf - vec2(.014,.018));
  col *= 1. - .30*shF*(1.-cf.a);
  col = mix(col, cf.rgb*1.05, cf.a * smoothstep(.55,1.,burst) * mix(.45*(1.-inCard),1.,front));

  // name plate on top, so the trick name is never covered by debris
  vec2 uu = q*.5 + .5 - T*.003;
  vec4 cu = texture2D(ui, uu) * inb(uu) * inCard * (1.-frame) * front;
  col = mix(col, cu.rgb + rb*.35*holo*smoothstep(.55,1.,dot(cu.rgb,vec3(.33)))*(.4+.6*band), cu.a);

  col += flash;
  gl_FragColor = vec4(col, 1.);
}`;

function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { msg.textContent = gl.getShaderInfoLog(s); console.error(gl.getShaderInfoLog(s)); } return s; }
const pr = gl.createProgram();
gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(pr); gl.useProgram(pr);
const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
const la = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0);
const U = {}; ['R', 'C', 'T', 'time', 'legend', 'holo', 'dim', 'flip', 'back', 'hoff', 'sc', 'rot', 'flash', 'shake', 'burst', 'bg', 'mid', 'fg', 'ui'].forEach(n => U[n] = gl.getUniformLocation(pr, n));

function tex(unit, src) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function load(src) { return new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = src; }); }

// cards: gold and legend have three layers (bg / mid / fg), silver is a single flat image
const CARDS = [
  { id: 'tornado', desc: "積乱雲の下にできる、細く激しい空気の渦。", rare: "激レア・出現率1%", tr: { v: 0, l: 0, h: 3.5, dir: 'フロントサイド（右回り）', c: 0, s: 0 }, tier: 'gold', dim: .55, name: ['トルネード', 'フロントサイド1260'] },
  { id: 'typhoon', desc: "熱帯の海で生まれる巨大な渦。北半球では反時計回りに回る。", rare: "激レア・出現率1%", tr: { v: 0, l: 0, h: 3, dir: 'バックサイド（左回り）', c: 0, s: 0 }, tier: 'gold', name: ['タイフーン', 'バックサイド1080'] },
  { id: 'maelstrom', desc: "潮の流れがぶつかってできる大きな渦。", rare: "激レア・出現率1%", tr: { v: 1, l: 0, h: 1.5, dir: 'フロント＋右回り', c: 0, s: 0 }, tier: 'gold', name: ['メイルストロム', 'コーク540'] },
  { id: 'wheelspider', desc: "砂丘を側転のように転がって逃げるクモ。", rare: "激レア・出現率1%", tr: { v: 0, l: 3, h: 0, dir: 'キック（右へ）', c: 0, s: 0 }, tier: 'gold', name: ['ホイールスパイダー', 'トリプルキックフリップ'] },
  { id: 'jupiter', desc: "太陽系でいちばん速く自転する惑星。1日は約10時間。", rare: "激レア・出現率1%", tr: { v: 3, l: 0, h: 0, dir: 'フロント（前へ）', c: 0, s: 0 }, tier: 'gold', name: ['ジュピター', 'トリプルフロントフリップ'] },
  { id: 'falcon', off: [-.02, .23], desc: "ハヤブサ。急降下の速さは鳥の中で最速。", rare: "激レア・出現率1%", tr: { v: 3, l: 0, h: 0, dir: 'バック（後ろへ）', c: 0, s: 0 }, tier: 'gold', name: ['ファルコン', 'トリプルバックフリップ'] },
  { id: 'flagella', desc: "細菌のしっぽ。モーターのように回って進む。", rare: "超激レア・出現率0.1%", tr: { v: 0, l: 4, h: 0, dir: 'キック（右へ）', c: 1, s: 0 }, tier: 'gold', name: ['フラジェラ', 'クワッドキックフリップ・クリーン'] },
  { id: 'atpsynthase', desc: "体じゅうの細胞の中で、今も回っている酵素。", rare: "超激レア・出現率0.1%", tr: { v: 2, l: 0, h: 2, dir: 'バック＋右回り', c: 0, s: 0 }, tier: 'gold', name: ['ATPシンターゼ', 'ダブルコーク720'] },
  { id: 'griffon', desc: "いちばん高く飛んだ記録を持つ鳥、マダラハゲワシ。", rare: "超激レア・出現率0.1%", tr: { v: 1, l: 0, h: 2, dir: 'フロント＋左回り', c: 0, s: 0 }, tier: 'gold', name: ['グリフォン', 'ミスティ720'] },
  { id: 'magnetar', desc: "とてつもなく強い磁場を持って回る星。", rare: "超激レア・出現率0.1%", tr: { v: 4, l: 0, h: 0, dir: 'バック（後ろへ）', c: 0, s: 0 }, tier: 'gold', name: ['マグネター', 'クワッドバックフリップ'] },
  { id: 'galaxy', desc: "星の大集団。億年単位でゆっくり回っている。", rare: "超激レア・出現率0.1%", tr: { v: 0, l: 0, h: 4, dir: 'フロントサイド（右回り）', c: 1, s: 0 }, tier: 'gold', name: ['ギャラクシー', 'フロントサイド1440・クリーン'] },
  { id: 'pulsar', desc: "知られている中で最も速く回る種類の星。", rare: "レジェンド・1万回に1回", tr: { v: 2, l: 1, h: 2, dir: '3つの軸すべて', c: 0, s: 0 }, tier: 'legend', name: ['パルサー', 'マックツイスト'], fact: '知られている中で最も速く回る星' },
  { id: 'earth', desc: "46億年、止まらず回り続けている。約24時間で1回転。", rare: "レジェンド・1万回に1回", tr: { v: 4, l: 0, h: 0, dir: 'フロント（前へ）', c: 1, s: 1 }, tier: 'legend', name: ['ジ・アース', 'クワッドフロントフリップ・クリーン・スティック'], fact: '46億年、止まらず回り続けている' },
  { id: 'tailchase', desc: "自分のしっぽを追い続ける犬。まだ追いついていない。", rare: "レジェンド・1万回に1回", tr: { v: 0, l: 0, h: 5, dir: 'フロントサイド（右回り）', c: 1, s: 0 }, tier: 'legend', name: ['テイルチェイス', 'フロントサイド1800・クリーン'], fact: '追いつくまで終わらない' },
  { id: 'hamster', off: [0, .13], desc: "回し車を回し続けるハムスター。夜行性で、夜に走る。", rare: "レジェンド・1万回に1回", tr: { v: 4, l: 0, h: 0, dir: 'バック（後ろへ）', c: 1, s: 0 }, tier: 'legend', name: ['ハムスター', 'クワッドバックフリップ・クリーン'], fact: '一晩中、止まらず回す' },
  { id: 'whirlwind', desc: "晴れた日に地面から立ちのぼる小さな渦。", rare: "レア・出現率10%", tr: { v: 0, l: 0, h: 1.5, dir: 'フロントサイド（右回り）', c: 0, s: 0 }, tier: 'silver', name: ['ワールウィンド', 'フロントサイド540'] },
  { id: 'whirlpool', desc: "潮の満ち引きで海峡にできる渦。", rare: "レア・出現率10%", tr: { v: 0, l: 0, h: 1.5, dir: 'バックサイド（左回り）', c: 0, s: 0 }, tier: 'silver', name: ['ワールプール', 'バックサイド540'] },
  { id: 'cyclone', desc: "低気圧のまわりを回る雲の渦。", rare: "レア・出現率10%", tr: { v: 2, l: 0, h: 0, dir: 'バック（後ろへ）', c: 0, s: 0 }, tier: 'silver', name: ['サイクロン', 'ダブルバックフリップ'] },
  { id: 'spiral', desc: "巻き貝やつるに見られる、自然の渦巻き。", rare: "レア・出現率10%", tr: { v: 2, l: 0, h: 0, dir: 'フロント（前へ）', c: 0, s: 0 }, tier: 'silver', name: ['スパイラル', 'ダブルフロントフリップ'] },
  { id: 'dolphin', desc: "ハシナガイルカ。ジャンプしながら何回転もする。", rare: "レア・出現率10%", tr: { v: 0, l: 2, h: 0, dir: 'ヒール（左へ）', c: 0, s: 0 }, tier: 'silver', name: ['ドルフィン', 'ダブルヒールフリップ'] },
  { id: 'mapleseed', desc: "かえでの種。回りながらゆっくり落ちる。", rare: "レア・出現率10%", tr: { v: 0, l: 0.5, h: 0, dir: 'ヒール（左へ）', c: 0, s: 0 }, tier: 'silver', name: ['メープルシード', 'ハーフヒールフリップ'] },
  { id: 'tumbleweed', desc: "枯れて丸まり、風に転がって種をまく草。", rare: "レア・出現率10%", tr: { v: 0, l: 1, h: 0, dir: 'キック（右へ）', c: 0, s: 0 }, tier: 'silver', name: ['タンブルウィード', 'キックフリップ'] },
  { id: 'pillbug', desc: "ダンゴムシ。丸まって身を守る。", rare: "レア・出現率10%", tr: { v: 0, l: 2, h: 0, dir: 'キック（右へ）', c: 0, s: 0 }, tier: 'silver', name: ['ピルバグ', 'ダブルキックフリップ'] },
  { id: 'grandma', desc: "理由は不明。本人は楽しそう。", rare: "レア・出現率10%", tr: { v: 0, l: 0, h: 1, dir: 'フロントサイド（右回り）', c: 0, s: 0 }, tier: 'silver', name: ['グランマ', 'フロントサイド360'] },
  { id: 'nobody', desc: "誰が描いたのか、誰を描いたのか、分からない。", rare: "レア・出現率10%", tr: { v: 0.5, l: 0, h: 0, dir: 'フロント（前へ）', c: 0, s: 0 }, tier: 'silver', name: ['ノーバディ', 'ハーフフロントフリップ'] },
  { id: 'kaitenzushi', desc: "回りすぎた。", rare: "レア・出現率10%", tr: { v: 0, l: 0.5, h: 0, dir: 'キック（右へ）', c: 0, s: 0 }, tier: 'silver', name: ['カイテンズシ', 'ハーフキックフリップ'] },
  { id: 'gurugurubat', desc: "バットに額をつけて回った直後。まっすぐ歩けない。", rare: "レア・出現率10%", tr: { v: 1, l: 0, h: 0, dir: 'バック（後ろへ）', c: 0, s: 0 }, tier: 'silver', name: ['グルグルバット', 'バックフリップ'] },
  { id: 'negaeri', desc: "寝返り。本人は覚えていない。", rare: "レア・出現率10%", tr: { v: 0, l: 1, h: 0, dir: 'ヒール（左へ）', c: 0, s: 0 }, tier: 'silver', name: ['ネガエリ', 'ヒールフリップ'] },
  { id: 'bucho', desc: "部長。理由は聞けない。", rare: "", tr: { v: 0, l: 0, h: 2, dir: 'バックサイド（左回り）', c: 0, s: 0 }, tier: 'silver', name: ['ブチョウ', 'バックサイド720'] },
  { id: 'sentakuki', desc: "脱水中。止め方が分からない。", rare: "", tr: { v: 0.5, l: 0, h: 0, dir: 'バック（後ろへ）', c: 0, s: 0 }, tier: 'silver', name: ['センタクキ', 'ハーフバックフリップ'] },
  { id: 'kaitentobira', desc: "回転ドア。出るタイミングを逃した。", rare: "", tr: { v: 1, l: 0, h: 0, dir: 'フロント（前へ）', c: 0, s: 0 }, tier: 'silver', name: ['カイテントビラ', 'フロントフリップ'] },
  { id: 'gyroscope', off: [0, .12], desc: "スマホの中で回転を測っているセンサー。", rare: "シークレット・全部集めた人だけ", tr: { v: 2, l: 2, h: 3, dir: '3つの軸すべて', c: 0, s: 0 }, tier: 'secret', name: ['ジャイロスコープ', 'マックツイスト1080'], fact: 'あなたの回転を、全部見ていた。' },
];
const SECRETS = ['nobody', 'kaitenzushi', 'whirlpool', 'cyclone', 'grandma', 'spiral', 'kaitentobira', 'sentakuki', 'bucho', 'mapleseed'];
CARDS.forEach(c => { if (SECRETS.includes(c.id)) { c.secret = true; c.rare = 'シークレット・条件は秘密'; } });
// 難しさ: 縦1.3・横1.1・水平1.0 ×回転数、軸が1つ増えるごとに+1.5、クリーン+1.5、スティック+1
const TRANK = { silver: 0, gold: 1, legend: 2, secret: 3 };
function diffOf(t) { const ax = (t.v > 0) + (t.l > 0) + (t.h > 0); return 1.3 * t.v + 1.1 * t.l + t.h + 1.5 * (ax - 1) + 1.5 * t.c + t.s; }
function scoreGuess(t) {
  const tot = t.v + t.l + t.h, ax = (t.v > 0) + (t.l > 0) + (t.h > 0), rps = 2 + tot * .6, sec = [t.v, t.l, t.h].sort((a, b) => b - a)[1];
  const pur = t.c ? (t.v > 0 && ax === 1 ? 1.4 : 1.15) : 1, tw = ax === 3 ? 1.8 : sec >= 2 ? 1.6 : sec >= 1 ? 1.3 : sec >= .5 ? 1.15 : 1;
  return Math.round(tot * 100 * 1.6 * (1 + (rps - 1) * .2) * pur * tw * (t.s ? 1.5 : 1));
}
// 見本の点数は難しさに比例させる（本番は実際の投げのスコアが入る）
CARDS.forEach(c => { c.tr.sv = c.tr.dir.indexOf('バック') >= 0 ? -1 : 1; c.tr.sl = c.tr.dir.indexOf('ヒール') >= 0 ? -1 : 1; c.tr.sh = c.tr.dir.indexOf('左') >= 0 ? -1 : 1; });
CARDS.forEach(c => { c.diff = diffOf(c.tr); c.score = (Math.round(c.diff * 21) * 10).toLocaleString('en-US'); });
CARDS.sort((a, b) => TRANK[a.tier] - TRANK[b.tier] || a.diff - b.diff);
const TIER = { silver: { label: 'SILVER', col: '#dfe6ee' }, gold: { label: 'GOLD', col: '#ffd23f' }, legend: { label: 'LEGEND', col: '#ffffff' }, secret: { label: 'SECRET', col: '#ffffff' }, white: { label: 'NORMAL', col: '#f4f4f0' }, black: { label: 'BLACK', col: '#b9b9b2' } };
// ゲーム本体から開くとき（embed=1）は、その1投のカードだけを表示する
const EMBED = Q.get('embed') === '1';
if (EMBED) {
  const id = Q.get('c'), num = k => Number(Q.get(k) || 0);
  const base = CARDS.find(c => c.id === id) || { id: Q.get('tid') || 'x', tier: id === 'black' ? 'black' : 'white', desc: id === 'black' ? '手元や置き回しの記録。公式の記録にはならない。' : '投げ方で決まる、基本の技。', rare: id === 'black' ? '参考記録' : 'ノーマル', name: ['', ''] };
  const c = Object.assign({}, base), n1 = Q.get('n1'), n2 = Q.get('n2');
  c.name = base.fact ? [base.name[0], n2 || base.name[1]] : [n1 || base.name[0], n2 != null ? n2 : base.name[1]];
  if (Q.has('v')) c.tr = { v: num('v'), l: num('l'), h: num('h'), dir: Q.get('dir') || '', c: num('cl'), s: num('st'), sv: num('sv') || 1, sl: num('sl') || 1, sh: num('sh') || 1, rps: num('rps') };
  if (Q.has('sc')) c.score = Number(Q.get('sc')).toLocaleString('en-US');
  c.up = Q.get('up') === '1'; c.badge = Q.get('badge') || (Q.get('new') === '1' ? 'NEW' : '');
  CARDS.length = 0; CARDS.push(c);
}
let uiTex = null;
function drawUi(card) {
  const c = document.createElement('canvas'); c.width = 716; c.height = 1000; const x = c.getContext('2d');
  const F = '-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif', t = TIER[card.tier];
  let g = x.createLinearGradient(0, 610, 0, 1000); g.addColorStop(0, 'rgba(8,8,10,0)'); g.addColorStop(.42, 'rgba(8,8,10,.82)'); g.addColorStop(1, 'rgba(8,8,10,.94)');
  x.fillStyle = g; x.fillRect(0, 610, 716, 390);
  g = x.createLinearGradient(0, 0, 0, 170); g.addColorStop(0, 'rgba(8,8,10,.7)'); g.addColorStop(1, 'rgba(8,8,10,0)');
  x.fillStyle = g; x.fillRect(0, 0, 716, 170);
  x.textBaseline = 'alphabetic';
  x.fillStyle = t.col; x.font = '800 30px ' + F; x.textAlign = 'left'; x.fillText(t.label + (card.secret ? '・SECRET' : '') + (card.up ? '・HOLO' : ''), 62, 96);
  x.textAlign = 'right'; x.fillStyle = '#f4f4f0'; x.font = '600 24px ' + F; x.fillText('スマホフリップ', 654, 94);
  if (card.badge) { x.font = '800 26px ' + F; const bw = x.measureText(card.badge).width + 44; x.fillStyle = '#ffd23f'; x.beginPath(); x.roundRect(60, 640, bw, 44, 22); x.fill(); x.fillStyle = '#111'; x.textAlign = 'center'; x.fillText(card.badge, 60 + bw / 2, 672); }
  x.textAlign = 'left'; x.fillStyle = '#ffffff';
  const fit = (txt, size, y) => { if (!txt) return; let s = size; do { x.font = '800 ' + s + 'px ' + F; s -= 2; } while (x.measureText(txt).width > 600 && s > 24); x.fillText(txt, 60, y); };
  if (card.fact) { fit(card.name[0], 84, 820); x.fillStyle = '#e6e6e0'; x.font = '600 27px ' + F; x.fillText(card.fact, 62, 872); }
  else { fit(card.name[0], 62, 786); fit(card.name[1], 54, 852); }
  x.fillStyle = t.col; x.font = '800 44px ' + F; x.fillText((card.score || '0') + '点', 60, 930);
  if (uiTex) gl.deleteTexture(uiTex);
  uiTex = tex(3, c);
}
// back face: redrawn every frame while it is showing, because the phone figure replays the trick
const backCv = document.createElement('canvas'); backCv.width = 716; backCv.height = 1000;
const bx = backCv.getContext('2d');
let backTex = null;
function wrap(x, txt, maxW) { const out = []; let line = ''; for (const ch of txt) { if (x.measureText(line + ch).width > maxW && !'。、）'.includes(ch)) { out.push(line); line = ch; } else line += ch; } if (line) out.push(line); return out; }
// 3D phone: vertical flip = about the screen's x axis, lateral roll = about its long axis, flat spin = about its normal
function rot3(p, av, al, ah) {
  let [x, y, z] = p, c, n;
  c = Math.cos(ah); n = Math.sin(ah); [x, y] = [x * c - y * n, x * n + y * c];
  c = Math.cos(al); n = Math.sin(al); [x, z] = [x * c + z * n, -x * n + z * c];
  c = Math.cos(av); n = Math.sin(av); [y, z] = [y * c - z * n, y * n + z * c];
  return [x, y, z];
}
function rrect(w, h, r, cx = 0, cy = 0) {
  const pts = [], cs = [[w / 2 - r, -h / 2 + r, -Math.PI / 2], [w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, Math.PI / 2], [-w / 2 + r, -h / 2 + r, Math.PI]];
  for (const [x, y, s0] of cs) for (let i = 0; i <= 5; i++) { const t = s0 + i / 5 * Math.PI / 2; pts.push([cx + x + Math.cos(t) * r, cy + y + Math.sin(t) * r]); }
  return pts;
}
function phone3d(x, cx, cy, h, av, al, ah, ghost) {
  const w = h * .5, th = w * .10, f = h * 4;
  const nrm = rot3([0, 0, 1], av, al, ah), front = nrm[2] >= 0;
  const proj = (pts, off) => pts.map(([px, py]) => { const q = rot3([px, py, off], av, al, ah), k = f / (f - q[2]); return [cx + q[0] * k, cy + q[1] * k]; });
  const poly = (pp) => { x.beginPath(); pp.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.closePath(); };
  const body = rrect(w, h, h * .09);
  if (ghost) { poly(proj(body, 0)); x.strokeStyle = 'rgba(244,244,240,' + ghost + ')'; x.lineWidth = 3; x.stroke(); return; }
  const nearOff = front ? 0 : -th, farOff = front ? -th : 0;
  poly(proj(body, farOff)); x.fillStyle = '#2a2a30'; x.fill(); x.lineWidth = 4; x.strokeStyle = '#8a8a84'; x.stroke();
  poly(proj(body, nearOff)); x.fillStyle = front ? '#17171a' : '#3a3a40'; x.fill(); x.lineWidth = 5; x.strokeStyle = '#f4f4f0'; x.stroke();
  if (front) {
    poly(proj(rrect(w * .32, h * .035, h * .017, 0, -h * .44), nearOff)); x.fillStyle = '#f4f4f0'; x.fill();
    poly(proj(rrect(w * .6, h * .03, h * .01, 0, h * .31), nearOff)); x.fillStyle = '#ffd23f'; x.fill();
  } else {
    poly(proj(rrect(w * .2, w * .2, w * .1, -w * .24, -h * .34), nearOff)); x.fillStyle = '#f4f4f0'; x.fill();
  }
}
function t2col(card) { return card.tier === 'silver' || card.tier === 'white' || card.tier === 'black' ? '#dfe6ee' : '#ffd23f'; }
function drawBack(card, now) {
  const x = bx, F = '-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif', t = TIER[card.tier];
  x.fillStyle = '#101013'; x.fillRect(0, 0, 716, 1000);
  x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  x.fillStyle = t.col; x.font = '800 30px ' + F; x.fillText(t.label + (card.secret ? '・SECRET' : '') + (card.up ? '・HOLO' : ''), 62, 96);
  x.fillStyle = '#c9c9c2'; x.font = '600 24px ' + F; x.fillText(card.rare, 62, 134);
  x.fillStyle = '#ffffff';
  const fit = (txt, size, y) => { let s = size; do { x.font = '800 ' + s + 'px ' + F; s -= 2; } while (x.measureText(txt).width > 592 && s > 24); x.fillText(txt, 62, y); };
  fit(card.name[0], 58, 214); if (card.name[1]) fit(card.name[1], 44, 268);
  x.fillStyle = '#e6e6e0'; x.font = '500 30px ' + F;
  wrap(x, card.desc, 592).slice(0, 3).forEach((l, i) => x.fillText(l, 62, (card.name[1] ? 328 : 282) + i * 42));
  // the trick, replayed on every axis at once: spin for 1.6 s, rest, repeat
  const tr = card.tr, tot = tr.v + tr.l + tr.h, cyc = (now / 1000) % 2.6;
  const ease = (u) => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 2.2), TAU = Math.PI * 2;
  const sv = tr.sv || (tr.dir.indexOf('バック') >= 0 ? -1 : 1), sl = tr.sl || (tr.dir.indexOf('ヒール') >= 0 ? -1 : 1), sh = tr.sh || (tr.dir.indexOf('左') >= 0 ? -1 : 1);
  const at = (u) => { const e = ease(u); return [sv * e * tr.v * TAU, sl * e * tr.l * TAU, sh * e * tr.h * TAU, e]; };
  x.strokeStyle = '#2c2c31'; x.lineWidth = 2; x.beginPath(); x.roundRect(62, 432, 592, 280, 18); x.stroke();
  const k = cyc / 1.6;
  if (k > 0 && k < 1) [.05, .10, .15].forEach((d, i) => { const g = at(k - d); phone3d(x, 358, 572, 190, g[0], g[1], g[2], [.32, .2, .1][i]); });
  const cur = at(k); phone3d(x, 358, 572, 190, cur[0], cur[1], cur[2], 0);
  const ax = [tr.v ? '縦' : '', tr.l ? '横' : '', tr.h ? '水平' : ''].filter(Boolean);
  const kind = ax.length === 3 ? '3軸すべて' : ax.length === 2 ? ax[0] + '回転＋' + ax[1] + 'のひねり' : ax[0] + '回転';
  x.textAlign = 'left'; x.fillStyle = '#9b9b94'; x.font = '600 26px ' + F; x.fillText(kind, 84, 474);
  const tags = [tr.c ? 'クリーン' : '', tr.s ? 'スティック' : ''].filter(Boolean).join('・');
  if (tags) { x.fillStyle = t2col(card); x.font = '700 24px ' + F; x.fillText(tags, 84, 506); }
  x.fillStyle = TIER[card.tier].col; x.font = '800 40px ' + F; x.textAlign = 'right'; x.fillText('×' + (cur[3] * tot).toFixed(1), 630, 694);
  const brk = [tr.v ? '縦 ' + tr.v.toFixed(1) : '', tr.l ? '横 ' + tr.l.toFixed(1) : '', tr.h ? '水平 ' + tr.h.toFixed(1) : ''].filter(Boolean).join('・');
  const rows = [['向き', tr.dir], ['回転の内訳', brk], ['合計', tot.toFixed(1) + ' 回転'], ['最高速度', (tr.rps || 2 + tot * .6).toFixed(1) + ' 回転/秒'], ['スコア', card.score + '点']];
  rows.forEach((r, i) => { const y = 754 + i * 46; x.fillStyle = '#9b9b94'; x.font = '600 25px ' + F; x.textAlign = 'left'; x.fillText(r[0], 62, y); x.fillStyle = '#f4f4f0'; x.font = '700 27px ' + F; x.textAlign = 'right'; x.fillText(r[1], 654, y); x.strokeStyle = '#26262b'; x.lineWidth = 1; x.beginPath(); x.moveTo(62, y + 14); x.lineTo(654, y + 14); x.stroke(); });
  gl.activeTexture(gl.TEXTURE4);
  if (!backTex) backTex = tex(4, backCv); else { gl.bindTexture(gl.TEXTURE_2D, backTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, backCv); }
}
function plainArt(card) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 1028; const x = c.getContext('2d'), w = card.tier === 'white', t = card.tr;
  x.fillStyle = w ? '#eeeee8' : '#131315'; x.fillRect(0, 0, 768, 1028);
  x.strokeStyle = w ? 'rgba(17,17,17,.10)' : 'rgba(244,244,240,.10)'; x.lineWidth = 3;
  for (let r = 90; r < 700; r += 70) { x.beginPath(); x.arc(384, 430, r, 0, 7); x.stroke(); }
  const TAU = Math.PI * 2, k = .37;
  if (w) { x.fillStyle = 'rgba(17,17,17,.12)'; x.beginPath(); x.ellipse(384, 700, 150, 26, 0, 0, 7); x.fill(); }
  phone3d(x, 384, 430, 420, t.sv * k * Math.min(t.v, 1) * TAU + .25, t.sl * k * Math.min(t.l, 1) * TAU - .35, t.sh * k * Math.min(t.h, 1) * TAU + .2, 0);
  return c;
}
const clear = document.createElement('canvas'); clear.width = clear.height = 2;
const slots = [null, null, null];
function put(unit, src) { if (slots[unit]) gl.deleteTexture(slots[unit]); slots[unit] = tex(unit, src); }
let cur = 0, holoV = 1, dimV = .15, loading = 0, hoffV = [0, 0];
async function show(i) {
  cur = (i + CARDS.length) % CARDS.length; const card = CARDS[cur], my = ++loading;
  $id('cnt').textContent = (cur + 1) + ' / ' + CARDS.length;
  try {
    if (card.tier === 'white' || card.tier === 'black') { put(0, plainArt(card)); put(1, clear); put(2, clear); }
    else if (card.tier === 'silver') {
      const b = await load(BASE + 'cards/' + card.id + '.webp'); if (my !== loading) return;
      put(0, b); put(1, clear); put(2, clear);
    } else {
      const [b, m, f] = await Promise.all(['bg', 'mid', 'fg'].map(k => load(BASE + 'cards/' + card.id + '_' + k + '.webp'))); if (my !== loading) return;
      put(0, b); put(1, m); put(2, f);
    }
    msg.textContent = '';
  } catch (e) { msg.textContent = '画像を読み込めませんでした'; return; }
  drawUi(card);
  const flat = card.tier === 'silver' || card.tier === 'white' || card.tier === 'black';
  holoV = flat && !card.up ? 0 : 1; dimV = flat ? 0 : (card.dim == null ? .15 : card.dim);
  legendT = (card.tier === 'legend' || card.tier === 'secret') ? 1 : 0; legend = legendT; hoffV = card.off || [0, 0];
  flipT = 0; flipV = 0; $id('share').classList.remove('on');
  drawBack(card, 0);
  ready = true; intro();
}

let W = 0, H = 0, C = [1, 1];
function resize() {
  const d = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.round(innerWidth * d); H = Math.round(innerHeight * d); cv.width = W; cv.height = H; gl.viewport(0, 0, W, H);
  const hw = Math.min(W * .40, H * .37 * .716);
  C = [hw, hw / .716];
}
on(window, 'resize', resize); resize();

// tilt: sensor if available, pointer otherwise, slow idle sway when neither moves
const tilt = { x: 0, y: 0, tx: 0, ty: 0, b0: null, g0: null, last: 0 };
let oriAt = 0;
// 傾きは2通りで受ける。向きのセンサー（deviceorientation）が届かない端末では、
// ゲーム本体で確実に届いている動きのセンサー（重力の向き）から傾きを出す。
function onMot(e) {
  const g = e.accelerationIncludingGravity; if (!g || g.x == null || performance.now() - oriAt < 1000) return;
  const k = (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') ? 1 : -1;   // iOSとAndroidで符号が逆
  const cl = (v) => Math.max(-1, Math.min(1, v));
  onOri({ gamma: Math.asin(cl(k * g.x / 9.81)) * 57.3, beta: Math.asin(cl(-k * g.y / 9.81)) * 57.3, fromMotion: true });
}
function onOri(e) {
  if (e.beta == null || e.gamma == null) return;
  if (!e.fromMotion) oriAt = performance.now();
  if (tilt.b0 == null) { tilt.b0 = e.beta; tilt.g0 = e.gamma; }
  tilt.b0 += (e.beta - tilt.b0) * .004; tilt.g0 += (e.gamma - tilt.g0) * .004;   // slowly re-centre on how the phone is held
  tilt.tx = Math.max(-1, Math.min(1, (e.gamma - tilt.g0) / 22));
  tilt.ty = Math.max(-1, Math.min(1, (e.beta - tilt.b0) / 22));
  tilt.last = performance.now();
}
function onPtr(e) {
  const t = e.touches ? e.touches[0] : e; if (!t) return;
  tilt.tx = Math.max(-1, Math.min(1, (t.clientX / innerWidth - .5) * 2.2));
  tilt.ty = Math.max(-1, Math.min(1, (t.clientY / innerHeight - .5) * 2.2));
  tilt.last = performance.now();
}
on(window, 'mousemove', onPtr); cv.addEventListener('touchmove', onPtr, { passive: true });

let legend = 0, legendT = 0, t0 = 0, started = false, ready = false, flipT = 0, flipV = 0, shareReq = false;
function intro() { t0 = performance.now(); }
function frame(now) {
  if (dead) return;
  requestAnimationFrame(frame);
  if (!started || !ready) return;
  const t = (now - t0) / 1000;
  if (now - tilt.last > 2500) { tilt.tx = Math.sin(now / 1300) * .55; tilt.ty = Math.cos(now / 1700) * .45; }
  tilt.x += (tilt.tx - tilt.x) * .12; tilt.y += (tilt.ty - tilt.y) * .12;
  legend += (legendT - legend) * .08;
  flipV += (flipT - flipV) * .16; if (Math.abs(flipT - flipV) < .002) flipV = flipT;
  if (flipV > .02) drawBack(CARDS[cur], now);
  // entrance: spins in small, slams down, debris bursts out
  const HIT = .62; let sc = 1, rot = 0, flash = 0, sx = 0, sy = 0, burst = 1;
  if (t < HIT) { const k = t / HIT; sc = .16 + .5 * k * k + 1.25 * Math.pow(k, 9); rot = (1 - k) * (1 - k) * 15; burst = .4; }
  else { const k = t - HIT; sc = 1 + .9 * Math.exp(-k * 16); flash = .95 * Math.exp(-k * 9); const a = Math.exp(-k * 7) * C[0] * .09; sx = Math.sin(k * 70) * a; sy = Math.cos(k * 57) * a; burst = .4 + .6 * (1 - Math.exp(-k * 9)); }
  // the shared image is the front of the card at a fixed tilt, whatever is on screen right now
  const shot = shareReq; shareReq = false;
  if (shot) { sc = 1; rot = 0; flash = 0; sx = 0; sy = 0; burst = 1; }
  gl.uniform1f(U.flip, shot ? 0 : flipV); gl.uniform2f(U.hoff, hoffV[0], hoffV[1]);
  gl.uniform2f(U.R, W, H); gl.uniform2f(U.C, C[0], C[1]); gl.uniform2f(U.T, shot ? .28 : tilt.x, shot ? -.18 : tilt.y);
  gl.uniform1f(U.time, now / 1000); gl.uniform1f(U.legend, legend); gl.uniform1f(U.holo, holoV); gl.uniform1f(U.dim, dimV);
  gl.uniform1f(U.sc, sc); gl.uniform1f(U.rot, rot); gl.uniform1f(U.flash, flash); gl.uniform2f(U.shake, sx, sy); gl.uniform1f(U.burst, burst);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  if (shot) cv.toBlob(sendShare, 'image/jpeg', .9);
}

gl.uniform1i(U.bg, 0); gl.uniform1i(U.mid, 1); gl.uniform1i(U.fg, 2); gl.uniform1i(U.ui, 3); gl.uniform1i(U.back, 4);
const want = Q.get('c');
show(Math.max(0, CARDS.findIndex(c => c.id === want)));
requestAnimationFrame(frame);

$id('go').addEventListener('click', async () => {
  try {
    if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') msg.textContent = '傾きの許可がないので、指でなぞって動かしてください';
    }
  } catch (e) { msg.textContent = '傾きを使えないので、指でなぞって動かしてください'; }
  on(window, 'deviceorientation', onOri); on(window, 'devicemotion', onMot);
  $id('start').style.display = 'none';
  started = true; intro();
});
$id('again').addEventListener('click', intro);
// tap the card to turn it over; a drag only tilts it
let downAt = null;
cv.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
cv.addEventListener('pointerup', e => {
  if (!downAt || !ready) return; const d = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]); downAt = null;
  if (d > 12) return;
  flipT = flipT ? 0 : 1; $id('share').classList.toggle('on', !!flipT);
});
function shareText() { const c = CARDS[cur]; return c.name.join('・') + '　' + (c.score || '12,480') + '点\n' + TIER[c.tier].label + '（' + c.rare + '）\n#スマホフリップ'; }
function sendShare(blob) {
  const text = shareText(), file = blob && new File([blob], 'sumaho-flip-card.jpg', { type: 'image/jpeg' });
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], text }).catch(() => {});
  else if (navigator.share) navigator.share({ text }).catch(() => {});
  else window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text), '_blank');
}
$id('share').addEventListener('click', () => { shareReq = true; });
$id('prev').addEventListener('click', () => show(cur - 1));
$id('next').addEventListener('click', () => show(cur + 1));
if (EMBED) {
  for (const id of ['start', 'prev', 'next', 'cnt']) $id(id).style.display = 'none';
  const cl = $id('close'); cl.hidden = false;
  cl.addEventListener('click', () => { if (onClose) onClose(); });
  on(window, 'deviceorientation', onOri); on(window, 'devicemotion', onMot); started = true;
}
window.__holo = { onMot, onOri, tilt, show, intro, CARDS, flip: (v) => { flipT = v; flipV = v; $id('share').classList.toggle('on', !!v); }, shareText, setTime: (s) => { t0 = performance.now() - s * 1000; } };

  return () => { dead = true; offs.forEach(f => f()); try { const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); } catch (e) {} };
}
