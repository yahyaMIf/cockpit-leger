'use strict';
// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Hyperionism (国境线) : ID7 Cockpit+, https://github.com/Hyperionism/idrive7-cockpit-plus
// Modifié le 2026-12-23 par yahyaMIf pour cockpit-leger : tiré de overlay_renderer.js (v0.10.3,
// buildSpeedGlyphAtlas). La réduction des lettres moyenne les points au lieu d'en sauter, et rien n'est
// gardé en mémoire après l'envoi.
/**
 * chiffres.js : les images de la vitesse, faites une fois quand la carte arrive.
 *
 *   planche(112)   -> les chiffres et leur ombre, un octet par point, avec leur table (police du service)
 *   imageFixe('km/h', {...})  -> le trait et l'unité, en RVBA
 *
 * Le service d'affichage dessine ensuite chaque nouvelle vitesse lui-même : l'appli n'envoie que le nombre.
 * Polices du kit (Ubuntu, licence dans kit/fonts). Node 8.16 (ES2017), sans dépendance.
 */
const fs = require('fs');
const zlib = require('zlib');

const CHIFFRES = '-0123456789';
const MARGE = 4;      // points vides autour de chaque chiffre : rien ne déborde sur le voisin
const OMBRE = 2;

/** Une police du kit, à la plus petite taille au moins égale à celle voulue. Lue à chaque fois, jamais gardée. */
function police(nom, taille) {
    const j = JSON.parse(fs.readFileSync(require.resolve('./kit/fonts/' + nom + '.json'), 'utf8'));
    let s = null;
    j.sizes.forEach((x) => { if (x.size >= taille && (!s || x.size < s.size)) s = x; });
    if (!s) s = j.sizes[j.sizes.length - 1];
    return { size: s.size, atlasW: s.atlasW, glyphs: s.glyphs, alpha: zlib.inflateSync(Buffer.from(s.alpha, 'base64')) };
}

/**
 * Un caractère à la taille voulue : { w, h, ox, oy, avance, px }, oy compté depuis la ligne de base. Chaque
 * point est la moyenne de ceux qu'il recouvre.
 */
function caractere(p, code, taille) {
    const g = p.glyphs[code];
    if (!g) return null;
    const e = taille / p.size;
    const w = Math.max(1, Math.ceil(g[2] * e)), h = Math.max(1, Math.ceil(g[3] * e));
    const px = Buffer.alloc(w * h);
    const bandes = (n, source) => {
        const t = [];
        for (let i = 0; i < n; i++) {
            const a = i / e, b = Math.min(source, (i + 1) / e), l = [];
            for (let k = Math.floor(a); k < b; k++) l.push([k, Math.min(b, k + 1) - Math.max(a, k)]);
            t.push(l);
        }
        return t;
    };
    const cols = bandes(w, g[2]), ligs = bandes(h, g[3]);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let somme = 0;
            for (const l of ligs[y]) {
                const rang = (g[1] + l[0]) * p.atlasW + g[0];
                for (const c of cols[x]) somme += p.alpha[rang + c[0]] * l[1] * c[1];
            }
            px[y * w + x] = Math.min(255, Math.round(somme * e * e));
        }
    }
    return { w, h, ox: Math.round(g[4] * e), oy: Math.round(g[5] * e), avance: Math.max(1, Math.round(g[6] * e)), px };
}

/** Le même dessin épaissi de deux points : son ombre, qui le garde lisible sur une carte claire. */
function epaissir(c) {
    const w = c.w + 2 * OMBRE, h = c.h + 2 * OMBRE, px = Buffer.alloc(w * h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let max = 0;
            for (let dy = -OMBRE; dy <= OMBRE; dy++) {
                const sy = y - OMBRE + dy;
                if (sy < 0 || sy >= c.h) continue;
                for (let dx = -OMBRE; dx <= OMBRE; dx++) {
                    const sx = x - OMBRE + dx;
                    if (sx < 0 || sx >= c.w || dx * dx + dy * dy > 5) continue;
                    const v = c.px[sy * c.w + sx];
                    if (v > max) max = v;
                }
            }
            px[y * w + x] = max;
        }
    }
    return { w, h, ox: c.ox - OMBRE, oy: c.oy - OMBRE, avance: c.avance, px };
}

