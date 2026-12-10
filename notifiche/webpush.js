// Web Push "a mano", con le sole funzioni crittografiche standard (WebCrypto):
// funziona uguale su Cloudflare Workers e in Node (per i test). Niente librerie esterne.
//
// - RFC 8291: il messaggio viene cifrato con le chiavi del telefono (p256dh e auth),
//   così il servizio push (Google, Mozilla, Apple) lo trasporta senza poterlo leggere.
// - RFC 8292 (VAPID): il server firma ogni invio con la sua chiave, così il servizio push
//   accetta solo messaggi che arrivano da noi.

const enc = new TextEncoder();
export const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function deb64u(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}
const unisci = (...parti) => {
  const out = new Uint8Array(parti.reduce((n, p) => n + p.length, 0));
  let i = 0; for (const p of parti) { out.set(p, i); i += p.length; }
  return out;
};

async function hkdf(salt, ikm, info, byte) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, byte * 8));
}

// Chiavi VAPID nuove: { pub: chiave pubblica (base64url, va al browser), jwk: chiave privata }
export async function nuoveChiavi() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), jwk: await crypto.subtle.exportKey('jwk', kp.privateKey) };
}

// Cifra il testo per un'iscrizione (formato aes128gcm). sale e chiavi del mittente si possono
// passare per i test; normalmente sono casuali a ogni invio.
export async function cifra(testo, p256dh, auth, prova = {}) {
  const uaPub = deb64u(p256dh), segreto = deb64u(auth);
  const ua = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const as = prova.mittente || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ua }, as.privateKey, 256));
  const ikm = await hkdf(segreto, ecdh, unisci(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const sale = prova.sale || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sale, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sale, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const chiave = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cifrato = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, chiave, unisci(enc.encode(testo), new Uint8Array([2]))));
  const intestazione = unisci(sale, new Uint8Array([0, 0, 16, 0]), new Uint8Array([asPub.length]), asPub); // rs = 4096
  return unisci(intestazione, cifrato);
}

// Firma VAPID: un piccolo "JWT" valido 12 ore per il servizio push dell'iscrizione.
export async function firmaVapid(endpoint, chiavi, soggetto, adesso = Date.now()) {
  const aud = new URL(endpoint).origin;
  const testa = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corpo = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(adesso / 1000) + 12 * 3600, sub: soggetto })));
  const priv = await crypto.subtle.importKey('jwk', chiavi.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const firma = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, enc.encode(testa + '.' + corpo));
  return `vapid t=${testa}.${corpo}.${b64u(firma)}, k=${chiavi.pub}`;
}

// Invia una notifica. Restituisce lo stato HTTP del servizio push:
// 201 = consegnata al servizio; 404 o 410 = iscrizione scaduta (va cancellata).
export async function inviaPush(iscrizione, messaggio, chiavi, soggetto, ttl = 3600) {
  const body = await cifra(JSON.stringify(messaggio), iscrizione.keys.p256dh, iscrizione.keys.auth);
  const r = await fetch(iscrizione.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await firmaVapid(iscrizione.endpoint, chiavi, soggetto),
      'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
      TTL: String(ttl), Urgency: 'high'
    },
    body
  });
  return r.status;
}
