// =====================================================
// Boutique Link : ta discussion devient ta boutique (catalogue, commande par discussion, facture)
// =====================================================
import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { doc, getDoc, setDoc, collection, getDocs, addDoc, deleteDoc, query, orderBy, increment, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { formatFCFA } from './wallet-format.js';

if (localStorage.getItem('darkMode') === 'true') document.body.classList.add('dark-mode');
if (localStorage.getItem('powerSaver') === 'true') document.body.classList.add('power-saver');
const savedAccent = localStorage.getItem('accentColor');
if (savedAccent) document.documentElement.style.setProperty('--accent-color', savedAccent);

const ic = n => (window.icon ? window.icon(n) : '');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(window.location.search);

let me = null, shopId = null, isOwner = false, shop = null, products = [];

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
  shopId = params.get('id') || user.uid;
  isOwner = shopId === user.uid;
  await load();
});

async function load() {
  try {
    const snap = await getDoc(doc(db, 'businesses', shopId));
    shop = snap.exists() ? snap.data() : null;
    if (shop) {
      const ps = await getDocs(query(collection(db, 'businesses', shopId, 'products'), orderBy('createdAt', 'desc')));
      products = ps.docs.map(d => Object.assign({ id: d.id }, d.data()));
    }
  } catch (e) {
    document.getElementById('shop-root').innerHTML = '<p class="shop-empty">Impossible de charger la boutique. Vérifie ta connexion et les règles Firestore.</p>';
    return;
  }
  render();
}

