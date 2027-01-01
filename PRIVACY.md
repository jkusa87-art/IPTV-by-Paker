# Prywatność / Privacy — IPTV by Paker

**PL.** Program nie ma kont, reklam śledzących ani statystyk. Listy kanałów, dane logowania Xtream Codes, dane portalu Stalker (adres MAC, numer seryjny, Device ID), klucz OpenSubtitles, ulubione, nagrania, napisy, przewodnik TV i ustawienia są zapisane tylko na Twoim urządzeniu, bez dodatkowego szyfrowania. Dane logowania i dane portalu trafiają wyłącznie do Twojego dostawcy; jeśli jego adres zaczyna się od http://, bez szyfrowania. Wyjątkiem jest dodawanie listy telefonem na telewizorach Samsung i LG: dane idą wtedy z telefonu do telewizora zaszyfrowane przez serwery pośrednie (opis niżej). Poza paskiem Paker program łączy się z adresami, które sam podasz (lista, serwer, przewodnik TV), oraz z serwerami logo kanałów wskazanymi w tych listach. Pasek u dołu programu pobiera listę innych programów Paker ze strony pakersoft.com. Serwisy TV (np. Pilot WP, SWEET.TV) otwierają się na swoich stronach; obowiązują tam zasady tych serwisów, a program nie widzi loginów ani haseł. Na komputerze serwisy mają osobny profil przeglądarki Edge lub Chrome w folderze programu. Na okna zgód cookie program odpowiada tylko tak, jak wybierzesz (akceptuj, odrzucaj zbędne albo pytaj). Lista serwisów pobiera ich ikony z ich stron, a gdy to się nie uda, z usługi ikon Google. Po Twojej zgodzie program uzupełnia brakujący przewodnik z darmowych stron epg.ovh, iptv-epg.org i epgshare01.online: pobiera gotowe pliki dla kraju (widać z nich tylko kraj i Twój adres IP), a kanały dopasowuje na urządzeniu. Wyłączysz to w Ustawienia → Przewodnik TV. Program nie hostuje ani nie retransmituje kanałów.

Szukanie głosem (Android): mikrofon działa tylko po naciśnięciu jego ikony albo przycisku lupy na pilocie i do końca wypowiedzi. Mowę zamienia na tekst usługa rozpoznawania mowy w systemie (zwykle Google), więc wypowiedź może trafić na jej serwery. Program nie nagrywa dźwięku z mikrofonu.

**EN.** No accounts, tracking or analytics. Playlists, Xtream Codes login details, Stalker portal details (MAC address, serial number, device ID), the OpenSubtitles key, favourites, recordings, subtitles, the TV guide and settings are stored only on your device, without additional encryption. Login and portal details are sent only to your provider; if its address starts with http://, they are sent unencrypted. The one exception is adding a playlist with your phone on Samsung and LG TVs: the details then travel from the phone to the TV encrypted, through relay servers (see below). Apart from the Paker bar, the program connects to the addresses you enter (playlist, server, TV guide) and to the channel-logo servers those playlists point to. TV services (such as Pilot WP or SWEET.TV) open on their own websites under their own rules; the program never sees your logins or passwords. On a computer the services use a separate Edge or Chrome profile kept in the program’s folder. Cookie consent windows are answered only the way you choose (accept, decline optional or ask). The service list loads icons from those sites or, if that fails, from Google’s icon service. The bottom bar loads the list of other Paker programs from pakersoft.com. With your consent the program fills in a missing guide from the free sites epg.ovh, iptv-epg.org and epgshare01.online: it downloads ready-made country files (which reveal only the country and your IP address) and matches channels on your device. You can turn this off in Settings → TV guide. The program does not host or rebroadcast TV channels.

Voice search (Android) uses the microphone only after you press its icon or the search button on the remote, until you stop speaking. The system speech recognition service (usually Google) turns speech into text, so your words may be sent to its servers. The app does not record microphone audio.

## Dodawanie listy telefonem / Adding a playlist with your phone

**Android TV i Google TV.** Gdy na telewizorze otworzysz okno z kodem QR, program udostępnia w Twojej sieci domowej jedną stronę pod losowym adresem. Dane wpisane na telefonie trafiają z niego bezpośrednio do telewizora, bez naszych i obcych serwerów, nieszyfrowanym połączeniem HTTP wewnątrz tej sieci. Strona znika po zamknięciu okna, najpóźniej po 15 minutach.

**Android TV and Google TV.** When you open the QR code window on the TV, the program offers a single page at a random address in your home network. What you type on the phone goes directly to the TV, with no servers of ours or anyone else's, over an unencrypted HTTP connection inside that network. The page disappears when the window is closed, after 15 minutes at the latest.

