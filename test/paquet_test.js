'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/**
 * Le paquet construit (dist/), démarré comme dans la voiture, avec un faux oap-sdk et sans bus :
 *
 *   python3 outils/assembler.py && node test/paquet_test.js
 *
 * Il vérifie que l'appli démarre et s'arrête sans erreur, que chaque nom utilisé existe dans les écrans
 * construits, que les réglages répondent, et que rien d'interdit n'est dans le paquet.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const EventEmitter = require('events');
const { Banc, ok, bilan, RACINE, APPLI } = require('./outils');

const app = JSON.parse(fs.readFileSync(path.join(APPLI, 'app.json'), 'utf8'));
const TGZ = path.join(RACINE, 'dist', app.id + '@' + app.version + '.tgz');

/** Les fichiers du paquet : { nom: Buffer }. */
function lireTar(tgz) {
    const b = zlib.gunzipSync(fs.readFileSync(tgz)), out = {};
    for (let o = 0; o + 512 <= b.length && b[o];) {
        const txt = (a, n) => b.slice(o + a, o + a + n).toString('utf8').replace(/\0.*$/, '');
        const nom = (txt(345, 155) ? txt(345, 155) + '/' : '') + txt(0, 100), taille = parseInt(txt(124, 12), 8);
        out[nom] = b.slice(o + 512, o + 512 + taille);
        if (txt(265, 32) || txt(297, 32)) throw new Error('compte de la machine dans le paquet : ' + txt(265, 32));
        o += 512 + Math.ceil(taille / 512) * 512;
    }
    return out;
}

