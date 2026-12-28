## IPTV by Paker 2.8.0

- Duże listy M3U (z filmami i serialami) wczytują się do 1 GB. Wcześniej program odrzucał listy większe niż 64 MB z komunikatem „Przekroczono limit rozmiaru danych”.
- Gdy serwer dostawcy jest chwilowo zajęty (np. błąd HTTP 503), program sam próbuje jeszcze dwa razy, a potem pokazuje zrozumiały komunikat.
- Jeśli nowej listy z adresem get.php nie da się pobrać, program spróbuje wczytać ją przez Xtream Codes.

- Large M3U playlists (with films and series) now load up to 1 GB. Previously, playlists over 64 MB were rejected with “Data size limit exceeded”.
- When the provider's server is temporarily busy (for example HTTP 503), the program tries two more times and then shows a clear message.
- If a new playlist with a get.php address cannot be downloaded, the program tries to load it through Xtream Codes.
