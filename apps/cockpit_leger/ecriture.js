'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/**
 * ecriture.js : d'un titre de chanson aux signes à dessiner, de gauche à droite.
 *
 *   lisible(texte, connu)     -> le texte nettoyé ; null s'il contient une lettre que la police n'a pas
 *   versDroite(texte)         -> s'écrit-il de droite à gauche ? (sa première lettre décide)
 *   ordonner(texte, droite)   -> les codes des signes, chaque lettre arabe dans la forme de sa place
 *
 * L'arabe lie ses lettres, et un titre mélange souvent les deux sens (« سعد - LM3ALLEM (Official Video) ») :
 * l'ordre suit l'algorithme bidirectionnel d'Unicode (UAX 9), sans ses marques invisibles, retirées avant.
 * Node 8.16 (ES2017), sans dépendance.
 */

// lettre arabe : le code de sa première forme, et combien elle en a (seule, finale, initiale, médiane)
const FORMES = {
    0x621: [0xFE80, 1], 0x622: [0xFE81, 2], 0x623: [0xFE83, 2], 0x624: [0xFE85, 2], 0x625: [0xFE87, 2], 0x626: [0xFE89, 4],
    0x627: [0xFE8D, 2], 0x628: [0xFE8F, 4], 0x629: [0xFE93, 2], 0x62A: [0xFE95, 4], 0x62B: [0xFE99, 4], 0x62C: [0xFE9D, 4],
    0x62D: [0xFEA1, 4], 0x62E: [0xFEA5, 4], 0x62F: [0xFEA9, 2], 0x630: [0xFEAB, 2], 0x631: [0xFEAD, 2], 0x632: [0xFEAF, 2],
    0x633: [0xFEB1, 4], 0x634: [0xFEB5, 4], 0x635: [0xFEB9, 4], 0x636: [0xFEBD, 4], 0x637: [0xFEC1, 4], 0x638: [0xFEC5, 4],
    0x639: [0xFEC9, 4], 0x63A: [0xFECD, 4], 0x641: [0xFED1, 4], 0x642: [0xFED5, 4], 0x643: [0xFED9, 4], 0x644: [0xFEDD, 4],
    0x645: [0xFEE1, 4], 0x646: [0xFEE5, 4], 0x647: [0xFEE9, 4], 0x648: [0xFEED, 2], 0x649: [0xFEEF, 2], 0x64A: [0xFEF1, 4],
    0x671: [0xFB50, 2], 0x679: [0xFB66, 4], 0x67E: [0xFB56, 4], 0x686: [0xFB7A, 4], 0x688: [0xFB88, 2], 0x691: [0xFB8C, 2],
    0x698: [0xFB8A, 2], 0x6A4: [0xFB6A, 4], 0x6A9: [0xFB8E, 4], 0x6AD: [0xFBD3, 4], 0x6AF: [0xFB92, 4], 0x6BA: [0xFB9E, 2],
    0x6BE: [0xFBAA, 4], 0x6C1: [0xFBA6, 4], 0x6CC: [0xFBFC, 4], 0x6D2: [0xFBAE, 2],
};
const LAM = 0x644, TRAIT = 0x640, GAF_MAROCAIN = 0x763, GAF = 0x6AD;
// lam et cet alif font un seul signe : sa forme seule, puis sa forme liée
const LAM_ALIF = { 0x622: 0xFEF5, 0x623: 0xFEF7, 0x625: 0xFEF9, 0x627: 0xFEFB };

// retirés sans rien dire : commandes, accents isolés, voyelles arabes, symboles, émojis
const RETIRES = [[0, 0x1F], [0x7F, 0xA0], [0xAD, 0xAD], [0x2B0, 0x36F], [0x600, 0x605], [0x610, 0x61A], [0x61C, 0x61C],
    [0x64B, 0x65F], [0x670, 0x670], [0x6D6, 0x6ED], [0x2000, 0x2BFF], [0x2E00, 0x2E7F], [0x3000, 0x303F], [0xD800, 0xF8FF],
    [0xFD3E, 0xFD3F], [0xFE00, 0xFE2F], [0xFEFF, 0xFEFF], [0xFFF0, 0xFFFF], [0x1F000, 0x1FBFF], [0xE0000, 0xE0FFF]];

