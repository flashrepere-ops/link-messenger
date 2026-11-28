// =====================================================
// Stickers Link : bibliothèque vectorielle + stickers personnels
// =====================================================
const INK = '#5D4037';
const wrap = inner => '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img">' + inner + '</svg>';
const base = (fill = '#FFD54F', stroke = '#E0A800') => '<circle cx="60" cy="60" r="50" fill="' + fill + '" stroke="' + stroke + '" stroke-width="3"/>';
const stroke = (d, w = 5) => '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>';
const dots = '<circle cx="42" cy="52" r="6" fill="' + INK + '"/><circle cx="78" cy="52" r="6" fill="' + INK + '"/>';
const arcs = stroke('M33 58q9-14 18 0M69 58q9-14 18 0');
const smile = stroke('M36 74q24 22 48 0');
const heartEye = x => '<path transform="translate(' + x + ' 52)" d="M0 14C-14 4 -12 -8 -5 -8C-2 -8 0 -5 0 -3C0 -5 2 -8 5 -8C12 -8 14 4 0 14Z" fill="#E53935"/>';
const tear = x => '<path d="M' + x + ' 66q-7 12 0 17q7-5 0-17z" fill="#4FC3F7"/>';
const label = (text, color, size = 26) =>
  '<rect x="6" y="30" width="108" height="60" rx="20" fill="' + color + '"/><text x="60" y="' + (60 + size * 0.36) + '" text-anchor="middle" font-size="' + size +
  '" font-weight="800" fill="#fff" font-family="Arial, sans-serif">' + text + '</text>';
 
const defs = [
  ['joyeux', 'Joyeux', base() + dots + smile],
  ['rire', 'Rire', base() + arcs + '<path d="M34 70q26 34 52 0z" fill="' + INK + '"/><path d="M44 80q16 11 32 0" fill="#EF5350"/>'],
  ['amoureux', 'Amoureux', base() + heartEye(42) + heartEye(78) + smile],
  ['triste', 'Triste', base() + dots + stroke('M38 90q22-18 44 0') + tear(42)],
  ['colere', 'Colère', base('#EF5350', '#C62828') + dots + stroke('M30 38l24 9M90 38l-24 9', 6) + stroke('M38 90q22-18 44 0')],
  ['surpris', 'Surpris', base() + '<circle cx="42" cy="50" r="10" fill="#fff"/><circle cx="78" cy="50" r="10" fill="#fff"/><circle cx="42" cy="50" r="5" fill="' + INK + '"/><circle cx="78" cy="50" r="5" fill="' + INK + '"/><ellipse cx="60" cy="86" rx="9" ry="12" fill="' + INK + '"/>'],
  ['endormi', 'Endormi', base() + stroke('M32 54q9 9 18 0M70 54q9 9 18 0') + stroke('M48 82h24') + '<text x="84" y="32" font-size="22" font-weight="800" fill="#5C6BC0" font-family="Arial">Z</text>'],
  ['cool', 'Cool', base() + '<rect x="24" y="42" width="34" height="22" rx="8" fill="#212121"/><rect x="62" y="42" width="34" height="22" rx="8" fill="#212121"/><path d="M58 50h4" stroke="#212121" stroke-width="4"/>' + smile],
  ['clin', 'Clin d\'œil', base() + '<circle cx="42" cy="52" r="6" fill="' + INK + '"/>' + stroke('M68 54q9-10 18 0') + smile + '<path d="M62 84q12 16 22 4z" fill="#EF5350"/>'],
  ['larmes', 'Larmes de joie', base() + arcs + '<path d="M34 70q26 34 52 0z" fill="' + INK + '"/>' + tear(30) + tear(90)],
  ['pensif', 'Pensif', base() + dots + stroke('M30 38q10-8 22 0') + stroke('M46 84h30') + '<text x="86" y="30" font-size="24" font-weight="800" fill="#5C6BC0" font-family="Arial">?</text>'],
  ['gene', 'Gêné', base() + dots + '<ellipse cx="30" cy="68" rx="9" ry="6" fill="#F48FB1"/><ellipse cx="90" cy="68" rx="9" ry="6" fill="#F48FB1"/>' + stroke('M46 82q14 8 28 0')],
  ['coeur', 'Cœur', wrap('<path d="M60 104C12 70 8 32 36 22C50 18 58 28 60 36C62 28 70 18 84 22C112 32 108 70 60 104Z" fill="#E53935"/><path d="M32 36q6-9 15-6" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".6"/>')],
  ['etoile', 'Étoile', wrap('<polygon points="60,10 73,43 108,46 81,69 90,103 60,84 30,103 39,69 12,46 47,43" fill="#FFC107" stroke="#FF8F00" stroke-width="4" stroke-linejoin="round"/>')],
  ['flamme', 'Flamme', wrap('<path d="M60 8C70 34 96 44 92 76C88 104 32 104 28 76C24 52 48 42 60 8Z" fill="#FF7043"/><path d="M60 52C66 66 80 70 78 86C76 100 44 100 42 86C40 74 54 68 60 52Z" fill="#FFCA28"/>')],
  ['eclair', 'Éclair', wrap('<polygon points="70,6 28,66 54,66 44,114 94,46 66,46" fill="#FFD600" stroke="#F9A825" stroke-width="4" stroke-linejoin="round"/>')],
  ['soleil', 'Soleil', wrap('<circle cx="60" cy="60" r="26" fill="#FFC107"/>' + [0, 45, 90, 135, 180, 225, 270, 315].map(a => '<line x1="60" y1="16" x2="60" y2="28" stroke="#FFA000" stroke-width="7" stroke-linecap="round" transform="rotate(' + a + ' 60 60)"/>').join(''))],
  ['lune', 'Lune', wrap('<path d="M82 12A48 48 0 1 0 108 86A40 40 0 1 1 82 12Z" fill="#7986CB"/><circle cx="92" cy="30" r="3" fill="#FFF59D"/><circle cx="104" cy="50" r="2.5" fill="#FFF59D"/>')],
  ['trophee', 'Trophée', wrap('<path d="M36 14h48v30a24 24 0 0 1-48 0z" fill="#FFC107"/><path d="M36 24H16q0 26 24 30M84 24h20q0 26-24 30" fill="none" stroke="#FFC107" stroke-width="7"/><rect x="54" y="66" width="12" height="20" fill="#FFB300"/><rect x="36" y="86" width="48" height="14" rx="5" fill="#FF8F00"/>')],
  ['valide', 'Validé', wrap('<circle cx="60" cy="60" r="50" fill="#43A047"/><path d="M34 62l17 17 36-38" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>')],
  ['merci', 'Merci', wrap(label('Merci', '#26A69A'))],
  ['bravo', 'Bravo', wrap(label('Bravo', '#FB8C00'))],
  ['salut', 'Salut', wrap(label('Salut', '#1E88E5'))],
  ['bonnenuit', 'Bonne nuit', wrap(label('Bonne nuit', '#5C6BC0', 19))],
  ['ok', 'OK', wrap(label('OK', '#00897B', 32))],
  ['oui', 'Oui', wrap(label('Oui', '#43A047', 30))],
  ['non', 'Non', wrap(label('Non', '#E53935', 30))],
  ['bientot', 'À bientôt', wrap(label('À bientôt', '#8E24AA', 19))]
];
 
