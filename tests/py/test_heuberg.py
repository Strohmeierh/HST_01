"""ED-R 132 Heuberg (scripts/ai_briefing.py): Schiesswarnung der Gemeinde (Teil A), XContest (Teil B, Rückfall von A).

Anlass 28.12.2026: beide Sektoren tagelang «nicht auswertbar», wegen zweier Tippfehler in Zeilen anderer Tage (A) und
eines falsch gelesenen fehlenden Eintrags bei XContest (B). Es geht um Luftraumstatus: eine falsche Entwarnung ist der
schlimmste Fehler, im Zweifel gilt «nicht auswertbar». Kein Netz: gestellte Session, gestellte Uhr (Parameter now).
Die Fixture ist der echte Abschnitt der Gemeindeseite vom 28.12.2026, die XContest-Daten sind klein und erfunden.
Aufruf im Repo-Root: python3 -m unittest tests/py/test_heuberg.py (auch über node --test, tests/heuberg-py.test.js)
"""
import importlib.util
import json
import sys
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True   # kein __pycache__ im Repo
_spec = importlib.util.spec_from_file_location("ai_briefing", ROOT / "scripts" / "ai_briefing.py")
ab = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ab)

FIXTURE = (ROOT / "tests" / "fixtures" / "heuberg" / "schiesswarnung_2026-12-28.html").read_text(encoding="utf-8")
NOW = datetime(2026, 12, 28, 9, 0, tzinfo=timezone.utc)   # Montag, 10:00 Lokalzeit
HEUTE = "Montag, 28.12.2026"
KEIN = "Kein Schießen"
ID_A, ID_B, OAID = 9809050, 9809051, 932
OALAST = "2026-12-27T06:07:10Z"
VALID = [["2026-12-25T08:03:46Z", "2026-12-29T06:04:05Z"]]


class Antwort:
    def __init__(self, content: bytes):
        self.content = content

    def raise_for_status(self):
        pass

    def json(self):
        return json.loads(self.content)


class Session:
    """Antwortet aus einem Dict URL -> Text oder JSON-Wert und merkt sich die Aufrufe; Unbekanntes schlägt fehl."""

    def __init__(self, seiten: dict):
        self.seiten, self.aufrufe = seiten, []

    def get(self, url, **kw):
        self.aufrufe.append(url)
        if url not in self.seiten:
            raise ConnectionError(f"nicht gestellt: {url}")
        v = self.seiten[url]
        return Antwort((v if isinstance(v, str) else json.dumps(v)).encode("utf-8"))

    def anzahl(self, teil: str) -> int:
        return sum(teil in u for u in self.aufrufe)


def tr(datum, zeit, ort="Heuberg"):
    return f"<tr><td>{ort}</td><td>{datum}</td><td>{zeit}</td></tr>"


def datum(d: date) -> str:
    return f"{ab.HB_WOCHENTAGE[d.weekday()]}, {d:%d.%m.%Y}"


def woche(ab_tag=date(2026, 12, 28), n=7, **ersatz):
    """n Zeilen «Kein Schießen» ab ab_tag; ersatz: t0=... ersetzt die ganze Zeile 0 usw. (None lässt sie weg)."""
    rows = [tr(datum(ab_tag + timedelta(days=i)), KEIN) for i in range(n)]
    for k, v in ersatz.items():
        rows[int(k[1:])] = v
    return [r for r in rows if r is not None]


def seite(rows):
    kopf = "".join(f'<th scope="col">{t}</th>' for t in ("Standort", "Datum", "Uhrzeit"))
    tabelle = f"<table><thead><tr>{kopf}</tr></thead><tbody>{''.join(rows)}</tbody></table>"
    return f"<html><h2>{ab.HB_A_START}</h2>{tabelle}<h2>Schießwarnungen {ab.HB_A_END}</h2></html>"


def lies(html_text, now=NOW):
    return ab.heuberg_a(Session({ab.HB_A_URL: html_text}), now)


