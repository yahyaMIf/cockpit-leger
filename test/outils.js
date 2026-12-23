'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/**
 * outils.js : une fausse voiture, un faux service d'affichage et une horloge à la main, pour les tests.
 * Les './kit/...' et './polices/...' de l'appli sont pris dans le dépôt, comme dans le paquet construit.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const EventEmitter = require('events');

const RACINE = path.join(__dirname, '..');
const APPLI = path.join(RACINE, 'apps', 'cockpit_leger');
const KIT = path.join(RACINE, 'vendor', 'cauliflowermossgrape-idrive7-apps', 'kit', 'runtime');

const resoudre = Module._resolveFilename;
Module._resolveFilename = function (demande, parent) {
    const args = Array.prototype.slice.call(arguments);
    if (parent && parent.filename && path.dirname(parent.filename) === APPLI) {
        if (demande.indexOf('./kit/') === 0) args[0] = path.join(KIT, demande.slice('./kit/'.length));
        else if (demande.indexOf('./polices/') === 0) args[0] = path.join(RACINE, demande);
    }
    return resoudre.apply(this, args);
};

const { ClusterRender } = require(path.join(APPLI, 'cluster_render_client.js'));
const { Voiture } = require(path.join(APPLI, 'signaux.js'));
const { Affichage } = require(path.join(APPLI, 'rendu.js'));
const { ZONE } = require(path.join(APPLI, 'titres.js'));

/** Le vrai client du service, sans prise réseau : ce qu'il enverrait est gardé dans `envois`. */
class FauxService extends ClusterRender {
    constructor() {
        super('cockpit_leger', path.join(os.tmpdir(), 'aucun-service.sock'));
        this.envois = [];
        this.gardeEnvois = true;
        this.ferme = false;
    }
    connect() { this.connecte = true; }
    close() { this.ferme = true; this.ready = false; }
    _send(m) { if (this.connecte && !this.ferme && this.gardeEnvois) this.envois.push(m); }
    _pump() {
        // les images partent aussitôt, comme quand la prise suit
        this.layers.forEach((l, ref) => {
            if (!l.image || !(l.whole || (l.dirty && l.dirty.length))) return;
            if (this.gardeEnvois) this.envois.push({ op: 'image', ref, octets: l.image.length });
            this.octets = (this.octets || 0) + l.image.length;
            l.whole = false;
            l.dirty = [];
            l.dirtyBytes = 0;
        });
    }
    bonjour(plus) {
        this._event(Object.assign({ ev: 'hello', backend: 'id7', targets: 'map:1088x480,panel:1920x720,hud:800x480',
            host_edge: 1, host_mask: 1, host_layers: 1, host_hide: 1, host_layout: 1, host_card: 1, text: 1 }, plus || {}));
    }
    coupure() {
        this.ready = false;
        this.emit('disconnected');
    }
    /** Ce que le service aurait à l'écran maintenant : les couches visibles, l'hôte de la carte, les textes. */
    ecran() {
        const e = { couches: [], hote: null, textes: {} };
        this.layers.forEach((l, ref) => {
            if (l.kind !== 'image' && l.kind !== 'text') return;
            if (l.opts.visible === false || l.opts.visible === 0) return;
            e.couches.push(Object.assign({ ref, kind: l.kind }, l.opts));
            if (l.kind === 'text') e.textes[ref] = l.text;
        });
        const h = this.layerHosts.get('map');
        if (h) e.hote = h.msg;
        return e;
    }
    /** L'image du titre dans le cadran de droite, null si elle n'est pas montrée. */
    titre() {
        const c = this.ecran().couches.filter((x) => x.kind === 'image' && x.x === ZONE.x && x.w === ZONE.w)[0];
        return c ? this.layers.get(c.ref).image : null;
    }
    /** Le nombre lu par le conducteur, '' s'il n'est pas montré. */
    nombre() {
        const e = this.ecran(), t = e.couches.filter((c) => c.kind === 'text');
        return t.length === 2 ? e.textes[t[1].ref] : '';
    }
}

/** Le bus de la voiture : `dire(interface, champ, valeur)` comme si elle l'annonçait. */
class FauxBus {
    constructor() { this.suivis = []; this.lectures = {}; this.absents = {}; }
    watch(iface, inst, lecteurs, log, options) {
        if (this.absents[iface]) return Promise.reject(new Error('absent'));
        const s = { iface, inst, lecteurs, options, available: true, ferme: false,
            proxy: { getValue: (champ) => (this.lectures[champ] ? this.lectures[champ]() : Promise.reject(new Error('muet'))) },
            shutdown: () => { s.ferme = true; this.suivis = this.suivis.filter((x) => x !== s); return Promise.resolve(); } };
        this.suivis.push(s);
        return Promise.resolve(s);
    }
    dire(iface, champ, v) {
        let n = 0;
        this.suivis.forEach((s) => { if (s.iface.slice(-iface.length) === iface && s.lecteurs[champ]) { n++; s.lecteurs[champ](v); } });
        return n;
    }
}

const REGLAGES = {};
JSON.parse(fs.readFileSync(path.join(APPLI, 'app.json'), 'utf8')).settings.forEach((s) => { REGLAGES[s.key] = s.default; });

