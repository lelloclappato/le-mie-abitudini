// Punto di partenza dell'app: collega i tocchi dell'utente alle azioni e disegna la prima schermata.
//
// Invece di mettere un "ascoltatore" su ogni pulsante, ce n'è uno solo su tutto il documento
// ("delega degli eventi"): quando tocchi qualcosa, cerca l'elemento più vicino con data-act
// e in base al suo valore decide cosa fare. Così funziona anche con l'HTML ridisegnato da render().
import { todayKey, keyOf, dateOf, addDays, fmt, uid } from './utili.js';
import { data, save, getVal, setVal, getJournal, setJournal, clearMigrationNote } from './dati.js';
import { isDone, recuperoDelGiorno } from './calcoli.js';
import { ui } from './stato.js';
import { render, annuncia, UMORI } from './viste.js';
import { openForm, renderForm, syncForm, closeForm } from './modulo.js';
import { exportBackup, askImport, setupImport, annullaImport } from './backup.js';
import { setupPWA, installa } from './pwa.js';
import * as Notifiche from './notifiche.js';
import { openGoal, renderGoal, syncGoal, saveGoal, removeGoal, closeGoal, festeggiato, controllaObiettivo } from './obiettivo.js';
import { openNome, saveNome, closeNome, nuoviEventi, mostraEventi, openSpecie, saveSpecie, closeSpecie } from './gioco/vista.js';
import { openCal, closeCal, apriGoogle, scaricaIcs } from './calendario.js';
import { openDiario, closeDiario } from './diario.js';
import * as GV from './google/vista.js';
import { sincro, quandoArrivanoDati } from './sincronizzazione.js';

// obiettivo del giorno mostrato, con l'eventuale quantità da recuperare
const totale = h => h.target + recuperoDelGiorno(data, h, ui.viewKey).recupero;

