# Ideenskizze · Lif in Obsidian

**Zielbild.** Ich öffne in Obsidian die Projekt-Roadmap, klappe einen Meilenstein auf und springe über ein Epic in die zugehörige Aufgabe. Dort lese ich Beschreibung, Status und Priorität. Ändert ein Agent das Item mit Lif, sehe ich nach der Aktualisierung dieselbe Änderung. Einen eigenen Beitrag kann ich in Obsidian als Git-Diff prüfen, committen und nach GitHub pushen.

**Empfehlung.** Für ein neues Projekt bilden der Git-Checkout, der Obsidian-Vault und ein sichtbarer Lif-Store die einfachste gemeinsame Arbeitsumgebung. Ein Obsidian-Plugin öffnet die Roadmap als eigenen interaktiven Tab. Es kann unabhängig mit den bereits vorhandenen Lif-Befehlen entwickelt werden. Eine Obsidian Base ergänzt den tabellarischen Backlog, TaskNotes optional die Aufgabenansicht.

## 1. Welche Dateien öffnet Obsidian?

Ein Liff ist bereits eine Markdown-Notiz mit YAML-Frontmatter. Titel, Typ, Status, Priorität und Tags sind direkt darstellbar. Die ID stammt aus dem Dateinamen. Der Kommentar `# <id>` im Frontmatter dokumentiert sie. `parent`, `blocking` und `blocked_by` enthalten Lif-IDs. Obsidian kann diese Werte anzeigen, für einen anklickbaren Verweis braucht es die Zuordnung von ID zu tatsächlichem Dateipfad. [Liff-Format](../../wiki/reference/item-file-format.md)

**Variante A · Projekt als Vault.** Für ein neues Projekt den Checkout in Obsidian öffnen und in der vorhandenen `.lif.yml` den Schlüssel `lif.path` auf beispielsweise `Planung/Items` setzen. Dann ergibt sich folgende Aufteilung:

| Ort im Checkout | Inhalt |
| --- | --- |
| `Planung/Items/` | Kanonische Liffs, von Lif und Obsidian lesbar |
| `Planung/Backlog.base` | Gespeicherte Obsidian-Ansichten für dieselben Liffs |
| `Planung/Notizen/` | Eigene Besprechungsnotizen und Entwürfe |

