# Zgłoszenie N — Fleeting Flight na stwora pod Pacifism

PR #192, gałąź `arena/573549e6-mtg`; kontynuacja po zakończonym audycie PR #191. Oracle: licznik +1/+1, flying oraz prewencja obrażeń **bojowych celu** do końca tury. Eksport seeda 611316 zapisuje Fleeting Flight na Lurking Green Dragon (`permanent-28`) pod Pacifism, przy ataku Gurmag Drowner (`permanent-32`). Smok nie może blokować.

## Wynik diagnozy i ograniczenia

- Rekonstrukcja eksportu na historycznej talii Tarkir z `dd1f587` doprowadziła do tego ataku w turze 15, z Pacifism na smoku i Flight w ręce. Nie jest to ścisły replay: wykonuje zapisane nie-passowe komendy, ale automatycznie dobiera pominięte passy i momenty priorytetu. Dlatego nie dowodzi dokładnej przyczyny pierwotnie zapisanego wyboru smoka.
- Na tej rekonstrukcji bot **już przed poprawką** preferował Circle of the Land Druid (+51) zamiast smoka (−961); po poprawce smok miał −1081. Podobny test prawdziwego rzutu Pacifism i deklaracji ataku również przechodził przed poprawką. Nie przedstawiamy go jako RED odtwarzającego dokładnie pierwotną usterkę.
- Potwierdzono natomiast pokrewny błąd: premia `surpriseBlocker` dla triku z licznikiem/keywordem nie sprawdzała `cantBlock`/`detained`; dla zatrzymanego smoka lub własnego Pacifism dawała Flight +69 i skłaniała do rzutu. Poprawka korzysta z efektywnych flag widoku, także gdy czar odkręca stwora. Gałąź pump+bite nie została zmieniona.
- W rekonstrukcji ujawnił się dodatkowo rzeczywisty niespójny plan: bot rzucał Flight na druida, po czym nie blokował, bo model wymiany ignorował prewencję obrażeń bojowych na celu. Wycena bloku używa teraz wspólnego predykatu silnika `isDamagePrevented` na widoku, z uwzględnieniem konkretnego celu. To lokalny model przeżycia obrażeń, nie zmiana zasad silnika; uwzględnia też prewencję na atakującym przy wycenie odbicia obrażeń.

## Testy

- `test/zgloszenie-n-fleeting-flight-pacifism.test.js`: zakaz bloku z Pacifism, detain, własnej aury i odkręcania; legalny blok i aktualny uczestnik walki jako anty-over-fix; rzeczywisty Pacifism/atak; rzeczywisty Flight → blok → obrażenia (życie i chroniony bloker bez strat); inny chroniony cel nie chroni blokera.
- Mutacja usuwająca bramkę `cantBlock`/`detained` daje RED N/3, N/4, N/5 i N/8. Osobna mutacja ignorująca prewencję w modelu bloku daje RED N/9.
- Rekonstrukcja seeda po poprawce: Flight na druida, następnie blok druida przeciw Drowner. To nadal rekonstrukcja, nie pełny replay oryginalnych passów.
- Testy ukierunkowane: 52/52. Pełny `npm test` na końcowym kodzie: 10690/10690. Build: 79 modułów, 6055.3 kB. Kontrola CR: 564 unikalne numery w 6898 cytatach, OK.
- Wcześniejszy pełny przebieg był zakłócony edycją pliku źródłowego w trakcie wykonywania: 10679 pozytywnych i dwa błędy parsowania przy chwilowym odczycie pliku, nie jest to prawidłowy wynik końcowej wersji.
