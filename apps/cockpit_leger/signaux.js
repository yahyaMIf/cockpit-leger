'use strict';
// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Hyperionism (国境线) : ID7 Cockpit+, https://github.com/Hyperionism/idrive7-cockpit-plus
// Modifié le 2026-12-23 par yahyaMIf pour cockpit-leger : tiré de signals.js (v0.10.3). Il ne reste que
// la vitesse, l'appel, l'état de la voiture, l'unité et, à la demande, le mode de conduite et le titre de la
// musique ; aucune question aux calculateurs de la voiture.
/**
 * signaux.js : ce que l'appli lit de la voiture, et rien d'autre.
 *
 *   const v = new Voiture({ signals, log, echelle });
 *   v.surVitesse = (kmh) => ...;      // à chaque nouvelle valeur
 *   v.surChange = () => ...;          // appel, contact, unité, mode de conduite
 *   v.demarrer();
 *
 * Node 8.16 (ES2017). Aucun rappel ne laisse passer une erreur : une appli qui plante deux fois est
 * désinstallée par la voiture.
 */
const { watchCondition, watchPower } = require('./kit/condition');
const { uniteDe } = require('./unites');
const { Musique } = require('./musique');

const VEHICULE2 = 'de.bmw.infotainment.vehicle.Vehicle2';
const VEHICULE = 'de.bmw.infotainment.vehicle.Vehicle';
const UNITES_BN = 'de.bmw.infrastructure.EnvironmentalInformation';
const APPELS = 'de.bmw.infotainment.connectivity.telephony.ConnectivityAggregator';
const CONDUITE = 'de.bmw.infotainment.drivingexcitement.FES';
const AUTORADIO = 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState';
const LECTEUR = 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer';

const RELECTURE_VITESSE_MS = 2000;
const VITESSE_PERIMEE_MS = 5000;
const RELECTURE_APPEL_MS = 5000;
const SONNERIE_MAX_MS = 120000;
const APRES_APPEL_MS = 2000;

/**
 * L'état d'appel du téléphone : 0 aucun, 1 sonne, 2 en cours, 3 numérotation, 4 en attente ; null si la
 * valeur ne dit rien. Nombre, nom, objet ou liste (le plus important gagne).
 */
function etatAppel(v) {
    if (v === undefined || v === null) return null;
    if (v === false) return 0;
    if (Array.isArray(v)) {
        if (v.length === 0) return 0;
        const rang = { 2: 4, 1: 3, 3: 2, 4: 1 };
        let mieux = 0, zero = false;
        v.forEach((x) => {
            const e = etatAppel(x);
            if (e === 0) zero = true;
            else if (e !== null && (!mieux || rang[e] > rang[mieux])) mieux = e;
        });
        return mieux || (zero ? 0 : null);
    }
    if (typeof v === 'object') {
        for (const k of ['aggregatedCallState', 'callState', 'value', 'state'])
            if (v[k] !== undefined) return v[k] === v ? null : etatAppel(v[k]);
        return Object.keys(v).length === 0 ? 0 : null;
    }
    const s = String(typeof v === 'number' ? Math.round(v) : v).trim().toUpperCase();
    if (!s) return null;
    if (/^\d+$/.test(s)) {
        const n = Number(s);
        return n >= 1 && n <= 4 ? n : 0;
    }
    // les formes « pas d'appel » d'abord : NO_ACTIVE_CALL, INACTIVE et NOT_CONNECTED contiennent les autres mots
    if (/NO_?CALL|NO_?ACTIVE|INACTIVE|NOT_?ACTIVE|NOT_?CONNECT|DISCONNECT|IDLE|NONE|ENDED|TERMINAT|RELEASED|FINISHED|CLEARED|HANGUP|HUNG_?UP|^OFF$|_OFF$|EMPTY|UNKNOWN|INVALID|UNAVAIL/.test(s)) return 0;
    if (/INCOMING|RING|ALERT/.test(s)) return 1;
    if (/DIAL|OUTGOING|CALLING/.test(s)) return 3;
    if (/HELD|HOLD/.test(s)) return 4;
    if (/ACTIVE|CONNECT|TALK|ESTABLISH|CONVERSATION/.test(s)) return 2;
    return null;
}

/** Le mode de conduite est-il Sport ? null si la valeur ne dit rien. */
function modeSport(v) {
    const brut = v && typeof v === 'object' ? v.actualValueModeDrivingExperience : v;
    if (brut === undefined || brut === null) return null;
    const s = String(brut).trim().toUpperCase();
    if (/^\d+$/.test(s)) {
        const n = Number(s);
        return n >= 1 && n <= 3 ? true : (n >= 4 && n <= 10 ? false : null);
    }
    if (s.indexOf('SPORT') === 0) return true;
    return /^(ECO|COMFORT|ADAPTIVE)/.test(s) ? false : null;
}

