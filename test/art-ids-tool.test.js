import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { artIdsBySetFromRows, artIdsFromRows, parseCSV, pickArtId, withArtId } from '../tools/fetch-art-ids.mjs';
import { createCardRegistry } from '../src/cards/card-data.js';

/**
 * Narzędzie uzupełniające `artId` (numer ilustracji z arkusza kolekcji).
 * Testujemy czyste funkcje — bez sieci i bez adresu arkusza, którego
 * w repozytorium nie ma i nie może być (SECURITY.md §Sekrety).
 */

const CSV = [
  'Ilustracja,Nazwa,Set,Plan',
  '412FOT.png,Highland Game,KTK,Tarkir',
  '"77.png","Zoraline, Cosmos Caller",BLB,Bloomburrow',
  'brak-numeru.png,Karta bez numeru,X,Y',
  '9KRA.png,Segmented Krotiq,DTK,Tarkir',
].join('\r\n');

test('parser CSV radzi sobie z cudzysłowami i CRLF (jak w legacy)', () => {
  const rows = parseCSV(CSV);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[0], ['Ilustracja', 'Nazwa', 'Set', 'Plan']);
  assert.equal(rows[2][1], 'Zoraline, Cosmos Caller', 'przecinek w cudzysłowie nie dzieli pola');
});

test('artId czytany jest z prefiksu nazwy pliku ilustracji', () => {
  const ids = artIdsFromRows(parseCSV(CSV));
  assert.equal(ids.get('highland game'), 412);
  assert.equal(ids.get('zoraline, cosmos caller'), 77);
  assert.equal(ids.get('segmented krotiq'), 9, 'wariant KRA ma ten sam numer bazowy');
  assert.equal(ids.has('karta bez numeru'), false, 'wiersz bez numeru jest pomijany');
});

test('brak wymaganych kolumn to czytelny błąd, nie cicha pustka', () => {
  assert.throws(() => artIdsFromRows(parseCSV('A,B\n1,2')), /Ilustracja/);
});

test('wstawianie artId do definicji jest punktowe i idempotentne', () => {
  const source = fs.readFileSync('src/cards/card-data.js', 'utf8');
  const first = withArtId(source, 'highland-game', 412);
  assert.ok(first.changed);
  assert.match(first.source, /id: 'highland-game'[\s\S]*?artId: 412,[\s\S]*?support:/);
  // Inne karty pozostają nietknięte — każda realna karta ma teraz własne artId.
  assert.equal((first.source.match(/artId:/g) || []).length, (source.match(/artId:/g) || []).length);
  assert.match(first.source, /id: 'kappa-tech-wrecker'[\s\S]*?artId: 278,/);

  const second = withArtId(first.source, 'highland-game', 412);
  assert.equal(second.changed, false, 'ponowne uruchomienie nie duplikuje pola');
  assert.equal(second.source, first.source);

  const updated = withArtId(first.source, 'highland-game', 999);
  assert.ok(updated.changed);
  assert.match(updated.source, /artId: 999/);

  const unknown = withArtId(source, 'nie-ma-takiej-karty', 1);
  assert.equal(unknown.changed, false);
});

test('narzędzie nie zawiera adresu arkusza ani innych sekretów', () => {
  const tool = fs.readFileSync('tools/fetch-art-ids.mjs', 'utf8');
  assert.equal(/docs\.google\.com/.test(tool), false, 'adres arkusza nie może trafić do repozytorium');
  assert.match(tool, /MTG_COLLECTION_CSV_URL/);
});

