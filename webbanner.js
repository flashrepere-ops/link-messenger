// Bandeau « Télécharger l'application » affiché en haut quand Link est ouvert dans un navigateur.
import { APP_CONFIG } from './app-config.js';
 
const SNOOZE_KEY = 'webBannerSnooze';
const DAY = 24 * 3600 * 1000;
let deferredPrompt = null;
 
function isInApp() {
  const native = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform();
  const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  return !!(native || standalone || navigator.standalone);
}
 
function show() {
  if (document.getElementById('web-banner')) return;
  const url = APP_CONFIG.link.storeUrl || APP_CONFIG.link.downloadUrl;
  if (!deferredPrompt && !url) return;           // rien à proposer pour l'instant : pas de bandeau inutile
 
  const bar = document.createElement('div');
  bar.id = 'web-banner';
  bar.className = 'web-banner';
  bar.innerHTML = '<span class="svg-icon" data-icon="download"></span>' +
    '<span class="web-banner-text">Télécharge l\'application Link Messenger pour une meilleure expérience.</span>';
 
  const go = document.createElement('button');
  go.className = 'web-banner-btn';
  go.textContent = 'Télécharger';
  go.onclick = async () => {
    if (deferredPrompt) { deferredPrompt.prompt(); try { await deferredPrompt.userChoice; } catch (e) {} deferredPrompt = null; bar.remove(); }
    else if (url) window.location.href = url;
  };
  const close = document.createElement('button');
  close.className = 'web-banner-close';
  close.setAttribute('aria-label', 'Fermer');
  close.innerHTML = '<span data-icon="x"></span>';
  close.onclick = () => { localStorage.setItem(SNOOZE_KEY, String(Date.now() + 7 * DAY)); bar.remove(); };
 
  bar.appendChild(go);
  bar.appendChild(close);
  document.body.appendChild(bar);
}
 
if (!isInApp() && !/call\.html$/.test(location.pathname) && Date.now() > Number(localStorage.getItem(SNOOZE_KEY) || 0)) {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; show(); });
  setTimeout(show, 1500);
}