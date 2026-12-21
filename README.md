# IPTV by Paker

**Telewizja internetowa z przewodnikiem TV** — darmowy odtwarzacz IPTV z rodziny programów Paker dla **Android TV, Androida, Windows, Linuxa i macOS**. Bez konta i bez opłat. [English](README.en.md)

Program nie hostuje ani nie retransmituje kanałów. **Paker Free TV** to katalog oficjalnych bezpłatnych transmisji (kraje, języki, kategorie, wyszukiwanie i ulubione); otwiera odtwarzacz nadawcy. Własne listy M3U/Xtream pozostają niezależne. Dostępność i logowanie zależą od nadawcy.

## Co potrafi

- **Listy kanałów**: adres M3U/M3U8, plik M3U, **Xtream Codes** (serwer, użytkownik, hasło; format TS lub HLS). Kilka list naraz, włączanie/wyłączanie, kolejność, aktualizacja przy starcie.
- **TV na żywo** jak w telewizorze: menu po lewej, grupy kanałów, **podgląd wideo** z opisem programu, **przewodnik TV (EPG)** z osią czasu i linią „teraz”.
- **Przewodnik TV z XMLTV** (także `.xml.gz`) – adres z listy (`url-tvg`) albo własny; dopasowanie po `tvg-id` i nazwie kanału.
- **Archiwum (catch-up)**: wybierz miniony program w przewodniku (Xtream Codes, `catchup`/`catchup-source` z list M3U).
- **Pełny ekran** z paskiem informacji, przełączanie Góra/Dół i Kanał+/−, lista kanałów pod OK, numery kanałów z pilota.
- **Ulubione** („Moja lista”), **Ostatnio oglądane**, **wyszukiwanie** kanałów i programów.
- **Kontrola rodzicielska**: PIN, blokada grup, PIN dla ustawień, list i przewodnika.
- Ustawienia wzorowane na TiviMate: bufor, dekoder sprzętowy/programowy, **AFR**, przekazywanie dźwięku, odtwarzanie tunelowane, proporcje obrazu, zewnętrzny odtwarzacz, User-Agent, UDP proxy, kopia danych do pliku.
- Standard Paker: 14 języków, motyw jak w systemie / jasny / ciemny, animowana ikona, pasek programów Paker na dole.

Filmy i seriale (z list Xtream Codes i M3U): kategorie, plakaty, sortowanie, wyszukiwanie, sezony i odcinki, blokada kategorii PIN-em.

Nowe w wersji 2.1:

- **Dźwięk i napisy**: wybór ścieżki dźwięku (np. lektor albo oryginał) i napisów podczas oglądania – przycisk na pełnym ekranie albo przytrzymanie OK na pilocie.
- **Kontynuuj oglądanie**: filmy i odcinki zapamiętują miejsce, w którym przerwano; przy ponownym włączeniu „Wznów od…” albo „Od początku”. Osobna kategoria i pasek postępu na plakacie.
- **Pasek przewijania** w filmach i archiwum: przeciągnij albo dotknij w dowolnym miejscu, przyciski −10 s, pauza, +10 s.
- Pasek w prawym górnym rogu zgodny ze standardem Paker (motyw, flaga języka) i pasek programów Paker także na telefonie w poziomie.

Nagrywanie i przypomnienia pojawią się w kolejnej wersji.

## Pobieranie

Najnowsza wersja: **[Releases](https://github.com/jkusa87-art/IPTV-by-Paker/releases/latest)**

| System | Plik |
|---|---|
| Windows 10/11 (64-bit) | `IPTV-Windows.exe` |
| Android / Android TV | `IPTV-Android.apk` |
| Linux | `IPTV-Linux.AppImage` |
| macOS | `IPTV-macOS-AppleSilicon.dmg`, `IPTV-macOS-Intel.dmg` |

Program jest też dostępny w **Menedżerze Paker**.

## Prywatność i limity

Nowe adresy Xtream bez schematu domyślnie używają HTTPS. Wcześniejsze listy
bez schematu zachowują HTTP (dla zgodności); są oznaczone w ustawieniach.
Nowy lub edytowany adres HTTP wymaga świadomego zaznaczenia zgody. Uwaga:
listy M3U mogą wskazywać strumienie HTTP niezależnie od adresu samej listy.

Komunikaty diagnostyczne nie wypisują pełnych adresów i ścieżek z hasłami.
Kopie JSON nadal zawierają dane logowania i adresy, podobnie jak zapis
ustawień na urządzeniu — przechowuj je prywatnie. Bezpieczny magazyn systemowy
i dalsze ograniczenie CORS/redirectów w aplikacjach natywnych pozostają do wdrożenia.

Pobieranie list M3U/JSON jest ograniczone do 64 MiB, źródeł XMLTV do 128 MiB
(licząc zarówno dane odbierane, jak i rozpakowane), pojedynczy rekord XMLTV
do 2 MiB i łącznie do 500 tys. programów na aktualizację. Przekroczenie limitu
odrzuca niekompletne źródło EPG; część poprawnie wczytanych źródeł może zostać
zachowana. Testy: `node tests/test.js` i `node tests/privacy-limits.test.js`.

## Sterowanie pilotem

- **OK** – odtwórz w podglądzie, drugie OK – pełny ekran; na pełnym ekranie OK pokazuje listę kanałów.
- **Przytrzymaj OK** (lub Menu) – menu kanału/grupy: ulubione, blokada, ukrycie.
- **Prawo** w przewodniku – przejście po programach; OK na minionym programie – archiwum.
- **Wstecz** – wyjście z pełnego ekranu, potem do menu po lewej.

## Budowanie

Wspólny interfejs jest w `shared/`. `./sync.sh` kopiuje go do `desktop/app` (Electron) i `android/app/src/main/assets` (WebView + ExoPlayer). Wydania buduje GitHub Actions po wypchnięciu tagu `v*`.

Licencja: GNU GPL v3. Autor: pakersoft.com.
