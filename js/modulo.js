// Il pannello per creare o modificare un'abitudine.
// Si lavora su una copia (ui.form): i dati veri cambiano solo premendo "Salva" (vedi app.js).
import { todayKey, esc, DAYS, DAYS_FULL, DAY_ORDER } from './utili.js';
import { ui } from './stato.js';
import { icon } from './icone.js';
import { CONFIG } from './gioco/config.js';
import { attive } from './notifiche.js';

let opener = null;

// ripetizione della notifica se l'abitudine non è ancora fatta (minuti; 0 = una volta sola)
const RIPETI = [[0, 'Avvisami una volta'], [15, 'Ripeti ogni 15 minuti'], [30, 'Ripeti ogni 30 minuti'], [60, 'Ripeti ogni ora']];

// scelte per "Se un giorno non la finisci" (vedi recuperoDelGiorno in calcoli.js)
const RECUPERI = [
  ['no', 'Niente', 'Ogni giorno riparte da zero'],
  ['giorno', 'Il giorno dopo', 'Quello che manca si aggiunge al giorno dopo'],
  ['accumula', 'Si accumula', 'Resta da recuperare finché non lo fai']
]; // il pulsante che ha aperto il pannello: ci torna il focus alla chiusura

export function openForm(h) {
  opener = document.activeElement;
  ui.form = h ? JSON.parse(JSON.stringify(h)) : { id: null, name: '', type: 'check', target: 1, unit: '', step: 1, days: [0, 1, 2, 3, 4, 5, 6], created: todayKey(), diff: 2 };
  renderForm();
  // il cursore va subito nel campo del nome (per una nuova abitudine) o sul pannello
  const first = document.getElementById(h ? 'f-title' : 'f-name');
  if (first) first.focus();
}

export function renderForm() {
  const f = ui.form, q = f.type === 'qty', n = f.notifica || {};
  // come in render(): ricordiamo quale giorno aveva il focus per ridarglielo
  const a = document.activeElement, focusDay = a && a.dataset && a.dataset.act === 'fday' ? a.dataset.d : null;
  document.getElementById('modal').innerHTML = `<div class="modal" data-act="closeBg"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="f-title">
    <div class="row"><h1 class="grow" id="f-title" tabindex="-1">${f.id ? 'Modifica' : 'Nuova'} abitudine</h1><button class="ibtn" data-act="closeForm" aria-label="Chiudi">${icon('x')}</button></div>
    <label for="f-name">Nome</label><input type="text" id="f-name" value="${esc(f.name)}" placeholder="es. Lettura" maxlength="40" autocomplete="off">
    <fieldset class="seg"><legend>Tipo</legend>
      <label><input type="radio" name="f-type" value="check" ${!q ? 'checked' : ''}><span><b>Sì / No</b><small>Fatta o non fatta, es. palestra</small></span></label>
      <label><input type="radio" name="f-type" value="qty" ${q ? 'checked' : ''}><span><b>Quantità</b><small>Con un obiettivo, es. 2 L d’acqua</small></span></label>
    </fieldset>
    ${q ? `<label for="f-target">Obiettivo giornaliero</label><input type="number" inputmode="decimal" id="f-target" value="${f.target}" min="0" step="any">
    <label for="f-unit">Unità</label><input type="text" id="f-unit" value="${esc(f.unit)}" placeholder="es. L, ore, pagine" maxlength="12" autocomplete="off">
    <label for="f-step">Quanto cambia ogni tocco su + e −</label><input type="number" inputmode="decimal" id="f-step" value="${f.step}" min="0" step="any">
    <fieldset class="seg tre"><legend>Se un giorno non la finisci</legend>
      ${RECUPERI.map(([v, l, n]) => `<label><input type="radio" name="f-rec" value="${v}" ${(f.recupero || 'no') === v ? 'checked' : ''}><span><b>${l}</b><small>${n}</small></span></label>`).join('')}
    </fieldset>
    <p class="muted" style="margin:6px 0 0">Si recupera al massimo il doppio dell’obiettivo al giorno: il resto passa ai giorni dopo.</p>` : ''}
    <fieldset class="seg tre"><legend>Difficoltà (per la pianta)</legend>
      ${[[1, 'Facile'], [2, 'Media'], [3, 'Difficile']].map(([v, l]) => `<label><input type="radio" name="f-diff" value="${v}" ${f.diff === v ? 'checked' : ''}>
        <span><b>${l}</b><small>${CONFIG.punti[v]} punti</small></span></label>`).join('')}
    </fieldset>
    <label id="f-days-l">Giorni in cui va fatta</label>
    <div class="days" role="group" aria-labelledby="f-days-l">${DAY_ORDER.map(d => `<button data-act="fday" data-d="${d}" class="${f.days.includes(d) ? 'on' : ''}" aria-pressed="${f.days.includes(d)}" aria-label="${DAYS_FULL[d]}">${DAYS[d][0]}</button>`).join('')}</div>
    <div class="quick"><button class="linkbtn" data-act="fall">Tutti i giorni</button><button class="linkbtn" data-act="fwork">Lun–Ven</button></div>
    <label for="f-ora">Notifica (facoltativa)</label>
    <input type="time" id="f-ora" value="${n.ora || ''}" aria-describedby="f-ora-nota">
    <div class="riga-ora">
      <div class="grow"><label for="f-ripeti">Se non l’hai ancora fatta</label>
        <select id="f-ripeti">${RIPETI.map(([v, l]) => `<option value="${v}" ${(n.ripeti || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div><label for="f-fino">Fino alle</label><input type="time" id="f-fino" value="${n.fino || '23:00'}"></div>
    </div>
    <p class="muted small" id="f-ora-nota" style="margin:6px 0 0">Lascia vuoto l’orario per nessuna notifica. Arriva solo se a quell’ora non l’hai ancora segnata.
      ${attive() ? '' : 'Prima attiva le notifiche in Abitudini → Notifiche.'}</p>
    <button class="btn block" data-act="saveForm" style="margin-top:20px">Salva</button>
    ${f.id ? '<button class="btn danger block" data-act="delete">Elimina abitudine</button>' : ''}
  </div></div>`;
  if (focusDay !== null) document.querySelector(`[data-act="fday"][data-d="${focusDay}"]`).focus();
}

// copia i campi correnti in ui.form prima di ridisegnare il pannello,
// altrimenti quello che l'utente ha scritto andrebbe perso
export function syncForm() {
  const g = id => document.getElementById(id);
  if (!g('f-name')) return;
  ui.form.name = g('f-name').value;
  const ora = g('f-ora').value;
  ui.form.notifica = ora ? { ora, ripeti: Number(g('f-ripeti').value) || 0, fino: g('f-fino').value || '23:00' } : null;
  const diff = document.querySelector('input[name="f-diff"]:checked');
  if (diff) ui.form.diff = Number(diff.value);
  if (g('f-target')) {
    ui.form.target = parseFloat(String(g('f-target').value).replace(',', '.')) || 0;
    ui.form.unit = g('f-unit').value;
    ui.form.step = parseFloat(String(g('f-step').value).replace(',', '.')) || 1;
    const rec = document.querySelector('input[name="f-rec"]:checked');
    if (rec) ui.form.recupero = rec.value;
  }
}

export function closeForm() {
  ui.form = null;
  document.getElementById('modal').innerHTML = '';
  if (opener && document.contains(opener)) opener.focus();
  opener = null;
}
