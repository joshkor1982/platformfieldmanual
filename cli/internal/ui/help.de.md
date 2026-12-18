## Suchen

| Taste | Funktion |
| --- | --- |
| `s` | Alle Befehle und Seiten durchsuchen |
| `/` | Liste filtern oder im geöffneten Handbuch suchen |
| `:` | Ein Ziel eingeben und mit `tab` ergänzen |
| `1` `2` `3` | Handbücher, Befehle, Themen |
| `4` | Probleme aus allen Handbüchern. Drücke `/` und gib die Fehlermeldung ein |
| `5` | Tools ansehen. Mit `r` prüfst du den Installationsbefehl für dein System |
| `0` | Startseite |

Suche nach „Festplatte voll“, „Deployment neu starten“ oder englischen Begriffen. Die besten Treffer stehen oben. Schließe die Eingabe mit `enter` ab. Noch einmal `enter` öffnet den Treffer. Mit `esc` verwirfst du eine Änderung. Bei Befehlen und Problemen siehst du auch ähnliche Treffer, wenn der Filter nichts findet.

## Navigieren

| Taste | Funktion |
| --- | --- |
| `↑` `↓` oder `k` `j` | Eine Zeile zurück oder vor |
| `ctrl+b` `ctrl+f` oder `pgup` `pgdn` | Eine Seite zurück oder vor |
| `g` `G` | Zum Anfang oder Ende |
| `enter` | Auswahl öffnen |
| `esc` | Filter löschen, dann zurück |
| `q` | Zurück oder auf der Startseite beenden |

## Befehle verwenden

| Taste | Funktion |
| --- | --- |
| `c` | Gewählten Befehl kopieren |
| `r` | Platzhalter ausfüllen, Befehl prüfen und ausführen |
| `a` | Zwischen häufigen und allen Befehlen wechseln |
| `x` | Alle Befehle des gewählten Handbuchs anzeigen |

Ein `!` markiert eine Warnung. Lies sie unter der Liste. Ersetze jeden Platzhalter wie `<namespace>` durch einen einzelnen Wert. Leerzeichen und Shell-Syntax kannst du beim Prüfen der ganzen Zeile ergänzen.

Prüfe den vollständigen Befehl und das Arbeitsverzeichnis. Bei einer Warnung oder einer Änderung musst du selbst `yes` eintippen. Mit `esc` brichst du ab.

Für jeden Befehl startet eine eigene Shell. Kopiere `cd` oder `export` in deine Shell, damit die Änderung dort gilt.

## Neben dem Handbuch arbeiten

Unter macOS und Linux öffnest du mit `F2` oder `Ctrl+G` eine Shell unter dem Handbuch. `enter` führt den Befehl sofort mit deinen Rechten aus. Mit derselben Taste wechselst du zurück und kannst währenddessen weiterlesen. Verzeichnis, Variablen und Ausgabe bleiben erhalten. Mit `Ctrl+C` unterbrichst du den Befehl, mit `exit` schließt du die Shell.

Für einen einzelnen Befehl drückst du auf allen Systemen `R` oder gibst `:run echo hello` ein. Prüfe Befehl und Verzeichnis, drücke `enter` und bestätige mit `yes` und `enter`. Mit `esc` brichst du ab. Nach dem Ausführen bringt dich `enter` zurück.

## Handbuch lesen

| Taste | Funktion |
| --- | --- |
| `tab` `shift+tab` | Nächsten oder vorigen Befehl auswählen, dann mit `c` kopieren oder mit `r` ausführen |
| `]` `[` | Nächster oder voriger Abschnitt |
| `i` | Inhaltsverzeichnis |
| `l` | Links zu anderen Handbüchern |
| `n` `N` | Nächster oder voriger Treffer nach einer Suche mit `/` |

## Ziele und Einstellungen

| Eingabe | Ergebnis |
| --- | --- |
| `:kubernetes` | Kubernetes-Handbuch, auch mit `:k8s` |
| `:kubernetes logs` | Befehle zu logs in diesem Handbuch |
| `:commands rollout` | Häufige Befehle zu rollout |
| `:all rollout` | Alle Befehle zu rollout |
| `:problems pending` | Probleme mit dem Stichwort pending |
| `:tools yaml` | Tools zu YAML |
| `:theme light` | Helles Farbschema. `dark` ist dunkel, `auto` folgt dem Terminal |
| `:lang de` | Deutsch speichern, mit `:lang en` Englisch |
| `:quit` | Beenden |

Mit `t` wechselst du das Farbschema. Für die Sprache drücke `L`, wähle mit `↑` und `↓` und bestätige mit `enter`. Beide Einstellungen bleiben gespeichert. `pfm --lang de` gilt nur für einen Aufruf. Die eingebetteten Handbücher und Befehle bleiben auf Englisch.

## In der Shell

```text
pfm kubernetes             Handbuch öffnen
pfm search rotate secrets  Treffer ausgeben
pfm commands helm upgrade  Passende Befehle ausgeben
pfm problems x509          Lösungen anzeigen
pfm tools yaml             Tools mit Installationsanleitung anzeigen
pfm show helm | less       Handbuch seitenweise lesen
```
