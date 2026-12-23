'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/**
 * Des heures de conduite en quelques secondes : l'appli ne garde rien, ni pendant, ni après.
 *
 *   node --expose-gc test/memoire_test.js [heures]
 *
 * Mesuré après ramassage : les données de l'appli et ses images. Le moteur JavaScript garde aussi, dans la même
 * mémoire (surtout celui de la voiture, Node 8), le code qu'il compile et ce qu'il apprend des fonctions : cela
 * monte au début puis s'arrête. Le test donne donc la mémoire à chaque étape, et juge si elle monte encore à la fin.
 * Le faux service jette ce qu'il reçoit, comme le vrai quand il l'a dessiné.
 */
const v8 = require('v8');
const { Banc, ok, bilan } = require('./outils');

const HEURES = Math.max(4, Number(process.argv[2]) || 6);
const TOURS = 600;
const MARGE = 200 * 1024;          // en tout, moteur compris
const ENCORE = 12 * 1024;          // ce qui peut encore bouger sur la dernière moitié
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

    const heures = [affichee];
    for (let h = 0; h < HEURES; h++) {
        for (let n = 0; n < 60; n++) minute(b, h * 60 + n);
        heures.push(memoire());
    }
    console.log('      heure par heure : ' + heures.map((m) => ecart(m - affichee)).join(', '));
    const route = heures[HEURES] - affichee, finRoute = heures[HEURES] - heures[HEURES >> 1];
    ok(HEURES + ' h de route : la mémoire ne monte plus (' + ecart(finRoute) + ' sur la dernière moitié, ' + ecart(route) + ' en tout)',
        finRoute < ENCORE && route < MARGE);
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
    const tours = [rendue];
    for (let n = 0; n < TOURS; n++) {
        if (allerRetour(b, n)) rendus++;
        if ((n + 1) % 100 === 0) tours.push(memoire());
    }
    console.log('      tous les cent allers et retours : ' + tours.map((m) => ecart(m - vide)).join(', '));
    const total = tours[tours.length - 1] - vide, finTours = tours[tours.length - 1] - tours[tours.length >> 1];
    ok(TOURS + ' allers et retours de la carte : rien ne reste (' + ecart(finTours) + ' sur la dernière moitié, ' + ecart(total) + ' en tout)',
        rendus === TOURS && finTours < ENCORE && total < MARGE);
    b.finir();
    bilan('mémoire de l\'appli');
}

tests().catch((e) => { console.error(e); process.exit(1); });
