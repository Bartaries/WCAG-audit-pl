#!/usr/bin/env python3
"""Wysyłka raportu WCAG e-mailem (tylko biblioteka standardowa Pythona).

Użycie:
  send_mail.py --config emails.json --to 1,3 [--report-dir KATALOG] [--url ADRES] [--level AA] PLIK [PLIK...]
  send_mail.py --config emails.json --list          # wypisz adresatów (numer, nazwa, adres)

  --to        numery adresatów z emails.json (od 1), oddzielone przecinkami, albo „all”
  PLIK        załączniki

Hasło SMTP: zmienna środowiskowa WCAG_SMTP_PASSWORD albo pytanie przy wysyłce (niewidoczne). Nigdy nie jest zapisywane.
Gmail: potrzebne „hasło aplikacji” (Konto Google → Bezpieczeństwo → Weryfikacja dwuetapowa → Hasła aplikacji).
"""
import argparse
import getpass
import json
import mimetypes
import os
import smtplib
import ssl
import sys
from email.message import EmailMessage
from email.utils import formataddr

LIMIT_MB = 24  # Gmail przyjmuje do 25 MB łącznie; kodowanie base64 powiększa załączniki o ok. 1/3


def fail(msg, code=1):
    print(f"✗ {msg}")
    sys.exit(code)


def load_config(path):
    try:
        with open(path, encoding="utf-8") as f:
            cfg = json.load(f)
    except FileNotFoundError:
        fail(f"Brak pliku {path}.")
    except json.JSONDecodeError as e:
        fail(f"Błędny JSON w {path}: {e}")
    rec = [r for r in (cfg.get("recipients") or []) if r.get("email")]
    smtp = cfg.get("smtp") or {}
    if not rec:
        fail(f"W {path} nie ma żadnego adresata (pole „recipients”).")
    for key in ("host", "port", "user"):
        if not smtp.get(key):
            fail(f"W {path} brakuje smtp.{key}.")
    return rec, smtp


def is_example(rec, smtp):
    return any(str(x["email"]).endswith("@example.com") for x in rec) or str(smtp.get("user", "")).endswith("@example.com")


def summary_from_report(report_dir):
    """Linia z oceną z raport.md (np. „Ocena: 🔴 wykryto poważne bariery …”)."""
    try:
        with open(os.path.join(report_dir, "raport.md"), encoding="utf-8") as f:
            for line in f:
                if "**Ocena:" in line:
                    return line.lstrip("> ").replace("**", "").strip()
    except OSError:
        pass
    return ""


def plural_att(n):
    return "załącznik" if n == 1 else "załączniki" if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14 else "załączników"


def main():
    ap = argparse.ArgumentParser(description="Wysyłka raportu WCAG e-mailem")
    ap.add_argument("--config", required=True)
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--to", default="")
    ap.add_argument("--report-dir", default="")
    ap.add_argument("--url", default="")
    ap.add_argument("--level", default="")
    ap.add_argument("files", nargs="*")
    a = ap.parse_args()

    recipients, smtp = load_config(a.config)
    if a.list:
        if is_example(recipients, smtp):
            print(f"! {a.config} zawiera jeszcze przykładowe adresy (@example.com) — wpisz prawdziwe przed wysyłką.")
        for i, r in enumerate(recipients, 1):
            print(f"  {i}) {r.get('name') or r['email']}  <{r['email']}>")
        return
    if is_example(recipients, smtp):
        fail(f"{a.config} zawiera jeszcze przykładowe adresy (@example.com) — wpisz prawdziwe adresy i dane serwera.")

    if a.to.strip().lower() in ("all", "wszyscy", "*", ""):
        chosen = recipients
    else:
        try:
            idx = [int(x) for x in a.to.replace(" ", "").split(",") if x]
        except ValueError:
            fail(f"Nieprawidłowy wybór adresatów: {a.to}")
        bad = [i for i in idx if not 1 <= i <= len(recipients)]
        if bad:
            fail(f"Nie ma adresata o numerze: {', '.join(map(str, bad))}")
        chosen = [recipients[i - 1] for i in dict.fromkeys(idx)]
    if not a.files:
        fail("Nie wybrano żadnego pliku do wysłania.")
    missing = [f for f in a.files if not os.path.isfile(f)]
    if missing:
        fail("Nie ma pliku: " + ", ".join(missing))
    total = sum(os.path.getsize(f) for f in a.files) / 1024 / 1024
    if total * 4 / 3 > LIMIT_MB:
        fail(f"Załączniki mają {total:.1f} MB (po zakodowaniu ok. {total * 4 / 3:.1f} MB) — limit poczty to ok. {LIMIT_MB} MB. "
             "Wybierz mniej plików (raport.html zwykle wystarcza).")

    host = a.url.split("//")[-1].split("/")[0] if a.url else os.path.basename(a.report_dir.rstrip("/"))
    msg = EmailMessage()
    msg["Subject"] = f"Raport dostępności WCAG 2.2 {a.level} — {host}".replace("  ", " ")
    msg["From"] = formataddr((smtp.get("from_name") or "Skaner WCAG", smtp.get("from") or smtp["user"]))
    msg["To"] = ", ".join(formataddr((r.get("name") or "", r["email"])) for r in chosen)
    lines = ["Dzień dobry,", "",
             f"w załączniku raport z audytu dostępności strony {a.url or host} (WCAG 2.2{', poziom ' + a.level if a.level else ''})."]
    s = summary_from_report(a.report_dir) if a.report_dir else ""
    if s:
        lines += ["", s]
    lines += ["", "Załączniki:"] + [f"  • {os.path.basename(f)} ({os.path.getsize(f) / 1024:.0f} KB)" for f in a.files]
    lines += ["", "Raport HTML najlepiej otworzyć w przeglądarce — zrzuty ekranu są w środku pliku.",
              "Raport wygenerowany automatycznie; testy automatyczne nie zastępują pełnego audytu."]
    msg.set_content("\n".join(lines))
    for f in a.files:
        ctype, _ = mimetypes.guess_type(f)
        maintype, subtype = (ctype or "application/octet-stream").split("/", 1)
        with open(f, "rb") as fh:
            msg.add_attachment(fh.read(), maintype=maintype, subtype=subtype, filename=os.path.basename(f))

    security = (smtp.get("security") or ("ssl" if int(smtp["port"]) == 465 else "starttls")).lower()
    password = os.environ.get("WCAG_SMTP_PASSWORD")
    if password is None and security != "none-noauth":
        password = getpass.getpass(f"Hasło SMTP dla {smtp['user']} (niewidoczne): ")
        if not password:
            fail("Nie podano hasła — nie wysłano.")
    ctx = ssl.create_default_context()
    try:
        if security == "ssl":
            server = smtplib.SMTP_SSL(smtp["host"], int(smtp["port"]), context=ctx, timeout=60)
        else:
            server = smtplib.SMTP(smtp["host"], int(smtp["port"]), timeout=60)
            if security == "starttls":
                server.starttls(context=ctx)
        with server:
            if security != "none-noauth":
                server.login(smtp["user"], password)
            server.send_message(msg)
    except smtplib.SMTPAuthenticationError:
        fail("Serwer odrzucił login lub hasło. Gmail wymaga „hasła aplikacji” — zwykłe hasło konta nie zadziała.")
    except (smtplib.SMTPException, OSError) as e:
        fail(f"Nie udało się wysłać: {e}")
    print(f"✓ Wysłano do: {', '.join(r['email'] for r in chosen)} ({len(a.files)} {plural_att(len(a.files))}, {total:.1f} MB)")


if __name__ == "__main__":
    main()