test('lokalny słownik zawiera wszystkie karty z ID setu, bez ucieczek i z dubletami setów', () => {
  const rows = parseCSV(fs.readFileSync('tools/collection-art-ids.csv', 'utf8'));
  const data = rows.slice(1);
  // M197/K2: 566 -> 556. Plik miał 10 wierszy zdublowanych BEZ kolumny Plan
  // (pełne wpisy tych kart są wyżej) — usunięte, bo przy czytaniu ostatniej
  // kolumny udawały plany o nazwach kart (zgłoszenie właściciela 2026-08-23).
  // Batch 49 (lista właściciela): +10 pozycji 557–566 → 566.
  // Batch 50 (lista właściciela): +5 pozycji 567–571 → 571.
  // Batch 51 (lista właściciela): +8 pozycji 572–579 → 579.
  // Batch 52 (lista właściciela): +9 pozycji 580–588 → 588.
  // Batch 53 (lista właściciela), transza 6: +1 pozycja 592 → 596.
  // Batch 53, domknięcie: +2 pozycje 589 i 593 → 598.
  // Batch 55 (zlecenie właściciela 2026-09-14): −65 wierszy FUS (właściciel
  // usunął te karty z kolekcji, a numery 1–22 zwolniły się pod nowe wpisy),
  // +10 pozycji batcha 55 (23, 609–617) → 553.
  // Batch 57 (zlecenie właściciela 2026-09-19, karty 64–125): +10 pozycji
  // (64, 66, 70, 77, 80, 82, 85, 88, 90, 125) → 573. Wpis 85APC to druk
  // właściciela Phyrexian Ragera; wiersz 75DMU zostaje jako inny druk kolekcji.
  // 2026-09-23: usunięte 71 wierszy kodu STO (karty spoza kolekcji MTG —
  // decyzja właściciela: STO nie istnieje ani w katalogu, ani w danych).
  // 502 = 573 − 71 (FUS usunięte 2026-09-14, batch 56 +10, batch 57 +10).
  // Batch 59 (G1.5–G1.6): +11 pozycji (126–142 — dokładnie luki w arkuszu
  // właściciela) → 513.
  // Batch 60 (2026-09-27): +6 pozycji (144 EMN, 147 CMR, 149 M20, 154 SOM,
  // 155 WAR, 156 RNA) → 519; +152 DMU → 520; +151 DTK → 521; +145 SOM → 522;
  // +148 EOE (Xu-Ifit) → 523.
  // Batch 61 (2026-09-29): +10 pozycji (157 ORI, 158 OGW, 160 M11, 161 KTK,
  // 162 DMR, 164 VOW, 165 M20, 167 ISD, 170 MKM, 174 RTR) → 533.
  // Batch 62 (transza T1: 194 GPT, 196 THS, 205 DTK, 208 RIX): +4 → 537.
  // Batch 62 (transza T3: 198 SOS): +1 → 538.
  // Batch 62 (transza T4: 203 2XM): +1 → 539.
  // Batch 62 (transza T5: 176 FIN): +1 → 540.
  // Batch 62 (transza T6: 210 2X2): +1 → 541.
  // Batch 62 (transza T2: 178 EOE, 192 OGW): +2 → 543.
  // Batch 63 (T1: 255 APC; T2: 239 SOS, 241 SPM, 244 BFZ, 250 MRD; T3: 247 ORI): +6 → 549.
  // Dokończenie Batch 63: 212, 254, 259, 260 → 553 wiersze.
  // Batch 64 (2026-10-08): +10 pozycji (261, 263, 266, 269, 280, 323, 324,
  // 325, 327, 328) → 563 wiersze; Batch 65 (+329, +332, +333, +334, +336, +338, +340, +341, +348, +350) → 573.
  // Batch 66 (2026-10-13): +10 pozycji (351, 353, 356, 357, 359, 361,
  // 363, 364, 365, 368) → 583; Batch 67 fala A (371, 380, 394, 397, 398) → 588;
  // fala B (369 Improbable Alliance) → 589.
  // Batch 68 (400–411) → 603; Batch 69 (412–425, 10 pozycji) → 613.
  // Batch 70 (2026-10-27, kolekcja 426–624, 10 pozycji) → 623.
  // Batch 71 (2026-11-01, kolekcja 625–634, 10 pozycji) → 633.
  // Batch 72 (2026-11-06, kolekcja 635–644, 10 pozycji) → 643.
  // Batch 73 (2026-11-11, kolekcja 645–655, 11 pozycji) → 654.
  // Batch 74 (2026-11-16, kolekcja 656–665, 10 pozycji) → 664.
  // Batch 75 (2026-11-27, kolekcja 666–675, 10 pozycji) → 674.
  // Batch 76 → 684. Batch 77 E1 (690/691/692) → 687; E2 (686/693/696) → 690; E3 (694) → 691; E4 (695) → 692; E5 (689) → 693; E6 (687/688 MDFC) → 695.
  assert.equal(data.length, 705, 'lista kolekcji: batch 78 E0, dziesięć nowych pozycji');
  for (const [art, name] of data) {
    assert.match(art, /^\d+[A-Za-z0-9_]*$/, `ID ilustracji bez znaków specjalnych: ${art}`);
    assert.ok(name.trim(), `nazwa nie może być pusta (ID ${art})`);
  }
  // Duplikaty nazw z różnych setów zostają w słowniku (każdy druk ma numer).
  const byName = artIdsBySetFromRows(rows);
  const curate = byName.get('curate');
  assert.deepEqual(curate.map((e) => [e.artId, e.set]), [[65, 'STX'], [302, 'BRO']]);
  const negate = byName.get('negate');
  assert.deepEqual(negate.map((e) => [e.artId, e.set]), [[76, 'M15'], [461, 'M20']]);
});

