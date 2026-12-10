// Test dei calcoli (serie, percentuali, statistiche, migrazione).
// "Oggi" è sempre giovedì 24 settembre 2026, così i risultati non cambiano col passare dei giorni.
import { test, uguale, esegui } from './mini-test.js';
import './sincro.test.js';
import { provePush } from './notifiche.test.js';
import { keyOf, addDays } from '../js/utili.js';
import {
  serieDaStati, serieAbitudine, serieComplessiva, percentuale, percentualeComplessiva,
  piuCostante, livelloGiorno, umoreEAbitudini, isDone, necessarie
} from '../js/calcoli.js';
import { upgrade } from '../js/migrazione.js';
import { controllaBackup } from '../js/validazione.js';
import { simula, moltiplicatore, stadioDaPunti } from '../js/gioco/motore.js';
import { normalizzaEvento, spaziLiberi, daQuando, riepilogo as riepilogoGoogle, idRiepilogo } from '../js/google/fasce.js';
import { regolaRipetizione, primoGiorno as primoGiornoCal, dataOra, linkGoogle, creaIcs, testoIcs, piega } from '../js/ics.js';
import { serieDal, progressoObiettivo, giorniSalvagente, recuperoDelGiorno } from '../js/calcoli.js';
import { fraseMotivazionale, momento, elenco, citazioneDelGiorno, CITAZIONI, domandaDelGiorno, DOMANDE_SERA } from '../js/frasi.js';

const OGGI = new Date(2026, 8, 24); // i mesi partono da 0: 8 = settembre. È un giovedì.
const k = n => keyOf(addDays(OGGI, -n)); // k(0) = oggi, k(1) = ieri, ...

// Crea dei dati di prova. fatti = { idAbitudine: [giorni fa in cui è fatta] }
function dati(habits, fatti = {}, journal = {}) {
  const logs = {};
  for (const [id, lista] of Object.entries(fatti)) {
    const h = habits.find(x => x.id === id);
    for (const n of lista) { (logs[k(n)] = logs[k(n)] || {})[id] = h.type === 'qty' ? h.target : 1; }
  }
  return { version: 4, habits, logs, journal, settings: {}, obiettivo: null, traguardi: [], gioco: null };
}
const ogniGiorno = (id, creata = 60) => ({ id, name: id, type: 'check', target: 1, unit: '', step: 1, days: [0, 1, 2, 3, 4, 5, 6], created: k(creata) });

// ---------- serieDaStati ----------
test('serie: sequenza semplice', () => uguale(serieDaStati(['si', 'si', 'no', 'si', 'si', 'si']), { attuale: 3, migliore: 3 }));
test('serie: i giorni non previsti non interrompono', () => uguale(serieDaStati(['si', '-', 'si', '-', '-', 'si']), { attuale: 3, migliore: 3 }));
test('serie: un giorno saltato azzera quella attuale ma non la migliore', () => uguale(serieDaStati(['si', 'si', 'si', 'si', 'no']), { attuale: 0, migliore: 4 }));
test('serie: lista vuota', () => uguale(serieDaStati([]), { attuale: 0, migliore: 0 }));

// ---------- serie di una abitudine ----------
test('abitudine: fatta gli ultimi 3 giorni, oggi non ancora → 3 (oggi non interrompe)', () => {
  const h = ogniGiorno('a');
  uguale(serieAbitudine(dati([h], { a: [1, 2, 3] }), h, OGGI).attuale, 3);
});
test('abitudine: fatta anche oggi → 4', () => {
  const h = ogniGiorno('a');
  uguale(serieAbitudine(dati([h], { a: [0, 1, 2, 3] }), h, OGGI).attuale, 4);
});
test('abitudine: saltata ieri → 0', () => {
  const h = ogniGiorno('a');
  uguale(serieAbitudine(dati([h], { a: [2, 3, 4] }), h, OGGI).attuale, 0);
});
test('abitudine Lun/Mer/Ven: i giorni non previsti vengono saltati', () => {
  // oggi è giovedì: ieri (1) mercoledì, 3 lunedì, 6 venerdì scorso, 8 mercoledì...
  const h = { ...ogniGiorno('p'), days: [1, 3, 5] };
  uguale(serieAbitudine(dati([h], { p: [1, 3, 6, 8] }), h, OGGI).attuale, 4);
});
test('abitudine: i giorni prima della creazione non contano', () => {
  const h = ogniGiorno('a', 2); // creata 2 giorni fa
  uguale(serieAbitudine(dati([h], { a: [0, 1, 2] }), h, OGGI), { attuale: 3, migliore: 3 });
});
test('abitudine: serie migliore nel passato', () => {
  const h = ogniGiorno('a', 20);
  uguale(serieAbitudine(dati([h], { a: [1, 2, 10, 11, 12, 13, 14] }), h, OGGI), { attuale: 2, migliore: 5 });
});
test('quantità: raggiungere solo metà obiettivo non completa', () => {
  const h = { id: 'w', name: 'Acqua', type: 'qty', target: 2, unit: 'L', step: 0.25, days: [0, 1, 2, 3, 4, 5, 6], created: k(10) };
  const d = dati([h], { w: [1] });
  d.logs[k(2)] = { w: 1 };
  uguale(isDone(d, h, k(1)), true);
  uguale(isDone(d, h, k(2)), false);
  uguale(serieAbitudine(d, h, OGGI).attuale, 1);
});
test('quantità: 0,1 + 0,2 conta come 0,3 (arrotondamenti)', () => {
  const h = { id: 'x', name: 'x', type: 'qty', target: 0.3, unit: '', step: 0.1, days: [0, 1, 2, 3, 4, 5, 6], created: k(3) };
  uguale(isDone({ logs: { [k(0)]: { x: 0.1 + 0.2 } } }, h, k(0)), true);
});