class TeilA(unittest.TestCase):
    def fehler(self, rows, muster, now=NOW):
        with self.assertRaisesRegex(ValueError, muster):
            lies(rows if isinstance(rows, str) else seite(rows), now)

    # ── echte Seite vom 28.12.2026 ──
    def test_fixture_28_12_heute_kein_schiessen_und_sieben_folgetage(self):
        r = lies(FIXTURE)
        self.assertEqual(r["heute"], {"datum": "2026-12-28", "kein_schiessen": True, "unsicher": False})
        tage = [(date(2026, 12, 29) + timedelta(days=i)).isoformat() for i in range(7)]
        self.assertEqual(r["folgetage"], [{"datum": t, "kein_schiessen": True, "unsicher": False} for t in tage])
        self.assertEqual(tage[-1], "2027-01-04")
        # Format des Normalfalls unverändert: kein zeilen_unlesbar
        self.assertEqual({k: r[k] for k in r if k not in ("heute", "folgetage")}, {"ok": True, "quelle": ab.HB_A_URL})

    def test_fixture_26_12_jahr_mit_fuenf_ziffern_ist_unsicher(self):
        r = lies(FIXTURE, datetime(2026, 12, 26, 9, 0, tzinfo=timezone.utc))
        self.assertEqual(r["heute"], {"datum": "2026-12-26", "kein_schiessen": True, "unsicher": True})
        self.assertNotIn("zeilen_unlesbar", r)

    def test_fixture_02_01_geschuetztes_leerzeichen_ist_sicher(self):
        r = lies(FIXTURE, datetime(2027, 1, 2, 9, 0, tzinfo=timezone.utc))
        self.assertEqual(r["heute"], {"datum": "2027-01-02", "kein_schiessen": True, "unsicher": False})

    # ── Angabe ──
    def test_schiesszeit_heute_gelesen_trotz_kaputter_zeit_an_anderem_tag(self):
        r = lies(seite(woche(t0=tr(HEUTE, "08:00 Uhr bis 16:15 Uhr"),
                             t2=tr("Mittwoch, 30.12.2026", "17:00 Uhr bis 08:00 Uhr"))))
        self.assertEqual(r["heute"], {"datum": "2026-12-28", "von": "08:00", "bis": "16:15", "unsicher": False})
        self.assertEqual(r["zeilen_unlesbar"], 1)
        self.assertNotIn("2026-12-30", [t["datum"] for t in r["folgetage"]])
        self.assertEqual(len(r["folgetage"]), 5)

    def test_kaputte_angabe_heute_ist_ein_fehler(self):
        for zeit in ("16:00 Uhr bis 08:00 Uhr", "08:00 Uhr bis 08:00 Uhr", "08:60 Uhr bis 16:00 Uhr",
                     "08:00 Uhr bis 24:01 Uhr", "8:00 Uhr bis 16:00 Uhr", "08:00 bis 16:00", "ab 08:00 Uhr", "",
                     "Kein", "Kein Schießen bis 12:00 Uhr",
                     "08:00 Uhr bis 12:00 Uhr<br>13:00 Uhr bis 16:00 Uhr", "Kein Schießen 08:00 Uhr bis 16:00 Uhr"):
            with self.subTest(zeit=zeit):
                self.fehler(woche(t0=tr(HEUTE, zeit)), "Angabe für heute unlesbar")

    def test_schiesszeit_bis_24_uhr_ist_gueltig(self):
        r = lies(seite(woche(t0=tr(HEUTE, "17:00 Uhr bis 24:00 Uhr"))))
        self.assertEqual((r["heute"]["von"], r["heute"]["bis"]), ("17:00", "24:00"))

    def test_unklare_aussage_fuer_heute_ist_heuberg_unklar_ein_aufbaufehler_nicht(self):
        unklar = (woche(t0=tr(HEUTE, "unklar")), woche(t0=tr("Montag, 28.13.2026", KEIN)), woche() + [tr(HEUTE, KEIN)])
        for rows in unklar:
            with self.subTest(rows=rows), self.assertRaises(ab.HeubergUnklar):
                lies(seite(rows))
        for text in (seite(woche(n=6)), "<html></html>", seite(woche() + ["<tr></tr>"])):   # Gegenprobe
            with self.subTest(text=text), self.assertRaises(ValueError) as cm:
                lies(text)
            self.assertNotIsInstance(cm.exception, ab.HeubergUnklar)

    def test_unlesbare_angabe_von_gestern_macht_heute_unsicher(self):
        nacht = "20:00 Uhr bis 02:00 Uhr"
        r = lies(seite(woche(date(2026, 12, 27), t0=tr("Sonntag, 27.12.2026", nacht))))
        self.assertEqual(r["heute"], {"datum": "2026-12-28", "kein_schiessen": True, "unsicher": True})
        # Gegenprobe: vorgestern, morgen oder gestern mit lesbarer Zeit ändern nichts
        for start, n, z in ((26, 0, tr("Samstag, 26.12.2026", nacht)), (28, 1, tr("Dienstag, 29.12.2026", nacht)),
                            (27, 0, tr("Sonntag, 27.12.2026", "20:00 Uhr bis 24:00 Uhr"))):
            with self.subTest(zeile=z):
                self.assertIs(lies(seite(woche(date(2026, 12, start), **{f"t{n}": z})))["heute"]["unsicher"], False)

    # ── Datum ──
    def test_undatierte_zeile_mit_ankuendigung_kann_immer_heute_sein(self):
        zeit = "08:00 Uhr bis 16:00 Uhr"
        for txt in ("Dienstag, 28,12.2026", "Dienstag, 28. Dezember 2026", "Mittwoch, 30.13.2026",
                    "Sonntag, 27.12.2026 bis Dienstag, 29.12.2026"):
            for z in (zeit, "unklar"):
                with self.subTest(datum=txt, zeit=z):
                    self.fehler(woche(date(2026, 12, 29)) + [tr(txt, z)], "ohne lesbares Datum")
                    self.assertIs(lies(seite(woche() + [tr(txt, z)]))["heute"]["unsicher"], True)
            with self.subTest(datum=txt, zeit=KEIN):   # Gegenprobe
                self.assertIs(lies(seite(woche() + [tr(txt, KEIN)]))["heute"]["unsicher"], False)
                self.assertIsNone(lies(seite(woche(date(2026, 12, 29)) + [tr(txt, KEIN)]))["heute"])

    def test_keine_zeile_fuer_heute(self):
        r = lies(seite(woche(date(2026, 12, 29))))
        self.assertIsNone(r["heute"])
        self.assertEqual(len(r["folgetage"]), 7)
        self.assertNotIn("zeilen_unlesbar", r)

    def test_undatierte_zeile_mit_heutigem_wochentag_ohne_zeile_fuer_heute_ist_ein_fehler(self):
        for txt in ("Montag, 28.13.2026", "Montag, 38.12.2026", "Montag", "Montag, 28. Dezember"):
            with self.subTest(datum=txt):
                self.fehler(woche(t0=tr(txt, KEIN)), "ohne lesbares Datum")

    def test_undatierte_zeile_mit_heutigem_wochentag_macht_heute_unsicher(self):
        r = lies(seite(woche() + [tr("Montag, 28.13.2026", "08:00 Uhr bis 16:00 Uhr")]))
        self.assertEqual(r["heute"], {"datum": "2026-12-28", "kein_schiessen": True, "unsicher": True})
        self.assertEqual(r["zeilen_unlesbar"], 1)

    def test_undatierte_zeile_mit_anderem_wochentag_wird_ignoriert(self):
        r = lies(seite(woche(t2=tr("Mittwoch, 30.13.2026", KEIN))))
        self.assertEqual(r["heute"], {"datum": "2026-12-28", "kein_schiessen": True, "unsicher": False})
        self.assertEqual(r["zeilen_unlesbar"], 1)
        self.assertEqual(len(r["folgetage"]), 5)

    def test_zeile_ohne_erkennbaren_wochentag_kann_heute_sein(self):
        for txt in ("28.12.2026", "Mo, 28.12.2026", ""):
            with self.subTest(datum=txt):
                self.fehler(woche(t0=tr(txt, KEIN)), "ohne lesbares Datum")
                self.assertIs(lies(seite(woche() + [tr(txt, KEIN)]))["heute"]["unsicher"], True)

    def test_zwei_zeilen_fuer_heute_sind_ein_fehler(self):
        self.fehler(woche() + [tr(HEUTE, "08:00 Uhr bis 16:00 Uhr")], "mehrere Zeilen für heute")
        # auch wenn eine davon nur über die Reparatur des Jahres auf heute fällt oder unlesbar ist
        self.fehler(woche() + [tr("Montag, 28.12.20262", "08:00 Uhr bis 16:00 Uhr")], "mehrere Zeilen für heute")
        self.fehler(woche() + [tr(HEUTE, "unklar")], "mehrere Zeilen für heute")

    def test_jahreswechsel_altes_jahr_im_januar_wird_repariert(self):
        jan2 = datetime(2027, 1, 2, 9, 0, tzinfo=timezone.utc)
        r = lies(seite(woche(date(2027, 1, 2), t0=tr("Samstag, 02.01.2026", KEIN))), jan2)
        self.assertEqual(r["heute"], {"datum": "2027-01-02", "kein_schiessen": True, "unsicher": True})
        # Ende Dezember eine Zeile vom Januar mit altem Jahr: Folgetag über den Jahreswechsel
        r = lies(seite(woche(t4=tr("Freitag, 01.01.2026", KEIN))))
        self.assertIn({"datum": "2027-01-01", "kein_schiessen": True, "unsicher": True}, r["folgetage"])

    def test_reparatur_nur_nahe_bei_heute(self):
        heute = date(2026, 12, 28)
        self.assertEqual(ab._hb_datum("Montag, 14.12.2025", heute), (date(2026, 12, 14), True, False))
        self.assertEqual(ab._hb_datum("Sonntag, 13.12.2025", heute), (None, False, False))

    def test_exaktes_datum_gilt_nur_bis_60_tage_abstand(self):
        heute = date(2026, 12, 28)
        for tage in (-60, 60):
            with self.subTest(tage=tage):
                d = heute + timedelta(days=tage)
                self.assertEqual(ab._hb_datum(datum(d), heute), (d, False, False))
        for tage in (-61, 61):   # Gegenprobe: Wochentag passt, trotzdem kein Datum
            with self.subTest(tage=tage):
                self.assertEqual(ab._hb_datum(datum(heute + timedelta(days=tage)), heute), (None, False, False))

    def test_heutige_zeile_mit_fernem_jahr_und_passendem_wochentag_wird_repariert(self):
        self.assertEqual(date(2020, 12, 28).weekday(), 0)   # auch 2020 war der 28.12. ein Montag
        r = lies(seite(woche(t0=tr("Montag, 28.12.2020", "08:00 Uhr bis 16:00 Uhr"))))
        self.assertEqual(r["heute"], {"datum": "2026-12-28", "von": "08:00", "bis": "16:00", "unsicher": True})
        self.assertNotIn("zeilen_unlesbar", r)

    def test_heutiger_tag_und_monat_mit_falschem_wochentag_ohne_zeile_fuer_heute_ist_ein_fehler(self):
        for txt in ("Dienstag, 28.12.2026", "Dienstag, 28.12.", "Dienstag, den 28.12.2026"):
            for z in ("08:00 Uhr bis 16:00 Uhr", KEIN):
                with self.subTest(datum=txt, zeit=z):
                    self.fehler(woche(t0=tr(txt, z)), "ohne lesbares Datum")

    def test_heutiger_tag_und_monat_mit_falschem_wochentag_macht_heute_unsicher(self):
        r = lies(seite(woche() + [tr("Dienstag, 28.12.2026", KEIN)]))
        self.assertEqual(r["heute"], {"datum": "2026-12-28", "kein_schiessen": True, "unsicher": True})
        self.assertEqual(r["zeilen_unlesbar"], 1)

    def test_falscher_wochentag_an_einem_anderen_tag_wird_ignoriert(self):
        mi = datetime(2026, 12, 30, 9, 0, tzinfo=timezone.utc)   # dieselbe Zeile, heute ist Mittwoch, 30.12.
        r = lies(seite(woche(t0=tr("Dienstag, 28.12.2026", KEIN))), mi)
        self.assertEqual(r["heute"], {"datum": "2026-12-30", "kein_schiessen": True, "unsicher": False})
        self.assertEqual(r["zeilen_unlesbar"], 1)
        # auch ohne Zeile für heute kein Fehler (Tabelle beginnt nach heute, sonst wäre es eine Lücke, siehe unten)
        r = lies(seite(woche(date(2026, 12, 31)) + [tr("Dienstag, 28.12.2026", KEIN)]), mi)
        self.assertIsNone(r["heute"])

    def test_luecke_heute_fehlt_zwischen_tagen_davor_und_danach(self):
        zeit = "08:00 Uhr bis 16:00 Uhr"
        ab_21 = woche(date(2026, 12, 21), n=14, t0=None, t7=None)
        # Zeile von heute mit gültigem, aber falschem Datum (Review Y4); auch ganz ohne eine solche Zeile
        for rows in (ab_21 + [tr("Montag, 21.12.2026", zeit)], ab_21, woche(date(2026, 12, 27), n=8, t1=None)):
            with self.subTest(rows=rows), self.assertRaisesRegex(ab.HeubergUnklar, LUECKE):
                lies(seite(rows))
        # auch wenn der Tag davor oder danach nur ein repariertes Datum oder eine unlesbare Angabe hat
        for z in (tr("Sonntag, 27.12.20262", KEIN), tr("Sonntag, 27.12.2026", "unklar")):
            with self.subTest(zeile=z):
                self.fehler(woche(date(2026, 12, 29)) + [z], LUECKE)

    def test_keine_luecke_wenn_heute_vor_dem_ersten_oder_nach_dem_letzten_datum_liegt(self):
        for start in (date(2026, 12, 21), date(2026, 12, 29)):   # letzter Tag gestern, erster Tag morgen
            with self.subTest(start=start):
                r = lies(seite(woche(start)))
                self.assertEqual((r["ok"], r["heute"]), (True, None))
        r = lies(seite(woche(date(2026, 12, 27))))   # Tage davor und danach, aber mit Zeile für heute
        self.assertEqual(r["heute"], {"datum": "2026-12-28", "kein_schiessen": True, "unsicher": False})

    def test_heute_zaehlt_in_lokalzeit(self):
        r = lies(FIXTURE, datetime(2026, 12, 27, 23, 30, tzinfo=timezone.utc))   # 00:30 am 28.12.
        self.assertEqual(r["heute"]["datum"], "2026-12-28")

    # ── Schreibweisen im HTML ──
    def test_attribute_innere_tags_und_entitaeten(self):
        zeilen = [tr(HEUTE, "Kein<br>Schießen"),
                  '<tr class="a"><td style="x">Heuberg</td><td><strong>Montag</strong>,&nbsp;28.12.2026</td>'
                  "<td><p>Kein Schie&szlig;en&nbsp;</p></td></tr>",
                  tr("Montag, 28.12.2026<br>", "Kein Schiessen"), tr("Montag,28.12.2026", "KEIN SCHIESSEN"),
                  tr("Montag, 28.12.2026\u200b", "Kein Schie\u00adßen"),
                  "<TR>\n<TD>Heuberg</TD>\n<TD>Montag 28. 12. 2026</TD><TD>Kein  Schießen</TD>\n</TR>"]
        for z in zeilen:
            with self.subTest(zeile=z):
                self.assertEqual(lies(seite(woche(t0=z)))["heute"],
                                 {"datum": "2026-12-28", "kein_schiessen": True, "unsicher": False})
        r = lies(seite(woche(t0=tr(HEUTE, "<b>08:00&nbsp;Uhr</b> bis 16:00 Uhr"))))
        self.assertEqual((r["heute"]["von"], r["heute"]["bis"]), ("08:00", "16:00"))

    # ── Aufbau-Wächter ──
    def test_waechter_weniger_als_sieben_zeilen(self):
        self.fehler(woche(n=6), "Format unbekannt: nur 6 Tabellenzeilen")

    def test_waechter_zeile_mit_zwei_oder_vier_zellen(self):
        for z in ("<tr><td>Heuberg</td><td>Mittwoch, 30.12.2026</td></tr>", "<tr></tr>",
                  "<tr><td>Heuberg</td><td>Mittwoch, 30.12.2026</td><td>Kein Schießen</td><td></td></tr>",
                  '<tr><th scope="row">Heuberg</th><td>Mittwoch, 30.12.2026</td><td>08:00 Uhr bis 16:00 Uhr</td></tr>'):
            with self.subTest(zeile=z):
                self.fehler(woche() + [z], "Tabellenzeile mit anderem Aufbau")

    def test_waechter_offene_vierte_zelle(self):
        z = f"<tr><td>Heuberg</td><td>Mittwoch, 30.12.2026</td><td>{KEIN}</td><td>08:00 Uhr bis 16:00 Uhr</tr>"
        self.fehler(woche() + [z], "Tabellenzeile mit anderem Aufbau")

    def test_waechter_kopfzeile_nur_mit_den_bekannten_texten(self):
        th = "<tr><th>{}</th><th>{}</th><th>{}</th></tr>".format
        for z in (th("Heuberg", HEUTE, "08:00 Uhr bis 16:00 Uhr"), th("Standort", "Datum", "Zeit"),
                  "<tr><th>Hinweis</th></tr>",
                  "<tr><th>Standort</th><th>Datum</th><th>Uhrzeit</th><th>08:00 Uhr bis 16:00 Uhr</tr>"):
            with self.subTest(zeile=z):
                self.fehler(woche() + [z], "Tabellenzeile mit anderem Aufbau")
        r = lies(seite(woche() + [th("Standort", "<b>Datum</b>", "Uhrzeit&nbsp;")]))   # Gegenprobe
        self.assertIs(r["heute"]["unsicher"], False)

    def test_waechter_kopfzeile_mit_zusaetzlicher_datenzelle(self):
        z = "<tr><th>Standort</th><th>Datum</th><th>Uhrzeit</th><td>28.12.2026 08:00 Uhr bis 16:00 Uhr</td></tr>"
        self.fehler(woche() + [z], "Tabellenzeile mit anderem Aufbau")

    def test_waechter_datenzeile_mit_drei_zellen_und_zusaetzlichem_th(self):
        for z in (tr(HEUTE, KEIN).replace("<tr>", "<tr><th>geändert</th>"),
                  tr(HEUTE, KEIN).replace("</tr>", "<th>08:00 Uhr bis 16:00 Uhr</th></tr>")):
            with self.subTest(zeile=z):
                self.fehler(woche(t0=z), "Tabellenzeile mit anderem Aufbau")

    def test_waechter_abschnitt_zu_lang(self):
        def mit_laenge(n):
            text = seite(woche())
            i = text.index(ab.HB_A_START)
            return text.replace("<table>", "x" * (n - (text.index(ab.HB_A_END) - i)) + "<table>")
        self.assertIs(lies(mit_laenge(50_000))["heute"]["unsicher"], False)   # Gegenprobe
        self.fehler(mit_laenge(50_001), "Format unbekannt: Abschnitt mit 50001 Zeichen zu lang")

    def test_waechter_zelle_1_nicht_heuberg(self):
        self.fehler(woche(t2=tr("Mittwoch, 30.12.2026", KEIN, ort="Stetten")), "Tabellenzeile mit anderem Aufbau")

    def test_waechter_abschnitt_fehlt(self):
        self.fehler("<html><p>Wartungsarbeiten</p></html>", "Abschnitt Truppenübungsplatz Heuberg fehlt")
        self.fehler(seite(woche()).replace(ab.HB_A_END, ""), "Abschnitt Truppenübungsplatz Heuberg fehlt")

    def test_waechter_nicht_geschlossene_zeile(self):
        offen = f"<tr><td>Heuberg</td><td>Mittwoch, 30.12.2026</td><td>{KEIN}</td>"
        self.fehler(woche(t2=offen), "7 von 8 Zeilen lesbar")