test('dopasowanie rozstrzyga duplikaty po secie karty, inaczej pierwszym wpisem', () => {
  const byName = artIdsBySetFromRows(parseCSV('Ilustracja,Nazwa\n76M15,Negate\n461M20,Negate\n'));
  const entries = byName.get('negate');
  assert.equal(pickArtId(entries, 'M15'), 76);
  assert.equal(pickArtId(entries, 'M20'), 461);
  assert.equal(pickArtId(entries, 'XYZ'), 76, 'nieznany set → pierwszy wpis');
  assert.equal(pickArtId(entries, 'm20'), 461, 'set bez rozróżniania wielkości');
  assert.equal(pickArtId([], 'M20'), undefined);
  assert.equal(pickArtId(undefined, 'M20'), undefined);
  // Set z ucieczką podkreślnika: „_2XM" w arkuszu = kod „2XM".
  const u = artIdsBySetFromRows(parseCSV('Ilustracja,Nazwa\n5_2XM,Test Card\n'));
  assert.deepEqual(u.get('test card'), [{ artId: 5, set: '2XM' }]);
});

/** Kody, które NIE są setami Magic: STO = karty-inspiracje z arkusza
 * właściciela („Stories"), FUS = wpisy usunięte 2026-09-14, LOR = wirtualne
 * karty Lore z zamrożonego widoku legacy. Decyzja właściciela 2026-09-23:
 * katalog i DANE kolekcji nie zawierają żadnego z nich. Guard jest listą
 * nazwaną z uzasadnieniem (nie regexem „dziwnych liter"), żeby kolejny taki
 * kod nie wrócił cicho do słownika. */
const KODY_SPOZA_KOLEKCJI = ['STO', 'FUS', 'LOR'];

test('słownik kolekcji nie zawiera kodów spoza MTG (STO/FUS/LOR)', () => {
  const wiersze = parseCSV(fs.readFileSync('tools/collection-art-ids.csv', 'utf8'));
  const znalezione = wiersze
    .map((row) => String(row[0] ?? '').trim())
    .filter((art) => KODY_SPOZA_KOLEKCJI.some((kod) => new RegExp(`^\\d+${kod}$`).test(art)));
  assert.deepEqual(znalezione, [],
    `arkusz kolekcji zawiera kody spoza MTG: ${znalezione.join(', ')}`);
});

