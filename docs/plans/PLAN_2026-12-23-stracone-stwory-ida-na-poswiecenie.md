# PLAN 2026-12-23 — stracone stwory idą na poświęcenie

## Decyzja właściciela (2026-12-23)

Na pytanie, czy Gorger Wurm ma zjadać też stwory już stracone (przejęte do końca
tury, unieruchomione wrogą aurą):

„Tak, zdecydowanie. Zdolności, które pozwalają na poświęcenie kreatury, takie jak
exploit powinny z definicji zjadać stwory stracone, przejęty, unieruchomione.”

Odczytanie: zasada dotyczy każdej ZDOLNOŚCI bota, która poświęca stwora, nie tylko
devour. Zakazy z L199 zostają: zdrowy stwór ani token nie idzie za karty z exploita.

## Pomiar przed zmianą (scena silnikowa, `randomness: 0`)

| Zdolność | Przejęty 5/5 | Pod Pacifism | Uwaga |
|---|---|---|---|
| Devour (Gorger Wurm) | zostaje | zostaje | nota −11 / −4 przeciw 40 za koniec |
| Exploit −3/−3 (Silumgar Butcher) | zostaje | zostaje | mimo zabójstwa 3/3 wroga |
| Glorifier of Suffering | zakaz | oddaje zdrowe 1/1 | aura bez pierwszeństwa |
| Champion (Changeling Berserker) | wygania własne 2/2 | wygania własne 2/2 | |
| Malevolent Noble, Kheru Dreadmaw, Skeletal Kathari | nie używa | nie używa | |
| Necrosavant | — | oddaje zdrowe 6/6 | wszystkie ofiary mają tę samą notę |

Drugie znalezisko: bot rzuca Wurma i Avena w pierwszej głównej, więc przejęty stwór
zostałby zjedzony, zanim zaatakuje.

## Zakres

- Jedna cena ofiary dla wszystkich zdolności (L41): stracony stwór nic nie kosztuje,
  oddanie przejętego jest zyskiem (nie wraca do wroga).
- Devour i exploit: decyzja oraz wycena rzutu z tego samego predykatu.
- Rzut i aktywacja, które zjadłyby przejętego stwora, czekają, aż ten zaatakuje.
- Audyt PR #204 (ADR 0020).
- Poza zakresem do odpowiedzi właściciela: CZARY z kosztem „poświęć stwora” (Village
  Rites, Bone Splinters). Obowiązuje na nie twarda zasada z 2026-10-12: tylko własne 1/1.

## Kroki

- [x] Audyt PR #204.
- [x] Testy RED, implementacja, mutacje; stare piny sprawdzone (L181).
- [x] `npm test`, `npm run build`, `npm run test:all`.
- [x] LESSONS (L199), PMSSB, historia, handoff.
