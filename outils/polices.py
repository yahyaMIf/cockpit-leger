#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Dessine une fois pour toutes les lettres des titres de musique (polices/).

    python3 outils/polices.py <polices d'origine> <sortie>      # Pillow et fontTools, sur GitHub (polices.yml)

L'autoradio ne sait pas dessiner une police pour une appli : chaque signe est donc une petite image, un octet par
point. Pour chaque taille, <nom>.bin met les images bout à bout et <nom>.json dit où est chacune :

    { "nom": ..., "droits": ..., "taille": 36, "signes": { "<code>": [place, largeur, hauteur, ox, oy, avance] } }

ox, oy : du crayon au coin haut gauche de l'image, sur la ligne de base. Une police par dossier, avec sa licence ; le
nom est celui que demande la licence Ubuntu pour une version modifiée, les droits sont ceux écrits dans la police.
Les lettres arabes sont rangées sous le code de leur forme (seule, finale, initiale, médiane).
D'après kit/tools/bake_fonts.py (cauliflowermossgrape, MIT).
"""
import json, os, shutil, sys

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont


def plage(a, b):
    return list(range(a, b + 1))


LATIN = (plage(0x20, 0x7E) + plage(0xA1, 0xAC) + plage(0xAE, 0x17F) +
         [0x18F, 0x192, 0x1A0, 0x1A1, 0x1AF, 0x1B0, 0x1E6, 0x1E7, 0x218, 0x219, 0x21A, 0x21B, 0x259, 0x1E9E] +
         plage(0x1EA0, 0x1EF9) +
         plage(0x386, 0x3CE) + plage(0x400, 0x45F) +
         [0x490, 0x491, 0x492, 0x493, 0x49A, 0x49B, 0x4A2, 0x4A3, 0x4AE, 0x4AF, 0x4B0, 0x4B1, 0x4BA, 0x4BB, 0x4D8,
          0x4D9, 0x4E8, 0x4E9] +
         [0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2020, 0x2022, 0x2026, 0x2030, 0x2039,
          0x203A, 0x2044, 0x20AC, 0x2116, 0x2122, 0x2212, 0x221E, 0x266A, 0x266B])

ARABE = ([0x20, 0x60C, 0x61B, 0x61F, 0x640] + plage(0x660, 0x66C) + [0x6D4] + plage(0x6F0, 0x6F9) +
         plage(0xFE80, 0xFEFC) +
         [c for a, n in ((0xFB50, 2), (0xFB56, 4), (0xFB66, 4), (0xFB6A, 4), (0xFB7A, 4), (0xFB88, 2), (0xFB8A, 2),
                         (0xFB8C, 2), (0xFB8E, 4), (0xFB92, 4), (0xFB9E, 2), (0xFBA6, 4), (0xFBAA, 4), (0xFBAE, 2),
                         (0xFBD3, 4), (0xFBFC, 4)) for c in range(a, a + n)])

# dossier : fichier d'origine, sa licence, nom de la version modifiée, ses signes, { nom : (taille, largeur, graisse) }
POLICES = {
    'latin': ('UbuntuSans.ttf', 'UbuntuSans-LICENCE.txt', 'Ubuntu Sans derivative cockpit-leger', LATIN,
              {'titre36': (36, 85, 700), 'titre30': (30, 85, 700), 'artiste27': (27, 85, 500)}),
    'arabe': ('NotoSansArabic.ttf', 'NotoSansArabic-OFL.txt', 'Noto Sans Arabic, version cockpit-leger', ARABE,
              {'titre36': (36, 90, 700), 'titre30': (30, 90, 700), 'artiste27': (27, 90, 500)}),
}


def dessiner(chemin, codes, taille, largeur, graisse):
    axes = [a.axisTag for a in TTFont(chemin)['fvar'].axes]
    # BASIC : le signe demandé, sans que la bibliothèque change sa forme
    police = ImageFont.truetype(chemin, taille, layout_engine=ImageFont.Layout.BASIC)
    police.set_variation_by_axes([{'wdth': largeur, 'wght': graisse}[a] for a in axes])
    signes, images = {}, bytearray()
    for code in codes:
        ch = chr(code)
        g, h, d, b = police.getbbox(ch, anchor='ls')
        w, ht = max(0, d - g), max(0, b - h)
        im = Image.new('L', (max(1, w), max(1, ht)), 0)
        if w and ht:
            ImageDraw.Draw(im).text((-g, -h), ch, font=police, fill=255, anchor='ls')
        boite = im.getbbox()
        if boite:       # sans les bords vides
            im = im.crop(boite)
            signes[str(code)] = [len(images), im.width, im.height, g + boite[0], h + boite[1],
                                 round(police.getlength(ch))]
            images += im.tobytes()
        else:
            signes[str(code)] = [0, 0, 0, 0, 0, round(police.getlength(ch))]
    return signes, bytes(images)


def main():
    origine, sortie = sys.argv[1:3]
    for dossier, (fichier, licence, titre, codes, tailles) in POLICES.items():
        chemin = os.path.join(origine, fichier)
        connus, droits = TTFont(chemin).getBestCmap(), TTFont(chemin)['name'].getDebugName(0)
        absents = [c for c in codes if c not in connus]
        print('%s : %d signes, absents : %s' % (dossier, len(codes) - len(absents),
                                               ' '.join('%04X' % c for c in absents) or 'aucun'))
        ou = os.path.join(sortie, dossier)
        os.makedirs(ou, exist_ok=True)
        shutil.copy(os.path.join(origine, licence), os.path.join(ou, 'LICENCE.txt'))
        for nom, (taille, largeur, graisse) in tailles.items():
            signes, images = dessiner(chemin, [c for c in codes if c in connus], taille, largeur, graisse)
            with open(os.path.join(ou, nom + '.json'), 'w', encoding='utf-8', newline='\n') as f:
                json.dump({'nom': '%s (wdth %d, wght %d)' % (titre, largeur, graisse), 'droits': droits,
                           'taille': taille, 'signes': signes}, f, ensure_ascii=False, separators=(',', ':'))
                f.write('\n')
            with open(os.path.join(ou, nom + '.bin'), 'wb') as f:
                f.write(images)
            print('  %s : %d Ko' % (nom, len(images) // 1024))


if __name__ == '__main__':
    main()