W ten sam sposób możesz wysłać na telewizor plik z napisami i klucz OpenSubtitles.

You can send a subtitle file and the OpenSubtitles key to the TV in the same way.

**Samsung (Tizen) i LG (webOS).** Kod QR otwiera na telefonie stronę pakersoft.com/iptv-tv/telefon/. Wpisany adres listy albo dane logowania telefon szyfruje (NaCl secretbox), a telewizor odszyfrowuje. Klucz jest losowy, nowy przy każdym otwarciu okna i znajduje się tylko w kodzie QR; telefon nie wysyła go do żadnego serwera. Zaszyfrowane dane przechodzą przez publiczne serwery MQTT firm EMQX i HiveMQ. Widzą one adresy IP telefonu i telewizora, losową nazwę kanału oraz czas i wielkość wiadomości, ale nie adres listy, login ani hasło. Program nie zleca im zapisywania wiadomości. Telewizor łączy się z nimi tylko, gdy okno z kodem jest otwarte, najwyżej 15 minut. Stronę podaje GitHub Pages, które widzi adres IP telefonu. Nie musisz z tego korzystać: listę możesz wpisać pilotem.

**Samsung (Tizen) and LG (webOS).** The QR code opens pakersoft.com/iptv-tv/telefon/ on your phone. The phone encrypts the playlist address or login details you enter (NaCl secretbox) and the TV decrypts them. The key is random, new each time the window opens and present only in the QR code; the phone does not send it to any server. The encrypted data passes through public MQTT servers run by EMQX and HiveMQ. They see the IP addresses of the phone and the TV, a random channel name and the time and size of messages, but not the playlist address, user name or password. The program does not ask them to store messages. The TV connects to them only while the code window is open, for up to 15 minutes. The page is served by GitHub Pages, which sees the phone's IP address. This is optional: you can enter the playlist with the remote instead.

## Nagrania / Recordings

Nagrania kanałów powstają tylko na Twoje polecenie albo według planu, który sam ustawisz. Zapisują się na Twoim urządzeniu lub w wybranym folderze i nigdzie ich nie wysyłamy. Usuniesz je w zakładce „Nagrania”.

Channels are recorded only when you ask for it or by a schedule you set. Recordings are saved on your device or in the folder you choose, and we do not send them anywhere. You can delete them in the “Recordings” tab.

## Napisy z OpenSubtitles / Subtitles from OpenSubtitles

Program łączy się z opensubtitles.com tylko wtedy, gdy sam wybierzesz szukanie napisów. Wysyła tytuł, rok albo numer filmu w bazie TMDB, numer sezonu i odcinka, języki, wersję programu oraz Twój klucz. Serwis widzi też Twój adres IP i stosuje własne zasady prywatności. Napisy z pliku nie są nigdzie wysyłane.

The program connects to opensubtitles.com only when you choose to search for subtitles. It sends the title, year or TMDB number of the film, the season and episode number, the languages, the program version and your key. The service also sees your IP address and applies its own privacy rules. Subtitles from a file are not sent anywhere.

## Aktualizacje / Updates

Po uruchomieniu program pyta GitHuba o numer najnowszej wersji, a nową wersję pobiera z GitHuba dopiero po Twojej zgodzie. GitHub widzi przy tym Twój adres IP; danych z programu nie wysyłamy.

After it starts, the program asks GitHub for the latest version number, and downloads a new version from GitHub only if you agree. GitHub sees your IP address; no data from the program is sent.

## Kontakt / Contact

PakerSoft, pakersoft@gmail.com. Gdy do nas napiszesz, używamy Twojego adresu i treści wiadomości tylko do odpowiedzi i naprawy zgłoszonego problemu. Możesz poprosić o wgląd w te dane albo ich usunięcie.

PakerSoft, pakersoft@gmail.com. If you write to us, we use your address and message only to reply and to fix the reported problem. You can ask to see this data or have it deleted.

## Oglądanie na telewizorze Hisense / Watching on a Hisense TV

Funkcja w programie na komputer, domyślnie wyłączona. Po włączeniu program odpowiada na połączenia w sieci domowej, tylko z kodem dostępu, i pobiera dla telewizora listy oraz strumienie od Twojego dostawcy. Połączenie telewizora z komputerem nie jest szyfrowane, więc używaj go w zaufanej sieci. PakerSoft nie dostaje żadnych danych.

A desktop feature, off by default. When on, the program answers connections on your home network, only with the access code, and fetches playlists and streams from your provider for the TV. The link between the TV and the computer is not encrypted, so use it on a trusted network. PakerSoft receives no data.