Die Trennung hat einen technischen Grund. Lif lädt Markdown rekursiv aus seinem Store. Eine dort abgelegte Besprechungsnotiz könnte als Item eingelesen werden. In einer Base den Pfad auf die Items einschränken und `attachments/` sowie für aktive Ansichten `archive/` ausblenden. [Store-Auflösung](../../wiki/reference/configuration/index.md) · [Obsidian Bases](https://help.obsidian.md/bases)

**Variante B · Vorhandenen Store in einen persönlichen Vault einblenden.** Im Projekt mit `lif path` das tatsächliche Verzeichnis ermitteln und auf dem Desktop den ganzen Ordner als `Lif/<Projekt>/Items` in einen räumlich getrennten Vault verlinken. Ein Ordnerlink erfasst auch neu angelegte und von Lif umbenannte Dateien. Obsidian verlangt überschneidungsfreie Ziele und ignoriert Links zwischen Ordnern desselben Vaults. Für einen zweiten Rechner müssen Ziel-Checkout und Link lokal zusammenpassen. [Obsidian zu Symlinks, Dateibeobachtung und Sync](https://help.obsidian.md/symlinks)

**Besonderheit dieses Repositories.** Die eingecheckte Konfiguration setzt `lif.path: ../.beans` und `lif.anchor: repo-root`. Deshalb zuerst `lif path` im betreffenden Checkout und anschließend `git -C "<aufgelöster Store>" rev-parse --show-toplevel` ausführen. So lässt sich erkennen, welches Repository die Item-Dateien aufnehmen kann oder ob der Store außerhalb jeder Git-Arbeitskopie liegt. Für diesen Bestand bietet sich Variante B als Anzeigeversuch an. Eine Umstellung des gemeinsamen Stores beträfe auch die anderen Worktrees. [Projektkonfiguration](../../.lif.yml)

## 2. Drei Ansichten auf denselben Bestand

**Roadmap als interaktiver Tab.** Der Obsidian-Befehl „Lif: Roadmap öffnen“ zeigt die Projektstruktur als Baum. Jede Zeile zeigt Titel, Typ und Status. Pfeiltasten und Maus bedienen dieselbe Auswahl. Das Aufklappen eines Epics und das Öffnen seiner Detailansicht sind getrennte Aktionen, damit die Position im Baum erhalten bleibt.

| Was ich tun möchte | Wie der Tab reagiert |
| --- | --- |
| Einen Arbeitsstrang überblicken | Einen Meilenstein aufklappen oder ein Epic als Fokus setzen. Ein Navigationspfad führt zurück zur Gesamtansicht. Ungeplante Items bleiben aus der Gesamtansicht erreichbar. |
| Eine Aufgabe finden | Nach Titel oder ID suchen und nach Status, Typ oder Tag filtern. Treffer behalten ihre Vorfahren als Kontext. Beim Aufheben des Filters kehrt der vorherige Aufklappzustand zurück. |
| Ein Item lesen | Die Auswahl öffnet eine Detailleiste mit Beschreibung und Beziehungen. Ein eigener Befehl öffnet das kanonische Liff im Editor. |
| Die Reihenfolge ändern | Geschwister per Drag-and-drop oder Tastatur verschieben. Die Ansicht übernimmt die von Lif bestätigte Reihenfolge. |
| Einen Status ändern | Einen im Projekt gültigen Status auswählen. Bei einer verletzten Projektregel bleibt das Item ausgewählt und die Rückmeldung erscheint direkt an der Aktion. |
| Mit einem Agenten parallel arbeiten | Nach einer Dateiänderung oder einem Git-Pull aktualisiert sich der Baum automatisch. Auswahl und aufgeklappte Zweige bleiben über die Lif-IDs erhalten, auch wenn sich der Dateipfad ändert. |

**Backlog und Aufgaben.** Eine Base kann dieselben Liffs als Tabelle mit Titel, Status, Priorität, Typ und Tags oder als Karten darstellen. Eine Ansicht „In Arbeit“ filtert nach dem Projektstatus, eine zweite zeigt offene Aufgaben je Epic anhand der Parent-ID. Für „Was kann ich jetzt anfangen?“ liefert Lif mit `lif list --ready` die passende Antwort. Ein einfacher Filter auf ein leeres `blocked_by` würde Blockaden übersehen, die am anderen Item unter `blocking` stehen. [Beziehungen und Lesesemantik](../../wiki/reference/item-file-format.md) · [Bases](https://help.obsidian.md/bases)

**TaskNotes als optionale Oberfläche.** Für einen ersten Versuch nur Liffs mit `type: task` über die eigenschaftsbasierte Identifikation erfassen. Titel auf `title` abbilden, die Option für Titel als Dateinamen ausschalten und Status- sowie Prioritätswerte an das konkrete Lif-Profil anpassen. Damit lässt sich prüfen, ob die Aufgabenliste im Alltag mehr bietet als die Base. Vor einer Schreibfreigabe an einer Testaufgabe den Git-Diff nach einem Statuswechsel prüfen: Stimmen ID, Dateiname, ID-Kommentar, Zeitstempel, Extra-Felder und Beziehungen noch? Ein Klick in TaskNotes schreibt Frontmatter direkt und umgeht die Lif-Schreibregeln. Neuanlage, Umbenennung, Abhängigkeiten und Abschluss mit Pflichtfeldern deshalb im ersten Entwurf über Lif ausführen. [TaskNotes-Einstellungen](https://tasknotes.dev/settings/) · [Feldzuordnung](https://tasknotes.dev/settings/task-properties/) · [Aufgabeninteraktion](https://tasknotes.dev/features/task-management/)

## 3. Commit, Push, Pull und Stash direkt im Vault

Bei Variante A kann ein Desktop-Git-Plugin mit dem bestehenden Checkout und dessen GitHub-Remote arbeiten. **VaultBranch** dokumentiert die gewünschte Kombination einschließlich Stash und Wiederherstellung. **Obsidian Git** dokumentiert Diff, selektives Staging, Commit, Pull und Push. Für den vollständigen Desktop-Ablauf einschließlich Stash ist VaultBranch damit ein konkreter Pilotkandidat. [VaultBranch](https://community.obsidian.md/plugins/vaultbranch) · [Obsidian Git](https://publish.obsidian.md/git-doc/Features)

Ein typischer Ablauf: vor dem Bearbeiten **Pull**, danach im Diff das betroffene Liff prüfen, gezielt stagen, committen und pushen. Muss ein eingehender Stand bei offenen Änderungen zuerst integriert werden, lokale Änderungen **stashen**, pullen, den Stash anwenden und mögliche Konflikte auflösen. Ein Stash bleibt lokal. Erst der gepushte Commit steht auf dem anderen Rechner bereit. Bei einem Konflikt im selben Item auch Frontmatter und Beziehungen prüfen und anschließend `lif check` ausführen. [Git-Stash](https://git-scm.com/docs/git-stash)

Bei Variante B versioniert das Vault-Repository lediglich den Symlink. In einem lokalen Versuch mit zwei Git-Repositories hatte der Link den Git-Modus `120000`. Nach einer Änderung durch den Link blieb der Vault sauber und nur das Store-Repository meldete die geänderte Markdown-Datei. **Für Git-Bedienung aus Obsidian den Checkout mit den tatsächlichen Liffs als Projekt-Vault öffnen** oder einen Git-Client im Vault verwenden, dessen Auswahl des Store-Repositories separat bestätigt wurde. Ein Push des persönlichen Vaults allein überträgt die Liffs nicht. Für iOS bleibt ein eigener Geräteversuch erforderlich. Der dokumentierte VaultBranch-Ablauf gilt für Desktop.

## 4. Umsetzung mit den vorhandenen Lif-Schnittstellen

Das Desktop-Plugin registriert eine eigene Obsidian-Ansicht. Beim Öffnen liest es im Projektkontext `lif roadmap --json`. Lif liefert Hierarchie, Reihenfolge und ungeplante Items. Das Plugin hält Auswahl, Filter, Fokus und aufgeklappte Knoten als lokalen Ansichtsstatus. Es löst die ausgewählte ID über den aktuellen `item.path` im sichtbaren Store auf. Die Integration benötigt weder einen laufenden Lif-Server noch eine vorgelagerte Änderung oder Freigabe im Lif-Projekt. [Roadmap-Befehl](../../internal/commands/roadmap.go) · [JSON-Schema](../../schemas/roadmap.schema.json)

Dateiereignisse für Anlegen, Ändern, Umbenennen und Löschen stoßen eine gebündelte Aktualisierung an. Das ist insbesondere nach einem Pull mit vielen Einzeländerungen wichtig. Ein älteres Abfrageergebnis darf eine neuere Ansicht nicht überschreiben. Falls beim Symlink ein Ereignis ausbleibt, liest der Tab beim erneuten Fokussieren neu. Ein manueller Aktualisierungsbefehl ergänzt diesen Weg. Scheitert das Laden, zeigt der Tab den letzten erfolgreichen Stand mit Zeitangabe.

Für Statuswechsel nutzt das Plugin `lif update` mit dem beim Lesen erhaltenen ETag und `--if-match`. Ein Konflikt lädt den aktuellen Stand, bevor der Nutzer erneut entscheidet. Beim Sortieren übersetzt das Plugin den Zielplatz beispielsweise in `lif order <id> --before <geschwister-id>`. Ein Wechsel des Eltern-Items wäre eine eigene Aktion. Nach jeder Mutation liest der Tab den bestätigten Stand aus Lif. Der beschriebene CLI-Zugriff setzt einen Desktop mit installiertem Lif voraus. Eine interaktive Mobilansicht braucht eine separat geprüfte Datenanbindung. [Schreibregeln](../../wiki/reference/item-file-format.md) · [Reihenfolge](../../internal/commands/order.go)

## 5. Woran sich die Idee entscheiden lässt

| Erprobung in einem Beispielprojekt | Entscheidungskriterium |
| --- | --- |
| Meilenstein → Epic → Aufgabe; anschließend Aufgabe per Lif umbenennen und Roadmap aktualisieren | Die Verweise führen vor und nach der Umbenennung zur richtigen Datei. |
| Agent ändert Status extern; Vault bleibt geöffnet | Der geöffnete Tab zeigt den neuen Wert automatisch. Auswahl, Filter und aufgeklappte Zweige bleiben erhalten. |
| Geschwister per Drag-and-drop umordnen, dann den Tab schließen und neu öffnen | Die Reihenfolge im Tab entspricht der Lif-Ausgabe. Elternzuordnung und Auswahl bleiben beim Umordnen erhalten. |
| TaskNotes ändert einen Status; anschließend Lif lesen, prüfen und erneut schreiben lassen | Der Diff enthält nur fachlich erwartete Änderungen. Beziehungen, ID und Zusatzfelder überstehen beide Schreibwege. |
| Zwei Checkouts mit GitHub-Remote; Änderung stashen, pullen, anwenden, committen und pushen | Der zweite Checkout erhält das tatsächliche Liff mit demselben Inhalt. |
| Ein Epic hat direkte Tasks, eine einseitig gepflegte Blockade und ungeplante Arbeit | Roadmap und Ready-Ansicht stimmen mit Lif überein. Eine eigene Hierarchielogik ist entbehrlich. |

**Prüfstand.** Dateiformat, Projektkonfiguration, Roadmap-Renderer und JSON-Schema wurden am Repository-Stand `4aa30c3` geprüft, die Plugin-Funktionen anhand ihrer Dokumentation. Das Git-Verhalten des Symlinks wurde lokal reproduziert. Obsidian-Rendering, Refresh im geöffneten Vault, TaskNotes-Schreibrunde und geräteübergreifender GitHub-Abgleich sind offene Praxistests.
