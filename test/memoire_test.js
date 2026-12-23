'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/**
 * Des heures de conduite en quelques secondes : l'appli ne garde rien, ni pendant, ni après.
 *
 *   node --expose-gc test/memoire_test.js [heures]
 *
 * Mesuré après ramassage : les données de l'appli et ses images, depuis une appli qui a déjà montré la carte
 * neuf fois. Le code que le moteur JavaScript compile au fil du temps n'est pas compté : il se stabilise seul.
 * Le faux service jette ce qu'il reçoit, comme le vrai quand il l'a dessiné.
 */
const v8 = require('v8');
const { Banc, ok, bilan } = require('./outils');

const HEURES = Number(process.argv[2]) || 3;
const MARGE = 100 * 1024;
const ecart = (n) => (n >= 0 ? '+' : '') + Math.round(n / 1024) + ' Ko';

function memoire() {
    for (let i = 0; i < 4; i++) global.gc();
    const espaces = v8.getHeapSpaceStatistics().filter((s) => /^(new|old|large_object)_space$/.test(s.space_name));
    return espaces.reduce((n, s) => n + s.space_used_size, process.memoryUsage().external);
}

/** Une minute de route : la vitesse change dix fois par seconde. */
function minute(b, n) {
    for (let i = 0; i < 600; i++) {
        b.ms += 100;
        b.vitesse(60 + 55 * Math.sin((n * 600 + i) / 90));
        if (i % 3 === 0) { b.repondre(); b.affichage.tic(); }
    }
}

/** La carte vient cinq secondes, puis part : un appel, le moteur coupé, ou Waze fermé. */
function allerRetour(b, n) {
    b.carte = 'showing';
    b.etat(10);
    b.appel(0);
    b.passer(4000);
    b.vitesse(n % 200);
    b.passer(1000);
    const venue = b.enGrand();
    if (n % 3 === 0) b.appel(2);
    else if (n % 3 === 1) b.etat(5);
    else b.carte = { state: 'idle', target: 'map', reason: '' };
    b.passer(12000);
    b.journal.length = 0;
    return venue && b.cr.layers.size === 0 && b.cr.layerHosts.size === 0 && b.affichage.chiffres === null;
}

async function tests() {
    if (typeof global.gc !== 'function') { console.error('à lancer avec --expose-gc'); process.exit(2); }
    const b = await new Banc().demarrer();
    b.cr.gardeEnvois = false;
    let rendus = 0;
    for (let n = 0; n < 9; n++) if (allerRetour(b, n)) rendus++;
    ok('à chaque départ de la carte, tout est rendu en moins de douze secondes, contact mis', rendus === 9);
    const vide = memoire();

    b.carte = 'showing';
    b.etat(10);
    b.appel(0);
    b.cr.octets = 0;
    b.passer(4000);
    for (let n = 0; n < 5; n++) minute(b, n);
    const affichee = memoire(), couches = b.cr.layers.size, octets = b.cr.octets;
    ok('carte en grand : ' + couches + ' éléments, ' + Math.round(octets / 1024) + ' Ko d\'images envoyés une seule fois ('
        + ecart(affichee - vide) + ' de mémoire)', b.enGrand() && affichee - vide < 1024 * 1024);

    for (let n = 0; n < HEURES * 60; n++) minute(b, n);
    const apres = memoire();
    ok(HEURES + ' h de route : la mémoire ne monte pas (' + ecart(apres - affichee) + ')', apres - affichee < MARGE);
    ok('... toujours les mêmes éléments, aucune image renvoyée',
        b.enGrand() && b.cr.layers.size === couches && b.cr.octets === octets);

    b.carte = { state: 'idle', target: 'map', reason: '' };
    b.passer(5500);
    ok('Waze fermé : plus rien à l\'écran', b.rien());
    b.passer(6000);
    b.journal.length = 0;
    const rendue = memoire();
    ok('... et cinq secondes plus tard tout est rendu, contact mis (' + ecart(rendue - vide) + ')',
        b.cr.layers.size === 0 && b.affichage.chiffres === null && rendue - vide < MARGE);

    rendus = 0;
    for (let n = 0; n < 200; n++) if (allerRetour(b, n)) rendus++;
    const cycles = memoire();
    ok('deux cents allers et retours de la carte : rien ne reste (' + ecart(cycles - vide) + ')', rendus === 200 && cycles - vide < MARGE);
    b.finir();
    bilan('mémoire de l\'appli');
}

tests().catch((e) => { console.error(e); process.exit(1); });