async function tests() {
    const f = lireTar(TGZ), noms = Object.keys(f);
    const fiche = JSON.parse(f['package/package.json']);
    ok('le paquet a son nom, sa version, et démarre avec la voiture', fiche.name === app.id && fiche.version === app.version &&
        fiche.mguAppStartType === 'autostart' && fiche.mguHmi.join() === 'ID7');
    ok('la disposition de carte est à côté de package.json, et annoncée', fiche.files.indexOf('cluster-map-layouts.json') >= 0 &&
        f['package/cluster-map-layouts.json'] !== undefined);
    ok('tout ce que le paquet contient est annoncé', noms.every((n) => n === 'package/package.json' ||
        fiche.files.indexOf(n.split('/')[1]) >= 0));
    ok('rien de BMW dans le paquet', !noms.some((n) => /oap-sdk|node_modules/.test(n)));
    ok('licences : GPL, NOTICE, kit, polices', ['LICENSE', 'NOTICE', 'kit/LICENSE', 'kit/fonts/LICENSE-UbuntuFont.txt',
        'polices/latin/LICENCE.txt', 'polices/arabe/LICENCE.txt'].every((n) => f['package/javascript/' + n] !== undefined));
    ok('le NOTICE nomme chaque auteur repris', ['Hyperionism', 'Robert Nisipeanu', 'cauliflowermossgrape', 'Drake1804', 'Canonical Ltd',
        'Noto Project Authors'].every((n) => f['package/javascript/NOTICE'].toString('utf8').replace(/\s+/g, ' ').indexOf(n) >= 0));
    ok('l\'auteur d\'origine et la modification sont dans la fiche', /Hyperionism \(国境线\)/.test(fiche.description) && /[Mm]odifi/.test(fiche.description));

    const d = JSON.parse(f['package/cluster-map-layouts.json']).layouts;
    ok('la disposition respecte les règles de l\'outil Waze', d.length === 1 && d.every((l) => /^[a-z0-9][a-z0-9_-]{0,31}$/.test(l.name) &&
        l.w % 4 === 0 && l.w >= 64 && l.w <= 1920 && l.h % 2 === 0 && l.h >= 32 && l.h <= 720 &&
        l.safe.x + l.safe.w <= l.w && l.safe.y + l.safe.h <= l.h && l.safe.w >= 8 && l.safe.h >= 16));

    // --- tout ce que l'appli lit est dans la fiche qui l'autorise : sinon la voiture ne donne rien, sans le dire ---
    const proxies = JSON.parse(f['package/manifest.json']).proxies, banc = await new Banc({ sport: true }).demarrer();
    banc.passer(5000);
    await banc.souffler();
    const annonce = (s) => {
        const p = proxies[s.iface];
        return p === '*' || Boolean(p && [].concat(p.instances).some((i) => i === '*' || i === s.inst) &&
            Object.keys(s.lecteurs).every((c) => p.attributes && /s/.test(p.attributes[c])));
    };
    banc.bus.suivis.filter((s) => !annonce(s)).forEach((s) => console.log('      pas dans la fiche : ' + s.iface + ' ' + s.inst));
    ok('chaque information lue (' + banc.bus.suivis.length + ') est annoncée, avec son instance', banc.bus.suivis.length >= 9 && banc.bus.suivis.every(annonce));
    const musique = ['hmi.hmimediastate.HmiMediaState', 'entertainment.mediaplayer.MediaPlayer'].map((i) => proxies['de.bmw.infotainment.' + i]);
    ok('la musique : des textes seulement, ceux de l\'autoradio et du lecteur du téléphone',
        Object.keys(musique[0].attributes).join() === 'playerMetadata,mainMenuMetadata' && Object.keys(musique[1].attributes).join() === 'currentItemMetadata,playerState' &&
        musique.every((m) => !m.methods && !m.broadcasts));
    // un nom d'écran ou de lecteur que la voiture n'a pas ferait refuser toute l'installation, carte et vitesse comprises
    ok('... sans nommer d\'écran ni de lecteur : une voiture sans musique installe quand même l\'appli', musique.every((m) => m.instances === '*'));
    banc.finir();

    // --- comme sur la voiture : oap_<n>/source, oap_<n>/data ---
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-leger-paquet-'));
    noms.forEach((n) => {
        const p = path.join(base, 'source', n.slice('package/'.length));
        path.dirname(p).split(path.sep).reduce((a, x) => { const q = a + path.sep + x; if (q && !fs.existsSync(q)) fs.mkdirSync(q); return q; });
        fs.writeFileSync(p, f[n]);
    });
    fs.mkdirSync(path.join(base, 'data'));

    const ui = JSON.parse(f['package/rhmiData/uiDescriptions/ID7/uiDescription.json']);
    const composants = {}, ecritures = {}, manquants = [];
    const chaines = {};
    const bundle = { setStrings: (o) => { Object.assign(chaines, o); return Promise.resolve(); } };
    const composant = (nom) => Object.assign(new EventEmitter(), {
        nom, getId: () => nom, getStringBundle: () => bundle, updateResources: () => Promise.resolve(),
        setProperty: () => Promise.resolve(), setRowCount: () => Promise.resolve(),
        setValue: (ligne, cellule, v, type) => {
            ecritures[nom] = ecritures[nom] || {};
            ecritures[nom][cellule] = type === 'StringId' ? chaines[v] : v;
            return Promise.resolve();
        },
    });
    Object.keys(ui.containers).forEach((k) => {
        const c = ui.containers[k];
        composants[c.name] = composant(c.name);
        Object.keys(c.components).forEach((i) => { composants[c.components[i].name] = composant(c.components[i].name); });
    });
    const ouverts = [];
    let initialisee = false, sorties = 0;
    const rhmi = Object.assign(new EventEmitter(), {
        getByName: (n) => { if (!composants[n] && manquants.indexOf(n) < 0) manquants.push(n); return composants[n]; },
        openState: (n) => { ouverts.push(n); return Promise.resolve(); }, closeState: () => Promise.resolve(),
        mapEntryState: () => Promise.resolve(), openEntryState: () => Promise.resolve(), getStringBundle: () => bundle,
    });
    let sdkApp = null;
    class OnlineApp extends EventEmitter {
        constructor() { super(); sdkApp = this; this.rhmiApplication = rhmi; this.startReason = 'AUTOSTART'; }
        start() { return Promise.resolve(); }
        registerActive() { return Promise.resolve(); }
        registerHmiVisible() { return Promise.resolve(); }
        unregisterHmiVisible() { return Promise.resolve(); }
        initialized() { initialisee = true; return Promise.resolve(); }
        getLastExecutedEntryPointUuid() { return null; }
    }
    const journalSdk = { error() {}, warn() {}, info() {}, debug() {} };
    const sdk = { OnlineApp, logging: { getSDKLogger: () => journalSdk, getLogger: () => journalSdk } };
    const Module = require('module'), charger = Module._load;
    Module._load = function (demande) { return demande === 'oap-sdk' ? sdk : charger.apply(this, arguments); };
    const quitter = process.exit;
    process.exit = () => { sorties++; };
    let plantage = null;
    process.on('uncaughtException', (e) => { plantage = e; });
    process.on('unhandledRejection', (e) => { plantage = plantage || e; });

    require(path.join(base, 'source', 'javascript', 'app.js'));
    const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 40 && !initialisee; i++) await attendre(100);
    ok('l\'appli démarre', initialisee && !plantage && !sorties);
    ok('chaque écran, bouton et réglage utilisé existe', manquants.filter((n) => n !== 'SETTINGS' && n !== 'BTN_SETTINGS').length === 0);

    rhmi.emit('applicationStackChanged', { ROOT_APP: ['ACCUEIL'] });
    await attendre(100);
    composants.ACCUEIL.emit('visible', { visible: true });
    await attendre(100);
    ok('l\'accueil dit ce qui se passe, accents compris', ecritures.ETAT && ecritures.ETAT.Text1stRow === 'En attente de l\'outil d\'affichage' &&
        ecritures.ETAT_VIRAGE && ecritures.ETAT_VIRAGE.Text2ndRow === 'Outil Waze absent' &&
        ecritures.ETAT_MUSIQUE && ecritures.ETAT_MUSIQUE.Text2ndRow === 'La voiture ne donne pas le titre');
    const ici = require('../apps/cockpit_leger/titres.js'), dedans = require(path.join(base, 'source', 'javascript', 'titres.js'));
    const chanson = { titre: 'لمعلم', artiste: 'Stromaë' };
    ok('le paquet dessine un titre avec ses propres lettres', dedans.image(chanson) !== null && dedans.image(chanson).equals(ici.image(chanson)));
    ok('l\'écran « À propos » nomme l\'auteur d\'origine, son dépôt, la modification et la licence',
        /Hyperionism \(国境线\)/.test(ecritures.MENTION_2.Text1stRow) && ecritures.MENTION_2.Text2ndRow === 'https://github.com/Hyperionism/idrive7-cockpit-plus' &&
        /2026-12-23, par yahyaMIf/.test(ecritures.MENTION_1.Text2ndRow) && /Drake1804/.test(ecritures.MENTION_3.Text1stRow) &&
        /GPL-3\.0/.test(ecritures.MENTION_4.Text1stRow));
    composants.BTN_APROPOS.emit('action', {});
    await attendre(50);
    ok('le bouton l\'ouvre', ouverts.join() === 'APROPOS');

    composants.SET_ACTIF.emit('action', {});
    composants.SET_BORD.emit('action', { row: 3 });
    composants.SET_MUSIQUE.emit('action', {});
    await attendre(1200);
    const reglages = JSON.parse(fs.readFileSync(path.join(base, 'data', 'settings.json'), 'utf8'));
    ok('les réglages sont pris et gardés', reglages.actif === false && reglages.bord === 'm' && reglages.musique === false &&
        ecritures.ETAT.Text1stRow === 'Arrêtée' && ecritures.ETAT_MUSIQUE.Text2ndRow === 'Coupée ici');

    sdkApp.emit('shutdown');
    await attendre(400);
    ok('l\'appli s\'arrête quand la voiture le demande, sans erreur', sorties === 1 && !plantage);
    const journal = fs.readFileSync(path.join(base, 'data', app.id + '.log'), 'utf8');
    ok('aucune erreur dans son journal', !/ (ERROR|FATAL) /i.test(journal));
    if (plantage || / (ERROR|FATAL) /i.test(journal)) console.log(plantage, '\n' + journal);
    process.exit = quitter;
    bilan('paquet');
}

tests().catch((e) => { console.error(e); process.exit(1); });
