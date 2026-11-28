# Zgłoszenie O — Myr Scrapling poświęca jedyny cel własnej zdolności

PR #192, gałąź `arena/573549e6-mtg`. Oracle: „Sacrifice this creature: Put a +1/+1 counter on target creature.”

## Diagnoza i poprawka

- [x] Odtworzono na prawdziwym silniku: po rzucie i rozstrzygnięciu Myra bot wybierał aktywację z samym Myrem jako celem, z wynikiem +10. Wybór celu przed zapłatą kosztu jest legalny, ale po poświęceniu obiekt zmienia strefę i przy rozstrzyganiu nie ma już legalnego celu; sama zdolność wygasa. Nie zmieniono legalności ani obsługi gracza przez silnik.
- [x] Wycena bota odrzuca zdolność, gdy WSZYSTKIE wybrane cele są poświęcane jako koszt (źródło, wskazany stwór, ląd, zestaw stworów lub zaczarowany gospodarz). Gdy pozostaje inny cel, ta bramka nie odrzuca całej zdolności. Testy O/12–O/13 używają jawnie syntetycznego widoku dla kosztu innego stwora i wielu celów; nie udają pełnego replayu takich ofert silnika. Częściowe wyceny poszczególnych utraconych celów w wariancie wielocelowym nie były w tym zadaniu przebudowywane. Decyzja jest zachowawcza: same wyzwalacze poświęcenia nie są tu osobno wyceniane, więc bramka może nie wykorzystać takiej synergii.
- [x] Dla zdolności kosztującej poświęcenie stwora i składającej się tylko z dodatnich liczników statystyk bot czeka z oddaniem zdrowego ciała, chyba że licznik rzeczywiście ratuje własny cel lub daje wygraną w bieżącym ataku/turze. Zastosowano istniejące generyczne modele zagrożenia i licznika, bez warunku po nazwie karty. Inne efekty zdolności zachowują dotychczasową wycenę.
- [x] Rozszerzono sprawdzenie ratunku o atakującego, a przy ocenie zagrożenia/ratunku uwzględniono prewencję obrażeń, niektóre tarcze, indestructible i moment przed obrażeniami. Przy ratowaniu wyraźnie cenniejszego stwora bez kosztu many aktywacja przebija `resolve_combat`; dzięki temu bot nie przechodzi do obrażeń zamiast ratować atakującego.
- [x] Zabezpieczono śmiertelny dla gracza przypadek, w którym poświęcenie jedynego blokera otwiera całe obrażenia atakującego z trample. Zabezpieczenie jest celowo ograniczone do jednego blokera i oczywistego lethala od tego atakującego, a nie pełną prognozą wszystkich ataków.

## Testy i wynik

- Rzeczywiste sekwencje: Myr blokuje i poświęca się przed obrażeniami, blok nadal chroni przed atakiem bez trample; odpowiedź na śmiertelny Shock wymierzony w Myra; licznik ratuje innego stwora przed Shockiem; ratunek zarówno blokera, jak i atakującego przed obrażeniami walki.
- Anty-regresje: brak natychmiastowego poświęcenia zdrowego Myra, legalna akcja człowieka, zachowanie liczników na innym celu, lethal dla przeciwnika, nieletalne obrażenia, prewencja na źródle/celu, lethal trample oraz skazany Myr bez innego celu.
- Mutacje usunięcia bramki ginących celów dają RED O/12 i O/13; dodatkowo realistyczny O/15 pokazuje wynik +26 dla własnego celu i błędny wybór, gdy bramka jest usunięta. Mutacja odroczenia daje RED O/3, O/7–O/9 i O/11; mutacja ochrony przed lethal trample daje RED O/10.
- W pierwszym pełnym przebiegu 10707/10708: bramka utraconych celów nadpisywała wcześniejszą ostrzejszą wycenę (PMSSB-59/A). Poprawiono ją na górny limit końcowego wyniku, zachowujący niższe kary; test PMSSB-59 i mutacje są ponownie zielone/RED odpowiednio.
- Pakiet ukierunkowany 181/181; pełny `npm test` na końcowym kodzie 10708/10708; build 79 modułów / 6062.3 kB; CR 564 unikalne numery / 6902 cytaty, OK.
