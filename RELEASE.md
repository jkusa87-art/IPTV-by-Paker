## IPTV by Paker 2.6.3

Logo kanałów
- wracają logo, których serwer nie chciał wydać programowi: wtedy wczytuje je samo okno, jak zwykła przeglądarka
- gdy logo z listy nie działa albo go nie ma, program bierze je z tego samego kanału w innej jakości lub z przewodnika TV
- nieudane logo jest sprawdzane ponownie, zamiast znikać do końca oglądania

Przewodnik TV
- kanał, dla którego dostawca ma tylko część dnia, jest uzupełniany z darmowych przewodników
- wpisy „Brak informacji” od dostawcy nie liczą się już jako program
- duży przewodnik dostawcy nie zabiera miejsca na uzupełnianie braków

Szybkość na telewizorze
- krótsze oczekiwanie na pierwszy obraz po zmianie kanału
- szybsze otwieranie: program nie wczytuje już odtwarzaczy, których Android nie używa

Uzupełnianie włącza się w Ustawienia → Przewodnik TV → „Uzupełniaj brakujący przewodnik”.

English: channel logos are back and have fallbacks, partly missing guides are completed from free sources, channels start faster and the app opens faster on Android TV.

### Bramka przyszłego wydania / Next release gate

Wszystkie pakiety platformowe muszą pochodzić z jednej udanej kompilacji, w tym oba pakiety macOS. Weryfikacja ciągłości podpisu Androida i rosnącego versionCode pozostaje obowiązkowa.

English: all platform artifacts must come from the same successful run, with Android signature and increasing versionCode checks preserved.
