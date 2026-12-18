# Familien-App Scarpatetti

Eine kleine Web-App für Termine, Stundenpläne, Einkauf, To-dos und Schatztruhen. Sie läuft auf GitHub Pages (kostenlos), speichert die Daten in Firebase und holt Termine aus Einladungen per Gmail.

Passwörter gehören **nur** in die Skripteigenschaften von Apps Script (Schritt 5), **nie** in den Code und nie in GitHub.

## 1. GitHub: Seite veröffentlichen

1. Auf github.com einloggen und oben rechts **+ › New repository** wählen. Name: `familien-app`. Sichtbarkeit: **Public**. GitHub Pages ist im kostenlosen Tarif nur für öffentliche Repositories verfügbar. Bei einem öffentlichen Repository sind die Vornamen und der Familienname (in `js/config.js`, `apps-script/Code.gs`, den README-Beispielen, im Manifest und in der Gmail-Adresse) für alle sichtbar; Passwörter stehen nirgends im Code (siehe oben). Nicht hochladen sollst du nur `docs/` (ausführliches Konzept) und `tools/` (nächster Schritt). **Create repository**.
2. **uploading an existing file** wählen und alle Dateien und Ordner dieses Projekts hineinziehen (oder per `git push`), **ausser `docs/` und `tools/`**: `docs/` enthält das ausführliche Konzept der Familie (Entwurfsunterlagen), `tools/` wird nur zum Erzeugen der Symbole gebraucht. Ebenfalls nicht nötig: `tests/` und `.superpowers/`. **Commit changes**.
3. **Settings › Pages › Build and deployment › Deploy from a branch**. Branch `main`, Ordner `/ (root)`, **Save**.
4. Nach ein bis zwei Minuten steht oben auf der Seite die Adresse, z. B. `https://DEINNAME.github.io/familien-app/`. Diese Adresse brauchst du weiter unten.

## 2. Firebase: Adresse freigeben

1. console.firebase.google.com › Projekt `familie-scarpatetti-app`.
2. **Authentication › Einstellungen › Autorisierte Domains › Domain hinzufügen**.
3. `DEINNAME.github.io` eintragen (ohne `https://` und ohne Pfad). **Hinzufügen**.

## 3. Firestore: Regeln veröffentlichen

Schon eingerichtet (Sandro hat das gemacht), hier nur zur Kontrolle: Authentication hat den Anbieter **E-Mail/Passwort** aktiv, der Familien-Benutzer existiert, und die Firestore-Datenbank steht in `europe-west6` (Zürich).

1. **Firestore Database › Regeln**.
2. Den Inhalt von `firestore.rules` einfügen.
3. Im Text `FAMILIEN-EMAIL` durch die E-Mail-Adresse des Familien-Logins ersetzen (die, mit der ihr euch in der App anmeldet). Die Adresse **ausschliesslich in Kleinbuchstaben** schreiben, auch wenn sie im Login anders geschrieben wird: Firebase meldet sie in Kleinbuchstaben.
4. **Veröffentlichen**.

## 4. Gmail-Konto für Einladungen

Im Konto `familie.scarpatetti.app@gmail.com`:

1. Google Kalender öffnen › Zahnrad › **Einstellungen**.
2. **Einstellungen für Termine › Einladungen zu meinem Kalender hinzufügen › Von allen**.
3. **Allgemein › Zeitzone › Zeitzone** (Zeitzone des Kalenders) auf **(GMT+01:00) Zürich** stellen. Sonst rutschen ganztägige Einladungen auf den falschen Tag.

Das Skript meldet sich mit dem Familien-Login an (siehe Schritt 5), es braucht keinen zweiten Firebase-Benutzer.

## 5. Apps Script einrichten

1. Mit `familie.scarpatetti.app@gmail.com` auf script.google.com anmelden › **Neues Projekt**.
2. Den Inhalt von `apps-script/Code.gs` einfügen und speichern.
3. **Projekteinstellungen** (Zahnrad) › **Zeitzone** auf **(GMT+01:00) Zürich** stellen (Zeitzone des Skripts; wichtig für ganztägige Einladungen). Dann **Skripteigenschaften › Skripteigenschaft hinzufügen**. Diese fünf eintragen:
   - `FB_API_KEY`: der `apiKey` aus `js/config.js`
   - `FB_PROJECT`: `familie-scarpatetti-app`
   - `FB_EMAIL`: E-Mail des Familien-Logins
   - `FB_PASSWORD`: Passwort des Familien-Logins
   - `MAILS`: E-Mail-Adressen der Personen, z. B. `{"claudia@beispiel.ch":"C","sandro@beispiel.ch":"S"}`
   - `CALENDAR_ID` (nur nötig, wenn das Skript **nicht** im App-Konto läuft, z. B. weil Google dort Apps Script sperrt): `familie.scarpatetti.app@gmail.com`. Dafür im App-Konto unter Kalender › Einstellungen › «Für bestimmte Personen freigeben» das Konto eintragen, in dem das Skript läuft (Berechtigung «Alle Termindetails sehen»), und dort die Einladung zum Kalender annehmen.
