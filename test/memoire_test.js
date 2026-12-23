'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/**
 * Des heures de conduite en quelques secondes : l'appli ne garde rien, ni pendant, ni après.
 *
 *   node --expose-gc test/memoire_test.js [heures]
 *
 * Mesuré après ramassage. Le moteur JavaScript garde dans la même mémoire le code qu'il compile et ses propres
 * notes : avec celui de la voiture (Node 8) elles montent de quelques dizaines de Ko puis retombent d'un coup. Une
 * mémoire qui bouge ne dit donc pas si l'appli garde quelque chose. Le test compte aussi ses objets un par un, sur
 * deux photos de la mémoire prises à six cents départs de la carte l'une de l'autre : il ne doit pas en rester.
 * Le faux service jette ce qu'il reçoit, comme le vrai quand il l'a dessiné.
 */
const v8 = require('v8');
const inspector = require('inspector');
const path = require('path');
const { Banc, APPLI, ok, bilan } = require('./outils');
const { ZONE } = require(path.join(APPLI, 'titres.js'));

const HEURES = Math.max(4, Number(process.argv[2]) || 6);
const TOURS = 600;
const MARGE = 200 * 1024;          // en tout, moteur compris, pendant la route et une fois la carte partie
const MOTEUR = 400 * 1024;         // les notes du moteur après des centaines de départs (vu : 280 Ko au plus sur neuf mille)
const ENCORE = 12 * 1024;          // ce qui peut encore bouger sur la dernière moitié de la route
// ce que l'appli peut créer : ses objets, ses textes, et la place de ses listes
const SORTES = new Set(['object', 'closure', 'string', 'concatenated string', 'sliced string', 'regexp', 'native', 'symbol']);
const PLACES = new Set(['(object elements)', '(object properties)']);
const TITRE = ZONE.w * ZONE.h * 4;  // l'image d'une chanson
const ecart = (n) => (n >= 0 ? '+' : '') + Math.round(n / 1024) + ' Ko';

function memoire() {
    for (let i = 0; i < 4; i++) global.gc();
    const espaces = v8.getHeapSpaceStatistics().filter((s) => /^(new|old|large_object)_space$/.test(s.space_name));
    return espaces.reduce((n, s) => n + s.space_used_size, process.memoryUsage().external);
}

/** Les objets en mémoire, par sorte et par nom : { nom: [combien, octets] }, sans le code ni les notes du moteur. */
async function photo() {
    const s = new inspector.Session(), morceaux = [];
    s.connect();
    s.on('HeapProfiler.addHeapSnapshotChunk', (m) => morceaux.push(m.params.chunk));
    await new Promise((oui, non) => s.post('HeapProfiler.takeHeapSnapshot', null, (e) => (e ? non(e) : oui())));
    s.disconnect();
    const h = JSON.parse(morceaux.join('')), c = h.snapshot.meta.node_fields, types = h.snapshot.meta.node_types[0];
    const sorte = c.indexOf('type'), nom = c.indexOf('name'), taille = c.indexOf('self_size'), vus = new Map();
    for (let i = 0; i < h.nodes.length; i += c.length) {
        const t = types[h.nodes[i + sorte]], n = h.strings[h.nodes[i + nom]];
        if (!SORTES.has(t) && !(t === 'array' && PLACES.has(n))) continue;
        const cle = t + ' ' + (t.indexOf('string') >= 0 ? '' : n), v = vus.get(cle) || [0, 0];
        vus.set(cle, [v[0] + 1, v[1] + h.nodes[i + taille]]);
    }
    return JSON.stringify(Array.from(vus));      // en texte : une photo ne compte que pour une dans la suivante
}

