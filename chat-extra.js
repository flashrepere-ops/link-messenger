// =====================================================
// chat-extra.js : cœur de la discussion
//  - affichage des messages (réponses, réactions, stickers, coches, jours)
//  - menu d'appui long (répondre, réagir, transférer, épingler, enregistrer, modifier, infos, supprimer)
//  - présence « en ligne / vu à », « écrit... », message épinglé, stickers
// =====================================================
import { auth, db } from './firebase-config.js';
import {
  collection, query, orderBy, onSnapshot, doc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  deleteField, increment, serverTimestamp, where
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { STICKERS, stickerSvg, EMOJI_SETS, getCustomStickers, addCustomSticker, removeCustomSticker, cropToSticker } from './stickers.js';

const params = new URLSearchParams(window.location.search);
const convId = params.get('conv');
const otherUserId = params.get('user');
const otherName = params.get('name') || 'Contact';

const ic = (name, cls) => (window.icon ? window.icon(name, cls) : '');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let me = null;
let isSelf = false;
let convMeta = {};
let otherData = null;
let lastSnap = null;
let replyTarget = null;
let sheetOpen = false;
let firstLoad = true;
let firstRenderDone = false;
const msgMap = new Map();
const knownIds = new Set();

export const getReplyTarget = () => replyTarget;
export const clearReplyTarget = () => { replyTarget = null; refreshReplyBar(); };

// ---------- Conversation : mise à jour commune ----------
export async function bumpConversation(cId, otherUid, lastMessage) {
  const uid = auth.currentUser.uid;
  const data = { participants: [uid, otherUid], lastMessage, lastSenderId: uid, updatedAt: serverTimestamp() };
  if (otherUid !== uid) data['unreadCount_' + otherUid] = increment(1);
  await setDoc(doc(db, 'conversations', cId), data, { merge: true });
}

function expiryField() {
  const t = localStorage.getItem('autoDeleteTimer');
  if (!t || t === 'off') return null;
  return new Date(Date.now() + Number(t) * 1000);
}

// ---------- Démarrage ----------
export function startChatExtra(user) {
  me = user;
  isSelf = otherUserId === me.uid;
  setupHeader();
  buildReplyBar();
  buildPinnedBanner();
  setupStickerUI();
  setupTyping();
  setupInteractions();

  onSnapshot(
    query(collection(db, 'conversations', convId, 'messages'), orderBy('createdAt', 'asc')),
    snap => { lastSnap = snap; render(true); },
    () => {
      document.getElementById('messages-container').innerHTML =
        '<p class="chat-error">Impossible de charger les messages. Vérifie ta connexion et les règles Firestore.</p>';
    }
  );
  onSnapshot(doc(db, 'conversations', convId), snap => {
    convMeta = snap.exists() ? snap.data() : {};
    render(false);
    updatePinned();
    updateStatus();
  }, () => {});
  if (!isSelf && otherUserId) {
    onSnapshot(doc(db, 'users', otherUserId), snap => { otherData = snap.exists() ? snap.data() : null; updateStatus(); }, () => {});
  }
  setInterval(updateStatus, 3000);
}

// ---------- En-tête : présence ----------
function setupHeader() {
  const status = document.querySelector('.chat-status');
  if (status) status.textContent = '';
  if (isSelf) {
    const name = document.getElementById('chat-username');
    if (name) name.textContent = 'Messages enregistrés';
    const av = document.getElementById('chat-avatar');
    if (av) { av.style.background = 'var(--accent-color)'; av.style.backgroundImage = 'none'; av.innerHTML = ic('bookmark'); }
    document.querySelectorAll('.chat-header-icons button').forEach(b => {
      const h = b.getAttribute('onclick') || '';
      if (/startVideoCall|startAudioCall|toggleFavorite|blockCurrentUser/.test(h)) b.style.display = 'none';
    });
  }
}

function lastSeenLabel(ms) {
  const d = new Date(ms);
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const y = new Date(today); y.setDate(y.getDate() - 1);
  if (d >= today) return "vu aujourd'hui à " + hm;
  if (d >= y) return 'vu hier à ' + hm;
  return 'vu le ' + d.toLocaleDateString('fr-FR');
}

function updateStatus() {
  const el = document.querySelector('.chat-status');
  if (!el) return;
  if (isSelf) { el.textContent = 'Notes personnelles'; return; }
  const typing = convMeta['typing_' + otherUserId];
  if (typing && Date.now() - typing < 5000) { el.textContent = 'écrit...'; return; }
  if (!otherData || otherData.presenceHidden) { el.textContent = ''; return; }
  const last = otherData.lastActive && otherData.lastActive.toMillis ? otherData.lastActive.toMillis() : 0;
  if (otherData.online && last && Date.now() - last < 150000) { el.textContent = 'en ligne'; return; }
  el.textContent = last ? lastSeenLabel(last) : '';
}

function setupTyping() {
  const input = document.getElementById('message-input');
  let last = 0;
  input.addEventListener('input', () => {
    if (isSelf || !convMeta.participants) return;
    const now = Date.now();
    if (now - last < 2500) return;
    last = now;
    setDoc(doc(db, 'conversations', convId), { ['typing_' + me.uid]: now }, { merge: true }).catch(() => {});
  });
}

// ---------- Message épinglé ----------
function buildPinnedBanner() {
  const header = document.querySelector('.chat-header');
  const bar = document.createElement('div');
  bar.id = 'pinned-banner';
  bar.className = 'pinned-banner';
  bar.style.display = 'none';
  bar.onclick = () => {
    const p = convMeta.pinned;
    const el = p && document.querySelector('.message[data-id="' + p.id + '"]');
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1200); }
  };
  header.insertAdjacentElement('afterend', bar);
}

