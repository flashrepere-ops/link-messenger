import { auth, db } from './firebase-config.js';
import { maybeShowNovaCard } from './crosspromo.js';
import { openGlobalSearch, closeGlobalSearch } from './search.js';
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { collection, query, where, orderBy, limit, onSnapshot, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, increment, Timestamp, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
 
if (localStorage.getItem('darkMode') === 'true') {
  document.body.classList.add('dark-mode');
}
if (localStorage.getItem('powerSaver') === 'true') {
  document.body.classList.add('power-saver');
}
 
let currentUser = null;
let myData = null;
const autoChecked = new Set();
const storyUsers = new Map();
 
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const deliveredMarked = new Set();
 
const colors = ['#e53935','#8e24aa','#1e88e5','#00897b','#f4511e','#6d4c41','#00acc1','#43a047'];
 
function getColor(name) {
  let sum = 0;
  for (let c of name) sum += c.charCodeAt(0);
  return colors[sum % colors.length];
}
 
function getInitials(name) {
  return name ? name.charAt(0).toUpperCase() : '?';
}
 
function timeAgo(timestamp) {
  if (!timestamp) return '';
  const date = timestamp.toDate();
  const now = new Date();
  const diff = now - date;
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return 'maintenant';
  if (mins < 60) return `${mins}min`;
  if (hours < 24) return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (days < 7) return ['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'][date.getDay()];
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}
 
function createAvatar(user) {
  if (user.avatar) {
    return `<div class="avatar" style="background-image:url('${user.avatar}');background-size:cover;background-position:center"></div>`;
  }
  const color = getColor(user.username);
  const initials = getInitials(user.username);
  return `<div class="avatar" style="background:${color}">${initials}</div>`;
}
 
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = 'index.html';
    return;
  }
  currentUser = user;
 
  // Compte suspendu par l'administrateur
  try {
    const banned = await getDoc(doc(db, 'banned', user.uid));
    if (banned.exists()) {
      await signOut(auth);
      alert("Ton compte a été suspendu par l'administrateur.");
      window.location.href = 'index.html';
      return;
    }
  } catch(e) { /* règles non publiées : on continue */ }
 
  const userSnap = await getDoc(doc(db, 'users', user.uid));
  if (userSnap.exists()) {
    const userData = userSnap.data();
    myData = userData;
    const headerAvatar = document.getElementById('header-avatar');
    if (headerAvatar) {
      if (userData.avatar) {
        headerAvatar.style.backgroundImage = `url('${userData.avatar}')`;
        headerAvatar.style.backgroundSize = 'cover';
        headerAvatar.style.backgroundPosition = 'center';
        headerAvatar.textContent = '';
      } else {
        headerAvatar.textContent = getInitials(userData.username);
        headerAvatar.style.background = getColor(userData.username);
      }
    }
  }
 
  loadConversations();
  loadStories();
  handleAddParam();
});
 
window.openSettings = function() {
  window.location.href = 'settings.html';
}
 
window.showSearch = function() { openGlobalSearch(); }
window.closeSearch = function() { closeGlobalSearch(); }
 
window.switchTab = function(btn, tab) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  filterConversations(tab);
}
 
window.goToTab = function(btn, tab) {
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
 
  if (tab === 'home') {
    // déjà sur home, rien à faire
  } else if (tab === 'calls') {
    window.location.href = 'calls.html';
  } else if (tab === 'status') {
    window.location.href = 'status.html';
  } else if (tab === 'tools') {
    window.location.href = 'tools.html';
  } else if (tab === 'settings') {
    window.location.href = 'settings.html';
  }
}
 
let allConvs = [];
 
function filterConversations(tab) {
  let filtered = allConvs;
 
  if (tab === 'unread') {
    filtered = allConvs.filter(c => c.unread > 0);
  } else if (tab === 'favorites') {
    let fav = [];
    try { fav = JSON.parse(localStorage.getItem('favoriteContacts')) || []; } catch(e) {}
    filtered = allConvs.filter(c => fav.includes(c.otherUserId));
  }
 
  if (filtered.length === 0) {
    const list = document.getElementById('conversations-list');
    let msg = 'Aucune conversation';
    if (tab === 'unread') msg = 'Aucun message non lu';
    if (tab === 'favorites') msg = 'Aucun favori';
    list.innerHTML = `
      <div style="text-align:center;padding:40px;color:#8696a0">
        <div style="font-size:48px;margin-bottom:16px">💬</div>
        <p style="font-size:16px">${msg}</p>
      </div>
    `;
    return;
  }
 
  renderConversations(filtered);
}
 
