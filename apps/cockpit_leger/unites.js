'use strict';
// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Hyperionism (国境线) : ID7 Cockpit+, https://github.com/Hyperionism/idrive7-cockpit-plus
// Modifié le 2026-12-23 par yahyaMIf pour cockpit-leger : tiré de units.js (v0.10.3), réduit à la
// vitesse ; sans réponse de la voiture, l'unité est le km/h (et non le mph).
/**
 * unites.js : l'unité de vitesse de la voiture et le nombre affiché.
 * Node 8.16 (ES2017), sans dépendance.
 */

const MI_PAR_KM = 0.6213711922;

function premier(obj, noms) {
    for (const n of noms) if (obj[n] !== undefined && obj[n] !== null) return String(obj[n]).trim().toUpperCase();
    return '';
}

/** Une réponse de la voiture (réglage des unités) : 'kmh', 'mph', ou null si elle ne le dit pas. */
function uniteDe(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const d = premier(obj, ['unitOfMeasurementDistance', 'distance', 'statusUnitOfMeasurementDistance', 'distanceUnit']);
    if (d === '1' || /^KM$|KILOMET|KM_?H|KM\/H/.test(d)) return 'kmh';
    if (d === '2' || /^MI$|MILE|MPH/.test(d)) return 'mph';
    const v = premier(obj, ['statusUnitOfMeasurementSpeedBC', 'statusUnitOfMeasurementSpeed', 'speedUnit']);
    if (/KM_?H|KM\/H|KPH/.test(v)) return 'kmh';
    if (/MPH|MI_?H/.test(v)) return 'mph';
    return null;
}

/** L'unité à afficher : le réglage de l'appli, sinon celle de la voiture, sinon le km/h. */
function uniteAffichee(reglage, voiture) {
    if (reglage === 'kmh' || reglage === 'mph') return reglage;
    return voiture === 'mph' ? 'mph' : 'kmh';
}

/**
 * Le nombre affiché. 'compteur' : proche du compteur BMW, qui montre un peu plus que la vitesse
 * réelle (approximation de Cockpit+) ; 'exacte' : la vitesse mesurée par la voiture.
 */
function texteVitesse(kmh, unite, mode) {
    if (typeof kmh !== 'number' || !isFinite(kmh)) return '--';
    if (kmh < 0.8) return '0';
    const v = mode === 'exacte' ? kmh : kmh * 1.025 + 1.5;
    return String(Math.min(999, Math.round(unite === 'mph' ? v * MI_PAR_KM : v)));
}

const nomUnite = (unite) => (unite === 'mph' ? 'mph' : 'km/h');

module.exports = { uniteDe, uniteAffichee, texteVitesse, nomUnite };
