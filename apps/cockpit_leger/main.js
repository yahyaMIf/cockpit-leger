'use strict';
// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Hyperionism (国境线) : ID7 Cockpit+, https://github.com/Hyperionism/idrive7-cockpit-plus
// Modifié le 2026-12-23 par yahyaMIf pour cockpit-leger : tiré de main.js (v0.10.3), réduit à deux écrans.
/**
 * Cockpit léger : la carte du téléphone en grand dans les cadrans d'un compteur iDrive 7, la vitesse et la musique.
 *
 *   signaux.js   ce que l'appli lit de la voiture
 *   musique.js   quel texte est le titre, lequel est l'artiste
 *   rendu.js     quand la carte va dans les cadrans, et ce que l'appli dessine
 *   chiffres.js  le dessin de la vitesse ; titres.js et ecriture.js, celui du titre (accents, arabe)
 *   main.js      le minuteur, les réglages et l'écran « À propos »
 *
 * Node 8.16 (ES2017).
 */
const mgu = require('./kit/mgu');
const { Voiture } = require('./signaux');
const { Affichage } = require('./rendu');

const TIC_MS = 250;
const ECRAN_MS = 1000;

function creer(bg) {
    const { app, log, settings, signals, spec } = bg;
    const echelle = spec && spec.config && spec.config.scaling && spec.config.scaling.speed;
    const voiture = new Voiture({ signals, log, echelle });
    const affichage = new Affichage({ log, reglages: settings, voiture });
    voiture.surChange = () => affichage.tic();
    voiture.surVitesse = () => affichage.vitesse();
    settings.onChange(() => affichage.tic());
    voiture.demarrer();
    affichage.demarrer();
    const minuteur = setInterval(() => affichage.tic(), TIC_MS);
    app.on('shutdown', () => {
        clearInterval(minuteur);
        affichage.arreter();
        voiture.arreter();
    });
    return { voiture, affichage };
}

/** Mentions légales de la voiture : l'auteur d'origine, la modification, la licence et le code source. */
function mentions(version) {
    return [
        ['MENTION_1', 'Cockpit léger ' + version, 'Version modifiée de ID7 Cockpit+, le 2026-12-23, par yahyaMIf'],
        ['MENTION_2', 'ID7 Cockpit+ : Copyright (C) 2026 Hyperionism (国境线)', 'https://github.com/Hyperionism/idrive7-cockpit-plus'],
        ['MENTION_3', 'Choix du titre, Meridian : Copyright (C) 2026 Drake1804', 'https://github.com/Drake1804/meridian-cluster'],
        ['MENTION_4', 'Licence GPL-3.0, sans aucune garantie', 'Code source : https://github.com/yahyaMIf/cockpit-leger'],
        ['MENTION_5', 'Textes complets : LICENSE et NOTICE', 'Dans le paquet et dans le dépôt ci-dessus'],
    ];
}

mgu.run({
    async background(bg) { return creer(bg); },

    async start(ctx) {
        const { ui, log, spec, background } = ctx;
        if (!background) return;
        const { affichage } = background;
        let montre = ui.isVisible('ACCUEIL'), dernier = '';
        const ecrire = () => {
            if (!montre) return;
            const e = affichage.etat(), v = affichage.etatVirage(), m = affichage.etatMusique(), cle = [e.titre, e.detail, v, m].join('|');
            if (cle === dernier) return;
            dernier = cle;
            ui.cells('ETAT', 0, { Text1stRow: e.titre, Text2ndRow: e.detail });
            ui.cells('ETAT_VIRAGE', 0, { Text1stRow: 'Bande du virage', Text2ndRow: v });
            ui.cells('ETAT_MUSIQUE', 0, { Text1stRow: 'Musique', Text2ndRow: m });
        };
        const sur = (fn) => { try { fn(); } catch (e) { log.warn('écran : ' + (e && e.message || e)); } };
        mentions(spec.version).forEach((m) => ui.cells(m[0], 0, { Text1stRow: m[1], Text2ndRow: m[2] }));
        ui.onClick('BTN_APROPOS', () => ui.open('APROPOS'));
        ui.onVisible((nom, oui) => {
            if (nom !== 'ACCUEIL') return;
            montre = oui;
            dernier = '';
            sur(ecrire);
        });
        setInterval(() => sur(ecrire), ECRAN_MS);
        sur(ecrire);
    },
});

module.exports = { creer, mentions };
