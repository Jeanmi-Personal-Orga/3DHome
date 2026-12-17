/**
 * Bouton « → Mon Plan 3D » (docs/DONNEES.md, « Import depuis le navigateur ») : un favori qui, cliqué sur la page
 * d'un produit dans le navigateur de l'utilisateur, en recopie le titre, les données produit (JSON-LD, balises meta)
 * et le texte, puis ouvre l'application avec ces données dans le fragment de l'adresse (après « # »), qui n'est
 * jamais envoyé à un serveur. L'application ne contacte pas le site : c'est l'utilisateur qui a ouvert la page.
 */

/** Préfixe de l'adresse de réception dans l'application. */
export const RECEIVE_PREFIX = '#/recevoir/'

/** Limites, pour une adresse raisonnable : texte de la page, chaque bloc de données produit, page reçue entière. */
export const MAX_TEXT_CHARS = 100_000
export const MAX_LD_CHARS = 200_000
export const MAX_CAPTURE_CHARS = 1_500_000

export type CapturedPage = { url: string; html: string }

/**
 * Code du favori. `origin` : adresse de l'application (`http://127.0.0.1:5173`). Écrit en JavaScript ancien et
 * sans caractère « % » (un favori `javascript:` est décodé par le navigateur). La page reçue est une page HTML
 * minimale : titre, blocs JSON-LD, balises meta, puis chaque morceau de texte visible ou replié dans un paragraphe.
 */
export function bookmarkletCode(origin: string): string {
  return `(function(){
var O=${JSON.stringify(origin)};
var e=function(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')};
var h='<html><head><title>'+e(document.title)+'</title>';
document.querySelectorAll('script[type="application/ld+json"]').forEach(function(s){var t=s.textContent||'';if(t.length<${MAX_LD_CHARS})h+='<script type="application/ld+json">'+t.replace(/<\\/script/gi,'<\\\\/script')+'</'+'script>'});
document.querySelectorAll('meta[property],meta[name]').forEach(function(m){h+=m.outerHTML});
h+='</head><body>';
var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:function(n){var p=n.parentNode?n.parentNode.nodeName:'';return /^(script|style|noscript|template|svg)$/i.test(p)?2:1}}),n,l=0;
while((n=w.nextNode())&&l<${MAX_TEXT_CHARS}){var v=n.nodeValue.replace(/\\s+/g,' ').trim();if(v){h+='<p>'+e(v)+'</p>';l+=v.length}}
h+='</body></html>';
window.open(O+${JSON.stringify(RECEIVE_PREFIX)}+encodeURIComponent(JSON.stringify({v:1,url:location.href,html:h})),'_blank');
})()`
}

/** Adresse du favori, à glisser dans la barre de favoris. */
export function bookmarkletHref(origin: string): string {
  return `javascript:${encodeURIComponent(bookmarkletCode(origin))}`
}

/** Lit une adresse de réception (`#/recevoir/…`). `null` si ce n'en est pas une ou si son contenu est invalide. */
export function readReceived(hash: string): CapturedPage | null {
  if (!hash.startsWith(RECEIVE_PREFIX)) return null
  let data: unknown
  try {
    const raw = decodeURIComponent(hash.slice(RECEIVE_PREFIX.length))
    if (raw.length > MAX_CAPTURE_CHARS * 2) return null
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== 'object') return null
  const { v, url, html } = data as Record<string, unknown>
  if (v !== 1 || typeof url !== 'string' || typeof html !== 'string' || html.length > MAX_CAPTURE_CHARS) return null
  return isWebUrl(url) ? { url: new URL(url).href, html } : null
}

export function isWebUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password
  } catch {
    return false
  }
}
