// Le tre schermate (Oggi, Statistiche, Abitudini) e la barra in basso.
// Ogni funzione "view..." restituisce un pezzo di HTML come testo;
// render() lo inserisce nella pagina. I pulsanti hanno un attributo data-act
// che dice cosa fare al tocco: lo legge app.js.
import { keyOf, todayKey, dateOf, addDays, weekStart, fmt, esc, DAYS_FULL, MONTHS, APP_VERSION } from './utili.js';
import { data, getVal, getJournal, migrationNote } from './dati.js';
import { scheduled, isDone, serieAbitudine, serieComplessiva, percentuale, percentualeComplessiva, piuCostante, livelloGiorno, umoreEAbitudini, daysLabel, soglia, necessarie, progressoObiettivo, recuperoDelGiorno } from './calcoli.js';
import { citazioneDelGiorno, fraseMotivazionale, PILLOLE, domandaDelGiorno } from './frasi.js';
import { controllaObiettivo, daFesteggiare, prossimaProposta } from './obiettivo.js';
import { viewTraguardi, avvisoGiornoSalvato } from './gioco/vista.js';
import { giorniSalvagente } from './calcoli.js';
import { cardGoogle, cardImpegni } from './google/vista.js';
import { ui } from './stato.js';
import { icon } from './icone.js';
import { hasPrimaImport } from './backup.js';
import { isInstallata, isIOS, puoInstallare } from './pwa.js';
import { permesso, aggiornaBadge } from './promemoria.js';
import { attive, pushSupportate } from './notifiche.js';
import { sincro } from './sincronizzazione.js';
import { monta, anelliHTML, classeColore } from './effetti.js';
import { quandoTesto } from './sincro/sincro.js';

const TABS = [['oggi', 'check', 'Oggi'], ['diario', 'pencil', 'Diario'], ['stat', 'chart', 'Statistiche'], ['gioco', 'trophy', 'Traguardi'], ['hab', 'settings', 'Abitudini']];

// i 5 livelli dell'umore: il numero (1-5) è quello che viene salvato
export const UMORI = ['Pessima', 'Giù', 'Così così', 'Bene', 'Ottima'];

export function render() {
  // render() sostituisce tutto l'HTML: ci segniamo quale pulsante aveva il focus
  // (chi usa la tastiera o un lettore di schermo) per rimetterlo sullo stesso pulsante dopo.
  const a = document.activeElement;
  const focusSel = a && a.dataset && a.dataset.act
    ? `[data-act="${a.dataset.act}"]` + (a.dataset.id ? `[data-id="${a.dataset.id}"]` : '') + (a.dataset.n ? `[data-n="${a.dataset.n}"]` : '')
    : null;

  controllaObiettivo(); // se l'obiettivo di serie è stato raggiunto, lo registra prima di disegnare
  const viste = { oggi: viewOggi, diario: viewDiario, stat: viewStat, gioco: viewGioco, hab: viewHabits };
  document.getElementById('app').innerHTML = viste[ui.tab]();
  document.getElementById('tabs').innerHTML = TABS.map(([id, ic, l]) =>
    `<button data-act="tab" data-id="${id}" class="${ui.tab === id ? 'on' : ''}" ${ui.tab === id ? 'aria-current="page"' : ''}>
      <span class="pill-ico">${icon(ic)}</span>${l}</button>`).join('');

  if (focusSel) {
    let el = document.querySelector(focusSel);
    // se nel frattempo è disattivato (es. "−" arrivati a zero), si passa a un pulsante vicino
    if (el && el.disabled) el = el.parentElement.querySelector('button:not(:disabled)');
    if (el) el.focus();
  }
  aggiornaBadge(); // numero sull'icona dell'app = abitudini che mancano oggi
  monta(ui.tab, ui.viewKey); // anelli, liquido, spunte e schede animate (effetti.js)
}

// Fa leggere un breve messaggio ai lettori di schermo (la zona #annuncio in index.html è invisibile).
export function annuncia(msg) {
  const el = document.getElementById('annuncio');
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 50); // svuotare e riscrivere fa ripetere anche lo stesso messaggio
}

