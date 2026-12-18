---
title: "Manuel de la CLI PFM"
description: "Installez pfm, choisissez le français, cherchez des commandes hors ligne et vérifiez leur effet avant de les lancer. Utilisez aussi pfm depuis un script ou un agent de programmation."
sidebar:
  label: "CLI PFM"
  order: 138
---

`pfm` réunit les manuels de Platform Field Manual, leurs commandes et un moteur de recherche dans un seul fichier. Sur un serveur distant ou sans connexion, vous pouvez partir d’un symptôme comme « disque plein », trouver une commande et lire son explication dans le terminal.

Ce guide en français se lit en ligne. Les manuels intégrés, le [PDF](/field-manuals/pfm_cli.pdf) et l’[EPUB](/field-manuals/epub/pfm_cli.epub) sont en anglais.

## Installer pfm

[Téléchargez la CLI](/fr/cli/) pour votre système et votre processeur. Sur Mac ou Linux, `uname -m` indique le type de processeur. Choisissez ARM64 pour `arm64` ou `aarch64`, et la version Intel ou AMD64 pour `x86_64`.

### macOS

Sur un Mac avec puce Apple, ouvrez le terminal et lancez ces commandes. Sur un Mac Intel, remplacez le nom de l’archive par `pfm-macos-intel.tar.gz`.

```console
$ curl -fsSL https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-macos-arm64.tar.gz | tar -xz
$ sudo mv pfm /usr/local/bin/
```

Apple n’a pas notarié le programme. Si macOS bloque une copie téléchargée par le navigateur, vérifiez sa provenance avant d’autoriser son ouverture dans Réglages Système, sous Confidentialité et sécurité.

### Linux

Sur une machine x86-64, utilisez ces commandes. Sur ARM64, remplacez le nom de l’archive par `pfm-linux-arm64.tar.gz`.

```console
$ curl -fsSL https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-linux-amd64.tar.gz | tar -xz
$ sudo install -m 0755 pfm /usr/local/bin/pfm
```

### Windows