// ---------- serie complessiva ----------
test('complessiva: conta solo i giorni con tutte le abitudini previste fatte', () => {
  const a = ogniGiorno('a'), b = ogniGiorno('b');
  uguale(serieComplessiva(dati([a, b], { a: [1, 2, 3], b: [1, 2] }), OGGI).attuale, 2);
});
test('complessiva: un giorno senza abitudini previste non interrompe', () => {
  const a = { ...ogniGiorno('a'), days: [1, 3, 5] }; // oggi giovedì: niente previsto
  uguale(serieComplessiva(dati([a], { a: [1, 3] }), OGGI).attuale, 2);
});
test('soglia 80%: quante ne servono (arrotondando)', () => {
  uguale([1, 2, 3, 4, 5, 10].map(n => necessarie(n, 0.8)), [1, 2, 2, 3, 4, 8]);
  uguale([1, 2, 3].map(n => necessarie(n, 1)), [1, 2, 3]);
  uguale(necessarie(0, 0.8), 0);
});
test('complessiva con soglia 80%: 2 su 3 bastano', () => {
  const a = ogniGiorno('a'), b = ogniGiorno('b'), c = ogniGiorno('c');
  const d = dati([a, b, c], { a: [1, 2, 3], b: [1, 2, 3], c: [3] });
  uguale(serieComplessiva(d, OGGI).attuale, 0, 'con il 100% la serie è 0');
  d.settings.soglia = 0.8;
  uguale(serieComplessiva(d, OGGI).attuale, 3, 'con l’80% la serie è 3');
});
test('complessiva: nessuna abitudine → 0', () => uguale(serieComplessiva(dati([]), OGGI), { attuale: 0, migliore: 0 }));

// ---------- percentuali ----------
test('percentuale: oggi non ancora fatto non abbassa la percentuale', () => {
  const h = ogniGiorno('a');
  uguale(percentuale(dati([h], { a: [1, 2] }), h, addDays(OGGI, -3), OGGI, OGGI), 67); // 2 su 3 (oggi escluso)
});
test('percentuale: nessun giorno previsto → null', () => {
  const h = { ...ogniGiorno('a'), days: [0] }; // solo domenica
  uguale(percentuale(dati([h]), h, addDays(OGGI, -2), OGGI, OGGI), null);
});
test('percentuale complessiva su più abitudini', () => {
  const a = ogniGiorno('a'), b = ogniGiorno('b');
  // ieri e l'altro ieri: a fatta 2 volte, b 1 volta → 3 su 4
  uguale(percentualeComplessiva(dati([a, b], { a: [1, 2], b: [1] }), addDays(OGGI, -2), addDays(OGGI, -1), OGGI), 75);
});
test('livello del giorno per la griglia', () => {
  const a = ogniGiorno('a'), b = ogniGiorno('b');
  uguale(livelloGiorno(dati([a, b], { a: [1] }), addDays(OGGI, -1)), 0.5);
});

// ---------- statistiche ----------
test('più costante: vince la percentuale più alta', () => {
  const a = ogniGiorno('a'), b = ogniGiorno('b');
  const r = piuCostante(dati([a, b], { a: [1, 2, 3, 4, 5], b: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19] }), OGGI, 10);
  uguale([r.h.id, r.pct], ['a', 56]); // a: 5 su 9; b: 5 su 9 → a parità vince la serie attuale più lunga (a)
});
test('più costante: troppo pochi giorni → null', () => {
  const a = ogniGiorno('a', 2);
  uguale(piuCostante(dati([a], { a: [1, 2] }), OGGI), null);
});
test('umore: confronto tra giorni completi e non', () => {
  const a = ogniGiorno('a');
  const journal = {}; for (let i = 1; i <= 6; i++) journal[k(i)] = { mood: i <= 3 ? 5 : 2 };
  const r = umoreEAbitudini(dati([a], { a: [1, 2, 3] }, journal), OGGI);
  uguale([r.pieni.media, r.pieni.n, r.altri.media, r.altri.n, r.abitudini[0].diff], [5, 3, 2, 3, 3]);
});

// ---------- migrazione ----------
test('migrazione v1 → v4: aggiunge diario, impostazioni, obiettivo e gioco, tiene i dati', () => {
  const v1 = { version: 1, lastBackup: null, habits: [ogniGiorno('a')], logs: { [k(1)]: { a: 1 } } };
  const v2 = upgrade(v1);
  uguale([v2.version, v2.journal, v2.settings.reminder.on, v2.logs, v2.habits.length, v2.obiettivo, v2.traguardi, v2.habits[0].diff, v2.gioco.nome, v2.gioco.coriandoli], [4, {}, false, v1.logs, 1, null, [], 2, '', true]);
  uguale(v1.version, 1, 'l’originale non deve cambiare');
});
test('migrazione: dati v2 con impostazioni incomplete vengono completati', () => {
  const r = upgrade({ version: 2, habits: [], logs: {}, journal: {}, settings: { reminder: { on: true } } });
  uguale(r.settings.reminder, { on: true, time: '20:30' });
  uguale(r.settings.soglia, 1);
  uguale(upgrade({ version: 2, habits: [], logs: {}, settings: { soglia: 0.8 } }).settings.soglia, 0.8);
  uguale(upgrade({ version: 2, habits: [], logs: {}, settings: { soglia: 0.5 } }).settings.soglia, 1, 'valori diversi da 1 e 0.8 non sono ammessi');
});