// ---------- telefono e computer (sincronizzazione con Google Drive) ----------
function cardSincro() {
  if (!sincro.disponibile) return '';
  const s = sincro.stato();
  let body;
  if (s.fase === 'spento') {
    body = `<p class="muted" style="margin:6px 0 0">Accedi con Google per avere le stesse abitudini sul telefono e sul computer. I dati vanno in una
      cartella nascosta del tuo Google Drive, riservata a queste app: non vedono gli altri tuoi file.</p>
      <button class="btn block" data-act="sCollega">${icon('cloud', 20)}Accedi con Google</button>`;
  } else {
    const riga = s.fase === 'in-corso' ? 'Sincronizzo…'
      : s.fase === 'errore' ? esc(s.errore)
      : s.fase === 'da-riconnettere' ? `L’accesso a Google è scaduto (dura un’ora)${sincro.daInviare() ? ': ci sono modifiche da inviare' : ''}.`
      : s.ultima ? `Sincronizzato ${quandoTesto(s.ultima)}.` : '';
    body = `${s.email ? `<p class="muted" style="margin:6px 0 0">Collegato come <strong>${esc(s.email)}</strong>. Usa lo stesso account sugli altri dispositivi.</p>` : ''}
      ${riga ? `<p style="margin:8px 0 0;font-weight:600" role="status">${riga}</p>` : ''}
      <button class="btn sec block" data-act="sOra" ${s.fase === 'in-corso' ? 'disabled' : ''}>${icon('refresh', 20)}Sincronizza adesso</button>
      <button class="linkbtn" data-act="sScollega">Scollega questo dispositivo</button>`;
  }
  return `<h2>Telefono e computer</h2><div class="card">${body}</div>`;
}

// ---------- avvisi ----------
function banner(text, act, btn) {
  return `<div class="banner" role="status"><span>${text}</span><button class="linkbtn" data-act="${act}">${btn}</button></div>`;
}
// dopo che i dati sono stati spostati da una versione precedente dell'app
function migrationBanner() {
  return migrationNote ? banner(esc(migrationNote), 'dismissNote', 'Ok') : '';
}
// se non si fa un backup da più di 30 giorni
function backupBanner() {
  if (!Object.keys(data.logs).length) return '';
  const last = data.lastBackup ? dateOf(data.lastBackup) : null;
  const days = last ? Math.floor((Date.now() - last) / 864e5) : 999;
  if (days < 30) return '';
  return banner(`Non fai un backup ${last ? 'da ' + days + ' giorni' : 'da sempre'}. I dati sono solo su questo dispositivo.`, 'export', 'Esporta ora');
}

// messaggio quando non c'è niente da mostrare, con icona e (se serve) un pulsante
function empty(ic, title, text, btn) {
  return `<div class="empty">${icon(ic, 40)}<strong>${title}</strong><p>${text}</p>${btn || ''}</div>`;
}

// ---------- Oggi ----------
// colore dell'abitudine (per posizione nell'elenco): anello, liquido e spunta usano lo stesso
const colore = h => classeColore(Math.max(0, data.habits.indexOf(h)));

// avanzamento di un'abitudine nel giorno mostrato: 1 = obiettivo raggiunto, oltre 1 = di più
function avanzamento(h) {
  if (h.type === 'check') return isDone(data, h, ui.viewKey) ? 1 : 0;
  const tot = h.target + recuperoDelGiorno(data, h, ui.viewKey).recupero;
  return tot > 0 ? getVal(h.id, ui.viewKey) / tot : 0;
}
// Oggi fa una cosa sola: vedere e spuntare le abitudini del giorno.
// Diario, pianta, obiettivo e medaglie hanno le loro schede.
function viewOggi() {
  const d = dateOf(ui.viewKey), isToday = ui.viewKey === todayKey();
  const list = data.habits.filter(h => scheduled(h, d));
  const hidden = data.habits.length - list.length;
  const doneN = list.filter(h => isDone(data, h, ui.viewKey)).length;
  let html = intestazioneGiorno(isToday ? 'Oggi' : null);
  html += migrationBanner() + backupBanner();
  if (!isToday) html += avvisoGiornoSalvato(ui.viewKey);
  if (isToday && data.habits.length) html += cardFesta() + heroSerie(doneN, list);
  else if (list.length) html += `<p class="muted num" style="margin:8px 0 4px">${doneN} di ${list.length} completate</p>`;

  if (!data.habits.length) {
    html += empty('sprout', 'Nessuna abitudine, per ora',
      'Aggiungi la prima: può essere piccola, come bere un bicchiere d’acqua.',
      `<button class="btn" data-act="newFromEmpty">${icon('plus', 20)}Crea un’abitudine</button>`);
  } else if (!list.length) {
    html += empty('calendarOff', 'Giorno libero', 'Nessuna abitudine è prevista per questo giorno.');
  }
  for (const h of list) html += cardOggi(h);
  if (hidden > 0 && list.length) html += `<p class="muted" style="text-align:center">${hidden} ${hidden === 1 ? 'abitudine non prevista' : 'abitudini non previste'} in questo giorno</p>`;
  if (isToday) html += cardImpegni();
  return html;
}