function tickFor(c) {
  if (!c.lastSenderId || c.lastSenderId !== currentUser.uid || c.otherUserId === currentUser.uid) return '';
  const grey = n => '<span class="list-tick" style="color:#8696a0">' + window.icon(n) + '</span>';
  if (c.pending || !c.updatedAt) return grey('clock');
  const ms = c.updatedAt.toMillis();
  const readAt = c['readAt_' + c.otherUserId];
  const deliveredAt = c['deliveredAt_' + c.otherUserId];
  const read = readAt && readAt.toMillis && readAt.toMillis() >= ms;
  const delivered = read || (deliveredAt && deliveredAt.toMillis && deliveredAt.toMillis() >= ms);
  if (read) return '<span class="list-tick" style="color:#53bdeb">' + window.icon('check-double') + '</span>';
  return delivered ? grey('check-double') : grey('check');
}
 
function renderConversations(convs) {
  const list = document.getElementById('conversations-list');
  list.innerHTML = '';
  let pinned = [];
  try { pinned = JSON.parse(localStorage.getItem('pinnedConvs')) || []; } catch(e) {}
  const hidePreview = localStorage.getItem('hidePreview') === 'true';
  let i = 0;
 
  for (const c of convs) {
    const isSelf = c.otherUserId === currentUser.uid;
    const name = isSelf ? 'Messages enregistrés' : (c.otherUser.username || 'Utilisateur');
    const item = document.createElement('div');
    item.className = 'conv-item';
    item.style.setProperty('--i', Math.min(i++, 10));
    const unreadCount = c.unread || 0;
    const isPinned = pinned.includes(c.otherUserId);
    const avatar = isSelf
      ? '<div class="avatar" style="background:var(--accent-color)">' + window.icon('bookmark') + '</div>'
      : createAvatar(c.otherUser);
    const preview = hidePreview ? 'Message' : (c.lastMessage || 'Démarrer la discussion');
    if (unreadCount > 0 && !isSelf) item.classList.add('has-unread');
    item.innerHTML = '<div class="avatar-wrap">' + avatar + (!isSelf && isOnline(c.otherUser) ? '<span class="online-dot"></span>' : '') + '</div>' +
      '<div class="conv-info"><div class="conv-top"><span class="conv-name">' + (isPinned ? window.icon('pin') + ' ' : '') + esc(name) + '</span>' +
      '<span class="conv-time">' + timeAgo(c.updatedAt) + '</span></div>' +
      '<div class="conv-bottom"><span class="conv-last-msg">' + tickFor(c) + esc(preview) + '</span>' +
      (unreadCount > 0 && !isSelf ? '<span class="badge">' + unreadCount + '</span>' : '') + '</div></div>';
    item.onclick = () => window.startChat(c.otherUser.uid, name);
    list.appendChild(item);
  }
}
 
 
window.startChat = function(otherUid, otherUsername) {
  const ids = [currentUser.uid, otherUid].sort();
  const convId = ids.join('_');
  window.location.href = `chat.html?conv=${convId}&user=${otherUid}&name=${encodeURIComponent(otherUsername)}`;
}
 
window.openDirectory = async function() {
  const overlay = document.getElementById('directory-overlay');
  const list = document.getElementById('directory-list');
  overlay.style.display = 'flex';
  list.innerHTML = `<div class="loading"><div class="spinner"></div><p>Chargement...</p></div>`;
 
  try {
    const snap = await getDocs(collection(db, 'users'));
    const users = [];
    snap.forEach(d => {
      const u = d.data();
      if (u.uid !== currentUser.uid) users.push(u);
    });
 
    if (!users.length) {
      list.innerHTML = `<p style="text-align:center;padding:24px;color:#8696a0">Aucun autre utilisateur inscrit pour le moment.</p>`;
      return;
    }
 
    users.sort((a, b) => (a.username || '').localeCompare(b.username || ''));
 
    list.innerHTML = users.map(u => `
      <div class="directory-item">
        ${createAvatar(u)}
        <div class="directory-item-info">
          <div class="directory-item-name">${u.username || 'Utilisateur'}</div>
          <div class="directory-item-status">${u.status || "Hey, j'utilise Link Messenger !"}</div>
        </div>
        <button class="directory-item-btn" onclick="startChat('${u.uid}', '${(u.username || '').replace(/'/g, "\\'")}')">Discuter</button>
      </div>
    `).join('');
  } catch(e) {
    console.error(e);
    list.innerHTML = `<p style="text-align:center;padding:24px;color:#f15c6d">Erreur de chargement.</p>`;
  }
}
 
window.closeDirectory = function(event) {
  if (event && event.target.id !== 'directory-overlay') return;
  document.getElementById('directory-overlay').style.display = 'none';
}
 
