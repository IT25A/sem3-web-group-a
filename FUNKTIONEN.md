# draft-space: Übersicht der öffentlichen Funktionen

Dieses Dokument erklärt die öffentlichen Funktionen von Frontend (Angular, TypeScript) und
Backend (C++ mit Crow). Private Hilfsfunktionen sind nur aufgeführt, wenn sie im Backend als
Datei-lokale Funktionen (`static`) eine eigene Aufgabe haben.

## 1. Schnittstelle (REST, Basis-URL `/api`)

Alle Endpunkte außer Registrierung, Anmeldung, E-Mail-Bestätigung und `config` erfordern ein
gültiges Session-Cookie (`session`).

| Methode | Pfad | Zweck | Antworten |
|---|---|---|---|
| POST | `/api/register` | Konto anlegen, Bestätigungsmail senden | 204, 400, 409 |
| POST | `/api/login` | Anmelden, setzt das Session-Cookie | 204, 400, 401, 403 (E-Mail nicht bestätigt) |
| POST | `/api/logout` | Abmelden | 204 |
| GET | `/api/me` | Angemeldeten Benutzer abfragen | 200, 401 |
| POST | `/api/verify-email` | E-Mail mit Token bestätigen | 204, 400 |
| POST | `/api/resend-verification` | Bestätigungsmail erneut senden | 204, 400, 429 |
| GET | `/api/config` | Läuft der Server mit `--debug`? | 200 |
| POST | `/api/debug/verify-email` | Konto ohne Token bestätigen (nur mit `--debug`) | 204, 404 |
| GET | `/api/fs/list?path=` | Eine Ebene des Verzeichnisbaums | 200, 400, 401, 404 |
| POST | `/api/fs/mkdir` | Ordner anlegen | 204, 400, 404, 409 |
| DELETE | `/api/fs/entry?path=` | Datei oder Ordner (samt Inhalt) löschen | 204, 400, 404 |
| PUT | `/api/fs/upload?path=&offset=&total=` | Ein Chunk einer Datei hochladen | 200, 400, 404, 409, 413 |
| GET | `/api/fs/download?path=` | Datei laden, mit `Range`-Header als Chunk (206) | 200, 206, 404, 416 |

---

## 2. Frontend (Angular)

### 2.1 `auth/auth.service.ts`: `AuthService`

Hält den Anmeldezustand und kapselt die Aufrufe der Benutzer-Endpunkte.

- `user` (Signal): Name des angemeldeten Benutzers, `null` wenn nicht angemeldet.
- `pendingUsername` (Signal): Benutzer, dessen E-Mail noch bestätigt werden muss (frisch registriert oder beim Login abgewiesen).
- `login(username, password)`: sendet `POST /api/login`. Ergebnis `'ok'`, `'invalid'` (401), `'unverified'` (403) oder `'error'`. Bei Erfolg wird `user` gesetzt.
- `register(username, email, password)`: sendet `POST /api/register`. Ergebnis `'ok'`, `'taken'` (409), `'invalid'` (400) oder `'error'`. Bei Erfolg wird `pendingUsername` gesetzt.
- `verifyEmail(token)`: sendet `POST /api/verify-email`; `true`, wenn der Token gültig war.
- `resendVerification()`: fordert für `pendingUsername` eine neue Mail an. Ergebnis `'ok'`, `'wait'` (429, zu schnell) oder `'error'`.
- `isDebug()`: fragt `GET /api/config`, ob der Server im Debug-Modus läuft.
- `simulateVerification()`: nur im Debug-Modus; bestätigt `pendingUsername` ohne Token über `POST /api/debug/verify-email`.
- `logout()`: sendet `POST /api/logout` und setzt `user` auf `null`.
- `checkSession()`: fragt `GET /api/me`, ob das Cookie noch gültig ist, und setzt `user` entsprechend. Wird nach einem Neuladen der Seite gebraucht, weil der Zustand nur im Speicher liegt.

### 2.2 `auth/auth.guard.ts`

- `authGuard`: Route-Guard. Lässt die Navigation zu, wenn `user` gesetzt ist oder `checkSession()` gelingt, sonst Weiterleitung auf `/login`.