// Da chiamare dopo ogni cambiamento ai dati: ridisegna e, se è successo qualcosa di bello
// (obiettivo raggiunto, nuova medaglia, nuovo stadio della pianta), festeggia.
function dopoCambio() {
  const obiettivo = controllaObiettivo();
  render();
  mostraEventi(nuoviEventi(), obiettivo);
  GV.riepilogoCambiato(ui.viewKey); // se attivo, aggiorna il riepilogo del giorno su Google Calendar
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  const h = id ? data.habits.find(x => x.id === id) : null;
  if (el.tagName === 'A') e.preventDefault();
  // tocco sullo sfondo scuro del pannello (non sul pannello stesso): chiudi
  if (act === 'closeBg') { if (e.target === el) { if (ui.goal) closeGoal(); else if (ui.nome) closeNome(); else if (ui.cal) closeCal(); else if (ui.specie) closeSpecie(); else if (ui.diario) closeDiario(); else closeForm(); } return; }
  switch (act) {
    // --- navigazione ---
    case 'tab': ui.tab = id; ui.impostazioni = false; render(); window.scrollTo(0, 0); break;
    case 'impApri': ui.impostazioni = true; render(); window.scrollTo(0, 0); break;
    case 'impChiudi': ui.impostazioni = false; render(); window.scrollTo(0, 0); break;
    case 'day': {
      const nd = addDays(dateOf(ui.viewKey), Number(el.dataset.n));
      if (keyOf(nd) <= todayKey()) { ui.viewKey = keyOf(nd); render(); }
      break;
    }
    case 'goToday': ui.viewKey = todayKey(); render(); break;
    case 'dismissNote': clearMigrationNote(); render(); break;
    // --- diario ---
    case 'mood': { // toccare l'umore già scelto lo toglie
      const v = Number(el.dataset.v), nuovo = getJournal(ui.viewKey).mood === v ? null : v;
      setJournal(ui.viewKey, 'mood', nuovo); render();
      annuncia(nuovo ? `Umore: ${UMORI[v - 1]}` : 'Umore tolto');
      break;
    }
    // --- segnare le abitudini ---
    case 'toggle': // se è fatta la si toglie, altrimenti la si segna
      setVal(id, ui.viewKey, isDone(data, h, ui.viewKey) ? 0 : 1); dopoCambio();
      annuncia(`${h.name}: ${isDone(data, h, ui.viewKey) ? 'fatta' : 'da fare'}`);
      break;
    case 'inc': case 'dec':
      setVal(id, ui.viewKey, getVal(id, ui.viewKey) + (act === 'inc' ? h.step : -h.step)); dopoCambio();
      annuncia(`${h.name}: ${fmt(getVal(id, ui.viewKey))} di ${fmt(totale(h))} ${h.unit}`);
      break;
    case 'edit-val': {
      const r = prompt(`${h.name}: quanto hai fatto? (${h.unit})`, fmt(getVal(id, ui.viewKey)));
      if (r !== null) { const n = parseFloat(r.replace(',', '.')); if (!isNaN(n) && n >= 0) { setVal(id, ui.viewKey, n); dopoCambio(); annuncia(`${h.name}: ${fmt(n)} di ${fmt(totale(h))} ${h.unit}`); } }
      break;
    }
    case 'azzeraRec': { // "ricomincio da qui": quello che restava da recuperare si cancella
      const { arretrato } = recuperoDelGiorno(data, h, ui.viewKey);
      if (confirm(`${h.name}: cancellare ${fmt(arretrato)} ${h.unit} da recuperare e ripartire da oggi?`)) {
        h.recuperoDal = ui.viewKey; save(); render(); annuncia(`${h.name}: niente più da recuperare`);
      }
      break;
    }
    // --- pannello crea/modifica ---
    case 'new': openForm(null); break;
    case 'newFromEmpty': ui.tab = 'hab'; render(); openForm(null); break;
    case 'edit': openForm(h); break;
    case 'closeForm': closeForm(); break;
    case 'fday': {
      syncForm(); const d = Number(el.dataset.d);
      ui.form.days = ui.form.days.includes(d) ? ui.form.days.filter(x => x !== d) : ui.form.days.concat(d);
      renderForm(); break;
    }
    case 'fall': syncForm(); ui.form.days = [0, 1, 2, 3, 4, 5, 6]; renderForm(); break;
    case 'fwork': syncForm(); ui.form.days = [1, 2, 3, 4, 5]; renderForm(); break;
    case 'saveForm': {
      syncForm();
      const f = ui.form;
      if (!f.name.trim()) { alert('Scrivi un nome.'); break; }
      if (!f.days.length) { alert('Scegli almeno un giorno.'); break; }
      if (f.type === 'qty') {
        if (!(f.target > 0)) { alert('L’obiettivo deve essere maggiore di zero.'); break; }
        if (!(f.step > 0)) f.step = 1;
      } else { f.target = 1; f.step = 1; f.unit = ''; }
      f.name = f.name.trim();
      // recupero: si conta da oggi quando lo attivi o lo cambi (i giorni saltati prima non si sommano)
      const prima = f.id ? data.habits.find(x => x.id === f.id) : null;
      if (f.type !== 'qty' || !f.recupero || f.recupero === 'no') { delete f.recupero; delete f.recuperoDal; }
      else if (!prima || prima.recupero !== f.recupero || !prima.recuperoDal) f.recuperoDal = todayKey();
      if (!f.notifica) delete f.notifica;
      else if (f.notifica.fino < f.notifica.ora) { alert('L’ora “Fino alle” deve venire dopo l’orario della notifica.'); break; }
      if (f.id) { const i = data.habits.findIndex(x => x.id === f.id); data.habits[i] = f; }
      else { f.id = uid(); data.habits.push(f); }
      save(); closeForm(); dopoCambio(); annuncia(`Abitudine “${f.name}” salvata`); break;
    }
    case 'delete':
      if (confirm(`Eliminare “${ui.form.name}” e tutto il suo storico?`)) {
        const hid = ui.form.id;
        data.habits = data.habits.filter(x => x.id !== hid);
        for (const k of Object.keys(data.logs)) { delete data.logs[k][hid]; if (!Object.keys(data.logs[k]).length) delete data.logs[k]; }
        save(); closeForm(); render();
      }
      break;
    // --- backup ---
    case 'export': exportBackup(); break;
    case 'import': askImport(); break;
    case 'undoImport': annullaImport(); break;
    case 'install': installa(); break;
    // --- notifiche push ---
    case 'pushOn': {
      el.disabled = true;
      const r = await Notifiche.attiva();
      if (r === 'negato') alert('Notifiche non consentite. Puoi permetterle dalle impostazioni del browser (Siti → Notifiche).');
      else if (r !== 'ok' && r !== 'non-supportato') alert(r);
      render(); annuncia(r === 'ok' ? 'Notifiche attivate' : 'Notifiche non attivate'); break;
    }
    case 'pushOff': await Notifiche.disattiva(); render(); annuncia('Notifiche spente'); break;
    case 'pushProva': { el.disabled = true; const r = await Notifiche.prova(); el.disabled = false; if (r !== 'ok') alert(r); else annuncia('Notifica di prova inviata'); break; }
    // --- obiettivo di serie ---
    case 'goalOpen': openGoal(); break;
    case 'goalClose': closeGoal(); break;
    case 'goalSave': {
      const errore = saveGoal();
      if (errore) { alert(errore); break; }
      closeGoal(); render(); annuncia('Obiettivo di serie salvato'); break;
    }
    case 'goalRemove':
      if (confirm('Togliere l’obiettivo di serie? La serie continua comunque.')) { removeGoal(); closeGoal(); render(); }
      break;
    case 'festaOk': festeggiato(); render(); break;
    case 'festaNuovo': festeggiato(); render(); openGoal(); break;
    // --- aggiungi al calendario ---
    case 'calOpen': openCal(id); break;
    case 'calClose': closeCal(); break;
    case 'calGoogle': apriGoogle(); break;
    case 'calIcs': scaricaIcs(); annuncia('File del calendario scaricato'); break;
    // --- Google Calendar ---
    case 'sCollega': case 'sOra':
      sincro.collega().then(s => { if (s.fase === 'pronto') annuncia('Sincronizzato'); else if (s.errore) alert(s.errore); ridisegnaSePuoi(); });
      break;
    case 'sScollega':
      if (confirm('Scollegare questo dispositivo da Google? I dati restano qui e sul tuo Drive, ma smettono di sincronizzarsi qui.')) sincro.scollega().then(render);
      break;
    case 'gCollega': GV.collega(); break;
    case 'gScollega': GV.scollega(); break;
    case 'gFascia': el.disabled = true; GV.creaFascia(el.dataset.ora).then(msg => { annuncia(msg); alert(msg); render(); }); break;
    // --- gioco della pianta ---
    case 'nomeApri': openNome(); break;
    case 'specieApri': openSpecie(); break;
    case 'diarioApri': salvaNota(); openDiario(); break;
    case 'diarioChiudi': closeDiario(); break;
    case 'specieChiudi': closeSpecie(); break;
    case 'specieSalva': saveSpecie(); closeSpecie(); render(); annuncia('Pianta scelta'); break;
    case 'nomeChiudi': closeNome(); break;
    case 'nomeSalva': saveNome(); closeNome(); render(); annuncia('Nome della pianta salvato'); break;
    case 'eventoVedi': document.getElementById('evento').innerHTML = ''; ui.tab = 'gioco'; render(); window.scrollTo(0, 0); break;
    case 'eventoChiudi': document.getElementById('evento').innerHTML = ''; break;
  }
});

