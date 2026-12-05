# Weltblick

## Android-Pilot

Weltblick kombiniert internationale RSS-Feeds auf dem Handy. Der Feed zeigt frei zugängliche Artikel nach Veröffentlichungsdatum. **Deutschland** filtert nach erkanntem Deutschlandbezug, **International** zeigt die übrigen Meldungen und **Alle Meldungen** beides. Die 13 Themen reichen von Finanzen und Wirtschaft bis zu Wissenschaft, Technik, Robotik, Software und KI-News. Mehrere Themenfilter können denselben Beitrag erfassen. Der Abruf berücksichtigt die ersten sechs Beiträge je allgemeinem Feed, zusätzliche Treffermeldungen zu Deutschland und alle Beiträge in den speziellen Deutschlandfeeds.

Weltblick prüft den Originalartikel vor Aufnahme und lässt erkannte Bezahlschranken sowie nicht eindeutig zugängliche Texte aus. **Auf Deutsch übersetzen** verarbeitet den frei zugänglichen Artikeltext. Unter **Quellen** findest du die Themenkanäle, den Prüfstatus sowie Direktlinks zu weiteren Wirtschaftsmedien und Primärquellen.

### Internationale Quellen

BBC und The Guardian decken mit mehreren Ressorts die Breite ab. Similarweb führte beide unter den drei meistbesuchten Nachrichten-Websites im Vereinigten Königreich im Juni 2026. CNA, Al Jazeera English, Africanews und Agência Brasil ergänzen die regionale Perspektive. Die Fachquellen werden für ihre Themenabdeckung eingesetzt. NASA ist eine Behördenquelle, GitHub Blog ein Herstellerblog. [Similarweb](https://www.similarweb.com/top-websites/united-kingdom/news-and-media/) · [CNA-RSS](https://www.channelnewsasia.com/rss) · [Africanews](https://www.africanews.com/page/about/) · [NASA-RSS](https://www.nasa.gov/rss-feeds/)

Carbon Brief ergänzt Klima und Energie, ScienceDaily und NASA Forschung, IEEE Spectrum und Ars Technica Technik, The Robot Report Robotik, GitHub Blog Software und TechCrunch KI. BBC Sport und ESPN ergänzen den Sport. Reuters, CNN und Register sind im Quellenverzeichnis als Direktlinks verfügbar. [Carbon Brief](https://www.carbonbrief.org/about-) · [ScienceDaily-RSS](https://www.sciencedaily.com/newsfeeds.htm) · [Guardian-RSS](https://www.theguardian.com/help/feeds)

Die Übersetzung benötigt den Sprachassistenten ab Version 0.2.7 mit vollständig geladenem Gemma-Modell. Gemma läuft lokal im Sprachassistenten. Weltblick lädt die verfügbaren Originaltexte über HTTPS und speichert fertige Übersetzungen lokal auf dem Handy.

Mit **Auf Deutsch übersetzen** legst du den Artikel in die **Warteschlange**. Android kann die gestartete Warteschlange beim App-Wechsel oder ausgeschalteten Display weiter abarbeiten. Bei einem Abbruch endet die Übersetzung am laufenden Textabschnitt. **Erneut einreihen** nimmt den Artikel am Ende der Schlange wieder auf und setzt bei den bereits gespeicherten Abschnitten an.

Der Android-Build liegt unter **android**. `assembleRelease` erzeugt die APK. Für das App-Paar wird derselbe bestehende Android-Signierschlüssel verwendet. Der Build liest ihn über `SPRACHASSISTENT_RELEASE_KEYSTORE` und `SPRACHASSISTENT_RELEASE_PASSWORD`. `assembleReleaseAndroidTest` erzeugt zusätzlich den optionalen Gerätetest für die Gemma-Schnittstelle.

### Heute und Archiv

Beim Start zeigt **Heute** nur Artikel mit dem heutigen Veröffentlichungsdatum (Zeitzone Europe/Berlin). Unter **Suche und Filter → Archiv-Aufbewahrung** entscheidest du zwischen **Aus**, **Automatisch nach 3 Monaten löschen** und **Nur manuell löschen**. Im Automatikmodus zählen drei Kalendermonate ab Veröffentlichung. Ein Wechsel von Manuell zu Automatik fragt vor dem Entfernen älterer Einträge nach. Über den Archivartikel kannst du einzelne Einträge löschen und unter Suche und Filter das ganze Archiv leeren; beides fragt vorher nach. Aus blendet das Archiv nur aus und stoppt die Archivierung, löscht es aber nicht.

Weltblick speichert im Archiv nur bereits geprüfte Artikeldaten wie Titel, Quelle und Link, keine Bilder, Originalvolltexte oder zusätzlichen Übersetzungskopien. Neuaufnahmen stoppen bei ca. 512 KiB Archiv-JSON (UTF-8); bestehende Einträge werden nicht verdrängt. Bereits angefertigte Übersetzungen bleiben separat erhalten. Der Windows-Web-Prototyp bietet einen Zeitraumfilter unter **Prüfung → Artikelsammlung**, ohne die bestehende redaktionelle Sammlung zu verändern.

### Designs

**Design** öffnet die lokale Sammlung. Importiere eine vom gemeinsamen Design Editor exportierte JSON-Datei oder ein älteres flaches Theme, wähle das gewünschte Design und bei Bedarf **Hell**, **Dunkel** oder **System**. Ein × entfernt einen eigenen Import. Leere oder fehlerhafte Dateien ändern das zuletzt gültige Theme nicht. Kopfzeilenverläufe und native Android-Leisten werden separat angewendet. Die Nachrichten- und Übersetzungsdaten bleiben unverändert.
### Sprache und Updates

Über **Sprache** wechselst du zwischen Deutsch (Standard), Englisch, vereinfachtem Chinesisch, Hindi, Spanisch, Arabisch, Französisch, Bengalisch, Portugiesisch, Indonesisch und zusätzlich Russisch. Arabisch spiegelt die Leserichtung der Oberfläche. Die Wahl wird lokal gespeichert. Nachrichtentexte, Quellennamen und eingegebene redaktionelle Texte werden dadurch nicht übersetzt; die vorhandene App-Funktion übersetzt Artikel weiterhin auf Wunsch ins Deutsche. Einige redaktionelle Hinweise und technische Fehlermeldungen des Web-Prototyps können noch auf Deutsch erscheinen.

**Auf Updates prüfen** fragt GitHub nur auf Klick ab. Auf Android lädt **Installieren** die APK erst nach deiner Auswahl und prüft sowohl die GitHub-SHA-256-Prüfsumme als auch Paketnamen, höhere Version und identische Signatur, bevor der Android-Installationsdialog geöffnet wird. Er kann die Berechtigung „Unbekannte Apps installieren“ für Weltblick verlangen. Unter Windows verlinkt die Web-Vorschau nur den GitHub-Release und ersetzt keine Dateien.

## Bisheriger Web-Prototyp

Private, deutschsprachige Presseschau für Windows. Node.js ab Version 22 genügt. Es gibt keine zusätzlichen npm-Pakete.

1. Doppelklick auf **Weltblick-starten.cmd** oder im Projektordner **npm start** ausführen.
2. Den im Startfenster angezeigten localhost-Zugangslink auf dem PC öffnen. Für ein Handy im gleichen Heimnetz den Link mit der IPv4-Adresse des PCs verwenden. Der Zugangslink gewährt Zugriff auf die Prüffunktionen. Weltblick ist für das eigene Heimnetz ausgelegt und verwendet dort HTTP. Wenn Windows nach dem Netzwerkprofil fragt, genügt das private Netz.
3. Unter **Prüfung** einen Themenvorschlag öffnen oder passende Artikel auswählen. Die gemeinsame Aussage auf Deutsch erfassen, die Originale öffnen und den Belegursprung eintragen. Im geprüften Material nach eigenen Beobachtungen, Interviews oder anderen eigenständigen Belegen suchen.
4. **Freigeben** macht die konkrete Aussage auf der Startseite sichtbar. Unter **Quellen** stehen Prüfbelege, Finanzierung und Abrufstatus.

Die laufende App ruft ihre RSS-Quellen zu Beginn und danach alle 30 Minuten ab. Themenvorschläge basieren auf dem zeitlichen Abstand und ähnlichen Begriffen in den englischen Überschriften. Die deutsche Formulierung, die tatsächliche Belegunabhängigkeit und der konkrete Deutschlandbezug werden beim Freigeben redaktionell geprüft. Änderungen, die im Feed sichtbar werden, lösen bei Bedarf eine erneute Prüfung aus. Wenn du eine Korrektur oder einen Rückzug im Original feststellst, kannst du den Artikel in der Prüfansicht sperren. Artikel, die gewöhnlich aus dem RSS-Fenster herausfallen, bleiben gespeichert.

## Quellenprüfung

Der Pilot startet mit The Guardian (Vereinigtes Königreich), France 24 (Frankreich) und CBC News (Kanada). Grundlage sind die verlinkten Eigentums-, Finanzierungs- und Redaktionsunterlagen. Eine Prüfung öffentlicher Unterlagen kann nicht offengelegte Geldflüsse nicht belegen. Begründete neue Ausschlüsse kannst du unter **Quellen** eintragen. Ein ausgeschlossener Anbieter fällt auch aus der Belegwertung heraus.

Die drei Feeds lieferten beim Pilotabruf am 4. Dezember 2026 insgesamt 26 Artikel mit erkennbarem Deutschlandbezug. Die Themenüberschneidung betraf unter anderem Schäden an der deutschen Botschaft in Kyjiw. Die verschiedenen Berichte müssen vor einer Freigabe auf gemeinsame Agenturen oder offizielle Verlautbarungen als alleinige Belegquelle geprüft werden.

Ein historisches Beispiel für die Herkunftsprüfung ist das Bundestagsvotum zum Finanzierungspaket vom 18. März 2025. Die beiden Berichte weisen unterschiedliche Korrespondenten vor Ort aus. Für die enge Kernaussage zum erfolgten Votum zählt, ob beide Redaktionen den Vorgang eigenständig beobachtet oder verifiziert haben. [The Guardian, Kate Connolly in Berlin](https://www.theguardian.com/world/2025/mar/18/german-mps-approve-500bn-spending-boost-to-counter-putin-war-of-aggression) · [France 24, Nick Holdsworth in Berlin](https://www.youtube.com/watch?v=nt3df4At8Oo)

## Lokalbetrieb

Die App speichert Artikel, Meldungen, Quellenstatus und Zugangslink im Ordner **data**. Für eine Sicherung genügt eine Kopie dieses Ordners bei geschlossener App. Für Zugriff nur am PC vor dem Start in PowerShell `$env:WELTBLICK_HOST = '127.0.0.1'` setzen. Der voreingestellte Port ist 4177 und kann über `WELTBLICK_PORT` geändert werden. Tests laufen mit **npm test**.
