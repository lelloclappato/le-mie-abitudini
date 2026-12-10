// Notifiche push: arrivano anche ad app chiusa, come quelle di Google Calendar.
//
// Come funziona:
// 1. "Attiva" chiede il permesso e iscrive il telefono al servizio push del browser (gratuito),
//    con la chiave del nostro server (Cloudflare Worker, cartella notifiche/ del progetto).
// 2. A ogni salvataggio l'app manda al server SOLO: le abitudini con un orario di notifica
//    (nome, orario, giorni, ripetizione) e quali di queste sono fatte oggi e ieri. Nient'altro.
// 3. Il server ogni 5 minuti controlla e, se un'abitudine non è ancora fatta, manda la notifica;
//    sw.js la riceve e la mostra.
import { data, quandoSalva } from './dati.js';
import { keyOf, addDays, fmt } from './utili.js';
import { isDone, modoRecupero } from './calcoli.js';

export const SERVER = 'https://notifiche-abitudini.debartologabriele2005-e41.workers.dev';
const LOCALE = 'abitudini-app-v1-notifiche'; // solo su questo dispositivo: { id, attive }

export function pushSupportate() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
function leggi() { try { return JSON.parse(localStorage.getItem(LOCALE)) || {}; } catch (e) { return {}; } }
function scrivi(x) { try { localStorage.setItem(LOCALE, JSON.stringify(x)); } catch (e) {} }
export function attive() { return pushSupportate() && !!leggi().attive && Notification.permission === 'granted'; }

const daB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const nuovoId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 24);

async function chiama(percorso, corpo) {
  const r = await fetch(SERVER + percorso, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.errore || 'errore ' + r.status);
  return j;
}

// Quello che il server deve sapere (vedi notifiche/regole.js)
export function istantanea(d = data, oggi = new Date()) {
  const conNotifica = d.habits.filter(h => h.notifica);
  const fatte = {};
  for (const g of [oggi, addDays(oggi, -1)]) {
    const k = keyOf(g);
    fatte[k] = conNotifica.filter(h => isDone(d, h, k)).map(h => h.id);
  }
  let fuso = 'Europe/Rome';
  try { fuso = Intl.DateTimeFormat().resolvedOptions().timeZone || fuso; } catch (e) {}
  return {
    fuso, fatte,
    promemoria: conNotifica.map(h => ({
      id: h.id, nome: h.name, giorni: h.days, ...h.notifica,
      testo: h.type === 'qty'
        ? `Obiettivo: ${fmt(h.target)} ${h.unit}${modoRecupero(h) !== 'no' ? ' (più quello da recuperare)' : ''}`.replace(/\s+/g, ' ')
        : 'Non l’hai ancora segnata oggi.'
    }))
  };
}

let ultima = '', timer = null;
async function invia(forza) {
  const reg = await navigator.serviceWorker.ready;
  const isc = await reg.pushManager.getSubscription();
  if (!isc) { scrivi({ ...leggi(), attive: false }); return; }  // iscrizione tolta dal telefono
  const corpo = { id: leggi().id, iscrizione: isc.toJSON(), ...istantanea() };
  const testo = JSON.stringify(corpo);
  if (!forza && testo === ultima) return;   // niente di nuovo: non si disturba il server
  await chiama('/dispositivo', corpo);
  ultima = testo;
}

// Da chiamare dopo ogni cambiamento e quando si riapre l'app (aspetta 2 secondi per raggruppare i tocchi).
export function aggiorna() {
  if (!attive()) return;
  clearTimeout(timer);
  timer = setTimeout(() => invia(false).catch(() => { ultima = ''; }), 2000); // senza rete: si riprova al prossimo salvataggio
}

// Attiva le notifiche su questo dispositivo. Restituisce 'ok' | 'negato' | 'non-supportato' | messaggio d'errore.
export async function attiva() {
  if (!pushSupportate()) return 'non-supportato';
  if (await Notification.requestPermission() !== 'granted') return 'negato';
  try {
    const { chiave } = await (await fetch(SERVER + '/chiave')).json();
    const reg = await navigator.serviceWorker.ready;
    let isc = await reg.pushManager.getSubscription();
    if (isc) await isc.unsubscribe(); // si riparte pulito, con la chiave attuale del server
    isc = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: daB64u(chiave) });
    const l = leggi();
    scrivi({ id: l.id || nuovoId(), attive: true });
    await invia(true);
    return 'ok';
  } catch (e) {
    scrivi({ ...leggi(), attive: false });
    return 'Non riesco a collegarmi al server delle notifiche (' + e.message + '). Riprova tra poco.';
  }
}

export async function disattiva() {
  const l = leggi();
  scrivi({ ...l, attive: false });
  try { const isc = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (isc) await isc.unsubscribe(); } catch (e) {}
  try { if (l.id) await chiama('/via', { id: l.id }); } catch (e) {}
}

export async function prova() {
  try { await invia(true); const r = await chiama('/prova', { id: leggi().id }); return r.ok ? 'ok' : 'Il servizio push ha risposto ' + r.stato; }
  catch (e) { return 'Non riesco a mandare la prova (' + e.message + ').'; }
}

quandoSalva(aggiorna);
