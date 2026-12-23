'use strict';
// SPDX-License-Identifier: GPL-3.0-only
/** Le dessin du titre et de l'artiste : tout tient dans l'image, l'arabe est lié, rien d'illisible n'est montré. */
const fs = require('fs');
const path = require('path');
const { APPLI, RACINE, ok, bilan } = require('./outils');
const { FORMES, LAM_ALIF } = require(path.join(APPLI, 'ecriture.js'));
const { ZONE, lignes, image } = require(path.join(APPLI, 'titres.js'));

const textes = (titre, artiste) => lignes({ titre, artiste }).map((l) => l.texte);
const opaque = (px, x, y) => px[(y * ZONE.w + x) * 4 + 3];
/** Les colonnes et les lignes où il y a quelque chose : [gauche, droite, haut, bas]. */
function encre(px, seuil) {
    const e = [ZONE.w, -1, ZONE.h, -1];
    for (let y = 0; y < ZONE.h; y++) {
        for (let x = 0; x < ZONE.w; x++) {
            if (opaque(px, x, y) <= (seuil || 0)) continue;
            e[0] = Math.min(e[0], x); e[1] = Math.max(e[1], x); e[2] = Math.min(e[2], y); e[3] = Math.max(e[3], y);
        }
    }
    return e;
}

// --- la place ---
ok('à droite de la zone de la voiture, sur la partie pleine de la carte, loin du rapport engagé',
    ZONE.x >= 1390 && ZONE.x + ZONE.w <= 1700 && ZONE.y >= 280 && ZONE.y + ZONE.h <= 410);

// --- la mise en page ---
let l = lignes({ titre: 'Blinding Lights', artiste: 'The Weeknd' });
ok('titre court : une grande ligne, l\'artiste dessous', l.length === 2 && l[0].texte === 'Blinding Lights' && l[0].police === 'titre36' &&
    l[1].texte === 'The Weeknd' && l[1].police === 'artiste27' && l[1].base > l[0].base);
l = lignes({ titre: 'Someone You Loved', artiste: 'Lewis Capaldi' });
ok('un peu plus long : une ligne, plus petite', l.length === 2 && l[0].police === 'titre30' && l[0].texte === 'Someone You Loved');
l = lignes({ titre: 'Stronger (What Doesn\'t Kill You)', artiste: 'Kelly Clarkson' });
ok('long : deux lignes, coupées entre deux mots, sans rien perdre', l.length === 3 && l[0].police === 'titre30' && l[1].police === 'titre30' &&
    l[0].texte + ' ' + l[1].texte === 'Stronger (What Doesn\'t Kill You)' && l[2].texte === 'Kelly Clarkson');