class Voiture {
    constructor(o) {
        this.signals = o.signals;
        this.log = o.log;
        this.echelle = o.echelle || { factor: 0.015625, offset: 0, invalid: 65535 };
        this.horloge = o.horloge || Date.now;
        this.surVitesse = null;
        this.surChange = null;
        this.arretee = false;

        this.vitesse = null;
        this.vitesseLe = 0;
        this.appel = 0;
        this.appelLe = 0;         // dernier changement
        this.finAppelLe = 0;
        this.ecran = null;        // l'autoradio est-il utilisé ? null : inconnu
        this.etat = undefined;    // état de la voiture, 1 à 12 (kit/condition.js)
        this.unites = { voiture: null, bn: null };
        this.sport = false;
        this.musique = null;      // musique.js, tant que le réglage le demande

        this.abonnements = [];
        this.aboVitesse = null;
        this.aboAppel = null;
        this.tenus = {};          // les abonnements à la demande : { nom: { voulu, abo, repond } }
        this.lectureAppel = false;
        this.muettes = 0;         // relectures sans valeur, de suite
        this.refusees = 0;        // relectures en erreur, de suite
        this.minuteurAppel = null;
    }

    demarrer() {
        this._suivre(VEHICULE2, '1', { statusCarSpeed2: (v) => this._vitesse(v) }, { pollMs: RELECTURE_VITESSE_MS },
            (s) => { this.aboVitesse = s; });
        this._suivre(APPELS, '1', { aggregatedCallState: (v) => this._appel(etatAppel(v), false) }, undefined,
            (s) => { this.aboAppel = s; });
        this._suivre(VEHICULE, '1', { statusNewCurrentUnitsStatusExt: (v) => this._unite('voiture', v) });
        this._suivre(UNITES_BN, '1', { UnitBN2020: (v) => this._unite('bn', v) });
        watchCondition(this.signals, this.log, (n) => { this.etat = n; this._change(); })
            .then((s) => this._garder(s)).catch(() => {});
        watchPower(this.signals, this.log, (allume) => { this.ecran = allume; this._change(); })
            .then((s) => this._garder(s)).catch(() => {});
        this.minuteurAppel = setInterval(() => this._relireAppel(), RELECTURE_APPEL_MS);
    }

    arreter() {
        this.arretee = true;
        clearInterval(this.minuteurAppel);
        this.abonnements.forEach((s) => { try { s.shutdown(); } catch (e) { /* on s'arrête */ } });
        this.abonnements = [];
    }

    /** La vitesse en km/h, ou null : inconnue, ou plus rafraîchie. Un ancien nombre ne reste jamais affiché. */
    vitesseActuelle(ms) {
        if (this.vitesse === null) return null;
        const joignable = this.aboVitesse ? this.aboVitesse.available !== false : true;
        if (ms - this.vitesseLe > VITESSE_PERIMEE_MS && (this.vitesse >= 0.8 || !joignable)) return null;
        return this.vitesse;
    }

    /** Un appel occupe-t-il le compteur ? Encore deux secondes après sa fin ; une sonnerie de deux minutes est un oubli. */
    enAppel(ms) {
        if (this.appel === 2 || this.appel === 4) return true;
        if (this.appel === 1 || this.appel === 3) return ms - this.appelLe < SONNERIE_MAX_MS;
        return this.finAppelLe > 0 && ms - this.finAppelLe < APRES_APPEL_MS;
    }

    /** La voiture est garée et quittée, ou l'autoradio s'éteint. */
    dort() { return this.ecran === false || (this.etat !== undefined && this.etat <= 3); }

    /** Prête à rouler (moteur en marche, arrêts automatiques compris) ? null si la voiture ne le dit pas. */
    moteur() { return this.etat === undefined ? null : this.etat === 10; }

    uniteVoiture() { return this.unites.voiture || this.unites.bn; }

    /** Le mode de conduite n'est lu que si le réglage « petite carte en mode Sport » le demande. */
    suivreSport(voulu) {
        this._tenir('sport', voulu, CONDUITE, '1', {
            statusFESVehicleDynamicSwitchHMI: (v) => {
                const m = modeSport(v);
                if (m === null || m === this.sport) return;
                this.sport = m;
                this._change();
            },
        });
        if (!voulu) this.sport = false;
    }

    /**
     * La musique, à appeler à chaque tic : l'autoradio et, s'il ne dit pas tout, le lecteur CarPlay du téléphone.
     * Réglage coupé : rien n'est lu et rien n'est gardé.
     */
    suivreMusique(voulu, ms) {
        if (!voulu) this.musique = null;
        else if (!this.musique) this.musique = new Musique(this.horloge);
        const m = this.musique, dire = (quoi) => (v) => { if (this.musique) this.musique[quoi](v); };
        this._tenir('autoradio', voulu, AUTORADIO, 'HMI_CID', { playerMetadata: dire('lecteur'), mainMenuMetadata: dire('menu') });
        this._tenir('telephone', voulu && m.besoinTelephone(ms), LECTEUR, 'CarPlayMedia',
            { currentItemMetadata: dire('infosTelephone'), playerState: dire('etatTelephone') });
        ['autoradio', 'telephone'].forEach((nom) => {
            const d = this.tenus[nom], repond = Boolean(d.abo && d.abo.available);
            // ce qu'il disait ne vaut plus rien
            if (m && d.repond && !repond) m.perdre(nom);
            d.repond = repond;
        });
    }

