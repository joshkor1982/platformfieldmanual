## Rechercher

| Touche | Action |
| --- | --- |
| `s` | Chercher dans les commandes, les manuels et les outils |
| `/` | Filtrer une liste ou chercher dans le manuel ouvert |
| `:` | Aller à un manuel par son nom. `tab` complète la saisie |
| `1` `2` `3` | Manuels, commandes, rubriques |
| `4` | Problèmes et solutions. Appuyez sur `/` et entrez le symptôme |
| `5` | Outils. Appuyez sur `r` pour préparer une installation |
| `0` | Retour à l’accueil |
| `L` | Choisir la langue avec les flèches et valider avec `enter` |

Les manuels et certains avertissements sont en anglais. Essayez des mots-clés anglais ou des expressions françaises comme « disque plein », « redémarrer le déploiement », « journaux du pod » ou « annuler le dernier commit ».

Les résultats les plus pertinents apparaissent en premier. Appuyez sur `enter` pour valider la saisie, puis sur `enter` pour ouvrir le résultat. Pendant la saisie, `esc` rétablit la recherche précédente. Si le filtre ne trouve rien, les listes Commandes et Problèmes suggèrent des résultats proches.

## Se déplacer

| Touche | Action |
| --- | --- |
| `↑` `↓` ou `k` `j` | Monter ou descendre d’une ligne |
| `ctrl+b` `ctrl+f` ou `pgup` `pgdn` | Reculer ou avancer d’une page |
| `g` `G` | Début, fin |
| `enter` | Ouvrir la sélection |
| `esc` | Effacer le filtre, puis revenir en arrière |
| `q` | Revenir en arrière ou quitter depuis l’accueil |

## Utiliser une commande

| Touche | Action |
| --- | --- |
| `c` | Copier la commande sélectionnée |
| `r` | Renseigner les champs et vérifier la commande avant l’exécution |
| `a` | Afficher toutes les commandes ou seulement les plus courantes |
| `x` | Lister les commandes du manuel choisi |

Un `!` indique une mise en garde. Lisez-la sous la liste avant de continuer.

Remplacez chaque champ comme `<namespace>` par une seule valeur. Pour ajouter des espaces ou de la syntaxe shell, modifiez la ligne complète. Vérifiez le dossier de travail et la commande entière. Si vous avez modifié la ligne ou si un avertissement apparaît, tapez `yes` à la main pour confirmer. Annulez avec `esc`.

Chaque commande utilise un nouveau shell. Pour conserver l’effet de `cd` ou `export`, copiez la commande et exécutez-la dans votre propre shell.

## Travailler en lisant le manuel

Sous macOS et Linux, appuyez sur `F2` ou `Ctrl+G` pour ouvrir un terminal sous le manuel. La touche `enter` lance immédiatement la commande avec vos droits. Le même raccourci permet de reprendre la lecture pendant son exécution. Le terminal conserve le dossier, les variables et la sortie. `Ctrl+C` interrompt la commande et `exit` ferme le terminal.

Sur tous les systèmes, appuyez sur `R` ou saisissez `:run echo hello` pour une commande ponctuelle. Vérifiez la commande et le dossier, appuyez sur `enter`, puis confirmez avec `yes` et `enter`. Appuyez sur `esc` pour annuler. À la fin, appuyez sur `enter` pour revenir au manuel.

## Lire un manuel

| Touche | Action |
| --- | --- |
| `tab` `shift+tab` | Sélectionner la commande suivante ou précédente |
| `]` `[` | Section suivante ou précédente |
| `i` | Sommaire |
| `l` | Liens vers les autres manuels |
| `n` `N` | Résultat suivant ou précédent après `/` |

## Accès direct

| Saisie | Action |
| --- | --- |
| `:kubernetes` | Ouvrir le manuel Kubernetes. `:k8s` fonctionne aussi |
| `:kubernetes logs` | Ses commandes qui mentionnent logs |
| `:commands rollout` | Commandes courantes qui mentionnent rollout |
| `:all rollout` | Même recherche dans toutes les commandes |
| `:problems pending` | Problèmes liés à pending |
| `:tools yaml` | Outils qui mentionnent yaml |
| `:theme light` | Thème clair. `dark` est sombre, `auto` suit le terminal |
| `:lang fr` | Enregistrer le français. `:lang en` rétablit l’anglais |
| `:quit` | Quitter |

Appuyez sur `t` pour changer de thème ou sur `L` pour choisir une langue. Ces choix sont enregistrés. Pour une seule session, lancez `pfm --lang fr`.

## Depuis le shell

```text
pfm kubernetes
pfm --lang fr search disque plein
pfm --lang fr commands redémarrer le déploiement
pfm problems x509
pfm tools yaml
pfm show helm | less
```
