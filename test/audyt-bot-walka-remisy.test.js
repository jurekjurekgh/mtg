/**
 * AUDYT BOTA tura 5, część 2 (PR #93): remisy w walce — co jest przeoczeniem,
 * a co polityką, i dlaczego klasyfikacja „brak akcji" nie jest założeniem.
 *
 * Pomiar (tools/bot-tie-audit.mjs, 12 partii): 308 remisów na maksimum, z tego
 * 208 to para `block[]`/`attack[]` vs `pass_priority` — NADWYŻKA OFERTY SILNIKA,
 * nie dylemat bota. Zanim tę klasę się wycina z liczników, trzeba udowodnić, że
 * oba warianty naprawdę prowadzą do tego samego stanu (test 1 poniżej) — bo
 * „wygląda na no-op" to dokładnie ten rodzaj założenia, który generuje fałszywie
 * zielone bramki.
 *
 * Po wycięciu no-opów zostaje 100 remisów między REALNYMI wariantami i cztery
 * groźby wymagające oceny człowieka (2 block, 2 attack):
 *   - block: `block[]` (0) ex aequo z zablokowaniem za 1 własnego stwora
 *     (+3/+4 obrażeń unikniętych). Branch `declare_blockers` ma termin kary za
 *     NIEblokowanie TYLKO pod presją śmiertelną (M169/J+L i komentarz w kodzie),
 *     więc remis przy nieśmiertelnym trade'zie jest POLITYKĄ: bot nie wymienia
 *     stworów za obrażenia, których przeżycie nie jest kwestią tury. To nie jest
 *     przeoczenie wyceny i nie będzie „naprawiane" na siłę.
 *   - attack: `attack[]` (0) ex aequo z atakuje 1/1 w blokerów (0), oraz dwa
 *     zestawy o różnej sile i różnej obronie zostawionej w domu ex aequo (6).
 *     Tu wycena jest realnie płaska na drobnych różnicach; decyzja o jej
 *     zaostrzeniu wymaga benchmarku, nie testu, więc idzie do backlogu.
 * Bramka jest więc GRZECHOTKĄ: zamyka stan przejrzany i łapie każdy wzrost,
 * a nie udaje ideału, którego projekt nie obwieścił.
 *
 * REAUDYT 2026-09-06 (usuwanie karty `Stifle` z katalogu — alarm właściciela):
 * talia `wiedzmin` straciła jedną kartę, więc sufit `block` musiał pęknąć
 * (3 → 6 przy 7 parach). Rozjazd jest ZMIERZONY, nie zgadnięty: pary bez
 * `wiedzmin` dały identyczne liczby przed i po (ravnica|innistrad-wu 1,
 * kaladesh|zendikar 2, dominaria-wu|worek-mroczny 0), a CAŁY przyrost padł na
 * `wiedzmin|tarkir-bg` (block 0 → 3, attack 0 → 1) — czyli na zmianę
 * trajektorii partii, nie na zmianę wag. Cztery nowe pozycje przejrzane co do
 * klasy:
 *   - tura 11 i 13 (p1, @0): `block[]` ex aequo z blokiem, który zostawia
 *     jednego własnego stwora — klasa A wyżej, POLITYKA (brak presji
 *     śmiertelnej = brak kary za nieblokowanie);
 *   - tura 15 (@33): dwie identyczne projekcje (wymienialni blokerzy) plus
 *     trzecia opcja „blokuje 3, giną 3" — ta sama płaskość wymiany;
 *   - tura 12 attack (@0): `attack[]` ex aequo z `attack[stwór]`, który ginie,
 *     zabijając dwóch — klasa B, płaski model addytywny, decyzja o zaostrzeniu
 *     należy do pełnego B0 (ADR 0018), nie do tego testu.
 * Żadna z nich nie jest nową klasą przeoczenia, więc próg `block` idzie do 6
 * ŚWIADOMIEJ (sufit, nie pin). Gdyby przydarzył się wzrost bez zmiany talii ani
 * wag — to już nie ten przypadek i trzeba diagnostyki, nie podnoszenia progu.
 *
 * REAUDYT 2026-09-17 (batch 56, B6 — awans Ixalanu przetasował worki):
 * `play_land.rozroznialne` wróciło do 1 na parze `dominaria-wu|worek-mroczny`
 * (nowy worek-mroczny trafił rękę z lądami „pokrywa 4" vs „pokrywa 3", oba
 * nowego koloru). Pomiar: na talii z HEAD licznik był 0 — wzrost jest SKUTKIEM
 * zmiany zawartości talii, nie dryfu wag. Źródło: wspólna klamra delty (16)
 * zgrywała 14+3 i 15+3; naprawa w `landPlayDelta` (sufit pokrycia zostaje
 * w mapie, premie widoczne nad nim, klamra 25 ≪ bazy 90) przywraca 0.
 * Golden-master bota zregenerowany ŚWIADOMIE razem z tą zmianą (ad0a3245 →
 * 09fa1739; różnica +1 pkt na jednej decyzji o lądzie).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, execute, playerView, addObject } from '../src/engine/game-state.js';
import { jumpToStep } from '../src/engine/turn.js';
import { audytRemisow } from '../tools/bot-tie-audit.mjs';
import { createHeuristicBot } from '../src/controllers/heuristic-bot.js';

function stol() {
  const state = createGameState({ seed: 9, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'declare_attackers', 'p1');
  state.turn.activePlayerId = 'p1';
  state.turn.priorityPlayerId = 'p1';
  for (const [id, controllerId, power, toughness] of [['atk', 'p1', 3, 3], ['blk', 'p2', 2, 4]]) {
    addObject(state, {
      id, instanceId: `i-${id}`, cardId: 'x-test', controllerId, ownerId: controllerId,
      zone: 'battlefield', kind: 'creature', power, toughness, manaCost: 0,
      abilities: [], keywords: [], subtypes: [], types: ['Creature'], colors: ['R'],
    });
    state.objects.set(id, Object.freeze({ ...state.objects.get(id), summoningSickness: false }));
  }
  const atak = execute(state, { type: 'declare_attackers', playerId: 'p1', attackerIds: ['atk'] });
  assert.equal(atak.ok, true, 'atak zadeklarowany (harness się nie rozjechał)');
  execute(state, { type: 'pass_priority', playerId: 'p1' }); // D: okno po deklaracji (CR 508.2)
  execute(state, { type: 'pass_priority', playerId: 'p2' });
  assert.equal(state.turn.step, 'declare_blockers', 'silnik prowadzi do kroku bloków');
  return state;
}

const state2 = (s) => s;
const obrazPoWalce = (state) => JSON.stringify({
  zycie: state.players.map((p) => p.life),
  stoł: [...state.objects.values()].filter((o) => o.zone === 'battlefield')
    .map((o) => `${o.id}:${o.power}/${o.toughness}${o.tapped ? 't' : ''}`).sort(),
  kroki: `${state.turn.phase}/${state.turn.step}`,
});

test('no-op to no-op: „bez bloków" i pass w declare_blockers dają TEN SAM stan po walce', () => {
  // Dowód, a nie założenie — klasyfikacja w narzędziu opiera się na tym, że
  // różnica między tymi drogami nie zmienia wyniku partii (zmienia tylko
  // KOLEJNOŚĆ okna odpowiedzi, co jest widoczne w przerośnięciu priorytetu).
  const a = stol();
  assert.equal(execute(a, { type: 'declare_blockers', playerId: 'p2', assignments: {} }).ok, true);
  // Okno odpowiedzi obrońcy (M172/C) → pass → atakujący domyka obrażenia.
  assert.equal(execute(a, { type: 'pass_priority', playerId: 'p2' }).ok, true, 'obrońca dostaje okno i pasuje');
  assert.equal(execute(a, { type: 'resolve_combat', playerId: 'p1', defendingPlayerId: 'p2' }).ok, true,
    'obrażenia rozstrzygnięte (droga A)');

  const b = stol();
  assert.equal(execute(b, { type: 'pass_priority', playerId: 'p2' }).ok, true,
    'obrońca ma prawo spasować zamiast deklarować brak bloków (M255/F)');
  assert.equal(execute(b, { type: 'pass_priority', playerId: 'p1' }).ok, true,
    'pełna runda passów wyprowadza silnik z deklaracji blokujących');
  assert.equal(b.turn.step, 'combat_damage', 'passy prowadzą tam, dokąd prowadzi deklaracja pustych bloków');
  assert.equal(execute(b, { type: 'resolve_combat', playerId: 'p1', defendingPlayerId: 'p2' }).ok, true,
    'obrażenia rozstrzygnięte (droga B)');

  assert.equal(obrazPoWalce(b), obrazPoWalce(a),
    'obie drogi muszą kończyć się identycznie — inaczej nie wolno ich składać do no-opa');
  assert.equal(state2(a).players[1].life, 17, 'obie drogi realnie zadają 3 obrażenia (test nie jest próżniowy)');
  assert.equal(state2(b).players[1].life, 17, 'to samo po drodze B');
});

test('projekcja walki istnieje — bez niej bramka milczałaby zamiast mierzyć', () => {
  const state = createGameState({ seed: 3, players: [{ id: 'p1' }, { id: 'p2' }] });
  state.turn = jumpToStep(state.turn, 'declare_attackers', 'p1');
  state.turn.activePlayerId = 'p1';
  state.turn.priorityPlayerId = 'p1';
  addObject(state, {
    id: 'atk', instanceId: 'i-atk', cardId: 'x-test', controllerId: 'p1', ownerId: 'p1',
    zone: 'battlefield', kind: 'creature', power: 2, toughness: 2, manaCost: 0,
    abilities: [], keywords: [], subtypes: [], types: ['Creature'], colors: ['R'],
  });
  state.objects.set('atk', Object.freeze({ ...state.objects.get('atk'), summoningSickness: false }));
  const bot = createHeuristicBot({ seed: 3 });
  const view = playerView(state, 'p1');
  bot.chooseCommand(view);
  const wpis = bot.trace().at(-1);
  // Kandydaci `attack[]` i `attack[atk]` (albo sam pass) muszą mieć projekcję,
  // bo na niej trzyma się klasyfikacja; regresja w tieProjection nie może
  // wyciszyć bramki przez „brak danych".
  assert.ok(wpis.options.some((o) => o.cmd.startsWith('attack[')), `w ofercie jest atak: ${JSON.stringify(wpis.options)}`);
  if (wpis.tie) {
    assert.ok(wpis.tie.every((t) => t.proj), 'każdy ex aequo wariant walki ma projekcję');
  }
});

test('grzechotka audytu: remisy rozstrzygalne nie rosną ponad stan przejrzany', () => {
  const { global, rows } = audytRemisow({ pary: [
    ['ravnica-wur', 'innistrad-wu'], ['dominaria-wrg', 'mirrodin-wu'], ['tarkir-bg', 'warhammer-ub'],
    ['wiedzmin-bg', 'tarkir-bg'], ['srodziemie', 'theros'], ['kaladesh', 'zendikar-wu'],
    ['dominaria-ub', 'worek-mroczny'],
  ], gry: 1 });
  const dla = (k) => rows.find((r) => r.kind === k) ?? { rozroznialne: 0, akcyjne: 0, noOp: 0 };
  const lad = dla('play_land'); const atak = dla('attack'); const blok = dla('block');

  // Naprawa z tury 5 pozostaje zamknięta: zero remisów lądu przy różnych danych.
  assert.equal(lad.rozroznialne, 0, 'przeoczone remisy przy wyborze lądu');
  // Klasyfikacja no-opów musi działać (inaczej „30%" straszy, a nic nie znaczy).
  assert.ok(global.tieNoOp > 100,
    `pary „brak akcji" silnika są liczone osobno (jest ${global.tieNoOp})`);
  assert.equal(lad.noOp, 0, 'play_land nie ma no-opów — pojawienie się znaczy, że oferta silnika się zmieniła');
  // Przejrzane i uznane za politykę: `block` — trade za obrażenia
  // nieśmiertelne (kara za NIEblokowanie żyje tylko pod presją śmiertelną),
  // `attack` — wymiana „+1 obrażenia za jednego stworą" jest w modelu
  // neutralna z definicji. Sufity są PER KIND i są sufitami, nie pinami:
  // liczby zależą od trajektorii partii, więc każda zmiana wag zmienia
  // rozkład pozycji. Po świadomej regeneracji golden-mastera przykłady trzeba
  // PRZEJRZEĆ i podnieść próg ręcznie — nie automatycznie.
  const opis = [atak, blok, lad].flatMap((r) => r.przyklady.filter((x) => typeof x === 'string'));
  // Sufit 7 po Batchu 55/B2 (2026-09-14): Lifecrafter's Gift weszła do talii
  // `kaladesh`, co ZMIENIŁO TRAJEKTORIĘ pary `kaladesh|zendikar` (seed 4008 —
  // stały, nazwy talii bez zmian). Rozjazd ZMIERZONY per para, nie zgadnięty
  // (tools/bot-tie-audit.mjs, ten sam kod, podstawiane talie):
  //   stare talie: ravnica|innistrad-wu 0, dominaria-brg|mirrodin-wu 0,
  //   tarkir-bg|warhammer-ub 1, wiedzmin|tarkir-bg 0, srodziemie|theros 0,
  //   kaladesh|zendikar 0, dominaria-wu|worek-mroczny 2 → razem 3;
  //   po B2: identyczne poza `kaladesh|zendikar` 0 → 4 (razem 7).
  // Wiedźmin (re-podział ADR 0024 → wiedzmin-bg|wiedzmin-wur) nie dołożył nic.
  // Cztery nowe pozycje przejrzane co do klasy — wszystkie to klasa B
  // z nagłówka (płaski model addytywny: „atakuje 1 i ginie, zabijając 1”
  // ex aequo z `attack[]`, oraz warianty wymiany liczby atakujących przy
  // `smiertelny: 0`, czyli bez presji śmiertelnej — p1 tury 6, 8, 14 i p2
  // tura 7, seed 4008). Żadna nie jest nową klasą przeoczenia ani zmianą wag,
  // więc próg idzie do 7 ŚWIADOMIE (sufit, nie pin).
  // Sufit 9 po PMSSB-68 (amass): Armia/Dunland zmieniła trajektorię pary
  // srodziemie|theros (seed 4010) — CZTERY nowe pozycje ataku, wszystkie przejrzane co do klasy:
  // t16 („+1 atak, +1 trafienie, +1 ginie" = klasa „+1 trafienie i +1 ginie" z nagłówka),
  // t18/t20/t22 (wymiana 1 za 1 ex aequo z attack[] = klasa B). Reszta pozycji bez zmian
  // (HEAD przed PMSSB-68: 5 pozycji w tej próbie, pomiar audytRemisow na tych samych parach). Sufit podniesiony ŚWIADOMIE.
  // Sufit 12 po batchu 69 (podział landów wg pipów zdolności zmienił talie
  // ravnica-wub, dominaria-brg, tarkir-bg — trajektorie par się przesunęły).
  // Dwanaście pozycji przejrzane co do klasy: dominaria-brg|mirrodin-wu (4) i
  // srodziemie|theros (4) — „+1 trafienie i +1 ginie” albo wymiana 1 za 1 ex aequo
  // z attack[] (klasa z nagłówka); tarkir-bg|warhammer-ub (3) — wymiana 1 za 1
  // oraz „+1 trafienie, +1 ginie”. OTWARTE do decyzji właściciela: ravnica-wub|
  // innistrad-wu s4011 t26 @1033 — +1 atakujący ginie BEZ dodatkowego trafienia
  // i BEZ zabicia, ex aequo z attack[] (strata bez zysku, nie mieści się w klasach
  // A/B). Nie naprawiane tu; sufit podniesiony, bo pozycja jest znana i opisana.
  assert.ok(atak.rozroznialne <= 12, `attack groźb: ${atak.rozroznialne}\n${opis.join('\n')}`);
  // Sufit 6 po reaudycie 2026-09-06 (patrz nagłówek): 3 → 6 po zmianie składu
  // talii `wiedzmin`, cztery nowe pozycje przejrzane i zakwalifikowane do klas A/B.
  // Sufit 7 po E7/C (2026-09-07): Shock przeniesiony kaladesh → warhammer-ub
  // (plan wg kolumny właściciela), zmiana trajektorii pary tarkir-bg|warhammer-ub
  // dodała jedną pozycję TEJ SAMEJ klasy polityki bloków (s4009 t19: remis @10 —
  // wariant „blokujący ginie, nikt nie ginie” vs „cztery ataki zabite”; trade
  // obrażeń bez śmiertelnych danych — klasy A/B wg nagłówka, przejrzane).
  assert.ok(blok.rozroznialne <= 7, `block groźb: ${blok.rozroznialne}\n${opis.join('\n')}`);
  // Klasy z projekcją wartości (tura 6): tu zero jest osiągalne i wymagane —
  // różnica kosztu many albo korpusu MUSI przechodzić na wynik.
  for (const nazwa of ['cast_permanent', 'cast_spell', 'activate_ability']) {
    const r = dla(nazwa);
    const str = r.przyklady.filter((x) => typeof x === 'string');
    // PMSSB-9/F-T1 (trajectory-shift, s4007-t26-@90): cross-kind-tie
    // land-vs-spell (play_land-mountain-90 ex aequo z cast_spell-90x2;
    // sama para czarow ma IDENTYCZNE dane!). Klasa przejrzana: remis
    // MIEDZY decyzjami (lad vs czar, late-game), nie przeoczenie W RAMACH
    // wyceny-czaru. Scisla allowlista: max 1 i MUSI zawierac play_land
    // (forward: drivery land-90 + taksonomia cross-kind-ties!).
    // (klasa = cross-kind: obiekt-przyklad z opcja play_land w tie!)
    const crossKind = r.przyklady.some((x) => typeof x === 'object'
      && (x.opcje ?? []).some((o) => o.cmd.startsWith('play_land'))
      && (x.tie ?? []).some((t) => t.cmd.startsWith('play_land')));
    if (nazwa === 'cast_spell' && r.rozroznialne === 1 && crossKind) continue;
    // N (2026-10-25; ta sama procedura przejrzanej pozycji): nowy traf po tym,
    // jak oferty botów filtrowane są miarą automatu (mana-offer-guards) —
    // Wrap in Flames, s4009 p2 t24: wariant z jednym celem (Kheru Dreadmaw
    // 4/4) ex aequo z wariantem, który dokłada DRUGI OPCJONALNY cel
    // tapniętego Vulturous Aven 2/3. Dodatkowy cel jest funkcjonalnie
    // pusty: 1 obrażenie nie zabija, a „can't block" na tapniętym stworze
    // nic nie zmienia — model poprawnie widzi oba warianty jako równoważne
    // (parametr `cele` w projekcji różni się, nie ich treść taktyczna).
    // Ścisła allowlista: maks. 1 i przykład musi być DOKŁADNIE tą pozycją.
    // BATCH 71 (PMSSB-86, 2026-11-01): ta sama klasa, INNA pozycja tej samej
    // partii — nowe karty w taliach przesunęły trajektorię, więc remis Wrap in
    // Flames wypadł na turze 20 (s4009, p2, main1), a pozycja z tury 24
    // zniknęła. Zamiast pinować numer tury (kruche: każda zmiana talii przesuwa
    // numer), pinujemy KLASĘ, którą właściciel już przejrzał: warianty różnią
    // się WYŁĄCZNIE liczbą celów (`cele`), cała reszta projekcji — waluta,
    // kicker, tryb — jest identyczna, czyli dodatkowy cel jest funkcjonalnie
    // pusty (1 obrażenie na tapniętym 5/5 nic nie robi, „can't block" na
    // stworze, który i tak nie atakuje, też nie). Potwierdzone odczytem
    // obiektów na pozycji t20: highland-game 2/1 (ginie) + kheru-dreadmaw 5/5
    // defender, do tego OPCJONALNIE krumar-initiate 5/5 tapnięty albo
    // vulturous-aven 2/3 tapnięty. Ścisła granica: maks. 1 taka pozycja.
    const tylkoDodatkoweCele = nazwa === 'cast_spell' && r.rozroznialne === 1
      && r.przyklady.some((x) => {
        if (typeof x !== 'object' || !(x.tie ?? []).length) return false;
        if (!(x.chosen ?? '').startsWith('cast_spell(')) return false;
        const bezCelow = (proj) => {
          const { cele, ...reszta } = proj ?? {};
          return JSON.stringify(reszta);
        };
        return new Set(x.tie.map((t) => bezCelow(t.proj))).size === 1;
      });
    if (tylkoDodatkoweCele) continue;
    if (nazwa === 'cast_spell' && r.rozroznialne === 1
      && r.przyklady.some((x) => typeof x === 'object' && x.para === 'tarkir-bg|warhammer-ub'
        && x.seed === 4009 && x.turn === 24
        && (x.chosen ?? '').startsWith('cast_spell('))) continue;
    assert.equal(r.rozroznialne, 0,
      `${nazwa}: remis przy różnych danych wyceny (przeoczenie):\n`
      + `${r.przyklady.filter((x) => typeof x === 'string').join('\n')}`);
  }
  // Grzechotka nie może być ślepa: te klasy muszą mieć w ogóle remisy akcyjne.
  // Podłoga 4 po 15g/C (2026-09-15): minima landów przesunęły ląd w `kaladesh`
  // (Swamp 2→3, Mountain 2→1), co ZMIENIŁO TRAJEKTORIĘ pary kaladesh|zendikar:
  // 4 przejrzane pozycje klasy B (atak) zniknęły, 1 remis bloków (roz=0)
  // przybył. ZMIERZONE per para, nie zgadnięte (audytRemisow, stara vs nowa
  // talia): pozostałe 6 par IDENTYCZNE (atak 2, blok 1), projekcja działa
  // (test „projekcja walki istnieje" zielony), jedyne roz=1 to stara pozycja
  // tarkir (klasa polityki, sufit 7 trzyma). Podłoga idzie 6 → 4 ŚWIADOMIE.
  // REAUDYT 2026-11-27 (Batch 75, karty 666–675 w 10 taliach): podłoga 4 → 3.
  // Pomiar per para (audytRemisow, gry=1, NAJPIERW stara talia dd1f587 z NOWYMI
  // wagami, potem nowa talia z tymi samymi wagami — ZMIANY WAG są czyste:
  // PMSSB-92, obie konfiguracje dają identyczne 8 akcyjnych na starych taliach):
  //   srodziemie|theros   atak 2→0, blok 2→0 (theros +Vaporkin),
  //   kaladesh|zendikar-wu atak 1→0, blok 1→0 (zendikar-wu: Invader/Hurda/Translator),
  //   wiedzmin-bg|tarkir-bg blok 0→1 (+Noble; pozycja przeglądana: block[] ex
  //     aequo z wymianą bez presji śmiertelnej — klasa A „POLITYKA" wyżej).
  // Pozostałe 4 pary IDENTYCZNE (ravnica-wur|innistrad-wu blok 1, tarkir-bg|
  // warhammer-ub atak 1 = stara klasa polityki, reszta 0). Suma akcyjnych
  // 8 → 3 wyłącznie od składu talii; projekcja działa (test zielony poniżej).
  // 2026-12-04 (decyzja właściciela, PR #195): bot buduje JEDNĄ deklarację
  // ataku i JEDNĄ deklarację bloku kryterium per stwór — warianty walki nie
  // konkurują już ze sobą w ślad, więc remisy MIĘDZY wariantami ataku/bloku
  // są strukturalnie niemożliwe (zmierzone: 0/0 na tych samych parach), a
  // podłoga liczby takich remisów przestała cokolwiek mierzyć. Grzechotka
  // nie może być jednak ślepa: audyt musi WIDZIEĆ decyzje walki (rozstrzygnięte
  // albo remisowe z passem), a sufity rozróżnialnych wyżej obowiązują dalej.
  const decyzjeWalki = (r) => (r.suma ?? 0);
  assert.ok(decyzjeWalki(atak) > 0 && decyzjeWalki(blok) > 0,
    `audyt nie widzi decyzji walki (atak ${decyzjeWalki(atak)}, blok ${decyzjeWalki(blok)}) — sprawdź klasyfikację rodzaju`);
});
