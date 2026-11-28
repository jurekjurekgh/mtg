# Zgłoszenie N — Fleeting Flight na stwora pod Pacifism

PR #192, gałąź `arena/573549e6-mtg`; kontynuacja po zakończonym audycie PR #191. Oracle: licznik +1/+1, flying oraz prewencja obrażeń bojowych celu do końca tury. Log wskazuje na rzut podczas ataku Gurmag Drowner na Lurking Green Dragon zaczarowanego Pacifism, który nie może blokować.

- [ ] Odtworzyć sytuację na prawdziwym silniku i znaleźć dokładne źródło zawyżonej wyceny; porównać widok i możliwe legalne akcje.
- [ ] Wprowadzić RED testy: scena z logu oraz warianty zakazu blokowania, legalnego bloku i realnego walczącego stwora; sprawdzić bliźniacze bramki w innych efektach, bez nadmiernego ograniczenia rzutów.
- [ ] Naprawić generyczną przyczynę w heurystyce na podstawie widoku i deskryptorów (bez wyjątków od nazwy karty); uruchomić testy i mutację L13.
- [ ] Zielone `npm test`, `npm run build`, kontrola CR; opisać wynik i ograniczenia, osobny commit, push do PR #192 bez scalania.

Ryzyka: rozróżnić czas deklaracji blokujących i rzeczywistą zdolność bloku (ograniczenia, ewentualne odkręcanie/latanie), nie zgubić korzystnych tricków i nie ignorować wartości trwałego licznika czy innego efektu czaru.
