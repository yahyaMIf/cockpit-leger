#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Construit le paquet de l'appli dans dist/.

    python3 outils/assembler.py

Le kit (vendor/.../kit/tools/build.py) fait l'appli ; ce script y ajoute ce qu'il ne connaît pas :
la disposition de carte (cluster-map-layouts.json, lue par l'outil Waze à côté de package.json), les
lettres des titres (polices/) et les licences. Le paquet ne contient pas l'oap-sdk de BMW : la voiture le fournit.
"""
import gzip, json, os, shutil, subprocess, sys, tarfile

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APPLI = 'cockpit_leger'
KIT = os.path.join(RACINE, 'vendor', 'cauliflowermossgrape-idrive7-apps')
DISPOSITION = 'cluster-map-layouts.json'


def paquet(source, sortie, date):
    """Un paquet identique pour les mêmes fichiers : ni compte, ni heure de la machine."""
    def propre(t):
        t.uid = t.gid = 0
        t.uname = t.gname = ''
        t.mtime = date
        t.mode = 0o755 if t.isdir() else 0o644
        return t
    with open(sortie, 'wb') as f, gzip.GzipFile('', 'wb', fileobj=f, mtime=0) as gz, \
            tarfile.open(fileobj=gz, mode='w', format=tarfile.USTAR_FORMAT) as tf:
        for dossier, sous, fichiers in os.walk(source):
            sous.sort()
            for n in sorted(fichiers):
                p = os.path.join(dossier, n)
                tf.add(p, arcname='package/' + os.path.relpath(p, source).replace(os.sep, '/'), filter=propre)


def main():
    subprocess.run([sys.executable, os.path.join(KIT, 'kit', 'tools', 'build.py'), '--app-root', RACINE,
                    '--language', 'en', '--omit-sdk', APPLI], check=True, cwd=RACINE)
    source = os.path.join(RACINE, 'dist', APPLI, 'source')
    shutil.copy(os.path.join(RACINE, 'apps', APPLI, DISPOSITION), os.path.join(source, DISPOSITION))
    shutil.copy(os.path.join(KIT, 'LICENSE'), os.path.join(source, 'javascript', 'kit', 'LICENSE'))
    shutil.copy(os.path.join(RACINE, 'NOTICE'), os.path.join(source, 'javascript', 'NOTICE'))
    shutil.copytree(os.path.join(RACINE, 'polices'), os.path.join(source, 'javascript', 'polices'))
    fiche = os.path.join(source, 'package.json')
    p = json.load(open(fiche, encoding='utf-8'))
    p['files'] = sorted(os.listdir(source))
    p['files'].remove('package.json')
    with open(fiche, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(p, f, ensure_ascii=False, indent=2)
        f.write('\n')
    for f in os.listdir(os.path.join(RACINE, 'dist')):
        if f.startswith(APPLI + '@'):
            os.remove(os.path.join(RACINE, 'dist', f))
    date = int(os.environ.get('SOURCE_DATE_EPOCH') or 1798000000)
    sortie = os.path.join(RACINE, 'dist', '%s@%s.tgz' % (APPLI, p['version']))
    paquet(source, sortie, date)
    print('%s : %d Ko' % (os.path.relpath(sortie, RACINE), os.path.getsize(sortie) // 1024))


if __name__ == '__main__':
    main()