4. Oben die Funktion `setup` wählen › **Ausführen**. Die Berechtigungen bestätigen (Erweitert › Zugriff erlauben). Das legt einen Trigger an, der alle 15 Minuten läuft und Termine von gestern bis in 120 Tage abgleicht.
5. Danach einmal von Hand testen: Funktion `syncInvites` wählen › **Ausführen**, dann unter **Ausführungen** prüfen, dass der Lauf ohne Fehler endet.
6. Von einem privaten Konto eine Testeinladung «Nino: Test» an `familie.scarpatetti.app@gmail.com` schicken, `syncInvites` nochmals ausführen und prüfen, dass der Termin in der App bei Nino erscheint.

## 6. Auf iPhone und iPad installieren

1. Die Adresse aus Schritt 1 in **Safari** öffnen und anmelden.
2. **Teilen › Zum Home-Bildschirm**. **Hinzufügen**.
3. Die App vom Home-Bildschirm aus öffnen und **dort nochmals anmelden** (die Anmeldung aus Safari gilt für die Home-Bildschirm-App nicht), dann die App schliessen und **ein zweites Mal mit Internet öffnen**. Erst dann ist alles für den Start ohne Netz gespeichert.
4. Die App startet danach wie eine normale App, auch ohne Netz (neue Daten erscheinen erst wieder mit Internet).

## 7. So wird sie benutzt

- Einladung aus dem Kalender an `familie.scarpatetti.app@gmail.com` schicken.
- Für wen der Termin gilt, steht im Betreff: «Nino: Zahnarzt» oder «Mami + Nino: Elternabend». Ohne Namen fragt die App beim nächsten Öffnen nach.
- Der Termin erscheint nach kurzer Zeit in der App.

## Knopf «Termine abholen» einrichten

Ohne diesen Schritt kommen neue Einladungen wie bisher nach etwa 15 Minuten. Mit dem Knopf holt die App sie sofort ab.

1. In Apps Script (im Skript-Konto) oben die Funktion `createSyncKey` wählen und **Ausführen**. Der Schlüssel wird gespeichert und unter **Ausführungen** im Protokoll angezeigt. Ihn kopieren.
2. **Bereitstellen › Neue Bereitstellung**, Typ **Web-App**, **Ausführen als: Ich**, **Zugriff: Jeder** (zwingend: sonst kann der Knopf das Skript nicht starten; geschützt wird der Link durch den Schlüssel), dann **Bereitstellen** und die **Web-App-URL** kopieren.
3. In der App unten auf **Familie & Fotos** tippen, bei «Termine sofort abholen» den Link `<URL>?key=<Schlüssel>` einfügen und **Speichern**. Bei «Heute» und «Woche» erscheint nun der runde Knopf «Termine abholen».

Nach jeder Änderung am Skript: **Bereitstellen › Bereitstellungen verwalten › Bearbeiten › Version: Neue Version**, sonst läuft die Web-App noch mit dem alten Code. Der Schlüssel schützt den Link: nicht weitergeben.

## Updates

Mit Internet lädt die App immer die neueste Version. Ohne Internet benutzt sie die zuletzt gespeicherte Kopie. Nach einer Änderung der Dateien auf GitHub genügt es, die App zu schliessen und neu zu öffnen (GitHub Pages braucht nach dem Hochladen ein bis zwei Minuten).

## Für Entwickler

Nach Änderungen an den Dateien in `sw.js` die Versionsnummer erhöhen (z. B. `familie-v4` › `familie-v5`) und neu hinzugekommene Dateien in die Liste `SHELL` eintragen. Alte Zwischenspeicher werden dann beim Start gelöscht.

## Wenn etwas nicht geht

- **Anmeldung klappt nicht:** Ist `DEINNAME.github.io` bei den Autorisierten Domains (Schritt 2)? Steht in den Regeln die richtige E-Mail statt `FAMILIEN-EMAIL` (Schritt 3)?
- **Einladungen kommen nicht an:** In Apps Script unter **Ausführungen** das Protokoll lesen. Skripteigenschaften auf Tippfehler prüfen (besonders `MAILS` als gültiges JSON mit doppelten Anführungszeichen). Ist Schritt 4 «Von allen» gesetzt?
- **Einladung kommt ohne Titel an:** Im App-Konto unter Kalender › Einstellungen › Freigabe die Berechtigung für das Skript-Konto auf «Änderungen an Terminen vornehmen» stellen (private Termine zeigen sonst nur «beschäftigt»).
- **Rotes Banner «Keine Verbindung zu den Daten»:** Anmeldung und Firestore-Regeln prüfen (Schritt 3, E-Mail in Kleinbuchstaben).
- **Banner «Zu viele Zugriffe heute»:** Das kostenlose Tagesbudget von Firestore ist aufgebraucht; es füllt sich am nächsten Tag wieder auf.
- **Hinweis «Offline»:** Kein Internet oder Daten nur aus dem Zwischenspeicher; Änderungen werden später abgeglichen.
- **Alte Version sichtbar:** App einmal ganz schliessen und neu öffnen.