### 2.3 `workspace/workspace.service.ts`: `WorkspaceService`

Zugriff auf die Dateien-Endpunkte. Hoch- und Herunterladen laufen in Chunks von 512 KiB.

- `list(path)`: Einträge (Name, Typ, Größe) einer Ordner-Ebene, `""` ist die Wurzel.
- `mkdir(path)`: legt einen Ordner an; der übergeordnete Ordner muss existieren.
- `remove(path)`: löscht eine Datei oder einen Ordner samt Inhalt.
- `upload(file, dir, onProgress)`: lädt eine Datei Chunk für Chunk hoch (`PUT` mit `offset` und `total`). Bei 409 setzt es an der vom Server genannten Position fort, bei Netzwerkfehlern wiederholt es einen Chunk bis zu dreimal. Eine vorhandene Datei gleichen Namens wird überschrieben.
- `download(path, name, size, onProgress)`: lädt eine Datei mit HTTP-Range-Anfragen stückweise, setzt sie im Browser zusammen und startet den Download.
- `readText(path)`: liest eine Textdatei in Chunks und gibt Text und Größe zurück. Wirft `FileTooLargeError` (über 1 MiB) oder `NotTextFileError` (kein gültiges UTF-8).
- `saveText(path, text)`: speichert Text als Datei (nutzt `upload`, überschreibt eine vorhandene Datei).

### 2.4 `workspace/recent-files.service.ts`: `RecentFilesService`

Speichert pro Benutzer die zuletzt im Editor geöffneten Dateien im `localStorage` (bis zu 10 Einträge).

- `files` (Signal): die gespeicherte Liste, neueste zuerst.
- `load()`: liest die Liste des angemeldeten Benutzers (Read).
- `record(file)`: trägt eine geöffnete Datei ein (Create); war sie schon da, wandert sie nach oben und Größe und Zeit werden aktualisiert (Update).
- `remove(path)`: entfernt einen Eintrag (Delete).
- `clear()`: leert die Liste (Delete).

### 2.5 `shared/markdown.ts`

- `renderMarkdown(source)`: wandelt Markdown in HTML um; Code-Blöcke färbt highlight.js ein. Das Ergebnis wird mit `[innerHTML]` gebunden, wobei Angular gefährliche Inhalte entfernt.

### 2.6 `pages/editor/unsaved-changes.guard.ts`

- `unsavedChangesGuard`: fragt beim Verlassen einer Seite mit ungespeicherten Änderungen nach (Dialog).

### 2.7 Komponenten (Seiten)

**`App` (`app.ts`)**
- `logout()`: meldet ab und leitet auf `/login` weiter.

**`Login` (`pages/login/login.ts`)**
- `submit()`: ruft `AuthService.login()` auf. Bei Erfolg weiter zu `/`, bei falschen Daten Fehlermeldung, bei nicht bestätigtem Konto weiter zu `/check-email`.

**`Register` (`pages/register/register.ts`)**
- `submit()`: prüft Benutzername, E-Mail und Passwort im Browser und ruft dann `AuthService.register()` auf; bei Erfolg weiter zu `/check-email`.

**`CheckEmail` (`pages/check-email/check-email.ts`)**
- `ngOnInit()`: fragt, ob der Debug-Modus aktiv ist (zeigt dann den Button "Simulate email verification").
- `resend()`: fordert eine neue Bestätigungsmail an und zeigt das Ergebnis.
- `simulate()`: bestätigt das Konto im Debug-Modus ohne Token und leitet zur Anmeldung weiter.

**`Verify` (`pages/verify/verify.ts`)**
- `ngOnInit()`: liest den Token aus `?token=` und ruft `AuthService.verifyEmail()` auf; zeigt Erfolg oder Fehler.

**`Home` (`pages/home/home.ts`)**
- `ngOnInit()`: lädt die zuletzt geöffneten Dateien.
- `folderOf(path)`: gibt den Ordner einer Datei für die Anzeige zurück (`/projekte` oder `/`).

**`About` (`pages/about/about.ts`)**
- Reine Erklärseite ohne Funktionen.

