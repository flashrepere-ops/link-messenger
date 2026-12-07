// =====================================================
// Recherche globale : discussions, messages, utilisateurs, groupes, réglages et outils
// =====================================================
import { auth, db } from './firebase-config.js';
import { collection, getDocs, query, where, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const ic = (n) => (window.icon ? window.icon(n) : '');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const PAGES = [
  ['Compte et profil', 'settings.html#view-compte', 'nom statut photo biographie mot de passe supprimer compte email'],
  ['Confidentialité et sécurité', 'settings.html#view-confidentialite', 'bloqués accusés de lecture vu dernière fois code pin verrouillage messages éphémères auto-suppression'],
  ['Notifications et sons', 'settings.html#view-notifications', 'tonalité sonnerie vibration alertes sons'],
  ['Discussion et apparence', 'settings.html#view-apparence', 'thème sombre clair couleur accent taille texte fond écran entrée envoie émojis'],
  ['Données, stockage et réseau', 'settings.html#view-donnees', 'cache stockage qualité photos économie énergie langue'],
  ['Fonctionnalités avancées', 'settings.html#view-fonctionnalites', 'groupes favoris dossiers archivées message accueil absence réponses rapides historique'],
  ['Dynamisme et confort', 'settings.html#view-experience', 'animations haptique bulles police compact heures calmes vocaux vitesse verrouillage automatique'],
  ['Accessibilité', 'settings.html#view-accessibilite', 'contraste gras'],
  ['Avancé et développeur', 'settings.html#view-avance', 'identifiant uid logs réinitialiser'],
  ['Ma boutique', 'shop.html', 'boutique catalogue produits facture vendre commerce business'],
  ['Messages enregistrés', 'tools.html#saved', 'notes personnelles enregistrer'],
  ['Mon code QR', 'tools.html#qr', 'qr code partager profil ajouter ami'],
  ['Diffusion', 'tools.html#broadcast', 'envoyer à plusieurs liste diffusion'],
  ['Link Pay', 'tools.html', 'portefeuille solde argent paiement'],
  ['Lia, l\'assistante', 'ai.html', 'ia intelligence artificielle assistante bot']
];

const CHIPS = [['all', 'Tout'], ['chats', 'Discussions'], ['messages', 'Messages'], ['users', 'Utilisateurs'], ['groups', 'Groupes'], ['settings', 'Réglages']];

let ready = false;
let chip = 'all';
let usersCache = null;
let groupsCache = null;
const msgCache = new Map();
let timer = null;

function el(id) { return document.getElementById(id); }

function init() {
  if (ready) return;
  ready = true;
  el('search-chips').innerHTML = CHIPS.map(([k, l]) => '<button type="button" data-chip="' + k + '" class="' + (k === chip ? 'on' : '') + '">' + l + '</button>').join('');
  el('search-chips').addEventListener('click', e => {
    const b = e.target.closest('[data-chip]');
    if (!b) return;
    chip = b.dataset.chip;
    el('search-chips').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    run();
  });
  el('global-search-input').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 220); });
  el('search-results').addEventListener('click', e => {
    const r = e.target.closest('[data-act]');
    if (!r) return;
    if (r.dataset.act === 'chat') window.startChat(r.dataset.uid, r.dataset.name);
    else if (r.dataset.act === 'group') window.location.href = 'group.html?id=' + encodeURIComponent(r.dataset.id) + '&name=' + encodeURIComponent(r.dataset.name);
    else if (r.dataset.act === 'url') window.location.href = r.dataset.url;
  });
}

export function openGlobalSearch() {
  init();
  el('search-overlay').style.display = 'flex';
  const input = el('global-search-input');
  input.value = '';
  run();
  setTimeout(() => input.focus(), 50);
}

export function closeGlobalSearch() {
  el('search-overlay').style.display = 'none';
}

async function loadUsers() {
  if (usersCache) return usersCache;
  try { usersCache = (await getDocs(collection(db, 'users'))).docs.map(d => d.data()); } catch (e) { usersCache = []; }
  return usersCache;
}

async function loadGroups() {
  if (groupsCache) return groupsCache;
  try {
    const snap = await getDocs(query(collection(db, 'groups'), where('members', 'array-contains', auth.currentUser.uid)));
    groupsCache = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
  } catch (e) { groupsCache = []; }
  return groupsCache;
}