function loadConversations() {
  const list = document.getElementById('conversations-list');
 
  const q = query(
    collection(db, 'conversations'),
    where('participants', 'array-contains', currentUser.uid)
  );
 
  onSnapshot(q, async (snap) => {
    if (snap.empty) {
      allConvs = [];
      window.__lmConvs = [];
      list.innerHTML = '<div class="home-empty"><img src="icons/icon-192.png" alt="" /><h3>Bienvenue sur Link</h3><p>Tu n\'as pas encore de discussion. Trouve un ami et envoie-lui ton premier message.</p><button onclick="openDirectory()">Trouver des personnes</button></div>';
      updateHero();
      return;
    }
 
    allConvs = [];
    const userPromises = new Map();
    for (const d of snap.docs) {
      const o = d.data().participants.find(p => p !== currentUser.uid) || currentUser.uid;
      if (!userPromises.has(o)) userPromises.set(o, getDoc(doc(db, 'users', o)).catch(() => null));
    }
    for (const d of snap.docs) {
      const data = d.data();
      const otherUid = data.participants.find(p => p !== currentUser.uid) || currentUser.uid;
      const userSnap = await userPromises.get(otherUid);
      if (!userSnap || !userSnap.exists()) continue;
      const unread = data[`unreadCount_${currentUser.uid}`] || 0;
      allConvs.push({ id: d.id, ...data, unread, otherUserId: otherUid, otherUser: userSnap.data(), pending: d.metadata.hasPendingWrites });
      if (unread > 0 && data.lastSenderId && data.lastSenderId !== currentUser.uid && otherUid !== currentUser.uid) maybeAutoReply(d.id, data, otherUid);
 
      // Distribué : mon appareil a bien reçu le dernier message de l'autre
      if (data.lastSenderId && data.lastSenderId !== currentUser.uid && data.updatedAt && otherUid !== currentUser.uid) {
        const mine = data['deliveredAt_' + currentUser.uid];
        const key = d.id + ':' + data.updatedAt.seconds;
        if (!(mine && mine.toMillis() >= data.updatedAt.toMillis()) && !deliveredMarked.has(key)) {
          deliveredMarked.add(key);
          updateDoc(doc(db, 'conversations', d.id), { ['deliveredAt_' + currentUser.uid]: serverTimestamp() }).catch(() => {});
        }
      }
    }
 
    let archived = [];
    let pinned = [];
    try { archived = JSON.parse(localStorage.getItem('archivedConvs')) || []; } catch(e) {}
    try { pinned = JSON.parse(localStorage.getItem('pinnedConvs')) || []; } catch(e) {}
 
    const keepArchived = localStorage.getItem('keepArchived') === 'true';
    allConvs = allConvs.filter(c => !archived.includes(c.otherUserId) || (!keepArchived && c.unread > 0));
 
    allConvs.sort((a, b) => {
      const aPinned = pinned.includes(a.otherUserId);
      const bPinned = pinned.includes(b.otherUserId);
      if (aPinned && !bPinned) return -1;
      if (!aPinned && bPinned) return 1;
      return (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0);
    });
 
    window.__lmConvs = allConvs;
    renderConversations(allConvs);
    updateHero();
  });
}
 
 
// ============ ANNONCE DE L'ADMINISTRATEUR ============
async function loadAnnouncement() {
  try {
    const snap = await getDocs(query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(1)));
    if (snap.empty) return;
    const d = snap.docs[0];
    if (localStorage.getItem('dismissedAnnouncement') === d.id) return;
    const banner = document.createElement('div');
    banner.className = 'announce-banner';
    const body = document.createElement('div');
    body.style.flex = '1';
    const title = document.createElement('b');
    title.textContent = '📢 Annonce';
    const text = document.createElement('span');
    text.textContent = d.data().text || '';
    body.appendChild(title);
    body.appendChild(text);
    const close = document.createElement('button');
    close.textContent = '✕';
    close.onclick = () => { localStorage.setItem('dismissedAnnouncement', d.id); banner.remove(); };
    banner.appendChild(body);
    banner.appendChild(close);
    const anchor = document.querySelector('.tabs-bar');
    if (anchor) anchor.insertAdjacentElement('afterend', banner);
  } catch(e) { /* collection absente ou règles non publiées */ }
}
loadAnnouncement();
maybeShowNovaCard();
 
 
// ============ AJOUT PAR CODE QR : home.html?add=IDENTIFIANT ============
async function handleAddParam() {
  const uid = new URLSearchParams(window.location.search).get('add');
  if (!uid || uid === currentUser.uid) return;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      window.history.replaceState(null, '', 'home.html');
      window.startChat(uid, snap.data().username || 'Contact');
    }
  } catch(e) { /* profil introuvable */ }
}
 
 
// ============ EN-TÊTE : SALUTATION ET RÉSUMÉ ============
function isOnline(u) {
  if (!u || !u.online || u.presenceHidden || !u.lastActive || !u.lastActive.toMillis) return false;
  return Date.now() - u.lastActive.toMillis() < 150000;
}
 
