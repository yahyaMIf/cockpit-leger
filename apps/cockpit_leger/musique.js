'use strict';
// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Drake1804 : Meridian, https://github.com/Drake1804/meridian-cluster
// Modifié le 2026-12-23 par yahyaMIf pour cockpit-leger : tiré de media.js (choix du titre et de l'artiste). Ni pochette,
// ni avancement, ni appels.
/**
 * musique.js : la chanson ou la station en cours, d'après l'autoradio et le lecteur du téléphone.
 *
 *   const m = new Musique(horloge);
 *   m.lecteur(v); m.menu(v);                      // HmiMediaState : playerMetadata, mainMenuMetadata
 *   m.infosTelephone(v); m.etatTelephone(v);      // MediaPlayer (CarPlayMedia) : currentItemMetadata, playerState
 *   m.besoinTelephone(ms)                         // l'autoradio ne dit pas tout : le lecteur du téléphone est utile
 *   m.actuelle(ms)                                // { titre, artiste, complet } ou null
 *
 * L'autoradio dit ce qui joue ; le téléphone donne ce qu'il oublie (le titre, sur certaines voitures). Un titre n'est
 * que dessiné : il ne va ni dans le journal, ni sur le disque. Node 8.16 (ES2017).
 */
const CALME_MS = 300;       // titre et artiste arrivent parfois l'un après l'autre : ils changent ensemble
const TROU_MS = 700;        // un silence entre deux chansons n'est pas la fin de la musique
const MANQUE_MS = 3000;     // l'autoradio ne dit toujours pas tout : on demande au téléphone

const TYPES = ['', 'ARTIST', 'ALBUM', 'TITLE'];
const CLES = { 3: 'TITLE', 5: 'ARTIST', 7: 'ALBUM', 9: 'ALBUM_ARTIST', 32: 'PERFORMER', 40: 'EPISODE', 47: 'SERIES' };
// une ligne qui n'est qu'une fréquence ; avec sa bande, elle dit que c'est la radio (« 1979 » seul est une chanson)
const FREQUENCE = /^\W*((FM|AM)\s*)?\d{2,4}([.,]\d{1,2})?\s*(MHz|kHz|FM|AM)?\W*$/i;
const ACCORDEE = /^\W*((FM|AM)\s*\d{2,4}([.,]\d{1,2})?|\d{2,4}([.,]\d{1,2})?\s*(MHz|kHz|FM|AM))\W*$/i;

const champ = (o, k) => (o !== null && typeof o === 'object' ? o[k] : undefined);
const net = (s) => (typeof s !== 'string' && typeof s !== 'number' ? '' : String(s).replace(/[\s\u0000-\u001f]+/g, ' ')
    .replace(/\s*[•·|]\s*(Hi-?Res )?(Lossless|Dolby Atmos|Dolby Audio)\s*$/i, '').trim());
const pareil = (a, b) => a !== '' && a.toLowerCase() === b.toLowerCase();

/**
 * La chanson à montrer : { titre, artiste, complet }, ou null si rien ne joue. complet : il n'y manque rien.
 * telephone : { titre, artiste, album, joue } (joue : true, false, ou null si on ne sait pas).
 */
function choisir(menu, lecteur, telephone) {
    const M = ['firstLineText', 'secondLineText', 'thirdLineText'].map((k) => net(champ(menu, k)));
    const type = (k) => { const t = champ(lecteur, k); return typeof t === 'number' ? TYPES[t] || '' : net(t).toUpperCase(); };
    const L = [{ s: net(champ(lecteur, 'firstLineText')), t: type('firstLineType') },
        { s: net(champ(lecteur, 'secondLineText')), t: type('secondLineType') }];
    const ui = champ(lecteur, 'uiType'), T = telephone && typeof telephone === 'object' ? telephone : {};
    const tel = { titre: net(T.titre), artiste: net(T.artiste), album: net(T.album) };
    const chanson = (titre, artiste, complet) => {
        const a = pareil(titre, artiste) ? '' : artiste;
        return { titre, artiste: a, complet: complet === undefined ? a !== '' : complet };
    };

    if (ui === 2 || ui === 'THREE_ROWS_TEXT' || ACCORDEE.test(M[0])) {
        const tout = [M[1], M[2], L[0].s, L[1].s, net(champ(lecteur, 'threeRowText')), M[0]].filter((s) => s);
        const nom = (l) => l.filter((s) => !FREQUENCE.test(s))[0] || l[0] || '';
        const station = nom(tout);
        return station ? chanson(station, nom(tout.filter((s) => !pareil(s, station))), true) : null;
    }

    const ligne = (t) => { const x = L.filter((l) => l.t === t && l.s)[0]; return x ? x.s : ''; };
    const rien = ui === undefined || ui === null || ui === 0 || ui === 'UNDEFINED';
    let titre = ligne('TITLE'), artiste = ligne('ARTIST');
    const album = ligne('ALBUM');
    if (!titre && !artiste && !album && !rien) {
        titre = L[0].s;
        artiste = L[1].s;
        // rien que le menu
        if (!titre && !artiste) { titre = M[0]; artiste = M[1]; }
        if (artiste && titre === M[0] && titre.indexOf(artiste + ' - ') === 0) titre = titre.slice(artiste.length + 3);
    }
    if (!titre && !artiste) return tel.titre && T.joue === true ? chanson(tel.titre, tel.artiste) : null;
    if (!titre) {
        if (tel.titre && (!tel.artiste || pareil(tel.artiste, artiste) || pareil(tel.album, album))) titre = tel.titre;
        else if (M[0].indexOf(artiste + ' - ') === 0) titre = M[0].slice(artiste.length + 3);
        else if (pareil(M[1], artiste) && M[0]) titre = M[0];
        else return chanson(artiste, '');       // l'artiste seul, plutôt qu'un album pris pour un titre
    }
    if (!artiste) {
        // « titre, album » : le menu écrit l'artiste devant le titre, ou dessous
        const devant = M[0].slice(0, -(titre.length + 3));
        if (devant && pareil(M[0], devant + ' - ' + titre)) artiste = devant;
        else if (pareil(M[0], titre) && !pareil(M[1], album)) artiste = M[1];
        if (!artiste && pareil(tel.titre, titre)) artiste = tel.artiste;
    }
    return chanson(titre, artiste);
}