/** Une voiture qui roule, le service prêt, Waze à l'écran : à chaque test de changer ce qui l'intéresse. */
class Banc {
    constructor(reglages) {
        this.ms = 1000000;
        this.valeurs = Object.assign({}, REGLAGES, reglages || {});
        this.journal = [];
        const log = {};
        ['debug', 'info', 'warn', 'error'].forEach((n) => { log[n] = (m) => { this.journal.push(n + ' ' + m); }; });
        this.dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-leger-'));
        this.fichierWaze = path.join(this.dossier, 'status.json');
        fs.writeFileSync(path.join(this.dossier, 'cluster-render.conf'),
            'panel_slot = 0x203\npanel_scene_id = 0x010004f8   # le panneau\n');
        this.bus = new FauxBus();
        this.cr = new FauxService();
        const horloge = () => this.ms;
        this.voiture = new Voiture({ signals: this.bus, log, horloge });
        this.affichage = new Affichage({ log, reglages: { get: (k) => this.valeurs[k] }, voiture: this.voiture, client: this.cr,
            horloge, etatWaze: this.fichierWaze, confAffichage: this.dossier });
        this.voiture.surChange = () => this.affichage.tic();
        this.voiture.surVitesse = () => this.affichage.vitesse();
        // l'outil Waze suit l'hôte, sauf si le test dit le contraire
        this.wazeSuit = true;
        this.placeDonnee = true;
        this.carte = 'showing';
        this.panneauPris = false;
        this.vive = false;
    }
    async demarrer() {
        this.voiture.demarrer();
        clearInterval(this.voiture.minuteurAppel);
        this.affichage.demarrer();
        await this.souffler();
        this.bus.dire('Vehicle', 'statusNewCurrentUnitsStatusExt', { unitOfMeasurementDistance: 1 });
        this.bus.dire('Lifecycle', 'powerStateDetailed', { powerStateDetailed: 99 });
        this.etat(10);
        this.cr.bonjour();
        return this;
    }
    souffler() { return new Promise((r) => setImmediate(() => setImmediate(r))); }
    etat(n) { this.bus.dire('VehicleCondition', 'VehicleCondition', { statusConditionVehicle: n }); }
    vitesse(kmh) { this.bus.dire('Vehicle2', 'statusCarSpeed2', { speedVehicleCentreOfGravity: Math.round(kmh * 64) }); }
    appel(n) { this.bus.dire('ConnectivityAggregator', 'aggregatedCallState', n); }
    /** L'autoradio annonce une chanson ; sans titre : plus rien ne joue. */
    joue(titre, artiste) {
        this.bus.dire('HmiMediaState', 'playerMetadata', titre ? { sink: 'FRONT', uiType: 'TWO_LINES', firstLineText: titre,
            firstLineType: 'TITLE', secondLineText: artiste || '', secondLineType: 'ARTIST' } : { sink: 'FRONT', uiType: 'UNDEFINED' });
    }

    /** Le service et l'outil Waze répondent à ce que l'appli a demandé, comme sur la voiture. */
    repondre() {
        const e = this.cr.ecran(), ancre = e.couches.some((c) => c.kind === 'image');
        const pris = this.panneauPris && !e.couches.some((c) => c.yield === 0);
        const vive = Boolean(this.cr.ready && e.hote && ancre && this.placeDonnee && !pris);
        const panneau = !ancre ? 'idle' : (pris ? 'waiting' : 'shown');
        if (this.cr.ready && panneau !== this.panneau) {
            this.panneau = panneau;
            this.cr._event({ ev: 'target', target: 'panel', state: panneau, holder: pris ? 'stock' : '', reason: '' });
        }
        // comme le vrai service : partie et revenue entre deux regards, il n'annonce rien
        if (this.cr.ready && vive !== this.vive) {
            this.vive = vive;
            if (e.hote || !vive) this.cr._event({ ev: 'hosting', target: 'map', state: vive ? 'live' : 'waiting', reason: '' });
        }
        // 'prise' : BMW garde la petite fenêtre du milieu ; l'outil Waze n'a que la grande pour se montrer
        const suit = vive && this.wazeSuit;
        const st = this.carte === null || typeof this.carte === 'object' ? this.carte : Object.assign(
            { turn_card: 'top', carplay_card: 0, reason: '' },
            suit ? { state: 'showing', target: 'panel', hosted: 1 }
                : (this.carte === 'prise' ? { state: 'starting', target: 'map', reason: 'the stock map holds the slot' }
                    : { state: this.carte, target: 'map' }));
        if (st === null) { try { fs.unlinkSync(this.fichierWaze); } catch (x) { /* déjà parti */ } }
        else fs.writeFileSync(this.fichierWaze, JSON.stringify(st));
    }
    /** Laisse passer `ms` millisecondes, par pas de 250 comme dans l'appli. */
    passer(ms) {
        for (let t = 0; t < ms; t += 250) {
            this.ms += 250;
            this.repondre();
            this.affichage.tic();
        }
        this.repondre();
        return this;
    }
    /** La carte est-elle en grand, découpée, avec sa vitesse ? */
    enGrand() {
        const h = this.cr.ecran().hote;
        return Boolean(this.vive && this.affichage.heberge && h && h.into === 'panel' && h.mask_mode === 1);
    }
    /** Rien de l'appli à l'écran, et plus d'hôte. */
    rien() { const e = this.cr.ecran(); return e.couches.length === 0 && !e.hote; }
    finir() {
        this.affichage.arreter();
        this.voiture.arreter();
        fs.readdirSync(this.dossier).forEach((f) => fs.unlinkSync(path.join(this.dossier, f)));
        fs.rmdirSync(this.dossier);
    }
}

let faits = 0, rates = 0;
function ok(quoi, vrai) {
    faits++;
    if (vrai) return console.log('ok    ' + quoi);
    rates++;
    console.log('RATÉ  ' + quoi);
}
function bilan(nom) {
    console.log(nom + ' : ' + (faits - rates) + ' sur ' + faits);
    process.exit(rates ? 1 : 0);
}

module.exports = { Banc, FauxService, FauxBus, REGLAGES, APPLI, KIT, RACINE, ok, bilan, EventEmitter };
