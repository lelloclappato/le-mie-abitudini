// Notifiche push: le regole su quando mandarle e la cifratura del messaggio (RFC 8291).
// La cifratura si prova "al contrario": il test fa la parte del telefono e decifra il messaggio.
import { test, uguale } from './mini-test.js';
import { daInviare, oraLocale } from '../notifiche/regole.js';
import { cifra, firmaVapid, nuoveChiavi, b64u, deb64u } from '../notifiche/webpush.js';
import { istantanea } from '../js/notifiche.js';
import { upgrade } from '../js/migrazione.js';

// giovedì 24 settembre 2026, ore 21:00 a Roma (19:00 UTC)
const alle = (hh, mm = 0) => new Date(Date.UTC(2026, 8, 24, hh - 2, mm));
const lettura = (extra = {}) => ({ id: 'l', nome: 'Lettura', testo: 'Obiettivo: 10 pagine', giorni: [4], ora: '21:00', ripeti: 0, fino: '23:00', ...extra });
const disp = (p, fatte = {}) => ({ fuso: 'Europe/Rome', promemoria: [p], fatte });
const ids = r => r.lista.map(p => p.id + (p.ripetuto ? '+' : ''));

test('notifiche: ora locale nel fuso del telefono', () => {
  uguale(oraLocale(alle(21, 5), 'Europe/Rome'), { data: '2026-09-24', giorno: 4, min: 21 * 60 + 5 });
});
test('notifiche: all’ora scelta arriva, prima no', () => {
  uguale(ids(daInviare(disp(lettura()), {}, alle(20, 55))), []);
  uguale(ids(daInviare(disp(lettura()), {}, alle(21, 0))), ['l']);
});
test('notifiche: niente se è già fatta o se oggi non è prevista', () => {
  uguale(ids(daInviare(disp(lettura(), { '2026-09-24': ['l'] }), {}, alle(21))), []);
  uguale(ids(daInviare(disp(lettura({ giorni: [1, 3] })), {}, alle(21))), []);
});
test('notifiche: "una volta" non si ripete e non arriva oltre 2 ore dopo', () => {
  const inviate = { l: { d: '2026-09-24', m: 21 * 60 } };
  uguale(ids(daInviare(disp(lettura()), inviate, alle(22))), []);
  uguale(ids(daInviare(disp(lettura()), {}, alle(23, 5))), []);
});
test('notifiche: con "ogni 30 minuti" si ripete finché non è fatta, fino all’ora limite', () => {
  const p = lettura({ ripeti: 30, fino: '22:00' }), inviate = { l: { d: '2026-09-24', m: 21 * 60 } };
  uguale(ids(daInviare(disp(p), inviate, alle(21, 15))), [], 'troppo presto');
  uguale(ids(daInviare(disp(p), inviate, alle(21, 30))), ['l+']);
  uguale(ids(daInviare(disp(p), inviate, alle(22, 5))), [], 'oltre le 22');
  uguale(ids(daInviare(disp(p, { '2026-09-24': ['l'] }), inviate, alle(21, 30))), [], 'fatta');
});
test('notifiche: l’invio di ieri non blocca quello di oggi', () => {
  uguale(ids(daInviare(disp(lettura()), { l: { d: '2026-09-23', m: 21 * 60 } }, alle(21))), ['l']);
});

test('notifiche: l’app manda al server solo le abitudini con orario e quali sono fatte', () => {
  const d = upgrade({ version: 4, habits: [
    { id: 'l', name: 'Lettura', type: 'qty', target: 10, unit: 'pagine', step: 1, days: [4], created: '2026-09-01', recupero: 'accumula', notifica: { ora: '21:00', ripeti: 30, fino: '22:30' } },
    { id: 'p', name: 'Palestra', type: 'check', target: 1, unit: '', step: 1, days: [1], created: '2026-09-01' }
  ], logs: { '2026-09-24': { l: 10, p: 1 } } });
  const x = istantanea(d, new Date(2026, 8, 24, 12));
  uguale(x.promemoria, [{ id: 'l', nome: 'Lettura', giorni: [4], ora: '21:00', ripeti: 30, fino: '22:30', testo: 'Obiettivo: 10 pagine (più quello da recuperare)' }]);
  uguale(x.fatte, { '2026-09-24': ['l'], '2026-09-23': [] });
});
test('notifiche: orari sbagliati vengono puliti', () => {
  const h = o => upgrade({ version: 4, habits: [{ id: 'x', name: 'X', type: 'check', target: 1, unit: '', step: 1, days: [1], created: '2026-09-01', notifica: o }], logs: {} }).habits[0].notifica;
  uguale(h({ ora: '25:00' }), undefined);
  uguale(h({ ora: '21:00', ripeti: 7, fino: '20:00' }), { ora: '21:00', ripeti: 0, fino: '23:00' });
});

// il telefono: decifra un messaggio aes128gcm con la sua chiave privata
async function decifra(corpo, telefono, auth) {
  const enc = new TextEncoder(), sale = corpo.slice(0, 16), n = corpo[20], asPub = corpo.slice(21, 21 + n), dati = corpo.slice(21 + n);
  const uaPub = new Uint8Array(await crypto.subtle.exportKey('raw', telefono.publicKey));
  const as = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: as }, telefono.privateKey, 256));
  const hk = async (salt, ikm, info, l) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info },
    await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), l * 8));
  const cat = (...p) => { const o = new Uint8Array(p.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
  const ikm = await hk(auth, ecdh, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const cek = await hk(sale, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(sale, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const chiaro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, k, dati));
  uguale(chiaro[chiaro.length - 1], 2, 'delimitatore dell’ultimo blocco');
  return new TextDecoder().decode(chiaro.slice(0, -1));
}

// test asincroni: il mini-motore è sincrono, quindi si raccolgono gli esiti e si controllano dopo
export const provePush = (async () => {
  const telefono = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const p256dh = b64u(await crypto.subtle.exportKey('raw', telefono.publicKey));
  const messaggio = JSON.stringify({ titolo: 'Lettura', corpo: 'Obiettivo: 10 pagine 📖' });
  const corpo = await cifra(messaggio, p256dh, b64u(auth));
  const letto = await decifra(corpo, telefono, auth);

  const c = await nuoveChiavi();
  const intestazione = await firmaVapid('https://fcm.googleapis.com/fcm/send/abc', c, 'https://esempio.it/', Date.UTC(2026, 8, 24));
  const [, jwt, k] = intestazione.match(/^vapid t=([^,]+), k=(.+)$/);
  const [h, p, s] = jwt.split('.');
  const pub = await crypto.subtle.importKey('raw', deb64u(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const valida = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, deb64u(s), new TextEncoder().encode(h + '.' + p));
  const claims = JSON.parse(new TextDecoder().decode(deb64u(p)));
  return { messaggio, letto, valida, claims, lunghezza: corpo.length };
})();
