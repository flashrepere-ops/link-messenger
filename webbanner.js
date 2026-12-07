// Bandeau « Télécharger l'application » : s'affiche en haut, comme une notification, quand Link est ouvert dans un navigateur.
import { APP_CONFIG } from './app-config.js';

const SNOOZE_KEY = 'webBannerSnooze';
const DAY = 24 * 3600 * 1000;
let deferredPrompt = null;

function isInApp() {
  const native = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform();
  const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  return !!(native || standalone || navigator.standalone);
}

function steps() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return ios
    ? ['Touche le bouton Partager de Safari.', 'Choisis « Sur l\'écran d\'accueil ».', 'Touche « Ajouter » : Link apparaît comme une application.']
    : ['Ouvre le menu du navigateur (les trois points en haut).', 'Touche « Installer l\'application » ou « Ajouter à l\'écran d\'accueil ».', 'Confirme : Link apparaît comme une application.'];
}

function openHelp() {
  const ov = document.createElement('div');
  ov.className = 'modal-overlay';
  ov.style.display = 'flex';
  ov.innerHTML = '<div class="modal-box"><h3>Installer Link Messenger</h3><ol class="install-steps">' +
    steps().map(s => '<li>' + s + '</li>').join('') + '</ol><div class="modal-actions"><button class="modal-btn-primary" data-x>Compris</button></div></div>';
  ov.onclick = e => { if (e.target === ov || e.target.hasAttribute('data-x')) ov.remove(); };
  document.body.appendChild(ov);
}

function show() {
  if (document.getElementById('web-banner')) return;
  const bar = document.createElement('div');
  bar.id = 'web-banner';
  bar.className = 'web-banner';
  bar.innerHTML = '<span class="svg-icon" data-icon="download"></span>' +
    '<span class="web-banner-text"><b>Télécharge l\'application</b><br>Link Messenger est plus rapide et plus fluide installé.</span>';

  const go = document.createElement('button');
  go.className = 'web-banner-btn';
  go.textContent = 'Installer';
  go.onclick = async () => {
    const url = APP_CONFIG.link.storeUrl || APP_CONFIG.link.downloadUrl;
    if (url) { window.location.href = url; return; }
    if (deferredPrompt) { deferredPrompt.prompt(); try { await deferredPrompt.userChoice; } catch (e) {} deferredPrompt = null; bar.remove(); return; }
    openHelp();
  };
  const close = document.createElement('button');
  close.className = 'web-banner-close';
  close.setAttribute('aria-label', 'Fermer');
  close.innerHTML = '<span data-icon="x"></span>';
  close.onclick = () => { localStorage.setItem(SNOOZE_KEY, String(Date.now() + 3 * DAY)); bar.remove(); };

  bar.appendChild(go);
  bar.appendChild(close);
  document.body.appendChild(bar);
}

if (!isInApp() && !/call\.html$/.test(location.pathname) && Date.now() > Number(localStorage.getItem(SNOOZE_KEY) || 0)) {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
  setTimeout(show, 900);
}