async function loadMessagesOf(convId) {
  if (msgCache.has(convId)) return msgCache.get(convId);
  let list = [];
  try {
    const snap = await getDocs(query(collection(db, 'conversations', convId, 'messages'), orderBy('createdAt', 'desc'), limit(150)));
    const clearedAt = Number(localStorage.getItem('clearedAt_' + convId) || 0);
    list = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(m => m.text && !m.deleted && (!m.createdAt || m.createdAt.toMillis() > clearedAt));
  } catch (e) { list = []; }
  msgCache.set(convId, list);
  return list;
}

function snippet(text, q) {
  const i = norm(text).indexOf(q);
  if (i < 0) return esc(text.slice(0, 80));
  const start = Math.max(0, i - 25);
  const part = text.slice(start, start + 90);
  const rel = i - start;
  return (start > 0 ? '…' : '') + esc(part.slice(0, rel)) + '<mark>' + esc(part.slice(rel, rel + q.length)) + '</mark>' + esc(part.slice(rel + q.length));
}

function section(title, rows) {
  return rows.length ? '<div class="search-section"><div class="search-section-title">' + title + ' <span>' + rows.length + '</span></div>' + rows.join('') + '</div>' : '';
}

function row(icon, title, sub, attrs) {
  return '<button type="button" class="search-row" ' + attrs + '><span class="search-row-icon">' + ic(icon) + '</span><span class="search-row-text"><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span></button>';
}

async function run() {
  const out = el('search-results');
  const q = norm(el('global-search-input').value.trim().replace(/^@/, ''));
  if (!q) {
    out.innerHTML = '<p class="search-hint">Cherche une personne, un message, un groupe ou un réglage.</p>';
    return;
  }
  out.innerHTML = '<p class="search-hint">Recherche...</p>';
  const me = auth.currentUser ? auth.currentUser.uid : '';
  const want = k => chip === 'all' || chip === k;
  const sections = [];

  const convs = window.__lmConvs || [];
  if (want('chats')) {
    const rows = convs.filter(c => norm(c.otherUser && c.otherUser.username).includes(q)).slice(0, 15)
      .map(c => row('chat', esc(c.otherUser.username), esc(c.lastMessage || ''), 'data-act="chat" data-uid="' + esc(c.otherUser.uid) + '" data-name="' + esc(c.otherUser.username) + '"'));
    sections.push(section('Discussions', rows));
  }
  if (want('users')) {
    const users = await loadUsers();
    const rows = users.filter(u => u.uid !== me && (norm(u.username).includes(q) || norm(u.email).includes(q))).slice(0, 15)
      .map(u => row('user', esc(u.username), esc(u.status || ''), 'data-act="chat" data-uid="' + esc(u.uid) + '" data-name="' + esc(u.username) + '"'));
    sections.push(section('Utilisateurs', rows));
  }
  if (want('groups')) {
    const groups = await loadGroups();
    const rows = groups.filter(g => norm(g.name).includes(q)).slice(0, 15)
      .map(g => row('users', esc(g.name), (g.members || []).length + ' membres', 'data-act="group" data-id="' + esc(g.id) + '" data-name="' + esc(g.name) + '"'));
    sections.push(section('Groupes', rows));
  }
  if (want('messages') && q.length >= 2) {
    const found = [];
    for (const c of convs.slice(0, 15)) {
      const msgs = await loadMessagesOf(c.id);
      msgs.filter(m => norm(m.text).includes(q)).slice(0, 3).forEach(m => found.push({ c, m }));
      if (found.length >= 30) break;
    }
    const rows = found.map(({ c, m }) => row('search', esc(c.otherUser.username), snippet(m.text, q), 'data-act="chat" data-uid="' + esc(c.otherUser.uid) + '" data-name="' + esc(c.otherUser.username) + '"'));
    sections.push(section('Messages', rows));
  }
  if (want('settings')) {
    const rows = PAGES.filter(([t, , k]) => norm(t).includes(q) || norm(k).includes(q))
      .map(([t, url]) => row('settings', esc(t), '', 'data-act="url" data-url="' + esc(url) + '"'));
    sections.push(section('Réglages et outils', rows));
  }
  const html = sections.join('');
  out.innerHTML = html || '<p class="search-hint">Aucun résultat.</p>';
}