test('lokalny słownik (tools/collection-art-ids.csv) pokrywa karty z artId', () => {
  const dict = artIdsFromRows(parseCSV(fs.readFileSync('tools/collection-art-ids.csv', 'utf8')));
  // Pełna lista kolekcji z arkusza: 510 unikalnych nazw wśród 513 wierszy
  // (duplikaty nazw to RÓŻNE druki — np. Curate 65STX/302BRO, Phyrexian
  // Rager 75DMU/85APC, Negate 76M15/… — pierwsze wystąpienie wygrywa).
  // 2026-09-23: usunięte 71 wierszy STO (kody spoza kolekcji MTG) — liczba
  // zeszła z 570 nazw do 499; pin trzyma liczbę, żeby cięcie/wzrost był widoczny.
  // Batch 59 (G1.5–G1.6): +11 wierszy (126 MID przód + 127 MID tył, 129 DMU,
  // 130 THB, 131 ISD, 134 ALA, 135 BOK, 138 MID, 139 TMT, 141 RIX, 142 ALA)
  // wypełniło dokładnie luki 126–142 w arkuszu → 499 → 510 nazw.
  // Batch 60 (2026-09-27): +6 wierszy (144 EMN, 147 CMR, 149 M20, 154 SOM,
  // 155 WAR, 156 RNA) → 510 → 516 nazw; +152 DMU → 517; +151 DTK → 518; +145 SOM → 519;
  // +148 EOE (Xu-Ifit) → 520.
  // Batch 61 (2026-09-29): +10 nazw (każda karta batcha ma w kolekcji jeden
  // druk, więc nazwy nie dublują się) → 530.
  // Batch 62 (transza T1: 194 GPT, 196 THS, 205 DTK, 208 RIX): +4 nazw → 534.
  // Batch 62 (transza T3: 198 SOS): +1 nazw → 535.
  // Batch 62 (transza T4: 203 2XM): +1 nazw → 536.
  // Batch 62 (transza T5: 176 FIN): +1 nazw → 537.
  // Batch 62 (transza T6: 210 2X2): +1 nazw → 538.
  // Batch 62 (transza T2: 178 EOE, 192 OGW): +2 nazw → 540.
  // Batch 63 (transze T1–T3): +6 unikalnych nazw → 546.
  // Dokończenie Batch 63: +4 nazwy → 550; druki liczone osobno niżej.
  // Batch 64 (2026-10-08): +10 nazw (każda karta ma w kolekcji jeden druk) → 560;
  // Batch 65 (2026-10-10): +10 → 570.
  // Batch 66 (2026-10-13): +10 nowych nazw → 580.
  // Batch 67 fala A (2026-10-14): +5 nazw → 585; fala B (369) → 586.
  // Batch 69: +10 nazw (412OGW…425MH2) → 610.
  // Batch 70: +10 nowych nazw (426DSK…624WAR) → 620.
  // Batch 71: +10 nazw (625EXO…634DSK) → 630.
  // Batch 73: +11 nazw (645–655) → 651.
  // Batch 74: +10 nazw (656–665) → 661.
  // Batch 75: +10 nazw (666–675) → 671.
  // Batch 76 → 681. Batch 77 E1: +2 nazwy (Bone Splinters BFZ to drugi druk znanej nazwy) → 683; E2: +3 → 686; E3: +1 → 687; E4: +1 → 688; E5: +1 → 689; E6: +2 (obie twarze MDFC) → 691.
  assert.equal(dict.size, 701, 'słownik kolekcji: batch 78 E0, dziesięć nowych nazw');

  // Każda karta z artId w katalogu ma zgodny wpis w słowniku — gdy nowy batch
  // doda kartę bez odświeżenia słownika, ten test od razu to wskaże.
  const registry = createCardRegistry();
  const withArt = registry.all().filter((card) => card.artId != null);
  // M197/K4: ten strażnik sprawdzał WYŁĄCZNIE karty, które już mają artId
  // (`filter(card.artId != null)`), więc 21 kart z pustym numerem było dla
  // niego niewidzialnych — mimo że słownik znał ich numery (pułapka L23).
  // Brak numeru pilnuje teraz test/m197-plany-kolekcji.test.js; tutaj zostaje
  // sama liczba, już bez kart-widm.
  // Batch 51: +8 kart (572–579) → 436.
  // Batch 52: +9 kart (580–588) → 445.
  // Batch 53, transza 6: +1 karta (592) → 453.
  // Batch 53, domknięcie: +2 karty (589, 593) → 455.
  // Batch 55 (B0b, dane wszystkich 10 kart od razu): +10 → 465.
  // Batch 55 (etapy B1–B6, karty dostają `supported`): 465 → 475.
  // Batch 57 (B0b, dane wszystkich 10 kart od razu): +10 NOWYCH numerów —
  // 9 nowych kart i 10. pozycja to DRUGI druk Phyrexian Ragera (APC/85;
  // pierwszy druk DMU/75 zostaje jako osobny wpis, wzorzec Curate): 485 → 495.
  // Batch 58 (etapy B1–B7, karty po jednej): katalog rośnie 543 → 550, a wpisy
  // z artId 495 → 502 (wiersze arkusza dla tych kart JUŻ były w słowniku).
  // Batch 59 (G1.1–G1.7): +7 kart z artId → 509. Do końca batcha dojdą jeszcze
  // 135 BOK i para 126 MID/127 MID (przód + tył) → 513.
  // Batch 59 (G1.8–G1.9): Memory's Journey (131 ISD) + Kumano's Blessing
  // (135 BOK) → 511.
  // Batch 59 (G1.10): para 126 MID (przód) + 127 MID (tył) → 513 (każda twarz
  // karty dwustronnej ma w arkuszu własny numer ilustracji).
  // Batch 60 (2026-09-27): +6 kart z artId (144, 147, 149, 154, 155, 156) → 519;
  // +152 DMU → 520; +151 DTK → 521; +145 SOM → 522; +148 EOE (Xu-Ifit) → 523.
  // Batch 61 (2026-09-29, transza 1): +4 karty z artId (160 M11, 161 KTK,
  // 165 M20, 167 ISD) → 527; transza 2: +174 RTR (Izzet Charm) → 528,
  // +162 DMR (Griffin Guide) → 529, +157 ORI (Infectious Bloodlust) → 530;
  // transza 3: +158 OGW (Kozilek's Shrieker) → 531; transza 4: +164 VOW
  // (Gryffwing Cavalry) → 532; transza 5: +170 MKM (Riftburst Hellion) → 533
  // (komplet 10 kart batcha 61). Tokeny nie liczą się do pinu — token_griffin
  // nie ma artId (wyjątek ADR 0029).
  // Batch 62 (transza T1: 194 GPT, 196 THS, 205 DTK, 208 RIX): +4 → 537.
  // Batch 62 (transza T3: 198 SOS): +1 → 538.
  // Batch 62 (transza T4: 203 2XM): +1 → 539.
  // Batch 62 (transza T5: 176 FIN): +1 → 540.
  // Batch 62 (transza T6: 210 2X2): +1 → 541.
  // Batch 62 (transza T2: 178 EOE, 192 OGW): +2 → 543.
  // Batch 63 (transze T1–T3): +6 kart z artId → 549.
  // Batch 64 +10 → 563; Batch 65 +10 → 573; Batch 66 +10 → 583;
  // Batch 67 fala A +5 (371, 380, 394, 397, 398) → 588; fala B +1 (369) → 589.
  // Batch 69 (412–425): +10 → 613.
  // Batch 70 (426–624): +10 → 623; Batch 71 (625–634): +10 → 633.
  // Batch 74 (Etap 3, 656–665): +10 kart z artId → 664.
  // Batch 77 E1: +3 karty z artId (690/691/692) → 687; E2: +3 → 690; E3: +1 (694) → 691; E4: +1 (695) → 692; E5: +1 (689) → 693; E6: +2 (front 687 + tył 688 MDFC) → 695.
  // Batch 78 E1: +4 → 699; E2: +3 → 702; E3: +1 → 703; E4: +1 (698) → 704; E5: +1 (697) → 705.
  assert.equal(withArt.length, 705, 'wszystkie realne karty i tyły DFC mają artId (Batch 78 E5)');
  const byName = artIdsBySetFromRows(parseCSV(fs.readFileSync('tools/collection-art-ids.csv', 'utf8')));
  for (const card of withArt) {
    const entries = byName.get(card.name.toLowerCase()) ?? [];
    // Nazwy występujące w słowniku RAZ: pierwszy wpis musi się zgadzać.
    // Duplikaty (np. Curate 65STX/302BRO) rozstrzyga wyłącznie set-aware
    // pickArtId (ILUSTRACJE_KART.md) — pierwszy wpis należy do innego druku.
    if (entries.length === 1) {
      assert.equal(dict.get(card.name.toLowerCase()), card.artId, `słownik (pierwszy wpis) dla: ${card.name}`);
    }
    // Ścieżka set-aware daje ten sam numer dla realnych kart.
    assert.equal(pickArtId(entries, card.set), card.artId, `słownik (set ${card.set}) dla: ${card.name}`);
  }
});

test('realne karty supported mają plan (setting/plane) z kolekcji', () => {
  const registry = createCardRegistry();
  // Plany wpisane z kolumny „Plan / Setting" arkusza kolekcji przez
  // tools/fetch-plans.mjs (dopasowanie set-aware).
  assert.equal(registry.get('highland-game').plan, 'Tarkir', 'Highland Game → Tarkir');
  // Curate występuje w dwóch setach (STX Arcavios, BRO Forgotten Realms);
  // karta z setu BRO musi dostać plan Forgotten Realms (set-aware).
  assert.equal(registry.get('curate').plan, 'Forgotten Realms', 'Curate BRO → Forgotten Realms');
  assert.equal(registry.get('howl-of-the-night-pack').plan, 'Wiedźmin');
  const withPlan = registry.supported().filter((c) => c.plan);
  assert.ok(withPlan.length >= 74, `za mało kart z planem: ${withPlan.length}`);
});
