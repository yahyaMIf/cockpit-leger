'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/**
 * titres.js : l'image du titre et de l'artiste, pour le cadran de droite.
 *
 *   image({ titre, artiste })   -> RVBA (alpha non prémultiplié), ZONE.w x ZONE.h ; null : rien à écrire
 *   lignes({ titre, artiste })  -> les lignes à écrire : [{ texte, droite, police, base }]
 *
 * Une seule image, refaite à chaque chanson et réécrite sur place par le service. Les lettres viennent de polices/
 * (outils/polices.py) : seules celles du titre sont lues, et rien n'est gardé ici après.
 * Node 8.16 (ES2017), sans dépendance.
 */
const fs = require('fs');
const { epaissir } = require('./chiffres');
const { lisible, versDroite, ordonner } = require('./ecriture');

// Dans le cadran de droite : après la zone où le téléphone met la voiture (x 900-1400), là où la carte est pleine.
const ZONE = { x: 1397, y: 290, w: 296, h: 116 };
const LARGEUR = 288;            // d'une ligne, au plus
const LONGUEUR = 200;           // au-delà, le texte ne servirait qu'à être coupé
const BLANC = [255, 255, 255], GRIS = [205, 210, 220];
// ligne de base de chaque ligne, selon le nombre de lignes du titre, avec puis sans artiste
const BASES = { avec: [[68], [50, 88], [33, 67, 101]], sans: [[], [72], [49, 83]] };

const arabe = (c) => (c >= 0x600 && c < 0x700) || c >= 0xFB50;
/** Une ligne d'un titre arabe qui n'a plus d'arabe se lit de gauche à droite. */
const sens = (texte, droite) => droite && /[\u0600-\u06FF]/.test(texte);

/** Les lettres d'une taille. Chaque table est lue à la première lettre qui en a besoin. */
class Police {
    constructor(nom) {
        this.nom = nom;
        this.tables = {};
        this.fichiers = {};
    }

    _chemin(dossier, fin) { return require.resolve('./polices/' + dossier + '/' + this.nom + fin); }

    table(dossier) {
        if (!this.tables[dossier]) this.tables[dossier] = JSON.parse(fs.readFileSync(this._chemin(dossier, '.json'), 'utf8')).signes;
        return this.tables[dossier];
    }

    connait(c) { return this.table(arabe(c) ? 'arabe' : 'latin')[c] !== undefined; }

    /** Les signes d'une ligne, chacun à sa place, et l'étendue de l'encre : { signes, g, d }. */
    poser(texte, droite) {
        const codes = ordonner(texte, sens(texte, droite)), signes = [];
        let x = 0, g = Infinity, d = -Infinity;
        codes.forEach((c, i) => {
            // l'espace de l'arabe est plus large que celui du latin
            const a = arabe(c) || (c === 0x20 && (arabe(codes[i - 1]) || arabe(codes[i + 1]))), dossier = a ? 'arabe' : 'latin';
            const s = this.table(dossier)[c];
            if (!s) return;
            if (s[1]) {
                signes.push({ dossier, s, x: x + s[3] });
                g = Math.min(g, x + s[3]);
                d = Math.max(d, x + s[3] + s[1]);
            }
            x += s[5];
        });
        return { signes, g, d };
    }

    tient(texte, droite) { const p = this.poser(texte, droite); return !p.signes.length || p.d - p.g <= LARGEUR; }

