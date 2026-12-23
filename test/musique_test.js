'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/** Quelle chanson montrer : d'après ce que de vraies voitures envoient (bimmer-lab/apps, Cluster-threeads, meridian-cluster). */
const path = require('path');
const { APPLI, ok, bilan } = require('./outils');
const { choisir, Musique } = require(path.join(APPLI, 'musique.js'));

const dit = (menu, lecteur, tel) => { const s = choisir(menu, lecteur, tel); return s ? s.titre + ' / ' + s.artiste : null; };
const lignes = (a, ta, b, tb, ui) => ({ sink: 'FRONT', uiType: ui === undefined ? 'TWO_LINES' : ui, firstLineText: a, firstLineType: ta, secondLineText: b, secondLineType: tb });
const menu = (a, b, c) => ({ firstLineText: a, secondLineText: b, thirdLineText: c });

// --- la musique ---
ok('titre puis artiste, en noms ou en nombres', dit(null, lignes('Blinding Lights', 'TITLE', 'The Weeknd', 'ARTIST')) === 'Blinding Lights / The Weeknd' &&
    dit(null, lignes('Blinding Lights', 3, 'The Weeknd', 1, 1)) === 'Blinding Lights / The Weeknd');
ok('artiste puis titre : remis dans l\'ordre', dit(null, lignes('The Weeknd', 'ARTIST', 'Blinding Lights', 'TITLE')) === 'Blinding Lights / The Weeknd');
ok('lignes sans type : la première est le titre', dit(null, lignes('Dorul', 'UNDEFINED', 'Mihail', 0)) === 'Dorul / Mihail' &&
    dit(null, { uiType: 'TWO_LINES', firstLineText: 'Dorul', secondLineText: 'Mihail' }) === 'Dorul / Mihail');
ok('titre et album : l\'album n\'est pas pris pour l\'artiste', dit(null, lignes('One More Time', 'TITLE', 'Discovery', 'ALBUM')) === 'One More Time / ');
ok('... et le téléphone donne l\'artiste, si c\'est la même chanson',
    dit(null, lignes('One More Time', 'TITLE', 'Discovery', 'ALBUM'), { titre: 'One more time', artiste: 'Daft Punk' }) === 'One More Time / Daft Punk' &&
    dit(null, lignes('One More Time', 'TITLE', 'Discovery', 'ALBUM'), { titre: 'Autre', artiste: 'Quelqu\'un' }) === 'One More Time / ');
ok('... ou le menu, qui l\'écrit devant le titre ou dessous', dit(menu('Daft Punk - One More Time', 'Daft Punk'), lignes('One More Time', 'TITLE', 'Discovery', 'ALBUM')) === 'One More Time / Daft Punk' &&
    dit(menu('One More Time', 'Daft Punk'), lignes('One More Time', 'TITLE', 'Discovery', 'ALBUM')) === 'One More Time / Daft Punk' &&
    dit(menu('One More Time', 'Discovery'), lignes('One More Time', 'TITLE', 'Discovery', 'ALBUM')) === 'One More Time / ');
ok('ni titre ni album utile : le titre du téléphone', dit(null, lignes('The Weeknd', 'ARTIST', 'After Hours', 'ALBUM'), { titre: 'Blinding Lights', artiste: 'The Weeknd', album: 'After Hours' }) === 'Blinding Lights / The Weeknd');
ok('... mais pas celui d\'une autre source', dit(null, lignes('Daft Punk', 'ARTIST', 'Discovery', 'ALBUM'), { titre: 'Blinding Lights', artiste: 'The Weeknd' }) === 'Daft Punk / ');
ok('... sinon celui du menu, « artiste - titre »', dit(menu('Mihail - Dorul', 'Mihail'), lignes('Mihail', 'ARTIST', 'Album', 'ALBUM')) === 'Dorul / Mihail');
ok('... ou « titre » puis l\'artiste', dit(menu('Dorul', 'Mihail'), lignes('Mihail', 'ARTIST', 'Album', 'ALBUM')) === 'Dorul / Mihail');
ok('rien que l\'artiste : lui seul, jamais l\'album à sa place', dit(null, lignes('Daft Punk', 'ARTIST', 'Discovery', 'ALBUM')) === 'Daft Punk / ');
ok('l\'autoradio ne remplit que son menu : « artiste - titre », ou titre puis artiste', dit(menu('Mihail - Dorul', 'Mihail'), { uiType: 'TWO_LINES' }) === 'Dorul / Mihail' &&
    dit(menu('Dorul', 'Mihail'), { uiType: 1 }) === 'Dorul / Mihail' && dit(menu('S18 E11 | Las Fierbinti', ''), { uiType: 1 }) === 'S18 E11 | Las Fierbinti / ');