// ---------- controllo dei backup ----------
const buono = () => ({ version: 4, lastBackup: k(3), habits: [ogniGiorno('a'), { ...ogniGiorno('b'), type: 'qty', target: 2, unit: 'L', step: 0.5 }],
  logs: { [k(1)]: { a: 1, b: 1.5 }, [k(2)]: { a: 1 } }, journal: { [k(1)]: { mood: 4, note: 'ok' } }, settings: { reminder: { on: true, time: '21:00' } } });
test('backup valido: accettato con riepilogo', () => {
  const c = controllaBackup(buono());
  uguale([c.ok, c.errori, c.avvisi, c.riepilogo], [true, [], [], { abitudini: 2, giorni: 2, dal: k(2), al: k(1) }]);
  uguale([c.dati.journal[k(1)], c.dati.settings.reminder], [{ mood: 4, note: 'ok' }, { on: true, time: '21:00' }]);
});
test('backup: file che non è un backup', () => {
  uguale(controllaBackup({ ciao: 1 }).ok, false);
  uguale(controllaBackup('testo').ok, false);
  uguale(controllaBackup(null).ok, false);
});
test('backup: abitudine senza nome → errore con la posizione', () => {
  const d = buono(); d.habits[1].name = '  ';
  uguale(controllaBackup(d).errori, ['Abitudine n. 2: manca il nome.']);
});
test('backup: obiettivo non valido, giorni sbagliati, id ripetuto', () => {
  const d = buono(); d.habits[1].target = -1;
  uguale(controllaBackup(d).errori[0].includes('obiettivo'), true);
  const e = buono(); e.habits[0].days = [1, 9];
  uguale(controllaBackup(e).errori[0].includes('giorni della settimana'), true);
  const f = buono(); f.habits[1].id = 'a';
  uguale(controllaBackup(f).errori[0].includes('ripetuto'), true);
});
test('backup: versione più nuova dell’app → errore', () => {
  const d = buono(); d.version = 99;
  uguale(controllaBackup(d).ok, false);
});
test('backup: valori strani vengono ignorati con un avviso', () => {
  const d = buono();
  d.logs['2026-13-45'] = { a: 1 }; d.logs[k(4)] = { a: 'tanto', zz: 1 }; d.journal[k(2)] = { mood: 9 };
  const c = controllaBackup(d);
  uguale([c.ok, c.avvisi.length, c.dati.logs[k(4)], c.dati.journal[k(2)]], [true, 3, undefined, undefined]);
});
test('backup: versione 1 (senza diario) viene convertita', () => {
  const d = buono(); d.version = 1; delete d.journal; delete d.settings;
  const c = controllaBackup(d);
  uguale([c.ok, c.dati.version, c.dati.journal, c.dati.settings.reminder.on], [true, 4, {}, false]);
});
test('backup: formato della prima versione (lista)', () => {
  const c = controllaBackup([{ id: 'x', name: 'Yoga', log: { [k(1)]: true } }]);
  uguale([c.ok, c.dati.habits[0].name, c.riepilogo.giorni, c.avvisi.length], [true, 'Yoga', 1, 1]);
});
test('impostazioni: un orario non valido torna al predefinito', () => {
  uguale(upgrade({ version: 2, habits: [], logs: {}, settings: { reminder: { on: 'sì', time: '25:99' } } }).settings.reminder, { on: false, time: '20:30' });
});

// ---------- obiettivo di serie ----------
test('obiettivo: contano solo i giorni da quando è stato impostato', () => {
  const a = ogniGiorno('a');
  const d = dati([a], { a: [1, 2, 3, 4, 5, 6] });
  uguale(serieDal(d, k(2), OGGI), 2);                 // impostato 2 giorni fa: 2 giorni completi
  d.obiettivo = { giorni: 7, premio: 'cinema', creato: k(2) };
  uguale(progressoObiettivo(d, OGGI), { fatti: 2, giorni: 7, manca: 5, raggiunto: false });
});
test('obiettivo: raggiunto', () => {
  const a = ogniGiorno('a');
  const d = dati([a], { a: [0, 1, 2] });
  d.obiettivo = { giorni: 3, premio: '', creato: k(2) };
  uguale(progressoObiettivo(d, OGGI).raggiunto, true);
});
test('obiettivo: se la serie si interrompe il conteggio riparte', () => {
  const a = ogniGiorno('a');
  // 2 giorni saltati nello stesso mese: il primo lo copre il salvagente, il secondo interrompe la serie
  const d = dati([a], { a: [1, 3, 5, 6] });
  d.obiettivo = { giorni: 7, premio: '', creato: k(6) };
  uguale(progressoObiettivo(d, OGGI).fatti, 1);
});

