# Zgłoszenie M — badge prewencji Fleeting Flight

Gałąź `arena/573549e6-mtg`, PR #192 (otwarty; audyt poprzedniego PR ukończony wcześniej). Oracle w katalogu: licznik +1/+1, flying do końca tury i zapobieganie wszystkim **bojowym** obrażeniom zadanym celowi w tej turze — nie wszystkim obrażeniom.

## Etapy
- [x] Rozpoznanie: `state.preventDamageThisTurn` i jego kopia w `playerView` zawierają filtr `objectId`/`combatOnly`, lecz `cardInfo` i nakładka nie pokazują go na celu. Wykorzystać istniejący silnikowy predykat dopasowania filtrów, bez specjalnego przypadku karty.
- [x] Test RED pełnej ścieżki: faktyczny rzut i rozstrzygnięcie → widok obu graczy → `cardInfo` → nakładka; brak badge na innym obiekcie, rozróżnienie bojowych i wszystkich obrażeń, wygaśnięcie w cleanup i zmiana strefy. Istniejące badge licznika i flying zachowane.
- [x] Poprawka generyczna i GREEN; mutacja usunięcia badge = RED. Żywy tester, celowana talia, seed 42: w transkrypcie Akrasan Squire z trzema badge'ami (licznik, latanie, prewencja bojowa), inny stwór bez prewencji; detektory 0. Tymczasową talię usunięto i zbudowano właściwy artefakt.
- [x] Bramy: `npm test` 10679/10679, `npm run build` 79 modułów / 6054,1 kB, `node tools/cr-numery.mjs` OK (564 numery / 6898 cytatów). Jeden samodzielny commit kodu i wyników, bez scalania.

## Ryzyka
- UI nie może obiecywać prewencji obrażeń niebojowych; prewencję ograniczają także efekty „nie można zapobiegać” — etykieta opisuje trwający efekt, nie niezawodną gwarancję. Dane tylko z jawnego `playerView`, żadnych danych zakrytych.
- Prewencja filtrująca typy dotyczy dynamicznie spełniających filtr permanentów, nie tylko konkretnej karty; użyć tej samej semantyki co silnik i nie wprowadzać duplikatów dla nakładających się filtrów.