function updateHero() {
  const el = document.getElementById('hero-sub');
  if (!el) return;
  const name = myData && myData.username ? myData.username : '';
  const unread = (window.__lmConvs || []).reduce((n, c) => n + (c.otherUserId === currentUser.uid ? 0 : (c.unread || 0)), 0);
  const hello = name ? 'Bonjour ' + name : 'Bonjour';
  el.textContent = hello + ' · ' + (unread > 0 ? unread + (unread > 1 ? ' messages non lus' : ' message non lu') : 'tout est à jour');
}
 
// ============ STATUTS RÉCENTS (rangée du haut) ============
function loadStories() {
  const box = document.getElementById('stories');
  if (!box) return;
  const cutoff = Timestamp.fromMillis(Date.now() - 24 * 3600 * 1000);
  onSnapshot(query(collection(db, 'statuses'), where('createdAt', '>', cutoff)), async snap => {
    const latest = new Map();
    snap.forEach(d => {
      const st = d.data();
      const t = st.createdAt ? st.createdAt.toMillis() : Date.now();
      if (!latest.has(st.userId) || t > latest.get(st.userId)) latest.set(st.userId, t);
    });
    const others = [...latest.keys()].filter(id => id !== currentUser.uid).sort((a, b) => latest.get(b) - latest.get(a)).slice(0, 14);
    await Promise.all(others.filter(id => !storyUsers.has(id)).map(async id => {
      try { const u = await getDoc(doc(db, 'users', id)); if (u.exists()) storyUsers.set(id, u.data()); } catch (e) {}
    }));
 
    const mine = latest.has(currentUser.uid);
    let html = '<button class="story" style="--i:0" onclick="window.location.href=\'status.html#' + (mine ? 'u=' + encodeURIComponent(currentUser.uid) : 'new') + '\'">' +
      '<span class="story-ring ' + (mine ? '' : 'mine') + '">' + createAvatar(myData || { username: 'Moi' }) +
      (mine ? '' : '<span class="story-plus">' + window.icon('plus') + '</span>') + '</span><small>Mon statut</small></button>';
 
    others.forEach((id, i) => {
      const u = storyUsers.get(id);
      if (!u) return;
      const seen = Number(localStorage.getItem('seenStatusAt_' + id) || 0) >= latest.get(id);
      html += '<button class="story" style="--i:' + (i + 1) + '" onclick="window.location.href=\'status.html#u=' + encodeURIComponent(id) + '\'">' +
        '<span class="story-ring ' + (seen ? 'seen' : '') + '">' + createAvatar(u) + '</span><small>' + esc(u.username || '') + '</small></button>';
    });
    box.innerHTML = html;
  }, () => { box.innerHTML = ''; });
}
 
// ============ RÉPONSES AUTOMATIQUES ============
// Envoyées par mon appareil, en mon nom, seulement quand Link est ouvert (aucun serveur n'est nécessaire).
async function maybeAutoReply(convId, data, otherUid) {
  if (!myData) return;
  const key = convId + ':' + (data.updatedAt ? data.updatedAt.seconds : 0);
  if (autoChecked.has(key)) return;
  autoChecked.add(key);
  try {
    const away = myData.awayMsg;
    if (away && away.enabled && away.text) {
      const last = Number(localStorage.getItem('autoSent_' + convId) || 0);
      if (Date.now() - last > 6 * 3600 * 1000) {
        await sendAuto(convId, otherUid, away.text);
        localStorage.setItem('autoSent_' + convId, String(Date.now()));
        return;
      }
    }
    const greet = myData.greetingMsg;
    if (greet && greet.enabled && greet.text && !localStorage.getItem('greeted_' + convId)) {
      localStorage.setItem('greeted_' + convId, '1');
      const mine = await getDocs(query(collection(db, 'conversations', convId, 'messages'), where('senderId', '==', currentUser.uid), limit(1)));
      if (mine.empty) await sendAuto(convId, otherUid, greet.text);
    }
  } catch (e) { /* tant pis : on réessaiera au prochain message */ }
}
 
async function sendAuto(convId, otherUid, text) {
  await addDoc(collection(db, 'conversations', convId, 'messages'), { text, senderId: currentUser.uid, read: false, expiresAt: null, replyTo: null, auto: true, createdAt: serverTimestamp() });
  await setDoc(doc(db, 'conversations', convId), { participants: [currentUser.uid, otherUid], lastMessage: text, lastSenderId: currentUser.uid, updatedAt: serverTimestamp(), ['unreadCount_' + otherUid]: increment(1) }, { merge: true });
}