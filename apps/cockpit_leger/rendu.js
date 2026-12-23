'use strict';
// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Hyperionism (国境线) : ID7 Cockpit+, https://github.com/Hyperionism/idrive7-cockpit-plus
// Modifié le 2026-12-23 par yahyaMIf pour cockpit-leger : tiré de overlay_renderer.js (v0.10.3). Il ne reste
// que la carte en grand, la vitesse et le titre de la musique ; la carte ne va dans les cadrans que découpée à
// leur forme, et tout est rendu dès qu'elle les quitte.
/**
 * rendu.js : la carte du téléphone en grand dans les cadrans, la vitesse à gauche et la musique à droite.
 *
 * L'image de la carte ne passe jamais par ici : l'outil Waze la donne au service d'affichage, qui la dessine
 * là où cette appli le demande (« host »). L'appli pose un point transparent à cette place (le service veut une
 * couche visible de celui qui demande), un trait, « km/h », deux textes (le nombre et son ombre), et une image :
 * le titre et l'artiste.
 *
 * Règle générale : au moindre doute, rien de l'appli à l'écran, et la carte retourne à sa place normale.
 * Node 8.16 (ES2017).
 */
const fs = require('fs');
const path = require('path');
const { ClusterRender } = require('./cluster_render_client');
const { planche, imageFixe } = require('./chiffres');
const titres = require('./titres');
const { texteVitesse, uniteAffichee, nomUnite } = require('./unites');

const ETAT_WAZE = '/run/waze-on-cluster/status.json';
const CONF_AFFICHAGE = '/var/opt/cluster-render';

// Tout en points du panneau (1920x720). Entre x 900 et 1395, rien de l'appli sauf la fin de la bande du virage :
// la carte y dessine la voiture. Le titre de la musique est après (titres.ZONE), au-dessus de la fenêtre où BMW
// garde le rapport engagé (x 1380-1460, y 646-720).
const CARTE = { x: 144, y: 76, w: 1632, h: 540 };
const DISPOSITION = 'cockpit_leger/cadrans';
// sans la disposition (téléphone branché avant l'appli), le milieu de l'image habituelle, 1088x360 : mêmes proportions
const MORCEAU = { src_x: 0, src_y: 60, src_w: 1088, src_h: 360 };
const VIRAGE = { card_x: 727, card_top: 134, card_w: 440, card_bottom: 552 };
const BORDS = { serre: 36, normal: 52, large: 84, m: 160 };
const TRAIT = { x: 360, y: 322, w: 340, h: 64, trait: { x: 6, y: 7, w: 328, h: 3 }, texte: { x: 206, base: 55, taille: 30 } };
const NOMBRE = { taille: 112, base: 431, droite: 556, largeur: 220 };

const LECTURE_MS = 500;         // l'état de l'outil Waze
const CONF_MS = 15000;
const TROU_MS = 5000;           // une image perdue moins longtemps ne fait pas changer la carte de place
const NOMBRE_SEUL_MS = 1000;    // la vitesse ne reste pas affichée sans carte
const RELANCE_MS = 5000;
const SUIVI_MS = 8000;          // l'outil Waze ne vient pas : on lui rend sa place
const PLACE_MS = 15000;         // le service ne donne pas la place
const REPOS_MS = 60000;
const RETOUR_MS = 500;
const JETER_MS = 5000;
const VITESSE_MS = 33;
const TITRE_MS = 1000;          // une image de titre par seconde au plus, même en passant dix chansons
const POSE_MS = 200;            // le temps que le service la reçoive, avant de la montrer

/**
 * L'outil Waze a-t-il une image à montrer ? « starting » aussi : il en a une, mais sa petite fenêtre du
 * milieu est prise (carte ou alerte BMW), ce qui n'empêche pas la carte en grand.
 */
function carteVive(st) {
    if (!st) return false;
    if (st.state === 'showing') return st.target === 'map' || st.target === 'panel';
    return st.state === 'starting' && st.reason !== 'waiting for the cluster renderer';
}

