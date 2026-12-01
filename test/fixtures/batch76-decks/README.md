# Historyczna talia dla odtwarzalnych scen testowych

`dominaria-brg.txt` to dosłowna kopia `decks/dominaria-brg.txt` z commitu
`998f2fb` (przed ponownym podziałem Dominarii przy dodaniu Keldon Halberdier).
Część wcześniejszych testów korzysta z niej jako fixture seeda; nie jest to
bieżąca talia użytkownika ani próbka benchmarku. Bieżące, wygenerowane talie
`dominaria-ub` i `dominaria-wrg` nadal są sprawdzane przez strażniki katalogu,
generatora, testera i benchmarku. Zmiana fixture byłaby zmianą scenariuszy,
a nie zwykłą synchronizacją ścieżki.