// ---------- salvagente ----------
test('salvagente: il primo giorno mancato del mese non interrompe la serie', () => {
  const a = ogniGiorno('a', 10);
  const d = dati([a], { a: [1, 3, 4, 5] });           // k(2) saltato (22 settembre)
  uguale(serieComplessiva(d, OGGI).attuale, 4);       // 5, 4, 3 + (salvagente) + 1
  uguale(giorniSalvagente(d, OGGI), [k(2)]);
});
test('salvagente: uno solo al mese', () => {
  const a = ogniGiorno('a', 10);
  const d = dati([a], { a: [1, 3, 5, 6] });           // saltati k(2) e k(4), entrambi a settembre
  uguale(serieComplessiva(d, OGGI).attuale, 1);
  uguale(giorniSalvagente(d, OGGI), [k(4)]);
});
test('salvagente: non scatta se non c’è una serie da proteggere', () => {
  const a = ogniGiorno('a', 5);
  uguale(giorniSalvagente(dati([a], { a: [1] }), OGGI), []);
});
test('salvagente: un mese nuovo ne porta uno nuovo', () => {
  const a = ogniGiorno('a', 40);
  // oggi 24 settembre: saltati 25 agosto (k 30) e 20 settembre (k 4); il resto fatto
  const fatti = []; for (let i = 1; i <= 40; i++) if (i !== 30 && i !== 4) fatti.push(i);
  const d = dati([a], { a: fatti });
  uguale(giorniSalvagente(d, OGGI), [k(30), k(4)]);
  uguale(serieComplessiva(d, OGGI).attuale, 38);
});
test('obiettivo: nessun obiettivo → null', () => uguale(progressoObiettivo(dati([ogniGiorno('a')]), OGGI), null));
test('dati: obiettivo e traguardi non validi vengono scartati', () => {
  const r = upgrade({ version: 3, habits: [], logs: {}, obiettivo: { giorni: 1000, creato: k(1) },
    traguardi: [{ giorni: 7, raggiunto: k(3), premio: 'x' }, { giorni: 'tanti' }, null] });
  uguale([r.obiettivo, r.traguardi], [null, [{ giorni: 7, raggiunto: k(3), premio: 'x', pillola: null, visto: true }]]);
  uguale(upgrade({ version: 3, habits: [], logs: {}, obiettivo: { giorni: 21, premio: '  cena  ', creato: k(1) } }).obiettivo, { giorni: 21, premio: 'cena', creato: k(1) });
});
test('backup: l’obiettivo viene importato', () => {
  const d = buono(); d.obiettivo = { giorni: 14, premio: 'libro', creato: k(2) };
  uguale(controllaBackup(d).dati.obiettivo, { giorni: 14, premio: 'libro', creato: k(2) });
});

// ---------- frasi ----------
const F = (fatte, servono, mancanti, ora, serie = 3) => fraseMotivazionale({ previste: 4, fatte, servono, mancanti, serie, ora, chiaveGiorno: '2026-09-24' });
test('frasi: momento della giornata', () => uguale([6, 13, 20, 23, 3].map(momento), ['mattina', 'pomeriggio', 'sera', 'notte', 'notte']));
test('frasi: elenco dei nomi', () => {
  uguale([elenco(['A']), elenco(['A', 'B']), elenco(['A', 'B', 'C']), elenco(['A', 'B', 'C', 'D'])], ['A', 'A e B', 'A, B e C', 'A, B e altre 2']);
});
test('frasi: di sera, ne manca una per la serie → la nomina', () => {
  uguale(F(3, 4, ['Diario'], 20), 'Stasera ti manca solo Diario per continuare la serie. Pochi minuti e ci sei!');
});
test('frasi: appena iniziato → spinge a continuare con la prossima', () => {
  uguale(F(1, 4, ['Lettura', 'Yoga', 'Diario'], 10), 'Ottimo inizio! Adesso Lettura, finché sei in ritmo.');
});
test('frasi: niente fatto di pomeriggio', () => uguale(F(0, 4, ['Lettura'], 15), 'Il pomeriggio è ancora lungo: comincia da Lettura.'));
test('frasi: serie salva all’80%', () => uguale(F(3, 3, ['Yoga'], 10), 'Serie al sicuro. Se ti va, chiudi anche Yoga per la giornata perfetta.'));
test('frasi: senza serie dice "iniziare"', () => uguale(F(3, 4, ['Diario'], 10, 0), 'Ti manca solo Diario per iniziare la serie!'));
test('citazione del giorno: cambia ogni giorno e ha sempre un autore', () => {
  uguale(citazioneDelGiorno('2026-09-24') !== citazioneDelGiorno('2026-09-25'), true);
  uguale(CITAZIONI.every(c => c.testo && c.autore), true);
});