def datei(**kw):
    return {"isocode": "DE", "name": ab.HB_XC_NAME, "oaid": OAID, "oalast_update": OALAST,
            "activation_update": "2026-12-28T08:30:00Z", "valid": VALID, **kw}


def raum(sektor: str, airid: int, **kw):
    return {"persistentid": f"5-EDR132{sektor}", "name": f"ED-R132{sektor} HEUBERG", "airid": airid,
            "activations": [], **kw}


def xc_seiten(activations=None, valid=VALID, raeume=None, datei_kw=None):
    """Gestellte XContest-Antworten; Vorgabe ist die Lage vom 28.12.2026: beide gesteuert, beide ohne Eintrag."""
    acts = {"1": []} if activations is None else activations
    return {f"{ab.HB_XC_API}/files": [datei(**(datei_kw or {}))],
            f"{ab.HB_XC_API}/data/{OAID}": {"airspaces": raeume or [raum("A", ID_A), raum("B", ID_B)]},
            f"{ab.HB_XC_API}/activations/{OAID}": {"activations": acts, "valid": valid}}


CACHE_ALT = {"oaid": OAID, "oalast": OALAST, "airid": ID_B, "airid_a": ID_A}
CACHE_NEU = {**CACHE_ALT, "gesteuert": True, "gesteuert_a": True}
LUECKE = "Zeile für heute fehlt, obwohl die Tabelle Tage davor und danach nennt"
ABDECKUNG = "Abdeckung der Aktivierungsdaten reicht nicht bis Ende des Flugtags"
FENSTER = ["2026-12-28T16:00:00Z", "2026-12-28T21:30:00Z"]