    /** La chanson ou la station en cours, { titre, artiste } ; null si rien ne joue ou si la voiture ne le dit pas. */
    chanson(ms) { return this.musique && this.musique.actuelle(ms); }

    /** Une source de musique répond-elle, même sans rien jouer ? */
    musiqueRepond() { return ['autoradio', 'telephone'].some((nom) => Boolean(this.tenus[nom] && this.tenus[nom].repond)); }

    /** Un abonnement qui n'existe que tant qu'on le veut. */
    _tenir(nom, voulu, interfaceVoiture, instance, lecteurs) {
        const d = this.tenus[nom] || (this.tenus[nom] = { voulu: false, abo: null, repond: false });
        if (voulu === d.voulu) return;
        d.voulu = voulu;
        if (!voulu) {
            this._rendre(d.abo);
            d.abo = null;
            return;
        }
        const surs = {};
        Object.keys(lecteurs).forEach((k) => { surs[k] = (v) => { if (d.voulu) lecteurs[k](v); }; });
        this._suivre(interfaceVoiture, instance, surs, undefined, (s) => {
            // demandé puis annulé pendant l'abonnement
            if (!d.voulu || d.abo) this._rendre(s);
            else d.abo = s;
        });
    }

    _rendre(s) {
        if (!s) return;
        this.abonnements = this.abonnements.filter((x) => x !== s);
        try { s.shutdown(); } catch (e) { /* rien à faire */ }
    }

    _suivre(interfaceVoiture, instance, lecteurs, options, pris) {
        const surs = {};
        Object.keys(lecteurs).forEach((k) => {
            surs[k] = (v) => {
                if (this.arretee) return;
                try { lecteurs[k](v); } catch (e) { this.log.warn(k + ' : ' + (e && e.message || e)); }
            };
        });
        Promise.resolve().then(() => this.signals.watch(interfaceVoiture, instance, surs, this.log, options)).then((s) => {
            if (!s) return;
            this._garder(s);
            if (pris) pris(s);
        }).catch((e) => this.log.warn(interfaceVoiture + ' : ' + (e && e.message || e)));
    }

    _garder(s) {
        if (!s || typeof s.shutdown !== 'function') return;
        if (this.arretee) s.shutdown();
        else this.abonnements.push(s);
    }

    _change() {
        if (this.arretee || !this.surChange) return;
        try { this.surChange(); } catch (e) { this.log.warn('changement : ' + (e && e.message || e)); }
    }

    _vitesse(v) {
        const brut = v && typeof v === 'object' ? v.speedVehicleCentreOfGravity : v;
        const E = this.echelle;
        if (typeof brut !== 'number' || brut === E.invalid) return;
        const kmh = brut * E.factor + E.offset;
        if (!isFinite(kmh) || kmh < 0 || kmh > 400) return;
        this.vitesseLe = this.horloge();
        const avant = this.vitesse;
        this.vitesse = kmh;
        if (avant !== kmh && this.surVitesse) this.surVitesse(kmh);
    }

    _unite(source, v) {
        const u = uniteDe(v);
        if (!u || this.unites[source] === u) return;
        this.unites[source] = u;
        this._change();
    }

    _appel(etat, relecture) {
        if (etat === null) {
            // deux relectures muettes pendant un appel : il est fini
            if (!relecture || !this.appel || ++this.muettes < 2) return;
            etat = 0;
        }
        this.muettes = 0;
        this.refusees = 0;
        if (etat === this.appel) return;
        const ms = this.horloge();
        this.finAppelLe = etat === 0 ? ms : 0;
        this.appel = etat;
        this.appelLe = ms;
        this._change();
    }

    /** Pendant un appel, relu toutes les 5 s : la fin d'un appel n'est pas toujours annoncée. */
    _relireAppel() {
        const p = this.aboAppel && this.aboAppel.proxy;
        if (this.arretee || !this.appel || this.lectureAppel || this.dort() || !p || typeof p.getValue !== 'function') return;
        const depuis = this.appelLe;
        this.lectureAppel = true;
        Promise.resolve().then(() => p.getValue('aggregatedCallState', 2000)).then((v) => {
            this.lectureAppel = false;
            if (!this.arretee && this.appelLe === depuis) this._appel(etatAppel(v), true);
        }).catch(() => {
            this.lectureAppel = false;
            // trois lectures refusées, et l'appel a plus de 15 s : on ne reste pas bloqué dessus
            if (this.arretee || this.appelLe !== depuis || !this.appel) return;
            if (++this.refusees >= 3 && this.horloge() - this.appelLe > 15000) this._appel(0, true);
        });
    }
}

module.exports = { Voiture, etatAppel, modeSport };