// Titolo e barra per cambiare giorno, uguali in Oggi e Diario.
function intestazioneGiorno(titoloOggi) {
  const d = dateOf(ui.viewKey), isToday = ui.viewKey === todayKey();
  const label = titoloOggi || (isToday ? 'Oggi' : ui.viewKey === keyOf(addDays(new Date(), -1)) ? 'Ieri' : DAYS_FULL[d.getDay()]);
  let html = `<h1>${label}</h1>
  ${sincro.stato().fase === 'da-riconnettere' ? banner(sincro.daInviare() ? 'Hai modifiche da sincronizzare.' : 'Sincronizza per vedere le novità dagli altri dispositivi.', 'sOra', 'Sincronizza') : ''}
  <div class="datebar">
    <button class="ibtn" data-act="day" data-n="-1" aria-label="Giorno prima">${icon('chevronLeft')}</button>
    <div class="d">${DAYS_FULL[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}</div>
    <button class="ibtn" data-act="day" data-n="1" aria-label="Giorno dopo" ${isToday ? 'disabled' : ''}>${icon('chevronRight')}</button>
  </div>`;
  if (!isToday) html += `<button class="btn sec block" data-act="goToday" style="margin:0 0 6px">Torna a oggi</button>`;
  return html;
}

// ---------- Diario ----------
// Umore, nota, tre cose belle e la citazione del giorno. Di sera il titolo diventa "Com'è andata oggi?".
function viewDiario() {
  const isToday = ui.viewKey === todayKey(), sera = isToday && new Date().getHours() >= 19;
  let html = intestazioneGiorno('Diario');
  if (isToday && data.habits.length) {
    const d = dateOf(ui.viewKey), list = data.habits.filter(h => scheduled(h, d));
    const fatte = list.filter(h => isDone(data, h, ui.viewKey)), tot = list.length;
    const frase = fraseMotivazionale({ previste: tot, fatte: fatte.length, servono: necessarie(tot, soglia(data)),
      mancanti: list.filter(h => !fatte.includes(h)).map(h => h.name), serie: serieComplessiva(data).attuale, ora: new Date().getHours(), chiaveGiorno: todayKey() });
    if (frase) html += `<p class="diario-frase">${esc(frase)}</p>`;
  }
  return html + cardDiario(sera) + cardCitazione();
}

// ---------- Traguardi ----------
// In cima l'obiettivo di serie; sotto pianta, salvagente e medaglie (gioco/vista.js).
function viewGioco() {
  const t = viewTraguardi(), fine = t.indexOf('</h1>') + 5;
  if (!data.habits.length) return t;
  const obiettivo = progressoObiettivo(data) ? `<section class="card" aria-label="Obiettivo di serie">${rigaObiettivo()}</section>` : rigaObiettivo();
  return t.slice(0, fine) + obiettivo + t.slice(fine);
}

// Nota e umore del giorno mostrato. Entrambi facoltativi.
// La nota si salva da sola mentre scrivi (vedi app.js), non serve un pulsante.
// Diario del giorno: umore, una nota (con la domanda del giorno) e tre cose belle. Tutto facoltativo.
// Di sera (sera = true) è in evidenza e ha il titolo "Com'è andata oggi?".
function cardDiario(sera) {
  const g = getJournal(ui.viewKey), domanda = domandaDelGiorno(ui.viewKey), belle = g.belle || [];
  const moods = UMORI.map((l, i) => {
    const v = i + 1, on = g.mood === v;
    return `<button class="mood ${on ? 'on' : ''}" data-act="mood" data-v="${v}" aria-pressed="${on}">${icon('mood' + v, 28)}<span>${l}</span></button>`;
  }).join('');
  return `<section class="card diario${sera ? ' sera' : ''}" aria-labelledby="diario-t">
    <h2 id="diario-t" style="margin:0 0 2px">${sera ? 'Com’è andata oggi?' : 'Diario del giorno'}</h2>
    <div class="muted small">${sera ? 'Prima di chiudere la giornata, due righe per te. Tutto facoltativo.' : 'Facoltativo: umore, una nota e le cose belle della giornata.'}</div>
    <div class="moods" role="group" aria-label="Umore della giornata">${moods}</div>
    <label for="nota-giorno" class="domanda">${icon('pencil', 16)}${esc(domanda)}</label>
    <textarea id="nota-giorno" rows="${sera ? 4 : 3}" maxlength="1000" placeholder="Scrivi qui (si salva da solo)">${esc(g.note || '')}</textarea>
    <fieldset class="belle"><legend>Tre cose belle di oggi</legend>
      ${[0, 1, 2].map(i => `<label class="sr-only" for="bella-${i}">Cosa bella numero ${i + 1}</label>
        <input type="text" id="bella-${i}" data-bella="${i}" maxlength="80" value="${esc(belle[i] || '')}" placeholder="${['es. un caffè con un’amica', 'es. il sole sul balcone', 'es. ho finito un capitolo'][i]}" autocomplete="off">`).join('')}
    </fieldset>
    <button class="linkbtn" data-act="diarioApri">Rileggi il diario</button>
  </section>`;
}