class TeilB(unittest.TestCase):
    def sektor(self, seiten, teil="b", cache=None, now=NOW):
        return ab.HeubergXc(Session(seiten), now, cache).sektor(teil)

    def fehler(self, seiten, muster, **kw):
        with self.assertRaisesRegex(ValueError, muster) as cm:
            self.sektor(seiten, **kw)
        return str(cm.exception)

    # ── fehlender Eintrag ──
    def test_eintrag_fehlt_gesteuert_und_abgedeckt_heisst_keine_aktivierung(self):
        for teil in ("a", "b"):
            with self.subTest(teil=teil):
                self.assertEqual(self.sektor(xc_seiten(), teil), {
                    "ok": True, "quelle": ab.HB_XC_PAGE, "stand_utc": "2026-12-28T08:30:00+00:00", "heute": [],
                    "naechstes": None, "fenster_utc": [], "kein_eintrag": True})

    def test_eintrag_fehlt_ausserhalb_valid_trotz_frischem_stand_ist_ein_fehler(self):
        for valid in ([["2026-12-20T08:00:00Z", "2026-12-24T06:00:00Z"]],
                      [["2026-12-28T10:00:00Z", "2026-12-30T06:00:00Z"]]):
            with self.subTest(valid=valid):
                txt = self.fehler(xc_seiten(valid=valid), ABDECKUNG)
                self.assertNotIn("Format unbekannt", txt)

    def test_eintrag_fehlt_valid_muss_bis_ende_des_flugtags_reichen(self):
        ende = ab.sun_times(date(2026, 12, 28))[1] + timedelta(minutes=ab.DABS_AFTER_SUNSET_MIN)   # rund 17:10 lokal
        self.assertEqual(ende.astimezone(ab.TZ).hour, 17)
        start, s = "2026-12-27T08:00:00Z", timedelta(seconds=1)
        for bis in (NOW + timedelta(minutes=5), ende - s, ende):
            with self.subTest(bis=bis):
                self.fehler(xc_seiten(valid=[[start, bis.isoformat()]]), ABDECKUNG)
        self.assertIs(self.sektor(xc_seiten(valid=[[start, (ende + s).isoformat()]]))["kein_eintrag"], True)
        # nach dem Flugtag zählt nur noch der Zeitpunkt des Laufs
        spaet = datetime(2026, 12, 28, 19, 0, tzinfo=timezone.utc)
        self.fehler(xc_seiten(valid=[[start, spaet.isoformat()]]), ABDECKUNG, now=spaet)
        self.assertIs(self.sektor(xc_seiten(valid=[[start, (spaet + s).isoformat()]]), now=spaet)["ok"], True)

    def test_eintrag_fehlt_flugtag_ist_der_lokale_tag(self):
        nacht = datetime(2026, 12, 27, 23, 10, tzinfo=timezone.utc)   # 00:10 lokal am 28.12., in UTC noch der 27.12.
        kw = {"datei_kw": {"activation_update": "2026-12-27T06:04:05Z"}}
        morgens = xc_seiten(valid=[["2026-12-27T06:04:05Z", "2026-12-28T06:04:05Z"]], **kw)
        self.fehler(morgens, ABDECKUNG, now=nacht)   # mit dem UTC-Tag wäre der Flugtag schon vorbei
        self.assertIs(self.sektor(xc_seiten(**kw), now=nacht)["kein_eintrag"], True)   # Gegenprobe

    def test_fehlertext_nennt_das_ende_der_abdeckung(self):
        a, m = "2026-12-28T06:00:00Z", "2026-12-28T12:00:00Z"
        ohne = f"ED-R 132 B ohne Eintrag, {ABDECKUNG}"
        for valid, text in (([[a, m]], f"{ohne} (gültig bis {m})"),
                            ([[a, m], [m, "2026-12-28T14:00:00Z"]], f"{ohne} (gültig bis 2026-12-28T14:00:00Z)"),
                            ([["2026-12-28T10:00:00Z", "2026-12-30T06:00:00Z"]], ohne), (None, ohne)):
            with self.subTest(valid=valid):
                txt = self.fehler(xc_seiten(valid=valid), ABDECKUNG)
                self.assertEqual(txt, text)
                # run_briefing kürzt auf 160 Zeichen: das Ende muss noch im Datensatz stehen
                voll = f"Heuberg B (XContest): ValueError: {txt}"
                self.assertEqual(ab.clip(voll, 160), voll)

    def test_eintrag_fehlt_valid_aus_mehreren_intervallen(self):
        a, m, b = "2026-12-28T06:00:00Z", "2026-12-28T12:00:00Z", "2026-12-29T06:00:00Z"
        for valid in ([[a, m], [m, b]], [[m, b], [a, m]], [[a, "2026-12-28T14:00:00Z"], [m, b]]):
            with self.subTest(valid=valid):
                self.assertIs(self.sektor(xc_seiten(valid=valid))["kein_eintrag"], True)
        self.fehler(xc_seiten(valid=[[a, m], ["2026-12-28T12:00:01Z", b]]), ABDECKUNG)   # Gegenprobe: Lücke

    def test_eintrag_fehlt_valid_null_leer_oder_kaputt_ist_ein_fehler(self):
        for valid in (None, [], "x", {}, [None], [[]], [["2026-12-25T08:03:46Z"]], [[None, None]], [["x", "y"]],
                      [["2026-12-25T08:03:46Z", None]]):
            with self.subTest(valid=valid):
                self.fehler(xc_seiten(valid=valid), ABDECKUNG)

    def test_valid_ist_halboffen_und_ueberliest_kaputte_intervalle(self):
        a, b = map(ab.parse_iso, VALID[0])
        s = timedelta(seconds=1)
        self.assertEqual([ab._hb_xc_gueltig_bis(VALID, t) for t in (a - s, a, b - s, b)], [None, b, b, None])
        vorher = ["2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"]
        self.assertEqual(ab._hb_xc_gueltig_bis([None, vorher, *VALID], NOW), b)

    def test_luftraum_ohne_activations_null_oder_keine_liste_ist_ein_fehler_auch_mit_eintrag(self):
        ohne = raum("B", ID_B)
        del ohne["activations"]
        for b in (ohne, *(raum("B", ID_B, activations=v) for v in (None, False, 0, "", {}, "x"))):
            for acts in (None, {str(ID_B): []}, {str(ID_B): [FENSTER]}):
                with self.subTest(raum=b, eintrag=acts):
                    txt = self.fehler(xc_seiten(activations=acts, raeume=[raum("A", ID_A), b]),
                                      "nicht als aktivierungsgesteuert bekannt")
                    self.assertNotIn("Format unbekannt", txt)

    def test_nur_kennung_true_erlaubt_die_entwarnung(self):
        acts = {"activations": {}, "valid": VALID}
        for g in (None, False, 1, "true"):
            with self.subTest(gesteuert=g), self.assertRaisesRegex(ValueError, "aktivierungsgesteuert"):
                ab._hb_xc_fenster(acts, ID_B, "ED-R 132 B", NOW, NOW, g)

    def test_aktivierungsliste_oder_eintrag_mit_falschem_typ_ist_ein_fehler(self):
        self.fehler(xc_seiten(activations=[]), "Format unbekannt: Aktivierungsliste fehlt")
        for wert in (None, {}, "x"):
            with self.subTest(wert=wert):
                self.fehler(xc_seiten(activations={str(ID_B): wert}), "keine Aktivierungsliste für ED-R 132 B")

    # ── vorhandener Eintrag ──
    def test_eintrag_mit_fenstern_wie_bisher_ohne_kein_eintrag(self):
        r = self.sektor(xc_seiten(activations={str(ID_B): [["2026-12-29T07:00:00Z", "2026-12-29T15:00:00Z"], FENSTER]}))
        self.assertEqual(r, {
            "ok": True, "quelle": ab.HB_XC_PAGE, "stand_utc": "2026-12-28T08:30:00+00:00", "heute": ["17:00–22:30"],
            "naechstes": "29.12. 08:00–16:00",
            "fenster_utc": [["2026-12-28T16:00:00+00:00", "2026-12-28T21:30:00+00:00"],
                            ["2026-12-29T07:00:00+00:00", "2026-12-29T15:00:00+00:00"]]})

    def test_eintrag_mit_fenstern_braucht_weder_valid_noch_kennung_noch_datendatei(self):
        seiten = xc_seiten(activations={str(ID_B): [FENSTER]}, valid=None)
        del seiten[f"{ab.HB_XC_API}/data/{OAID}"]   # nicht abrufbar: kostet bei altem Cache kein vorhandenes Fenster
        s = Session(seiten)
        xc = ab.HeubergXc(s, NOW, CACHE_ALT)
        self.assertEqual(xc.sektor("b")["heute"], ["17:00–22:30"])
        self.assertEqual(s.anzahl("/data/"), 0)
        self.assertEqual(xc.cache(), CACHE_ALT)
        # Gegenprobe: ohne Eintrag wird sie gebraucht, einmal für beide Sektoren
        for teil in ("a", "a"):
            with self.assertRaises(ConnectionError):
                xc.sektor(teil)
        self.assertEqual(s.anzahl("/data/"), 1)

    def test_nach_dem_laden_gilt_die_id_aus_der_datendatei(self):
        neu = 9900001
        seiten = xc_seiten(activations={str(neu): [FENSTER]}, raeume=[raum("A", ID_A), raum("B", neu)])
        r = self.sektor(seiten, cache=CACHE_ALT)
        self.assertEqual(r["heute"], ["17:00–22:30"])

    def test_cache_ohne_brauchbaren_dateistand_zaehlt_nicht(self):
        for stand in (None, "", 0):
            with self.subTest(stand=stand):
                s = Session(xc_seiten(datei_kw={"oalast_update": stand}))
                ab.HeubergXc(s, NOW, {**CACHE_NEU, "oalast": stand}).sektor("b")
                self.assertEqual(s.anzahl("/data/"), 1)
        s = Session(xc_seiten())   # Gegenprobe
        ab.HeubergXc(s, NOW, CACHE_NEU).sektor("b")
        self.assertEqual(s.anzahl("/data/"), 0)

    def test_aktivierung_mit_drei_elementen_wird_gelesen(self):
        r = self.sektor(xc_seiten(activations={str(ID_B): [FENSTER + [{"upper": {"fl": 100}}]]}))
        self.assertEqual(r["fenster_utc"], [["2026-12-28T16:00:00+00:00", "2026-12-28T21:30:00+00:00"]])
        self.assertNotIn("kein_eintrag", r)

    def test_aktivierung_mit_anderer_laenge_oder_kaputter_zeit_ist_ein_fehler(self):
        for w in ([FENSTER[0]], FENSTER + [{}, {}], [FENSTER[1], FENSTER[0]], ["x", FENSTER[1]], None):
            with self.subTest(fenster=w):
                self.fehler(xc_seiten(activations={str(ID_B): [w]}), "Zeitfenster unlesbar")

    # ── Cache ──
    def test_alter_cache_laedt_die_datendatei_genau_einmal_neuer_cache_nicht_mehr(self):
        s = Session(xc_seiten())
        xc = ab.HeubergXc(s, NOW, CACHE_ALT)
        self.assertEqual([xc.sektor(t)["ok"] for t in ("b", "a")], [True, True])
        self.assertEqual([s.anzahl(p) for p in ("/files", "/data/", "/activations/")], [1, 1, 1])
        self.assertEqual(xc.cache(), CACHE_NEU)
        s2 = Session(xc_seiten())
        xc2 = ab.HeubergXc(s2, NOW, json.loads(json.dumps(xc.cache())))   # wie über data/ai_status.json
        self.assertEqual([xc2.sektor(t)["kein_eintrag"] for t in ("b", "a")], [True, True])
        self.assertEqual([s2.anzahl(p) for p in ("/files", "/data/", "/activations/")], [1, 0, 1])
        self.assertEqual(xc2.cache(), CACHE_NEU)

    def test_kennung_im_cache_zaehlt_nur_als_bool(self):
        s = Session(xc_seiten())
        ab.HeubergXc(s, NOW, {**CACHE_NEU, "gesteuert": 1}).sektor("b")
        self.assertEqual(s.anzahl("/data/"), 1)

    def test_kennung_false_bleibt_im_cache_und_ist_ein_fehler(self):
        self.fehler(xc_seiten(), "nicht als aktivierungsgesteuert bekannt", cache={**CACHE_NEU, "gesteuert": False})

    def test_neue_datendatei_verwirft_cache_mit_kennung(self):
        raeume = [raum("A", ID_A), raum("B", ID_B, activations=None)]
        s = Session(xc_seiten(raeume=raeume, datei_kw={"oalast_update": "2026-12-28T06:00:00Z"}))
        xc = ab.HeubergXc(s, NOW, CACHE_NEU)
        with self.assertRaisesRegex(ValueError, "nicht als aktivierungsgesteuert bekannt"):
            xc.sektor("b")
        self.assertEqual(s.anzahl("/data/"), 1)
        self.assertEqual(xc.cache(), {"oaid": OAID, "oalast": "2026-12-28T06:00:00Z", "airid": ID_B, "airid_a": ID_A,
                                      "gesteuert": False, "gesteuert_a": True})

    def test_datendatei_ohne_eindeutigen_sektor_verwirft_id_und_kennung(self):
        xc = ab.HeubergXc(Session(xc_seiten(raeume=[raum("A", ID_A)])), NOW, CACHE_ALT)
        with self.assertRaisesRegex(ValueError, "ED-R 132 B nicht eindeutig gefunden"):
            xc.sektor("b")
        self.assertEqual(xc.cache(), {"oaid": OAID, "oalast": OALAST, "airid_a": ID_A, "gesteuert_a": True})