// ---------- gioco della pianta ----------
const giorniFatti = (da, a) => { const l = []; for (let i = da; i <= a; i++) l.push(i); return l; };
const medaglia = (r, id) => r.medaglie.find(m => m.id === id).data;
test('pianta: moltiplicatore della serie con tetto', () => uguale([moltiplicatore(0), moltiplicatore(10), moltiplicatore(15), moltiplicatore(100)], [1, 1.2, 1.3, 1.3]));
test('pianta: stadi', () => uguale([0, 299, 300, 1100, 2799, 5400, 9999].map(stadioDaPunti), [0, 0, 1, 2, 2, 4, 4]));
test('pianta: 4 abitudini medie, giorni perfetti → albero al 66° giorno', () => {
  const hs = ['a', 'b', 'c', 'd'].map(id => ogniGiorno(id, 90));
  const fino = n => dati(hs, Object.fromEntries(hs.map(h => [h.id, giorniFatti(1, n)])));
  const crea = n => { const d = fino(n); d.habits.forEach(h => h.created = k(n)); return d; };
  uguale(simula(crea(65), OGGI).stadio, 3, 'dopo 65 giorni è ancora "Pianta"');
  uguale(simula(crea(66), OGGI).nomeStadio, 'Albero');
  uguale([simula(crea(5), OGGI).stadio, simula(crea(4), OGGI).stadio], [1, 0], 'germoglio al 5° giorno');
  uguale([simula(crea(15), OGGI).stadio, simula(crea(35), OGGI).stadio], [2, 3], 'piantina al 15°, pianta al 35°');
});
test('pianta: la difficoltà cambia i punti', () => {
  const h = { ...ogniGiorno('a', 1), diff: 3 };
  uguale(simula(dati([h], { a: [1] }), OGGI).punti, Math.round((15 + 10 + 15) * 1.02));
});
test('pianta: i punti di oggi contano subito', () => {
  const h = { ...ogniGiorno('a', 0), diff: 2 };
  const r = simula(dati([h], { a: [0] }), OGGI);
  uguale([r.puntiOggi, r.punti], [Math.round(35 * 1.02), 36]);
});
test('pianta: i giorni saltati tolgono salute, non punti né stadio', () => {
  const hs = [ogniGiorno('a', 30), ogniGiorno('b', 30)];
  const d = dati(hs, { a: giorniFatti(6, 30), b: giorniFatti(6, 30) }); // 25 giorni perfetti, poi 5 saltati
  const prima = simula(d, addDays(OGGI, -5));   // il primo giorno saltato, quando non è ancora finito
  const dopo = simula(d, OGGI);
  uguale(dopo.punti, prima.punti, 'i punti restano');
  uguale(dopo.stadio, prima.stadio, 'lo stadio resta');
  // 5 giorni saltati: il primo lo copre il salvagente, gli altri 4 tolgono 10 ciascuno
  uguale([prima.salute, dopo.salute, dopo.aspetto], [100, 60, 'ok']);
});
test('pianta: la salute non scende mai sotto il minimo', () => {
  const r = simula(dati([ogniGiorno('a', 40)]), OGGI);
  uguale([r.salute, r.aspetto], [10, 'appassita']);
});
test('pianta: salute con metà fatto cala di meno', () => {
  const a = ogniGiorno('a', 1), b = ogniGiorno('b', 1);
  uguale(simula(dati([a, b], { a: [1] }), OGGI).salute, 75);   // 80 − 5
  uguale(simula(dati([a, b]), OGGI).salute, 70);               // 80 − 10
});
test('pianta: aspetto "stanca" dopo qualche giorno saltato', () => uguale(simula(dati([ogniGiorno('a', 3)]), OGGI).aspetto, 'stanca')); // 80 − 30 = 50
test('pianta: rinascita dopo essersi ripresa', () => {
  const r = simula(dati([ogniGiorno('a', 20)], { a: giorniFatti(1, 7) }), OGGI);
  uguale([r.salute, r.aspetto, !!medaglia(r, 'rinascita')], [100, 'ok', true]);
});
test('medaglie: settimana perfetta (da lunedì 14 a domenica 20 settembre)', () => {
  const r = simula(dati([ogniGiorno('a', 12)], { a: giorniFatti(4, 10) }), OGGI);
  uguale(medaglia(r, 'settimana-perfetta'), k(4));
});
test('medaglie: 30 L di acqua', () => {
  const w = { id: 'w', name: 'Acqua', type: 'qty', target: 2, unit: 'L', step: 0.25, days: [0, 1, 2, 3, 4, 5, 6], created: k(20), diff: 2 };
  const r = simula(dati([w], { w: giorniFatti(1, 15) }), OGGI);
  const m = r.medaglie.find(x => x.id === 'quantita-w');
  uguale([m.nome, m.data], ['30 L di Acqua', k(1)]);
});
test('medaglie: primo passo e giornata perfetta', () => {
  const r = simula(dati([ogniGiorno('a', 5), ogniGiorno('b', 5)], { a: [3, 2], b: [2] }), OGGI);
  uguale([medaglia(r, 'primo-passo'), medaglia(r, 'giornata-perfetta'), medaglia(r, 'serie-7')], [k(3), k(2), null]);
});
test('salvagente: disponibili nel mese', () => {
  const r = simula(dati([ogniGiorno('a', 10)], { a: [1, 3, 4, 5] }), OGGI);
  uguale(r.salvagente, { disponibili: 0, usatiMese: [k(2)] });
});