const dans = (c, plages) => plages.some((p) => c >= p[0] && c <= p[1]);
const codes = (t) => Array.from(t, (ch) => ch.codePointAt(0));
const estArabe = (c) => FORMES[c] !== undefined || c === TRAIT;

function lisible(texte, connu) {
    if (texte === undefined || texte === null || typeof texte === 'object') return '';
    let r = '', inconnue = false;
    const ajouter = (ch, encore) => {
        const c = ch.codePointAt(0);
        if (/\s/.test(ch)) r += ' ';
        else if (c === GAF_MAROCAIN) r += String.fromCodePoint(GAF);
        else if (estArabe(c) || (connu(c) && !(c >= 0xFB50 && c <= 0xFEFC))) r += ch;
        else {
            // « 𝓛 », « Ａ » ou une forme arabe toute faite : la lettre ordinaire ; « Ắ » : la lettre sans ses accents
            const simple = ch.normalize('NFKC'), nue = String.fromCodePoint(ch.normalize('NFD').codePointAt(0));
            if (encore && simple !== ch) Array.from(simple).forEach((x) => ajouter(x, false));
            else if (nue !== ch && (connu(nue.codePointAt(0)) || estArabe(nue.codePointAt(0)))) r += nue;
            else if (!dans(c, RETIRES)) inconnue = true;
        }
    };
    Array.from(String(texte).normalize('NFC')).forEach((ch) => ajouter(ch, true));
    return inconnue ? null : r.replace(/ +/g, ' ').trim();
}

// ---- l'ordre des signes (UAX 9) ----

const L = 'L', R = 'R', AL = 'AL', EN = 'EN', AN = 'AN', ES = 'ES', CS = 'CS', ET = 'ET', N = 'N';
const PAIRES = { 0x28: 0x29, 0x5B: 0x5D, 0x7B: 0x7D };
const MIROIR = { 0x28: 0x29, 0x29: 0x28, 0x5B: 0x5D, 0x5D: 0x5B, 0x7B: 0x7D, 0x7D: 0x7B, 0x3C: 0x3E, 0x3E: 0x3C, 0xAB: 0xBB,
    0xBB: 0xAB, 0x2039: 0x203A, 0x203A: 0x2039 };

/** La sorte d'un signe : lettre d'un sens ou de l'autre, chiffre, signe de nombre, ou neutre. */
function sorte(c) {
    if (estArabe(c) || c === 0x61B || c === 0x61F || c === 0x66D || c === 0x6D4) return AL;
    if ((c >= 0x30 && c <= 0x39) || (c >= 0x6F0 && c <= 0x6F9) || c === 0xB2 || c === 0xB3 || c === 0xB9) return EN;
    if ((c >= 0x660 && c <= 0x669) || c === 0x66B || c === 0x66C) return AN;
    if (c === 0x2B || c === 0x2D || c === 0x2212) return ES;
    if (c === 0x2C || c === 0x2E || c === 0x2F || c === 0x3A || c === 0x60C || c === 0x2044) return CS;
    if ((c >= 0x23 && c <= 0x25) || (c >= 0xA2 && c <= 0xA5) || c === 0xB0 || c === 0xB1 || c === 0x66A || c === 0x2030 ||
        c === 0x20AC) return ET;
    const lettre = (c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A) || c === 0xAA || c === 0xB5 || c === 0xBA ||
        (c >= 0xC0 && c < 0x2B0 && c !== 0xD7 && c !== 0xF7) || (c >= 0x370 && c < 0x590) || (c >= 0x1E00 && c < 0x2000);
    return lettre ? L : N;
}