l = lignes({ titre: 'Un titre vraiment très long qui ne tiendra jamais sur deux petites lignes', artiste: 'X' });
ok('trop long : la deuxième ligne finit par « … »', l.length === 3 && !/…/.test(l[0].texte) && /[^\s,(-]…$/.test(l[1].texte));
ok('coupé entre deux mots quand il en reste assez', l[1].texte === 'long qui ne tiendra…');
l = lignes({ titre: 'Supercalifragilisticexpialidocious', artiste: '' });
ok('un seul mot trop long : coupé', l.length === 1 && /^Supercali.*…$/.test(l[0].texte));
l = lignes({ titre: 'A', artiste: 'Dimitri Vegas, Martin Garrix, Like Mike & Autres' });
ok('artiste trop long : une ligne coupée proprement', l.length === 2 && /[^\s,&(-]…$/.test(l[1].texte));
l = lignes({ titre: 'يا ليلي ويا ليلة ويا حبيبي ويا نور العين يا ساكن خيالي', artiste: 'عمرو دياب' });
ok('titre arabe trop long : coupé aussi, dans le bon sens', l.length === 3 && l[0].droite && l[1].droite && /…$/.test(l[1].texte) && l[2].droite);
l = lignes({ titre: 'سعد لمجرد - LM3ALLEM (Remix)', artiste: 'Saad Lamjarred' });
ok('titre arabe et latin sur deux lignes : une ligne sans arabe se lit de gauche à droite',
    l.length === 3 && l[0].droite && l[0].texte === 'سعد لمجرد -' && !l[1].droite && l[1].texte === 'LM3ALLEM (Remix)');
l = lignes({ titre: 'سعد لمجرد - LM3ALLEM (Exclusive Music Video)', artiste: '' });
ok('... même coupée : « … » à sa droite', !l[1].droite && /^LM3ALLEM.*…$/.test(l[1].texte));

// --- ce qu'on ne sait pas écrire ---
ok('titre chinois : l\'artiste seul', textes('晴天', 'Jay Chou').join('|') === 'Jay Chou');
ok('artiste coréen : le titre seul', textes('Dynamite', '방탄소년단').join('|') === 'Dynamite');
ok('rien de lisible : pas d\'image', image({ titre: '晴天', artiste: '周杰倫' }) === null && image({ titre: '', artiste: '' }) === null &&
    image({ titre: '🔥', artiste: '' }) === null && image({}) === null);

// --- l'image ---
const essais = [['Blinding Lights', 'The Weeknd'], ['Stronger (What Doesn\'t Kill You)', 'Kelly Clarkson'], ['ÀÉÎÕŮ Çedilla Ģ Öşü', 'Ångström Ýž'],
    ['Un titre vraiment très long qui ne tiendra jamais sur deux petites lignes', 'Dimitri Vegas, Martin Garrix, Like Mike & Autres'],
    ['لمعلم', 'سعد لمجرد'], ['أنا بعشقك آه يا إلهي', 'ميادة الحناوي'], ['سعد لمجرد - LM3ALLEM (Exclusive Music Video)', 'Saad Lamjarred'],
    ['يا ليلي ويا ليلة ويا حبيبي ويا نور العين يا ساكن خيالي', 'عمرو دياب'], ['WWWWWWWWWWWWWWWWWWWWWWW WWWWWWWWWWWWWWWWWWWWWWWWWW', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'],
    ['ي', ''], ['Привет, как дела', 'Кино'], ['NRJ', 'HIT MUSIC ONLY'], ['fff ſſſ ⁄⁄⁄', 'jjj ƒƒƒ']];
ok('la taille annoncée, quatre octets par point', essais.every((e) => image({ titre: e[0], artiste: e[1] }).length === ZONE.w * ZONE.h * 4));
ok('rien ne touche le bord de l\'image : aucune lettre coupée', essais.every((e) => {
    const q = encre(image({ titre: e[0], artiste: e[1] }));
    if (!(q[0] >= 1 && q[1] <= ZONE.w - 2 && q[2] >= 1 && q[3] <= ZONE.h - 2)) console.log('   ', e, q);
    return q[0] >= 1 && q[1] <= ZONE.w - 2 && q[2] >= 1 && q[3] <= ZONE.h - 2;
}));
ok('centré', essais.every((e) => { const q = encre(image({ titre: e[0], artiste: e[1] }), 200); return Math.abs(q[0] + q[1] + 1 - ZONE.w) <= 4; }));
const px = image({ titre: 'HHHH', artiste: 'HHHH' });
const couleurs = {};
for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 255) couleurs[[px[i], px[i + 1], px[i + 2]].join()] = true;
ok('titre blanc, artiste gris clair', couleurs['255,255,255'] && couleurs['205,210,220']);
ok('une ombre sombre autour', (() => { for (let i = 0; i < px.length; i += 4) if (px[i] === 0 && px[i + 3] > 200) return true; return false; })());

// les lettres d'un mot arabe se touchent : aucune colonne vide entre sa première et sa dernière lettre
ok('mots arabes liés, sans trou', ['لمعلم', 'بسم', 'نعيمة', 'سعيد', 'حليمة', 'كلنا', 'مشكلتي', 'ڭلبي'].every((mot) => [{ titre: mot }, { artiste: mot }].every((s) => {
    const im = image(s), cols = [];
    for (let x = 0; x < ZONE.w; x++) {
        // le texte seul, sans l'ombre : là où l'image est claire
        let clair = 0;
        for (let i = x * 4; i < im.length; i += ZONE.w * 4) clair = Math.max(clair, im[i] * im[i + 3] / 255);
        if (clair > 150) cols.push(x);
    }
    return cols[cols.length - 1] - cols[0] + 1 === cols.length;
})));

// --- les polices ---
const formes = [];
Object.keys(FORMES).forEach((c) => { for (let i = 0; i < FORMES[c][1]; i++) formes.push(FORMES[c][0] + i); });
Object.keys(LAM_ALIF).forEach((c) => formes.push(LAM_ALIF[c], LAM_ALIF[c] + 1));
const latin = Array.from('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,;:!?\'"()[]&-_/+*#@%€$’“”«»…–àâäçéèêëîïôöùûüÿœæñÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸŒÆÑğışĞİŞăâîșțáíóúćčđšž')
    .map((c) => c.codePointAt(0));
ok('chaque lettre annoncée existe, dans les trois tailles', ['titre36', 'titre30', 'artiste27'].every((nom) => {
    const s = (d) => JSON.parse(fs.readFileSync(path.join(RACINE, 'polices', d, nom + '.json'), 'utf8')).signes;
    const a = s('arabe'), b = s('latin');
    return formes.concat([0x640, 0x60C, 0x61B, 0x61F, 0x660, 0x669, 0x20]).every((c) => a[c]) && latin.every((c) => b[c]);
}));
ok('chaque police dit son nom et ses droits, et a sa licence', [['latin', /^Ubuntu Sans derivative cockpit-leger/, /Canonical/, /UBUNTU FONT LICENCE/],
    ['arabe', /cockpit-leger/, /Noto Project Authors/, /SIL Open Font License/i]].every((d) => ['titre36', 'titre30', 'artiste27'].every((nom) => {
    const p = JSON.parse(fs.readFileSync(path.join(RACINE, 'polices', d[0], nom + '.json'), 'utf8'));
    return d[1].test(p.nom) && d[2].test(p.droits) && d[3].test(fs.readFileSync(path.join(RACINE, 'polices', d[0], 'LICENCE.txt'), 'utf8'));
})));
ok('les images des lettres sont complètes', ['latin', 'arabe'].every((d) => ['titre36', 'titre30', 'artiste27'].every((nom) => {
    const s = JSON.parse(fs.readFileSync(path.join(RACINE, 'polices', d, nom + '.json'), 'utf8')).signes;
    const fin = Math.max.apply(null, Object.keys(s).map((c) => s[c][0] + s[c][1] * s[c][2]));
    return fin === fs.statSync(path.join(RACINE, 'polices', d, nom + '.bin')).size && Object.keys(s).every((c) => s[c][5] === Math.round(s[c][5]));
})));
if (fs.existsSync('/proc/self/fd')) {
    const ouverts = () => fs.readdirSync('/proc/self/fd').length, avant = ouverts();
    for (let i = 0; i < 50; i++) image({ titre: 'لمعلم ' + i, artiste: 'Saad' });
    ok('aucun fichier ne reste ouvert', ouverts() === avant);
}
const t0 = Date.now();
for (let i = 0; i < 40; i++) image({ titre: 'سعد لمجرد - LM3ALLEM (Exclusive Music Video) ' + i, artiste: 'Saad Lamjarred' });
console.log('      un titre : ' + ((Date.now() - t0) / 40).toFixed(1) + ' ms sur cette machine');
bilan('titres');
