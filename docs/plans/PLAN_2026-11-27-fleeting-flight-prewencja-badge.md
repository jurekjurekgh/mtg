# Zgłoszenie M — badge prewencji Fleeting Flight

Gałąź `arena/573549e6-mtg`, PR #192 (otwarty; audyt poprzedniego PR ukończony wcześniej). Oracle w katalogu: licznik +1/+1, flying do końca tury i zapobieganie wszystkim **bojowym** obrażeniom zadanym celowi w tej turze — nie wszystkim obrażeniom.

## Etapy
- [x] Rozpoznanie: `state.preventDamageThisTurn` i jego kopia w `playerView` zawierają filtr `objectId`/`combatOnly`, lecz `cardInfo` i nakładka nie pokazują go na celu. Wykorzystać istniejący silnikowy predykat dopasowania filtrów, bez specjalnego przypadku karty.
- [ ] Test RED pełnej ścieżki: faktyczny rzut i rozstrzygnięcie → widok obu graczy → `cardInfo` → nakładka; brak badge na innym obiekcie, rozróżnienie bojowych i wszystkich obrażeń, wygaśnięcie w cleanup i zmiana strefy. Zachować istniejące badge licznika i flying.
- [ ] Poprawka generyczna i weryfikacja GREEN; próba mutacyjna pinu, test żywego stołu (zbudowany artefakt), `npm test`, `npm run build`, kontrola CR. Jeden samodzielny commit kodu i wyników, bez scalania.

## Ryzyka
- UI nie może obiecywać prewencji obrażeń niebojowych; prewencję ograniczają także efekty „nie można zapobiegać” — etykieta opisuje trwający efekt, nie niezawodną gwarancję. Dane tylko z jawnego `playerView`, żadnych danych zakrytych.
- Prewencja filtrująca typy dotyczy dynamicznie spełniających filtr permanentów, nie tylko konkretnej karty; użyć tej samej semantyki co silnik i nie wprowadzać duplikatów dla nakładających się filtrów.