// Riquadro in cima a "Oggi": la serie complessiva (giorni di fila con abbastanza abitudini fatte,
// secondo la soglia scelta: tutte o circa l'80%), quante ne mancano per continuarla,
// l'avanzamento di oggi e una frase di incoraggiamento. I messaggi incoraggiano, non rimproverano.
function heroSerie(doneN, list) {
  const tot = list.length;
  const { attuale, migliore } = serieComplessiva(data);
  const servono = necessarie(tot, soglia(data)), manca = Math.max(0, servono - doneN);
  const perfetta = tot > 0 && doneN === tot;
  let sotto;
  if (!tot) sotto = 'Oggi niente in programma: la serie resta al sicuro.';
  else if (perfetta) sotto = 'La serie è salva: oggi hai fatto tutto.';
  else if (!manca) sotto = `Serie salva. Ne ${tot - doneN === 1 ? 'manca 1' : 'mancano ' + (tot - doneN)} per la giornata perfetta.`;
  else sotto = `Ne ${manca === 1 ? 'manca' : 'mancano'} <strong class="num">${manca}</strong> per ${attuale > 0 ? `continuare la serie (sale a ${attuale + 1})` : 'iniziare una nuova serie'}.`;
  // un anello per abitudine (al massimo 6), come gli anelli di attività dell'orologio;
  // il colore di ogni anello è lo stesso del pallino accanto al nome dell'abitudine
  const anelli = tot ? anelliHTML(list.map(h => ({ id: h.id, nome: esc(h.name), colore: colore(h), p: avanzamento(h) })),
    `<b class="num">${doneN}</b><small>di ${tot}</small>`) : '';
  return `<section class="card hero" aria-label="Serie complessiva">
    <div class="hero-top">
      ${anelli}
      <div class="grow hero-dati">
        <div class="hero-serie"><span class="hero-ico">${icon('flame', 22)}</span><b class="num">${attuale}</b></div>
        <div class="hero-num">${attuale === 1 ? 'giorno' : 'giorni'} di fila</div>
        <div class="muted small">${migliore > attuale ? `Record: ${migliore}` : attuale > 0 ? 'È il tuo record' : ''}</div>
        ${tot ? `<div class="hero-oggi num">${doneN} di ${tot} completate</div>` : ''}
      </div>
    </div>
    <p class="hero-manca">${sotto}</p>
  </section>`;
}

// Dentro il riquadro della serie: l'obiettivo in corso, oppure l'invito a sceglierne uno.
function rigaObiettivo() {
  const p = progressoObiettivo(data);
  if (!p) return `<button class="goal-cta" data-act="goalOpen">${icon('target', 20)}<span><b>Scegli un obiettivo di serie</b><small>Un traguardo in giorni, con un premio alla fine</small></span></button>`;
  const premio = data.obiettivo.premio;
  return `<div class="goal">
    <div class="row">${icon('target', 20)}<div class="grow"><b>Obiettivo: <span class="num">${p.fatti} di ${p.giorni}</span> giorni</b>
      <div class="muted small">${p.fatti === 0 ? 'Si parte! Ogni giorno completo è un passo verso il traguardo.' : `Ne ${p.manca === 1 ? 'manca 1' : 'mancano ' + p.manca}.`}</div></div>
      <button class="linkbtn" data-act="goalOpen" aria-label="Modifica l’obiettivo">Modifica</button></div>
    <div class="bar gold" aria-hidden="true"><i style="width:${Math.round(p.fatti / p.giorni * 100)}%"></i></div>
    <div class="goal-premio">${icon(premio ? 'gift' : 'lightbulb', 16)}<span>${premio ? `Premio: <strong>${esc(premio)}</strong>` : 'Premio: una pillola di saggezza'}</span></div>
  </div>`;
}

// Festa per un obiettivo appena raggiunto (resta finché non tocchi un pulsante).
function cardFesta() {
  const t = daFesteggiare();
  if (!t) return '';
  const pill = t.pillola !== null ? PILLOLE[t.pillola % PILLOLE.length] : null;
  return `<section class="card festa" role="status" aria-labelledby="festa-t">
    <div class="festa-ico">${icon('trophy', 32)}</div>
    <h2 id="festa-t">Obiettivo raggiunto!</h2>
    <p class="festa-num"><b class="num">${t.giorni}</b> giorni di fila</p>
    ${pill
      ? `<p><strong>La tua pillola di saggezza:</strong> ${esc(pill.testo)}${pill.fonte ? ` <span class="muted">(${esc(pill.fonte)})</span>` : ''}</p>`
      : `<p>Il tuo premio: <strong>${esc(t.premio)}</strong>. Te lo sei guadagnato, goditelo!</p>`}
    <button class="btn block" data-act="festaNuovo">Nuovo obiettivo (${prossimaProposta()} giorni?)</button>
    <button class="btn sec block" data-act="festaOk">Chiudi</button>
  </section>`;
}

