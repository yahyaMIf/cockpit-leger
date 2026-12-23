#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Les sources officielles de cluster-render 0.11.0, avec la modification de ce dépôt, dans <dossier> :
#
#   outils/affichage.sh <dossier>
#
# Le commit porte une date fixe : le paquet construit est le même à chaque fois.
set -euo pipefail
ICI=$(cd "$(dirname "$0")/.." && pwd)
COMMIT=1c96bd5ed9ee2f55806612e514f4111ed0dfbaf3
git clone -q --filter=blob:none https://github.com/robertnisipeanu/idrive-apps.git "$1"
cd "$1"
git checkout -q -B main "$COMMIT"
git apply --whitespace=nowarn "$ICI/affichage/cluster-render-0.11.0-cadrans.patch"
git add -A
export GIT_AUTHOR_DATE=2026-12-23T12:00:00Z GIT_COMMITTER_DATE=2026-12-23T12:00:00Z
git -c user.name=cockpit-leger -c user.email=ci@local \
    commit -q -m 'cluster-render 3.11.0 (cockpit-leger)'
git show --stat --format='%h %s' HEAD | tail -1
