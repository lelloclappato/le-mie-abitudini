// Effetti grafici di "Oggi", ispirati ai componenti di Kokonut UI (kokonutui.com, licenza MIT),
// rifatti in JavaScript semplice:
//  - anelli di attività (Apple Activity Card): un anello per ogni abitudine del giorno, che si disegna
//    contando, fa un secondo giro oltre l'obiettivo e "pulsa" quando lo raggiunge;
//  - liquido (Liquid Gauge): le abitudini a quantità si riempiono come un bicchiere, con onde e bollicine;
//  - spunta disegnata con uno scoppio di particelle (Particle Button) quando completi un'abitudine;
//  - indicatore che scivola tra le schede in basso (Swipe Tabs) e, all'apertura, schede che entrano in sequenza.
//
// render() riscrive tutto l'HTML a ogni tocco: per non far ripartire le animazioni da zero,
// qui si ricorda lo stato di ogni effetto (per abitudine) e monta() lo riaggancia ai nuovi elementi.

const riduci = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOut = t => 1 - Math.pow(1 - t, 4);
const vibra = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

// ---------- colori delle abitudini ----------
// Ogni abitudine ha un colore (per posizione nell'elenco): classi .hc0 … .hc5 in style.css.
export const N_COLORI = 6;
export const classeColore = i => 'hc' + (i % N_COLORI);

// ---------- anelli ----------
const ANELLO = 144;          // lato dell'SVG, px
const MAX_ANELLI = 6;

// Spessore e distanza degli anelli in base a quanti sono, per farli stare tutti.
function misure(n) {
  const tratto = n <= 2 ? 16 : n === 3 ? 14 : n === 4 ? 12 : n === 5 ? 10 : 9;
  return { tratto, passo: tratto + (n <= 3 ? 4 : 3) };
}

// anelli = [{ id, nome, colore: 'hc2', p: avanzamento (1 = obiettivo) }], dal più esterno
export function anelliHTML(anelli, centro = '') {
  const lista = anelli.slice(0, MAX_ANELLI), { tratto, passo } = misure(lista.length), c = ANELLO / 2;
  const cerchi = lista.map((a, i) => {
    const r = c - tratto / 2 - 2 - i * passo, circ = 2 * Math.PI * r;
    const comune = `cx="${c}" cy="${c}" r="${r.toFixed(2)}" fill="none" stroke-width="${tratto}"`;
    return `<g class="anello ${a.colore}" data-anello="${a.id}" data-p="${a.p}" data-circ="${circ.toFixed(2)}">
      <title>${a.nome}: ${Math.round(a.p * 100)}%</title>
      <circle class="a-binario" ${comune}/>
      <circle class="a-base" ${comune} stroke-linecap="round" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${circ.toFixed(2)}"/>
      <circle class="a-giro" ${comune} stroke-linecap="round" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${circ.toFixed(2)}" style="opacity:0"/>
      <g class="a-testa" style="opacity:0"><circle cx="${c + r}" cy="${c}" r="${tratto / 2}" filter="url(#a-ombra)"/></g>
      <circle class="a-pulsa" cx="${c + r}" cy="${c}" r="${tratto / 2}" fill="none" stroke-width="2" style="opacity:0;transform-origin:${c + r}px ${c}px"/>
    </g>`;
  }).join('');
  return `<div class="anelli" style="width:${ANELLO}px;height:${ANELLO}px">
    <svg viewBox="0 0 ${ANELLO} ${ANELLO}" width="${ANELLO}" height="${ANELLO}" role="img" aria-label="Avanzamento di oggi, un anello per abitudine">
      <defs><filter id="a-ombra" x="-100%" y="-100%" width="300%" height="300%"><feDropShadow dx="0" dy="-2" stdDeviation="1.6" flood-color="#000" flood-opacity=".45"/></filter></defs>
      ${cerchi}
    </svg>${centro && lista.length <= 3 ? `<div class="anelli-centro">${centro}</div>` : ''}</div>`;
}

const mostrati = new Map(); // id anello → avanzamento disegnato l'ultima volta (per ripartire da lì)

// Disegna un fotogramma: p = avanzamento in giri. Oltre 1 il primo giro resta pieno
// e un secondo cerchio disegna l'eccesso, guidato da una "testa" con ombra (come sull'orologio).
function dipingi(g, p) {
  const circ = Number(g.dataset.circ);
  g.querySelector('.a-base').style.opacity = p > 0.004 ? 1 : 0; // a zero non resta il puntino della punta tonda
  g.querySelector('.a-base').setAttribute('stroke-dashoffset', (1 - Math.min(p, 1)) * circ);
  const oltre = p > 1, resto = oltre ? (p - Math.floor(p)) || 1 : 0;
  const giro = g.querySelector('.a-giro'), testa = g.querySelector('.a-testa');
  giro.setAttribute('stroke-dashoffset', (1 - resto) * circ);
  giro.style.opacity = oltre ? 1 : 0;
  testa.style.transform = `rotate(${resto * 360}deg)`;
  testa.style.opacity = oltre ? 1 : 0;
}