// Citazione del giorno: cambia ogni giorno (anche guardando i giorni passati).
function cardCitazione() {
  const c = citazioneDelGiorno(ui.viewKey);
  return `<figure class="card citazione">
    <blockquote>«${esc(c.testo)}»</blockquote>
    <figcaption>— ${esc(c.autore)}${c.fonte ? `, <cite>${esc(c.fonte)}</cite>` : ''}</figcaption>
  </figure>`;
}

// scheda di una singola abitudine in "Oggi"
function cardOggi(h) {
  const v = getVal(h.id, ui.viewKey), s = serieAbitudine(data, h).attuale, name = esc(h.name);
  const badge = s > 0
    ? `<span class="badge" title="Serie: ${s} ${s === 1 ? 'giorno' : 'giorni'} di fila">${icon('flame', 16)}<span class="num">${s}</span><span class="sr-only"> ${s === 1 ? 'giorno' : 'giorni'} di fila</span></span>`
    : '';
  if (h.type === 'check') {
    const fatta = isDone(data, h, ui.viewKey);
    return `<div class="card row hab ${colore(h)}" data-fatta="${h.id}" data-stato="${fatta ? 1 : 0}">
      <button class="check ${fatta ? 'on' : ''}" data-act="toggle" data-id="${h.id}" aria-pressed="${fatta}" aria-label="${name}: fatta">${icon('check', 28)}</button>
      <div class="grow"><div class="title"><i class="pallino"></i>${name}</div><div class="muted">${daysLabel(h)}</div></div>${badge}</div>`;
  }
  const unit = esc(h.unit);
  // recupero: l'obiettivo del giorno sale di quanto c'è da recuperare (al massimo il doppio)
  const { recupero, arretrato } = recuperoDelGiorno(data, h, ui.viewKey);
  const tot = h.target + recupero, pct = Math.min(100, Math.round(v / tot * 100));
  const rec = recupero
    ? `<div class="recupero">${icon('target', 16)}<span class="grow">${fmt(h.target)} + <b>${fmt(recupero)} da recuperare</b>${arretrato > recupero ? ` <small>(in tutto ${fmt(arretrato)} ${unit}: il resto nei prossimi giorni)</small>` : ''}</span>
       <button class="linkbtn" data-act="azzeraRec" data-id="${h.id}" aria-label="${name}: azzera quello da recuperare">Azzera</button></div>` : '';
  const pieno = v >= tot - 1e-9, bolle = Array.from({ length: 10 }, () => '<i class="l-bolla"></i>').join('');
  // il liquido riempie la scheda fino alla percentuale fatta (effetti.js lo anima)
  return `<div class="card hab liquida ${colore(h)}${pieno ? ' piena' : ''}" data-fatta="${h.id}" data-stato="${pieno ? 1 : 0}">
    <div class="liquido" data-liquido="${h.id}" data-livello="${pct}" aria-hidden="true"><div class="l-bordo"></div><div class="l-corpo"></div>${bolle}</div>
    <div class="row"><div class="grow"><div class="title"><i class="pallino"></i>${name}</div><div class="muted">obiettivo ${fmt(h.target)} ${unit} · ${daysLabel(h)}</div></div>${badge}</div>
    ${rec}
    <div class="qty">
      <button class="ibtn" data-act="dec" data-id="${h.id}" aria-label="${name}: meno ${fmt(h.step)} ${unit}" ${v <= 0 ? 'disabled' : ''}>${icon('minus')}</button>
      <button class="val" data-act="edit-val" data-id="${h.id}" aria-label="${name}: ${fmt(v)} di ${fmt(tot)} ${unit}. Tocca per scrivere il valore">${fmt(v)} <small>/ ${fmt(tot)} ${unit}</small></button>
      <button class="ibtn" data-act="inc" data-id="${h.id}" aria-label="${name}: più ${fmt(h.step)} ${unit}">${icon('plus')}</button>
    </div>
    <div class="bar ${pieno ? 'full' : ''}" aria-hidden="true"><i style="width:${pct}%"></i></div></div>`;
}