class Musique {
    constructor(horloge) {
        this.horloge = horloge;
        this.auto = { menu: null, lecteur: null };
        this.tel = { titre: '', artiste: '', album: '', joue: null };
        this.voulue = null;         // celle qui joue maintenant
        this.voulueLe = 0;
        this.montree = null;        // celle qu'on montre
        this.complet = null;        // l'autoradio dit-il tout à lui seul ? null : il ne dit rien
        this.completLe = horloge();
        this.deja = false;          // il a déjà tout dit une fois
        this.besoin = '';           // pourquoi le téléphone est interrogé : 'silence' ou 'manque'
    }

    // seulement l'écran avant ; les places arrière ont le leur
    lecteur(v) { if (Musique._avant(v)) { this.auto.lecteur = v; this._refaire(); } }
    menu(v) { if (Musique._avant(v)) { this.auto.menu = v; this._refaire(); } }
    static _avant(v) { const s = champ(v, 'sink'); return s === undefined || s === null || s === 0 || s === 'FRONT'; }

    infosTelephone(v) {
        const liste = Array.isArray(v) ? v : Object.keys(Object(v)).map((k) => v[k]).filter(Array.isArray)[0] || [], m = {};
        liste.forEach((e) => {
            const cle = champ(e, 'key'), val = champ(e, 'value');
            m[CLES[cle] || String(cle).toUpperCase()] = net(val !== null && typeof val === 'object' ? val.stringValue : val);
        });
        this.tel.titre = m.TITLE || m.EPISODE || '';
        this.tel.artiste = m.ARTIST || m.ALBUM_ARTIST || m.PERFORMER || m.SERIES || '';
        this.tel.album = m.ALBUM || '';
        this._refaire();
    }

    etatTelephone(v) {
        const s = v !== null && typeof v === 'object' ? v.playerState : v;
        if (typeof s === 'number') this.tel.joue = s === 1;
        else this.tel.joue = /PAUSE|STOP|IDLE/i.test(String(s)) ? false : (/PLAY/i.test(String(s)) ? true : null);
        this._refaire();
    }

    /** L'autoradio ou le téléphone ne répond plus : ce qu'il disait ne vaut plus rien. */
    perdre(quoi) {
        if (quoi === 'autoradio') this.auto = { menu: null, lecteur: null };
        else this.tel = { titre: '', artiste: '', album: '', joue: null };
        this._refaire();
    }

    /**
     * Le lecteur du téléphone peut envoyer la pochette avec chaque titre : il n'est interrogé que si l'autoradio ne dit
     * pas tout. Pour un silence, jusqu'au premier titre complet ; pour un titre ou un artiste absent, pour de bon, plutôt
     * que de s'abonner et se désabonner à chaque chanson.
     */
    besoinTelephone(ms) {
        if (this.complet) {
            this.deja = true;
            if (this.besoin === 'silence') this.besoin = '';
        } else if (!this.besoin && ms - this.completLe >= MANQUE_MS) {
            if (this.complet === false) this.besoin = 'manque';
            else if (!this.deja) this.besoin = 'silence';
        }
        return this.besoin !== '';
    }

    _refaire() {
        const seul = choisir(this.auto.menu, this.auto.lecteur, null), complet = seul ? seul.complet : null;
        if (complet !== this.complet) {
            this.complet = complet;
            this.completLe = this.horloge();
        }
        const s = choisir(this.auto.menu, this.auto.lecteur, this.tel);
        if (Musique._cle(s) === Musique._cle(this.voulue)) return;
        this.voulue = s;
        this.voulueLe = this.horloge();
    }

    static _cle(s) { return s ? s.titre + '\n' + s.artiste : ''; }

    actuelle(ms) {
        if (ms - this.voulueLe >= (this.voulue ? CALME_MS : TROU_MS)) this.montree = this.voulue;
        return this.montree;
    }
}

module.exports = { Musique, choisir };