// cambiando il tipo (Sì/No ↔ Quantità) cambiano i campi mostrati nel pannello
document.addEventListener('change', async e => {
  // --- obiettivo: "Scegli tu" mostra il campo per il numero di giorni ---
  if (e.target.name === 'g-giorni' && ui.goal) {
    syncGoal();
    // "Scegli tu": si parte da 10, un numero che non è tra le proposte, così compare il campo da riempire
    if (e.target.value === 'altro') ui.goal.giorni = 10;
    renderGoal();
    document.querySelector(`input[name="g-giorni"][value="${e.target.value}"]`).focus();
    return;
  }
  // --- Google Calendar ---
  if (e.target.id === 'g-riepilogo') { GV.attivaRiepilogo(e.target.checked); return; }
  if (e.target.id === 'g-durata') { GV.cambiaDurata(e.target.value); return; }
  // --- coriandoli sì/no ---
  if (e.target.id === 'g-coriandoli') { data.gioco.coriandoli = e.target.checked; save(); return; }
  // --- soglia della serie (100% o 80%) ---
  if (e.target.name === 'soglia') {
    data.settings.soglia = Number(e.target.value); save(); dopoCambio();
    document.querySelector(`input[name="soglia"][value="${e.target.value}"]`).focus();
    annuncia(e.target.value === '1' ? 'Per la serie servono tutte le abitudini' : 'Per la serie basta circa l’80% delle abitudini');
    return;
  }
  if (e.target.name === 'f-type' && ui.form) {
    syncForm(); ui.form.type = e.target.value;
    if (ui.form.type === 'qty' && !(ui.form.target > 1)) { ui.form.target = ui.form.target || 1; }
    renderForm();
    document.querySelector(`input[name="f-type"][value="${ui.form.type}"]`).focus();
  }
});