function updatePinned() {
  const bar = document.getElementById('pinned-banner');
  const p = convMeta.pinned;
  if (!p) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  bar.innerHTML = ic('pin') + '<span>' + esc(p.text || 'Message épinglé') + '</span>';
}

// ---------- Barre de réponse ----------
function buildReplyBar() {
  const bar = document.createElement('div');
  bar.id = 'reply-bar';
  bar.className = 'reply-bar';
  bar.style.display = 'none';
  bar.innerHTML = '<div class="reply-bar-body"><b></b><span></span></div><button type="button" aria-label="Annuler">' + ic('x') + '</button>';
  bar.querySelector('button').onclick = clearReplyTarget;
  document.querySelector('.message-input-area').insertAdjacentElement('beforebegin', bar);
}

function refreshReplyBar() {
  const bar = document.getElementById('reply-bar');
  if (!bar) return;
  if (!replyTarget) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  bar.querySelector('b').textContent = replyTarget.name;
  bar.querySelector('span').textContent = replyTarget.text;
}

function previewOf(m) {
  if (m.deleted) return 'Message supprimé';
  if (m.text) return m.text;
  if (m.sticker || m.stickerImage) return 'Sticker';
  if (m.image) return 'Photo';
  if (m.audio) return 'Message vocal';
  if (m.document) return 'Document : ' + (m.docName || '');
  if (m.location) return 'Position';
  if (m.poll) return 'Sondage : ' + m.poll.question;
  if (m.event) return 'Événement : ' + m.event.title;
  if (m.catalogue) return 'Produit : ' + m.catalogue.name;
  if (m.contactCard) return 'Contact : ' + m.contactCard.username;
  return 'Message';
}

// ---------- Affichage ----------
function getHidden() {
  try { return new Set(JSON.parse(localStorage.getItem('hiddenMsgs_' + convId)) || []); } catch (e) { return new Set(); }
}

function formatTime(ts) {
  return ts && ts.toDate ? ts.toDate().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
}

