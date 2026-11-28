// Présence : « en ligne » réel et « vu à ... », respectant le réglage de confidentialité.
import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { doc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
 
const BEAT_MS = 90000;   // un battement toutes les 90 secondes tant que la page est visible
let timer = null;
 
function hidden() { return (localStorage.getItem('lastSeenPrivacy') || 'everyone') === 'nobody'; }
 
async function write(uid, online) {
  try {
    if (hidden()) { await updateDoc(doc(db, 'users', uid), { presenceHidden: true, online: false }); return; }
    await updateDoc(doc(db, 'users', uid), { presenceHidden: false, online, lastActive: serverTimestamp() });
  } catch (e) { /* profil absent ou règles : on ignore */ }
}
 
function start(uid) {
  const goOnline = () => { write(uid, true); clearInterval(timer); timer = setInterval(() => { if (!document.hidden) write(uid, true); }, BEAT_MS); };
  const goOffline = () => { clearInterval(timer); write(uid, false); };
  if (!document.hidden) goOnline();
  document.addEventListener('visibilitychange', () => (document.hidden ? goOffline() : goOnline()));
  window.addEventListener('pagehide', goOffline);
}
 
onAuthStateChanged(auth, user => { if (user) start(user.uid); });