ok('le même texte deux fois : une seule ligne', dit(null, lignes('Podcast', 'TITLE', 'podcast', 'ARTIST')) === 'Podcast / ');
ok('mentions de qualité et espaces retirés', dit(null, lignes(' Song \n', 'TITLE', 'Artist • Dolby Atmos', 'ARTIST')) === 'Song / Artist' &&
    dit(null, lignes('Song', 'TITLE', 'Artist • Hi-Res Lossless', 'ARTIST')) === 'Song / Artist');
ok('un tiret dans un vrai titre reste', dit(null, lignes('Anti-Hero - Acoustic', 'TITLE', 'Taylor Swift', 'ARTIST')) === 'Anti-Hero - Acoustic / Taylor Swift');

// --- rien ne joue ---
ok('aucune source : rien, quel que soit le texte de l\'autoradio', dit(menu('Media/Radio', 'Niciun dispozitiv'), lignes('Aucun appareil', 0, '', 0, 'UNDEFINED')) === null &&
    dit(menu('Médias', 'Aucun appareil'), lignes('', 0, '', 0, 0)) === null && dit(null, null) === null && dit(undefined, {}) === null);
ok('... sauf si le téléphone dit qu\'il joue', dit(null, lignes('', 0, '', 0, 'UNDEFINED'), { titre: 'A', artiste: 'B', joue: true }) === 'A / B' &&
    dit(null, lignes('', 0, '', 0, 'UNDEFINED'), { titre: 'A', artiste: 'B', joue: false }) === null &&
    dit(null, lignes('', 0, '', 0, 'UNDEFINED'), { titre: 'A', artiste: 'B', joue: null }) === null);
ok('l\'autoradio muet, le téléphone joue : le téléphone', dit(null, null, { titre: 'A', artiste: 'B', joue: true }) === 'A / B');

// --- la radio ---
const radio = (a, b, c) => dit(menu(a, b, c), { uiType: 'THREE_ROWS_TEXT' });
ok('station et texte', radio('90.8 MHz', 'MAGIC FM BUCUREST', 'Hit-uri') === 'MAGIC FM BUCUREST / Hit-uri');
ok('la fréquence n\'est jamais prise pour le nom', radio('94.8 MHz', '94.8 MHz', 'GUERILLA') === 'GUERILLA / 94.8 MHz');
ok('sans nom : la fréquence', radio('94,8 MHz', '', '') === '94,8 MHz / ');
ok('en nombre, et sans lignes de menu', dit(null, { uiType: 2, firstLineText: 'FM 91.7', secondLineText: 'Radio Mars', threeRowText: 'Sport' }) === 'Radio Mars / Sport');
ok('une chanson « 1979 » n\'est pas une fréquence', dit(menu('1979', 'The Smashing Pumpkins'), lignes('1979', 'TITLE', 'The Smashing Pumpkins', 'ARTIST')) === '1979 / The Smashing Pumpkins');
ok('valeurs absurdes : rien, sans erreur', [null, 5, 'x', [], [null], true, { firstLineText: {}, secondLineText: [] }, { uiType: {}, firstLineType: {} }]
    .every((v) => { choisir(v, v, v); return dit(v, null, null) === null; }));