// ---------- aggiungi al calendario ----------
test('calendario: regola di ripetizione', () => {
  uguale(regolaRipetizione([0, 1, 2, 3, 4, 5, 6]), 'RRULE:FREQ=DAILY');
  uguale(regolaRipetizione([5, 1, 3]), 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR');
  uguale(regolaRipetizione([0, 6]), 'RRULE:FREQ=WEEKLY;BYDAY=SA,SU');
});
test('calendario: l’evento parte dal primo giorno previsto', () => {
  uguale(keyOf(primoGiornoCal([4], OGGI)), k(0));                       // giovedì: oggi
  uguale(keyOf(primoGiornoCal([1, 3, 5], OGGI)), keyOf(addDays(OGGI, 1))); // venerdì 25
  uguale(dataOra(OGGI, '07:05'), '20260924T070500');
});
test('calendario: link di Google Calendar', () => {
  const h = { ...ogniGiorno('a'), name: 'Lettura & relax', days: [1, 3, 5] };
  const u = new URL(linkGoogle(h, { ora: '20:30', durata: 15, da: OGGI, url: 'https://x.it/', fuso: 'Europe/Rome' }));
  uguale([u.hostname, u.searchParams.get('action'), u.searchParams.get('text'), u.searchParams.get('dates'), u.searchParams.get('recur'), u.searchParams.get('ctz')],
    ['calendar.google.com', 'TEMPLATE', 'Lettura & relax', '20260925T203000/20260925T204500', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR', 'Europe/Rome']);
});
test('calendario: evento che passa la mezzanotte', () => {
  const u = new URL(linkGoogle(ogniGiorno('a'), { ora: '23:50', durata: 30, da: OGGI, url: 'u' }));
  uguale(u.searchParams.get('dates'), '20260924T235000/20260925T002000');
});
test('calendario: file .ics con ripetizione e avviso', () => {
  const h = { ...ogniGiorno('a'), name: 'Acqua, tanta; davvero', type: 'qty', target: 2, unit: 'L' };
  const ics = creaIcs(h, { ora: '09:00', durata: 5, avviso: 10, da: OGGI, url: 'https://x.it/', adesso: new Date(Date.UTC(2026, 8, 24, 8, 0, 0)) });
  const righe = ics.split('\r\n');
  uguale(['BEGIN:VCALENDAR', 'DTSTART:20260924T090000', 'DTEND:20260924T090500', 'RRULE:FREQ=DAILY', 'SUMMARY:Acqua\\, tanta\\; davvero', 'TRIGGER:-PT10M', 'DTSTAMP:20260924T080000Z', 'END:VCALENDAR']
    .every(r => righe.includes(r)), true);
  uguale(ics.endsWith('\r\n'), true);
});
test('calendario: senza avviso non c’è VALARM', () => {
  uguale(creaIcs(ogniGiorno('a'), { ora: '09:00', durata: 5, avviso: null, da: OGGI, url: 'u' }).includes('VALARM'), false);
});
test('calendario: righe .ics al massimo 75 byte, anche con lettere accentate', () => {
  const lunga = 'DESCRIPTION:' + 'Perché è più facile così: '.repeat(10);
  const pezzi = piega(lunga).split('\r\n');
  uguale(pezzi.every(r => new TextEncoder().encode(r).length <= 75), true);
  uguale(pezzi.slice(1).every(r => r.startsWith(' ')), true);
  uguale(pezzi.map((r, i) => i ? r.slice(1) : r).join(''), lunga, 'rimettendo insieme i pezzi si ottiene la riga originale');
});
test('calendario: testo protetto nel formato .ics', () => uguale(testoIcs('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne'));

// ---------- Google Calendar (calcoli senza collegamento) ----------
const evento = (da, a, titolo = 'x') => ({ summary: titolo, start: { dateTime: `${k(0)}T${da}:00` }, end: { dateTime: `${k(0)}T${a}:00` } });
test('google: evento trasformato in minuti del giorno; "tutto il giorno" a parte', () => {
  uguale(normalizzaEvento(evento('09:30', '10:15', 'Dentista'), k(0)), { inizio: 570, fine: 615, titolo: 'Dentista' });
  uguale(normalizzaEvento({ summary: 'Ferie', start: { date: k(0) }, end: { date: k(-1) } }, k(0)), { tuttoIlGiorno: true, titolo: 'Ferie' });
});
test('google: spazi liberi tra gli impegni', () => {
  const ev = [evento('09:00', '10:00'), evento('09:30', '11:00'), evento('12:00', '12:20'), evento('18:00', '21:45')].map(e => normalizzaEvento(e, k(0)));
  uguale(spaziLiberi(ev, { da: 8 * 60, a: 22 * 60, durata: 30 }), [
    { inizio: '08:00', fine: '09:00', minuti: 60 }, { inizio: '11:00', fine: '12:00', minuti: 60 }, { inizio: '12:20', fine: '18:00', minuti: 340 }]);
  uguale(spaziLiberi(ev, { da: 8 * 60, a: 22 * 60, durata: 90 }).length, 1);
});
test('google: si cerca da adesso (arrotondato al quarto d’ora), non prima delle 7', () => {
  uguale([daQuando(new Date(2026, 8, 24, 10, 1), '07:00'), daQuando(new Date(2026, 8, 24, 5, 0), '07:00')], [615, 420]);
});
test('google: testo del riepilogo giornaliero', () => {
  const a = { ...ogniGiorno('a'), name: 'Lettura' }, b = { ...ogniGiorno('b'), name: 'Yoga' };
  const d = dati([a, b], { a: [0, 1], b: [1] }, { [k(0)]: { mood: 4 } });
  const r = riepilogoGoogle(d, k(0), OGGI);
  uguale(r.titolo, 'Abitudini 1/2');
  uguale(r.descrizione.split('\n').slice(0, 2), ['✓ Lettura', '○ Yoga']);
  uguale(r.descrizione.includes('Umore: 4/5'), true);
  uguale(riepilogoGoogle(d, k(1), OGGI).titolo, 'Abitudini 2/2 ✓ giornata perfetta');
  uguale(riepilogoGoogle(dati([{ ...a, days: [0] }]), k(0), OGGI), null, 'giovedì non previsto: nessun riepilogo');
});
test('google: ID del riepilogo valido per Google (solo a-v e cifre)', () => {
  uguale(idRiepilogo('2026-09-24'), 'abitudini20260924');
  uguale(/^[a-v0-9]{5,1024}$/.test(idRiepilogo('2026-09-24')), true);
});
test('google: nelle impostazioni solo valori sensati, mai un token', () => {
  const r = upgrade({ version: 4, habits: [], logs: {}, settings: { google: { riepilogo: 'sì', calendarId: 'abc@group.calendar.google.com', usato: true, token: 'segreto' } } });
  uguale(r.settings.google, { riepilogo: false, calendarId: 'abc@group.calendar.google.com', usato: true });
});

// ---------- medaglie nuove ----------
test('medaglie: ogni medaglia ha una categoria e un id unico', () => {
  const r = simula(dati([ogniGiorno('a')]), OGGI);
  uguale(r.medaglie.every(m => ['facile', 'media', 'difficile', 'strana'].includes(m.cat)), true);
  uguale(new Set(r.medaglie.map(m => m.id)).size, r.medaglie.length);
});
test('medaglie: pi greco e doppio dell’obiettivo', () => {
  const w = { id: 'w', name: 'Km', type: 'qty', target: 1.5, unit: 'km', step: 0.1, days: [0, 1, 2, 3, 4, 5, 6], created: k(5), diff: 2 };
  const d = dati([w]); d.logs[k(2)] = { w: 3.14 };
  const r = simula(d, OGGI);
  uguale([medaglia(r, 'pi-greco'), medaglia(r, 'doppio')], [k(2), k(2)]);
});
test('medaglie: venerdì 17 perfetto (17 luglio 2026)', () => {
  const OGGI2 = new Date(2026, 6, 20), k2 = n => keyOf(addDays(OGGI2, -n));
  const a = { ...ogniGiorno('a'), created: k2(10) };
  const r = simula({ version: 4, habits: [a], logs: { [k2(3)]: { a: 1 } }, journal: {}, settings: {} }, OGGI2);
  uguale(medaglia(r, 'venerdi-17'), '2026-07-17');
});
test('medaglie: weekend da campione (sabato 19 e domenica 20 settembre)', () => {
  const r = simula(dati([ogniGiorno('a', 10)], { a: [4, 5] }), OGGI);
  uguale(medaglia(r, 'weekend'), k(4));
});
test('medaglie: arcobaleno di umori e settimana serena', () => {
  const journal = {}; [1, 2, 3, 4, 5].forEach((m, i) => journal[k(20 + i)] = { mood: m });
  for (let i = 1; i <= 7; i++) journal[k(i)] = { mood: 4 };
  const r = simula(dati([ogniGiorno('a', 30)], {}, journal), OGGI);
  uguale([medaglia(r, 'arcobaleno'), medaglia(r, 'serena'), medaglia(r, 'primo-umore')], [k(20), k(1), k(24)]);
});
test('medaglie: rimonta dopo una serie persa', () => {
  // 8 giorni fatti (k 30-23), poi 2 saltati (salvagente + interruzione), poi 7 di fila (k 7-1)
  const r = simula(dati([ogniGiorno('a', 30)], { a: [...giorniFatti(23, 30), ...giorniFatti(1, 7), 20, 19, 18, 17] }), OGGI);
  uguale(!!medaglia(r, 'rimonta'), true);
});
test('medaglie: mese perfetto (agosto 2026 tutto fatto)', () => {
  const OGGI3 = new Date(2026, 8, 2), k3 = n => keyOf(addDays(OGGI3, -n));
  const logs = {}; for (let i = 1; i <= 40; i++) logs[k3(i)] = { a: 1 };
  const a = { ...ogniGiorno('a'), created: k3(40) };
  const r = simula({ version: 4, habits: [a], logs, journal: {}, settings: {} }, OGGI3);
  uguale(r.medaglie.find(m => m.id === 'mese-perfetto').data, '2026-08-31');
});
test('medaglie: metronomo (stesso valore per 10 giorni)', () => {
  const w = { id: 'w', name: 'Acqua', type: 'qty', target: 2, unit: 'L', step: 0.25, days: [0, 1, 2, 3, 4, 5, 6], created: k(12), diff: 2 };
  const logs = {}; for (let i = 1; i <= 10; i++) logs[k(i)] = { w: 1.75 };
  uguale(!!medaglia(simula({ version: 4, habits: [w], logs, journal: {}, settings: {} }, OGGI), 'metronomo'), true);
  logs[k(5)] = { w: 2 };
  uguale(medaglia(simula({ version: 4, habits: [w], logs, journal: {}, settings: {} }, OGGI), 'metronomo'), null);
});

// ---------- diario della sera ----------
test('diario: una domanda diversa ogni sera, tutte usate nel giro', () => {
  const viste = new Set(); for (let i = 0; i < DOMANDE_SERA.length; i++) viste.add(domandaDelGiorno(k(i)));
  uguale(viste.size, DOMANDE_SERA.length);
  uguale(domandaDelGiorno(k(0)) === domandaDelGiorno(k(0)), true);
});
test('backup: le tre cose belle vengono importate, pulite', () => {
  const d = buono(); d.journal[k(2)] = { belle: ['sole', 42, '  '], note: 'x'.repeat(1500) };
  const g = controllaBackup(d).dati.journal[k(2)];
  uguale([g.belle, g.note.length], [['sole', '', '  '], 1000]);
});

// ---------- recupero delle quantità non finite ----------
// Lettura: 10 pagine al giorno. v = { giorniFa: pagine }
function lettura(recupero, v, extra = {}) {
  const h = { id: 'l', name: 'Lettura', type: 'qty', target: 10, unit: 'pagine', step: 1, days: [0, 1, 2, 3, 4, 5, 6], created: k(10), diff: 2, recupero, recuperoDal: k(10), ...extra };
  const logs = {};
  for (const [n, x] of Object.entries(v)) (logs[k(Number(n))] = logs[k(Number(n))] || {}).l = x;
  return { d: { version: 4, habits: [h], logs, journal: {}, settings: {}, obiettivo: null, traguardi: [], gioco: null }, h };
}
const tutti = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, 10])); // ultimi n giorni fatti

test('recupero: senza recupero non si aggiunge niente', () => {
  const { d, h } = lettura('no', { 1: 0 });
  uguale(recuperoDelGiorno(d, h, k(0)), { recupero: 0, arretrato: 0 });
});
test('recupero il giorno dopo: ieri 0 pagine → oggi 10 in più', () => {
  const { d, h } = lettura('giorno', { ...tutti(10), 1: 0 });
  uguale(recuperoDelGiorno(d, h, k(0)), { recupero: 10, arretrato: 10 });
});
test('recupero il giorno dopo: ieri 6 su 10 → oggi 4 in più', () => {
  const { d, h } = lettura('giorno', { ...tutti(10), 1: 6 });
  uguale(recuperoDelGiorno(d, h, k(0)), { recupero: 4, arretrato: 4 });
});
test('recupero il giorno dopo: se salti anche il giorno dopo, il debito vecchio si perde', () => {
  const { d, h } = lettura('giorno', { ...tutti(10), 2: 0, 1: 0 });
  uguale(recuperoDelGiorno(d, h, k(0)), { recupero: 10, arretrato: 10 });
});
test('recupero il giorno dopo: recuperato tutto ieri → oggi niente', () => {
  const { d, h } = lettura('giorno', { ...tutti(10), 2: 0, 1: 20 });
  uguale(recuperoDelGiorno(d, h, k(0)), { recupero: 0, arretrato: 0 });
});
test('si accumula: tre giorni saltati → 30 da recuperare, ma oggi al massimo 10 (tetto del doppio)', () => {
  const { d, h } = lettura('accumula', { ...tutti(10), 3: 0, 2: 0, 1: 0 });
  uguale(recuperoDelGiorno(d, h, k(0)), { recupero: 10, arretrato: 30 });
});
test('si accumula: recuperando 10 al giorno il debito scende', () => {
  const { d, h } = lettura('accumula', { ...tutti(10), 4: 0, 3: 0, 2: 20, 1: 20 });
  uguale(recuperoDelGiorno(d, h, k(0)), { recupero: 0, arretrato: 0 });
});
test('si accumula: oltre il tetto non si recupera (niente "credito")', () => {
  const { d, h } = lettura('accumula', { ...tutti(10), 3: 0, 2: 35 });
  uguale(recuperoDelGiorno(d, h, k(0)), { recupero: 0, arretrato: 0 });
  const b = lettura('accumula', { ...tutti(10), 3: 0, 2: 0, 1: 35 });
  uguale(recuperoDelGiorno(b.d, b.h, k(0)), { recupero: 10, arretrato: 10 }, 'ieri recupera al massimo 10');
});
test('recupero: i giorni prima di "recuperoDal" non contano (attivato o azzerato oggi)', () => {
  const { d, h } = lettura('accumula', { 3: 0, 2: 0, 1: 0 }, { recuperoDal: k(0) });
  uguale(recuperoDelGiorno(d, h, k(0)), { recupero: 0, arretrato: 0 });
});
test('recupero: nei giorni non previsti non si aggiunge, il debito aspetta', () => {
  // prevista solo il giovedì (oggi è giovedì): giovedì scorso 0 pagine
  const { d, h } = lettura('giorno', { 7: 0 }, { days: [4], created: k(14), recuperoDal: k(14) });
  uguale(recuperoDelGiorno(d, h, k(1)), { recupero: 0, arretrato: 10 }, 'mercoledì non prevista');
  uguale(recuperoDelGiorno(d, h, k(0)), { recupero: 10, arretrato: 10 }, 'giovedì si recupera');
});
test('recupero: la serie conta fatto con l’obiettivo normale', () => {
  const { d, h } = lettura('accumula', { ...tutti(10), 1: 0 });
  d.logs[k(0)] = { l: 10 };
  uguale(isDone(d, h, k(0)), true);
});
test('recupero: upgrade e backup tengono il recupero, lo tolgono dove non ha senso', () => {
  const { d } = lettura('accumula', {});
  d.habits.push({ id: 'p', name: 'Palestra', type: 'check', target: 1, unit: '', step: 1, days: [1], created: k(5), recupero: 'accumula' });
  d.habits.push({ id: 'a', name: 'Acqua', type: 'qty', target: 2, unit: 'L', step: 0.25, days: [1], created: k(5), recupero: 'boh' });
  const u = upgrade(d);
  uguale([u.habits[0].recupero, u.habits[0].recuperoDal], ['accumula', k(10)]);
  uguale([u.habits[1].recupero, u.habits[2].recupero], [undefined, undefined]);
  const b = controllaBackup(d);
  uguale([b.ok, b.dati.habits[0].recupero, b.dati.habits[1].recupero], [true, 'accumula', undefined]);
});

// notifiche push: cifratura e firma (asincrone, vedi notifiche.test.js)
const push = await provePush;
test('push: il telefono decifra esattamente il messaggio', () => uguale(push.letto, push.messaggio));
test('push: firma VAPID valida, per il servizio giusto, scadenza 12 ore', () =>
  uguale([push.valida, push.claims.aud, push.claims.exp], [true, 'https://fcm.googleapis.com', Date.UTC(2026, 8, 24) / 1000 + 43200]));

esegui();
