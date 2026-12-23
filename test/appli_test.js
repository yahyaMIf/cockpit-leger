'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/** Les règles de la carte en grand : quand elle vient, quand elle part, et ce que le conducteur lit. */
const fs = require('fs');
const path = require('path');
const { Banc, REGLAGES, APPLI, ok, bilan } = require('./outils');
const { etatAppel, modeSport } = require(path.join(APPLI, 'signaux.js'));
const { texteVitesse, uniteDe, uniteAffichee } = require(path.join(APPLI, 'unites.js'));
const { carteVive, panneauConforme, CARTE, VIRAGE, NOMBRE, TRAIT } = require(path.join(APPLI, 'rendu.js'));

async function tests() {
    // --- la carte vient ---
    let b = await new Banc().demarrer();
    b.vitesse(0);
    b.passer(3000);
    let h = b.cr.ecran().hote;
    ok('Waze à l\'écran, moteur en marche : la carte va dans les cadrans, découpée', b.enGrand());
    ok('elle demande la disposition de l\'appli, et le milieu de l\'image habituelle à défaut',
        h.layout === 'cockpit_leger/cadrans' && h.src_w === 1088 && h.src_h === 360 && h.src_y === 60 &&
        h.src_w * CARTE.h === h.src_h * CARTE.w);
    ok('la place de la bande du virage est donnée à l\'outil Waze', h.card_x === 727 && h.card_top === 134 && h.card_w === 440);
    ok('à l\'arrêt : 0', b.cr.nombre() === '0');
    b.vitesse(100);
    b.passer(250);
    ok('à 100 km/h réels, proche du compteur BMW : 104', b.cr.nombre() === '104');
    const images = b.cr.ecran().couches.filter((c) => c.kind === 'image').sort((x, y) => x.z - y.z);
    ok('sous tout le reste, le point transparent qui tient la place',
        images[0].w === 4 && images[0].z < Math.min.apply(null, b.cr.ecran().couches.filter((c) => c.w !== 4).map((c) => c.z)));
    ok('rien de l\'appli à droite de x 900 ni près du rapport engagé',
        b.cr.ecran().couches.every((c) => c.w === 4 || c.x + c.w <= 900) && VIRAGE.card_x + VIRAGE.card_w / 2 <= 950);
    ok('la vitesse ne touche pas la bande du virage', NOMBRE.base - 90 > VIRAGE.card_top + 84 && TRAIT.y > VIRAGE.card_top + 84);

    // --- la vitesse ---
    b.valeurs.mode_vitesse = 'exacte';
    b.passer(250);
    ok('vitesse exacte : 100', b.cr.nombre() === '100');
    b.valeurs.unite = 'mph';
    b.cr.envois = [];
    b.passer(250);
    ok('en mph : 62, et l\'unité redessinée', b.cr.nombre() === '62' && b.cr.envois.some((m) => m.op === 'image'));
    b.valeurs.unite = 'auto';
    b.passer(250);
    b.cr.envois = [];
    for (let i = 0; i < 100; i++) { b.ms += 10; b.vitesse(100 + i / 1000); }
    ok('la même vitesse arrondie : rien n\'est envoyé', b.cr.envois.length === 0);
    b.passer(6000);
    ok('la voiture ne donne plus sa vitesse : « -- », jamais un ancien nombre', b.cr.nombre() === '--');
    b.vitesse(50);
    b.passer(250);
    ok('elle revient : le nombre aussi', b.cr.nombre() === '50');
    b.valeurs.vitesse = false;
    b.passer(250);
    ok('vitesse coupée : la carte reste en grand, sans nombre', b.enGrand() && b.cr.nombre() === '');
    b.valeurs.vitesse = true;
    b.valeurs.mode_vitesse = 'compteur';
    b.passer(250);

    // --- un appel ---
    b.vitesse(50);
    b.appel(1);
    ok('le téléphone sonne : tout disparaît aussitôt', b.rien());
    b.passer(3000);
    b.appel(2);
    b.passer(60000);
    ok('pendant l\'appel : la carte à sa place normale', b.rien() && b.affichage.etat().titre === 'Appel en cours');
    b.appel(0);
    b.passer(1500);
    ok('juste après : BMW finit sa fenêtre', b.rien());
    b.passer(2500);
    ok('deux secondes après la fin : la carte revient en grand', b.enGrand());
    b.appel(1);
    b.passer(119000);
    ok('une sonnerie de moins de deux minutes compte', b.rien());
    b.passer(4000);
    ok('une sonnerie oubliée ne garde pas la carte dehors', b.enGrand());
    b.appel(0);
    b.passer(4000);

    // --- fin d'appel jamais annoncée ---
    b.appel(2);
    b.bus.lectures.aggregatedCallState = () => Promise.resolve(undefined);
    for (let i = 0; i < 2; i++) { b.voiture._relireAppel(); await b.souffler(); }
    b.passer(3000);
    ok('la fin de l\'appel n\'est pas annoncée : relue, la carte revient', b.enGrand());
    b.appel(2);
    b.passer(16000);
    b.bus.lectures.aggregatedCallState = () => Promise.reject(new Error('occupé'));
    for (let i = 0; i < 3; i++) { b.voiture._relireAppel(); await b.souffler(); }
    b.passer(3000);
    ok('le téléphone ne répond plus du tout : elle revient aussi', b.enGrand());

    // --- le moteur, la voiture quittée ---
    b.etat(12);
    ok('moteur coupé : la petite carte, tout de suite', b.rien() && b.affichage.motif === 'moteur');
    b.etat(5);
    b.passer(1000);
    ok('assis, contact coupé : toujours la petite', b.rien());
    b.valeurs.moteur = false;
    b.passer(3000);
    ok('réglage « seulement moteur en marche » coupé : en grand', b.enGrand());
    b.valeurs.moteur = true;
    b.etat(2);
    b.passer(1000);
    ok('voiture fermée : rien', b.rien() && b.affichage.motif === 'dort');
    b.etat(10);
    b.passer(2000);
    ok('de retour : en grand', b.enGrand());
    b.bus.dire('Lifecycle', 'powerStateDetailed', { powerStateDetailed: 'SLEEPDELAY_MODE_USER_OFF' });
    ok('l\'iDrive s\'éteint : rien', b.rien());
    b.bus.dire('Lifecycle', 'powerStateDetailed', { powerStateDetailed: 'FULL_ON_USER_ON' });
    b.passer(2000);

    // --- Waze ---
    b.carte = { state: 'idle', target: 'map', reason: '' };
    b.passer(7000);
    b.carte = 'prise';
    b.passer(2000);
    ok('la petite fenêtre du milieu est prise par BMW : la carte va quand même en grand', b.enGrand() && b.cr.nombre() !== '');
    b.passer(20000);
    ok('... et elle y reste', b.enGrand());
    b.carte = { state: 'idle', target: 'map', reason: '' };
    b.passer(7000);
    b.carte = { state: 'starting', target: 'map', reason: 'waiting for the cluster renderer' };
    b.passer(3000);
    ok('l\'outil Waze attend encore l\'affichage : rien', b.rien());
    b.carte = 'showing';
    b.passer(3000);
    b.carte = { state: 'idle', target: 'map', reason: '' };
    b.passer(1500);
    ok('plus d\'image : le nombre part avec elle, jamais seul', b.cr.nombre() === '');
    ok('un trou de quelques secondes : la carte garde sa place', b.cr.ecran().hote !== null);
    b.carte = 'showing';
    b.passer(1000);
    ok('l\'image revient : tout est là', b.enGrand() && b.cr.nombre() !== '');
    b.carte = { state: 'idle', target: 'map', reason: '' };
    b.passer(7000);
    ok('Waze fermé : rien', b.rien());
    b.carte = null;
    b.passer(1000);
    ok('outil Waze absent : rien, sans erreur', b.rien() && !b.journal.some((l) => l.indexOf('error') === 0));
    b.carte = 'showing';
    b.passer(2000);
    ok('Waze rouvert : en grand', b.enGrand());

    // --- l'outil Waze ne suit pas ---
    b.wazeSuit = false;
    b.passer(9000);
    ok('l\'outil Waze garde sa petite fenêtre : on la lui laisse', b.rien() && b.affichage.motif === 'repos');
    b.wazeSuit = true;
    b.passer(30000);
    ok('... pas de nouvel essai avant une minute', b.rien());
    b.passer(35000);
    ok('... puis elle revient', b.enGrand());
    b.placeDonnee = false;
    b.passer(17000);
    ok('le service ne donne pas la place : on n\'insiste pas', b.rien());
    b.placeDonnee = true;
    b.carte = { state: 'idle', target: 'map', reason: '' };
    b.passer(1000);
    b.carte = 'showing';
    b.passer(2000);
    ok('CarPlay relancé : nouvel essai tout de suite', b.enGrand());

    // --- BMW occupe le compteur ---
    b.panneauPris = true;
    b.passer(1000);
    ok('liste ou vue d\'assistance BMW : pas de nombre par-dessus', b.cr.nombre() === '');
    b.passer(60000);
    ok('... la carte attend, sans renoncer', b.affichage.motif === '' && b.affichage.etat().titre === 'BMW occupe le compteur');
    b.panneauPris = false;
    b.passer(1000);
    ok('... et revient', b.enGrand() && b.cr.nombre() !== '');
    b.valeurs.vue_bmw = 'carte';
    b.panneauPris = true;
    b.passer(1000);
    ok('réglage contraire : la carte reste', b.enGrand());
    b.panneauPris = false;
    b.valeurs.vue_bmw = 'bmw';
    b.passer(1000);

    // --- le mode Sport ---
    ok('mode de conduite : pas lu sans le réglage', b.bus.dire('FES', 'statusFESVehicleDynamicSwitchHMI', {}) === 0);
    b.valeurs.sport = true;
    b.passer(250);
    await b.souffler();
    b.bus.dire('FES', 'statusFESVehicleDynamicSwitchHMI', { actualValueModeDrivingExperience: 'SPORT_PLUS' });
    ok('petite carte en Sport : rien', b.rien() && b.affichage.motif === 'sport');
    b.bus.dire('FES', 'statusFESVehicleDynamicSwitchHMI', { actualValueModeDrivingExperience: 'COMFORT' });
    b.passer(2000);
    ok('de retour en Comfort : en grand', b.enGrand());
    b.valeurs.sport = false;
    b.passer(250);
    ok('réglage coupé : plus lu', b.bus.dire('FES', 'statusFESVehicleDynamicSwitchHMI', {}) === 0);

    // --- les réglages ---
    b.valeurs.bord = 'm';
    b.valeurs.bande = false;
    b.passer(1000);
    h = b.cr.ecran().hote;
    ok('bord très large, sans bande : redemandé ainsi', h.mask_feather === 160 && h.card_w === undefined && b.enGrand());
    b.valeurs.actif = false;
    b.passer(250);
    ok('coupée : rien, tout de suite', b.rien());
    b.valeurs.actif = true;
    b.valeurs.bande = true;
    b.valeurs.bord = 'normal';
    b.passer(2000);

    // --- le service redémarre ---
    b.cr.coupure();
    b.panneau = '';
    b.vive = false;
    ok('le service d\'affichage s\'arrête : plus rien n\'est gardé', b.rien() && b.cr.layers.size === 0);
    b.passer(2000);
    b.cr.bonjour();
    b.passer(3000);
    ok('il revient : la carte aussi', b.enGrand() && b.cr.nombre() !== '');
    b.finir();
    ok('l\'appli s\'arrête : la connexion est fermée', b.cr.ferme);

    // --- l'outil d'affichage officiel ---
    b = new Banc();
    await b.demarrer();
    b.cr.coupure();
    b.cr.bonjour({ host_mask: undefined });
    b.passer(5000);
    ok('outil d\'affichage officiel, sans découpe : la carte ne couvre jamais les cadrans',
        b.rien() && b.cr.envois.every((m) => m.op !== 'host') && b.affichage.motif === 'outil_officiel');
    b.finir();

    b = new Banc();
    await b.demarrer();
    b.cr.coupure();
    b.cr.bonjour({ text: 0 });
    b.passer(3000);
    ok('textes refusés par l\'écran : la carte en grand, la vitesse annoncée indisponible',
        b.enGrand() && b.cr.nombre() === '' && b.affichage.etat().detail === 'Vitesse indisponible sur cet affichage');
    b.finir();

    b = new Banc();
    fs.writeFileSync(path.join(b.dossier, 'cluster-render.local.conf'), 'panel_slot = 0x202\n');
    await b.demarrer();
    b.passer(3000);
    ok('panneau réglé ailleurs par le propriétaire : rien', b.rien() && b.affichage.motif === 'panneau');
    b.finir();

    b = new Banc();
    b.bus.absents['de.bmw.infrastructure.VehicleCondition'] = true;
    await b.demarrer();
    b.passer(3000);
    ok('une voiture qui ne dit pas l\'état du moteur : la carte vient quand même', b.enGrand());
    b.finir();

    // --- une panne dans l'appli ---
    b = new Banc();
    await b.demarrer();
    b.passer(3000);
    b.cr.host = () => { throw new Error('panne'); };
    b.valeurs.bord = 'large';
    b.passer(2000);
    ok('une erreur qui se répète : l\'appli se retire, sans planter',
        b.cr.ferme && b.affichage.etat().titre === 'Arrêtée après une erreur' && b.journal.filter((l) => l.indexOf('error') === 0).length === 3);
    b.finir();

    b = new Banc();
    await b.demarrer();
    const font = b.cr.font;
    b.cr.font = () => { throw new Error('police'); };
    b.passer(3000);
    ok('la vitesse ne peut pas être dessinée : la carte reste', b.enGrand() && b.cr.nombre() === '' && !b.cr.ferme);
    b.cr.font = font;
    b.finir();

    // --- lectures ---
    ok('état d\'appel : nombres, noms, listes, valeurs vides',
        etatAppel(0) === 0 && etatAppel(2) === 2 && etatAppel(7) === 0 && etatAppel('NO_ACTIVE_CALL') === 0 &&
        etatAppel('CALL_STATE_ACTIVE') === 2 && etatAppel('INCOMING') === 1 && etatAppel('DIALING') === 3 &&
        etatAppel('ON_HOLD') === 4 && etatAppel([{ callState: 0 }, { callState: 4 }, { callState: 2 }]) === 2 &&
        etatAppel([]) === 0 && etatAppel({}) === 0 && etatAppel(undefined) === null && etatAppel('???') === null &&
        etatAppel({ aggregatedCallState: 'NOT_CONNECTED' }) === 0);
    ok('mode de conduite', modeSport({ actualValueModeDrivingExperience: 2 }) === true && modeSport('ECO_PRO') === false &&
        modeSport(255) === null && modeSport(undefined) === null);
    ok('unité de la voiture', uniteDe({ unitOfMeasurementDistance: 1 }) === 'kmh' && uniteDe({ unitOfMeasurementDistance: 'MILES' }) === 'mph' &&
        uniteDe({ distance: 'KM' }) === 'kmh' && uniteDe({ statusUnitOfMeasurementSpeedBC: 'MPH' }) === 'mph' && uniteDe({}) === null &&
        uniteAffichee('auto', null) === 'kmh' && uniteAffichee('auto', 'mph') === 'mph' && uniteAffichee('kmh', 'mph') === 'kmh');
    ok('nombre affiché', texteVitesse(null, 'kmh', 'compteur') === '--' && texteVitesse(NaN, 'kmh') === '--' && texteVitesse(0.4, 'kmh') === '0' &&
        texteVitesse(130, 'kmh', 'compteur') === '135' && texteVitesse(130, 'kmh', 'exacte') === '130' && texteVitesse(100, 'mph', 'exacte') === '62');
    ok('état de l\'outil Waze', !carteVive(null) && carteVive({ state: 'showing', target: 'panel' }) && !carteVive({ state: 'showing', target: 'hud' }) &&
        !carteVive({ state: 'starting', reason: 'waiting for the cluster renderer' }) && !carteVive({ state: 'frozen' }) &&
        carteVive({ state: 'starting', reason: 'under an alert on the cluster' }));
    ok('réglage du panneau : par défaut sans fichier', panneauConforme('/nulle/part'));
    ok('réglages d\'origine', REGLAGES.actif === true && REGLAGES.moteur === true && REGLAGES.sport === false && REGLAGES.vue_bmw === 'bmw');
    bilan('appli');
}

tests().catch((e) => { console.error(e); process.exit(1); });
