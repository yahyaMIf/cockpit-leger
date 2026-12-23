'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/**
 * Le catalogue que lit le Store de la voiture (catalog.json, schéma 2) : l'outil d'affichage, puis l'appli.
 *
 *   node outils/catalogue.js <dossier> <étiquette> <propriétaire/dépôt>
 *
 * Le dossier contient les deux paquets et affichage.json, le catalogue écrit par le constructeur officiel pour
 * cluster-render. Le script y ajoute catalog.json et l'icône de l'appli, et refuse un paquet qui ne correspond pas.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..');
const [dossier, etiquette, depot] = process.argv.slice(2);
if (!/^v\d+\.\d+\.\d+$/.test(etiquette || '') || !/^[\w.-]+\/[\w.-]+$/.test(depot || '')) {
    console.error('usage : node outils/catalogue.js <dossier> v1.0.0 <propriétaire/dépôt>');
    process.exit(2);
}
const lire = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function paquet(id, version) {
    const name = id + '@' + version + '.tgz', f = path.join(dossier, name);
    return { name, size: fs.statSync(f).size, sha256: sha256(f),
        url: 'https://github.com/' + depot + '/releases/download/' + etiquette + '/' + encodeURIComponent(name) };
}

const app = lire(path.join(RACINE, 'apps', 'cockpit_leger', 'app.json'));
if ('v' + app.version !== etiquette) throw new Error('l\'appli est en ' + app.version + ', pas en ' + etiquette);

// L'outil garde son titre d'origine : le Store ne laisse une autre source prendre la suite que s'il est identique.
const outil = lire(path.join(dossier, 'affichage.json')).components.filter((c) => c.id === 'cluster-render')[0];
const annonce = outil.artifact.sha256;
outil.artifact = paquet(outil.id, outil.version);
if (outil.artifact.sha256 !== annonce) throw new Error(outil.artifact.name + ' n\'est pas le paquet construit');
if (outil.title !== 'Cluster renderer') throw new Error('titre changé : le Store refuserait de remplacer l\'outil officiel');
outil.author = 'yahyaMIf (d\'après Robert Nisipeanu et Hyperionism)';
outil.highest = outil.version;
outil.texts = { fr: {
    title: 'Rendu du combiné (cockpit-leger)',
    description: 'Version modifiée le 2026-12-23 par yahyaMIf de cluster-render 0.11.0 de robertnisipeanu : dessine les calques ' +
        'de toutes les applis sur le combiné et le HUD, et la carte du téléphone dans la forme des cadrans. Cette forme vient ' +
        'de ID7 Cockpit+ de Hyperionism (国境线), https://github.com/Hyperionism/idrive7-cockpit-plus',
} };

const icone = path.join(RACINE, 'apps', 'cockpit_leger', 'icon.png'), nomIcone = app.id + '.png';
fs.copyFileSync(icone, path.join(dossier, nomIcone));
const appli = {
    id: app.id, kind: 'app', title: app.title,
    description: 'Shows the phone\'s map (Waze, Google Maps, Apple Maps) large inside the dials, with the speed and the song title. ' +
        'Modified and lightened version (2026-12-23, by yahyaMIf) of ID7 Cockpit+ by Hyperionism (国境线), ' + app.originalRepository,
    version: app.version, author: 'yahyaMIf (d\'après Hyperionism)', artifact: paquet(app.id, app.version),
    requires: app.requires, mguHmi: app.mguHmi, uninstallable: true, highest: app.version,
    icon: nomIcone, iconSha256: sha256(icone),
    texts: { fr: { title: app.title, description: app.description + ' ' + app.originalRepository } },
};
[outil, appli].forEach((c) => {
    if (c.title.length > 80 || c.description.length > 1000 || c.texts.fr.description.length > 1000) throw new Error(c.id + ' : texte trop long');
});
if (app.requires['cluster-render'] !== outil.version) throw new Error('l\'appli demande cluster-render ' + app.requires['cluster-render']);

fs.writeFileSync(path.join(dossier, 'catalog.json'), JSON.stringify({ schema: 2, components: [outil, appli] }, null, 2) + '\n');
[outil, appli].forEach((c) => console.log(c.artifact.name, c.artifact.size, 'octets', c.artifact.sha256));