function render() {
  const root = document.getElementById('shop-root');
  document.getElementById('shop-title').textContent = shop ? shop.name : 'Boutique';

  if (!shop && !isOwner) { root.innerHTML = '<p class="shop-empty">Cette boutique n\'existe pas.</p>'; return; }

  if (!shop && isOwner) {
    root.innerHTML = '<div class="shop-card"><h2>Crée ta boutique</h2><p>Ta discussion devient ta boutique : tes clients voient ton catalogue et te commandent directement dans Link.</p>' +
      '<input type="text" id="sh-name" placeholder="Nom de la boutique" style="margin-top:14px" />' +
      '<input type="text" id="sh-region" placeholder="Ville ou région" />' +
      '<textarea id="sh-desc" rows="3" placeholder="Ce que tu vends" style="width:100%;padding:10px;border-radius:12px;margin-bottom:10px"></textarea>' +
      '<button class="settings-btn" style="width:100%" id="sh-create">Créer ma boutique</button></div>';
    document.getElementById('sh-create').onclick = createShop;
    return;
  }

  let html = '<div class="shop-card"><h2>' + esc(shop.name) + '</h2>' +
    (shop.region ? '<p>' + ic('pin-map') + ' ' + esc(shop.region) + '</p>' : '') +
    (shop.description ? '<p style="margin-top:6px">' + esc(shop.description) + '</p>' : '') + '<div class="shop-actions">';
  if (isOwner) {
    html += '<button class="primary" id="sh-add">' + ic('plus') + ' Produit</button><button id="sh-inv">' + ic('file') + ' Facture</button>' +
      '<button id="sh-share">' + ic('share') + ' Partager</button><button id="sh-qr">' + ic('qr') + ' QR</button><button id="sh-edit">' + ic('edit') + ' Modifier</button>';
  } else {
    html += '<button class="primary" id="sh-chat">' + ic('chat') + ' Écrire au vendeur</button>';
  }
  html += '</div></div>';

  if (!products.length) html += '<p class="shop-empty">' + (isOwner ? 'Ajoute ton premier produit avec le bouton Produit.' : 'Aucun produit pour le moment.') + '</p>';
  else {
    html += '<div class="product-grid">' + products.map(p =>
      '<div class="product"><div class="product-img">' + (p.image && /^data:image\//.test(p.image) ? '<img src="' + esc(p.image) + '" alt="">' : ic('image')) + '</div>' +
      '<div class="product-body"><b>' + esc(p.name) + '</b><span class="product-price">' + formatFCFA(p.price) + '</span>' + (p.desc ? '<small>' + esc(p.desc) + '</small>' : '') +
      (isOwner ? '<button class="product-btn danger" data-del="' + esc(p.id) + '">Supprimer</button>' : '<button class="product-btn" data-order="' + esc(p.id) + '">Commander</button>') +
      '</div></div>').join('') + '</div>';
  }
  root.innerHTML = html;

  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on('sh-add', openAddProduct); on('sh-inv', openInvoice); on('sh-share', shareShop); on('sh-qr', showQr); on('sh-edit', openEditShop);
  on('sh-chat', () => goChat());
  root.querySelectorAll('[data-del]').forEach(b => { b.onclick = () => deleteProduct(b.dataset.del); });
  root.querySelectorAll('[data-order]').forEach(b => { b.onclick = () => orderProduct(products.find(p => p.id === b.dataset.order)); });
}

async function createShop() {
  const name = document.getElementById('sh-name').value.trim();
  if (!name) { toast('Donne un nom à ta boutique.', true); return; }
  try {
    await setDoc(doc(db, 'businesses', me.uid), {
      ownerId: me.uid, name,
      region: document.getElementById('sh-region').value.trim(),
      description: document.getElementById('sh-desc').value.trim(),
      createdAt: serverTimestamp()
    });
    toast('Boutique créée !');
    await load();
  } catch (e) { toast('Création impossible (règles Firestore ?).', true); }
}

function openEditShop() {
  const ov = makeModal('<h3>Modifier la boutique</h3><input type="text" id="e-name" /><input type="text" id="e-region" placeholder="Ville ou région" /><textarea id="e-desc" rows="3" style="width:100%;padding:10px;border-radius:12px;margin-bottom:10px"></textarea>' +
    '<div class="modal-actions"><button class="modal-btn-secondary" data-x>Annuler</button><button class="modal-btn-primary" data-ok>Enregistrer</button></div>');
  ov.querySelector('#e-name').value = shop.name || '';
  ov.querySelector('#e-region').value = shop.region || '';
  ov.querySelector('#e-desc').value = shop.description || '';
  ov.querySelector('[data-x]').onclick = () => ov.remove();
  ov.querySelector('[data-ok]').onclick = async () => {
    const name = ov.querySelector('#e-name').value.trim();
    if (!name) return;
    try {
      await setDoc(doc(db, 'businesses', me.uid), { name, region: ov.querySelector('#e-region').value.trim(), description: ov.querySelector('#e-desc').value.trim() }, { merge: true });
      ov.remove(); await load();
    } catch (e) { toast('Modification impossible.', true); }
  };
}

function openAddProduct() {
  const ov = makeModal('<h3>Nouveau produit</h3><input type="text" id="p-name" placeholder="Nom du produit" /><input type="number" id="p-price" placeholder="Prix en F" min="0" />' +
    '<textarea id="p-desc" rows="2" placeholder="Description (facultatif)" style="width:100%;padding:10px;border-radius:12px;margin-bottom:10px"></textarea>' +
    '<button type="button" class="settings-btn" id="p-photo-btn" style="width:100%;margin-bottom:10px">' + ic('image') + ' Choisir une photo</button><input type="file" id="p-file" accept="image/*" style="display:none" /><div id="p-preview"></div>' +
    '<div class="modal-actions"><button class="modal-btn-secondary" data-x>Annuler</button><button class="modal-btn-primary" data-ok>Ajouter</button></div>');
  let image = '';
  ov.querySelector('#p-photo-btn').onclick = () => ov.querySelector('#p-file').click();
  ov.querySelector('#p-file').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = async () => {
      image = window.LM_compressDataUrl ? await window.LM_compressDataUrl(r.result, 640) : r.result;
      ov.querySelector('#p-preview').innerHTML = '<img src="' + image + '" style="width:100%;border-radius:12px;margin-bottom:10px" alt="">';
    };
    r.readAsDataURL(f);
  };
  ov.querySelector('[data-x]').onclick = () => ov.remove();
  ov.querySelector('[data-ok]').onclick = async () => {
    const name = ov.querySelector('#p-name').value.trim();
    const price = Number(ov.querySelector('#p-price').value);
    if (!name || !(price >= 0)) { toast('Nom et prix requis.', true); return; }
    try {
      await addDoc(collection(db, 'businesses', me.uid, 'products'), { name, price: Math.round(price), desc: ov.querySelector('#p-desc').value.trim(), image, createdAt: serverTimestamp() });
      ov.remove(); toast('Produit ajouté !'); await load();
    } catch (e) { toast('Ajout impossible.', true); }
  };
}

async function deleteProduct(id) {
  if (!confirm('Supprimer ce produit ?')) return;
  try { await deleteDoc(doc(db, 'businesses', me.uid, 'products', id)); await load(); } catch (e) { toast('Suppression impossible.', true); }
}

function shopLink() { return new URL('shop.html?id=' + encodeURIComponent(shopId), window.location.href).href; }

async function shareShop() {
  const text = 'Découvre ma boutique « ' + shop.name + ' » sur Link Messenger';
  try {
    if (navigator.share) { await navigator.share({ title: shop.name, text, url: shopLink() }); return; }
    await navigator.clipboard.writeText(text + ' ' + shopLink());
    toast('Lien de la boutique copié !');
  } catch (e) { /* annulé */ }
}

