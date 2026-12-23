# Cockpit léger

La carte du téléphone (Waze, Google Maps, Plans) en grand dans les cadrans d'un compteur BMW iDrive 7, avec la vitesse à gauche. Rien d'autre.

> **Version modifiée.** Ce projet est une version modifiée et allégée de [ID7 Cockpit+](https://github.com/Hyperionism/idrive7-cockpit-plus) de **Hyperionism (国境线)**, faite le 2026-12-23 par yahyaMIf. Ce n'est pas la version officielle, et Hyperionism ne l'a ni faite ni vérifiée. Les problèmes de cette version se signalent ici, pas chez Hyperionism ni chez robertnisipeanu.
>
> *English: a modified, lightened version of ID7 Cockpit+ by Hyperionism (国境线): the phone's map inside the dials of an iDrive 7 cluster, with the speed, and nothing else. Not the official release. GPL-3.0-only, no warranty.*

**Pas encore essayé dans une voiture.** Tout ce qui suit est vérifié par des tests sur ordinateur seulement.

## Ce qui est dans ce dépôt

| | |
|---|---|
| **Cockpit léger** 1.0.0, l'appli | décide quand la carte passe en grand, et dessine la vitesse |
| **Cluster renderer** 3.11.0, l'outil d'affichage | cluster-render 0.11.0 de [robertnisipeanu/idrive-apps](https://github.com/robertnisipeanu/idrive-apps), modifié pour découper la carte à la forme des cadrans |

L'outil Waze officiel, « Maps on cluster », n'est pas modifié. C'est lui qui reçoit la carte du téléphone et qui dessine le prochain virage et l'heure d'arrivée.

## Ce qu'il fait

- La carte passe en grand dès que le téléphone en envoie une et que le moteur tourne. Elle fait 1632 x 540 points et s'efface en fondu avant les graduations.
- Elle reprend sa taille normale pendant un appel, et revient deux secondes après.
- La vue d'assistance à la conduite de BMW et ses listes (téléphone, musique) passent devant la carte. Un réglage inverse ce choix.
- La vitesse est proche de celle du compteur BMW, qui montre un peu plus que la réalité. C'est une approximation reprise de Cockpit+ : le nombre peut différer un peu de celui de BMW. Un réglage affiche la vitesse exacte. En km/h ou en mph.
- Réglages : bord des cadrans, bande du virage, carte moteur arrêté, petite carte en mode Sport.

La bande du virage n'apparaît que si l'appli du téléphone envoie le virage à la voiture : Google Maps, Plans et la version bêta de Waze le font, le Waze de l'App Store pas encore.

## Ce qui est allégé

- L'appli lit six informations de la voiture (sept avec l'option Sport), et ne pose aucune question aux calculateurs.
- Pas de capture d'écran, pas de musique, pas de pneus, pas de polices chinoises : ces fonctions de Cockpit+ ne sont pas reprises.
- Chaque image de la carte remplace la précédente. Quand la carte quitte le compteur, l'appli efface tout ce qu'elle a envoyé au bout de 5 secondes, et l'outil d'affichage rend sa mémoire au bout de 10, sans attendre l'arrêt de la voiture. Aux tests, deux heures d'images puis 1 500 départs de la carte n'y ajoutent rien.
- Dans les mouvements rapides, la partie de la carte cachée par les cadrans (15 %) ne coûte presque rien.

Le gain n'est pas mesuré. La carte est plus grande que celle de l'outil officiel : une image en mouvement représente environ 1,7 fois plus de données, et 25 % de moins que la carte de 1632 x 720 de Cockpit+.

## Installer

Il faut le Store [mgu-store](https://github.com/robertnisipeanu/mgu-store) et « Maps on cluster » 0.20.0 ou plus récent, à jour avant de commencer.

1. Dans le Store, **Sources** : retirer `robertnisipeanu/idrive-apps`. Rien n'est désinstallé. Sans cela, le Store refuse qu'une autre source remplace son outil d'affichage.
2. Ajouter la source `yahyaMIf/cockpit-leger`, canal **Releases**.
3. Installer **Cockpit léger**. L'outil d'affichage s'installe avec.
4. Remettre la source `robertnisipeanu/idrive-apps`, pour les mises à jour de « Maps on cluster ».
5. Débrancher et rebrancher le téléphone, pour qu'il envoie la carte à la nouvelle taille.

**Premier essai à l'arrêt.** La carte couvre le milieu du compteur : vérifier que les témoins restent visibles, par exemple celui de la ceinture.

Une future version de « Maps on cluster » peut demander un outil d'affichage plus récent que la version 0.11.0 reprise ici. Le Store ne le verra pas. Avant de la mettre à jour, regarder si ce dépôt a suivi.

## Revenir en arrière

Désinstaller **Cockpit léger**, puis choisir l'annulation de la mise à jour sur **Cluster renderer** : la version officielle revient. Ne jamais désinstaller `mgu-store` ni `mgu-deploy`.

## Construire

Tout se construit sur GitHub (`.github/workflows/construire.yml`). À la main :

```bash
node test/appli_test.js                              # le comportement de l'appli
node --expose-gc test/memoire_test.js 12             # douze heures de route simulées
python3 outils/assembler.py && node test/paquet_test.js
outils/affichage.sh officiel                         # cluster-render 0.11.0 + affichage/*.patch
make -C officiel/native/cluster-render test
```

L'appli tourne sur Node 8. Le paquet ne contient pas l'`oap-sdk` de BMW, que la voiture fournit.

## Licences

GPL-3.0-only, sans aucune garantie : voir [LICENSE](LICENSE) et [NOTICE](NOTICE), qui reprend en entier les conditions de Cockpit+. Le kit de cauliflowermossgrape est sous licence MIT, le client et le protocole de cluster-render sous MPL-2.0, et les polices sous Ubuntu Font Licence 1.0.

BMW, iDrive, Waze, Google Maps et Plans appartiennent à leurs propriétaires. Ce projet n'est lié à aucun d'eux.