/** Le panneau est-il réglé comme cette appli le suppose ? (cluster-render.conf, puis le réglage local) */
function panneauConforme(dossier) {
    let slot = '0x203', scene = '0x010004f8';
    ['cluster-render.conf', 'cluster-render.local.conf'].forEach((f) => {
        let texte = '';
        try { texte = fs.readFileSync(path.join(dossier, f), 'utf8'); } catch (e) { return; }
        texte.split(/\r?\n/).forEach((l) => {
            const m = l.replace(/#.*/, '').match(/^\s*(panel_slot|panel_scene_id)\s*=\s*(\S+)/);
            if (m && m[1] === 'panel_slot') slot = m[2].toLowerCase();
            else if (m) scene = m[2].toLowerCase();
        });
    });
    // 0x010004f0 est la scène de la petite carte : les deux ne pourraient jamais être là ensemble
    return Number(slot) === 0x203 && Number(scene) !== 0x010004f0;
}

class Affichage {
    /** o : { log, reglages, voiture } ; et, pour les tests, { client, horloge, etatWaze, confAffichage } */
    constructor(o) {
        this.log = o.log;
        this.reglages = o.reglages;
        this.voiture = o.voiture;
        this.horloge = o.horloge || Date.now;
        this.cheminWaze = o.etatWaze || ETAT_WAZE;
        this.dossierConf = o.confAffichage || CONF_AFFICHAGE;
        this.cr = o.client || new ClusterRender('cockpit_leger');

        this.pret = false;
        this.quarantaine = '';
        this.panneau = '';          // l'état du panneau, dit par le service
        this.heberge = false;       // le service dessine la carte à notre place
        this.waze = null;
        this.wazeLuLe = -LECTURE_MS;
        this.confLueLe = -CONF_MS;
        this.conforme = false;
        this.viveLe = null;         // dernière fois que l'outil Waze avait une image
        this.motif = 'sans_outil';
        this.reposJusqua = 0;
        this.erreurs = 0;           // de suite
        this.arretee = false;
        this._oublier();
    }

    _oublier() {
        this.ancre = 0;
        this.chiffres = null;       // { fixe, nets, ombre, polices, unite, texte }
        this.chiffresRates = false;
        this.nombreVisible = false;
        this.nombreLe = 0;
        // le titre : sa couche, la chanson dessinée dessus et quand ; vide : elle ne peut pas être écrite
        this.titre = { ref: 0, cle: '', le: -TITRE_MS, vide: true, visible: false, rate: false };
        this.carteLa = false;       // la carte est-elle vraiment à l'écran, en grand ?
        this.cleHote = '';
        this.hoteLe = 0;
        this.sansPlaceLe = null;
        this.sansSuiviLe = null;
        this.retireLe = null;
    }

    demarrer() {
        const cr = this.cr;
        const sur = (nom, fn) => cr.on(nom, (a, b, c) => this._proteger(() => fn(a, b, c)));
        sur('ready', () => { this.pret = true; this._tic(); });
        sur('disconnected', () => {
            // le service est reparti de zéro : nous aussi
            this.pret = false;
            this.heberge = false;
            this.panneau = '';
            this._jeter();
        });
        sur('hosting', (cible, ev) => {
            if (cible !== 'map') return;
            this.heberge = ev.state === 'live';
            this._tic();
        });
        sur('target', (nom, etat) => { if (nom === 'panel') this.panneau = etat; });
        sur('quarantine', (raison) => { this.quarantaine = raison; this._tic(); });
        sur('refused', (op, ref, raison) => {
            this.log.warn('affichage : ' + op + ' refusé (' + raison + ')');
            if (op === 'host') { this.heberge = false; this.hoteLe = this.horloge(); }
        });
        sur('layer', (ref, etat, raison) => {
            if (etat === 'error') this.log.warn('affichage : couche ' + ref + ' en erreur (' + raison + ')');
        });
        cr.connect();
    }

    /** Ferme la connexion : le service enlève tout ce qui est à nous et rend la carte à sa place normale. */
    arreter() {
        this.arretee = true;
        this.pret = false;
        this.heberge = false;
        this.motif = 'arretee';
        try { this.cr.close(); } catch (e) { this.log.error('fermeture : ' + (e && e.stack || e)); }
        this._oublier();
    }

    /** À appeler quatre fois par seconde, et à chaque changement. */
    tic() { this._proteger(() => this._tic()); }

    /** Une nouvelle vitesse est arrivée : le nombre suit, trente fois par seconde au plus. */
    vitesse() {
        this._proteger(() => {
            if (!this.nombreVisible) return;
            const ms = this.horloge();
            if (ms - this.nombreLe >= VITESSE_MS) this._ecrire(ms);
        });
    }

    /**
     * Aucune erreur ne sort d'ici : la voiture efface les données d'une appli qui plante, et la désinstalle à
     * la deuxième fois. À la troisième erreur de suite, l'appli se retire et le compteur redevient celui de BMW.
     */
    _proteger(fn) {
        if (this.arretee) return;
        try { fn(); } catch (e) {
            this.log.error('carte en grand : ' + (e && e.stack || e));
            if (++this.erreurs >= 3) this.arreter();
        }
    }

    _tic() {
        const ms = this.horloge();
        this._lireWaze(ms);
        if (ms - this.confLueLe >= CONF_MS) {
            this.confLueLe = ms;
            this.conforme = panneauConforme(this.dossierConf);
        }
        this.voiture.suivreSport(this.reglages.get('sport') === true);
        let motif = this._motif(ms);
        // Partie à l'instant : le service doit l'avoir noté avant qu'on la redemande, sinon il n'annonce pas son retour.
        if (!motif && this.retireLe !== null && ms - this.retireLe < RETOUR_MS) motif = this.motif;
        if (motif !== this.motif) this.log.info('carte en grand : ' + (motif || 'demandée'));
        this.motif = motif;
        if (motif) this._retirer(ms);
        else this._montrer(ms);
        this._musique(ms);
        this.erreurs = 0;
    }

    _lireWaze(ms) {
        if (ms - this.wazeLuLe < LECTURE_MS) return;
        this.wazeLuLe = ms;
        let st = null;
        try { st = JSON.parse(fs.readFileSync(this.cheminWaze, 'utf8')); } catch (e) { /* pas d'outil Waze, ou pas encore */ }
        this.waze = st && typeof st === 'object' ? st : null;
        if (carteVive(this.waze)) this.viveLe = ms;
        else this.reposJusqua = 0;      // l'image s'en va : à son retour, un nouvel essai tout de suite
    }

    /** Pourquoi la carte n'est pas en grand ; '' : elle doit l'être. */
    _motif(ms) {
        const R = this.reglages, V = this.voiture;
        if (R.get('actif') === false) return 'desactivee';
        if (!this.pret) return 'sans_outil';
        if (!this.cr.hostLayers || !this.cr.hostMask) return 'outil_officiel';
        if (this.quarantaine) return 'quarantaine';
        if (!this.conforme || !/(^|,)panel:1920x720(,|$)/.test(String(this.cr.targets))) return 'panneau';
        if (V.dort()) return 'dort';
        if (V.enAppel(ms)) return 'appel';
        if (R.get('moteur') !== false && V.moteur() === false) return 'moteur';
        if (R.get('sport') === true && V.sport) return 'sport';
        if (ms < this.reposJusqua) return 'repos';
        if (carteVive(this.waze)) return '';
        // un trou de quelques secondes : la carte garde sa place
        const placee = this.ancre && this.retireLe === null;
        return placee && this.viveLe !== null && ms - this.viveLe < TROU_MS ? '' : 'attente';
    }

    _retirer(ms) {
        this.carteLa = false;
        if (!this.ancre) return;
        if (this.retireLe === null) {
            this.retireLe = ms;
            this.cr.unhost('map');
            this.heberge = false;
            this.cleHote = '';
            this.sansPlaceLe = null;
            this.sansSuiviLe = null;
            this._nombre(false);
            this.cr.set(this.ancre, { visible: false });
        } else if (ms - this.retireLe >= JETER_MS) this._jeter();
    }

    /** Rend tout au service, images et polices, et n'en garde rien ici. */
    _jeter() {
        const cr = this.cr, c = this.chiffres;
        cr.unhost('map');
        // les textes avant leurs polices
        (c ? [c.nets, c.ombre].concat(c.polices, [c.fixe]) : []).concat([this.titre.ref, this.ancre])
            .forEach((ref) => { if (ref) cr.drop(ref); });
        this._oublier();
        // la mémoire tout de suite, là où la plateforme le permet ; ailleurs Node la rend à son heure
        if (typeof global.gc === 'function') global.gc();
    }

    _montrer(ms) {
        const cr = this.cr, R = this.reglages;
        const garde = R.get('vue_bmw') === 'carte' ? 0 : 1;
        if (!this.ancre) {
            this.ancre = cr.image({ target: 'panel', klass: 'overlay', z: 10, contend: false, yield: garde, visible: true,
                x: CARTE.x + CARTE.w / 2, y: CARTE.y + CARTE.h / 2, w: 4, h: 4, iw: 4, ih: 4 });
            if (!this.ancre) return;
            cr.pixels(this.ancre, null, Buffer.alloc(4 * 4 * 4));
        } else if (this.retireLe !== null || garde !== this.garde) cr.set(this.ancre, { visible: true, yield: garde });
        this.garde = garde;
        this.retireLe = null;

        const cle = [R.get('bord'), R.get('bande') !== false].join();
        if (cle !== this.cleHote) this._heberger(ms, cle);

        // BMW occupe le panneau (liste, vue d'assistance) : le service nous le rendra, rien à redemander
        const bmw = this.panneau === 'waiting' || this.panneau === 'parked' || this.panneau === 'unavailable';
        if (this.heberge || bmw) this.sansPlaceLe = null;
        else if (this.sansPlaceLe === null) this.sansPlaceLe = ms;
        else if (ms - this.sansPlaceLe >= PLACE_MS) return this._renoncer(ms, 'le service ne donne pas la place');
        else if (ms - this.hoteLe >= RELANCE_MS) this._heberger(ms, cle);

        const suivie = !this.heberge || !carteVive(this.waze) || this.waze.target === 'panel';
        if (suivie) this.sansSuiviLe = null;
        else if (this.sansSuiviLe === null) this.sansSuiviLe = ms;
        else if (ms - this.sansSuiviLe >= SUIVI_MS) return this._renoncer(ms, "l'outil Waze garde sa petite fenêtre");

        // le nombre et le titre seulement avec la carte : jamais seuls au milieu des cadrans BMW
        this.carteLa = Boolean(this.heberge && this.waze && this.waze.target === 'panel' && ms - this.viveLe < NOMBRE_SEUL_MS);
        this._nombre(this.carteLa && R.get('vitesse') !== false && Boolean(cr.texts));
        if (this.nombreVisible) this._ecrire(ms);
    }

    _renoncer(ms, raison) {
        this.log.warn('carte en grand : ' + raison + ' ; nouvel essai dans une minute');
        this.reposJusqua = ms + REPOS_MS;
        this.motif = 'repos';
        this._retirer(ms);
    }

    _heberger(ms, cle) {
        const o = Object.assign({ target: 'map', layout: DISPOSITION, mask_mode: 1,
            mask_feather: BORDS[this.reglages.get('bord')] || BORDS.normal }, CARTE, MORCEAU);
        if (this.cr.hostCard && this.reglages.get('bande') !== false) Object.assign(o, VIRAGE);
        this.cr.host('panel', o);
        this.cleHote = cle;
        this.hoteLe = ms;
    }

    /** Montre ou cache le trait, l'unité et le nombre ; faits à la première fois. */
    _nombre(visible) {
        if (visible && !this.chiffres && !this.chiffresRates) {
            // sans la vitesse, la carte reste : ce n'est pas une raison de l'enlever
            try { this.chiffres = this._faireChiffres(); } catch (e) { this.log.error('vitesse : ' + (e && e.stack || e)); }
            this.chiffresRates = !this.chiffres;
        }
        if (!this.chiffres || visible === this.nombreVisible) return;
        this.nombreVisible = visible;
        [this.chiffres.fixe, this.chiffres.ombre, this.chiffres.nets].forEach((ref) => this.cr.set(ref, { visible }));
    }

    _faireChiffres() {
        const cr = this.cr, p = planche(NOMBRE.taille), unite = this._unite();
        if (!p) return null;
        const fixe = imageFixe(nomUnite(unite), TRAIT);
        const police = (a) => cr.font({ target: 'panel', w: a.w, h: a.h, pixels: a.pixels, line: p.ligne, glyphs: a.table });
        const nets = police(p.chiffres), ombre = police(p.ombre);
        const texte = (font, z, dx, dy, color) => (font ? cr.text({ target: 'panel', klass: 'overlay', z, contend: false,
            visible: false, font, max: 4, align: 'right', size: p.ligne, color, text: '',
            x: NOMBRE.droite - NOMBRE.largeur + dx, y: NOMBRE.base - p.base + dy, w: NOMBRE.largeur, h: p.ligne }) : 0);
        const c = {
            polices: [nets, ombre],
            ombre: texte(ombre, 12, 2, 3, [0, 0, 0, 0.96]),
            nets: texte(nets, 13, 0, 0, [1, 1, 1, 1]),
            fixe: cr.image({ target: 'panel', klass: 'overlay', z: 11, contend: false, visible: false,
                x: TRAIT.x, y: TRAIT.y, w: TRAIT.w, h: TRAIT.h, iw: TRAIT.w, ih: TRAIT.h }),
            unite,
            texte: '',
        };
        if (c.nets && c.ombre && c.fixe && cr.pixels(c.fixe, null, fixe)) return c;
        this.log.warn('affichage : la vitesse ne peut pas être dessinée');
        [c.nets, c.ombre].concat(c.polices, [c.fixe]).forEach((ref) => { if (ref) cr.drop(ref); });
        return null;
    }

    _unite() { return uniteAffichee(this.reglages.get('unite'), this.voiture.uniteVoiture()); }

    _ecrire(ms) {
        const c = this.chiffres, unite = this._unite();
        if (unite !== c.unite) {
            c.unite = unite;
            this.cr.pixels(c.fixe, null, imageFixe(nomUnite(unite), TRAIT));
        }
        const texte = texteVitesse(this.voiture.vitesseActuelle(ms), unite, this.reglages.get('mode_vitesse'));
        this.nombreLe = ms;
        if (texte === c.texte) return;
        c.texte = texte;
        this.cr.setText(c.ombre, texte);
        this.cr.setText(c.nets, texte);
    }

    _musiqueVoulue() { return this.reglages.get('actif') !== false && this.reglages.get('musique') !== false; }

    /**
     * Le titre et l'artiste à droite, seulement avec la carte. Une seule couche : son image est réécrite, cachée, quand
     * la chanson change. Une erreur n'enlève que le titre : la carte et la vitesse restent.
     */
    _musique(ms) {
        const T = this.titre, cr = this.cr;
        try {
            this.voiture.suivreMusique(this._musiqueVoulue() && !T.rate, ms);
            const s = this.carteLa && !T.rate ? this.voiture.chanson(ms) : null, cle = s ? s.titre + '\n' + s.artiste : '';
            const nouvelle = Boolean(s) && cle !== T.cle;
            const visible = Boolean(s) && !nouvelle && !T.vide && ms - T.le >= POSE_MS;
            if (visible !== T.visible) {
                T.visible = visible;
                cr.set(T.ref, { visible });
            }
            if (!nouvelle || ms - T.le < TITRE_MS) return;
            const px = titres.image(s), Z = titres.ZONE;
            T.cle = cle;
            T.le = ms;
            T.vide = !px;
            if (!px) return;
            if (!T.ref) T.ref = cr.image({ target: 'panel', klass: 'overlay', z: 11, contend: false, visible: false,
                x: Z.x, y: Z.y, w: Z.w, h: Z.h, iw: Z.w, ih: Z.h });
            if (!T.ref || !cr.pixels(T.ref, null, px)) throw new Error('image du titre refusée');
        } catch (e) {
            if (!T.rate) this.log.error('musique : ' + (e && e.stack || e));
            if (T.ref) cr.drop(T.ref);
            this.titre = { ref: 0, cle: '', le: ms, vide: true, visible: false, rate: true };
        }
    }

    /** Ce qui se passe, en clair : { titre, detail }. */
    etat() {
        const M = {
            desactivee: ['Arrêtée', 'La carte reste à sa place normale'],
            arretee: ['Arrêtée après une erreur', "Redémarre l'iDrive pour réessayer"],
            sans_outil: ["En attente de l'outil d'affichage", 'Cluster renderer ne répond pas encore'],
            outil_officiel: ["Outil d'affichage officiel", 'Installe celui de cockpit-leger pour la carte en grand'],
            quarantaine: ['Affichage suspendu', "Le service le rendra au prochain contact"],
            panneau: ['Panneau réglé autrement', 'Vérifie cluster-render.local.conf'],
            dort: ['Voiture à l\'arrêt', 'Rien n\'est gardé en mémoire'],
            appel: ['Appel en cours', 'La carte revient en grand après'],
            moteur: ['Moteur arrêté', 'La carte passe en grand au démarrage'],
            sport: ['Mode Sport', 'La carte reste à sa place normale'],
            repos: ['La carte n\'a pas suivi', 'Nouvel essai dans une minute'],
            attente: ['En attente de la carte', 'Ouvre Waze, Google Maps ou Plans sur le téléphone'],
        };
        if (this.motif) {
            const m = M[this.motif] || ['', ''];
            if (this.motif === 'attente' && this.waze && this.waze.bmw_route === 1) return { titre: 'Guidage BMW en cours', detail: 'Il garde la carte du téléphone hors du compteur' };
            return { titre: m[0], detail: m[1] };
        }
        if (this.panneau === 'waiting' || this.panneau === 'parked') return { titre: 'BMW occupe le compteur', detail: 'La carte revient juste après' };
        if (!this.heberge) return { titre: 'La carte arrive', detail: '' };
        const sansVitesse = this.reglages.get('vitesse') !== false && (this.chiffresRates || !this.cr.texts);
        return { titre: 'Carte en grand', detail: sansVitesse ? "Vitesse indisponible sur cet affichage" : '' };
    }

    /** La bande du virage est dessinée par l'outil Waze : ce qu'il en dit. */
    etatVirage() {
        const st = this.waze;
        if (this.reglages.get('bande') === false) return 'Coupée ici';
        if (!st) return 'Outil Waze absent';
        if (st.carplay_card === 1) return 'Dans Maps on cluster, « Turn card » est sur « From map app »';
        if (st.turn_card === 'off') return 'Coupée dans Maps on cluster (« Turn card »)';
        return 'Affichée quand le téléphone envoie le virage';
    }

    /** Le titre à droite : d'où viendrait un manque. La chanson elle-même n'est pas répétée. */
    etatMusique() {
        if (!this._musiqueVoulue()) return 'Coupée ici';
        if (this.titre.rate) return 'Indisponible sur cet affichage';
        if (!this.voiture.chanson(this.horloge()))
            return this.voiture.musiqueRepond() ? 'Aucun titre en ce moment' : 'La voiture ne donne pas le titre';
        return this.titre.cle && this.titre.vide ? 'Écriture non prise en charge' : 'Titre reçu de la voiture';
    }
}

module.exports = { Affichage, carteVive, panneauConforme, CARTE, VIRAGE, NOMBRE, TRAIT, BORDS };