class Block(unittest.TestCase):
    def block(self, seiten, prev=None, now=NOW):
        """heuberg_block mit einem attempt wie in run_briefing (Fehlertext «Label: Typ: Text»)."""
        errors, s = [], Session(seiten)

        def attempt(label, fn, *args):
            try:
                return fn(*args)
            except Exception as e:  # noqa: BLE001
                errors.append(f"{label}: {type(e).__name__}: {e}")
                return None

        return ab.heuberg_block(s, now, prev, attempt, errors), errors, s

    def test_lage_vom_28_12_a_aus_der_tabelle_b_ohne_eintrag(self):
        hb, errors, s = self.block({ab.HB_A_URL: FIXTURE, **xc_seiten()}, {"b": {"ok": False, "cache": CACHE_ALT}})
        self.assertEqual(errors, [])
        self.assertEqual(hb["a"]["heute"], {"datum": "2026-12-28", "kein_schiessen": True, "unsicher": False})
        self.assertNotIn("rueckfall", hb["a"])
        self.assertNotIn("fenster_utc", hb["a"])
        self.assertEqual((hb["b"]["ok"], hb["b"]["fenster_utc"], hb["b"]["kein_eintrag"]), (True, [], True))
        self.assertEqual(hb["b"]["cache"], CACHE_NEU)
        self.assertEqual(s.anzahl("/data/"), 1)

    def test_kaputte_tabelle_a_im_rueckfall_ohne_eintrag(self):
        hb, errors, _ = self.block({ab.HB_A_URL: seite(woche(n=3)), **xc_seiten()})
        grund = "Heuberg A (Schiesswarnung): ValueError: Format unbekannt: nur 3 Tabellenzeilen"
        self.assertEqual(errors, [grund])
        self.assertEqual({k: hb["a"][k] for k in ("ok", "rueckfall", "grund", "fenster_utc", "kein_eintrag")},
                         {"ok": True, "rueckfall": True, "grund": grund, "fenster_utc": [], "kein_eintrag": True})

    def test_unlesbare_schiesszeit_heute_faellt_auf_xcontest_mit_fenster_zurueck(self):
        hb, _, _ = self.block({ab.HB_A_URL: seite(woche(t0=tr(HEUTE, "8 bis 16 Uhr"))),
                               **xc_seiten(activations={str(ID_A): [FENSTER]})})
        self.assertEqual((hb["a"]["rueckfall"], hb["a"]["heute"]), (True, ["17:00–22:30"]))
        self.assertIn("Angabe für heute unlesbar", hb["a"]["grund"])

    def test_unklare_tabelle_und_xcontest_ohne_fenster_heute_bleibt_tabellenfehler(self):
        morgen, zeit = ["2026-12-29T07:00:00Z", "2026-12-29T15:00:00Z"], "08:00 Uhr bis 16:00 Uhr"
        tabellen = {"Angabe für heute unlesbar": woche(t0=tr(HEUTE, "8 bis 16 Uhr")),
                    "ohne lesbares Datum": woche(date(2026, 12, 29)) + [tr("Dienstag, 28. Dezember", zeit)],
                    LUECKE: woche(date(2026, 12, 21), n=14, t7=None),
                    "mehrere Zeilen für heute": woche() + [tr(HEUTE, zeit)]}
        for grund, rows in tabellen.items():
            for acts in (None, {str(ID_A): []}, {str(ID_A): [morgen]}):
                with self.subTest(grund=grund, eintrag=acts):
                    hb, _, _ = self.block({ab.HB_A_URL: seite(rows), **xc_seiten(activations=acts)})
                    self.assertEqual((hb["a"]["ok"], set(hb["a"])), (False, {"ok", "quelle", "fehler"}))
                    self.assertIn(grund, hb["a"]["fehler"])
                    self.assertIs(hb["b"]["ok"], True)
            with self.subTest(grund=grund, eintrag="Fenster heute"):   # Gegenprobe
                hb, _, _ = self.block({ab.HB_A_URL: seite(rows), **xc_seiten(activations={str(ID_A): [FENSTER]})})
                self.assertEqual((hb["a"]["ok"], hb["a"]["rueckfall"], hb["a"]["heute"]), (True, True, ["17:00–22:30"]))
                self.assertIn(grund, hb["a"]["grund"])

    def test_lesbare_tabelle_ohne_zeile_fuer_heute_im_rueckfall(self):
        grund = "Heuberg A (Schiesswarnung): keine Zeile für heute"
        for start in (date(2026, 12, 21), date(2026, 12, 29)):   # Tabelle endet gestern bzw. beginnt morgen
            with self.subTest(start=start):
                hb, errors, _ = self.block({ab.HB_A_URL: seite(woche(start)), **xc_seiten()})
                self.assertEqual(errors, [])
                self.assertEqual({k: hb["a"][k] for k in ("ok", "rueckfall", "grund", "fenster_utc", "kein_eintrag")},
                                 {"ok": True, "rueckfall": True, "grund": grund, "fenster_utc": [],
                                  "kein_eintrag": True})

    def test_sommer_valid_endet_kurz_nach_dem_morgenlauf(self):
        lauf = datetime(2027, 6, 15, 5, 30, tzinfo=timezone.utc)   # 07:30 lokal
        for ende, ok in (("2027-06-15T06:04:05Z", False), ("2027-06-16T06:04:05Z", True)):
            with self.subTest(ende=ende):
                valid = [["2027-06-14T06:04:05Z", ende]]
                xc = xc_seiten(valid=valid, datei_kw={"activation_update": "2027-06-14T06:04:05Z", "valid": valid})
                hb, errors, _ = self.block({ab.HB_A_URL: seite(woche(date(2027, 6, 16))), **xc}, now=lauf)
                self.assertEqual((hb["b"]["ok"], "fenster_utc" in hb["a"], len(errors)), (ok, ok, 0 if ok else 2))
                for e in errors:
                    self.assertIn(ABDECKUNG, e)
                if not ok:   # A bleibt «für heute keine Meldung»
                    self.assertEqual((hb["a"]["ok"], hb["a"]["heute"]), (True, None))

    def test_kaputte_tabelle_und_xcontest_ohne_abdeckung_bleibt_nicht_auswertbar(self):
        hb, errors, _ = self.block({ab.HB_A_URL: seite(woche(n=3)), **xc_seiten(valid=None)})
        self.assertEqual((hb["a"]["ok"], hb["b"]["ok"], len(errors)), (False, False, 3))
        self.assertNotIn("fenster_utc", hb["b"])


if __name__ == "__main__":
    unittest.main()
