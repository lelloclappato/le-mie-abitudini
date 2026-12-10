// Server delle notifiche di "Le mie abitudini" (Cloudflare Worker, piano gratuito).
//
// Cosa fa:
//  - GET  /chiave        → la chiave pubblica VAPID che il telefono usa per iscriversi
//  - POST /dispositivo   → il telefono manda iscrizione, promemoria e abitudini fatte (sostituisce i dati vecchi)
//  - POST /via           → il telefono spegne le notifiche: si cancella tutto di quel dispositivo
//  - POST /prova         → manda subito una notifica di prova
//  - ogni 5 minuti (cron) controlla chi deve ricevere un promemoria e lo manda.
//
// Dati salvati (KV "NOTIFICHE"): solo quello che serve per mandare i promemoria.
//   "chiavi"         → chiavi VAPID (create da sole al primo uso)
//   "elenco"         → id dei dispositivi iscritti
//   "d:<id>"         → { iscrizione, fuso, promemoria, fatte, agg }
//   "inviate:<id>"   → ultimo invio per abitudine
import { nuoveChiavi, inviaPush } from './webpush.js';
import { daInviare } from './regole.js';

const ORIGINI = ['https://lelloclappato.github.io', 'http://localhost:8000', 'http://127.0.0.1:8000'];
const SOGGETTO = 'https://lelloclappato.github.io/le-mie-abitudini/';
const ID_RE = /^[a-z0-9]{8,40}$/;
const ORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function risposta(req, corpo, stato = 200) {
  const o = req.headers.get('Origin');
  return new Response(corpo === null ? null : JSON.stringify(corpo), {
    status: stato,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': ORIGINI.includes(o) ? o : ORIGINI[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin'
    }
  });
}

async function chiavi(env) {
  let c = await env.NOTIFICHE.get('chiavi', 'json');
  if (!c) { c = await nuoveChiavi(); await env.NOTIFICHE.put('chiavi', JSON.stringify(c)); }
  return c;
}
const elenco = async env => (await env.NOTIFICHE.get('elenco', 'json')) || [];

// controlla e ripulisce quello che arriva dal telefono: si tiene solo il necessario
function pulisci(b) {
  const isc = b.iscrizione;
  if (!ID_RE.test(b.id || '') || !isc || typeof isc.endpoint !== 'string' || !/^https:\/\//.test(isc.endpoint)
    || !isc.keys || typeof isc.keys.p256dh !== 'string' || typeof isc.keys.auth !== 'string') return null;
  const testo = (s, n) => String(s || '').slice(0, n);
  const promemoria = (Array.isArray(b.promemoria) ? b.promemoria : []).slice(0, 50)
    .filter(p => p && typeof p.id === 'string' && ORA_RE.test(p.ora) && Array.isArray(p.giorni))
    .map(p => ({
      id: testo(p.id, 40), nome: testo(p.nome, 40), testo: testo(p.testo, 120),
      giorni: p.giorni.filter(g => Number.isInteger(g) && g >= 0 && g <= 6),
      ora: p.ora, ripeti: [15, 30, 60].includes(p.ripeti) ? p.ripeti : 0, fino: ORA_RE.test(p.fino) ? p.fino : '23:00'
    }));
  const fatte = {};
  for (const [k, ids] of Object.entries(b.fatte || {}).slice(0, 4)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(ids)) fatte[k] = ids.filter(x => typeof x === 'string').slice(0, 50);
  }
  return {
    iscrizione: { endpoint: isc.endpoint.slice(0, 1000), keys: { p256dh: testo(isc.keys.p256dh, 200), auth: testo(isc.keys.auth, 100) } },
    fuso: testo(b.fuso, 60) || 'Europe/Rome', promemoria, fatte, agg: new Date().toISOString()
  };
}

async function togli(env, id) {
  await env.NOTIFICHE.delete('d:' + id);
  await env.NOTIFICHE.delete('inviate:' + id);
  const l = await elenco(env);
  if (l.includes(id)) await env.NOTIFICHE.put('elenco', JSON.stringify(l.filter(x => x !== id)));
}

async function manda(env, id, disp, messaggio, c) {
  let stato;
  try { stato = await inviaPush(disp.iscrizione, messaggio, c, SOGGETTO); }
  catch (e) { return 0; } // rete o servizio push non raggiungibile: si riprova al prossimo giro, gli altri dispositivi non si bloccano
  if (stato === 404 || stato === 410) await togli(env, id); // iscrizione scaduta o revocata dal telefono
  return stato;
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return risposta(req, null, 204);
    const { pathname } = new URL(req.url);
    try {
      if (req.method === 'GET' && pathname === '/chiave') return risposta(req, { chiave: (await chiavi(env)).pub });
      if (req.method !== 'POST') return risposta(req, { errore: 'non trovato' }, 404);
      const b = await req.json().catch(() => ({}));
      if (!ID_RE.test(b.id || '')) return risposta(req, { errore: 'id non valido' }, 400);

      if (pathname === '/dispositivo') {
        const disp = pulisci(b);
        if (!disp) return risposta(req, { errore: 'dati non validi' }, 400);
        await env.NOTIFICHE.put('d:' + b.id, JSON.stringify(disp));
        const l = await elenco(env);
        if (!l.includes(b.id)) { l.push(b.id); await env.NOTIFICHE.put('elenco', JSON.stringify(l.slice(-20))); }
        return risposta(req, { ok: true });
      }
      if (pathname === '/via') { await togli(env, b.id); return risposta(req, { ok: true }); }
      if (pathname === '/prova') {
        const disp = await env.NOTIFICHE.get('d:' + b.id, 'json');
        if (!disp) return risposta(req, { errore: 'dispositivo non iscritto' }, 404);
        const stato = await manda(env, b.id, disp, { titolo: 'Le mie abitudini', corpo: 'Le notifiche funzionano! 🌱', tag: 'prova' }, await chiavi(env));
        return risposta(req, { ok: stato >= 200 && stato < 300, stato });
      }
      return risposta(req, { errore: 'non trovato' }, 404);
    } catch (e) {
      return risposta(req, { errore: 'errore del server' }, 500);
    }
  },

  // ogni 5 minuti (vedi wrangler.toml)
  async scheduled(evento, env) {
    const ids = await elenco(env);
    if (!ids.length) return;
    const c = await chiavi(env), adesso = new Date(evento.scheduledTime || Date.now());
    for (const id of ids) {
      const disp = await env.NOTIFICHE.get('d:' + id, 'json');
      if (!disp) continue;
      const inviate = (await env.NOTIFICHE.get('inviate:' + id, 'json')) || {};
      const { ora, lista } = daInviare(disp, inviate, adesso);
      if (!lista.length) continue;
      for (const p of lista) {
        const stato = await manda(env, id, disp, {
          titolo: p.nome, corpo: p.ripetuto ? `Ancora da fare. ${p.testo}`.trim() : p.testo || 'È il momento!', tag: 'abitudine-' + p.id
        }, c);
        if (stato === 404 || stato === 410) break;
        if (stato) inviate[p.id] = { d: ora.data, m: ora.min };
      }
      await env.NOTIFICHE.put('inviate:' + id, JSON.stringify(inviate));
    }
  }
};