// ---------- diario: nota e tre cose belle ----------
// Si salvano mezzo secondo dopo che smetti di scrivere ("debounce": non a ogni lettera),
// e subito quando esci dal campo o dall'app, così non si perde niente.
let timerNota = null, giornoNota = null;
const campoDiario = el => el && (el.id === 'nota-giorno' || el.dataset.bella !== undefined);
function salvaNota() {
  clearTimeout(timerNota); timerNota = null;
  const el = document.getElementById('nota-giorno');
  if (!el || giornoNota === null) return;
  setJournal(giornoNota, 'note', el.value.trim() ? el.value : '');
  const belle = [0, 1, 2].map(i => (document.getElementById('bella-' + i) || {}).value || '').map(t => t.trim());
  setJournal(giornoNota, 'belle', belle.some(Boolean) ? belle : null);
  giornoNota = null;
}
document.addEventListener('input', e => {
  if (!campoDiario(e.target)) return;
  giornoNota = ui.viewKey; // il giorno a cui appartiene il testo, anche se poi si cambia pagina
  clearTimeout(timerNota); timerNota = setTimeout(salvaNota, 500);
});
document.addEventListener('focusout', e => { if (campoDiario(e.target)) salvaNota(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') salvaNota(); });

// tasto Esc: chiude il pannello
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ui.form) closeForm();
  else if (e.key === 'Escape' && ui.goal) closeGoal();
  else if (e.key === 'Escape' && ui.nome) closeNome();
  else if (e.key === 'Escape' && ui.cal) closeCal();
  else if (e.key === 'Escape' && ui.specie) closeSpecie();
  else if (e.key === 'Escape' && ui.diario) closeDiario();
});

// quando si torna all'app (es. il giorno dopo), ridisegna per aggiornare le date
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') Notifiche.aggiorna(); // nuovo giorno: il server deve sapere cosa è fatto oggi
  if (document.visibilityState === 'visible' && !ui.form && ui.viewKey > todayKey()) { ui.viewKey = todayKey(); }
  if (document.visibilityState === 'visible' && !ui.form && !ui.goal && !ui.nome && !ui.cal && !ui.specie && !ui.diario) render();
});

// ---------- sincronizzazione con Google Drive (solo se collegata in "Abitudini") ----------
// Si ridisegna solo se non c'è un pannello aperto e non stai scrivendo (es. nel diario): altrimenti si aspetta.
const pannelloAperto = () => ui.form || ui.goal || ui.nome || ui.cal || ui.specie || ui.diario;
const staiScrivendo = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
let daRidisegnare = false;
function ridisegnaSePuoi() { if (pannelloAperto() || staiScrivendo()) { daRidisegnare = true; return; } daRidisegnare = false; render(); }
document.addEventListener('focusout', () => setTimeout(() => { if (daRidisegnare) ridisegnaSePuoi(); }, 0));
quandoArrivanoDati(() => { controllaObiettivo(); ridisegnaSePuoi(); });
sincro.ascolta(() => ridisegnaSePuoi());

setupImport(dopoCambio);
GV.setupGoogle(() => { if (!ui.form && !ui.goal && !ui.nome && !ui.cal && !ui.specie && !ui.diario) render(); });
render();
mostraEventi(nuoviEventi()); // benvenuto alla prima apertura, o novità arrivate nel frattempo
Notifiche.aggiorna();
// service worker (uso senza connessione), aggiornamenti e installazione: vedi pwa.js
setupPWA(() => { if (ui.tab === 'hab' && !ui.form) render(); });
sincro.avvia();