async function showQr() {
  const ov = makeModal('<h3>QR de la boutique</h3><div id="qr-box" class="qr-box">Génération...</div><div class="modal-actions"><button class="modal-btn-primary" data-x>Fermer</button></div>');
  ov.querySelector('[data-x]').onclick = () => ov.remove();
  try {
    if (!window.qrcode) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    const qr = window.qrcode(0, 'M'); qr.addData(shopLink()); qr.make();
    ov.querySelector('#qr-box').innerHTML = qr.createSvgTag(6, 2);
  } catch (e) { ov.querySelector('#qr-box').innerHTML = '<p style="word-break:break-all;font-size:12px">' + esc(shopLink()) + '</p>'; }
}

function goChat() {
  const convId = [me.uid, shopId].sort().join('_');
  window.location.href = 'chat.html?conv=' + convId + '&user=' + shopId + '&name=' + encodeURIComponent(shop.name);
}

// Commander : la fiche du produit est envoyée dans la discussion avec le vendeur
async function orderProduct(p) {
  if (!p) return;
  const convId = [me.uid, shopId].sort().join('_');
  try {
    await addDoc(collection(db, 'conversations', convId, 'messages'), {
      text: '', catalogue: { name: p.name, price: String(p.price), desc: p.desc || '' }, order: true,
      senderId: me.uid, read: false, expiresAt: null, replyTo: null, createdAt: serverTimestamp()
    });
    await setDoc(doc(db, 'conversations', convId), {
      participants: [me.uid, shopId], lastMessage: 'Commande : ' + p.name, lastSenderId: me.uid,
      updatedAt: serverTimestamp(), ['unreadCount_' + shopId]: increment(1)
    }, { merge: true });
    goChat();
  } catch (e) { toast('Commande impossible.', true); }
}

// ---------- Facture ----------
function openInvoice() {
  if (!products.length) { toast('Ajoute d\'abord des produits.', true); return; }
  const ov = makeModal('<h3>Nouvelle facture</h3><input type="text" id="i-client" placeholder="Nom du client" />' +
    '<div>' + products.map((p, i) => '<label class="inv-line"><input type="number" min="0" value="0" data-i="' + i + '"><span style="flex:1">' + esc(p.name) + '</span><span>' + formatFCFA(p.price) + '</span></label>').join('') + '</div>' +
    '<div class="modal-actions"><button class="modal-btn-secondary" data-x>Annuler</button><button class="modal-btn-primary" data-ok>Créer</button></div>');
  ov.querySelector('[data-x]').onclick = () => ov.remove();
  ov.querySelector('[data-ok]').onclick = () => {
    const lines = [...ov.querySelectorAll('input[data-i]')].map(el => ({ p: products[Number(el.dataset.i)], q: Math.max(0, Math.floor(Number(el.value) || 0)) })).filter(l => l.q > 0);
    if (!lines.length) { toast('Choisis au moins un produit.', true); return; }
    ov.remove();
    showInvoice(ov.querySelector('#i-client').value.trim() || 'Client', lines);
  };
}

function showInvoice(client, lines) {
  const now = new Date();
  const num = now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0') + '-' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');
  const total = lines.reduce((s, l) => s + l.p.price * l.q, 0);
  const sheet = '<div class="invoice-sheet"><h2>' + esc(shop.name) + '</h2><div>' + esc(shop.region || '') + '</div>' +
    '<p style="margin-top:12px"><b>Facture n° ' + num + '</b><br>Date : ' + now.toLocaleDateString('fr-FR') + '<br>Client : ' + esc(client) + '</p>' +
    '<table><thead><tr><th>Article</th><th>Qté</th><th>Prix</th><th>Total</th></tr></thead><tbody>' +
    lines.map(l => '<tr><td>' + esc(l.p.name) + '</td><td>' + l.q + '</td><td>' + formatFCFA(l.p.price) + '</td><td>' + formatFCFA(l.p.price * l.q) + '</td></tr>').join('') +
    '</tbody></table><div class="invoice-total">Total : ' + formatFCFA(total) + '</div><p style="margin-top:16px;color:#555">Merci pour votre confiance.</p></div>';
  document.getElementById('invoice-print').innerHTML = sheet;
  const ov = makeModal(sheet + '<div class="modal-actions" style="margin-top:12px"><button class="modal-btn-secondary" data-x>Fermer</button><button class="modal-btn-primary" data-print>Imprimer ou enregistrer en PDF</button></div>');
  ov.querySelector('[data-x]').onclick = () => ov.remove();
  ov.querySelector('[data-print]').onclick = () => window.print();
}