// ---------- Statistiche ----------
function viewStat() {
  if (!data.habits.length) return `<h1>Statistiche</h1>` + empty('chart', 'Ancora niente da mostrare', 'Le statistiche compaiono quando crei le tue abitudini.');
  const now = new Date(), ws = weekStart(now), ms = new Date(now.getFullYear(), now.getMonth(), 1);
  const serie = serieComplessiva(data, now);
  const w = percentualeComplessiva(data, ws, now, now), m = percentualeComplessiva(data, ms, now, now);
  const top = piuCostante(data, now);
  const pct = v => v === null ? '–' : v + '%';

  let html = `<h1>Statistiche</h1><p class="muted">Contano solo i giorni in cui le abitudini erano previste. Oggi conta solo se è già fatto.</p>
  <section class="card" aria-labelledby="st-gen"><h2 id="st-gen" style="margin:0">In generale</h2>
    <div class="stats four">
      <div><b>${serie.attuale}</b><span>serie attuale</span></div>
      <div><b>${serie.migliore}</b><span>serie migliore</span></div>
      <div><b>${pct(w)}</b><span>questa settimana</span></div>
      <div><b>${pct(m)}</b><span>questo mese</span></div>
    </div>
    <p class="top">${top
      ? `${icon('flame', 18)}<span>Abitudine più costante: <strong>${esc(top.h.name)}</strong>, ${top.pct}% negli ultimi 30 giorni</span>`
      : `<span class="muted">L’abitudine più costante comparirà dopo qualche giorno di dati.</span>`}</p>
  </section>`;
  html += calendario(now) + umoreCard(now);

  html += `<h2>Per abitudine</h2>`;
  for (const h of data.habits) {
    const s = serieAbitudine(data, h, now), hw = percentuale(data, h, ws, now, now), hm = percentuale(data, h, ms, now, now);
    // griglia degli ultimi 28 giorni, dal più vecchio a oggi
    let cells = '', nDone = 0, nMiss = 0;
    for (let i = 27; i >= 0; i--) {
      const d = addDays(now, -i), k = keyOf(d);
      let c = '';
      if (scheduled(h, d)) c = isDone(data, h, k) ? 'done' : (i === 0 ? '' : 'miss');
      if (c === 'done') nDone++; if (c === 'miss') nMiss++;
      cells += `<i class="${c}${i === 0 ? ' today' : ''}" title="${k}"></i>`;
    }
    html += `<div class="card stat-hab ${colore(h)}">
      <div class="title"><i class="pallino"></i>${esc(h.name)}</div><div class="muted">${daysLabel(h)}</div>
      <div class="stats four">
        <div><b>${s.attuale}</b><span>serie</span></div>
        <div><b>${s.migliore}</b><span>record</span></div>
        <div><b>${pct(hw)}</b><span>settimana</span></div>
        <div><b>${pct(hm)}</b><span>mese</span></div>
      </div>
      <div class="heat" role="img" aria-label="Ultimi 28 giorni: ${nDone} fatti, ${nMiss} saltati">${cells}</div>
      <div class="legend" aria-hidden="true"><span><i class="done"></i>fatta</span><span><i class="miss"></i>saltata</span><span><i></i>non prevista</span></div>
    </div>`;
  }
  return html;
}

// Griglia delle ultime settimane, stile "contributi di GitHub":
// ogni colonna è una settimana (da lunedì a domenica), ogni quadratino un giorno.
// Il colore dice quante abitudini previste sono state fatte: più è pieno, più ne hai fatte.
const SETTIMANE = 20;
const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
function calendario(now) {
  const start = addDays(weekStart(now), -7 * (SETTIMANE - 1)), oggiK = keyOf(now);
  const salvati = new Set(giorniSalvagente(data, now));
  // La griglia si riempie per colonne: prima colonna = nomi dei giorni, poi una colonna per settimana.
  // Ogni colonna ha 8 caselle: in alto il mese (se inizia lì), sotto i 7 giorni da lunedì a domenica.
  let cells = ['', 'lun', '', 'mer', '', 'ven', '', 'dom'].map(t => `<span class="cal-l">${t}</span>`).join('');
  let completi = 0, conPrevisti = 0, meseVisto = -1;
  for (let w = 0; w < SETTIMANE; w++) {
    const lun = addDays(start, 7 * w);
    // etichetta del mese sopra la prima settimana di ogni mese (non nelle ultime 2 colonne: non c'è spazio)
    const nuovoMese = lun.getMonth() !== meseVisto && w <= SETTIMANE - 3;
    cells += `<span class="cal-l cal-m">${nuovoMese ? MESI_BREVI[lun.getMonth()] : ''}</span>`;
    meseVisto = lun.getMonth();
    for (let r = 0; r < 7; r++) {
      const g = addDays(lun, r), k = keyOf(g);
      if (k > oggiK) { cells += '<i class="fut"></i>'; continue; } // giorni futuri: spazio vuoto
      const liv = livelloGiorno(data, g);
      let c = 'none', desc = 'niente previsto';
      if (liv !== null) {
        conPrevisti++; if (liv >= 1) completi++;
        c = liv >= 1 ? 'l3' : liv >= 0.5 ? 'l2' : liv > 0 ? 'l1' : 'l0';
        desc = Math.round(liv * 100) + '% fatto';
        if (salvati.has(k)) { c += ' salv'; desc += ', protetto dal salvagente'; }
      }
      cells += `<i class="${c}${k === oggiK ? ' today' : ''}" title="${g.getDate()} ${MONTHS[g.getMonth()]}: ${desc}"></i>`;
    }
  }
  return `<section class="card" aria-labelledby="st-cal"><h2 id="st-cal" style="margin:0">Ultime ${SETTIMANE} settimane</h2>
    <div class="cal" role="img" style="grid-template-columns:auto repeat(${SETTIMANE}, minmax(0, 1fr))"
      aria-label="Ultime ${SETTIMANE} settimane: ${completi} giorni completi su ${conPrevisti} con abitudini previste">${cells}</div>
    <div class="legend" aria-hidden="true">meno <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i> più
      <span style="margin-left:auto"><i class="none"></i>niente previsto</span></div>
    <div class="legend" aria-hidden="true"><span><i class="l0 salv"></i>protetto dal salvagente</span></div>
  </section>`;
}