**`Workspace` (`pages/workspace/workspace.ts`)**
- `ngOnInit()`: lädt die oberste Ebene und klappt bei `?path=` den Pfad auf.
- `selectRoot()`: wählt die Wurzel als Zielordner.
- `toggle(node)`: wählt einen Ordner als Zielordner und klappt ihn auf oder zu (lädt Unterordner beim ersten Aufklappen).
- `onFiles(event)`: lädt die im Dateidialog gewählten Dateien in den Zielordner hoch und zeigt den Fortschritt.
- `download(node)`: lädt eine Datei herunter.
- `createFolder()`: legt im Zielordner einen Ordner mit dem eingegebenen Namen an.
- `remove(node)`: löscht nach Rückfrage eine Datei oder einen Ordner samt Inhalt.
- `formatSize(bytes)`: formatiert eine Größe für die Anzeige (`1.5 MB`).

**`Editor` (`pages/editor/editor.ts`)**
- `ngAfterViewInit()`: lädt die Datei aus `?path=` und erstellt den CodeMirror-Editor mit Highlighting nach Dateiendung.
- `ngOnDestroy()`: räumt den Editor auf.
- `hasUnsavedChanges()`: `true`, wenn es ungespeicherte Änderungen gibt (wird vom Guard gefragt).
- `onBeforeUnload(event)`: warnt beim Schließen oder Neuladen des Tabs bei ungespeicherten Änderungen.
- `save()`: speichert den Text in die Datei (Button oder Strg/Cmd+S).

---

## 3. Backend (C++, Crow)

### 3.1 `DataService` (`DataService.h/.cpp`)

Zugriff auf die MySQL-Datenbank (Document Store, X DevAPI). Alle Zugriffe sind durch einen Mutex geschützt, weil eine `mysqlx::Session` nicht thread-sicher ist. Verbindungsdaten kommen aus den Umgebungsvariablen `DB_HOST`, `DB_USER`, `DB_PASSWORD`.

- `init()`: legt die Collections `my_collection`, `users` und `email_tokens` an, falls sie fehlen, und einen eindeutigen Index auf `username`.
- `getCollection()`: liefert die Test-Collection `my_collection`.
- `findUser(username)`: liefert `UserRecord` (Passwort-Hash, E-Mail, verifiziert) oder nichts. Benutzer ohne Feld `verified` gelten als verifiziert.
- `createUser(username, email, passwordHash, verified)`: legt einen Benutzer an; `false`, wenn Benutzername oder (nicht leere) E-Mail schon vergeben sind.
- `setVerified(username)`: markiert ein Konto als verifiziert.
- `storeVerificationToken(username, tokenHash, expires)`: speichert den Hash eines Bestätigungstokens mit Ablaufzeit (Sekunden seit 1970) und löscht vorher alte Tokens des Benutzers.
- `consumeVerificationToken(tokenHash)`: sucht einen gültigen, nicht abgelaufenen Token, verifiziert den Benutzer und löscht den Token; `false`, wenn er unbekannt oder abgelaufen ist.

### 3.2 `SessionStore` (`SessionStore.h`)

Sessions im Speicher (gehen bei einem Neustart verloren). Gültigkeit: 24 Stunden (`LIFETIME_SECONDS`).

- `create(username)`: erzeugt einen zufälligen Token (32 Bytes, als 64 Hex-Zeichen) und gibt ihn zurück.
- `get(token)`: liefert den Benutzernamen oder nichts; abgelaufene Sessions werden dabei gelöscht.
- `remove(token)`: beendet eine Session (Abmelden).

### 3.3 `main.cpp`