/** Range des caractères sur une planche ; { w, h, pixels, table } pour cr.font(). */
function ranger(liste, base) {
    const total = liste.reduce((n, c) => n + c.w + MARGE, MARGE);
    let w = 64;
    while (w < total && w < 1024) w *= 2;
    let x = MARGE, y = MARGE, haut = 0;
    liste.forEach((c) => {
        if (x + c.w + MARGE > w) { x = MARGE; y += haut + MARGE; haut = 0; }
        c.x = x;
        c.y = y;
        x += c.w + MARGE;
        haut = Math.max(haut, c.h);
    });
    const h = (y + haut + MARGE + 3) & ~3;
    const pixels = Buffer.alloc(w * h);
    liste.forEach((c) => {
        for (let r = 0; r < c.h; r++) c.px.copy(pixels, (c.y + r) * w + c.x, r * c.w, (r + 1) * c.w);
    });
    const table = liste.map((c) => c.code + ':' + [c.x, c.y, c.w, c.h, c.ox, base + c.oy, c.avance].join(',')).join(' ');
    return { w, h, pixels, table };
}

/**
 * Les chiffres à cette taille : { base, ligne, chiffres, ombre }. base : la ligne de base, comptée du haut de
 * la ligne ; ligne : sa hauteur. À dessiner avec size = ligne : chaque point tombe alors sur un point d'écran.
 */
function planche(taille) {
    const p = police('num', taille);
    const nets = [], ombres = [];
    for (const ch of CHIFFRES) {
        const c = caractere(p, ch.charCodeAt(0), taille);
        if (!c) return null;
        const o = epaissir(c);
        c.code = o.code = ch.charCodeAt(0);
        nets.push(c);
        ombres.push(o);
    }
    const base = Math.max(0, -Math.min.apply(null, ombres.map((c) => c.oy)));
    const ligne = base + Math.max.apply(null, ombres.map((c) => c.oy + c.h));
    return { base, ligne, chiffres: ranger(nets, base), ombre: ranger(ombres, base) };
}

/**
 * Le trait et l'unité, qui ne changent pas : RVBA (alpha non prémultiplié).
 * o : { w, h, trait: { x, y, w, h }, texte: { x, base, taille } }
 */
function imageFixe(unite, o) {
    const blanc = Buffer.alloc(o.w * o.h), noir = Buffer.alloc(o.w * o.h);
    const poser = (dst, c, x0, y0) => {
        for (let y = 0; y < c.h; y++) {
            for (let x = 0; x < c.w; x++) {
                const X = x0 + x, Y = y0 + y;
                if (X < 0 || Y < 0 || X >= o.w || Y >= o.h) continue;
                const i = Y * o.w + X, v = c.px[y * c.w + x];
                if (v > dst[i]) dst[i] = v;
            }
        }
    };
    const t = { w: o.trait.w, h: o.trait.h, ox: 0, oy: 0, avance: 0, px: Buffer.alloc(o.trait.w * o.trait.h, 255) };
    const ot = epaissir(t);
    poser(blanc, t, o.trait.x, o.trait.y);
    poser(noir, ot, o.trait.x + ot.ox + 1, o.trait.y + ot.oy + 1);
    const p = police('bold', o.texte.taille);
    let x = o.texte.x;
    for (const ch of unite) {
        const c = caractere(p, ch.charCodeAt(0), o.texte.taille);
        if (!c) continue;
        const e = epaissir(c);
        poser(blanc, c, x + c.ox, o.texte.base + c.oy);
        poser(noir, e, x + e.ox + 1, o.texte.base + e.oy + 1);
        x += c.avance;
    }
    const px = Buffer.alloc(o.w * o.h * 4);
    for (let i = 0; i < blanc.length; i++) {
        // le blanc posé sur son ombre
        const b = blanc[i] / 255, n = noir[i] / 255 * 0.85, a = b + n * (1 - b);
        if (a <= 0) continue;
        px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = Math.round(255 * b / a);
        px[i * 4 + 3] = Math.round(a * 255);
    }
    return px;
}

module.exports = { planche, imageFixe, epaissir, CHIFFRES };