// --- dans le temps ---
let ms = 0;
const m = new Musique(() => ms);
const vue = () => { const s = m.actuelle(ms); return s ? s.titre + ' / ' + s.artiste : null; };
m.lecteur(lignes('Un', 'TITLE', 'A', 'ARTIST'));
ms = 200;
ok('une nouvelle chanson attend un instant', vue() === null);
ms = 350;
ok('... puis vient', vue() === 'Un / A');
m.lecteur(lignes('Deux', 'TITLE', 'A', 'ARTIST'));
ms = 450;
m.lecteur(lignes('Deux', 'TITLE', 'B', 'ARTIST'));
ms = 600;
ok('titre et artiste arrivés en deux fois : jamais « Deux / A »', vue() === 'Un / A');
ms = 800;
ok('... changent ensemble', vue() === 'Deux / B');
m.lecteur(lignes('', 0, '', 0, 'UNDEFINED'));
ms = 1300;
ok('un trou entre deux chansons : l\'ancienne reste', vue() === 'Deux / B');
m.lecteur(lignes('Trois', 'TITLE', 'C', 'ARTIST'));
ms = 1700;
ok('... jusqu\'à la suivante', vue() === 'Trois / C');
m.lecteur(lignes('', 0, '', 0, 'UNDEFINED'));
ms = 2500;
ok('la musique s\'arrête : plus rien', vue() === null);
m.lecteur(lignes('Quatre', 'TITLE', 'D', 'ARTIST'));
ms = 3000;
m.lecteur({ sink: 'FOND_LEFT', uiType: 'TWO_LINES', firstLineText: 'Arrière', firstLineType: 'TITLE' });
m.menu({ sink: 1, firstLineText: 'Arrière' });
ms = 3500;
ok('l\'écran des places arrière ne compte pas', vue() === 'Quatre / D');
m.perdre('autoradio');
m.perdre('autoradio');
ms = 4500;
ok('l\'autoradio ne répond plus : plus rien', vue() === null);
m.infosTelephone([{ key: 3, value: { stringValue: 'Cinq' } }, { key: 5, value: 'E' }, { key: 18, value: { byteBufferValue: [1, 2] } }, null, { key: 7 }]);
m.etatTelephone({ playerState: 1 });
ms = 5000;
ok('le téléphone : liste de clés en nombres', vue() === 'Cinq / E');
m.infosTelephone({ metadata: [{ key: 'TITLE', value: 'Six' }, { key: 'ALBUM_ARTIST', value: { stringValue: 'F' } }] });
ms = 5500;
ok('... ou en noms', vue() === 'Six / F');
m.etatTelephone('PAUSED');
ms = 6500;
ok('... en pause, seul à parler : plus rien', vue() === null);
m.etatTelephone('PLAYING');
ms = 7000;
m.perdre('telephone');
ms = 8000;
ok('... débranché : plus rien', vue() === null);

// --- le téléphone n'est interrogé que si l'autoradio ne dit pas tout : son lecteur peut envoyer la pochette avec le titre ---
const neuf = () => { ms = 0; return new Musique(() => ms); };
const demande = (x, t) => { ms = t; return x.besoinTelephone(ms); };
let n = neuf();
n.lecteur(lignes('Un', 'TITLE', 'A', 'ARTIST'));
ok('titre et artiste donnés par l\'autoradio : rien demandé au téléphone', !demande(n, 1000) && !demande(n, 60000));
n.lecteur(lignes('', 0, '', 0, 'UNDEFINED'));
ok('... même quand la musique s\'arrête ensuite', !demande(n, 120000));
n.menu(menu('90.8 MHz', 'MAGIC FM'));
n.lecteur({ uiType: 'THREE_ROWS_TEXT' });
ok('... ni pour la radio', !demande(n, 180000));
n = neuf();
ok('rien n\'a encore joué : demandé, après un instant', !demande(n, 1000) && demande(n, 5000));
n.lecteur(lignes('Un', 'TITLE', 'A', 'ARTIST'));
ok('... et rendu dès que l\'autoradio dit tout', !demande(n, 6000) && !demande(n, 60000));
n.lecteur(lignes('A', 'ARTIST', 'Album', 'ALBUM'));
ok('le titre manque : demandé, après un instant', !demande(n, 60500) && demande(n, 65000));
n.lecteur(lignes('Deux', 'TITLE', 'A', 'ARTIST'));
ok('... et gardé ensuite : pas de va-et-vient à chaque chanson', demande(n, 70000) && demande(n, 200000));
n = neuf();
n.lecteur(lignes('Un', 'TITLE', 'Album', 'ALBUM'));
ok('l\'artiste manque : demandé aussi', demande(n, 5000));
bilan('musique');
