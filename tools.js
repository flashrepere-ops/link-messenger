// Page Outils : raccourcis et fonctions pratiques
import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { collection, addDoc, setDoc, doc, getDocs, query, where, increment, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { watchWallet, formatFCFA } from './wallet.js';
 
if (localStorage.getItem('darkMode') === 'true') document.body.classList.add('dark-mode');
if (localStorage.getItem('powerSaver') === 'true') document.body.classList.add('power-saver');
const savedAccent = localStorage.getItem('accentColor');
if (savedAccent) document.documentElement.style.setProperty('--accent-color', savedAccent);
 
const ic = n => (window.icon ? window.icon(n) : '');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let me = null;
let myName = '';
 
function toast(text, isError) {
  const e = document.getElementById('settings-msg');
  e.textContent = text;
  e.style.color = isError ? '#fda4af' : '#6ee7b7';
  setTimeout(() => { e.textContent = ''; }, 2600);
}
 
function makeModal(inner) {
  const ov = document.createElement('div');
  ov.className = 'modal-overlay';
  ov.style.display = 'flex';
  ov.innerHTML = '<div class="modal-box">' + inner + '</div>';
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
  document.body.appendChild(ov);
  return ov;
}
 
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'index.html'; return; }
  me = user;
  try {
    const us = await getDocs(query(collection(db, 'users'), where('uid', '==', user.uid)));
    if (!us.empty) myName = us.docs[0].data().username || '';
  } catch (e) {}
  watchWallet(user.uid, w => { document.getElementById('tool-wallet').textContent = 'Solde de test : ' + formatFCFA(w.balance); });
  document.getElementById('economy-toggle').checked = localStorage.getItem('economyMode') === 'true';
  if (location.hash === '#saved') openSaved();
  if (location.hash === '#qr') openQr();
  if (location.hash === '#broadcast') openBroadcast();
});
 
window.goSettings = view => { window.location.href = 'settings.html#' + view; };
 
window.openSaved = () => {
  const id = [me.uid, me.uid].sort().join('_');
  window.location.href = 'chat.html?conv=' + id + '&user=' + me.uid + '&name=' + encodeURIComponent('Messages enregistrés');
};
 
window.inviteFriend = async () => {
  const url = new URL('index.html', window.location.href).href;
  const text = 'Rejoins-moi sur Link Messenger !';
  try {
    if (navigator.share) { await navigator.share({ title: 'Link Messenger', text, url }); return; }
    await navigator.clipboard.writeText(text + ' ' + url);
    toast('Lien d\'invitation copié !');
  } catch (e) { /* partage annulé */ }
};
 
window.toggleEconomy = () => {
  const on = document.getElementById('economy-toggle').checked;
  localStorage.setItem('economyMode', on);
  localStorage.setItem('powerSaver', on);
  localStorage.setItem('uploadQuality', on ? 'saver' : 'standard');
  document.body.classList.toggle('power-saver', on);
  toast(on ? 'Mode économie activé' : 'Mode économie désactivé');
};
 
// ---------- Code QR ----------
function loadQrLib() {
  return new Promise((resolve, reject) => {
    if (window.qrcode) { resolve(); return; }
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}
 
window.openQr = async () => {
  const link = new URL('home.html?add=' + encodeURIComponent(me.uid), window.location.href).href;
  const ov = makeModal('<h3>Mon code QR</h3><div id="qr-box" class="qr-box">Génération...</div><p class="qr-name">' + esc(myName) + '</p>' +
    '<p style="font-size:12px;color:#8696a0;text-align:center;line-height:1.5">Une personne qui scanne ce code avec son appareil photo ouvre Link directement sur ta discussion.</p>' +
    '<div class="modal-actions"><button class="modal-btn-secondary" data-copy>Copier le lien</button><button class="modal-btn-primary" data-x>Fermer</button></div>');
  ov.querySelector('[data-x]').onclick = () => ov.remove();
  ov.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Lien copié !'); } catch (e) {} };
  try {
    await loadQrLib();
    const qr = window.qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    ov.querySelector('#qr-box').innerHTML = qr.createSvgTag(6, 2);
  } catch (e) {
    ov.querySelector('#qr-box').innerHTML = '<p style="word-break:break-all;font-size:12px">' + esc(link) + '</p>';
  }
};
 
// ---------- Diffusion ----------
window.openBroadcast = async () => {
  const ov = makeModal('<h3>Diffusion</h3><textarea id="bc-text" rows="3" placeholder="Ton message..." style="width:100%;padding:10px;border-radius:10px;margin-bottom:10px"></textarea>' +
    '<div id="bc-list" class="fwd-list"><p style="color:#8696a0">Chargement...</p></div>' +
    '<div class="modal-actions"><button class="modal-btn-secondary" data-x>Annuler</button><button class="modal-btn-primary" data-ok>Envoyer</button></div>');
  ov.querySelector('[data-x]').onclick = () => ov.remove();
  const list = ov.querySelector('#bc-list');
  const targets = [];
  try {
    const snap = await getDocs(query(collection(db, 'conversations'), where('participants', 'array-contains', me.uid)));
    for (const d of snap.docs) {
      const other = d.data().participants.find(p => p !== me.uid);
      if (!other) continue;
      const us = await getDocs(query(collection(db, 'users'), where('uid', '==', other)));
      targets.push({ id: d.id, other, name: us.empty ? 'Contact' : (us.docs[0].data().username || 'Contact') });
    }
    if (!targets.length) { list.innerHTML = '<p style="color:#8696a0">Aucune discussion pour le moment.</p>'; }
    else {
      list.innerHTML = targets.map((t, i) => '<label class="group-member-row"><input type="checkbox" data-i="' + i + '"><span>' + esc(t.name) + '</span></label>').join('');
    }
  } catch (e) { list.innerHTML = '<p style="color:#fda4af">Impossible de charger les discussions.</p>'; }
 
  ov.querySelector('[data-ok]').onclick = async () => {
    const text = ov.querySelector('#bc-text').value.trim();
    const chosen = [...ov.querySelectorAll('input[data-i]:checked')].map(c => targets[Number(c.dataset.i)]);
    if (!text) { toast('Écris un message d\'abord.', true); return; }
    if (!chosen.length) { toast('Choisis au moins un contact.', true); return; }
    let ok = 0;
    for (const t of chosen) {
      try {
        await addDoc(collection(db, 'conversations', t.id, 'messages'), { text, senderId: me.uid, read: false, expiresAt: null, replyTo: null, broadcast: true, createdAt: serverTimestamp() });
        await setDoc(doc(db, 'conversations', t.id), { participants: [me.uid, t.other], lastMessage: text, lastSenderId: me.uid, updatedAt: serverTimestamp(), ['unreadCount_' + t.other]: increment(1) }, { merge: true });
        ok++;
      } catch (e) { /* on continue avec les autres */ }
    }
    ov.remove();
    toast('Message envoyé à ' + ok + ' contact' + (ok > 1 ? 's' : ''));
  };
};