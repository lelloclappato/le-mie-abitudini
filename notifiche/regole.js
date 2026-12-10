// Quando mandare le notifiche: funzione "pura", provata nei test (tests/notifiche.test.mjs).
//
// Per ogni dispositivo il server conosce solo:
//   fuso:       es. "Europe/Rome"
//   promemoria: [{ id, nome, testo, giorni: [0..6], ora: "21:00", ripeti: 0 | 15 | 30 | 60, fino: "23:00" }]
//   fatte:      { "AAAA-MM-GG": [id, ...] }   (solo le abitudini con promemoria)
// e tiene per sé "inviate": { id: { d: "AAAA-MM-GG", m: minuti dalla mezzanotte } } (l'ultimo invio).

const minuti = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };

// Data, giorno della settimana e minuti "di adesso" nel fuso del dispositivo.
export function oraLocale(adesso, fuso) {
  let p;
  try { p = new Intl.DateTimeFormat('en-GB', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(adesso); }
  catch (e) { return oraLocale(adesso, 'Europe/Rome'); }
  const v = t => p.find(x => x.type === t).value;
  return {
    data: `${v('year')}-${v('month')}-${v('day')}`,
    giorno: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(v('weekday')),
    min: Number(v('hour')) * 60 + Number(v('minute'))
  };
}

// Quali promemoria mandare adesso. Restituisce la lista dei promemoria da inviare (con "ripetuto": true dal secondo).
// - solo nei giorni previsti e se l'abitudine non è già segnata fatta oggi;
// - dall'ora scelta in poi; con "una volta" (ripeti 0) una volta sola, entro 2 ore dall'orario
//   (se il telefono si iscrive alle 23 non arriva il promemoria delle 9);
// - con ripeti N: di nuovo ogni N minuti, fino all'ora "fino" compresa.
export function daInviare(disp, inviate, adesso) {
  const t = oraLocale(adesso, disp.fuso), fatte = (disp.fatte && disp.fatte[t.data]) || [];
  const out = [];
  for (const p of disp.promemoria || []) {
    if (!p.giorni.includes(t.giorno) || fatte.includes(p.id)) continue;
    const inizio = minuti(p.ora), fine = p.ripeti ? Math.max(inizio, minuti(p.fino || '23:00')) : inizio + 120;
    if (t.min < inizio || t.min > fine) continue;
    const u = inviate[p.id], giaOggi = u && u.d === t.data;
    if (giaOggi && (!p.ripeti || t.min - u.m < p.ripeti - 2)) continue; // -2: il controllo gira ogni 5 minuti, non al secondo
    out.push({ ...p, ripetuto: !!giaOggi });
  }
  return { ora: t, lista: out };
}
