// Détermine si l'utilisateur connecté est administrateur de Link.
// Deux voies : un document admins/{uid} (créé dans la console Firebase) ou l'e-mail du propriétaire.
import { db } from './firebase-config.js';
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { APP_CONFIG } from './app-config.js';

export async function checkAdmin(user) {
  const byEmail = !!(user && user.email && (APP_CONFIG.adminEmails || []).includes(user.email.toLowerCase()));
  let byDoc = false;
  try { byDoc = (await getDoc(doc(db, 'admins', user.uid))).exists(); } catch (e) { byDoc = false; }
  return {
    show: byDoc || byEmail,                                   // afficher l'entrée « Administration »
    ok: byDoc || (byEmail && user.emailVerified),             // actions autorisées
    needsVerification: byEmail && !byDoc && !user.emailVerified
  };
}
