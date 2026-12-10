// Permesso delle notifiche e numero sull'icona dell'app.
// Le notifiche vere e proprie (anche ad app chiusa) arrivano dal server: vedi notifiche.js.
import { keyOf } from './utili.js';
import { data } from './dati.js';
import { scheduled, isDone } from './calcoli.js';

export function notificheSupportate() { return 'Notification' in window && 'serviceWorker' in navigator; }
export function permesso() { return notificheSupportate() ? Notification.permission : 'non-supportato'; } // 'granted' | 'denied' | 'default'

// abitudini previste oggi e non ancora fatte
function mancanti() {
  const oggi = new Date(), k = keyOf(oggi);
  return data.habits.filter(h => scheduled(h, oggi) && !isDone(data, h, k));
}

// Numero sull'icona dell'app installata = abitudini che mancano oggi (0 = nessun numero).
export function aggiornaBadge() {
  if (!('setAppBadge' in navigator)) return;
  const n = mancanti().length;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