- `main(argc, argv)`: initialisiert libsodium und libcurl, liest `--debug`, startet die Datenbank, registriert alle Routen und startet den Server auf Port 8080. Mit `./server adduser <name> <passwort>` legt es stattdessen einen bereits verifizierten Benutzer an.
- `getCookie(req, name)`: liest den Wert eines Cookies aus der Anfrage (leer, wenn nicht vorhanden).
- `sessionCookie(token)`: baut den `Set-Cookie`-Wert (HttpOnly, SameSite=Strict, Path=/, 24 Stunden).
- `isString(body, key)`: prüft, ob ein JSON-Feld existiert und ein String ist.
- `validUsername(u)`: 3 bis 32 Zeichen aus Buchstaben, Zahlen, `_`, `.`, `-`.
- `validPassword(p)`: 8 bis 128 Zeichen.
- `validEmail(e)`: höchstens 254 Zeichen, nur sichtbares ASCII ohne `< > " , ;`, genau ein `@` und ein Punkt dahinter (schützt auch vor Header-Injektion in der Mail).
- `normalizeEmail(e)`: entfernt Leerzeichen am Rand und macht Kleinbuchstaben.
- `hashPassword(pw)`: Argon2-Hash mit libsodium (`crypto_pwhash_str`), oder nichts bei einem Fehler.
- `randomHex(bytes)`: zufällige Bytes als Hex-String.
- `sha256Hex(in)`: SHA-256 als Hex-String (für Token-Hashes).
- `sendVerificationEmail(email, link)`: sendet die Mail per SMTP über libcurl an `SMTP_HOST:SMTP_PORT` (Standard 1025, Absender `MAIL_FROM`). Ohne `SMTP_HOST` wird der Link nur ins Log geschrieben. Gibt zurück, ob es geklappt hat.
- `startVerification(ds, username, email)`: erzeugt einen Token, speichert dessen Hash (24 Stunden gültig) und verschickt den Link `PUBLIC_URL/verify?token=...`.
- `addUser(ds, user, pw)`: Kommandozeilen-Befehl zum Anlegen eines verifizierten Benutzers.
- `serveStatic(relative, res)`: liefert eine Datei aus dem Build-Ordner (`STATIC_DIR`) oder, wenn es sie nicht gibt, `index.html`, damit Angulars Router URLs wie `/workspace` auflösen kann. Prüft, dass der Pfad im Ordner bleibt.

`Cooldown` (in `main.cpp`):
- `allow(key, seconds = 60)`: `true`, wenn für diesen Schlüssel in den letzten `seconds` Sekunden keine Anfrage erlaubt wurde, und merkt sich die Zeit. Schützt das erneute Senden von Bestätigungsmails.

### 3.4 `Workspace.h` (Namespace `workspace`)

Dateien pro Benutzer im Ordner `WORKSPACE_DIR` (Standard `data/workspaces`), Unterordner `u_<benutzername>`.

- `registerRoutes(app, sessions)`: registriert die fünf `/api/fs/...`-Routen (siehe Abschnitt 1). Upload: Chunks müssen der Reihe nach kommen, `offset=0` beginnt neu, ein falscher Offset ergibt 409 mit der erwarteten Position; geschrieben wird in `.uploads/<hash>.part` und nach dem letzten Chunk umbenannt. Download: mit `Range: bytes=a-b` ein Chunk (höchstens 4 MiB, Antwort 206), ohne Header die ganze Datei. Höchstgröße einer Datei: 512 MiB.
- `validName(n)`: gültiger Datei- oder Ordnername (1 bis 255 Zeichen, kein führender Punkt, kein `/` oder `\`, keine Steuerzeichen). Das schließt `..` aus.
- `parsePath(s)`: zerlegt `a/b/c` in Namen und prüft jeden (höchstens 16 Ebenen); leerer Pfad ist die Wurzel; ungültig ergibt nichts.
- `joinParts(parts)`: setzt Namen wieder zu `a/b/c` zusammen.
- `resolve(user, parts)`: Dateisystempfad im Benutzerordner; legt den Benutzerordner an, falls er fehlt.
- `parseU64(s)`: wandelt eine Dezimalzahl aus einem Query-Parameter sicher in eine Zahl um (nichts bei ungültiger Eingabe).
- `partName(path)`: Dateiname der Zwischendatei eines Uploads (SHA-256 des Pfads + `.part`).
- `percentEncode(s)`: kodiert einen Dateinamen für den `Content-Disposition`-Header.
- `json(code, body)`: baut eine JSON-Antwort.
- `readCookie(req, name)`: wie `getCookie` in `main.cpp`.
- `baseDir()`, `fsMutex()`: Speicherort bzw. Mutex für alle Änderungen am Dateisystem.
