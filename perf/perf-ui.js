/* Start- und Landestreckenrechner EDSF – Kurzzeile unter der Briefing-Ampel (<details id="perf-box">, Text in
   #perf-teaser-text) und Karte #perf-card / #perf-content darin (Datenschema 2 und 3).
   Fork der LSZK-Anzeige (LSZK-Webcams, perf/perf-ui.js VERSION 7) für EDSF Hütten-Hotzenwald, 20.11.2026.
   Liest window.EDSF_WX (vom Wetterteil der Seite gesetzt, Station EDSF) und bekommt Updates über
   window.EdsfPerf.update(wx). Lädt perf/aircraft/index.json, die gewählte Flugzeugdatei und
   perf/airfields/<data-airfield>.json, rechnet mit window.PerfCore (perf/perf.js) und schreibt Kurzzeile und Karte aus
   einem Modell (buildModel, eine Rechnung). In #perf-content legt das Skript #perf-sel (Auswahl, nur bei geänderter
   Liste neu geschrieben), #perf-mass (Kennzeichen und Feld für das Abfluggewicht, nur bei anderem Muster oder neu
   geladenen Daten neu geschrieben, sonst bleibt das Feld derselbe Knoten) und #perf-body (Karteninhalt) an. Auf- und
   Zuklappen merkt sich edsf-perf-open.
   Abfluggewicht: Vorgabe ist das Höchstgewicht. Eine Eingabe gilt nur im Speicher der Seite (kein localStorage) und
   fällt beim Musterwechsel und beim Tageswechsel (Ortszeit EDSF) zurück auf das Höchstgewicht. Gerechnet wird der Start
   zwischen den AFM-Tabellen interpoliert (massRead «linear»; sonst die Tabelle für das nächsthöhere Gewicht), unter der
   leichtesten Tabelle mit dieser; die Landung mit dem maximalen Landegewicht oder, wenn das AFM Landetabellen für
   mehrere Gewichte hat, mit demselben Gewicht. Ist der Start nicht möglich, nennt die Karte je Piste, bis zu welchem
   Gewicht er laut AFM möglich wäre (nicht bei nasser Piste ohne AFM-Wert).
   Beim Hineingehen ins Feld ist sein Inhalt markiert. Mit Fokus ist ein Text, der durch Weitertippen noch gültig werden
   kann (leer, oder nur Ziffern unter der Untergrenze), kein Fehler: Es gilt das zuletzt übernommene gültige Gewicht.
   Beim Verlassen die volle Prüfung: leer heisst Höchstgewicht, unter der Untergrenze Fehler.
   Fehlen Box und Kurzzeile, erscheint nur die Karte.
   Die Kurzzeile zeigt Muster, Piste und die Rollstrecke für Start und Landung; die Farbe der Zahl folgt dem
   schlimmsten Fall der Karte. Nässe und Hinweise stehen nur in der aufgeklappten Karte.
   Grundsatz: lieber kein Wert als ein falscher. Ohne gültige, frische Messwerte keine Zahlen, auch nicht in der
   Kurzzeile.
   Gezeigt wird nur die Piste mit Gegenwind. Nass gilt die Piste nur bei Regen laut Station EDSF (Regenrate > 0,
   Entscheid des Benutzers vom 20.11.2026); eine Meldung zum Pistenzustand gibt es für EDSF nicht. Fehlt der Regenwert,
   ist der Pistenzustand unbekannt: trocken gerechnet, mit Hinweis.
   VERSION 9: Kartentexte kurz und prägnant (Wunsch des Benutzers vom 20.11.2026, Vorgabe texte-kurz.md); Zahlen,
   Rechnung, Kurzzeile, Farben und Zustände unverändert.
   VERSION 10: Ablesung im Rechenweg als Tabellenausschnitt wie im AFM (Wunsch des Benutzers vom 21.11.2026, Variante A):
   die Eingabe blau als Zeile bzw. Spalte zwischen den zwei Tabellenwerten, im Schnittpunkt fett der Wert dafür.
   VERSION 11 (Wünsche des Benutzers vom 21.11.2026): Std als erklärender Satz über dem Ausschnitt (Variante C); «≈» auch bei
   Werten, die erst ab der achten Nachkommastelle von vier Stellen abweichen (Gewichtszeilen).
   VERSION 12 (Wunsch des Benutzers vom 28.12.2026): Die Druckhöhe in der Zeile Messwerte und bei den Eingaben im
   Rechenweg ist ein Knopf mit "?" und öffnet das Fenster #pa-modal der Seite mit ihrer Herleitung (paHelpHtml, dieselben
   Zahlen wie die Karte). Fehlt das Fenster (alte Seite aus dem Cache), bleibt sie reiner Text.
   VERSION 13 (Wunsch des Benutzers vom 28.12.2026): Bei der Landung heisst die zweite Strecke "gesamt ab 15 m Höhe" statt
   "über 15 m" (sie wurde als zweite Rollstrecke gelesen) und der Rechenweg nennt den Flug bis zum
   Aufsetzen als eigene Zeile (flightRows). Der Start, die Zahlen und die Farben sind unverändert.
   Browser: window.EdsfPerf = { update, version, _tick }. Node: reine Funktionen für die Tests.
   VERSION 14 (Wunsch des Benutzers vom 29.12.2026): Im Rechenweg stehen die Spaltentitel bei Start und Landung direkt über
   den Werten statt über dem Tabellenausschnitt (colsRow), nach jedem Ausschnitt neu. Zahlen und Texte sind unverändert.
   VERSION gleich dem ?v= in index.html und in perf/perf.js halten.
   Browsercode in ES2015, ohne Optional Chaining, Nullish Coalescing und Lookbehind. */