/** Ce qu'il y a de plus dans `apres` que dans `avant` : le total, et le détail de ce qui a grandi. */
function deplus(avant, apres) {
    const a = new Map(JSON.parse(avant)), z = new Map(JSON.parse(apres)), r = { objets: 0, octets: 0, detail: [] };
    new Set(Array.from(a.keys()).concat(Array.from(z.keys()))).forEach((k) => {
        const x = a.get(k) || [0, 0], y = z.get(k) || [0, 0];
        r.objets += y[0] - x[0];
        r.octets += y[1] - x[1];
        if (y[0] > x[0] || y[1] > x[1]) r.detail.push(k.trim() + ' : ' + (y[0] - x[0]) + ' (' + (y[1] - x[1]) + ' octets)');
    });
    return r;
}

/** Une autre chanson, courte, longue ou en arabe. */
function chanson(b, n) {
    const titre = ['Titre ' + n, 'Un titre bien plus long que les autres, le numéro ' + n, 'لمعلم ' + n][n % 3];
    b.joue(titre, ['The Weeknd', 'سعد لمجرد', ''][n % 5 % 3]);
}

/** Une minute de route : la vitesse change dix fois par seconde, la chanson toutes les trois minutes. */
function minute(b, n) {
    if (n % 3 === 0) chanson(b, n / 3);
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
    chanson(b, n);
    b.passer(4000);
    b.vitesse(n % 200);
    b.passer(1000);
    const venue = b.enGrand() && b.cr.titre() !== null;
    if (n % 3 === 0) b.appel(2);
    else if (n % 3 === 1) b.etat(5);
    else b.carte = { state: 'idle', target: 'map', reason: '' };
    b.passer(12000);
    b.journal.length = 0;
    return venue && b.cr.layers.size === 0 && b.cr.layerHosts.size === 0 && b.affichage.chiffres === null && !b.affichage.titre.ref;
}

async function tests() {
    if (typeof global.gc !== 'function') { console.error('à lancer avec --expose-gc'); process.exit(2); }
    const b = await new Banc().demarrer();
    b.cr.gardeEnvois = false;
    let rendus = 0;
    await photo();                                // la première charge ce qu'il faut pour les suivantes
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
    const envoye = b.cr.octets - octets, chansons = HEURES * 20;
    ok('... toujours les mêmes éléments ; ' + chansons + ' chansons, une image de ' + Math.round(TITRE / 1024) + ' Ko chacune, et rien d\'autre',
        b.enGrand() && b.cr.titre() !== null && b.cr.layers.size === couches && envoye === chansons * TITRE);

    b.carte = { state: 'idle', target: 'map', reason: '' };
    b.passer(5500);
    ok('Waze fermé : plus rien à l\'écran', b.rien());
    b.passer(6000);
    b.journal.length = 0;
    const rendue = memoire();
    ok('... et cinq secondes plus tard tout est rendu, contact mis (' + ecart(rendue - vide) + ')',
        b.cr.layers.size === 0 && b.affichage.chiffres === null && rendue - vide < MARGE);

    rendus = 0;
    const avant = await photo();
    const tours = [memoire()];
    for (let n = 0; n < TOURS; n++) {
        if (allerRetour(b, n)) rendus++;
        if ((n + 1) % 100 === 0) tours.push(memoire());
    }
    console.log('      tous les cent allers et retours : ' + tours.map((m) => ecart(m - vide)).join(', '));
    const reste = deplus(avant, await photo());
    // la photo d'avant est elle-même un texte de plus dans celle d'après
    reste.objets -= 1;
    reste.octets -= avant.length;
    reste.detail.forEach((l) => console.log('      de plus : ' + l));
    ok(TOURS + ' allers et retours de la carte : tout est rendu à chaque fois, aucun objet de l\'appli ne reste ('
        + reste.objets + ' de plus, ' + reste.octets + ' octets)',
        rendus === TOURS && reste.objets < TOURS / 20 && reste.octets < 4096);
    const total = Math.max.apply(null, tours) - vide;
    ok('... et la mémoire du moteur reste bornée (au plus ' + ecart(total) + ')', total < MOTEUR);
    b.finir();
    bilan('mémoire de l\'appli');
}

tests().catch((e) => { console.error(e); process.exit(1); });