function animaAnelli(radice) {
  radice.querySelectorAll('[data-anello]').forEach((g, i) => {
    const id = g.dataset.anello, verso = clamp(Number(g.dataset.p) || 0, 0, 3);
    const da = mostrati.has(id) ? mostrati.get(id) : 0, prima = !mostrati.has(id);
    mostrati.set(id, verso);
    if (riduci() || da === verso) { dipingi(g, verso); return; }
    dipingi(g, da);
    const durata = 1200 + 600 * clamp(verso - 1, 0, 1), ritardo = prima ? i * 180 : 0;
    let inizio = null, pulsato = da >= 1;
    const passo = t => {
      if (!g.isConnected) return;
      if (inizio === null) inizio = t + ritardo;
      const k = clamp((t - inizio) / durata, 0, 1), p = da + (verso - da) * easeOut(k);
      dipingi(g, p);
      if (!pulsato && p >= 1) { // obiettivo raggiunto: la testa pulsa una volta in cima all'anello
        pulsato = true;
        g.querySelector('.a-pulsa').animate(
          [{ transform: 'scale(1)', opacity: .7 }, { transform: 'scale(2.6)', opacity: 0 }],
          { duration: 600, easing: 'cubic-bezier(.23,1,.32,1)' });
      }
      if (k < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  });
}

// ---------- liquido ----------
// La superficie è una fila di colonne unite da molle: ogni colonna oscilla intorno al livello
// e tira le vicine, così una spinta si propaga. Il livello segue il valore con una molla poco smorzata
// (supera un poco e si assesta, come un bicchiere versato). Le bollicine salgono mentre il livello cresce.
const COLONNE = 24, STEP = 1 / 120, SPREAD = 2600, RESTORE = 18, SMORZA = 2.2;
const RIGIDO = 90, SMORZA_LIV = 11, MAX_ONDA = 22, BORDO = 3, BOLLE = 10, RIPOSO = 0.02;

const liquidi = new Map(); // id abitudine → simulazione (sopravvive a render)

function nuovaSim(livello) {
  return {
    h: new Float64Array(COLONNE), v: new Float64Array(COLONNE), livello, vel: 0, target: livello,
    w: 0, hgt: 0, bolle: Array.from({ length: BOLLE }, () => ({ vivo: false })), nasci: 0, raf: 0, ultimo: 0, resto: 0, tempo: 0,
    el: null, liq: null, bordo: null, nodiBolle: []
  };
}

function poligono(s, alza) {
  const livY = s.hgt * (1 - s.livello / 100);
  let pts = '';
  for (let i = 0; i < COLONNE; i++) {
    const x = i / (COLONNE - 1) * s.w, y = clamp(livY + s.h[i] - alza, -40, s.hgt + 40);
    pts += `${x.toFixed(1)}px ${y.toFixed(1)}px,`;
  }
  return `polygon(${pts}${s.w}px ${s.hgt + 40}px,0px ${s.hgt + 40}px)`;
}

// Il bordo luminoso: una striscia sottile che segue la superficie (alta BORDO px).
function striscia(s) {
  const livY = s.hgt * (1 - s.livello / 100), su = [], giu = [];
  for (let i = 0; i < COLONNE; i++) {
    const x = (i / (COLONNE - 1) * s.w).toFixed(1), y = livY + s.h[i];
    su.push(`${x}px ${(y - BORDO / 2).toFixed(1)}px`);
    giu.unshift(`${x}px ${(y + BORDO / 2).toFixed(1)}px`);
  }
  return `polygon(${su.concat(giu).join(',')})`;
}

function disegnaLiquido(s) {
  if (!s.w || !s.liq) return;
  s.liq.style.clipPath = poligono(s, 0);
  s.bordo.style.clipPath = s.livello > 0.5 && s.livello < 99.5 ? striscia(s) : 'inset(100% 0 0 0)';
  s.bolle.forEach((b, i) => {
    const n = s.nodiBolle[i];
    if (!n) return;
    if (!b.vivo) { n.style.opacity = 0; return; }
    const ond = Math.sin(s.tempo * 7 + b.fase) * 2.5;
    n.style.opacity = 1;
    n.style.transform = `translate3d(${(b.x + ond - b.r).toFixed(1)}px,${(b.y - b.r).toFixed(1)}px,0) scale(${(b.r / 4).toFixed(3)})`;
  });
}

function passoSim(s) {
  const f = (s.target - s.livello) * RIGIDO - s.vel * SMORZA_LIV;
  s.vel += f * STEP; s.livello += s.vel * STEP;
  let energia = Math.abs(s.target - s.livello) + Math.abs(s.vel) * 0.1;
  for (let i = 0; i < COLONNE; i++) {
    const l = s.h[i > 0 ? i - 1 : i], r = s.h[i < COLONNE - 1 ? i + 1 : i];
    s.v[i] += ((l + r - 2 * s.h[i]) * SPREAD - s.h[i] * RESTORE - s.v[i] * SMORZA) * STEP;
  }
  for (let i = 0; i < COLONNE; i++) {
    s.h[i] = clamp(s.h[i] + s.v[i] * STEP, -MAX_ONDA, MAX_ONDA);
    energia = Math.max(energia, Math.abs(s.h[i]), Math.abs(s.v[i]) * 0.1);
  }
  s.tempo += STEP;
  return energia;
}

function bollicine(s, dt) {
  s.nasci += Math.max(0, s.vel) * 0.06 * dt;
  while (s.nasci >= 1) {
    s.nasci -= 1;
    const b = s.bolle.find(x => !x.vivo);
    if (!b) { s.nasci = 0; break; }
    Object.assign(b, { vivo: true, x: s.w * (0.1 + Math.random() * 0.8), y: s.hgt - 6, r: 1.5 + Math.random() * 2.5, vel: 60 + Math.random() * 70, fase: Math.random() * 6.3 });
  }
  const livY = s.hgt * (1 - s.livello / 100);
  let vive = 0;
  for (const b of s.bolle) {
    if (!b.vivo) continue;
    b.y -= b.vel * dt;
    const i = clamp(Math.round(b.x / s.w * (COLONNE - 1)), 0, COLONNE - 1);
    if (b.y - b.r <= livY + s.h[i]) { b.vivo = false; s.v[i] += b.r * 6; } // scoppia in superficie: piccola fossetta
    else vive++;
  }
  return vive;
}

function sveglia(s) {
  if (s.raf) return;
  const tick = now => {
    s.raf = 0;
    if (!s.el || !s.el.isConnected) { s.ultimo = 0; return; }
    const dt = s.ultimo ? Math.min((now - s.ultimo) / 1000, 0.05) : STEP;
    s.ultimo = now; s.resto += dt;
    let e = 0;
    while (s.resto >= STEP) { e = Math.max(e, passoSim(s)); s.resto -= STEP; }
    const vive = bollicine(s, dt);
    disegnaLiquido(s);
    if (vive > 0 || e > RIPOSO) s.raf = requestAnimationFrame(tick);
    else { s.ultimo = 0; s.livello = s.target; s.vel = 0; s.h.fill(0); s.v.fill(0); disegnaLiquido(s); }
  };
  s.raf = requestAnimationFrame(tick);
}

// Una spinta sulla superficie intorno alla posizione x (0..1).
function spingi(s, x, forza, raggio = 3) {
  const centro = x * (COLONNE - 1);
  for (let i = 0; i < COLONNE; i++) {
    const k = 1 - Math.abs(i - centro) / raggio;
    if (k > 0) s.v[i] += forza * k;
  }
}

function montaLiquidi(radice) {
  radice.querySelectorAll('[data-liquido]').forEach(el => {
    const id = el.dataset.liquido, livello = clamp(Number(el.dataset.livello) || 0, 0, 100);
    let s = liquidi.get(id);
    const nuovo = !s;
    if (nuovo) { s = nuovaSim(riduci() ? livello : 0); liquidi.set(id, s); }
    s.el = el; s.liq = el.querySelector('.l-corpo'); s.bordo = el.querySelector('.l-bordo');
    s.nodiBolle = [...el.querySelectorAll('.l-bolla')];
    s.w = el.clientWidth; s.hgt = el.clientHeight;
    const prima = s.target;
    s.target = livello;
    if (riduci()) { s.livello = livello; s.vel = 0; disegnaLiquido(s); return; }
    if (!nuovo && livello !== prima) spingi(s, 0.5, livello > prima ? 160 : -120, 5); // un'onda quando cambia
    disegnaLiquido(s);
    if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
    sveglia(s);
  });
}

// Il dito che scorre sul liquido lo smuove (solo un effetto: il valore si cambia con + e −).
function agitaLiquido(e) {
  const el = e.target.closest && e.target.closest('[data-liquido]');
  if (!el || riduci()) return;
  const s = liquidi.get(el.dataset.liquido);
  if (!s) return;
  const rect = el.getBoundingClientRect(), x = (e.clientX - rect.left) / rect.width;
  const dx = s.px === undefined ? 0 : e.clientX - s.px;
  s.px = e.clientX;
  if (!dx || e.clientY - rect.top < rect.height * (1 - s.livello / 100) - 6) return;
  spingi(s, x, Math.abs(dx) * 14, 2);
  sveglia(s);
}

// ---------- scoppio di particelle ----------
let tela = null;
function scoppio(x, y, colore) {
  if (riduci()) return;
  if (!tela) {
    tela = document.createElement('canvas');
    tela.className = 'scoppio';
    tela.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tela);
  }
  const dpr = devicePixelRatio || 1;
  tela.width = innerWidth * dpr; tela.height = innerHeight * dpr;
  const ctx = tela.getContext('2d');
  ctx.scale(dpr, dpr);
  const pezzi = Array.from({ length: 16 }, (_, i) => {
    const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.3, v = 120 + Math.random() * 160;
    return { x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v - 80, r: 1.5 + Math.random() * 2, vita: 1, forma: i % 3 };
  });
  let ultimo = performance.now();
  const passo = now => {
    const dt = Math.min((now - ultimo) / 1000, 0.05); ultimo = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let vivi = 0;
    for (const p of pezzi) {
      if (p.vita <= 0) continue;
      vivi++;
      p.vx *= 0.92; p.vy = p.vy * 0.92 + 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vita -= dt * 1.6;
      ctx.globalAlpha = clamp(p.vita, 0, 1);
      ctx.fillStyle = colore;
      ctx.beginPath();
      if (p.forma === 0) ctx.arc(p.x, p.y, p.r, 0, 7);
      else ctx.rect(p.x - p.r, p.y - p.r / 2, p.r * 2, p.r);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (vivi) requestAnimationFrame(passo); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  };
  requestAnimationFrame(passo);
}

// ---------- completamenti ----------
// Si ricorda quali abitudini erano fatte nel giorno mostrato: quando una diventa fatta, festa.
let fatteViste = null, giornoVisto = null;
function festeggiaNuove(radice, giorno) {
  const ora = new Map([...radice.querySelectorAll('[data-fatta]')].map(el => [el.dataset.fatta, el]));
  const fatte = new Set([...ora].filter(([, el]) => el.dataset.stato === '1').map(([id]) => id));
  if (fatteViste && giornoVisto === giorno) {
    for (const id of fatte) {
      if (fatteViste.has(id)) continue;
      const el = ora.get(id), bersaglio = el.querySelector('.check, .val') || el;
      el.classList.add('appena');
      const r = bersaglio.getBoundingClientRect();
      scoppio(r.left + r.width / 2, r.top + r.height / 2, getComputedStyle(el).getPropertyValue('--hc').trim() || '#2dd4bf');
      vibra([8, 30, 12]);
    }
  }
  fatteViste = fatte; giornoVisto = giorno;
}

// ---------- schede in basso e ingresso ----------
let schedaVista = null;
function indicatore(animare) {
  const nav = document.querySelector('.tabs'), on = nav && nav.querySelector('button.on');
  if (!on) return;
  let ind = nav.querySelector('.tab-ind');
  if (!ind) { ind = document.createElement('span'); ind.className = 'tab-ind'; ind.setAttribute('aria-hidden', 'true'); nav.appendChild(ind); }
  const pill = on.querySelector('.pill-ico'), r = pill.getBoundingClientRect(), n = nav.getBoundingClientRect();
  if (!animare) ind.style.transition = 'none';
  ind.style.width = r.width + 'px'; ind.style.height = r.height + 'px';
  ind.style.transform = `translate(${r.left - n.left}px, ${r.top - n.top}px)`;
  if (!animare) { ind.offsetWidth; ind.style.transition = ''; }
  nav.classList.add('con-ind');
}

// Da chiamare dopo ogni render(): riaggancia gli effetti ai nuovi elementi.
export function monta(tab, giorno) {
  const app = document.getElementById('app');
  const cambioScheda = schedaVista !== tab;
  if (schedaVista === null && !riduci()) { // una sola entrata, all'apertura
    [...app.children].forEach((el, i) => { el.style.setProperty('--i', Math.min(i, 10)); el.classList.add('entra'); });
  }
  indicatore(schedaVista !== null && cambioScheda);
  schedaVista = tab;
  if (tab !== 'oggi') { fatteViste = null; return; }
  animaAnelli(app);
  montaLiquidi(app);
  festeggiaNuove(app, giorno);
}

addEventListener('pointermove', agitaLiquido, { passive: true });
addEventListener('resize', () => { indicatore(false); for (const s of liquidi.values()) if (s.el && s.el.isConnected) { s.w = s.el.clientWidth; s.hgt = s.el.clientHeight; disegnaLiquido(s); } });