// Umore e abitudini: compare quando ci sono abbastanza giorni con l'umore segnato.
function umoreCard(now) {
  const r = umoreEAbitudini(data, now);
  const f = v => v === null ? '–' : fmt(Math.round(v * 10) / 10);
  let body;
  if (r.pieni.n < 3 || r.altri.n < 3) {
    body = `<p class="muted" style="margin:6px 0 0">Segna l’umore in “Oggi” per qualche giorno (servono almeno 3 giorni completi e 3 no):
      qui vedrai se va di pari passo con le tue abitudini.</p>`;
  } else {
    const best = r.abitudini[0];
    body = `<div class="stats">
        <div><b>${f(r.pieni.media)}</b><span>umore nei giorni completi</span></div>
        <div><b>${f(r.altri.media)}</b><span>negli altri giorni</span></div>
        <div><b>${r.giorniConUmore}</b><span>giorni con l’umore</span></div>
      </div>
      ${best && best.diff > 0.2 ? `<p class="top">${icon('mood4', 18)}<span>Nei giorni in cui fai <strong>${esc(best.h.name)}</strong> l’umore è più alto di ${f(best.diff)} punti.</span></p>` : ''}
      <p class="muted small" style="margin:8px 0 0">Umore da 1 (pessima) a 5 (ottima), ultimi 90 giorni. È un confronto, non una prova di causa ed effetto.</p>`;
  }
  return `<section class="card" aria-labelledby="st-umore"><h2 id="st-umore" style="margin:0">Umore e abitudini</h2>${body}</section>`;
}

// ---------- Abitudini ----------
const DIFFICOLTA = { 1: 'facile', 2: 'media', 3: 'difficile' };

// Riquadro "Serie": quante abitudini servono ogni giorno per tenere viva la serie complessiva.
function cardSerie() {
  const s = soglia(data), oggi = new Date();
  const previste = data.habits.filter(h => scheduled(h, oggi)).length;
  const esempio = previste > 1 ? ` Oggi: ne ${necessarie(previste, 0.8) === 1 ? 'basta 1' : 'bastano ' + necessarie(previste, 0.8)} su ${previste}.` : '';
  return `<h2>Serie</h2><div class="card">
    <fieldset class="seg"><legend>Per continuare la serie servono</legend>
      <label><input type="radio" name="soglia" value="1" ${s === 1 ? 'checked' : ''}><span><b>Tutte (100%)</b><small>Tutte le abitudini previste nel giorno</small></span></label>
      <label><input type="radio" name="soglia" value="0.8" ${s === 0.8 ? 'checked' : ''}><span><b>Quasi tutte (80%)</b><small>Circa l’80%, arrotondato.${esempio}</small></span></label>
    </fieldset>
    <p class="muted small" style="margin:10px 0 0">Vale anche per i giorni passati: cambiando la scelta, la serie viene ricalcolata.</p>
  </div>`;
}

// Riquadro "Notifiche": attivazione su questo dispositivo e abitudini con un orario.
function cardNotifiche() {
  const p = permesso(), on = attive(), conOra = data.habits.filter(h => h.notifica);
  let stato, azioni = '';
  if (!pushSupportate()) stato = isIOS() && !isInstallata()
    ? 'Su iPhone e iPad le notifiche funzionano solo con l’app installata sulla schermata Home (iOS 16.4 o successivo).'
    : 'Questo browser non supporta le notifiche push.';
  else if (p === 'denied') stato = 'Le notifiche sono bloccate per questo sito. Puoi riattivarle dalle impostazioni del browser (Siti → Notifiche), poi torna qui.';
  else if (on) {
    stato = 'Attive su questo dispositivo: arrivano anche con l’app chiusa.';
    azioni = `<button class="btn sec block" data-act="pushProva">Manda una notifica di prova</button>
      <button class="btn danger block" data-act="pushOff">Spegni le notifiche</button>`;
  } else {
    stato = 'Spente su questo dispositivo.';
    azioni = `<button class="btn block" data-act="pushOn">${icon('bell', 20)}Attiva le notifiche</button>`;
  }
  const elenco = conOra.length
    ? `<ul class="lista-notifiche">${conOra.map(h => `<li><b>${esc(h.name)}</b> alle ${h.notifica.ora}${h.notifica.ripeti ? `, ripete ogni ${h.notifica.ripeti === 60 ? 'ora' : h.notifica.ripeti + ' minuti'} fino alle ${h.notifica.fino}` : ''}</li>`).join('')}</ul>`
    : `<p class="muted small" style="margin:10px 0 0">Nessuna abitudine ha ancora un orario: tocca <b>Modifica</b> su un’abitudine e scegli “Notifica”.</p>`;
  return `<h2>Notifiche</h2><div class="card">
    <p class="muted small" role="status" style="margin:0">${stato}</p>${azioni}${elenco}
    <details class="info"><summary>Come funzionano?</summary>
      <p>Per ogni abitudine scegli un orario: se a quell’ora non l’hai ancora segnata, ti arriva una notifica, anche con l’app chiusa.
      Se vuoi, si ripete finché non la segni, fino all’ora che scegli.</p>
      <p>Per saperlo, l’app manda al tuo piccolo server (gratuito, sul tuo account Cloudflare) solo il nome e l’orario delle abitudini
      con notifica e quali hai fatto oggi. Tutto il resto resta sul telefono.</p>
    </details>
  </div>`;
}