export const STICKERS = defs.map(([id, name, svg]) => ({ id, name, svg: svg.startsWith('<svg') ? svg : wrap(svg) }));
const byId = new Map(STICKERS.map(s => [s.id, s]));
export function stickerSvg(id) { const s = byId.get(id); return s ? s.svg : ''; }
 
// ---- Stickers personnels (créés à partir d'une photo) ----
const KEY = 'customStickers';
export function getCustomStickers() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; }
}
export function addCustomSticker(dataUrl) {
  const list = getCustomStickers();
  list.unshift(dataUrl);
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30)));
}
export function removeCustomSticker(index) {
  const list = getCustomStickers();
  list.splice(index, 1);
  localStorage.setItem(KEY, JSON.stringify(list));
}
 
// Recadre une photo en carré 256 px aux coins arrondis
export function cropToSticker(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(0, 0, size, size, 48); else ctx.rect(0, 0, size, size);
        ctx.clip();
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/webp', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
 
// Emojis pour écrire dans un message (contenu saisi par l'utilisateur)
export const EMOJI_SETS = {
  'Visages': ['😀','😃','😄','😁','😆','😅','😂','🤣','😊','😇','🙂','😉','😍','🥰','😘','😋','😜','🤔','😎','🤩','🥳','😏','😒','😞','😔','😢','😭','😤','😡','😱','😴','🤗'],
  'Gestes': ['👍','👎','👏','🙌','🙏','🤝','✌️','🤞','👌','🤙','💪','👋','🤚','✋','👀','🫶'],
  'Cœurs': ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','💔','💕','💖','💗','💘','💝'],
  'Nature': ['🐶','🐱','🐭','🐰','🦊','🐻','🐼','🦁','🐸','🐵','🐔','🦄','🌹','🌻','🌴','🌈'],
  'Repas': ['🍕','🍔','🌮','🍟','🍗','🍚','🍜','🍎','🍌','🍉','🍰','🍫','☕','🥤','🍺','🥭'],
  'Fête': ['🎉','🎊','🎈','🎁','🏆','⚽','🎮','🎵','🔥','⭐','✨','💯','💡','📱','🚗','✈️']
};