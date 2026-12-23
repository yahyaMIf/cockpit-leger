'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/** L'écriture des titres : nettoyage, lettres arabes liées, ordre des textes qui mélangent les deux sens. */
const path = require('path');
const { APPLI, ok, bilan } = require('./outils');
const { lisible, versDroite, ordonner } = require(path.join(APPLI, 'ecriture.js'));

// les signes d'une police latine ordinaire, et la ponctuation et les chiffres de l'arabe
const connu = (c) => (c >= 0x20 && c < 0x7F) || (c > 0xA0 && c < 0x180 && c !== 0xAD) || (c >= 0x410 && c < 0x450) ||
    c === 0x2019 || c === 0x2026 || c === 0x60C || c === 0x61F || (c >= 0x660 && c < 0x66A);
const net = (t) => lisible(t, connu);

/** Ce qui s'écrit de gauche à droite : le texte latin tel quel, les formes arabes en hexadécimal. */
const vu = (t) => ordonner(t, versDroite(t)).map((c) => (c >= 0xFB50 ? '<' + c.toString(16).toUpperCase() + '>' : String.fromCodePoint(c))).join('');
const f = (codes) => codes.split(' ').map((c) => '<' + c + '>').join('');

// --- nettoyage ---
ok('espaces en trop, espace insécable, tabulation', net('  Blinding \t Lights\u00a0') === 'Blinding Lights');
ok('accents en deux morceaux recollés', net('Cafe\u0301 Noe\u0308l') === 'Café Noël');
ok('émojis retirés, le reste gardé', net('Song 🔥🔥 (Live) ❤️') === 'Song (Live)' && net('👨‍👩‍👧 Famille') === 'Famille');
ok('rien que des émojis : vide', net('❤️🔥') === '');
ok('lettres fantaisie et pleine chasse ramenées aux ordinaires', net('𝓛𝓸𝓿𝓮 ＡＢＣ Ⅳ') === 'Love ABC IV');
ok('un accent que la police n\'a pas : la lettre sans lui', net('Ắn ṣad') === 'An sad');
ok('marques invisibles de sens et de liaison retirées', net('\u200fسلام\u200e\u202a\ufeff') === 'سلام');
ok('voyelles arabes retirées', net('مُعَلِّم') === 'معلم');
ok('formes arabes toutes faites ramenées aux lettres', net('\uFEFB \uFE91') === 'لا ب');
ok('les deux codes du gaf marocain donnent la même lettre', net('\u0763') === '\u06AD' && net('\u06AD') === '\u06AD');
ok('une écriture que la police n\'a pas : pas de ligne, jamais de « ? »',
    net('晴天') === null && net('사랑해') === null && net('שלום') === null && net('Love 愛') === null);
ok('surrogat seul, caractère interdit : retirés', net('A\ud83dB\uffff') === 'AB');
ok('valeur absente', net('') === '' && net(undefined) === '' && net(null) === '' && net(5) === '5' && net({}) === '');

// --- lettres liées ---
ok('لمعلم', vu('لمعلم') === f('FEE2 FEE0 FECC FEE4 FEDF'));
ok('بسم', vu('بسم') === f('FEE2 FEB4 FE91'));
ok('دار : aucune lettre liée', vu('دار') === f('FEAD FE8D FEA9'));
ok('الله', vu('الله') === f('FEEA FEE0 FEDF FE8D'));
ok('شيء : rien ne se lie au hamza', vu('شيء') === f('FE80 FEF2 FEB7'));
ok('lam-alif : un seul signe, seul ou lié', vu('لا') === f('FEFB') && vu('سلام') === f('FEE1 FEFC FEB3') &&
    vu('لأ') === f('FEF7') && vu('لإ') === f('FEF9') && vu('لآ') === f('FEF5') && vu('بلا') === f('FEFC FE91'));
ok('ڭ', vu('ڭ') === f('FBD3'));
ok('trait d\'allongement', vu('بـ') === '\u0640' + f('FE91'));

// --- ordre ---
ok('latin seul : inchangé', vu('Blinding Lights (feat. X) 100%') === 'Blinding Lights (feat. X) 100%');
ok('arabe puis latin entre parenthèses', vu('لمعلم (Official Video)') === '(Official Video) ' + f('FEE2 FEE0 FECC FEE4 FEDF'));
ok('arabe, puis un titre latin et ses parenthèses',
    vu('سعد - LM3ALLEM (Official Video)') === 'LM3ALLEM (Official Video) - ' + f('FEAA FECC FEB3'));
ok('latin puis arabe', vu('Saad - لمعلم') === 'Saad - ' + f('FEE2 FEE0 FECC FEE4 FEDF'));
ok('latin puis arabe entre parenthèses', vu('Saad (لا) Remix') === 'Saad (' + f('FEFB') + ') Remix');
ok('nombres dans l\'arabe : lus de gauche à droite', vu('لا 2024') === '2024 ' + f('FEFB') && vu('لا 2.0 (Remix)') === '(Remix) 2.0 ' + f('FEFB') &&
    vu('لا ٢٠٢٤') === '٢٠٢٤ ' + f('FEFB'));
ok('nombre après du latin, avant l\'arabe', vu('Top 50 لا') === 'Top 50 ' + f('FEFB'));
ok('nombres séparés, avant l\'arabe', vu('1 2 3 لا') === f('FEFB') + ' 3 2 1');
ok('esperluette entre deux noms', vu('لا & Ahmed') === 'Ahmed & ' + f('FEFB'));
ok('guillemets et crochets retournés', vu('«لا»') === '«' + f('FEFB') + '»' && vu('[لا]') === '[' + f('FEFB') + ']');
ok('points de suspension : à gauche d\'un titre arabe, à droite d\'un titre latin', vu('لا لا…') === '…' + f('FEFB') + ' ' + f('FEFB') &&
    vu('Saad لا…') === 'Saad ' + f('FEFB') + '…');
ok('sens : la première lettre décide', versDroite('(1) لا A') && !versDroite('(1) A لا') && !versDroite('123') && !versDroite(''));
ok('vide', ordonner('', false).length === 0);
bilan('écriture');