function dayLabel(ts) {
  if (!ts || !ts.toDate) return '';
  const d = ts.toDate();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const y = new Date(today); y.setDate(y.getDate() - 1);
  const day = new Date(d); day.setHours(0, 0, 0, 0);
  if (day.getTime() === today.getTime()) return "Aujourd'hui";
  if (day.getTime() === y.getTime()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function isEmojiOnly(text) {
  const t = (text || '').trim();
  return !!t && t.length <= 12 && /^(\p{Extended_Pictographic}\uFE0F?\u200D?)+$/u.test(t);
}

function tickHtml(msg, pending) {
  if (isSelf) return '';
  const grey = n => '<span class="msg-check" style="color:#8696a0">' + ic(n) + '</span>';
  if (pending || !msg.createdAt) return grey('clock');
  const ms = msg.createdAt.toMillis();
  const readAt = convMeta['readAt_' + otherUserId];
  const deliveredAt = convMeta['deliveredAt_' + otherUserId];
  const read = msg.read || (readAt && readAt.toMillis && readAt.toMillis() >= ms);
  const delivered = read || (deliveredAt && deliveredAt.toMillis && deliveredAt.toMillis() >= ms);
  if (read) return '<span class="msg-check" style="color:#53bdeb">' + ic('check-double') + '</span>';
  return delivered ? grey('check-double') : grey('check');
}

// Mise en forme : *gras*  _italique_  ~barré~  ||spoiler||   (les liens restent intacts)
function fmt(s) {
  return s.replace(/\|\|(.+?)\|\|/g, '<span class="spoiler">$1</span>')
    .replace(/\*(\S(?:[^*]*?\S)?)\*/g, '<b>$1</b>')
    .replace(/_(\S(?:[^_]*?\S)?)_/g, '<i>$1</i>')
    .replace(/~(\S(?:[^~]*?\S)?)~/g, '<s>$1</s>');
}

function linkify(text) {
  return String(text).split(/(https?:\/\/[^\s<]+)/g)
    .map((p, i) => (i % 2 ? '<a href="' + esc(p) + '" target="_blank" rel="noopener">' + esc(p) + '</a>' : fmt(esc(p))))
    .join('');
}

function bodyHtml(id, m) {
  if (m.deleted) return '<div class="msg-text deleted-text">' + ic('ban') + ' Ce message a été supprimé</div>';
  if (m.sticker) return '<div class="sticker-big">' + stickerSvg(m.sticker) + '</div>';
  if (m.stickerImage && /^data:image\//.test(m.stickerImage)) return '<img class="sticker-big sticker-photo" src="' + esc(m.stickerImage) + '" alt="Sticker">';
  if (m.audio && /^data:audio\//.test(m.audio)) return '<div class="audio-message"><audio controls src="' + esc(m.audio) + '"></audio></div>';
  if (m.image && /^data:image\//.test(m.image)) return '<img src="' + esc(m.image) + '" class="chat-photo" alt="Photo">';
  if (m.document) {
    const size = m.docSize ? Math.round(m.docSize / 1024) + ' Ko' : '';
    return '<a href="' + esc(m.document) + '" download="' + esc(m.docName) + '" class="doc-card" style="color:inherit;text-decoration:none"><span class="doc-card-icon">' + ic('file') +
      '</span><div><div class="struct-card-title">' + esc(m.docName) + '</div><div class="struct-card-sub">' + size + '</div></div></a>';
  }
  if (m.catalogue) {
    return '<div class="struct-card"><div class="struct-card-title">' + ic('store') + ' ' + esc(m.catalogue.name) + '</div>' +
      (m.catalogue.price ? '<div class="struct-card-sub">' + esc(m.catalogue.price) + ' F</div>' : '') +
      (m.catalogue.desc ? '<div class="struct-card-sub">' + esc(m.catalogue.desc) + '</div>' : '') + '</div>';
  }
  if (m.location) {
    const lat = Number(m.location.lat), lng = Number(m.location.lng);
    return '<a href="https://www.google.com/maps?q=' + lat + ',' + lng + '" target="_blank" rel="noopener" class="location-card"><div class="struct-card"><div class="struct-card-title">' +
      ic('pin-map') + ' Position partagée</div><div class="struct-card-sub">Ouvrir dans Google Maps</div></div></a>';
  }
  if (m.contactCard) return '<div class="struct-card"><div class="struct-card-title">' + ic('user') + ' ' + esc(m.contactCard.username) + '</div><div class="struct-card-sub">Contact partagé</div></div>';
  if (m.poll) {
    const votes = m.poll.votes || {};
    const mine = votes[me.uid];
    const counts = m.poll.options.map((_, i) => Object.values(votes).filter(v => v === i).length);
    return '<div class="struct-card"><div class="struct-card-title">' + ic('chart') + ' ' + esc(m.poll.question) + '</div>' +
      m.poll.options.map((o, i) => '<div class="poll-option-row ' + (mine === i ? 'voted' : '') + '" data-vote="' + i + '"><span>' + esc(o) + '</span><span>' + counts[i] + '</span></div>').join('') + '</div>';
  }
  if (m.event) {
    return '<div class="struct-card"><div class="struct-card-title">' + ic('calendar') + ' ' + esc(m.event.title) + '</div><div class="struct-card-sub">' +
      esc(m.event.date) + (m.event.time ? ' à ' + esc(m.event.time) : '') + '</div>' +
      (m.event.location ? '<div class="struct-card-sub">' + ic('pin-map') + ' ' + esc(m.event.location) + '</div>' : '') + '</div>';
  }
  const giant = localStorage.getItem('giantEmoji') !== 'false' && isEmojiOnly(m.text);
  return '<div class="msg-text ' + (giant ? 'msg-emoji-only' : '') + '">' + linkify(m.text || '') + '</div>';
}

function reactionsHtml(m) {
  if (m.deleted || !m.reactions) return '';
  const counts = {};
  Object.entries(m.reactions).forEach(([uid, e]) => { if (!counts[e]) counts[e] = { n: 0, mine: false }; counts[e].n++; if (uid === me.uid) counts[e].mine = true; });
  const chips = Object.entries(counts).map(([e, c]) => '<button type="button" class="reaction-chip ' + (c.mine ? 'mine' : '') + '" data-react="' + esc(e) + '">' + esc(e) + (c.n > 1 ? ' ' + c.n : '') + '</button>').join('');
  return chips ? '<div class="reactions">' + chips + '</div>' : '';
}

function buildMessage(id, m, isMine, pending) {
  const sticker = !m.deleted && (m.sticker || (m.stickerImage && /^data:image\//.test(m.stickerImage)));
  const div = document.createElement('div');
  div.dataset.id = id;
  div.className = 'message ' + (isMine ? 'mine' : 'theirs') + (sticker ? ' sticker-msg' : '') + (m.deleted ? ' deleted-msg' : '');
  const quote = !m.deleted && m.replyTo
    ? '<div class="reply-quote" data-goto="' + esc(m.replyTo.id) + '"><b>' + esc(m.replyTo.name) + '</b><span>' + esc(m.replyTo.text) + '</span></div>' : '';
  const fwd = !m.deleted && m.forwarded ? '<div class="fwd-label">' + ic('forward') + ' Transféré</div>' : '';
  const edited = !m.deleted && m.edited ? 'modifié · ' : '';
  div.innerHTML = fwd + quote + bodyHtml(id, m) + reactionsHtml(m) +
    '<div class="time">' + edited + formatTime(m.createdAt) + ' ' + (isMine ? tickHtml(m, pending) : '') + '</div>';
  return div;
}

function render(fromSnap) {
  if (!lastSnap) return;
  const container = document.getElementById('messages-container');
  const prevTop = container.scrollTop;
  const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 140;
  container.innerHTML = '';
  msgMap.clear();
  const hidden = getHidden();
  const clearedAt = Number(localStorage.getItem('clearedAt_' + convId) || 0);
  const unread = [];
  let hasNew = false;
  let lastDay = '';

  lastSnap.forEach(d => {
    const m = d.data();
    const created = m.createdAt ? m.createdAt.toMillis() : Date.now();
    if (created <= clearedAt || hidden.has(d.id)) return;
    if (m.expiresAt && m.expiresAt.toMillis() <= Date.now()) {
      if (m.senderId === me.uid) deleteDoc(doc(db, 'conversations', convId, 'messages', d.id)).catch(() => {});
      return;
    }
    const mine = m.senderId === me.uid;
    if (!mine && !m.read) unread.push(d.id);
    if (fromSnap && !firstLoad && !mine && !knownIds.has(d.id)) hasNew = true;
    knownIds.add(d.id);
    msgMap.set(d.id, m);

    const label = dayLabel(m.createdAt);
    if (label && label !== lastDay) {
      lastDay = label;
      const sep = document.createElement('div');
      sep.className = 'day-sep';
      sep.innerHTML = '<span>' + esc(label) + '</span>';
      container.appendChild(sep);
    }
    container.appendChild(buildMessage(d.id, m, mine, d.metadata.hasPendingWrites));
  });

  if (!firstRenderDone || (fromSnap && nearBottom)) container.scrollTop = container.scrollHeight;
  else container.scrollTop = prevTop;
  firstRenderDone = true;

  if (fromSnap) {
    let mutedList = [];
    try { mutedList = JSON.parse(localStorage.getItem('mutedConvs')) || []; } catch (e) {}
    if (hasNew && window.LM_notify && !mutedList.includes(otherUserId)) window.LM_notify();
    firstLoad = false;
    handleReadState(unread);
  }
}

function handleReadState(unreadIds) {
  if (isSelf) return;
  const mineUnreadCount = convMeta['unreadCount_' + me.uid] || 0;
  if (!unreadIds.length && !mineUnreadCount) return;
  const receipts = localStorage.getItem('readReceipts') !== 'false';
  if (receipts) unreadIds.forEach(id => updateDoc(doc(db, 'conversations', convId, 'messages', id), { read: true }).catch(() => {}));
  const upd = { ['unreadCount_' + me.uid]: 0, ['deliveredAt_' + me.uid]: serverTimestamp() };
  if (receipts) upd['readAt_' + me.uid] = serverTimestamp();
  setDoc(doc(db, 'conversations', convId), upd, { merge: true }).catch(() => {});
}

// ---------- Interactions : appui long, clics ----------
function setupInteractions() {
  const c = document.getElementById('messages-container');
  let timer = null, sx = 0, sy = 0;
  const cancel = () => { clearTimeout(timer); timer = null; };

  c.addEventListener('pointerdown', e => {
    const el = e.target.closest('.message');
    if (!el || e.target.closest('a, audio, button, [data-vote]')) return;
    sx = e.clientX; sy = e.clientY;
    timer = setTimeout(() => {
      timer = null;
      if (navigator.vibrate && localStorage.getItem('haptics') !== 'false') navigator.vibrate(12);
      openMessageSheet(el.dataset.id);
    }, 420);
  });
  c.addEventListener('pointermove', e => { if (timer && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) cancel(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => c.addEventListener(t, cancel));
  c.addEventListener('contextmenu', e => {
    const el = e.target.closest('.message');
    if (el) { e.preventDefault(); cancel(); openMessageSheet(el.dataset.id); }
  });

  c.addEventListener('click', e => {
    const quote = e.target.closest('[data-goto]');
    if (quote) {
      const target = document.querySelector('.message[data-id="' + quote.dataset.goto + '"]');
      if (target) { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); target.classList.add('flash'); setTimeout(() => target.classList.remove('flash'), 1200); }
      return;
    }
    const spoiler = e.target.closest('.spoiler');
    if (spoiler) { spoiler.classList.toggle('revealed'); return; }
    const vote = e.target.closest('[data-vote]');
    if (vote) { const msgEl = vote.closest('.message'); if (window.voteOnPoll) window.voteOnPoll(msgEl.dataset.id, Number(vote.dataset.vote)); return; }
    const chip = e.target.closest('[data-react]');
    if (chip) { const msgEl = chip.closest('.message'); toggleReaction(msgEl.dataset.id, chip.dataset.react); }
  });
}

function closeSheet() {
  const s = document.getElementById('msg-sheet');
  if (s) s.remove();
  sheetOpen = false;
}

function openMessageSheet(id) {
  const m = msgMap.get(id);
  if (!m || sheetOpen) return;
  sheetOpen = true;
  const mine = m.senderId === me.uid;
  const myReaction = m.reactions && m.reactions[me.uid];
  const pinnedNow = convMeta.pinned && convMeta.pinned.id === id;

  const actions = [];
  if (!m.deleted) {
    actions.push(['reply', 'Répondre', () => startReply(id, m)]);
    if (m.text) actions.push(['copy', 'Copier', () => navigator.clipboard.writeText(m.text).catch(() => {})]);
    actions.push(['forward', 'Transférer', () => openForward(m)]);
    actions.push(['pin', pinnedNow ? 'Détacher' : 'Épingler', () => togglePin(id, m, pinnedNow)]);
    if (!isSelf) actions.push(['bookmark', 'Enregistrer', () => saveToNotes(m)]);
    if (mine && m.text) actions.push(['edit', 'Modifier', () => openEdit(id, m)]);
    actions.push(['info', 'Infos', () => openInfo(m, mine)]);
  }
  actions.push(['trash', 'Supprimer pour moi', () => deleteForMe(id)]);
  if (mine && !m.deleted) actions.push(['trash', 'Supprimer pour tous', () => deleteForAll(id), true]);

  const overlay = document.createElement('div');
  overlay.id = 'msg-sheet';
  overlay.className = 'sheet-overlay';
  overlay.onclick = e => { if (e.target === overlay) closeSheet(); };

  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  const react = document.createElement('div');
  react.className = 'sheet-reactions';
  ['👍', '❤️', '😂', '😮', '😢', '🙏'].forEach(emo => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = emo;
    if (myReaction === emo) b.className = 'on';
    b.onclick = () => { closeSheet(); toggleReaction(id, emo); };
    react.appendChild(b);
  });
  if (!m.deleted) sheet.appendChild(react);

  actions.forEach(([icon, label, fn, danger]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sheet-action' + (danger ? ' danger' : '');
    b.innerHTML = ic(icon) + '<span>' + esc(label) + '</span>';
    b.onclick = () => { closeSheet(); fn(); };
    sheet.appendChild(b);
  });
  overlay.appendChild(sheet);
  document.body.appendChild(overlay);
}

// ---------- Actions ----------
function startReply(id, m) {
  replyTarget = { id, name: m.senderId === me.uid ? 'Vous' : otherName, text: previewOf(m).slice(0, 90) };
  refreshReplyBar();
  document.getElementById('message-input').focus();
}

async function toggleReaction(id, emoji) {
  const m = msgMap.get(id);
  if (!m) return;
  const ref = doc(db, 'conversations', convId, 'messages', id);
  const same = m.reactions && m.reactions[me.uid] === emoji;
  try { await updateDoc(ref, { ['reactions.' + me.uid]: same ? deleteField() : emoji }); } catch (e) { console.error(e); }
}

async function togglePin(id, m, pinnedNow) {
  try {
    await setDoc(doc(db, 'conversations', convId), { pinned: pinnedNow ? null : { id, text: previewOf(m).slice(0, 80), by: me.uid } }, { merge: true });
  } catch (e) { console.error(e); }
}

async function saveToNotes(m) {
  const notesId = [me.uid, me.uid].sort().join('_');
  try {
    await addDoc(collection(db, 'conversations', notesId, 'messages'), cloneContent(m, { saved: true }));
    await bumpConversation(notesId, me.uid, previewOf(m).slice(0, 60));
    toast('Enregistré dans Messages enregistrés');
  } catch (e) { toast('Enregistrement impossible'); }
}

function cloneContent(m, extra) {
  const keep = ['text', 'image', 'audio', 'document', 'docName', 'docSize', 'location', 'catalogue', 'contactCard', 'event', 'sticker', 'stickerImage'];
  const out = {};
  keep.forEach(k => { if (m[k] !== undefined) out[k] = m[k]; });
  if (m.poll) out.poll = { question: m.poll.question, options: m.poll.options, votes: {} };
  return Object.assign(out, { senderId: me.uid, read: false, expiresAt: expiryField(), createdAt: serverTimestamp() }, extra || {});
}

function deleteForMe(id) {
  const set = getHidden();
  set.add(id);
  localStorage.setItem('hiddenMsgs_' + convId, JSON.stringify([...set]));
  render(false);
}

async function deleteForAll(id) {
  if (!confirm('Supprimer ce message pour tout le monde ?')) return;
  const ref = doc(db, 'conversations', convId, 'messages', id);
  const gone = {};
  ['image', 'audio', 'document', 'docName', 'docSize', 'location', 'catalogue', 'contactCard', 'poll', 'event', 'sticker', 'stickerImage', 'reactions', 'replyTo'].forEach(k => { gone[k] = deleteField(); });
  try { await updateDoc(ref, Object.assign(gone, { deleted: true, text: '' })); } catch (e) { toast('Suppression impossible'); }
}

// ---------- Fenêtres ----------
function makeModal(inner) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.display = 'flex';
  overlay.innerHTML = '<div class="modal-box">' + inner + '</div>';
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  document.body.appendChild(overlay);
  return overlay;
}

function toast(text) {
  const t = document.createElement('div');
  t.className = 'mini-toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

function openEdit(id, m) {
  const ov = makeModal('<h3>Modifier le message</h3><textarea id="edit-text" rows="4" style="width:100%;padding:10px;border-radius:10px;margin-bottom:10px"></textarea>' +
    '<div class="modal-actions"><button class="modal-btn-secondary" data-x>Annuler</button><button class="modal-btn-primary" data-ok>Enregistrer</button></div>');
  const ta = ov.querySelector('#edit-text');
  ta.value = m.text;
  ov.querySelector('[data-x]').onclick = () => ov.remove();
  ov.querySelector('[data-ok]').onclick = async () => {
    const text = ta.value.trim();
    if (!text) return;
    try { await updateDoc(doc(db, 'conversations', convId, 'messages', id), { text, edited: true }); } catch (e) { toast('Modification impossible'); }
    ov.remove();
  };
}

function openInfo(m, mine) {
  const sent = m.createdAt ? m.createdAt.toDate().toLocaleString('fr-FR') : 'en cours';
  let status = '';
  if (mine && !isSelf) {
    const ms = m.createdAt ? m.createdAt.toMillis() : 0;
    const readAt = convMeta['readAt_' + otherUserId];
    const dAt = convMeta['deliveredAt_' + otherUserId];
    const read = m.read || (readAt && readAt.toMillis() >= ms);
    const delivered = read || (dAt && dAt.toMillis() >= ms);
    status = '<p class="info-line">' + ic(read ? 'check-double' : delivered ? 'check-double' : 'check') + ' ' + (read ? 'Lu' : delivered ? 'Distribué' : 'Envoyé') + '</p>';
  }
  const ov = makeModal('<h3>Infos du message</h3><p class="info-line">Envoyé : ' + esc(sent) + '</p>' + status +
    (m.expiresAt ? '<p class="info-line">' + ic('timer') + ' Disparaît le ' + esc(m.expiresAt.toDate().toLocaleString('fr-FR')) + '</p>' : '') +
    '<div class="modal-actions"><button class="modal-btn-secondary" data-x>Fermer</button></div>');
  ov.querySelector('[data-x]').onclick = () => ov.remove();
}

async function openForward(m) {
  const ov = makeModal('<h3>Transférer à</h3><div id="fwd-list" class="fwd-list"><p style="color:#8696a0">Chargement...</p></div>' +
    '<div class="modal-actions"><button class="modal-btn-secondary" data-x>Annuler</button></div>');
  ov.querySelector('[data-x]').onclick = () => ov.remove();
  const list = ov.querySelector('#fwd-list');
  try {
    const snap = await getDocs(query(collection(db, 'conversations'), where('participants', 'array-contains', me.uid)));
    const rows = [];
    for (const d of snap.docs) {
      const other = d.data().participants.find(p => p !== me.uid) || me.uid;
      let name = 'Messages enregistrés';
      if (other !== me.uid) {
        const us = await getDocs(query(collection(db, 'users'), where('uid', '==', other)));
        name = us.empty ? 'Contact' : (us.docs[0].data().username || 'Contact');
      }
      rows.push({ id: d.id, other, name });
    }
    if (!rows.length) { list.innerHTML = '<p style="color:#8696a0">Aucune discussion.</p>'; return; }
    list.innerHTML = '';
    rows.forEach(r => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fwd-row';
      b.innerHTML = ic(r.other === me.uid ? 'bookmark' : 'user') + '<span>' + esc(r.name) + '</span>';
      b.onclick = async () => {
        try {
          await addDoc(collection(db, 'conversations', r.id, 'messages'), cloneContent(m, { forwarded: true }));
          await bumpConversation(r.id, r.other, previewOf(m).slice(0, 60));
          toast('Message transféré');
        } catch (e) { toast('Transfert impossible'); }
        ov.remove();
      };
      list.appendChild(b);
    });
  } catch (e) { list.innerHTML = '<p style="color:#fda4af">Impossible de charger les discussions.</p>'; }
}

// ---------- Stickers ----------
let stickerPanel = null;
let stickerTab = 'link';
let manage = false;

function setupStickerUI() {
  const bar = document.querySelector('.message-input-area');
  const cam = bar.querySelector('button[onclick="openCamera()"]');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'input-icon-btn';
  btn.setAttribute('aria-label', 'Stickers');
  btn.innerHTML = ic('sticker');
  btn.onclick = toggleStickerPanel;
  bar.insertBefore(btn, cam);

  stickerPanel = document.createElement('div');
  stickerPanel.id = 'sticker-panel';
  stickerPanel.className = 'sticker-panel';
  stickerPanel.style.display = 'none';
  bar.insertAdjacentElement('beforebegin', stickerPanel);
}

function toggleStickerPanel() {
  const open = stickerPanel.style.display !== 'none';
  stickerPanel.style.display = open ? 'none' : 'block';
  if (!open) renderStickerPanel();
}

function renderStickerPanel() {
  const tabs = [['link', 'Link'], ['mine', 'Mes stickers'], ['emoji', 'Emojis']];
  stickerPanel.innerHTML = '<div class="sticker-tabs">' + tabs.map(([k, l]) => '<button type="button" data-tab="' + k + '" class="' + (stickerTab === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div><div class="sticker-grid" id="sticker-grid"></div>';
  stickerPanel.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { stickerTab = b.dataset.tab; renderStickerPanel(); }; });
  const grid = stickerPanel.querySelector('#sticker-grid');

  if (stickerTab === 'link') {
    STICKERS.forEach(s => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'sticker-cell'; b.title = s.name; b.innerHTML = s.svg;
      b.onclick = () => sendSticker({ sticker: s.id }, 'Sticker');
      grid.appendChild(b);
    });
  } else if (stickerTab === 'mine') {
    const add = document.createElement('button');
    add.type = 'button'; add.className = 'sticker-cell sticker-add'; add.innerHTML = ic('plus') + '<small>Créer</small>';
    const file = document.createElement('input');
    file.type = 'file'; file.accept = 'image/*'; file.style.display = 'none';
    file.onchange = async () => { if (file.files[0]) { try { addCustomSticker(await cropToSticker(file.files[0])); renderStickerPanel(); } catch (e) { toast('Image illisible'); } } };
    add.onclick = () => file.click();
    grid.appendChild(add); grid.appendChild(file);
    getCustomStickers().forEach((src, i) => {
      const wrapEl = document.createElement('div');
      wrapEl.className = 'sticker-cell';
      const img = document.createElement('img');
      img.src = src; img.alt = 'Sticker';
      wrapEl.appendChild(img);
      wrapEl.onclick = () => { if (manage) { removeCustomSticker(i); renderStickerPanel(); } else sendSticker({ stickerImage: src }, 'Sticker'); };
      if (manage) wrapEl.classList.add('deletable');
      grid.appendChild(wrapEl);
    });
    const m = document.createElement('button');
    m.type = 'button'; m.className = 'sticker-manage'; m.textContent = manage ? 'Terminé' : 'Supprimer des stickers';
    m.onclick = () => { manage = !manage; renderStickerPanel(); };
    stickerPanel.appendChild(m);
  } else {
    Object.entries(EMOJI_SETS).forEach(([name, list]) => {
      const h = document.createElement('div');
      h.className = 'emoji-head'; h.textContent = name;
      grid.appendChild(h);
      list.forEach(e => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'emoji-cell'; b.textContent = e;
        b.onclick = () => {
          const input = document.getElementById('message-input');
          input.value += e; input.focus();
          input.dispatchEvent(new Event('input'));
        };
        grid.appendChild(b);
      });
    });
  }
}

async function sendSticker(fields, label) {
  if (window.isUserBlocked && window.isUserBlocked()) { alert('Tu as bloqué cet utilisateur.'); return; }
  try {
    await addDoc(collection(db, 'conversations', convId, 'messages'),
      Object.assign({ text: '', senderId: me.uid, read: false, expiresAt: expiryField(), replyTo: replyTarget, createdAt: serverTimestamp() }, fields));
    clearReplyTarget();
    await bumpConversation(convId, otherUserId, label);
    stickerPanel.style.display = 'none';
  } catch (e) { toast('Envoi impossible'); }
}