Téléchargez `pfm-windows-amd64.zip` depuis la [page des versions](https://github.com/joshkor1982/platformfieldmanual/releases/latest), décompressez l’archive et lancez `.\pfm.exe` dans Windows Terminal depuis le dossier obtenu. De nombreuses commandes des manuels nécessitent Bash.

### Machine sans accès à Internet

Sur une machine connectée, téléchargez l’archive et `pfm-checksums.txt` depuis la même version. Avant le transfert, vérifiez la provenance de l’archive avec [GitHub CLI](https://cli.github.com/). Pour la version Linux x86-64, utilisez la commande suivante.

```console
$ gh attestation verify pfm-linux-amd64.tar.gz --repo joshkor1982/platformfieldmanual
```

Transférez les deux fichiers. Avant de décompresser l’archive, vérifiez son intégrité sur la machine cible. Sous Linux, exécutez la commande suivante et vérifiez que le nom de l’archive apparaît avec la mention `OK`.

```console
$ sha256sum --check --ignore-missing pfm-checksums.txt
```

`pfm --version` affiche l’édition installée. Les mises à jour sont manuelles. Pour actualiser la bibliothèque, remplacez l’exécutable par celui d’une édition plus récente.

## Choisir le français

Pour une seule session, lancez le programme ainsi.

```console
$ pfm --lang fr
```

Pour conserver votre choix, appuyez sur `L` majuscule, sélectionnez **Français** avec les flèches et validez avec `enter` (Entrée). Vous pouvez aussi saisir `:lang fr` et valider. `:lang en` rétablit l’anglais.

L’option `--lang` a priorité sur le choix enregistré. Sans préférence, `pfm` consulte la première variable renseignée parmi `LC_ALL`, `LC_MESSAGES` et `LANG`. Si la langue est inconnue, l’interface reste en anglais. La langue du [site](/fr/) se règle séparément.

## Trouver une solution

Appuyez sur `s` et saisissez `disque plein`. La liste évolue au fil de la saisie. Parcourez les résultats avec les flèches et lisez l’aperçu sous la liste. Appuyez sur `enter` pour valider la saisie, puis de nouveau sur `enter` pour ouvrir le manuel à la bonne section. Pendant la saisie, `esc` rétablit la recherche précédente.

La recherche reconnaît certaines expressions françaises comme `journaux du pod`, `redémarrer le déploiement` et `annuler le dernier commit`. Pour les autres recherches, utilisez des mots-clés anglais ou un extrait du message d’erreur. Par exemple, appuyez sur `4`, puis sur `/` et saisissez `x509` pour trouver les problèmes de certificat.

## Vérifier et exécuter une commande

Dans un manuel, choisissez une commande avec `tab`. Appuyez sur `c` pour la copier. Pour l’exécuter depuis `pfm`, appuyez sur `r`.

1. Remplacez chaque champ comme `<namespace>` par une seule valeur simple.
2. Relisez toute la ligne et vérifiez le dossier de travail. Pour ajouter des espaces ou de la syntaxe shell, modifiez la ligne complète en utilisant les guillemets adaptés à votre shell.
3. Lisez les avertissements signalés par `!`. Certains sont en anglais. Agrandissez la fenêtre si le texte ne tient pas à l’écran.
4. Appuyez sur `enter`. Après une modification de la ligne ou en présence d’un avertissement, tapez vous-même `yes` et validez à nouveau. Pour annuler avant l’exécution, appuyez sur `esc`.

La commande agit sur les fichiers et les services auxquels vous avez accès depuis cette machine. Avant d’utiliser `kubectl` ou `helm`, vérifiez le contexte actif.

```console
$ kubectl config current-context
```

Le terminal affiche le résultat. Appuyez sur `enter` pour revenir au manuel. Chaque commande utilise un nouveau shell. Pour conserver l’effet de `cd` ou `export`, copiez la commande dans votre propre shell.

Les outils eux-mêmes s’installent séparément. Consultez la liste hors ligne avec `5`. Appuyez sur `r` pour examiner la commande d’installation proposée. L’installation nécessite une connexion. Vérifiez la source et le contenu de tout script téléchargé.

## Travailler en lisant le manuel

Sous macOS et Linux, appuyez sur `F2` ou `Ctrl+G` pour ouvrir un terminal sous le manuel. La touche `enter` lance immédiatement la commande avec vos droits. Le même raccourci permet de reprendre la lecture pendant son exécution. Le terminal conserve le dossier, les variables et la sortie. `Ctrl+C` interrompt la commande et `exit` ferme le terminal.

Sur tous les systèmes, appuyez sur `R` ou saisissez `:run echo hello` pour une commande ponctuelle. Vérifiez la commande et le dossier, appuyez sur `enter`, puis confirmez avec `yes` et `enter`. Appuyez sur `esc` pour annuler. À la fin, appuyez sur `enter` pour revenir au manuel.

## Utiliser un script ou un agent de programmation

Les sous-commandes suivantes affichent leurs résultats puis se terminent, sans exécuter les commandes trouvées.

```console
$ pfm --lang fr search disque plein
$ pfm --lang fr commands redémarrer le déploiement --json
$ pfm problems image will not pull
$ pfm tools yaml
$ pfm list
$ pfm contents kubernetes
$ pfm show kubernetes --section "Pod Stuck Terminating"
$ pfm show helm | less
```

`search`, `commands` et `problems` renvoient les 20 premiers résultats. Ajoutez `--all` pour tous les afficher. Utilisez `--json` pour obtenir des données structurées. Les clés JSON restent identiques dans toutes les langues. Une recherche renvoie le code de sortie `0` en cas de succès, `1` sans résultat et `2` en cas d’erreur.

Dans `AGENTS.md` ou `CLAUDE.md`, demandez à l’agent de consulter `pfm search <mots> --json`, puis de lire la section concernée avec `pfm show`. Demandez-lui de vous signaler tout champ `caution` avant d’exécuter une commande.

## Raccourcis

| Touche | Action |
| --- | --- |
| `0` | Revenir à l’accueil |
| `1` `2` `3` | Ouvrir les manuels, les commandes ou les rubriques |
| `4` `5` | Ouvrir les problèmes ou les outils |
| `s` `/` | Chercher partout ou filtrer la vue actuelle |
| `:k8s` | Ouvrir le manuel Kubernetes |
| `i` `l` `x` | Voir le sommaire, les liens ou les commandes du manuel |
| `]` `[` | Section suivante ou précédente |
| `n` `N` | Résultat suivant ou précédent après `/` |
| `a` | Basculer entre commandes courantes et liste complète |
| `t` `L` | Changer le thème ou choisir la langue |
| `?` | Afficher l’aide |
| `esc` `q` | Revenir en arrière. À l’accueil, `q` quitte le programme |

## Dépannage

- **Commande introuvable.** Vérifiez `echo "$PATH"` ou lancez `./pfm` depuis le dossier de l’exécutable.
- **Écran trop petit.** Prévoyez au moins 40 colonnes et 11 lignes. Une longue commande peut nécessiter plus d’espace.
- **Copie impossible.** Sous Linux, installez `wl-copy`, `xclip` ou `xsel`. En SSH, vérifiez que le terminal local accepte les demandes d’accès au presse-papiers.
- **Échec à l’exécution.** Lisez le message de l’outil au-dessus du code de sortie. Vérifiez son installation, les valeurs saisies, vos droits d’accès et le dossier de travail.

Le [code source de pfm](https://github.com/joshkor1982/platformfieldmanual/tree/main/cli) détaille les options disponibles. Retrouvez les autres guides dans la [bibliothèque](/fr/library/).