// Riquadro "App sul telefono": pulsante di installazione o istruzioni, secondo il browser.
function cardInstalla() {
  let body;
  if (isInstallata()) body = `<p class="muted" style="margin:6px 0 0">L’app è installata: funziona anche senza connessione.</p>`;
  else if (puoInstallare()) body = `<p class="muted" style="margin:6px 0 0">Aggiungila alla schermata Home: si apre come un’app e funziona anche senza connessione.</p>
      <button class="btn block" data-act="install">Installa l’app</button>`;
  else if (isIOS()) body = `<p class="muted" style="margin:6px 0 0">Su iPhone e iPad: apri il sito in Safari, tocca il pulsante <strong>Condividi</strong>
      (il quadrato con la freccia in su) e poi <strong>Aggiungi alla schermata Home</strong>.</p>`;
  else body = `<p class="muted" style="margin:6px 0 0">Dal menu del browser scegli “Installa app” o “Aggiungi alla schermata Home”.
      Funziona anche senza connessione.</p>`;
  return `<h2>App sul telefono</h2><div class="card">${body}</div>`;
}
function viewHabits() {
  if (ui.impostazioni) return viewImpostazioni();
  let html = `<h1>Abitudini</h1><button class="btn block" data-act="new" style="margin:10px 0 4px">${icon('plus', 20)}Nuova abitudine</button>`;
  if (!data.habits.length) html += `<p class="muted" style="text-align:center">Qui compariranno le abitudini che crei.</p>`;
  for (const h of data.habits) {
    html += `<div class="card row ${colore(h)}"><div class="grow"><div class="title"><i class="pallino"></i>${esc(h.name)}</div>
      <div class="muted">${h.type === 'check' ? 'Sì / No' : 'Obiettivo ' + fmt(h.target) + ' ' + esc(h.unit)} · ${daysLabel(h)} · ${DIFFICOLTA[h.diff] || 'media'}</div></div>
      <button class="ibtn" data-act="calOpen" data-id="${h.id}" aria-label="Aggiungi ${esc(h.name)} al calendario">${icon('calendar', 20)}</button>
      <button class="btn sec" data-act="edit" data-id="${h.id}" aria-label="Modifica ${esc(h.name)}">Modifica</button></div>`;
  }
  // le impostazioni hanno una pagina loro, così qui restano solo le abitudini
  html += `<button class="card voce" data-act="impApri">${icon('settings', 20)}<span class="grow"><b>Impostazioni</b>
    <small>Serie, notifiche, telefono e computer, Google Calendar, backup</small></span>${icon('chevronRight', 20)}</button>`;
  return html;
}

// Pagina "Impostazioni", dentro la scheda Abitudini.
function viewImpostazioni() {
  let html = `<div class="sotto-testa"><button class="ibtn" data-act="impChiudi" aria-label="Torna alle abitudini">${icon('chevronLeft')}</button><h1>Impostazioni</h1></div>`;
  html += cardSerie() + cardNotifiche() + cardSincro() + cardGoogle() + cardInstalla();
  html += `<h2>Dati</h2><div class="card">
    <div class="muted">${sincro.disponibile && sincro.stato().fase !== 'spento' ? 'I dati sono anche sul tuo Google Drive, ma un backup in più non fa mai male.' : 'I dati restano solo su questo dispositivo. Fai un backup ogni tanto.'}</div>
    <div class="muted" style="margin-top:4px">Ultimo backup: ${data.lastBackup ? esc(data.lastBackup) : 'mai'}</div>
    <button class="btn block" data-act="export">${icon('download', 20)}Esporta backup (JSON)</button>
    <button class="btn sec block" data-act="import">${icon('upload', 20)}Importa backup</button>
    ${hasPrimaImport() ? `<button class="btn sec block" data-act="undoImport">Annulla l’ultima importazione</button>` : ''}</div>
    <p class="muted small" style="text-align:center">Abitudini v${APP_VERSION}</p>`;
  return html;
}