/** Le niveau de chaque signe : pair, de gauche à droite ; impair, de droite à gauche. */
function niveaux(cs, droite) {
    const n = cs.length, t = cs.map(sorte), base = droite ? R : L;
    // les nombres (W2 à W7)
    let fort = base;
    for (let i = 0; i < n; i++) {
        if (t[i] === L || t[i] === R || t[i] === AL) fort = t[i];
        else if (t[i] === EN && fort === AL) t[i] = AN;
    }
    for (let i = 0; i < n; i++) if (t[i] === AL) t[i] = R;
    for (let i = 1; i < n - 1; i++) {
        if (t[i] === ES && t[i - 1] === EN && t[i + 1] === EN) t[i] = EN;
        else if (t[i] === CS && t[i - 1] === t[i + 1] && (t[i - 1] === EN || t[i - 1] === AN)) t[i] = t[i - 1];
    }
    for (let i = 0; i < n; i++) if (t[i] === ET && i > 0 && t[i - 1] === EN) t[i] = EN;
    for (let i = n - 1; i >= 0; i--) if (t[i] === ET && i < n - 1 && t[i + 1] === EN) t[i] = EN;
    fort = base;
    for (let i = 0; i < n; i++) {
        if (t[i] === ES || t[i] === CS || t[i] === ET) t[i] = N;
        else if (t[i] === L || t[i] === R) fort = t[i];
        else if (t[i] === EN && fort === L) t[i] = L;
    }
    const sens = (x) => (x === N ? null : (x === L ? L : R));      // un nombre compte comme l'arabe
    // les parenthèses vont ensemble (N0)
    const pile = [], couples = [];
    for (let i = 0; i < n; i++) {
        if (t[i] !== N) continue;
        if (PAIRES[cs[i]]) pile.push(i);
        else {
            for (let k = pile.length - 1; k >= 0; k--) {
                if (PAIRES[cs[pile[k]]] !== cs[i]) continue;
                couples.push([pile[k], i]);
                pile.length = k;
                break;
            }
        }
    }
    couples.sort((a, b) => a[0] - b[0]).forEach((c) => {
        const dedans = t.slice(c[0] + 1, c[1]).map(sens);
        let s = null;
        if (dedans.indexOf(base) >= 0) s = base;
        else if (dedans.some((x) => x !== null)) {
            let avant = base;
            for (let i = c[0] - 1; i >= 0; i--) if (sens(t[i])) { avant = sens(t[i]); break; }
            s = avant;
        }
        if (s) t[c[0]] = t[c[1]] = s;
    });
    // les neutres : entre deux du même sens, ce sens ; sinon celui du texte (N1, N2)
    for (let i = 0; i < n; i++) {
        if (t[i] !== N) continue;
        let j = i;
        while (j < n && t[j] === N) j++;
        const avant = i > 0 ? sens(t[i - 1]) : base, apres = j < n ? sens(t[j]) : base;
        for (; i < j; i++) t[i] = avant === apres ? avant : base;
        i--;
    }
    return t.map((x) => (droite ? (x === R ? 1 : 2) : (x === L ? 0 : (x === R ? 1 : 2))));
}

function versDroite(texte) {
    for (const c of codes(texte)) {
        const s = sorte(c);
        if (s === AL) return true;
        if (s === L) return false;
    }
    return false;
}

function ordonner(texte, droite) {
    const cs = codes(texte), niv = niveaux(cs, droite), signes = [];
    const tend = (c) => c === TRAIT || (FORMES[c] !== undefined && FORMES[c][1] === 4);      // se lie à la lettre d'après
    const recoit = (c) => c === TRAIT || (FORMES[c] !== undefined && FORMES[c][1] > 1);      // se lie à celle d'avant
    for (let i = 0; i < cs.length; i++) {
        const c = cs[i], niveau = niv[i], f = FORMES[c];
        const avant = i > 0 && tend(cs[i - 1]) && recoit(c), apres = i + 1 < cs.length && tend(c) && recoit(cs[i + 1]);
        let code = c;
        if (c === LAM && LAM_ALIF[cs[i + 1]]) {
            code = LAM_ALIF[cs[i + 1]] + (avant ? 1 : 0);
            i++;
        } else if (f) code = f[0] + (f[1] === 1 ? 0 : (f[1] === 2 || !apres ? (avant ? 1 : 0) : (avant ? 3 : 2)));
        else if (niveau % 2) code = MIROIR[c] || c;
        signes.push({ code, niveau });
    }
    for (let k = 2; k >= 1; k--) {
        for (let i = 0; i < signes.length; i++) {
            let j = i;
            while (j < signes.length && signes[j].niveau >= k) j++;
            if (j > i) Array.prototype.splice.apply(signes, [i, j - i].concat(signes.slice(i, j).reverse()));
            i = Math.max(i, j);
        }
    }
    return signes.map((s) => s.code);
}

module.exports = { lisible, versDroite, ordonner, FORMES, LAM_ALIF };
