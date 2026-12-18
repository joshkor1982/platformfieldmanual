---
title: "Handbuch zur PFM CLI"
description: "So installierst du pfm, suchst offline im Terminal, prüfst Befehle vor dem Ausführen und verwendest die JSON-Ausgabe in Skripten."
sidebar:
  label: "PFM CLI"
  order: 138
---

Mit `pfm` hast du die gesamte Bibliothek des Platform Field Manual im Terminal dabei. Das Programm enthält die Handbücher, alle Befehle und die Suche in einer Datei. Damit kannst du auch ohne Internet auf einem Server nachschlagen, wie du etwa die Belegung einer Festplatte prüfst.

[CLI herunterladen](/de/cli/) · [Gesamtausgabe](/de/docs/complete/) · [PDF auf Englisch](/field-manuals/pfm_cli.pdf) · [EPUB auf Englisch](/field-manuals/epub/pfm_cli.epub)

## Installation

Wähle auf der [Downloadseite](/de/cli/#download) das Archiv für dein Betriebssystem und deinen Prozessor. Unter Linux und macOS zeigt `uname -m` den Prozessortyp an.

| System | Archiv |
| --- | --- |
| Mac mit Apple-Chip | `pfm-macos-arm64.tar.gz` |
| Mac mit Intel-Chip | `pfm-macos-intel.tar.gz` |
| Linux auf x86-64 | `pfm-linux-amd64.tar.gz` |
| Linux auf ARM64 | `pfm-linux-arm64.tar.gz` |
| Windows auf x86-64 | `pfm-windows-amd64.zip` |

### Archiv prüfen und entpacken

Wenn der Zielrechner offline ist, lade das Archiv und `pfm-checksums.txt` auf einem Rechner mit Internetzugang von der [Release-Seite](https://github.com/joshkor1982/platformfieldmanual/releases/latest) herunter. Übertrage beide Dateien. Vergleiche die SHA-256-Prüfsumme des Archivs mit dem passenden Eintrag. Unter Linux auf x86-64 verwendest du dafür diese Befehle im Downloadverzeichnis.

```sh
sha256sum pfm-linux-amd64.tar.gz
grep 'pfm-linux-amd64.tar.gz' pfm-checksums.txt
```

Eine übereinstimmende Prüfsumme zeigt, dass die Datei unverändert angekommen ist. Auf dem Rechner mit Internetzugang kannst du zusätzlich die Herkunft mit der GitHub CLI prüfen.

```sh
gh attestation verify pfm-linux-amd64.tar.gz --repo joshkor1982/platformfieldmanual
```

**Linux und macOS.** Passe den Dateinamen an dein System an. Auf dem Mac ermittelst du die Prüfsumme mit `shasum -a 256`. Entpacke das geprüfte Archiv und starte das Programm direkt aus dem Verzeichnis.

```sh
tar -xzf pfm-linux-amd64.tar.gz
./pfm --version
./pfm --lang de
```

Damit der Aufruf `pfm` von überall funktioniert, verschiebe die ausführbare Datei in ein Verzeichnis deines `PATH`.

**Windows.** Prüfe das Archiv mit `Get-FileHash .\pfm-windows-amd64.zip -Algorithm SHA256` in PowerShell und entpacke die ZIP-Datei. Öffne den entpackten Ordner in Windows Terminal und starte `.\pfm.exe --lang de`. Viele Beispiele in den Handbüchern setzen Bash voraus.

## Sprache und Farben einstellen

Drücke das große `L`, wähle mit `↑` oder `↓` die Sprache und bestätige mit `enter`. Mit `:lang de` und `enter` speicherst du Deutsch direkt. Für einen einzelnen Aufruf überschreibt `--lang` die gespeicherte Wahl.

```sh
pfm --lang de --help
pfm --lang en kubernetes
```

Ohne gespeicherte Wahl prüft `pfm` nacheinander `LC_ALL`, `LC_MESSAGES` und `LANG`. Die erste gesetzte, nicht leere Variable zählt. Ist die Sprache unbekannt, verwendet das Programm Englisch.

Die deutschsprachige Anleitung auf dieser Seite ist online verfügbar. Im Terminal kannst du die Bedienung mit `?` auf Deutsch nachlesen. Die eingebetteten Handbücher, die meisten Suchergebnisse und die Downloads der Bücher sind auf Englisch.

Mit `t` wechselst du zwischen heller, dunkler und automatischer Darstellung. Die automatische Einstellung folgt dem Terminal. `pfm --theme dark` gilt nur für den aktuellen Aufruf.

## Vom Suchbegriff zum Befehl

Starte `pfm` und drücke `s`. Tippe bei deutscher Anzeige `Festplatte voll`. Die Suche zeigt dir Treffer aus verschiedenen Handbüchern. Drücke `enter`, um die Eingabe abzuschließen, wähle mit den Pfeiltasten einen Treffer und öffne ihn mit `enter` im Handbuch.

Für einige häufige Fragen kennt die Suche deutsche Formulierungen wie `Deployment neu starten` oder `letzten Commit rückgängig machen`. Für andere Themen helfen englische Stichwörter, ein Programmname oder der genaue Wortlaut einer Fehlermeldung. Drücke `4` und dann `/`, um in den Problembeschreibungen etwa nach `x509` zu filtern.

| Taste | Funktion |
| --- | --- |
| `0` | Startseite |
| `1` `2` `3` | Handbücher, Befehle oder Themen |
| `4` `5` | Probleme oder Tools |
| `:` | Ziel eingeben, etwa `:k8s` oder `:tools yaml` |
| `/` | Liste filtern oder im Text suchen |
| `n` `N` | Zum nächsten oder vorigen Treffer im Text |
| `i` `l` | Inhaltsverzeichnis oder Links öffnen |
| `]` `[` | Nächster oder voriger Abschnitt |
| `a` | In der Befehlsliste zwischen häufigen und allen Befehlen wechseln |
| `tab` `shift+tab` | Nächsten oder vorigen Befehl im Handbuch auswählen |
| `esc` | Eingabe verwerfen, Filter löschen oder zurückgehen |
| `q` | Zurückgehen oder auf der Startseite beenden |

## Kopieren und ausführen

Mit `c` kopierst du den gewählten Befehl. Mit `r` bereitest du die Ausführung auf dem Rechner vor, auf dem `pfm` läuft. Über SSH ist das der entfernte Rechner. Der Befehl verwendet die dort verfügbaren Tools, Dateien und Zugriffsrechte.

1. Ersetze jeden Platzhalter wie `<namespace>` durch einen einfachen Wert. Für Leerzeichen oder Shell-Syntax bearbeitest du anschließend die vollständige Zeile. Achte auf passende Anführungszeichen.
2. Prüfe den Befehl, das Arbeitsverzeichnis und mögliche Warnungen. Ein `!` kennzeichnet einen Warnhinweis. Vergrößere das Fenster, wenn die Zeile nicht vollständig sichtbar ist. Prüfe bei Kubernetes vorher mit `kubectl config current-context`, welches Cluster du ansprichst.
3. Drücke `enter` zum Ausführen. Bei einem Warnhinweis oder einer nachträglichen Änderung musst du zusätzlich `yes` selbst eintippen und erneut `enter` drücken. Mit `esc` kannst du vorher abbrechen.

Jeder Befehl läuft in einer eigenen Shell. Kopiere `cd` und `export` in deine Shell, damit die Änderungen dort erhalten bleiben.

Mit `5` findest du [nützliche Tools](/de/resources/). Drücke `r`, um einen passenden Installationsbefehl zu prüfen. Die Liste funktioniert offline. Die Installation kann eine Internetverbindung benötigen.

## Neben dem Handbuch arbeiten

Unter macOS und Linux öffnest du mit `F2` oder `Ctrl+G` eine Shell unter dem Handbuch. `enter` führt den Befehl sofort mit deinen Rechten aus. Mit derselben Taste wechselst du zurück und kannst währenddessen weiterlesen. Verzeichnis, Variablen und Ausgabe bleiben erhalten. Mit `Ctrl+C` unterbrichst du den Befehl, mit `exit` schließt du die Shell.

Für einen einzelnen Befehl drückst du auf allen Systemen `R` oder gibst `:run echo hello` ein. Prüfe Befehl und Verzeichnis, drücke `enter` und bestätige mit `yes` und `enter`. Mit `esc` brichst du ab. Nach dem Ausführen bringt dich `enter` zurück.

## Skripte und Programmieragenten

Die folgenden Aufrufe geben Ergebnisse aus und beenden sich. Dabei wird kein Befehl aus einem Handbuch ausgeführt.

```sh
pfm --lang de search festplatte voll
pfm commands rollout restart
pfm problems image will not pull
pfm tools yaml
pfm list
pfm contents kubernetes
pfm show kubernetes --section "Pod Stuck Terminating"
```

`search`, `commands` und `problems` zeigen die ersten 20 Treffer. Mit `--all` erhältst du alle. Die genannten Unterbefehle unterstützen `--json`. Die Feldnamen und Befehle bleiben beim Sprachwechsel gleich. Mit [jq](/de/docs/jq_yq/) kannst du den ersten Treffer samt Warnung anzeigen.

```sh
pfm commands rollout restart --json | jq '.[0] | {manual, command, caution}'
```

Der Rückgabewert `0` steht für Erfolg, `1` für eine ergebnislose Suche und `2` für einen Fehler, etwa ein unbekanntes Handbuch. Lass dir von einem Programmieragenten vor jeder Ausführung den vollständigen Befehl und das Feld `caution` zeigen.

## Wenn etwas schiefgeht

- **Die Shell findet pfm nicht.** Starte `./pfm` im entpackten Verzeichnis und kontrolliere `PATH`. Prüfe mit `pfm --help`, ob deine Ausgabe `--lang` unterstützt.
- **Das Fenster ist zu klein.** Die Oberfläche braucht mindestens 40 Spalten und 11 Zeilen. Die Befehlsprüfung kann mehr Platz benötigen.
- **Das Kopieren klappt nicht.** Unter Linux helfen `wl-copy`, `xclip` oder `xsel`. Über SSH muss das Terminal den Zugriff auf die Zwischenablage unterstützen und erlauben.
- **Ein Befehl schlägt fehl.** Lies die Ausgabe des aufgerufenen Programms. Prüfe, ob das Tool installiert ist, alle Platzhalter ersetzt sind und das Arbeitsverzeichnis stimmt.

Für eine Aktualisierung lade die neue Ausgabe herunter, prüfe sie und ersetze die bisherige Datei. `pfm` sucht selbst nie im Netz nach Updates.