    /** Le début du texte qui tient sur une ligne, fini par « … ». */
    couper(texte, droite) {
        if (this.tient(texte, droite)) return texte;
        const debut = (n) => texte.slice(0, n).replace(/[\s.,;:&(\[«"'’–-]+$/, '') + '…';
        let bas = 1, haut = texte.length;
        while (bas < haut) {
            const n = Math.ceil((bas + haut) / 2);
            if (this.tient(debut(n), droite)) bas = n; else haut = n - 1;
        }
        // entre deux mots plutôt qu'au milieu d'un, s'il en reste assez
        const coupe = debut(bas), avant = debut(Math.max(1, texte.slice(0, bas).search(/\s\S*$/)));
        return texte[bas] !== ' ' && avant.length >= coupe.length * 0.6 ? avant : coupe;
    }

    /** L'image d'une lettre, lue dans le fichier : un octet par point. */
    image(dossier, s) {
        if (this.fichiers[dossier] === undefined) this.fichiers[dossier] = fs.openSync(this._chemin(dossier, '.bin'), 'r');
        const px = Buffer.alloc(s[1] * s[2]);
        fs.readSync(this.fichiers[dossier], px, 0, px.length, s[0]);
        return px;
    }

    fermer() {
        Object.keys(this.fichiers).forEach((d) => fs.closeSync(this.fichiers[d]));
        this.fichiers = {};
    }
}

/** Le titre sur une ligne, en grand puis plus petit ; sinon sur deux, la deuxième coupée s'il le faut. */
function couperTitre(titre, polices) {
    if (!titre) return [];
    const droite = versDroite(titre), petite = polices.titre30;
    const ligne = (police, texte) => ({ texte, droite: sens(texte, droite), police });
    if (polices.titre36.tient(titre, droite)) return [ligne('titre36', titre)];
    if (petite.tient(titre, droite)) return [ligne('titre30', titre)];
    const mots = titre.split(' ');
    let n = 0;
    while (n < mots.length && petite.tient(mots.slice(0, n + 1).join(' '), droite)) n++;
    if (!n) return [ligne('titre30', petite.couper(titre, droite))];
    return [ligne('titre30', mots.slice(0, n).join(' ')), ligne('titre30', petite.couper(mots.slice(n).join(' '), droite))];
}

function mettreEnPage(chanson, polices) {
    const connu = (c) => polices.artiste27.connait(c);
    // une ligne qui contient une lettre inconnue n'est pas montrée : mieux que des carrés
    const net = (t) => (lisible(typeof t === 'string' ? t.slice(0, LONGUEUR) : '', connu) || '');
    const l = couperTitre(net(chanson.titre), polices), artiste = net(chanson.artiste), n = l.length;
    if (artiste) {
        const droite = versDroite(artiste);
        l.push({ texte: polices.artiste27.couper(artiste, droite), droite, police: 'artiste27' });
    }
    l.forEach((x, i) => { x.base = BASES[artiste ? 'avec' : 'sans'][n][i]; });
    return l;
}

const lesPolices = () => ({ titre36: new Police('titre36'), titre30: new Police('titre30'), artiste27: new Police('artiste27') });

function lignes(chanson) { return mettreEnPage(chanson, lesPolices()); }

function image(chanson) {
    const polices = lesPolices(), w = ZONE.w, h = ZONE.h;
    const l = mettreEnPage(chanson, polices);
    if (!l.length) return null;
    const blanc = Buffer.alloc(w * h), gris = Buffer.alloc(w * h), encre = Buffer.alloc(w * h);
    try {
        l.forEach((x) => {
            const p = polices[x.police], dst = x.police === 'artiste27' ? gris : blanc, pose = p.poser(x.texte, x.droite);
            const x0 = Math.round((w - pose.d - pose.g) / 2);
            pose.signes.forEach((q) => {
                const px = p.image(q.dossier, q.s), y0 = x.base + q.s[4];
                for (let i = 0; i < px.length; i++) {
                    const X = x0 + q.x + i % q.s[1], Y = y0 + Math.floor(i / q.s[1]);
                    if (!px[i] || X < 0 || X >= w || Y < 0 || Y >= h) continue;
                    // deux lettres liées se recouvrent : leurs bords s'ajoutent
                    const k = Y * w + X;
                    dst[k] = Math.min(255, dst[k] + px[i]);
                    encre[k] = Math.max(encre[k], dst[k]);
                }
            });
        });
    } finally {
        Object.keys(polices).forEach((n) => polices[n].fermer());
    }
    const ombre = epaissir({ w, h, ox: 0, oy: 0, avance: 0, px: encre });
    const r = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            // l'ombre est décalée d'un point vers le bas et la droite, comme celle de la vitesse
            const k = y * w + x, X = x - ombre.ox - 1, Y = y - ombre.oy - 1;
            const b = encre[k] / 255, a = b + ombre.px[Y * ombre.w + X] / 255 * 0.85 * (1 - b);
            if (a <= 0) continue;
            const c = gris[k] > blanc[k] ? GRIS : BLANC;
            for (let i = 0; i < 3; i++) r[k * 4 + i] = Math.round(c[i] * b / a);
            r[k * 4 + 3] = Math.round(a * 255);
        }
    }
    return r;
}

module.exports = { image, lignes, ZONE };