(function (root, factory) {
  var isNode = typeof module === 'object' && module && module.exports;
  var core = isNode ? require('./perf.js') : (root && (root.PerfCore || root.LszkPerfCore));
  var api = factory(core);
  if (isNode) module.exports = api;
  else api.boot(root);
}(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';

  var VERSION = 14;

  var STALE_MIN = 45;          // Messwerte älter: keine Zahlen
  var FUTURE_MIN = 5;          // Messzeit weiter in der Zukunft: keine Zahlen
  var RETRY_MS = 60000;        // neuer Ladeversuch der Daten frühestens nach 60 s
  var TICK_MS = 60000;         // Alter neu rechnen
  var STORE_KEY = 'edsf-perf-aircraft';
  var OPEN_KEY = 'edsf-perf-open';     // '1' = Kurzzeile aufgeklappt; zugeklappt: Schlüssel entfernt (Standard zu)
  var TZ = 'Europe/Berlin';            // Ortszeit EDSF, wie AI_TZ in index.html
  var LABEL_MAX = 60;
  var MASS_DEBOUNCE_MS = 700;  // Abfluggewicht: nach so viel Ruhe beim Tippen rechnen (kein Fehler bei «1», «10», «105»)
  var MASS_SELECT_MS = 1000;   // mouseup und click so lange nach Beginn des Antippens gehören noch zum Hineingehen ins Feld
  var NBSP = ' ';         // geschütztes Leerzeichen in reinen Texten (Fehlertext des Gewichtsfelds)
  // Entscheid des Benutzers offen: «Richtwert AFM» sichtbar in der Kurzzeile (direkt nach dem Kopf, nur wenn mindestens
  // eine Phase eine Zahl zeigt).
  // Ausgeliefert aus. Umschalten = diese Zeile und den Test der ausgelieferten Stellung in tests/perf-teaser.test.js ändern.
  var TEASER_AFM_TAG = false;

  var TEXT = {
    noData: 'Keine aktuellen Messwerte – keine Berechnung.',
    dataError: 'Flugzeug- oder Platzdaten fehlen – keine Berechnung.',
    internal: 'Rechenfehler – keine Berechnung.',
    loading: 'Lade Flugzeug- und Platzdaten …',
    noHeadwindRunway: 'Keine Piste mit Gegenwind – keine Berechnung.',
    // Pflichthinweis am Fuss der Karte, in jedem Zustand und ohne Aufklappen sichtbar (Wortlaut unverändert)
    advice: 'Die Werte sind nur ein Anhaltspunkt. Für die Flugvorbereitung in jedem Fall das AFM der Maschine heranziehen.',
    selectLabel: 'Flugzeug wählen',
    calm: 'Windstill (unter 1 kt): beide Pisten ohne Wind gerechnet, mit Rückenwind länger.',
    noDirection: 'Windrichtung fehlt (über 3 kt) – keine Berechnung.',
    nodir: 'Ohne Windrichtung: beide Pisten ohne Wind gerechnet, mit Rückenwind länger.',
    cross: 'Wind quer: beide Pisten ohne Wind gerechnet, mit Rückenwind länger.',
    // Pistenzustand EDSF: keine Meldung, nass nur bei Regen laut Station (Entscheid 20.11.2026)
    dry: 'Trocken gerechnet (Station: kein Regen).',
    unknown: 'Regenwert fehlt: trocken gerechnet, Pistenzustand unbekannt.',
    reserve: 'Tau und Nässe nach Regen erkennt die Karte nicht.',
    // Landung fehlt im AFM (E6): Pistenblock («Landung: kein AFM-Wert.») und Rechenweg
    noLanding: 'kein AFM-Wert',
    // Faustregel (E8, Entscheid 20.11.2026): Kasten in der Karte und Kopf der Zeilen im Rechenweg
    ruleHead: 'Faustregel UK CAA, nicht aus dem AFM',
    ruleText: 'AFM-Werte nur für Meereshöhe und 15&nbsp;°C.',
    ruleStepHead: 'Faustregel UK CAA (nicht AFM)',
    // Lesehilfe am Ende des Rechenwegs (kurz, Wunsch 20.11.2026), dazu höchstens ein Zusatz je Muster (readingText)
    calcLinear: 'Linear interpoliert; unter der Tabelle gilt der kleinste Wert, darüber gibt es keinen.',
    calcNextHigher: 'Nächsthöherer Tabellenwert; unter der Tabelle gilt der kleinste Wert, darüber gibt es keinen.',
    calcMixed: 'Linear bzw. nächsthöherer Tabellenwert; unter der Tabelle gilt der kleinste Wert, darüber gibt es keinen.',
    calcRound: 'Immer zur längeren Strecke gerundet.',
    calcLimits: 'Nicht berücksichtigt: Pistenneigung, Sicherheitszuschlag.',
    calcStd: 'Std = Standardtemperatur der AFM-Tabelle.',
    calcRule: 'Höhe und Temperatur nach Faustregel UK CAA.',
    // Zeilen im Rechenweg: Gegenwind ohne AFM-Korrektur, nass ohne AFM-Wert
    calcNoWindRule: 'Gegenwind: nicht angerechnet (kein AFM-Wert)',
    calcNoWet: 'nass: kein AFM-Wert, ohne Zuschlag',
    // Legende über dem Tabellenausschnitt (VERSION 10), nach «AFM-Tabelle in m: »; blau ist auch eine direkt abgelesene
    // Zeile oder Spalte (genau auf einem Tabellenwert, unter der Tabelle, über dem grössten Tabellenwind)
    calcAfm: 'oben Rollstrecke, unten über 15&nbsp;m, blau die Eingabe oder der abgelesene Wert',
    // Landung: die zweite Strecke gilt aus 15 m Höhe bis zum Stillstand, sie ist keine zweite Rollstrecke (VERSION 13)
    calcAfmLanding: 'oben Rollstrecke, unten gesamt ab 15&nbsp;m Höhe, blau die Eingabe oder der abgelesene Wert',
    landTotal: 'gesamt ab 15&nbsp;m Höhe',
    startTotal: 'über 15&nbsp;m',   // Spaltentitel beim Start
    landTotalBr: 'gesamt ab<br>15&nbsp;m Höhe',   // als Spaltentitel und unter der Zahl: fester Umbruch, sonst wird die Spalte zu breit
    landFlight: 'davon Flug ab 15&nbsp;m Höhe bis zum Aufsetzen',
    landSameRoll: 'Die Rollstrecke ist in beiden Werten dieselbe.',
    // Fenster zur Druckhöhe (paHelpHtml): ohne Rechnung, warum die Handrechnung leicht abweichen kann, wofür die Zahl dient
    paNone: 'Keine aktuellen Messwerte',
    paHandDiff: 'Gerechnet wird mit ungerundeten Zahlen, darum weicht die Handrechnung mit den angezeigten Stellen hier leicht ab.',
    paUse: 'Die Druckhöhe ist die Höhe, die der Höhenmesser anzeigt, wenn er auf 1013&nbsp;hPa eingestellt ist. Mit ihr und der ' +
      'Temperatur liest man die AFM-Tabellen oder rechnet die Faustregel. Nicht die Dichtehöhe nehmen, sonst zählt die Temperatur doppelt.',
    // Abfluggewicht: Beschriftung des Felds, Fehlertexte (reiner Text, ohne HTML; Über- und Untergrenze mit Zahlen in
    // parseMass) und Sätze der Zeile «Start … nicht möglich» je Piste
    massLabel: 'Abfluggewicht in kg',
    massEmpty: 'Bitte Gewicht in kg eingeben.',
    massNotInt: 'Bitte ganze kg eingeben, z. B. 1050.',
    limitMinimum: 'mit Mindestzuschlag',
    limitLowest: 'Für weniger Gewicht hat das AFM keine Tabelle.',
    limitWet: 'Ob mit weniger Gewicht möglich, ist nass offen: kein AFM-Wert.',
    limitNoValue: 'Für weniger Gewicht gibt es keinen Wert.'
  };

  // Kurzzeile unter der Ampel: Zustände ohne Zahlen, Wörter im Kopf, Zeile mit der Rollstrecke und die versteckten
  // Hinweiswörter für Screenreader (ohne Satzpunkt, ohne HTML)
  var TEASER = {
    title: 'Start- und Landestrecke',
    internal: 'Rechenfehler – keine Berechnung',
    loading: TEXT.loading,
    dataError: 'Daten nicht verfügbar – keine Berechnung',
    noData: 'Keine aktuellen Messwerte – keine Berechnung',
    stale: 'Messwerte veraltet – keine Berechnung',
    future: 'Messzeit unplausibel – keine Berechnung',
    missing: 'Messwert fehlt – keine Berechnung',
    invalid: 'Messwert unplausibel – keine Berechnung',
    aboveRange: 'Über dem Tabellenbereich des AFM – kein Wert',
    noDirection: 'Windrichtung fehlt – keine Berechnung',
    noRunway: 'Keine Piste mit Gegenwind – keine Berechnung',
    massError: 'Gewicht ungültig – keine Berechnung',
    calm: 'windstill',
    nodir: 'ohne Windrichtung',
    cross: 'Wind quer',
    afmTag: 'Richtwert AFM',
    // Faustregel (E8): eigenes Element nach dem Kopf; title und Screenreader sagen dasselbe («Faustregel» + ruleSr)
    ruleTag: 'Faustregel',
    ruleTitle: 'Faustregel UK CAA, nicht aus dem AFM',
    ruleSr: 'UK CAA, nicht aus dem AFM',
    roll: 'Rollstrecke',
    noLanding: 'Das AFM nennt keine Landestrecke',
    noValue: 'kein Wert',
    srRed: '(Rollstrecke länger als verfügbar)',
    srAmber: '(Strecke über 15 m länger als verfügbar)',
    srAmberLanding: '(Gesamtstrecke ab 15\u00a0m Höhe länger als verfügbar)'
  };

  // Feldnamen stammen aus dem Adapter bzw. dem Kern, nie aus Daten; unbekannte heissen «Messwert»
  var FIELD_LABEL = {
    tempC: 'Temperatur', qnhHpa: 'QNH', windKt: 'Wind', windDir: 'Windrichtung', windDirTrue: 'Windrichtung', massKg: 'Abfluggewicht'
  };
  function fieldLabel(f) { return Object.prototype.hasOwnProperty.call(FIELD_LABEL, f) ? FIELD_LABEL[f] : 'Messwert'; }
  var SURFACE_LABEL = { grass: 'Gras', paved: 'Hartbelag' };
  var SURFACE_WET = { grass: 'nasses Gras', paved: 'nassen Hartbelag' };
  var PHASE_LABEL = { takeoff: 'Start', landing: 'Landung' };

  var CSS = [
    '#perf-content { font-size: 0.82rem; line-height: 1.5; color: var(--text); overflow-wrap: break-word; }',
    '.perf-ac { margin: 0 0 4px; }',
    '.perf-ac-label { display: block; margin: 0 0 4px; color: var(--text-muted); font-weight: 600; font-size: 0.78rem; }',
    // Als Auswahlfeld erkennbar: Rahmen in Akzentfarbe, eigener Pfeil (Daten-URI, Farbe = --accent), Fingermass 44 px.
    // 16 px auf allen Breiten, weil iOS bei kleinerer Schrift beim Fokus zoomt. Kein «outline: none».
    '.perf-select { -webkit-appearance: none; -moz-appearance: none; appearance: none; display: block; width: 100%; max-width: 26rem; ' +
      'min-height: 44px; margin: 0; font: inherit; font-size: 16px; font-weight: 600; line-height: 1.25; color: var(--text); ' +
      'background-color: var(--bg); background-image: url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' ' +
      'viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%2338bdf8\' stroke-width=\'2.5\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E' +
      '%3Cpolyline points=\'6 9 12 15 18 9\'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 12px center; ' +
      'background-size: 18px 18px; border: 1px solid var(--accent); border-radius: 8px; padding: 8px 40px 8px 12px; cursor: pointer; }',
    '.perf-select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }',
    '.perf-ac-one { font-weight: 600; }',
    '.perf-ac-sub { color: var(--text-muted); font-size: 0.78rem; margin: 0 0 8px; }',
    '.perf-ac-sub:empty { display: none; }',
    // Feld für das Abfluggewicht: Rahmen und Fokus wie das Auswahlfeld, 16 px auf allen Breiten (kein Zoom beim Fokus
    // unter iOS), Fingermass 44 px; ungültige Eingabe mit rotem Rahmen und Fehlertext darunter (leer: ausgeblendet)
    '.perf-mass { margin: 0 0 8px; }',
    '.perf-mass-label { display: block; margin: 0 0 4px; color: var(--text-muted); font-weight: 600; font-size: 0.78rem; }',
    '.perf-mass-in { box-sizing: border-box; display: block; width: 100%; max-width: 9rem; min-height: 44px; margin: 0; font: inherit; ' +
      'font-size: 16px; font-weight: 600; line-height: 1.25; font-variant-numeric: tabular-nums; color: var(--text); ' +
      'background-color: var(--bg); border: 1px solid var(--accent); border-radius: 8px; padding: 8px 12px; ' +
      '-webkit-appearance: none; -moz-appearance: none; appearance: none; }',
    '.perf-mass-in:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }',
    '.perf-mass-in[aria-invalid="true"] { border-color: #ef4444; }',
    '.perf-mass-hint { color: var(--text-muted); font-size: 0.78rem; margin: 4px 0 0; }',
    '.perf-mass-err { color: #f87171; font-size: 0.82rem; font-weight: 600; margin: 4px 0 0; }',
    '.perf-mass-err:empty { display: none; }',
    '.perf-mass-one { color: var(--text-muted); font-size: 0.78rem; margin: 0 0 8px; }',
    '.perf-nw { white-space: nowrap; }',
    '.perf-head { color: var(--text-muted); margin: 0 0 6px; }',
    '.perf-meas { color: var(--text-muted); margin: 0 0 8px; }',
    // Druckhöhe als Knopf mit "?" (öffnet das Fenster mit dem Rechenweg): Text wie die Umgebung, "?" wie .da-hilfe in
    // index.html, sichtbar 16 px und ohne Einfluss auf die Zeilenhöhe. Trefffläche über ::after mindestens 32 px hoch; oben nur
    // 5 px, damit sie im Rechenweg nicht über die Zeile zum Aufklappen reicht
    '.perf-pa { position: relative; display: inline-block; margin: 0; padding: 0; border: 0; background: none; font: inherit; ' +
      'color: inherit; letter-spacing: inherit; text-align: inherit; white-space: nowrap; cursor: pointer; border-radius: 4px; ' +
      '-webkit-appearance: none; -moz-appearance: none; appearance: none; -webkit-tap-highlight-color: transparent; }',
    '.perf-pa::after { content: \'\'; position: absolute; top: -5px; right: -4px; bottom: -9px; left: -4px; }',
    '.perf-pa:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }',
    '.perf-pa-q { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 16px; ' +
      'height: 16px; margin: -2px 0 -2px 2px; vertical-align: middle; background: var(--card-bg); border: 1px solid var(--accent); ' +
      'color: var(--accent); border-radius: 50%; font-size: 0.66rem; font-weight: 700; line-height: 1; letter-spacing: 0; }',
    '.perf-note { color: #fcd34d; font-size: 0.78rem; margin: 0 0 8px; }',
    '.perf-cond { color: var(--text-muted); font-size: 0.78rem; margin: 0 0 12px; }',
    '.perf-cond.perf-warn { color: #fcd34d; background: rgba(245, 158, 11, 0.12); border-left: 3px solid #f59e0b; padding: 8px 10px; font-size: 0.82rem; font-weight: 600; }',
    // Faustregel (nicht aus dem AFM): gelber Text auf rötlichem Grund, roter Rand, Kopf rot und fett
    '.perf-cond.perf-rule { color: #fcd34d; background: rgba(239, 68, 68, 0.12); border-left: 3px solid #ef4444; padding: 8px 10px; font-size: 0.82rem; }',
    '.perf-cond.perf-rule b { color: #f87171; font-weight: 700; }',
    '.perf-hint { color: var(--text-muted); font-size: 0.78rem; margin: 0 0 8px; }',
    '.perf-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap: 12px; margin: 0 0 8px; }',
    '.perf-block { background: rgba(0, 0, 0, 0.2); border-radius: 8px; padding: 10px 12px; min-width: 0; }',
    '.perf-block-title { margin: 0 0 6px; }',
    '.perf-rwy { font-size: 0.9rem; font-weight: 600; color: var(--text); white-space: nowrap; }',
    '.perf-wind { font-size: 0.78rem; color: var(--text-muted); }',
    '.perf-table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }',
    '.perf-table th, .perf-table td { padding: 4px; text-align: right; white-space: nowrap; }',
    '.perf-table thead th { font-size: 0.7rem; font-weight: 600; color: var(--text-muted); white-space: normal; vertical-align: bottom; }',
    '.perf-table th:first-child { text-align: left; }',
    '.perf-table tbody th { font-size: 0.78rem; font-weight: 600; color: var(--text-muted); }',
    '.perf-table td { font-size: 0.85rem; color: var(--text); }',
    '.perf-table tbody tr { border-top: 1px solid var(--card-border); }',
    // Zeile Landung (immer die letzte): unter dem zweiten Wert "gesamt ab 15 m Höhe", die Zahlen auf einer Linie
    '.perf-table tbody tr:last-child > * { vertical-align: baseline; }',
    '.perf-td-sub { display: block; font-size: 0.68rem; font-weight: 400; line-height: 1.25; color: var(--text-muted); white-space: normal; }',
    '.perf-amber { color: #f59e0b; font-weight: 700; }',
    '.perf-red { color: #ef4444; font-weight: 700; }',
    '.perf-findings { margin: 6px 0 0; }',
    '.perf-finding { font-size: 0.78rem; line-height: 1.45; margin: 3px 0 0; }',
    '.perf-finding.perf-red, .perf-finding.perf-amber { font-weight: 600; }',
    '.perf-nov { color: #f87171; }',
    '.perf-absent { color: var(--text-muted); }',
    // Zuschlag «mindestens» im Pistenblock: Hinweisfarbe wie .perf-note
    '.perf-min { color: #fcd34d; }',
    '.perf-factor { color: var(--text-muted); font-size: 0.78rem; margin: 0 0 10px; }',
    '.perf-state { color: #f87171; font-size: 0.85rem; margin: 4px 0 10px; }',
    '.perf-loading { color: var(--text-muted); font-size: 0.85rem; margin: 4px 0 10px; }',
    '.perf-details { margin: 0 0 10px; font-size: 0.78rem; color: var(--text-muted); }',
    '.perf-details summary { cursor: pointer; padding: 2px 0; }',
    '.perf-calc p { margin: 6px 0; }',
    '.perf-calc-h { color: var(--text); font-weight: 600; }',
    // Schritt-Tabelle im Rechenweg: links der Schritt (bricht um), rechts Rollstrecke und über 15 m (brechen nie um).
    // Höchstens 30rem breit, damit die Zahlen am Desktop beim Schritt bleiben.
    '.perf-steps { width: 100%; max-width: 30rem; border-collapse: collapse; font-variant-numeric: tabular-nums; margin: 4px 0 10px; }',
    '.perf-steps th, .perf-steps td { padding: 3px 0 3px 10px; text-align: right; vertical-align: top; font-weight: 400; }',
    '.perf-steps th:first-child, .perf-steps td:first-child { padding-left: 0; text-align: left; }',
    '.perf-steps td { color: var(--text); white-space: nowrap; }',
    // Spaltentitel im Block Landung wie der Tabellenkopf, der lange Titel darf umbrechen
    '.perf-steps .perf-steps-cols th { font-size: 0.7rem; font-weight: 600; vertical-align: bottom; white-space: normal; }',
    '.perf-steps tbody tr { border-top: 1px solid var(--card-border); }',
    '.perf-steps .perf-steps-ph th { padding-top: 8px; color: var(--text); font-weight: 600; }',
    '.perf-steps-src { color: var(--text-muted); font-weight: 400; }',
    '.perf-steps .perf-steps-res th, .perf-steps .perf-steps-res td { color: var(--text); font-weight: 700; }',
    '.perf-steps td.perf-steps-note { color: var(--text-muted); white-space: normal; }',
    '.perf-steps td.perf-nov { color: #f87171; }',
    // Zeilen der Faustregel im Rechenweg: Kopf rot und fett, Zeilen gelb auf rötlichem Grund
    '.perf-steps tr.perf-steps-rule-h td.perf-steps-note { color: #f87171; font-weight: 700; padding-top: 6px; }',
    '.perf-steps tr.perf-steps-rule th, .perf-steps tr.perf-steps-rule td { color: #fcd34d; background: rgba(239, 68, 68, 0.10); }',
    // Tabellenausschnitt im Rechenweg (VERSION 10, Variante A): Zeilen Druckhöhe, Spalten Temperatur. Blau die Eingabe als
    // Zeile bzw. Spalte zwischen den zwei Tabellenwerten (bzw. die abgelesene Zeile oder Spalte), im Schnittpunkt fett der
    // Wert; je Zelle oben die Rollstrecke, darunter über 15 m (.perf-afm-2). Die Regeln für Zellen stehen mit .perf-steps
    // davor, damit sie die Regeln der Schritt-Tabelle (.perf-steps th/td greifen auch im Ausschnitt) sicher übersteuern.
    // Kontrast auf --card-bg: Blau #38bdf8 auf 12 % Blau 5,4 : 1, Schnittpunkt #7dd3fc auf 26 % Blau 5,2 : 1 (AA 4,5 : 1);
    // in blauen Zellen auch die zweite Zeile voll deckend.
    '.perf-steps tr.perf-steps-afm > td { padding: 2px 0 6px; text-align: left; white-space: normal; }',
    '.perf-afm { border-collapse: collapse; font-size: 0.74rem; font-variant-numeric: tabular-nums; }',
    '.perf-afm + .perf-afm { margin-top: 6px; }',
    '.perf-steps .perf-afm th, .perf-steps .perf-afm td { padding: 2px 6px; text-align: right; vertical-align: top; white-space: nowrap; color: var(--text); font-weight: 400; border-top: 1px solid var(--card-border); }',
    '.perf-steps .perf-afm thead th { font-size: inherit; font-weight: 600; color: var(--text-muted); vertical-align: bottom; border-top: 0; }',
    '.perf-steps .perf-afm th:first-child { padding-left: 4px; text-align: left; }',
    '.perf-steps .perf-afm tbody th { color: var(--text-muted); }',
    '.perf-steps .perf-afm th.perf-afm-cap { color: var(--text); white-space: normal; }',
    '.perf-steps .perf-afm .perf-afm-in { color: #38bdf8; background: rgba(56, 189, 248, 0.12); }',
    '.perf-steps .perf-afm td.perf-afm-x { color: #7dd3fc; background: rgba(56, 189, 248, 0.26); font-weight: 700; }',
    '.perf-afm-2 { display: block; opacity: 0.75; }',
    '.perf-steps .perf-afm .perf-afm-in .perf-afm-2, .perf-steps .perf-afm td.perf-afm-x .perf-afm-2 { opacity: 1; }',
    // Pflichthinweis: immer rot und fett (Wunsch 20.11.), gleiche Grösse wie die übrigen kleinen Zeilen der Karte;
    // #f87171 auf --card-bg hat Kontrast 5 : 1
    '.perf-foot { font-size: 0.78rem; color: #f87171; font-weight: 700; line-height: 1.5; border-top: 1px solid var(--card-border); padding-top: 8px; margin-top: 4px; }',
    // Kurzzeile unter der Ampel: <details class="perf-box"> mit <summary class="perf-teaser">; gleiche Aussenmasse wie die Ampel.
    // display:block auf dem summary blendet das Dreieck aus (Safari: ::-webkit-details-marker); Flex sitzt im inneren span,
    // weil display:flex direkt auf <summary> in älterem Safari nicht greift.
    '.perf-box { max-width: 1600px; margin: 0 auto 16px; }',
    // Flach: wenig Innenabstand und enge Zeilenhöhe; am iPhone (375/393 px) zwei Zeilen, am Desktop eine
    '.perf-teaser { display: block; list-style: none; cursor: pointer; background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 8px; padding: 6px 12px; }',
    '.perf-teaser::-webkit-details-marker { display: none; }',
    '.perf-teaser:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }',
    '.perf-box[open] > .perf-teaser { margin-bottom: 8px; }',
    '.perf-t { display: flex; align-items: flex-start; gap: 8px; }',
    '.perf-t-ico, .perf-t-chev { flex: none; width: 18px; height: 18px; color: var(--accent); }',
    '.perf-t-chev { transition: transform 0.2s ease; }',
    '.perf-box[open] .perf-t-chev { transform: rotate(180deg); }',
    '.perf-t-body { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 0 18px; font-size: 0.8rem; line-height: 1.3; color: var(--text); overflow-wrap: break-word; }',
    // Elemente dürfen schmaler werden als ihr längstes Wort (sonst schiebt ein langer Name ohne Leerzeichen die Seite
    // seitlich); umbrochen wird dann per overflow-wrap
    '.perf-t-body > span { min-width: 0; }',
    '.perf-t-head { font-weight: 600; }',
    '.perf-t-tag { color: var(--text-muted); font-weight: 400; }',
    // Faustregel in der Kurzzeile: gelb wie die Hinweise der Karte (nicht amber wie eine Überschreitung)
    '.perf-t-tag.perf-t-rule { color: #fcd34d; font-weight: 600; }',
    '.perf-t-state { color: #f87171; }',
    '.perf-t-load { color: var(--text-muted); }',
    // Nur für Screenreader: Hinweiswort hinter einer gefärbten Zahl (sichtbar ändert sich nichts)
    '.perf-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }',
    '@media (hover: hover) {',
    '  .perf-teaser:hover { border-color: var(--accent); }',
    '  .perf-pa:hover .perf-pa-q { background: var(--accent); color: var(--bg); }',
    '}',
    '@media (max-width: 600px) {',
    '  .perf-box { margin-bottom: 10px; }',
    '  .perf-teaser { padding: 5px 8px; border-radius: 6px; }',
    '  .perf-t { gap: 6px; }',
    '  .perf-t-ico, .perf-t-chev { width: 16px; height: 16px; }',
    '}',
    '@media (max-width: 340px) {',
    '  .perf-t-ico { display: none; }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  .perf-t-chev { transition: none; }',
    '}',
    '@media (max-width: 400px) {',
    '  .perf-block { padding: 8px; }',
    '  .perf-table th, .perf-table td { padding: 3px; }',
    '  .perf-table thead th { font-size: 0.62rem; }',
    '  .perf-table tbody th { font-size: 0.72rem; }',
    '  .perf-table td { font-size: 0.78rem; }',
    '}'
  ].join('\n');

  /* ── Hilfen ────────────────────────────────────────────────── */
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function str(v) { return typeof v === 'string' ? v : ''; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function clip(s, n) {
    var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n - 1) + '…' : t;
  }

  // Tausendertrenner wie aiThousands in index.html: auf der EDSF-Seite der Punkt (deutsche Schreibweise, «2.885»)
  function thousands(digits) { return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  // Ganze Zahl (kaufmännisch gerundet), Tausenderpunkt, echtes Minuszeichen
  function fmtInt(n) {
    var r = Math.round(n);
    if (r === 0) r = 0;
    return (r < 0 ? '−' : '') + thousands(String(Math.abs(r)));
  }

  // Dezimalzahl mit Komma und fester Stellenzahl
  function fmtDec(x, d) {
    var s = Math.abs(x).toFixed(d);
    var neg = x < 0 && Number(s) !== 0;
    var parts = s.split('.');
    return (neg ? '−' : '') + thousands(parts[0]) + (parts.length > 1 ? ',' + parts[1] : '');
  }

  // Höchstens d Nachkommastellen, nachfolgende Nullen weg (Werte ≥ 0)
  function fmtTrim(x, d) {
    var s = fmtDec(x, d);
    return s.indexOf(',') < 0 ? s : s.replace(/0+$/, '').replace(/,$/, '');
  }

  // Letzter Wert vor dem Aufrunden im Rechenweg: auf 0,01 aufgerundet (ceil(ceil_0,01(x)) = ceil(x))
  function fmtUp2(x) { return fmtTrim(Math.ceil(x * 100 - 1e-6) / 100, 2); }

  // Zwischenwert im Rechenweg: exakt, höchstens vier Nachkommastellen, ohne nachgestellte Nullen; das Runden auf
  // 0,0001 entfernt nur Gleitkommareste. Ist ein Wert so nicht exakt darstellbar (Interpolation, z. B. Gewicht
  // 9/23), steht «≈» davor und er erscheint auf zwei Nachkommastellen gerundet.
  // Als Gleitkommarest gilt höchstens 1e-10 (VERSION 11; vorher 1e-7, da galt z. B. 380,84800008 aus der Interpolation
  // im Gewicht als exakt «380,848»). Die Reste der Rechnung liegen bei diesen Grössen unter etwa 3e-11.
  function fmtExact(x) {
    var s = x * 10000, r = Math.round(s);
    if (Math.abs(s - r) > 1e-6) return '≈' + fmtTrim(Math.round(x * 100) / 100, 2);
    return fmtTrim(r / 10000, 4);
  }

  // Mittelwind: auf eine Nachkommastelle abgeschnitten, nicht gerundet (0,97 kt → 0,9 kt passt zu «unter 1 kt»)
  function fmtWind(v) { return fmtDec(Math.floor(v * 10 + 1e-9) / 10, 1); }

  // Gegenwindkomponente im Rechenweg: auf zwei Nachkommastellen abgeschnitten, nicht gerundet
  // (6,996 kt → 6,99 kt passt zu «abgerundet 6 kt»)
  function fmtKt2(v) { return fmtDec(Math.floor(v * 100 + 1e-7) / 100, 2); }

  // Faktor mit zwei Stellen (1,10), bei drei Dezimalen mit drei
  function fmtFactor(f) { return Math.abs(f * 100 - Math.round(f * 100)) < 1e-9 ? fmtDec(f, 2) : fmtDec(f, 3); }

  // Faktor einer Faustregel im Rechenweg: exakt bis sechs Nachkommastellen («1,2971»), sonst «≈» und vier Stellen
  function fmtFactorExact(f) {
    var s = f * 1e6, r = Math.round(s);
    if (Math.abs(s - r) > 1e-3) return '≈' + fmtTrim(Math.round(f * 1e4) / 1e4, 4);
    return fmtTrim(r / 1e6, 6);
  }

  // Prozent eines Faktors: 1,2 → 20
  function fmtFactorPct(f) { return fmtTrim(Math.round((f - 1) * 100000) / 1000, 3); }

  // QNH ohne Tausendertrenner, eine Nachkommastelle: «1022,0»
  function fmtQnh(v) {
    var s = Math.abs(v).toFixed(1);
    return (v < 0 && Number(s) !== 0 ? '−' : '') + s.replace('.', ',');
  }

  function ceilEps(x) { return Math.ceil(x - (core ? core.EPS : 1e-9)); }

  // Wind: unter 1 kt mit einer Dezimale, sonst ganze kt
  function fmtKt(v) { return v > 0 && v < 1 ? fmtDec(v, 1) : fmtInt(v); }

  function fmtClock(ms) {
    return new Date(ms).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
  }

  function dayKey(ms) {
    return new Date(ms).toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ });
  }

  // Messzeit «15:30», an einem anderen Tag «19.11., 15:30»
  function fmtStamp(ms, nowMs) {
    var s = fmtClock(ms);
    if (dayKey(ms) !== dayKey(nowMs)) {
      s = new Date(ms).toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', timeZone: TZ }) + ', ' + s;
    }
    return s;
  }

  // Alter wie formatRelativeAge in index.html
  function fmtAge(ageMin) {
    var totalMin = Math.floor(ageMin);
    if (totalMin < 1) return 'gerade eben';
    if (totalMin < 60) return 'vor ' + totalMin + ' min';
    var hr = Math.floor(totalMin / 60);
    var rem = totalMin % 60;
    if (hr < 24) return rem === 0 ? 'vor ' + hr + ' h' : 'vor ' + hr + ' h ' + rem + ' min';
    var days = Math.floor(hr / 24);
    return 'vor ' + days + (days === 1 ? ' Tag' : ' Tagen');
  }

  /* ── Adapter: window.EDSF_WX → Eingabe des Rechenkerns ──────
     Gerechnet wird nur mit Werten der Station EDSF (src 'edsf'), frisch (nicht stale, höchstens STALE_MIN alt, nicht
     mehr als FUTURE_MIN in der Zukunft) und mit Temperatur, QNH und Wind; die Windrichtung darf fehlen (null). */
  function rainValue(v) { return isNum(v) && v >= 0 ? v : null; }

  function adaptEdsfWx(w, nowMs) {
    if (!w || typeof w !== 'object') return { ok: false, code: 'no-data' };
    if (w.src !== 'edsf') return { ok: false, code: 'no-source' };
    if (!isNum(w.time)) return { ok: false, code: 'no-time' };
    var ageMin = (nowMs - w.time) / 60000;
    if (w.stale === true || ageMin > STALE_MIN || ageMin < -FUTURE_MIN) {
      return { ok: false, code: 'stale', time: w.time, ageMin: ageMin, future: ageMin < -FUTURE_MIN };
    }
    var missing = [];
    ['tempC', 'qnhHpa', 'windKt'].forEach(function (k) {
      if (!isNum(w[k])) missing.push(k);
    });
    var dir = w.windDir;
    if (dir === undefined || dir === null) dir = null;          // Richtung unbestimmt
    else if (!isNum(dir)) missing.push('windDir');
    if (missing.length) return { ok: false, code: 'missing', fields: missing, time: w.time, ageMin: ageMin };
    return {
      ok: true, time: w.time, ageMin: ageMin,
      srcLabel: typeof w.srcLabel === 'string' ? w.srcLabel : '',
      wx: { tempC: w.tempC, qnhHpa: w.qnhHpa, windDirTrue: dir, windKt: w.windKt },
      gustKt: isNum(w.gustKt) && w.gustKt >= 0 ? w.gustKt : null,      // nur Anzeige
      rainMmH: rainValue(w.rainMmH)
    };
  }

  /* ── Regen und Nässe ───────────────────────────────────────── */
  // Regen: Regenrate der Station EDSF (rrate) > 0. Bekannt, wenn die Rate vorliegt (Zahl ≥ 0).
  function rainState(a) {
    var r = a ? rainValue(a.rainMmH) : null;
    return { rain: r !== null && r > 0, known: r !== null, mmH: r };
  }

  // Nass genau dann, wenn die Station EDSF Regen misst (Entscheid des Benutzers vom 20.11.2026; für EDSF gibt es keine
  // Meldung zum Pistenzustand). Unbekannt: kein Regenwert, trocken gerechnet.
  function wetState(rn) {
    return { wet: rn.rain, byRain: rn.rain, unknown: !rn.known };
  }

  /* ── Flugzeugliste ─────────────────────────────────────────── */
  function parseIndex(x) {
    if (!x || typeof x !== 'object' || x.schema !== 2 || !Array.isArray(x.aircraft) || !x.aircraft.length) return null;
    var ids = {};
    var list = [];
    for (var i = 0; i < x.aircraft.length; i++) {
      var e = x.aircraft[i];
      if (!e || typeof e.id !== 'string' || !/^[a-z0-9_-]{1,40}$/.test(e.id) || ids[e.id] ||
          typeof e.file !== 'string' || !/^[a-z0-9_-]{1,40}\.json$/.test(e.file) ||
          typeof e.label !== 'string' || !e.label) return null;
      var regs = e.registrations === undefined ? [] : e.registrations;
      if (!Array.isArray(regs) || !regs.every(function (r) { return typeof r === 'string' && r.length > 0 && r.length <= 20; })) return null;
      ids[e.id] = true;
      list.push({ id: e.id, label: e.label, file: e.file, registrations: regs.slice() });
    }
    if (!ids[x.default]) return null;
    return { list: list, def: x.default };
  }

  function pickEntry(index, wantedId) {
    var i;
    for (i = 0; i < index.list.length; i++) if (index.list[i].id === wantedId) return index.list[i];
    for (i = 0; i < index.list.length; i++) if (index.list[i].id === index.def) return index.list[i];
    return null;
  }

  /* ── Abfluggewicht ─────────────────────────────────────────────
     Eingabe als Text: Leerzeichen und Apostrophe (' ’) fallen weg, ein Tausenderpunkt an der richtigen Stelle («1.050»,
     deutsche Schreibweise wie auf der Seite) ebenfalls; dann nur ganze kg mit 1 bis 6 Ziffern (so viele lässt das Feld
     zu, maxlength 6; «123456» ergibt den Text «über dem maximalen Abfluggewicht»). Erlaubt ist das halbe Höchstgewicht
     (aufgerundet) bis zum Höchstgewicht. Die Untergrenze fängt Tippfehler wie «115» statt «1150», die sonst still mit der
     leichtesten Starttabelle gerechnet würden. Ergebnis { kg, error }: genau eines ist null. */
  function massMinKg(ac) { return Math.ceil(ac.mass.kg / 2); }

  // Text des Felds ohne Leerzeichen, Apostrophe und Tausenderpunkte («1.050» → «1050»; «1.05» bleibt und ist ungültig);
  // leer heisst: kein Gewicht eingegeben
  function massDigits(text) {
    var t = String(text == null ? '' : text).replace(/[\s'’]/g, '');
    return /^\d{1,3}(?:\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
  }

  function parseMass(text, ac) {
    var t = massDigits(text);
    if (!t) return { kg: null, error: TEXT.massEmpty };
    if (!/^\d{1,6}$/.test(t)) return { kg: null, error: TEXT.massNotInt };
    var kg = Number(t), max = ac.mass.kg, min = massMinKg(ac);
    if (kg > max) {
      return { kg: null, error: fmtInt(kg) + NBSP + 'kg: über dem Höchstgewicht von ' + fmtInt(max) + NBSP + 'kg – keine Berechnung.' };
    }
    if (kg < min) return { kg: null, error: fmtInt(kg) + NBSP + 'kg: unplausibel tief (unter ' + fmtInt(min) + NBSP + 'kg) – keine Berechnung.' };
    return { kg: kg, error: null };
  }

  // Kann der Text durch Weitertippen noch ein gültiges Gewicht werden? Leer, oder nur Ziffern (nach dem Entfernen von
  // Leerzeichen und Apostrophen) mit einem Wert unter der Untergrenze («1», «11», «115» auf dem Weg zu «1150»), oder ein
  // angefangener Tausenderpunkt («1.», «1.0», «1.05» auf dem Weg zu «1.050»). Über dem Höchstgewicht oder mit anderen
  // Zeichen hilft Weitertippen nicht. Mit Fokus gilt so ein Text als «noch am Tippen».
  function massIncomplete(text, ac) {
    if (/^\d{1,3}(?:\.\d{3})*\.\d{0,2}$/.test(String(text == null ? '' : text).replace(/[\s'’]/g, ''))) return true;
    var t = massDigits(text);
    return !t || (/^\d{1,6}$/.test(t) && Number(t) < massMinKg(ac));
  }

  // Gewicht und Starttabelle(n) für Kopf und Kurzzeile, solange es keine Rechnung gibt (gleiche Wahl wie im Kern);
  // mit Rechnung gilt deren Feld mass. inputKg null: keine Eingabe, gerechnet mit dem Höchstgewicht.
  function massInfo(ac, massKg) {
    var tables = core.takeoffTables(ac);
    var br = core.takeoffMassBracket(ac, massKg);
    var ti = br.upper;
    var lightest = tables[tables.length - 1].kg;
    var interp = br.lower !== null;
    return {
      inputKg: massKg, maxKg: ac.mass.kg, maxLb: ac.mass.lb, tableKg: tables[ti].kg, tableIndex: ti, tableCount: tables.length,
      interpolated: interp, lowerKg: interp ? tables[br.lower].kg : null,
      lightestKg: lightest, belowLowest: massKg !== null && massKg < lightest
    };
  }

  // Fehlt die Phase im AFM (Daten «absent», nur bei der Landung)?
  function phaseAbsent(ac, ph) { return !!(ac && ac.charts && ac.charts[ph] && ac.charts[ph].absent === true); }

  // Landegewicht und Landetabelle(n) wie massInfo, solange es keine Rechnung gibt (gleiche Wahl wie im Kern: bei mehreren
  // Landetabellen die Eingabe, höchstens das maximale Landegewicht; bei einer Landetabelle immer das maximale
  // Landegewicht); mit Rechnung gilt deren Feld massLandingUsed. null: Landung fehlt im AFM.
  function landingMassInfo(ac, massKg) {
    if (phaseAbsent(ac, 'landing') || typeof core.landingTables !== 'function') return null;
    var tables = core.landingTables(ac);
    if (!tables.length) return null;
    var maxKg = tables[0].kg;
    if (tables.length < 2) {
      return { inputKg: massKg, kg: maxKg, capped: false, maxKg: maxKg, maxLb: tables[0].lb, tableKg: maxKg, tableIndex: 0, tableCount: 1,
        interpolated: false, lowerKg: null, lightestKg: maxKg, belowLowest: false };
    }
    var kg = massKg === null ? maxKg : Math.min(massKg, maxKg);
    var br = core.landingMassBracket(ac, massKg);
    var interp = br.lower !== null;
    var lightest = tables[tables.length - 1].kg;
    return {
      inputKg: massKg, kg: kg, capped: massKg !== null && massKg > maxKg, maxKg: maxKg, maxLb: tables[0].lb,
      tableKg: tables[br.upper].kg, tableIndex: br.upper, tableCount: tables.length, interpolated: interp,
      lowerKg: interp ? tables[br.lower].kg : null, lightestKg: lightest, belowLowest: massKg !== null && kg < lightest
    };
  }

  // Liest das Muster das Startgewicht linear zwischen den Tabellen?
  function massLinear(ac) { return ac.charts.takeoff.massRead === 'linear'; }

  // Weicht die Eingabe vom Höchstgewicht ab? (Eingabe = Höchstgewicht zählt wie keine Eingabe)
  function massDiffers(mass) { return !!mass && mass.inputKg !== null && mass.inputKg !== mass.maxKg; }

  /* ── HTML-Bausteine ────────────────────────────────────────── */
  // Pflichthinweis am Fuss der Karte: fester Text in jedem Zustand (footerDe der Flugzeugdaten wird nicht mehr angezeigt)
  function footerHtml() { return '<div class="perf-foot">' + TEXT.advice + '</div>'; }
  function stateHtml(text) { return '<div class="perf-state" role="status">' + text + '</div>'; }

  // Name des Musters in der Auswahl (die Kennzeichen stehen in der Unterzeile)
  function optionText(e) { return clip(e.label, LABEL_MAX); }

  // Auswahl ab zwei Mustern mit Beschriftung, sonst der Name ohne <select>
  function selectionHtml(list, selectedId) {
    if (!list || !list.length) return '';
    if (list.length < 2) return '<div class="perf-ac perf-ac-one">' + esc(optionText(list[0])) + '</div>';
    return '<div class="perf-ac"><label class="perf-ac-label" for="perf-ac">' + TEXT.selectLabel + '</label>' +
      '<select id="perf-ac" class="perf-select" aria-describedby="perf-ac-sub">' + list.map(function (e) {
        return '<option value="' + esc(e.id) + '"' + (e.id === selectedId ? ' selected' : '') + '>' + esc(optionText(e)) + '</option>';
      }).join('') + '</select></div>';
  }

  // Unterzeile der Auswahl: Kennzeichen des gewählten Musters und, sobald seine Daten geladen sind, das Höchstgewicht
  // («D-ESIA · max. 1.100 kg»). Ein Eintrag, der nicht in der Liste steht, zeigt keine Kennzeichen (nie die eines
  // anderen Musters). ac: geladene Flugzeugdaten oder null.
  function subLineHtml(list, selectedId, ac) {
    if (!list || !list.length) return '';
    var entry = null;
    if (list.length < 2) entry = list[0];
    else list.forEach(function (e) { if (!entry && e && e.id === selectedId) entry = e; });
    var parts = (entry && Array.isArray(entry.registrations) ? entry.registrations : []).map(function (r) {
      return '<span class="perf-nw">' + esc(r) + '</span>';
    });
    if (entry && ac && ac.id === entry.id) parts.push('<span class="perf-nw">max. ' + fmtInt(ac.mass.kg) + '&nbsp;kg</span>');
    return '<div class="perf-ac-sub" id="perf-ac-sub">' + parts.join(' · ') + '</div>';
  }

  // Feld für das Abfluggewicht. Hängt nur am Muster (Tabellengewichte), nie an der Eingabe oder am Fehler: So bleibt das
  // Feld beim Neuschreiben der Karte derselbe Knoten. Kein value im HTML (boot setzt den Wert). Ein Muster mit nur einer
  // Starttabelle bekommt kein Feld und keinen Satz (das Gewicht steht im Rechenweg unter «Eingaben»).
  // Hinweis: «Zwischen 1.000 und 1.100 kg interpoliert (darunter 1.000 kg), Landung mit gleichem Gewicht.»
  function massFieldHtml(ac) {
    var tables = core.takeoffTables(ac);
    if (tables.length < 2) return '';
    var kgs = tables.map(function (t) { return fmtInt(t.kg); }).reverse();
    var rule = massLinear(ac)
      ? 'Zwischen ' + listDe(kgs) + '&nbsp;kg interpoliert (darunter ' + kgs[0] + '&nbsp;kg)'
      : 'Nächsthöhere AFM-Tabelle (' + kgs.slice(0, -1).join(', ') + ' oder ' + kgs[kgs.length - 1] + '&nbsp;kg)';
    // Landetabellen für mehrere Gewichte (E7): die Landung rechnet mit demselben Gewicht
    var land = phaseAbsent(ac, 'landing') || typeof core.landingTables !== 'function' ? [] : core.landingTables(ac);
    if (land.length > 1) rule += ', Landung mit gleichem Gewicht';
    return '<div class="perf-mass"><label class="perf-mass-label" for="perf-mass-in">' + TEXT.massLabel + '</label>' +
      '<input id="perf-mass-in" class="perf-mass-in" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" maxlength="6" ' +
      'aria-describedby="perf-mass-hint perf-mass-err">' +
      '<div class="perf-mass-hint" id="perf-mass-hint">' + rule + '.</div>' +
      '<div class="perf-mass-err" id="perf-mass-err" role="alert"></div></div>';
  }

  function noticeHtml(notice) {
    return notice ? '<div class="perf-note" role="status">' + esc(notice) + '</div>' : '';
  }

  function adapterText(a, nowMs) {
    switch (a.code) {
      case 'stale':
        if (a.future) return 'Messzeit in der Zukunft (' + fmtStamp(a.time, nowMs) + ') – keine Berechnung.';
        return 'Messwerte veraltet (' + fmtStamp(a.time, nowMs) + ', ' + fmtAge(a.ageMin) + ') – keine Berechnung.';
      case 'missing':
        return 'Messwert fehlt (' + a.fields.map(fieldLabel).join(', ') + ') – keine Berechnung.';
      default: return TEXT.noData;          // no-data, no-source, no-time
    }
  }

  function fieldValueText(f, v) {
    var label = fieldLabel(f);
    if (!isNum(v)) return label;
    switch (f) {
      case 'tempC': return label + ' ' + fmtDec(v, 1) + '&nbsp;°C';
      case 'qnhHpa': return label + ' ' + fmtQnh(v) + '&nbsp;hPa';
      case 'windDirTrue': return label + ' ' + fmtDec(v, 0) + '°';
      case 'massKg': return label + ' ' + fmtDec(v, 1) + '&nbsp;kg';
      default: return label + ' ' + fmtDec(v, 1) + '&nbsp;kt';
    }
  }

  // Hat das Muster eine Phase nach Faustregel (Punkt-Tabelle, E8)?
  function hasPointTable(ac) {
    return core.PHASES.some(function (ph) {
      var ch = ac && ac.charts ? ac.charts[ph] : null;
      return !!(ch && !ch.absent && ch.table && ch.table.type === 'point');
    });
  }

  // Texte zum Fehlerergebnis der Rechnung. Über dem Bereich: Temperatur, Temperaturabweichung (Tabelle mit «Std»),
  // Druckhöhe in ft oder m; bei der Faustregel (Punkt-Tabelle) gilt sie bis 10.000 ft.
  function errorTexts(res, ac) {
    var e = res.error || {};
    if (e.code === 'invalid-input') {
      return ['Messwert unplausibel (' + (e.fields || []).map(function (x) { return fieldValueText(x.field, x.value); }).join(', ') +
        ') – keine Berechnung.'];
    }
    if (e.code === 'above-range') {
      return (e.above || []).map(function (a) {
        if (a.quantity === 'temperature') {
          return 'Temperatur ' + fmtDec(a.value, 1) + '&nbsp;°C über dem AFM-Bereich (bis ' + fmtInt(a.max) + '&nbsp;°C) – kein Wert.';
        }
        if (a.quantity === 'temperatureDeviation' && isNum(a.tempC) && isNum(a.maxTempC) && isNum(a.max)) {
          // höchste rechenbare Temperatur auf 0,1 °C abgerundet, damit die genannte Grenze sicher noch rechnet
          return 'Temperatur ' + fmtDec(a.tempC, 1) + '&nbsp;°C über dem AFM-Bereich (bis ' +
            fmtDec(Math.floor(a.maxTempC * 10 + 1e-6) / 10, 1) + '&nbsp;°C = Std +' + fmtInt(a.max) + '&nbsp;°C) – kein Wert.';
        }
        if (a.quantity === 'pressureAltitude' && a.unit === 'm') {
          return 'Druckhöhe ' + fmtInt(a.value) + '&nbsp;m über dem AFM-Bereich (bis ' + fmtInt(a.max) + '&nbsp;m) – kein Wert.';
        }
        if (a.quantity === 'pressureAltitude') {
          return 'Druckhöhe ' + fmtInt(ceilEps(a.value)) + '&nbsp;ft über dem ' + (hasPointTable(ac) ? 'Bereich der Faustregel' : 'AFM-Bereich') +
            ' (bis ' + fmtInt(a.max) + '&nbsp;ft) – kein Wert.';
        }
        return 'Über dem AFM-Bereich – kein Wert.';
      });
    }
    // Rückfallebene: das Feld lässt nur Gewichte bis zum Höchstgewicht zu (parseMass)
    if (e.code === 'above-mass' && isNum(e.massKg) && isNum(e.maxKg)) {
      return [fmtInt(e.massKg) + '&nbsp;kg: über dem Höchstgewicht von ' + fmtInt(e.maxKg) + '&nbsp;kg – keine Berechnung.'];
    }
    if (e.code === 'bad-data') return [TEXT.dataError];
    return [TEXT.internal];
  }

  // Druckhöhe in ft (aufgerundet) für die Zeile Messwerte und die Eingaben im Rechenweg. Mit help ein Knopf mit "?", der das
  // Fenster mit der Herleitung öffnet, sonst (Seite ohne dieses Fenster) reiner Text
  function paText(res, help) {
    var ft = fmtInt(ceilEps(res.pressureAltitudeFt));
    if (!help) return 'Druckhöhe ' + ft + '&nbsp;ft';
    return '<button type="button" class="perf-pa" aria-haspopup="dialog" title="Rechenweg anzeigen" aria-label="Druckhöhe ' + ft +
      ' ft, Rechenweg anzeigen">Druckhöhe ' + ft + '&nbsp;ft <span class="perf-pa-q" aria-hidden="true">?</span></button>';
  }

  // Messwerte: «Station EDSF 15:30 (vor 5 min): 4,7 °C · QNH 1010,1 hPa · Wind 267°/17,2 kt, Böen 25 kt · Druckhöhe
  // 2.972 ft» (die Druckhöhe in m steht im Rechenweg)
  function measHtml(a, res, nowMs, paHelp) {
    var w = a.wx;
    var s = (a.srcLabel ? esc(clip(a.srcLabel, LABEL_MAX)) : 'Messwerte') + ' ' + fmtStamp(a.time, nowMs) +
      ' (' + fmtAge(a.ageMin) + '): ' + fmtDec(w.tempC, 1) + '&nbsp;°C · QNH ' + fmtQnh(w.qnhHpa) + '&nbsp;hPa · Wind ';
    if (w.windDirTrue === null) s += fmtWind(w.windKt) + '&nbsp;kt ohne Richtung';
    else s += fmtInt(w.windDirTrue) + '°/' + fmtWind(w.windKt) + '&nbsp;kt';
    if (a.gustKt !== null) s += ', Böen ' + fmtKt(a.gustKt) + '&nbsp;kt';
    s += ' · ' + paText(res, paHelp);
    return '<div class="perf-meas">' + s + '</div>';
  }

  /* ── Pistenzustand und Nässe ───────────────────────────────── */
  function fmtMm(v) { return fmtTrim(v, 2); }

  function wetWording(res) {
    var surfaces = {};
    res.runways.forEach(function (r) { if (r.computed) surfaces[r.surface] = true; });
    var keys = Object.keys(surfaces);
    return keys.length === 1 && SURFACE_WET[keys[0]] ? SURFACE_WET[keys[0]] : 'nasse Piste';
  }

  // Folge je Phase aus der Rechnung: eingerechneter Nässefaktor («Start ca. +15 % (AFM).») oder Hinweis, dass das AFM
  // keinen Wert nennt («Landung ohne AFM-Wert – kann deutlich länger sein.»; beide Phasen: «kein AFM-Wert für nasses Gras
  // – Strecken können deutlich länger sein.»). Ein Nässezuschlag ohne «mindestens» steht mit «ca.»: Das AFM nennt ihn nur
  // ungefähr (Eurostar: «ca. 15 %», Prüfung 20.11.2026); die LSZK-Daten kennen nur «mindestens».
  function wetConsequences(res) {
    var info = {};
    core.PHASES.forEach(function (ph) {
      var factor = null, missing = false;
      res.runways.forEach(function (r) {
        var p = r.computed ? r[ph] : null;
        if (!p || !p.ok) return;
        p.factors.forEach(function (f) { if (f.when === 'wet' && !factor) factor = f; });
        if (p.wetFactorMissing) missing = true;
      });
      info[ph] = { factor: factor, missing: missing && !factor };
    });
    if (info.takeoff.missing && info.landing.missing) {
      return ['kein AFM-Wert für ' + wetWording(res) + ' – Strecken können deutlich länger sein.'];
    }
    var out = [];
    core.PHASES.forEach(function (ph) {
      var x = info[ph];
      if (x.factor) {
        out.push(PHASE_LABEL[ph] + ' ' + (x.factor.minimum ? 'mind.' : 'ca.') + ' +' + fmtFactorPct(x.factor.factor) + '&nbsp;% (AFM).');
      } else if (x.missing) {
        out.push(PHASE_LABEL[ph] + ' ohne AFM-Wert – kann deutlich länger sein.');
      }
    });
    return out;
  }

  // Gelber Kasten: Nässe (Regen laut Station EDSF) mit der Folge je Phase: «Nass (Regen 1,4 mm/h): …».
  // Hinweisfarbe: Regenwert fehlt (trocken gerechnet). Gedämpft: trocken gerechnet und Vorbehalt Tau/Nässe nach Regen.
  function conditionHtml(rn, ws, ac, res) {
    if (ws.wet) {
      var wet = ['Nass (Regen ' + fmtMm(rn.mmH) + '&nbsp;mm/h):'].concat(wetConsequences(res));
      if (str(ac.wetNoteDe)) wet.push(esc(ac.wetNoteDe));
      return '<div class="perf-cond perf-warn" role="note"><div>' + wet.join(' ') + '</div></div>';
    }
    if (ws.unknown) return '<div class="perf-note">' + TEXT.unknown + '</div><div class="perf-cond">' + TEXT.reserve + '</div>';
    return '<div class="perf-cond">' + TEXT.dry + ' ' + TEXT.reserve + '</div>';
  }

  /* ── Faustregel (E8): deutlicher Kasten in der Karte, ohne Aufklappen sichtbar ──
     Nur wenn eine gerechnete Phase nach Faustregel rechnet. Die Prozentsätze kommen aus der Rechnung (rules):
     «Faustregel UK CAA, nicht aus dem AFM: AFM-Werte nur für Meereshöhe und 15 °C. Zuschlag Start +10 %, Landung +5 %
     je 1000 ft und je 10 °C über Standard.» */
  function ruleOf(p) {
    var alt = null, temp = null;
    (p.rules || []).forEach(function (r) {
      if (r.kind === 'altitudeRule') alt = r.percentPer1000ft;
      else if (r.kind === 'temperatureRule') temp = r.percentPer10C;
    });
    return alt === null || temp === null ? null : { alt: alt, temp: temp };
  }

  function ruleHtml(res) {
    if (!res.ruleOfThumb) return '';
    var byPhase = {};
    core.PHASES.forEach(function (ph) {
      res.runways.forEach(function (r) {
        var p = r.computed ? r[ph] : null;
        if (!byPhase[ph] && p && p.ok && p.ruleOfThumb) byPhase[ph] = ruleOf(p);
      });
    });
    var phs = core.PHASES.filter(function (ph) { return byPhase[ph]; });
    var same = phs.every(function (ph) { return byPhase[ph].alt === byPhase[ph].temp; });
    var add = !phs.length ? '' : ' Zuschlag ' + (same
      ? phs.map(function (ph) { return PHASE_LABEL[ph] + ' +' + fmtExact(byPhase[ph].alt) + '&nbsp;%'; }).join(', ') +
        ' je 1000&nbsp;ft und je 10&nbsp;°C über Standard.'
      : phs.map(function (ph) {
        return PHASE_LABEL[ph] + ' +' + fmtExact(byPhase[ph].alt) + '&nbsp;% je 1000&nbsp;ft und +' + fmtExact(byPhase[ph].temp) + '&nbsp;% je 10&nbsp;°C';
      }).join(', ') + ' über Standard.');
    return '<div class="perf-cond perf-rule" role="note"><b>' + TEXT.ruleHead + ':</b> ' + TEXT.ruleText + add + '</div>';
  }

  /* ── Pistenblöcke ──────────────────────────────────────────── */
  function isCross(res) {
    if (res.mode !== 'dir') return false;
    var computed = res.runways.filter(function (r) { return r.computed; });
    return computed.length > 0 && computed.every(function (r) { return r.wind.along === 0; });
  }

  // Rechnet eine Phase dieser Piste mit dem Gegenwind (Regel oder Faktortabelle des AFM, Wind in der Tabelle)?
  function windCredited(r) {
    return core.PHASES.some(function (ph) {
      var p = r[ph];
      return !!(p && p.ok && p.wind && (p.wind.applied || p.wind.inTable));
    });
  }

  // Hat eine Phase dieser Piste überhaupt einen Wert?
  function anyValue(r) {
    return core.PHASES.some(function (ph) { var p = r[ph]; return !!(p && p.ok); });
  }

  // Kopf des Pistenblocks: «Gegenwind 15 kt» bzw. «Gegenwind 15 kt (nicht angerechnet)»;
  // ohne jeden Wert (z. B. über 40 kt) kein Klammerzusatz
  function windTitle(r) {
    var w = r.wind;
    if (w.mode !== 'dir' || w.along === 0) return 'ohne Windkorrektur';
    if (w.kt >= 1) return 'Gegenwind ' + w.kt + '&nbsp;kt' + (windCredited(r) || !anyValue(r) ? '' : ' (nicht angerechnet)');
    return 'Gegenwind unter 1&nbsp;kt (nicht angerechnet)';
  }

  function reasonText(label, p) {
    switch (p.reason) {
      case 'not-in-afm':
        return label + ': ' + TEXT.noLanding + '.';
      case 'headwind-limit':
        return 'Gegenwind ' + p.wind.kt + '&nbsp;kt: über ' + fmtInt(p.limitKt) + '&nbsp;kt – kein Wert.';   // Grenze des Rechners, nicht des AFM
      case 'wind-credit-limit':
        return label + ': Windkorrektur über 50&nbsp;% – kein Wert.';
      case 'no-surface-rule':
        return label + ': keine Belagskorrektur in den Daten – kein Wert.';
      default:
        return label + ': Rechenfehler – kein Wert.';
    }
  }

  // sub: gedämpfter Zusatz unter der Zahl (nur mit Wert)
  function distCell(p, key, sub) {
    if (!p.ok) return '<td>–</td>';
    var v = fmtInt(p.m[key]) + '&nbsp;m';
    if (p.exceeds[key]) v = '<span class="' + (key === 'groundRoll' ? 'perf-red' : 'perf-amber') + '">' + v + '</span>';
    return '<td>' + v + (sub ? '<span class="perf-td-sub">' + sub + '</span>' : '') + '</td>';
  }

  // Gewichte als Aufzählung: «1.060 kg», «1.060 und 960 kg», «1.110, 1.060 und 960 kg»
  function kgList(list) {
    var s = list.map(function (t) { return fmtInt(t.kg); });
    return (s.length > 1 ? s.slice(0, -1).join(', ') + ' und ' : '') + s[s.length - 1] + '&nbsp;kg';
  }

  /* Zweite Zeile zum Start einer Piste aus dem Zustand des Kerns (takeoffLimit), nur wenn der Start mit der gewählten
     Tabelle einen Wert hat und nicht möglich ist; X ist das eingegebene Gewicht, sonst das Höchstgewicht.
     limit:       «Start mit X kg nicht möglich, bis Y kg möglich.»; ist ein Zuschlag mit minimum: true eingerechnet
                  (nasses Gras «mindestens +20 %», Gras der Super Dimona), «… bis Y kg möglich (mit Mindestzuschlag).».
                  Die Rechnung mit der Tabelle Y hat dieselben Faktoren wie die mit der gewählten Tabelle (gleiche
                  Korrekturen, gleiche Piste und Nässe; der Kern wendet Faktoren unabhängig von den Tabellenwerten an).
     Bei massRead «linear» ist Y auf ganze kg gesucht (zwischen den Tabellen interpoliert).
     none:        «Start auch mit Z kg nicht möglich.» (Z: leichteste Tabelle)
     lowest:      keine leichtere Tabelle
     wet-unknown: nass ohne Nässewert im AFM – nie «möglich bis»
     unknown:     leichtere Tabellen ohne Wert (und keine möglich); mit Wert, aber nicht möglich, werden sie genannt.
                  Bei «linear» (noValueFromKg): «…, auch nicht mit W kg. Für weniger Gewicht gibt es keinen Wert.»
                  mit W = leichtestes Gewicht mit Wert; gibt es schon direkt unter X keinen Wert, ohne «auch nicht mit».
     possible, no-value: keine Zeile */
  function limitText(rw, mass) {
    var L = rw.takeoffLimit, p = rw.takeoff;
    if (!L || !p || !p.ok || !mass) return null;
    var kgUsed = mass.inputKg !== null ? mass.inputKg : mass.maxKg;
    var no = 'Start mit ' + fmtInt(kgUsed) + '&nbsp;kg nicht möglich';
    switch (L.state) {
      case 'limit':
        var minFactor = p.factors.some(function (f) { return f.minimum === true; }) || !!(p.surface && p.surface.minimum === true);
        return no + ', bis ' + fmtInt(L.maxKg) + '&nbsp;kg möglich' + (minFactor ? ' (' + TEXT.limitMinimum + ')' : '') + '.';
      case 'none': return 'Start auch mit ' + fmtInt(L.lightestKg) + '&nbsp;kg nicht möglich.';
      case 'lowest': return no + '. ' + TEXT.limitLowest;
      case 'wet-unknown': return no + '. ' + TEXT.limitWet;
      case 'unknown':
        if (isNum(L.noValueFromKg)) {
          if (L.noValueFromKg >= Math.ceil(kgUsed) - 1) return no + '. ' + TEXT.limitNoValue;
          return no + ', auch nicht mit ' + fmtInt(L.noValueFromKg + 1) + '&nbsp;kg. ' + TEXT.limitNoValue;
        }
        var lighter = (rw.takeoffByMass || []).filter(function (t) { return t.kg < L.tableKg; });
        var val = lighter.filter(function (t) { return t.ok; }), noVal = lighter.filter(function (t) { return !t.ok; });
        if (!val.length || !noVal.length) return no + '. ' + TEXT.limitNoValue;
        return no + ', auch nicht mit ' + kgList(val) + '. Für ' + kgList(noVal) + ' gibt es keinen Wert.';
      default: return null;
    }
  }

  // Satz zu einem Belagszuschlag mit minimum: true: «Start: Gras mind. +20 % – kann länger sein.»; sonst null
  function minimumSurfaceText(label, p) {
    var sf = p && p.ok ? p.surface : null;
    if (!sf || sf.minimum !== true) return null;
    return label + ': ' + (SURFACE_LABEL[sf.surface] || esc(sf.surface)) + ' mind. +' + fmtExact(sf.percent) + '&nbsp;% – kann länger sein.';
  }

  // Ist der Start auf dieser Piste laut AFM nicht möglich (mit Wert und zu lang)?
  function startNotPossible(rw) {
    var L = rw.takeoffLimit;
    return !!L && L.state !== 'possible' && L.state !== 'no-value';
  }

  function blockHtml(rw, mass) {
    var phases = [['Start', rw.takeoff], ['Landung', rw.landing]];
    var rows = phases.map(function (x) {
      var p = x[1];
      return '<tr><th scope="row">' + x[0] + '</th>' + distCell(p, 'groundRoll') + distCell(p, 'overObstacle', p === rw.landing ? TEXT.landTotalBr : '') +
        '<td>' + fmtInt(p.availableM) + '&nbsp;m</td></tr>';
    }).join('');
    var seen = {};
    var findings = [];
    phases.forEach(function (x, k) {
      var label = x[0], p = x[1], h = null;
      if (p.ok) {
        // Je Phase höchstens eine Feststellung, die schwerere gewinnt
        if (p.exceeds.groundRoll) h = '<div class="perf-finding perf-red">' + label + ': Rollstrecke länger als verfügbar.</div>';
        else if (p.exceeds.overObstacle) h = '<div class="perf-finding perf-amber">' + label + (p === rw.landing ? ': Gesamtstrecke ab 15&nbsp;m Höhe' : ': über 15 m') + ' länger als verfügbar.</div>';
      } else if (p.reason === 'not-in-afm') {
        // Landung fehlt im AFM (E6): Eigenschaft des Musters, kein Rechenproblem – gedämpft statt rot
        h = '<div class="perf-finding perf-absent">' + reasonText(label, p) + '</div>';
      } else {
        h = '<div class="perf-finding perf-nov">' + reasonText(label, p) + '</div>';
      }
      if (h && !seen[h]) { seen[h] = true; findings.push(h); }
      // Nach der Feststellung zum Start: bis zu welchem Gewicht er möglich wäre, in derselben Farbe
      var lim = k === 0 ? limitText(rw, mass) : null;
      if (lim) findings.push('<div class="perf-finding ' + (p.exceeds.groundRoll ? 'perf-red' : 'perf-amber') + '">' + lim + '</div>');
      // Belagszuschlag, den das AFM nur als Mindestwert nennt (Super Dimona: Gras «mindestens 20 %»): ohne Aufklappen
      // sichtbar, in der Hinweisfarbe; nicht in der Kurzzeile
      var mn = minimumSurfaceText(label, p);
      if (mn) findings.push('<div class="perf-finding perf-min">' + mn + '</div>');
    });
    return '<section class="perf-block" aria-label="Piste ' + esc(rw.id) + '">' +
      '<div class="perf-block-title"><span class="perf-rwy">Piste ' + esc(rw.id) + '</span> · <span class="perf-wind">' + windTitle(rw) + '</span></div>' +
      '<table class="perf-table"><thead><tr><th></th><th scope="col">Rollstrecke</th><th scope="col">über 15 m</th><th scope="col">verfügbar</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>' +
      (findings.length ? '<div class="perf-findings">' + findings.join('') + '</div>' : '') +
      '</section>';
  }

  // Faktorzeile nur für Faktoren, die immer gelten
  function factorLineHtml(ac) {
    var items = [];
    core.PHASES.forEach(function (ph) {
      if (phaseAbsent(ac, ph)) return;
      ac.charts[ph].corrections.forEach(function (c) {
        if (c.kind === 'factor' && c.when === 'always') items.push({ ph: ph, c: c });
      });
    });
    if (!items.length) return '';
    var sameLabel = items.every(function (x) { return x.c.labelDe === items[0].c.labelDe; });
    var parts = items.map(function (x) {
      return PHASE_LABEL[x.ph] + ' × ' + fmtFactor(x.c.factor) + ' (' + (sameLabel ? '' : esc(x.c.labelDe) + ', ') + esc(x.c.refDe) + ')';
    });
    return '<div class="perf-factor">Eingerechnet nach AFM: ' + (sameLabel ? esc(items[0].c.labelDe) + ' – ' : '') + parts.join(', ') + '.</div>';
  }

  /* ── Rechenweg und Quellen ─────────────────────────────────────
     Aufbau: Zeile «Eingaben», Zeile «AFM» (Bedingungen laut AFM aus techniqueDe), je Rechnung eine Schritt-Tabelle
     (Zeilen = Schritte, Spalten = Rollstrecke und über 15 m, je Phase ein Block mit Quelle), darunter die kurze
     Lesehilfe. Pisten mit derselben Rechnung (windstill, ohne Windrichtung, Wind quer bei gleichem Belag) teilen sich
     eine Tabelle. Texte kurz (VERSION 9, Wunsch des Benutzers vom 20.11.2026).
     Stufen je Phase in der Reihenfolge des Kerns: Ablesung (Tabellenzellen, Gewicht; bei einer Tabelle mit «Std» zuerst
     Standardtemperatur und Abweichung) → Faustregeln (nur Punkt-Tabelle, deutlich markiert) → Gegenwind (Faktortabelle
     oder Regel des AFM; steht der Wind in der Tabelle, nur ein Hinweis) → Belag (Zuschlag aus der Rollstrecke oder je
     Strecke) → AFM-Faktoren → (ft → m) → aufgerundet. Fehlt die Phase im AFM, steht nur «kein AFM-Wert».
     Zwischenwerte exakt; nur das letzte Wertepaar vor dem Aufrunden auf ganze Meter (bei Tabellen in ft das Paar
     in m) erscheint auf 0,01 aufgerundet. Das ist zulässig, weil ceil(ceil_0,01(x)) = ceil(x).
     Nicht angezeigt werden footerDe, readingRuleDe, massNoteDe, conditionsDe, notesDe, variantDe, der Titel der Tabelle
     und die Einzelheiten der Quellen (title, number, issue …); sie bleiben als Beleg in den Flugzeugdaten. */
  // Einheit einer Tabellenachse: aus der Ablesung (lookup.axes[k].unit), sonst nach der Grösse
  var UNIT_LABEL = { ft: 'ft', m: 'm', degC: '°C', kt: 'kt' };
  var AXIS_UNIT = { pressureAltitude: 'ft', temperature: '°C', temperatureDeviation: '°C', headwind: 'kt' };
  function axisUnit(a) { return a.unit && UNIT_LABEL[a.unit] ? UNIT_LABEL[a.unit] : (AXIS_UNIT[a.quantity] || ''); }

  function lastStep(p) {
    if (!p.ok) return '';
    if (p.unit === 'ft') return 'meters';
    if (p.factors.length) return 'factor' + (p.factors.length - 1);
    if (p.surface) return 'surface';
    if (p.wind.applied) return 'wind';
    if (p.rules && p.rules.length) return 'rule' + (p.rules.length - 1);
    return 'table';
  }

  // Wert einer Achse: «2.000 ft», «906 m», «20 °C», «10 kt»; die Temperaturabweichung wie im AFM gedruckt: «Std»,
  // «Std+20 °C», «Std−20 °C»
  function axisValueText(a, v) {
    if (a.quantity === 'temperatureDeviation') {
      if (Math.abs(v) < 1e-9) return 'Std';
      return 'Std' + (v > 0 ? '+' : '−') + fmtExact(Math.abs(v)) + '&nbsp;°C';
    }
    var unit = axisUnit(a);
    return fmtExact(v) + (unit ? '&nbsp;' + unit : '');
  }

  /* Tabellenausschnitt wie im AFM (VERSION 10, Wunsch des Benutzers vom 21.11.2026, Variante A): Zeilen = erste Achse
     (Druckhöhe), Spalten = zweite Achse (Temperatur bzw. Abweichung von Std). Wird auf einer Achse interpoliert, steht die
     Eingabe als eigene Zeile bzw. Spalte zwischen den zwei Tabellenwerten; sonst ist die abgelesene Zeile bzw. Spalte
     markiert (blau). Im Schnittpunkt steht fett der Wert dafür, die übrigen Zellen der blauen Zeile und Spalte bleiben
     bei Interpolation leer. Jede Zelle: oben die Rollstrecke, darunter über 15 m, ohne Einheit (die nennt die Legende).
     Weitere Achsen (Gegenwind der Dimona): je verwendetem Tabellenwert ein eigener Ausschnitt, im Schnittpunkt der Wert
     für diesen Tabellenwert. Die Tabellenzellen stammen aus lookup.corners, der Schnittpunkt aus lookup.values; nur bei
     mehreren Ausschnitten wird er je Ausschnitt nachgerechnet, wie im Kern (erst multiplizieren, dann teilen). */
  var AXIS_NAME = { headwind: 'Gegenwind' };

  // Eingabe einer Achse: die Temperatur mit einer Nachkommastelle wie in den Eingaben («5,0 °C»), sonst wie ein Achsenwert
  function axisInputText(a) {
    return a.quantity === 'temperature' ? fmtDec(a.input, 1) + '&nbsp;°C' : axisValueText(a, a.input);
  }

  // Zeilen bzw. Spalten einer Achse. x: Linie durch den Schnittpunkt (blau); input: Linie der Eingabe ohne Tabellenwerte
  function afmLine(a) {
    if (!a) return [{ v: null, label: '', x: true, input: false }];
    if (!a.interpolated) return [{ v: a.value, label: axisValueText(a, a.value), x: true, input: false }];
    return [
      { v: a.lower, label: axisValueText(a, a.lower), x: false, input: false },
      { v: null, label: axisInputText(a), x: true, input: true },
      { v: a.upper, label: axisValueText(a, a.upper), x: false, input: false }
    ];
  }

  // Tabellenwerte der weiteren Achsen (ab der dritten), je Ausschnitt einer: interpoliert die untere und die obere
  function afmCombos(lk) {
    var combos = [[]];
    lk.axes.slice(2).forEach(function (a) {
      var vs = a.interpolated ? [a.lower, a.upper] : [a.value], next = [];
      combos.forEach(function (c) { vs.forEach(function (v) { next.push(c.concat([v])); }); });
      combos = next;
    });
    return combos;
  }

  // Werte einer Tabellenzelle aus lookup.corners: Zeilenwert rv, Spaltenwert cv, Werte der weiteren Achsen combo; sonst null
  function afmCell(lk, rv, cv, combo) {
    var want = [rv].concat(lk.axes.length > 1 ? [cv] : [], combo);
    for (var i = 0; i < lk.corners.length; i++) {
      var av = lk.corners[i].axisValues, ok = av.length === want.length;
      for (var k = 0; ok && k < want.length; k++) ok = av[k] === want[k];
      if (ok) return lk.corners[i].values;
    }
    return null;
  }

  // Linear zwischen zwei Wertepaaren mit dem Gewicht der Achse a (num / den)
  function afmLerp(lo, hi, a) {
    var r = {};
    Object.keys(lo).forEach(function (k) { r[k] = lo[k] + a.num * (hi[k] - lo[k]) / a.den; });
    return r;
  }

  // Wert im Schnittpunkt eines Ausschnitts: in jeder Zeile zuerst zwischen den Spalten, dann zwischen den Zeilen
  function afmValue(lk, combo) {
    var a0 = lk.axes[0], a1 = lk.axes[1];
    function inRow(rv) {
      if (!a1 || !a1.interpolated) return afmCell(lk, rv, a1 ? a1.value : null, combo);
      var lo = afmCell(lk, rv, a1.lower, combo), hi = afmCell(lk, rv, a1.upper, combo);
      return lo && hi ? afmLerp(lo, hi, a1) : null;
    }
    if (!a0.interpolated) return inRow(a0.value);
    var lo = inRow(a0.lower), hi = inRow(a0.upper);
    return lo && hi ? afmLerp(lo, hi, a0) : null;
  }

  // Zelle: Rollstrecke, darunter über 15 m
  function afmPair(v) {
    return v ? fmtExact(v.groundRoll) + '<span class="perf-afm-2">' + fmtExact(v.overObstacle) + '</span>' : '';
  }

  // Ein Ausschnitt; cap: Kopf links oben («1.100 kg», «Gegenwind 5 kt»), x: Wert im Schnittpunkt
  function afmTable(lk, combo, cap, x) {
    var rows = afmLine(lk.axes[0]), cols = afmLine(lk.axes[1]);
    var h = '<table class="perf-afm"><thead><tr><th class="perf-afm-cap" scope="col">' + cap + '</th>' +
      cols.map(function (c) { return '<th scope="col"' + (c.x ? ' class="perf-afm-in"' : '') + '>' + c.label + '</th>'; }).join('') +
      '</tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr><th scope="row"' + (r.x ? ' class="perf-afm-in"' : '') + '>' + r.label + '</th>';
      cols.forEach(function (c) {
        if (r.x && c.x) h += '<td class="perf-afm-x">' + afmPair(x) + '</td>';
        else if (r.input || c.input) h += '<td class="perf-afm-in"></td>';
        else h += '<td' + (r.x || c.x ? ' class="perf-afm-in"' : '') + '>' + afmPair(afmCell(lk, r.v, c.v, combo)) + '</td>';
      });
      h += '</tr>';
    });
    return h + '</tbody></table>';
  }

  // Ablesung einer Tabelle: der Ausschnitt bzw. die Ausschnitte, danach der Wert in den Spalten der Schritt-Tabelle:
  // «interpoliert», «interpoliert für 6 kt» (weitere Achse) bzw. «Tabellenwert». pre: Gewicht der Tabelle, wenn zwischen
  // zwei Tabellen interpoliert wird («1.100 kg»), sonst leer; dann steht der Wert nur im Ausschnitt (die Zeile
  // «interpoliert für … kg» folgt in stepRows), ausser es gibt mehrere Ausschnitte. Punkt-Tabelle (E8): «AFM 0 ft / 15 °C».
  // h: Zeilen davor, ergänzt zurückgegeben; land: Block der Landung (Spaltentitel).
  function lookupRows(h, lk, u, pre, up, land) {
    var p0 = pre ? pre + ' · ' : '';
    if (lk.point) {
      var c = lk.conditions || {};
      return withCols(h, land) + stepRow('AFM ' + p0 + (isNum(c.pressureAltitudeFt) ? fmtInt(c.pressureAltitudeFt) : '0') + '&nbsp;ft / ' +
        (isNum(c.temperatureC) ? fmtInt(c.temperatureC) : '15') + '&nbsp;°C', lk.values, u, up);
    }
    var extra = lk.axes.slice(2), combos = afmCombos(lk);
    var grids = combos.map(function (combo) {
      var cap = [pre].concat(extra.map(function (a, i) {
        return (AXIS_NAME[a.quantity] ? AXIS_NAME[a.quantity] + ' ' : '') + axisValueText(a, combo[i]);
      })).filter(Boolean).join(' · ');
      return afmTable(lk, combo, cap, combos.length > 1 ? afmValue(lk, combo) : lk.values);
    }).join('');
    h += '<tr class="perf-steps-afm"><td colspan="3">' + grids + '</td></tr>';
    if (pre && combos.length < 2) return h;
    var more = extra.filter(function (a) { return a.interpolated; });
    var label = more.length ? 'interpoliert für ' + more.map(axisInputText).join(' / ')
      : (lk.interpolated ? 'interpoliert' : 'Tabellenwert');
    return withCols(h, land) + stepRow(p0 + label, lk.values, u, up);
  }

  // Standardtemperatur der Tabelle (E3) und Abweichung, vor der Ablesung, als erklärender Satz (VERSION 11, Wunsch des
  // Benutzers vom 21.11.2026, Variante C; die Tabelle selbst bleibt mit «Std−20 °C», «Std−1,9672 °C», «Std» wie im AFM):
  // «Std = Standardtemperatur laut AFM: 7 °C auf 2.500 ft, −1 °C auf 5.000 ft, auf 2.729 ft 6,2672 °C. Die gemessenen
  // 4,3 °C liegen 1,9672 °C darunter.» Genau auf einer Höhenzeile bzw. unter der tiefsten nur deren Std. Zahlen exakt wie
  // im Spaltenkopf des Ausschnitts; nur unter Std−20 °C nennt der Satz die tatsächliche Abweichung, während die Spalte
  // «Std−20 °C» bleibt (unter der Tabelle gilt der kleinste Wert).
  function stdRow(lk) {
    var src = lk.mass ? lk.mass.upper : lk, a = null;
    (src.axes || []).forEach(function (x) { if (x.quantity === 'temperatureDeviation' && x.std) a = x; });
    if (!a) return '';
    var s = a.std, pu = UNIT_LABEL[s.unit] || 'ft';
    function deg(v) { return fmtExact(v) + '&nbsp;°C'; }
    function alt(v) { return fmtExact(v) + '&nbsp;' + pu; }
    var std = s.interpolated
      ? deg(s.lowerStdC) + ' auf ' + alt(s.lower) + ', ' + deg(s.upperStdC) + ' auf ' + alt(s.upper) + ', auf ' +
        alt(s.pressureAltitude) + ' ' + deg(s.stdTempC)
      : deg(s.stdTempC) + ' auf ' + alt(s.value);
    var dev = a.input;
    var rel = dev === 0 ? 'entsprechen genau Std' : 'liegen ' + deg(Math.abs(dev)) + (dev < 0 ? ' darunter' : ' darüber');
    return noteRow('Std = Standardtemperatur laut AFM: ' + std + '. Die gemessenen ' + fmtDec(s.tempC, 1) + '&nbsp;°C ' + rel + '.');
  }

  // Zeile eines Schritts: Beschriftung, Rollstrecke, Strecke über 15 m; cls: Klasse der Zeile (Faustregel)
  function stepRow(label, v, unit, up, cls) {
    var f = up ? fmtUp2 : fmtExact;
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th scope="row">' + label + '</th><td>' + f(v.groundRoll) + '&nbsp;' + unit +
      '</td><td>' + f(v.overObstacle) + '&nbsp;' + unit + '</td></tr>';
  }
  // Zeile ohne Zahlen
  function noteRow(text, cls) {
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="perf-steps-note" colspan="3">' + text + '</td></tr>';
  }
  // Abbruch der Phase: kein Wert
  function stopRow(label) { return '<tr><th scope="row">' + label + '</th><td class="perf-nov" colspan="2">kein Wert</td></tr>'; }

  // Faustregel (E8): Kopfzeile «Faustregel UK CAA (nicht AFM)», dann je Regel Eingabe und Faktor:
  // «Druckhöhe 2.972 ft: × 1,2972», «Temperatur 4,7 °C, Std ≈9,12 °C: × 1» (Std = Standardtemperatur auf Druckhöhe, ISA)
  function ruleRows(p, u, last) {
    var rules = p.rules || [];
    if (!rules.length) return '';
    var h = noteRow(TEXT.ruleStepHead, 'perf-steps-rule-h');
    rules.forEach(function (r, i) {
      var s;
      if (r.kind === 'altitudeRule') {
        s = 'Druckhöhe ' + fmtInt(r.creditedFt) + '&nbsp;ft' +
          (isNum(r.pressureAltitudeFt) && r.pressureAltitudeFt < r.creditedFt ? ' (unter 0&nbsp;ft keine Gutschrift)' : '') +
          ': × ' + fmtFactorExact(r.factor);
      } else {
        s = 'Temperatur ' + fmtDec(r.tempC, 1) + '&nbsp;°C, Std ' + fmtExact(r.isaC) + '&nbsp;°C: × ' + fmtFactorExact(r.factor);
      }
      h += stepRow(s, r.after, u, last === 'rule' + i, 'perf-steps-rule');
    });
    return h;
  }

  // Gegenwind-Regel des AFM für die Beschriftung: wie findRule im Kern die erste (der Kern lässt höchstens eine je Tabelle zu)
  function headwindRule(ch) {
    for (var i = 0; i < ch.corrections.length; i++) if (ch.corrections[i].kind === 'headwind') return ch.corrections[i];
    return null;
  }

  // Faktor aus der Gegenwind-Tabelle des AFM (E4): «× 0,75 (AFM, linear)»; genau auf einem Stützpunkt «(AFM)», über dem
  // letzten «(AFM, ab 30 kt)», ein linearer Wert mit mehr als drei Dezimalen «(AFM, linear, aufgerundet)»
  function factorTableText(w) {
    var pts = w.points || [];
    var how = pts.length === 2 ? ', linear' : (w.aboveHighest && pts.length ? ', ab ' + fmtInt(pts[0][0]) + '&nbsp;kt' : '');
    var up = isNum(w.factorRaw) && Math.abs(w.factorRaw - w.factor) > 1e-9 ? ', aufgerundet' : '';
    return '× ' + fmtExact(w.factor) + ' (AFM' + how + up + ')';
  }

  // Ausschnitt der Gegenwind-Faktortabelle (E4, VERSION 10), eine Zeile wie der Tabellenausschnitt: die zwei Stützpunkte,
  // dazwischen blau der Gegenwind, im Schnittpunkt fett der verwendete Faktor; genau auf einem Stützpunkt bzw. über dem
  // letzten nur dieser (blau). Werte aus der Rechnung (w.points, w.factor).
  function factorTableRow(w) {
    var pts = w.points || [];
    if (!pts.length) return '';
    var cols = pts.length === 2
      ? [{ label: fmtInt(pts[0][0]) + '&nbsp;kt', f: pts[0][1] }, { label: fmtInt(w.kt) + '&nbsp;kt', x: true }, { label: fmtInt(pts[1][0]) + '&nbsp;kt', f: pts[1][1] }]
      : [{ label: fmtInt(pts[0][0]) + '&nbsp;kt', x: true }];
    return '<tr class="perf-steps-afm"><td colspan="3"><table class="perf-afm"><thead><tr><th class="perf-afm-cap" scope="col">Gegenwind</th>' +
      cols.map(function (c) { return '<th scope="col"' + (c.x ? ' class="perf-afm-in"' : '') + '>' + c.label + '</th>'; }).join('') +
      '</tr></thead><tbody><tr><th scope="row" class="perf-afm-in">Faktor</th>' +
      cols.map(function (c) { return c.x ? '<td class="perf-afm-x">' + fmtExact(w.factor) + '</td>' : '<td class="perf-afm-in">' + fmtExact(c.f) + '</td>'; }).join('') +
      '</tr></tbody></table></td></tr>';
  }

  // Grösster Tabellenwind (Gegenwind als Tabellenachse, E2) einer Ablesung, sonst null
  function maxTableWind(lk) {
    var src = lk && lk.mass ? lk.mass.upper : lk, v = null;
    ((src && src.axes) || []).forEach(function (a) { if (a.quantity === 'headwind') v = a.value; });
    return v;
  }

  // Seite(n) der Fundstelle: «S. 5.03», «S. MT5-7 und MT5-8»; ohne Seite die Abbildung
  function pageText(r1, r2) {
    var p1 = r1 && str(r1.page) ? r1.page : null, p2 = r2 && str(r2.page) ? r2.page : null;
    if (p1 && (!p2 || p2 === p1)) return 'S. ' + esc(p1);
    if (p1 && p2) return 'S. ' + esc(p1) + ' und ' + esc(p2);
    var f1 = r1 && str(r1.figure) ? esc(r1.figure) : '';
    return f1;
  }

  // Gewicht der Tabelle(n) im Kopf einer Phase: « · 1.100 kg» bzw. « · 1.100 und 1.000 kg»
  function tablesAdd(mass) {
    return ' · ' + (mass.interpolated ? fmtInt(mass.tableKg) + ' und ' + fmtInt(mass.lowerKg) : fmtInt(mass.tableKg)) + '&nbsp;kg';
  }

  // Block einer Phase: Kopfzeile «Start · AFM S. 5.03 · 1.100 kg» (Quelle der gewählten Tabelle der Phase, bei
  // Interpolation im Gewicht beider Tabellen), dann die Schritte bis zum aufgerundeten Ergebnis, danach extra (Zeile je
  // Starttabelle). Hat nur der Start mehrere Tabellen, nennt der Kopf der Landung das maximale Landegewicht.
  function phaseRows(ph, p, ac, masses, extra) {
    if (p && p.reason === 'not-in-afm') {
      return '<tr class="perf-steps-ph"><th colspan="3" scope="rowgroup">' + PHASE_LABEL[ph] + '</th></tr>' + noteRow(TEXT.noLanding) + (extra || '');
    }
    var ch = ac.charts[ph], land = ph === 'landing';
    var mass = masses[ph], tm = masses.takeoff;
    var src = ac.sources[ch.source] || {};
    var name = ch.source === 'afm' ? 'AFM' : esc(str(src.labelDe) || ch.source);
    var two = !!(mass && mass.interpolated);
    var r1 = mass && mass.tableRef ? mass.tableRef : ch.ref, r2 = two ? mass.lowerRef : null;
    var where = pageText(r1, r2);
    var add = '';
    if (mass && mass.tableCount > 1) add = tablesAdd(mass);
    else if (ph === 'landing' && tm && tm.tableCount > 1) add = ' · max. ' + fmtInt(mass ? mass.maxKg : tm.maxKg) + '&nbsp;kg';
    return '<tr class="perf-steps-ph"><th colspan="3" scope="rowgroup">' + PHASE_LABEL[ph] + ' <span class="perf-steps-src">· ' +
      name + (where ? ' ' + where : '') + add + '</span></th></tr>' +
      stepRows(p, ch, land) + (land ? flightRows(p) : '') + (extra || '');
  }

  /* Spaltentitel direkt über der ersten Wertzeile nach einem Ausschnitt (VERSION 14). Die zweite Spalte ist beim Start die
     Strecke über 15 m, bei der Landung die gesamte Strecke aus 15 m Höhe bis zum Stillstand (Flug bis zum Aufsetzen +
     Rollstrecke) und nach dem Ergebnis der Flug allein. */
  function colsRow(land) {
    return '<tr class="perf-steps-cols"><td></td><th scope="col">Rollstrecke</th><th scope="col">' + (land ? TEXT.landTotalBr : TEXT.startTotal) + '</th></tr>';
  }
  // h mit Spaltentiteln am Ende, wenn seit dem letzten Ausschnitt (bzw. seit Beginn) noch keine stehen
  function withCols(h, land) {
    return h + (h.lastIndexOf('"perf-steps-cols"') <= h.lastIndexOf('"perf-steps-afm"') ? colsRow(land) : '');
  }

  // Flug = gesamt − Rollstrecke der aufgerundeten Werte, damit die Summe mit den angezeigten Zahlen aufgeht. Die Notiz nennt
  // den Flug laut AFM und was ihn danach ändert (Vergleich nach jedem Schritt), nur wenn ihn ein Schritt ändert.
  function flightRows(p) {
    if (!p.ok) return '';
    function flight(v) { return v.overObstacle - v.groundRoll; }
    var afm = flight(p.lookup.values), cur = afm, by = [];
    function step(v, name) {
      if (!v) return;
      var x = flight(v);
      if (Math.abs(x - cur) > 1e-6 && by.indexOf(name) < 0) by.push(name);
      cur = x;
    }
    (p.rules || []).forEach(function (r) { step(r.after, 'die Faustregel'); });
    step(p.afterWind, 'den Gegenwind');
    if (p.surface) step(p.surface.after, 'den Zuschlag für ' + (SURFACE_LABEL[p.surface.surface] || esc(p.surface.surface)));
    p.factors.forEach(function (f) { step(f.after, f.when === 'wet' ? 'den Faktor für Nässe' : 'den Faktor'); });
    if (by.length && p.unit === 'ft') by.push('die Umrechnung in Meter');
    var whole = Math.abs(afm - Math.round(afm)) < 1e-6;
    return '<tr class="perf-steps-air"><th scope="row">' + TEXT.landFlight + '</th><td></td><td>' + fmtInt(p.m.overObstacle - p.m.groundRoll) + '&nbsp;m</td></tr>' +
      noteRow(TEXT.landSameRoll + (by.length ? (p.lookup.point ? ' Laut AFM' : ' Laut AFM-Tabelle') + ' sind es ' + (whole ? '' : 'rund ') + fmtInt(Math.round(afm)) + '&nbsp;' + p.unit +
        ' Flug, danach geändert durch ' + listDe(by) + '.' : ''));
  }

  // Schritte einer Phase. Alle Werte stammen aus der Rechnung (p). Aus den Flugzeugdaten (ch) kommt nur bei der
  // Prozentregel des Winds deren Satz je kt (das Ergebnis der Rechnung enthält nur das abgerundete Prozent).
  // Ablesung: die Legende, der Tabellenausschnitt und der Wert daraus; bei Interpolation im Gewicht zuerst der Ausschnitt
  // der schwereren, dann der leichteren Tabelle und zuletzt der Wert für das Gewicht.
  // land: Block der Landung (Legende).
  function stepRows(p, ch, land) {
    var h = '';
    var u = p.unit, lk = p.lookup, last = lastStep(p), w = p.wind;
    h += stdRow(lk);
    if (!(lk.mass ? lk.mass.upper : lk).point) h += noteRow('AFM-Tabelle in ' + u + ': ' + (land ? TEXT.calcAfmLanding : TEXT.calcAfm));
    if (lk.mass) {
      var mm = lk.mass;
      h = lookupRows(h, mm.upper, u, fmtInt(mm.upperKg) + '&nbsp;kg', false, land);
      h = lookupRows(h, mm.lower, u, fmtInt(mm.lowerKg) + '&nbsp;kg', false, land);
      h = withCols(h, land) + stepRow('interpoliert für ' + fmtInt(mm.kg) + '&nbsp;kg', p.table, u, last === 'table');
    } else {
      h = lookupRows(h, lk, u, '', last === 'table', land);
    }
    h += ruleRows(p, u, last);
    if (!p.ok && p.reason === 'headwind-limit') return h + stopRow('Gegenwind ' + w.kt + '&nbsp;kt: über ' + fmtInt(p.limitKt) + '&nbsp;kt');
    if (w.inTable) {
      // Wind als Tabellenachse (E2): steht schon in der Ablesung
      if (w.kt >= 1) {
        var mx = maxTableWind(lk);
        h += noteRow('Gegenwind ' + w.kt + '&nbsp;kt: in der AFM-Tabelle' + (w.aboveHighest && isNum(mx) ? ' (Wert für ' + fmtInt(mx) + '&nbsp;kt)' : ''));
      }
    } else if (w.kt >= 1 && w.applied) {
      // Regel des AFM und ihr Ergebnis: ganzzahlig «= −70 m», sonst «, abgerundet −22 m» (zur längeren Strecke)
      var s = 'Gegenwind ' + w.kt + '&nbsp;kt', per = (w.per === 1 ? '' : fmtExact(w.per) + '&nbsp;') + 'kt';
      if (w.type === 'factorTable') {
        s += ' ' + factorTableText(w);
        h += factorTableRow(w);
      } else if (w.type === 'percentPer') {
        var rule = headwindRule(ch);
        var pct = rule && rule.type === 'percentPer' ? Math.abs(rule.percent) : null;
        s += ': ';
        if (pct !== null) s += '−' + fmtExact(pct) + '&nbsp;% je ' + per + (Math.abs(pct * w.kt / w.per - w.percent) < 1e-9 ? ' = ' : ', abgerundet ');
        s += '−' + w.percent + '&nbsp;%';
      } else {
        s += ': −' + fmtExact(w.perKt) + '&nbsp;' + u + ' je ' + per +
          (Math.abs(w.perKt * w.kt / w.per - w.reduction) < 1e-9 ? ' = −' : ', abgerundet −') + fmtInt(w.reduction) + '&nbsp;' + u;
      }
      if (!p.ok && p.reason === 'wind-credit-limit') return h + stopRow(s + ', über 50&nbsp;%');
      h = withCols(h, land) + stepRow(s, p.afterWind, u, last === 'wind');
    } else if (w.kt >= 1) {
      h += noteRow(TEXT.calcNoWindRule);
    }
    if (!p.ok) {
      return h + stopRow(p.reason === 'no-surface-rule' ? 'keine Belagskorrektur'
        : (p.reason === 'wind-credit-limit' ? 'Gegenwind: über 50&nbsp;%' : 'Rechenfehler'));
    }
    if (p.surface) {
      var sf = p.surface, lbl = (SURFACE_LABEL[sf.surface] || esc(sf.surface)) + (sf.minimum ? ' mind.' : '');
      if (sf.type === 'percentOfEach') {
        // Zuschlag je Strecke (E5): beide Strecken × (100 + p) / 100
        h += stepRow(lbl + ' × ' + fmtExact(sf.factor), sf.after, u, last === 'surface');
      } else {
        // Zuschlag aus der Rollstrecke auf beide Strecken, mit Vorzeichen; gerundet «≈+38,83» statt «+≈38,83»
        var inc = fmtExact(sf.inc);
        inc = inc.charAt(0) === '≈' ? '≈+' + inc.slice(1) : '+' + inc;
        h += stepRow(lbl + ' +' + fmtExact(sf.percent) + '&nbsp;% der Rollstrecke (' + inc + '&nbsp;' + u + ')', sf.after, u, last === 'surface');
      }
    }
    p.factors.forEach(function (f, i) {
      // Nässe: «nass: Faktor 1,15 (AFM, ca.)» bzw. «nass: Faktor mind. 1,20 (AFM)»; andere Faktoren mit ihrer Bezeichnung
      var lbl = f.when === 'wet'
        ? 'nass: Faktor ' + (f.minimum ? 'mind. ' + fmtFactor(f.factor) + ' (AFM)' : fmtFactor(f.factor) + ' (AFM, ca.)')
        : esc(f.labelDe) + (f.minimum ? ': mindestens × ' : ' × ') + fmtFactor(f.factor);
      h += stepRow(lbl, f.after, u, last === 'factor' + i);
    });
    if (p.wetFactorMissing) h += noteRow(TEXT.calcNoWet);
    if (u === 'ft') h += stepRow('in Meter (× ' + fmtExact(core.FT_M) + ')', p.meters, 'm', true);
    return h + '<tr class="perf-steps-res"><th scope="row">aufgerundet</th><td>' + fmtInt(p.m.groundRoll) + '&nbsp;m</td><td>' +
      fmtInt(p.m.overObstacle) + '&nbsp;m</td></tr>';
  }

  // Zusatz zur Piste: «(290°) · Gegenwind 15,90 kt → 15 kt» (Komponente abgeschnitten, fmtKt2), ohne Wind kurz der Grund
  function runwayNote(rw) {
    var w = rw.wind;
    if (w.mode === 'calm') return ' · windstill';
    if (w.mode === 'nodir') return ' · ohne Windrichtung';
    if (w.along === 0) return ' · Wind quer';
    return ' (' + fmtInt(rw.bearingTrue) + '°) · Gegenwind ' + fmtKt2(w.componentKt) + '&nbsp;kt → ' + w.kt + '&nbsp;kt';
  }

  // Zeile je Starttabelle unter dem Start: Strecke über 15 m mit jeder Tabelle (Grundlage von «möglich bis»). Ohne die
  // verfügbare Länge, damit Pisten mit gleicher Rechnung weiter eine Tabelle teilen.
  function byMassRow(rw) {
    return noteRow('Über 15 m je Tabelle: ' + rw.takeoffByMass.map(function (t) {
      return fmtInt(t.kg) + '&nbsp;kg ' + (t.ok ? fmtInt(t.m.overObstacle) + '&nbsp;m' : 'kein Wert');
    }).join(' · '));
  }

  function stepsTable(rw, ac, masses, byMass) {
    return '<table class="perf-steps">' +
      core.PHASES.map(function (ph) {
        return '<tbody>' + phaseRows(ph, rw[ph], ac, masses, ph === 'takeoff' && byMass ? byMassRow(rw) : '') + '</tbody>';
      }).join('') + '</table>';
  }

  // Gewicht in den Eingaben: «1.100 kg, Landung 1.100 kg», unter der leichtesten Tabelle mit deren Gewicht in Klammern;
  // bei einer Starttabelle «800 kg (einzige AFM-Tabelle)»
  function massEntry(mass, ml) {
    if (mass.tableCount < 2) return fmtInt(mass.maxKg) + '&nbsp;kg (einzige AFM-Tabelle)';
    var kg = mass.inputKg !== null ? mass.inputKg : mass.maxKg;
    var s = fmtInt(kg) + '&nbsp;kg' + (mass.belowLowest ? ' (Tabelle ' + fmtInt(mass.tableKg) + '&nbsp;kg)' : '');
    if (ml) {
      s += ', Landung ' + fmtInt(ml.kg) + '&nbsp;kg' + (ml.tableCount > 1 && ml.belowLowest ? ' (Tabelle ' + fmtInt(ml.tableKg) + '&nbsp;kg)' : '');
    }
    return s;
  }

  // Aufzählung «A», «A und B», «A, B und C»
  function listDe(items) {
    return items.length > 1 ? items.slice(0, -1).join(', ') + ' und ' + items[items.length - 1] : (items[0] || '');
  }

  /* Lesehilfe unter dem Rechenweg (VERSION 9, kurz): Ablesung (linear bzw. nächsthöherer Tabellenwert, unter der Tabelle
     der kleinste Wert, darüber keiner – nur bei Mustern mit Tabellenachsen), Rundung, Grenzen; dazu höchstens ein Zusatz
     je Muster: Faustregel, sonst «Std», sonst der grösste Tabellenwind. Eine fehlende Phase zählt nicht. */
  function readingText(ac) {
    var phs = core.PHASES.filter(function (ph) { return !phaseAbsent(ac, ph); });
    var reads = {}, f = { std: false, hwMax: null, point: false, axes: false };
    phs.forEach(function (ph) {
      var ch = ac.charts[ph];
      if (ch.table.type === 'point') f.point = true;
      (ch.table.axes || []).forEach(function (a) {
        f.axes = true;
        reads[a.read] = true;
        if (a.quantity === 'temperatureDeviation') f.std = true;
        if (a.quantity === 'headwind' && Array.isArray(a.values) && a.values.length) f.hwMax = a.values[a.values.length - 1];
      });
      if (ch.lowerWeights) reads[ch.massRead === 'linear' ? 'linear' : 'nextHigher'] = true;
    });
    var s = [];
    if (f.axes) s.push(reads.linear && reads.nextHigher ? TEXT.calcMixed : (reads.nextHigher ? TEXT.calcNextHigher : TEXT.calcLinear));
    s.push(TEXT.calcRound, TEXT.calcLimits);
    if (f.point) s.push(TEXT.calcRule);
    else if (f.std) s.push(TEXT.calcStd);
    else if (isNum(f.hwMax)) s.push('Über ' + fmtInt(f.hwMax) + '&nbsp;kt Gegenwind gilt der ' + fmtInt(f.hwMax) + '-kt-Wert.');
    return s.join(' ');
  }

  // masses: { takeoff: Gewicht und Starttabelle(n), landing: Landegewicht und Landetabelle(n) oder null }
  function detailsHtml(ac, af, res, open, masses, paHelp) {
    var mass = masses.takeoff;
    var h = ['<details class="perf-details"' + (open ? ' open' : '') + '><summary>Rechenweg und Quellen</summary><div class="perf-calc">'];
    // «Eingaben: 1.100 kg, Landung 1.100 kg · Druckhöhe 2.972 ft = 906 m (QNH 1010,1, Platz 2.885 ft) · 4,7 °C · nass»
    h.push('<p><span class="perf-calc-h">Eingaben:</span> ' + [
      massEntry(mass, masses.landing),
      paText(res, paHelp) +
        (isNum(res.pressureAltitudeTableM) ? ' = ' + fmtInt(res.pressureAltitudeTableM) + '&nbsp;m' : '') +
        ' (QNH ' + fmtQnh(res.input.qnhHpa) + ', Platz ' + fmtInt(af.elevation.value) + '&nbsp;ft)',
      fmtDec(res.input.tempC, 1) + '&nbsp;°C',
      res.input.runwayWet ? 'nass' : 'trocken'
    ].join(' · ') + '</p>');
    // Bedingungen laut AFM (eine kurze Zeile aus techniqueDe)
    if (str(ac.techniqueDe)) h.push('<p><span class="perf-calc-h">AFM:</span> ' + esc(ac.techniqueDe) + '</p>');
    // Ist der Start auf einer gerechneten Piste nicht möglich, steht unter jedem Start die Zeile je Starttabelle
    // (nur bei mehreren Starttabellen)
    var byMass = mass.tableCount > 1 && res.runways.some(function (rw) { return rw.computed && rw.takeoffByMass && startNotPossible(rw); });
    // Pisten mit gleicher Zeile und gleicher Tabelle teilen sich einen Block (Vergleich des fertigen HTML)
    var groups = [];
    res.runways.forEach(function (rw) {
      if (!rw.computed) return;
      var body = runwayNote(rw) + '</p>' + stepsTable(rw, ac, masses, byMass && !!rw.takeoffByMass);
      for (var i = 0; i < groups.length; i++) {
        if (groups[i].body === body) { groups[i].ids.push(esc(rw.id)); return; }
      }
      groups.push({ ids: [esc(rw.id)], body: body });
    });
    groups.forEach(function (g) {
      var n = g.ids.length;
      h.push('<p><span class="perf-calc-h">' + (n === 1 ? 'Piste ' + g.ids[0] : 'Pisten ' + g.ids.slice(0, n - 1).join(', ') + ' und ' + g.ids[n - 1]) +
        '</span>' + g.body);
    });
    // Kurze Lesehilfe
    h.push('<p>' + readingText(ac) + '</p>');
    h.push('</div></details>');
    return h.join('');
  }

  // QNH im Fenster zur Druckhöhe: eine Nachkommastelle wie gemeldet; ein feinerer Wert auf vier Stellen abgeschnitten,
  // damit die Handrechnung aufgeht
  function fmtQnhHelp(v) {
    return Math.abs(v * 10 - Math.round(v * 10)) < 1e-6 ? fmtQnh(v) : (Math.floor(v * 1e4 + 1e-6) / 1e4).toFixed(4).replace('.', ',');
  }

  // Ungerundete Druckhöhe im Fenster: eine Nachkommastelle, mehr nur, wenn das Aufrunden aus der angezeigten Zahl sonst nicht
  // hervorginge (1485,04 zeigt 1485,04 statt 1485,0)
  function fmtPaRaw(x) {
    var d = 1;
    while (d < 9 && ceilEps(Number(x.toFixed(d))) !== ceilEps(x)) d++;
    return fmtDec(x, d);
  }

  // Satz im Fenster zur Druckhöhe, wenn die Handrechnung mit den angezeigten Stellen (QNH, Faktor) die angezeigte Druckhöhe raw
  // oder die ganzen ft nicht trifft, sonst leer
  function paHandNote(elevFt, qnh, paFt, raw) {
    var k = core.pressureAltitudeFt(0, 0);
    var hand = elevFt + core.pressureAltitudeFt(0, Number(qnh.replace(',', '.'))) * Math.round(k) / k;
    return fmtDec(hand, raw.split(',')[1].length) === raw && ceilEps(hand) === ceilEps(paFt) ? '' : TEXT.paHandDiff + ' ';
  }

  /* ── Fenster "Rechenweg Druckhöhe" (VERSION 12, rein) ─────────
     Inhalt von #pa-modal-content aus dem Modell von buildModel: dieselben Zahlen wie die Karte, die Druckhöhe aus dem Kern.
     Aufbau und Klassen (da-…, brf-…, ai-sec) wie das Fenster zur Dichtehöhe in index.html. Jede Höhe trägt "ft", damit der
     Tausenderpunkt neben den Dezimalkommas eindeutig bleibt. Ohne Rechnung ein Hinweis. */
  function paHelpHtml(m) {
    if (!m || m.kind !== 'result') return '<div class="brf-item-text" style="padding:10px 0;">' + TEXT.paNone + '</div>';
    var qnh = fmtQnhHelp(m.a.wx.qnhHpa);
    var elevFt = m.af.elevation.value, paFt = m.res.pressureAltitudeFt, upFt = ceilEps(paFt), raw = fmtPaRaw(paFt);
    var ganz = Math.floor(m.a.wx.qnhHpa), faustFt = elevFt + (1013 - ganz) * 28, diff = faustFt - upFt;
    var elev = fmtInt(elevFt) + '&nbsp;ft', k = fmtInt(core.pressureAltitudeFt(0, 0)) + '&nbsp;ft';   // der Kern bei QNH 0 liefert genau den Faktor der Formel
    function wert(name, zahl, herkunft) {
      return '<div class="da-wert"><span>' + name + (herkunft ? '<span class="da-herkunft">' + herkunft + '</span>' : '') +
        '</span><b>' + zahl + '</b></div>';
    }
    return '<div class="ai-sec">Ausgangswerte</div>' +
      wert('Platzhöhe', elev) +
      wert('QNH', qnh + '&nbsp;hPa', (m.a.srcLabel ? esc(clip(m.a.srcLabel, LABEL_MAX)) + ', ' : '') + fmtStamp(m.a.time, m.nowMs) + '&nbsp;Uhr') +
      '<div class="ai-sec">Rechnung</div>' +
      '<div class="brf-item"><div class="brf-item-text">Druckhöhe = Platzhöhe + ' + k + ' × (1 − (QNH / 1013,25&nbsp;hPa)<sup>0,190263</sup>)</div>' +
      '<div class="da-rech">' + elev + ' + ' + k + ' × (1 − (' + qnh + ' / 1013,25)<sup>0,190263</sup>) =&nbsp;<b>' + raw + '&nbsp;ft</b></div>' +
      '<div class="da-rech">Aufgerundet auf ganze ft =&nbsp;<b>' + fmtInt(upFt) + '&nbsp;ft</b></div>' +
      '<div class="brf-item-text">' + paHandNote(elevFt, qnh, paFt, raw) + 'Die hochgestellte Zahl ist ein Exponent (Taste "xʸ" auf dem Taschenrechner).</div></div>' +
      '<div class="ai-sec">Faustformel zum Vergleich</div>' +
      '<div class="da-faust">Die Handrechnung, wie Piloten sie lernen und wie sie auch manche Online-Rechner zeigen, mit dem QNH in ganzen hPa (abgerundet).</div>' +
      '<div class="da-faust">Druckhöhe ≈ Platzhöhe + (1013 − QNH) × 28&nbsp;ft<br>' + elev + ' + (1013 − ' + ganz + ') × 28&nbsp;ft ≈&nbsp;<b>' + fmtInt(faustFt) + '&nbsp;ft</b></div>' +
      '<div class="da-faust">' + (diff === 0 ? 'Das ist hier gleich viel wie der exakte Wert.'
        : 'Das sind ' + fmtInt(Math.abs(diff)) + '&nbsp;ft ' + (diff < 0 ? 'unter' : 'über') + ' dem exakten Wert. Der Unterschied kommt vom QNH in ganzen hPa ' +
          'und von den gerundeten Faustzahlen (1013&nbsp;hPa, 28&nbsp;ft je hPa).') +
      ' Der Rechner zeigt immer den exakten Wert.</div>' +
      '<div class="ai-sec">Wofür</div>' +
      '<div class="brf-item-text">' + TEXT.paUse + '</div>';
  }

  /* ── Modell: eine Rechnung für alle Darstellungen (rein, für Node-Tests) ── */
  // ctx: { dataState: 'loading'|'ready'|'error', list, selectedId, notice, aircraft, airfield,
  //        wx (window.EDSF_WX), nowMs, detailsOpen, afmTag (Vorgabe TEASER_AFM_TAG),
  //        massText (übernommene Eingabe des Gewichtsfelds; fehlt sie oder ist sie null, gilt das Höchstgewicht),
  //        paHelp (true: die Seite hat das Fenster #pa-modal, die Druckhöhe ist ein Knopf; Vorgabe false) }
  // kind: internal | loading | data-error | no-wx | mass-error | calc-error | no-direction | no-runway | result.
  // core.compute läuft höchstens einmal. notice steht nur in den Zuständen, in denen die Karte ihn zeigt;
  // selectedId ist ab geladenen Daten die id des geladenen Musters. massError: Fehlertext des Felds (in jedem Zustand mit
  // geladenem Muster), mass: Gewicht und Starttabelle (mit Rechnung aus deren Feld mass), massLanding: Landegewicht und
  // Landetabelle(n) (mit Rechnung aus massLandingUsed; null, wenn die Landung im AFM fehlt).
  function buildModel(ctx) {
    ctx = ctx || {};
    var m = {
      kind: 'internal', nowMs: isNum(ctx.nowMs) ? ctx.nowMs : Date.now(), list: ctx.list, selectedId: ctx.selectedId,
      notice: null, detailsOpen: !!ctx.detailsOpen, afmTag: typeof ctx.afmTag === 'boolean' ? ctx.afmTag : TEASER_AFM_TAG,
      ac: null, af: null, a: null, rn: null, ws: null, res: null, hintKind: null, computed: null,
      mass: null, massLanding: null, massError: null, paHelp: ctx.paHelp === true
    };
    if (!core || core.VERSION !== VERSION) return m;
    if (ctx.dataState === 'loading') {
      m.kind = 'loading';
      return m;
    }
    m.notice = ctx.notice;
    var ac = ctx.aircraft, af = ctx.airfield;
    if (ctx.dataState !== 'ready' || !core.validateAircraft(ac).ok || !core.validateAirfield(af).ok) {
      m.kind = 'data-error';
      return m;
    }
    m.ac = ac;
    m.af = af;
    m.selectedId = ac.id;
    // Abfluggewicht: nur bei mehreren Starttabellen (sonst gibt es kein Feld) und nur, was parseMass zulässt
    var pm = { kg: null, error: null };
    if (typeof ctx.massText === 'string' && core.takeoffTables(ac).length > 1) pm = parseMass(ctx.massText, ac);
    m.mass = massInfo(ac, pm.kg);
    m.massLanding = landingMassInfo(ac, pm.kg);
    m.massError = pm.error;
    var a = m.a = adaptEdsfWx(ctx.wx, m.nowMs);
    if (!a.ok) {
      m.kind = 'no-wx';
      return m;
    }
    // Ungültiges Gewicht: keine Zahlen, auch nicht die zum letzten gültigen Gewicht
    if (m.massError) {
      m.kind = 'mass-error';
      return m;
    }
    m.rn = rainState(a);
    m.ws = wetState(m.rn);
    var input = { tempC: a.wx.tempC, qnhHpa: a.wx.qnhHpa, windDirTrue: a.wx.windDirTrue, windKt: a.wx.windKt, runwayWet: m.ws.wet,
      massKg: pm.kg };
    var res = m.res = core.compute(ac, af, input);
    if (res.ok && res.mass) m.mass = res.mass;   // Kopf, Karte und Kurzzeile so, wie gerechnet wurde
    if (res.ok && res.massLandingUsed !== undefined) m.massLanding = res.massLandingUsed;
    if (!res.ok) m.kind = 'calc-error';
    else if (res.mode === 'no-direction') m.kind = 'no-direction';
    else if (res.computedCount === 0) m.kind = 'no-runway';
    else {
      if (res.mode === 'calm') m.hintKind = 'calm';
      else if (res.mode === 'nodir') m.hintKind = 'nodir';
      else if (isCross(res)) m.hintKind = 'cross';
      m.computed = res.runways.filter(function (r) { return r.computed; });
      m.kind = 'result';
    }
    return m;
  }

  /* ── Karte als HTML: Auswahl und Inhalt ────────────────────── */
  function selectHtml(m) {
    return m.kind === 'internal' ? '' : selectionHtml(m.list, m.selectedId);
  }

  var HINT_TEXT = { calm: TEXT.calm, nodir: TEXT.nodir, cross: TEXT.cross };

  // Unter der Auswahl: Kennzeichen und Höchstgewicht (Unterzeile), nach dem Laden der Flugzeugdaten das Gewichtsfeld.
  // Hängt nicht an der Eingabe oder am Fehler des Felds, nur an Liste, Wahl und Muster (boot schreibt es nur bei Änderung
  // neu).
  function massHtml(m) {
    if (m.kind === 'internal') return '';
    if (m.kind === 'loading' || m.kind === 'data-error') return subLineHtml(m.list, m.selectedId, null);
    if (!m.ac) return '';
    return subLineHtml(m.list, m.selectedId, m.ac) + massFieldHtml(m.ac);
  }

  // Karteninhalt unter Auswahl und Gewichtsfeld. Keine Kopfzeile mehr (VERSION 9): Kennzeichen und Höchstgewicht stehen in
  // der Unterzeile, die Bedingungen des AFM im Rechenweg.
  function bodyHtml(m) {
    var foot = footerHtml();
    if (m.kind === 'internal') return stateHtml(TEXT.internal) + foot;
    if (m.kind === 'loading') return '<div class="perf-loading">' + TEXT.loading + '</div>' + foot;
    if (m.kind === 'data-error') return noticeHtml(m.notice) + stateHtml(TEXT.dataError) + foot;
    if (!m.ac) return stateHtml(TEXT.internal) + foot;
    var head = noticeHtml(m.notice);
    switch (m.kind) {
      case 'no-wx': return head + stateHtml(adapterText(m.a, m.nowMs)) + foot;
      case 'mass-error': return head + stateHtml(esc(m.massError)) + foot;
      case 'calc-error': return head + errorTexts(m.res, m.ac).map(stateHtml).join('') + foot;
      case 'no-direction': return head + stateHtml(TEXT.noDirection) + foot;
      case 'no-runway': return head + stateHtml(TEXT.noHeadwindRunway) + foot;
      case 'result': break;
      default: return stateHtml(TEXT.internal) + foot;
    }
    var hint = m.hintKind ? HINT_TEXT[m.hintKind] : '';
    return head + measHtml(m.a, m.res, m.nowMs, m.paHelp) + ruleHtml(m.res) + conditionHtml(m.rn, m.ws, m.ac, m.res) +
      (hint ? '<div class="perf-hint">' + hint + '</div>' : '') +
      '<div class="perf-grid">' + m.computed.map(function (rw) { return blockHtml(rw, m.mass); }).join('') + '</div>' +
      factorLineHtml(m.ac) +
      detailsHtml(m.ac, m.af, m.res, m.detailsOpen, { takeoff: m.mass, landing: m.massLanding }, m.paHelp) + foot;
  }

  // Gesamte Karte als HTML (rein, für Node-Tests)
  function renderHtml(ctx) {
    var m = buildModel(ctx);
    return selectHtml(m) + massHtml(m) + bodyHtml(m);
  }

  /* ── Kurzzeile unter der Ampel (rein, für Node-Tests) ───────────
     Folge von <span> im Flex-Behälter #perf-teaser-text: Kopf und eine Zeile «Rollstrecke: Start … · Landung …».
     Zahlen nur im Zustand result, also genau dann, wenn die Karte Pistenblöcke zeigt. Je Phase die Rollstrecke, bei
     mehreren gerechneten Pisten die grösste («bis …», falls verschieden). Die Farbe zeigt den schlimmsten Fall aller
     gerechneten Pisten wie die Karte: rot, wenn eine Rollstrecke länger ist als verfügbar, sonst amber, wenn eine
     Strecke über 15 m länger ist als verfügbar; dahinter ein verstecktes Hinweiswort für Screenreader. Fehlt einer
     Piste der Wert, steht «kein Wert». Keine Vorbehaltszeilen: Nässe und Hinweise stehen nur in der aufgeklappten
     Karte. Farben nur über Klassen. */
  // Zeigt diese Phase eine Zahl? Nur wenn jede gerechnete Piste in der Phase einen Wert hat, sonst «kein Wert».
  function phaseHasValue(ph, computed) {
    return computed.every(function (r) { return r[ph] && r[ph].ok; });
  }

  // Eine Phase der Zeile: «Start 449 m» (gefärbt mit Hinweiswort) bzw. «Start kein Wert»; fehlt die Phase im AFM
  // (Landung, E6): «Landung –», Erklärung im title und für Screenreader
  function teaserPhaseHtml(ph, computed) {
    if (computed.every(function (r) { return r[ph] && r[ph].reason === 'not-in-afm'; })) {
      return '<span class="perf-nw" title="' + TEASER.noLanding + '">' + PHASE_LABEL[ph] + ' –<span class="perf-sr"> (' + TEASER.noLanding + ')</span></span>';
    }
    var label = '<span class="perf-nw">' + PHASE_LABEL[ph] + ' ';
    if (!phaseHasValue(ph, computed)) return label + '<span class="perf-nov">' + TEASER.noValue + '</span></span>';
    var ps = computed.map(function (r) { return r[ph]; });
    var vals = ps.map(function (p) { return p.m.groundRoll; });
    var v = Math.max.apply(null, vals);
    var red = ps.some(function (p) { return p.exceeds.groundRoll; });
    var amber = !red && ps.some(function (p) { return p.exceeds.overObstacle; });
    return label + (vals.some(function (x) { return x !== v; }) ? 'bis ' : '') +
      '<b' + (red ? ' class="perf-red"' : (amber ? ' class="perf-amber"' : '')) + '>' + fmtInt(v) + '&nbsp;m</b>' +
      (red || amber ? '<span class="perf-sr"> ' + (red ? TEASER.srRed : (ph === 'landing' ? TEASER.srAmberLanding : TEASER.srAmber)) + '</span>' : '') + '</span>';
  }

  function teaserStateText(m) {
    switch (m.kind) {
      case 'loading': return TEASER.loading;
      case 'data-error': return TEASER.dataError;
      case 'no-wx':
        if (m.a.code === 'stale') return m.a.future ? TEASER.future : TEASER.stale;
        if (m.a.code === 'missing') return TEASER.missing;
        return TEASER.noData;                     // no-data, no-source, no-time
      case 'mass-error': return TEASER.massError;
      case 'calc-error':
        var code = m.res.error ? m.res.error.code : null;
        if (code === 'invalid-input') return TEASER.invalid;
        if (code === 'above-range') return TEASER.aboveRange;
        if (code === 'above-mass') return TEASER.massError;
        if (code === 'bad-data') return TEASER.dataError;
        return TEASER.internal;
      case 'no-direction': return TEASER.noDirection;
      case 'no-runway': return TEASER.noRunway;
      default: return TEASER.internal;
    }
  }

  var HEAD_WORD = { calm: TEASER.calm, nodir: TEASER.nodir, cross: TEASER.cross };

  // Kopf: Muster, das eingegebene Gewicht (nur wenn es vom Höchstgewicht abweicht), «windstill», «ohne Windrichtung»
  // bzw. «Wind quer», die Piste. Zwei gerechnete Pisten ohne Zusatz (Entscheid: «beide Pisten» entfällt, damit die
  // Kurzzeile am iPhone zweizeilig bleibt; der Grund steht im Wort davor), mehr als zwei (nur Testplätze) mit Anzahl.
  // Mit m.afmTag folgt «Richtwert AFM» als eigenes Element, aber nur, wenn mindestens eine Phase eine Zahl zeigt
  // (nicht bei zweimal «kein Wert»); nie bei einer Rechnung nach Faustregel. Rechnet eine Phase nach Faustregel (E8),
  // folgt nach dem Kopf das Element «Faustregel» (gelb; title und Screenreader: «Faustregel UK CAA, nicht aus dem AFM»).
  // Als eigenes Element bricht es nach dem Kopf um wie «Richtwert AFM»: Die Kurzzeile bleibt am iPhone (375 px)
  // zweizeilig, die Zeile «Rollstrecke: …» gleich wie bei den anderen Mustern (Prüfung 20.11.2026).
  function teaserHtml(m) {
    if (m.kind === 'result') {
      var c = m.computed;
      var head = [esc(clip(m.ac.label, LABEL_MAX))];
      if (massDiffers(m.mass)) head.push(fmtInt(m.mass.inputKg) + '&nbsp;kg');
      if (m.hintKind) head.push(HEAD_WORD[m.hintKind]);
      if (c.length === 1) head.push('Piste&nbsp;' + esc(c[0].id));
      else if (c.length > 2) head.push(c.length + ' Pisten');
      var rule = m.res.ruleOfThumb === true;
      var tag = m.afmTag && !rule && core.PHASES.some(function (ph) { return phaseHasValue(ph, c); });
      return '<span class="perf-t-head">' + head.join(' · ') + '</span>' +
        (tag ? '<span class="perf-t-tag">' + TEASER.afmTag + '</span>' : '') +
        (rule ? '<span class="perf-t-tag perf-t-rule" title="' + TEASER.ruleTitle + '">' + TEASER.ruleTag +
          '<span class="perf-sr"> ' + TEASER.ruleSr + '</span></span>' : '') +
        '<span class="perf-t-row">' + TEASER.roll + ': ' +
        core.PHASES.map(function (ph) { return teaserPhaseHtml(ph, c); }).join(' · ') + '</span>';
    }
    var load = m.kind === 'loading';
    return '<span class="perf-t-head">' + TEASER.title + (m.ac ? ' · ' + esc(clip(m.ac.label, LABEL_MAX)) : '') + '</span>' +
      '<span class="' + (load ? 'perf-t-load' : 'perf-t-state') + '">' + teaserStateText(m) + '</span>';
  }

  // Karte und Kurzzeile aus einer Rechnung: { sel, mass, body, teaser, selectedId, kind, massError, pa };
  // sel + mass + body === renderHtml(ctx), pa = Inhalt des Fensters zur Druckhöhe
  function renderParts(ctx) {
    var m = buildModel(ctx);
    return { sel: selectHtml(m), mass: massHtml(m), body: bodyHtml(m), teaser: teaserHtml(m), selectedId: m.selectedId, kind: m.kind,
      massError: m.massError, pa: paHelpHtml(m) };
  }

  /* ── Browser ───────────────────────────────────────────────── */
  function boot(win) {
    var doc = win.document;
    // box: <details id="perf-box"> mit der Kurzzeile, ohne Box die Karte selbst; teaser darf fehlen.
    // sel, mass und body liegen in #perf-content; lastSelKey ist das HTML der Auswahl ohne die Markierung «selected».
    // Abfluggewicht nur im Speicher: massDraft = getippt, noch nicht übernommen; massText = übernommen (null: Höchstgewicht);
    // massOk = zuletzt übernommenes gültiges Gewicht (Text; null: Höchstgewicht), massOkDay = Tag (Ortszeit) dieser
    // Übernahme (ein gültiges Gewicht vom Vortag lebt «am Tippen» nicht wieder auf); massPending = der Text im Feld ist als
    // «noch am Tippen» übernommen und wird beim Verlassen voll geprüft; massSeq macht einen offenen Takt der Eingabe
    // ungültig; massDay = Tag (Ortszeit) der Eingabe; massErrShown = Fehlertext am Feld; massEnterAt = Beginn eines
    // Antippens des Felds ohne Fokus (0: keines); massSelectArmed = der Takt nach dem Fokus darf noch markieren.
    // Fenster zur Druckhöhe: pa = #pa-modal (null: fehlt), paHtml = Inhalt zur gezeigten Rechnung, lastPa = zuletzt
    // geschrieben, paInCalc = geöffnet vom Knopf im Rechenweg (sonst Zeile Messwerte).
    var S = {
      card: null, content: null, box: null, sel: null, mass: null, body: null, teaser: null, started: false,
      index: null, aircraft: null, airfield: null, selectedId: null, pendingId: null, notice: null,
      dataState: 'loading', lastLoadAttempt: 0, loadSeq: 0,
      wx: null, hasUpdate: false, fatal: false,
      massDraft: null, massText: null, massOk: null, massOkDay: null, massPending: false, massSeq: 0, massDay: null, massErrShown: '',
      massEnterAt: 0, massSelectArmed: false,
      pa: null, paContent: null, paClose: null, paHtml: '', lastPa: null, paInCalc: false,
      lastSelKey: null, lastMass: null, lastBody: null, lastTeaser: null
    };
    var FATAL_MODEL = { kind: 'internal', ac: null, notice: null };
    var FATAL_BODY = bodyHtml(FATAL_MODEL);
    var FATAL_TEASER = teaserHtml(FATAL_MODEL);
    var FATAL_PA = paHelpHtml(FATAL_MODEL);

    function storeGet(k) { try { return win.localStorage.getItem(k); } catch (e) { return null; } }
    function storeSet(k, v) { try { win.localStorage.setItem(k, v); } catch (e) { /* privat: nur im Speicher */ } }
    function storeRemove(k) { try { win.localStorage.removeItem(k); } catch (e) { /* privat */ } }

    function getJson(url) {
      return win.fetch(url + (url.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now(), { cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        });
    }

    // Erst alles mit Zahlen leeren (Karte, Kurzzeile), dann «Rechenfehler» in Karte und Kurzzeile; Auswahl und
    // Gewichtsfeld leer (beim nächsten Neuschreiben gilt wieder das Höchstgewicht)
    function showFatal() {
      if (!S.content) return;
      try {
        S.body.innerHTML = '';
        if (S.teaser) S.teaser.innerHTML = '';
        S.sel.innerHTML = '';
        if (S.mass) S.mass.innerHTML = '';
        S.body.innerHTML = FATAL_BODY;
        if (S.teaser) S.teaser.innerHTML = FATAL_TEASER;
        writePa(FATAL_PA);
      } catch (e) { /* nichts mehr zu tun */ }
      S.lastSelKey = '';
      S.lastMass = '';
      S.lastBody = FATAL_BODY;
      S.lastTeaser = FATAL_TEASER;
    }

    // Fehler in update: alten Wetterstand verwerfen, «Rechenfehler» bleibt bis zum nächsten gültigen update
    function fatal() {
      S.wx = null;
      S.hasUpdate = true;
      S.fatal = true;
      try { if (S.box) S.box.style.display = 'block'; } catch (e) { /* weiter */ }
      showFatal();
    }

    // Die Auswahl wird nur bei geänderter Liste neu geschrieben (Vergleich ohne «selected»). Sonst bleibt das <select>
    // derselbe Knoten: Fokus und eine offene Auswahlliste gehen beim Neuschreiben der Karte nicht verloren. Ändert sich
    // nur die Wahl (Rückfall auf den Standard), wird höchstens value gesetzt.
    function writeSel(html, selectedId) {
      var key = html.replace(/ selected(?=>)/, '');
      if (key !== S.lastSelKey) {
        S.sel.innerHTML = html;
        S.lastSelKey = key;
        return;
      }
      var el = S.sel.querySelector('select');
      if (el && typeof selectedId === 'string' && el.value !== selectedId) el.value = selectedId;
    }

    /* ── Abfluggewicht ── */
    function massField() { return S.mass ? S.mass.querySelector('input') : null; }
    function massFocused() {
      var el = massField();
      return !!el && doc.activeElement === el;
    }
    function massTouched() { return S.massText !== null || S.massDraft !== null || S.massDay !== null; }
    // Höchstgewicht ins Feld, aber nie, solange es den Fokus hat (Cursor und Tastatur bleiben)
    function showMaxMass() {
      var el = massField();
      if (el && S.aircraft && !massFocused()) el.value = String(S.aircraft.mass.kg);
    }
    // Zurück auf das Höchstgewicht; ein offener Takt der Eingabe verfällt
    function resetMass() {
      S.massSeq++;
      S.massDraft = null;
      S.massText = null;
      S.massOk = null;
      S.massOkDay = null;
      S.massPending = false;
      S.massDay = null;
    }
    // Getippten Text übernehmen und rechnen. Mit Fokus ist ein Text, der durch Weitertippen noch gültig werden kann
    // (massIncomplete: leer, oder nur Ziffern unter der Untergrenze), kein Fehler: Es gilt das zuletzt übernommene gültige
    // Gewicht weiter (sonst das Höchstgewicht), ohne Fehlertext und mit Zahlen; voll geprüft wird er beim Verlassen.
    // Ohne Fokus und mit full (Verlassen) die volle Prüfung: leer heisst Höchstgewicht, und es steht im Feld; sonst gilt
    // parseMass, unter der Untergrenze also Fehler und keine Zahlen.
    function commitMass(full) {
      try {
        if (S.massDraft === null) return;
        var draft = S.massDraft;
        S.massSeq++;
        S.massDraft = null;
        if (!full && massFocused() && S.aircraft && massIncomplete(draft, S.aircraft)) {
          // Ein gültiges Gewicht von einem anderen Tag gilt nicht weiter (E2), dann das Höchstgewicht
          if (S.massOkDay !== dayKey(Date.now())) {
            S.massOk = null;
            S.massOkDay = null;
          }
          S.massText = S.massOk;
          S.massPending = true;
          render();
          return;
        }
        S.massPending = false;
        if (!massDigits(draft)) {
          resetMass();
          showMaxMass();
          render();
          return;
        }
        S.massText = draft;
        if (S.aircraft && parseMass(draft, S.aircraft).kg !== null) {
          S.massOk = draft;
          S.massOkDay = dayKey(Date.now());
        }
        S.massDay = dayKey(Date.now());
        render();
      } catch (e) {
        showFatal();
      }
    }
    function isMassEvent(e) { return !!(e && e.target && e.target.id === 'perf-mass-in'); }
    // Tippen: Text merken, nach MASS_DEBOUNCE_MS Ruhe rechnen
    function onMassInput(e) {
      if (!isMassEvent(e)) return;
      S.massEnterAt = 0;
      S.massSelectArmed = false;
      S.massDraft = String(e.target.value);
      if (S.massDay === null) S.massDay = dayKey(Date.now());
      var seq = ++S.massSeq;
      if (typeof win.setTimeout === 'function') win.setTimeout(function () { if (seq === S.massSeq) commitMass(); }, MASS_DEBOUNCE_MS);
    }
    // Verlassen des Felds, «Fertig», Enter: sofort rechnen
    function onMassChange(e) {
      if (!isMassEvent(e)) return;
      S.massDraft = String(e.target.value);
      commitMass();
    }
    // Verlassen des Felds: volle Prüfung des Texts, wenn er leer ist, «noch am Tippen» übernommen wurde oder sein Takt
    // noch offen ist. Leer heisst wieder das Höchstgewicht, und es steht im Feld; unter der Untergrenze Fehler.
    function onMassFocusOut(e) {
      if (!isMassEvent(e)) return;
      S.massEnterAt = 0;
      try {
        if (!massDigits(e.target.value) || S.massPending || S.massDraft !== null) {
          S.massDraft = String(e.target.value);
          commitMass(true);
          return;
        }
        render();
      } catch (e2) {
        showFatal();
      }
    }
    /* Beim Hineingehen ins Feld den ganzen Inhalt markieren, damit die erste Ziffer die alte Zahl ersetzt. Markiert wird
       kurz nach dem Fokus (setTimeout 0, sonst setzt der Browser danach den Cursor an die Tippstelle) und noch einmal beim
       click desselben Antippens: Am iPhone wirkt eine Markierung im focus-Ereignis oft nicht. Beim mouseup dieses
       Antippens wird die Standardaktion verhindert, mit der Safari die Markierung sonst aufhebt (click folgt trotzdem).
       Zum Hineingehen zählt ein Antippen nur, wenn es bei nicht fokussiertem Feld begonnen hat (touchstart, mousedown)
       und höchstens MASS_SELECT_MS her ist; ein Klick ins schon fokussierte Feld setzt den Cursor wie gewohnt. Der Takt
       nach dem Fokus markiert nur, solange seither nicht getippt wurde (ein gedrosselter Takt, etwa im Hintergrund oder auf
       einem langsamen Gerät, käme sonst nach der ersten Ziffer und liesse die nächste sie ersetzen). Der Wert des Felds
       wird dabei nie geschrieben. */
    function selectMass() {
      var el = massField();
      if (!el || !massFocused() || typeof el.setSelectionRange !== 'function') return;
      try {
        el.setSelectionRange(0, String(el.value).length);
      } catch (e) { /* Markieren ist nur eine Hilfe */ }
    }
    function massEntering() { return S.massEnterAt > 0 && Date.now() - S.massEnterAt <= MASS_SELECT_MS; }
    function onMassPointerDown(e) {
      if (isMassEvent(e) && !massFocused()) S.massEnterAt = Date.now();
    }
    function onMassFocusIn(e) {
      if (!isMassEvent(e)) return;
      S.massSelectArmed = true;
      if (typeof win.setTimeout === 'function') win.setTimeout(function () { if (S.massSelectArmed) selectMass(); }, 0);
    }
    function onMassMouseUp(e) {
      if (isMassEvent(e) && massEntering() && typeof e.preventDefault === 'function') e.preventDefault();
    }
    function onMassClick(e) {
      if (!isMassEvent(e)) return;
      if (massEntering()) selectMass();
      S.massEnterAt = 0;
    }

    // Behälter des Gewichtsfelds nur bei geändertem HTML neu schreiben (anderes Muster, neu geladene Daten); dann gilt
    // wieder das Höchstgewicht. Sonst bleibt das Feld derselbe Knoten: Fokus, Cursor und Tastatur bleiben beim Takt.
    function writeMass(html) {
      if (html === S.lastMass) return;
      S.mass.innerHTML = html;
      S.lastMass = html;
      S.massErrShown = '';
      showMaxMass();
    }
    // Fehlertext und aria-invalid am Feld, nur bei Änderung (nie über innerHTML des Behälters)
    function syncMassError(err) {
      err = err || '';
      if (err === S.massErrShown) return;
      var el = massField(), box = S.mass.querySelector('.perf-mass-err');
      if (box) box.textContent = err;
      if (el) el.setAttribute('aria-invalid', err ? 'true' : 'false');
      S.massErrShown = err;
    }

    function parts() {
      var d = S.body.querySelector('details.perf-details');
      return renderParts({
        dataState: S.dataState, list: S.index ? S.index.list : null,
        selectedId: S.pendingId || S.selectedId || (S.index ? S.index.def : null), notice: S.notice,
        aircraft: S.aircraft, airfield: S.airfield,
        wx: S.wx, nowMs: Date.now(), detailsOpen: !!(d && d.open), massText: S.massText, paHelp: !!S.pa
      });
    }

    function render() {
      if (!S.content || !S.hasUpdate) return;
      if (S.fatal) {
        if (S.lastBody !== FATAL_BODY || S.lastSelKey !== '' || S.lastMass !== '') showFatal();
        return;
      }
      try {
        // Tageswechsel (Ortszeit EDSF): wieder das Höchstgewicht, aber nicht, solange das Feld den Fokus hat
        if (S.massDay !== null && S.massDay !== dayKey(Date.now()) && !massFocused()) {
          resetMass();
          showMaxMass();
        }
        var p = parts();
        // Neuer Inhalt im Behälter des Gewichtsfelds: zuerst zurück auf das Höchstgewicht, dann mit diesem rechnen
        if (p.mass !== S.lastMass && massTouched()) {
          resetMass();
          p = parts();
        }
        writeSel(p.sel, p.selectedId);
        writeMass(p.mass);
        // Karte und Kurzzeile nur bei geändertem HTML neu setzen, damit ein offenes <details> offen bleibt.
        // Die Box selbst wird nie neu geschrieben und bleibt darum offen oder zu.
        if (p.body !== S.lastBody) {
          S.body.innerHTML = p.body;
          S.lastBody = p.body;
        }
        if (S.teaser && p.teaser !== S.lastTeaser) {
          S.teaser.innerHTML = p.teaser;
          S.lastTeaser = p.teaser;
        }
        writePa(p.pa);
        syncMassError(p.massError);
      } catch (e) {
        showFatal();
      }
    }

    function loadAircraft(entry) {
      return getJson('perf/aircraft/' + entry.file).then(function (ac) {
        if (!core.validateAircraft(ac).ok || ac.id !== entry.id) throw new Error('Flugzeugdaten ungültig');
        return ac;
      });
    }

    // Lädt ein Muster. Gespeichert wird die Wahl erst nach erfolgreichem Laden (remember); schlägt es fehl,
    // gilt wieder der Standard, und die Auswahl bleibt erreichbar. Der Hinweis «Standardmuster gewählt»
    // erscheint nur, wenn der Standard danach wirklich geladen ist.
    function chooseAircraft(entry, seq, remember, failedEntry) {
      S.pendingId = entry.id;
      return loadAircraft(entry).then(function (ac) {
        if (seq !== S.loadSeq) return;
        S.aircraft = ac;
        S.selectedId = entry.id;
        S.pendingId = null;
        S.dataState = 'ready';
        S.notice = failedEntry ? '«' + clip(failedEntry.label, LABEL_MAX) + '» nicht verfügbar – Standardmuster gewählt.' : null;
        if (remember) storeSet(STORE_KEY, entry.id);
        render();
      }, function () {
        if (seq !== S.loadSeq) return;
        S.pendingId = null;
        if (storeGet(STORE_KEY) === entry.id) storeRemove(STORE_KEY);
        var def = pickEntry(S.index, S.index.def);
        if (!def || def.id === entry.id) {
          S.aircraft = null;
          S.selectedId = null;
          S.dataState = 'error';
          S.notice = null;
          render();
          return;
        }
        S.selectedId = null;
        return chooseAircraft(def, seq, false, entry);
      });
    }

    function loadData() {
      var seq = ++S.loadSeq;
      S.dataState = 'loading';
      S.lastLoadAttempt = Date.now();
      var afId = String(S.card.getAttribute('data-airfield') || '').toLowerCase();
      var fail = function () {
        if (seq !== S.loadSeq) return;
        S.dataState = 'error';
        S.aircraft = null;
        S.pendingId = null;
        render();
      };
      if (!core || !/^[a-z0-9_-]{1,32}$/.test(afId)) { fail(); return; }
      Promise.all([getJson('perf/aircraft/index.json'), getJson('perf/airfields/' + afId + '.json')])
        .then(function (r) {
          var index = parseIndex(r[0]);
          if (!index || !core.validateAirfield(r[1]).ok) throw new Error('Daten ungültig');
          if (seq !== S.loadSeq) return;
          S.index = index;
          S.airfield = r[1];
          var entry = pickEntry(index, S.selectedId || storeGet(STORE_KEY));
          return chooseAircraft(entry, seq, false);
        })
        .catch(fail);
    }

    function maybeRetry() {
      if (S.dataState === 'error' && Date.now() - S.lastLoadAttempt >= RETRY_MS) loadData();
    }

    function update(wx) {
      try {
        var copy = null;
        if (wx && typeof wx === 'object') {
          copy = {};
          for (var k in wx) if (Object.prototype.hasOwnProperty.call(wx, k)) copy[k] = wx[k];
        }
        S.wx = copy;
        S.hasUpdate = true;
        S.fatal = false;
        if (!S.started) return;          // start() holt das nach
        S.box.style.display = 'block';
        maybeRetry();
        render();
      } catch (e) {
        fatal();
      }
    }

    function tick() {
      try {
        if (!S.started) return;
        maybeRetry();
        render();
      } catch (e) {
        showFatal();
      }
    }

    function onChange(e) {
      var t = e && e.target;
      if (!t || t.id !== 'perf-ac' || !S.index) return;
      var entry = pickEntry(S.index, t.value);
      if (!entry || entry.id !== t.value) return;
      if (entry.id === S.selectedId && S.dataState === 'ready') return;
      var seq = ++S.loadSeq;
      S.dataState = 'loading';            // alte Zahlen weg, Auswahl bleibt sichtbar
      S.pendingId = entry.id;
      S.notice = null;
      resetMass();                        // Gewichte verschiedener Muster sind nicht übertragbar: wieder das Höchstgewicht
      render();
      chooseAircraft(entry, seq, true);
    }

    /* ── Fenster "Rechenweg Druckhöhe" (#pa-modal in index.html) ── */
    function paOpen() { return !!S.pa && S.pa.classList.contains('open'); }
    // Inhalt zur zuletzt gezeigten Rechnung, geschrieben nur bei offenem Fenster und geändertem HTML
    function writePa(html) {
      S.paHtml = html;
      if (!paOpen() || html === S.lastPa) return;
      S.paContent.innerHTML = html;
      S.lastPa = html;
    }
    // Der Knopf, der geöffnet hat; nach neuem Zeichnen ein neues Element, darum immer frisch gesucht
    function paButton() { return S.body.querySelector(S.paInCalc ? '.perf-details .perf-pa' : '.perf-meas .perf-pa'); }
    function openPa() {
      S.pa.classList.add('open');
      writePa(S.paHtml);
      var sb = S.pa.querySelector('.brf-modal-body');
      if (sb) sb.scrollTop = 0;
      doc.body.style.overflow = 'hidden';
      S.paClose.focus({ preventScroll: true });
    }
    function closePa() {
      if (!paOpen()) return;
      S.pa.classList.remove('open');
      // sonst bleibt die Sperre für das andere Fenster
      if (!doc.querySelector('.brf-modal.open, .lightbox.open')) doc.body.style.overflow = '';
      // Fokus zurück auf den Knopf, der geöffnet hat
      var b = paButton();
      if (b) b.focus({ preventScroll: true });
    }
    // Delegiert auf #perf-body: Der Knoten bleibt, sein Inhalt wird bei jeder Änderung neu geschrieben. Hat das Gewichtsfeld
    // noch den Fokus, würde sein Verlassen beim Drücken die Karte neu zeichnen und der Klick ginge verloren: Darum bleibt
    // der Fokus beim Drücken dort und das Feld wird erst beim Klick verlassen (ist das Gewicht ungültig, fehlt der Knopf danach)
    function paTarget(e) {
      var t = e && e.target;
      return t && t.closest ? t.closest('.perf-pa') : null;
    }
    function onBodyMouseDown(e) { if (massFocused() && paTarget(e)) e.preventDefault(); }
    function onBodyClick(e) {
      var b = paTarget(e);
      if (!b) return;
      S.paInCalc = !!b.closest('.perf-details');
      if (massFocused()) massField().blur();
      if (paButton()) openPa();
    }
    // Ohne vollständiges Fenster (alte Seite aus dem Cache) bleibt S.pa null und die Druckhöhe reiner Text
    function initPa() {
      var pa = doc.getElementById('pa-modal'), content = doc.getElementById('pa-modal-content');
      var x = doc.getElementById('pa-modal-close'), x2 = doc.getElementById('pa-modal-close2');
      if (!pa || !content || !x || !x2) return;
      S.pa = pa;
      S.paContent = content;
      S.paClose = x;
      [x, x2, pa.querySelector('.brf-modal-backdrop')].forEach(function (el) { if (el) el.addEventListener('click', closePa); });
      doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePa(); });
      S.body.addEventListener('mousedown', onBodyMouseDown);
      S.body.addEventListener('click', onBodyClick);
    }

    // Auf- und Zuklappen der Kurzzeile merken (Standard zu), wie edsf-wx-open in index.html
    function onToggle() {
      if (S.box.open) storeSet(OPEN_KEY, '1');
      else storeRemove(OPEN_KEY);
    }

    function child(parent, id) {
      var el = doc.getElementById(id);
      if (el) return el;
      el = doc.createElement('div');
      el.id = id;
      parent.appendChild(el);
      return el;
    }

    function start() {
      var card = doc.getElementById('perf-card');
      var content = doc.getElementById('perf-content');
      if (!card || !content) return;          // ohne Karte nichts tun
      S.card = card;
      S.content = content;
      // Seite ohne Box und Kurzzeile: dann die Karte selbst zeigen
      S.box = doc.getElementById('perf-box') || card;
      S.teaser = doc.getElementById('perf-teaser-text');
      S.sel = child(content, 'perf-sel');
      S.mass = child(content, 'perf-mass');
      S.body = child(content, 'perf-body');
      if (!doc.getElementById('perf-style')) {
        var st = doc.createElement('style');
        st.id = 'perf-style';
        st.textContent = CSS;
        (doc.head || doc.documentElement).appendChild(st);
      }
      S.sel.addEventListener('change', onChange);
      // Gewichtsfeld: Ereignisse am stabilen Behälter (das Feld selbst wird beim Musterwechsel ersetzt); focusin und
      // focusout steigen auf, focus und blur nicht
      S.mass.addEventListener('input', onMassInput);
      S.mass.addEventListener('change', onMassChange);
      S.mass.addEventListener('focusout', onMassFocusOut);
      S.mass.addEventListener('focusin', onMassFocusIn);
      S.mass.addEventListener('mousedown', onMassPointerDown);
      S.mass.addEventListener('touchstart', onMassPointerDown, { passive: true });
      S.mass.addEventListener('mouseup', onMassMouseUp);
      S.mass.addEventListener('click', onMassClick);
      initPa();
      if (S.box !== card) {
        if (storeGet(OPEN_KEY) === '1') S.box.open = true;   // vor dem ersten Anzeigen
        S.box.addEventListener('toggle', onToggle);
      }
      S.started = true;
      loadData();
      if (S.fatal) fatal();
      else if (S.hasUpdate) update(S.wx);
      else if (win.EDSF_WX) update(win.EDSF_WX);   // einmal lesen, falls schon gesetzt
      win.setInterval(function () { if (!doc.hidden) tick(); }, TICK_MS);
      doc.addEventListener('visibilitychange', function () { if (!doc.hidden) tick(); });
    }

    win.EdsfPerf = { update: update, version: VERSION, _tick: tick };
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
    else start();
  }

  return {
    VERSION: VERSION,
    STALE_MIN: STALE_MIN,
    FUTURE_MIN: FUTURE_MIN,
    TEASER_AFM_TAG: TEASER_AFM_TAG,
    MASS_DEBOUNCE_MS: MASS_DEBOUNCE_MS,
    MASS_SELECT_MS: MASS_SELECT_MS,
    TEXT: TEXT,
    TEASER: TEASER,
    CSS: CSS,
    parseMass: parseMass,
    massIncomplete: massIncomplete,
    escapeHtml: esc,
    fmtInt: fmtInt,
    fmtDec: fmtDec,
    fmtUp2: fmtUp2,
    fmtExact: fmtExact,
    fmtFactorExact: fmtFactorExact,
    fmtWind: fmtWind,
    fmtKt2: fmtKt2,
    adaptEdsfWx: adaptEdsfWx,
    rainState: rainState,
    wetState: wetState,
    parseIndex: parseIndex,
    renderHtml: renderHtml,
    renderParts: renderParts,
    buildModel: buildModel,
    paHelpHtml: paHelpHtml,
    boot: boot
  };
}));
