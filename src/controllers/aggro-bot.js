/**
 * Deterministyczny bot referencyjny „aggro": gra agresywnie, korzystając
 * WYŁĄCZNIE z komend oferowanych przez PlayerView. Nie używa RNG (ADR 0005).
 *
 * Rola: punkt odniesienia benchmarku B0 (patrz `tools/benchmark.mjs` i
 * `docs/BOT_ROADMAP.md`) oraz prosty kontroler scenariuszowy w testach
 * silnika. Wymienny z innymi kontrolerami wg ADR 0004.
 *
 * Przeniesiony bez zmian zachowania z `test/helpers/aggro-controller.js`
 * (jako `createAggroController`), żeby benchmark i przyszłe konfiguracje
 * przeciwników mogły importować go z katalogu produkcyjnych kontrolerów.
 */
import { autoManaUnits, castBeyondAutoMana, hasManaActivationOffer, triggerPaymentBeyondAuto } from './mana-offer-guards.js';
import { paymentsForSelection, paymentCommandForSelection, sacrificeCommandForSelection, sacrificePrefixFits } from '../protocol/payment-choice.js';
import { targetCommandForSelection, targetSlotPool, targetPrefixFits, targetSelectionVector } from '../protocol/target-choice.js';
import { discardCommandForSelection } from '../protocol/discard-choice.js';

export function createAggroBot() {
  const byType = (view, type) => view.legalCommands.filter((cmd) => cmd.type === type);
  const powerOf = (view, objectId) => view.zones.battlefield.find((o) => o.id === objectId)?.power ?? 0;
  // N: cast osiągalny tylko po manualnej produkcji many (np. Dragonbroods'
  // Relic — mana kosztem tapnięcia innego stwora) aggro POMIJA — bez
  // uprzedniej aktywacji silnik go odrzuci (wspólna miara automatu, jak
  // przy płatnościach K). Jednostki liczymy leniwie, raz na decyzję.
  const filterBeyondAuto = (view, cmds) => {
    if (!hasManaActivationOffer(view)) return cmds;
    const units = autoManaUnits(view);
    return cmds.filter((cmd) => !castBeyondAutoMana(view, cmd, units));
  };
  // Decyzja właściciela (2026-12-04): koszt „discard N” przychodzi jako
  // ziarno z pulą (`discardChoice`), nie lista kombinacji. Aggro buduje jeden
  // wybór kryterium per karta: najpierw najdroższe karty (krzywa aggro gra
  // tanio), przy remisie kolejność ręki. Legalność sprawdza silnik.
  const withChosenDiscards = (view, cmd) => {
    const d = cmd?.discardChoice;
    if (!d) return cmd;
    const hand = view.zones?.hand ?? [];
    const costOf = (id) => hand.find((o) => o.id === id)?.manaCost ?? 0;
    const picked = d.candidateIds.map((id, index) => ({ id, index, cost: costOf(id) }))
      .sort((a, b) => (b.cost - a.cost) || (a.index - b.index))
      .slice(0, d.count).map(({ id }) => id);
    return discardCommandForSelection(cmd, picked) ?? cmd;
  };
  // Convoke/improvise (ziarno z pulą `paymentChoice`): aggro chce atakować,
  // więc tapuje NAJSŁABSZE źródła (moc rosnąco, przy remisie kolejność puli)
  // i tylko tyle, ile brakuje automatowi many (co najmniej jedno — to wariant
  // z tapnięciem). Jedno sprawdzenie na końcu; inaczej ziarno silnika.
  const withChosenPayment = (view, cmd) => {
    const d = cmd?.paymentChoice;
    if (!d) return cmd;
    const { paymentChoice, ...seedCommand } = cmd;
    const board = view.zones?.battlefield ?? [];
    const power = (id) => board.find((o) => o.id === id)?.power ?? 0;
    const shortfall = Math.max(1, d.total - autoManaUnits(view).length);
    const picked = [];
    for (const { id } of d.candidates.map((c, index) => ({ id: c.id, index, p: power(c.id) }))
      .sort((a, b) => (a.p - b.p) || (a.index - b.index))) {
      if (picked.length >= shortfall) break;
      if (paymentsForSelection(d, [...picked, id])) picked.push(id);
    }
    const built = paymentCommandForSelection(cmd, picked);
    return built && !castBeyondAutoMana(view, built) ? built : seedCommand;
  };
  // Ofiary „po jednym stworze każdego koloru” (`sacrificeChoice`): aggro
  // oddaje najsłabsze ciała — pozycja po pozycji najmniejsza moc, pasująca
  // do już wybranych. Jedna komenda; inaczej ziarno silnika.
  const withChosenSacrifices = (view, cmd) => {
    const d = cmd?.sacrificeChoice;
    if (!d) return cmd;
    const { sacrificeChoice, ...seedCommand } = cmd;
    const power = (id) => (view.zones?.battlefield ?? []).find((o) => o.id === id)?.power ?? 0;
    const picked = [];
    for (let i = 0; i < d.slots.length; i++) {
      const best = targetSlotPool(d, i, picked).filter((id) => sacrificePrefixFits(d, [...picked, id]))
        .reduce((b, id) => (b == null || power(id) < power(b) ? id : b), null);
      if (best == null) return seedCommand;
      picked.push(best);
    }
    return sacrificeCommandForSelection(cmd, picked) ?? seedCommand;
  };
  // Jeden wybór z kryterium per pozycja: najsilniejszy wróg z puli, który
  // pasuje do już wybranych (`targetPrefixFits` — „target” jednego słowa,
  // „another”, pula zależna); bez wroga — element ziarna, gdy pasuje,
  // inaczej pusta pozycja „up to” albo pierwszy pasujący element puli.
  const strongestPerSlot = (d, seedTargets, strength) => {
    const seedVector = targetSelectionVector(d, [...seedTargets]);
    const targets = [];
    for (let i = 0; i < d.slots.length; i++) {
      const fits = (id) => targetPrefixFits(d, [...targets, id]);
      let best = null;
      let bestPower = null;
      for (const id of targetSlotPool(d, i, targets)) {
        const power = strength(id);
        if (power == null || (bestPower != null && power <= bestPower) || !fits(id)) continue;
        best = id; bestPower = power;
      }
      if (best == null) {
        best = fits(seedVector[i]) ? seedVector[i]
          : d.optional?.[i] ? null : (targetSlotPool(d, i, targets).find(fits) ?? seedVector[i]);
      }
      targets.push(best);
    }
    return targets;
  };
  // Cele z deskryptora (`targetChoice`) w KAŻDYM typie komendy (okna rzutu,
  // aktywacje): pozycja po pozycji najsilniejszy wróg z puli, który pasuje
  // do już wybranych; inaczej cel ziarna. Jedna komenda, legalność — silnik.
  const withChosenTargets = (view, cmd) => {
    const d = cmd?.targetChoice;
    if (!d) return cmd;
    const strength = (id) => {
      const target = view.zones.battlefield.find((o) => o.id === id);
      return target && target.controllerId !== view.playerId ? (target.power ?? 0) : null;
    };
    return targetCommandForSelection(cmd, strongestPerSlot(d, cmd.targets, strength))
      ?? targetCommandForSelection(cmd, cmd.targets) ?? cmd;
  };
  return Object.freeze({
    chooseCommand(view) {
      return withChosenSacrifices(view, withChosenPayment(view, withChosenDiscards(view, withChosenTargets(view, chooseAggroCommand(view)))));
    },
  });

  function chooseAggroCommand(view) {
    {
      if (!view?.legalCommands?.length) throw new Error('Widok nie zawiera legalnych komend');
      // 2026-09-14f (zgłoszenie właściciela): mulligan londyński — aggro
      // trzymał dotąd ZAWSZE pierwszą ofertę (keep), także rękę 0-lądową.
      // Polityka jak w heuristic-bocie: keep ⇔ ≥2 lądy w ręce albo cap
      // 2 mulliganów; przy odkładaniu na spód trzymaj lądy, oddawaj
      // najdroższe czary (reguła jednej przyczyny mulligana: brak many).
      {
        const mulligans = byType(view, 'resolve_mulligan_choice');
        if (mulligans.length) {
          const lands = view.zones.hand.filter((o) => (o.kind ?? '') === 'land').length;
          const taken = mulligans[0].mulligans ?? 0;
          const keepNow = lands >= 2 || taken >= 2;
          return mulligans.find((cmd) => cmd.keep === keepNow) ?? mulligans[0];
        }
        const bottoms = byType(view, 'resolve_mulligan_bottom_choice');
        if (bottoms.length) {
          const handById = new Map(view.zones.hand.map((o) => [o.id, o]));
          const keepLoss = (ids) => ids.reduce((sum, id) => {
            const card = handById.get(id);
            if (!card) return sum;
            const isLand = (card.kind ?? '') === 'land' || (card.types ?? []).includes('Land');
            if (isLand) return sum + 100;
            const body = 2 * (card.power ?? 0) + (card.toughness ?? 0);
            return sum + 60 - (card.manaCost ?? 0) * 5 + Math.min(body, 10);
          }, 0);
          let best = bottoms[0];
          let bestLoss = Infinity;
          for (const variant of bottoms) {
            const loss = keepLoss(variant.cardIds ?? []);
            if (loss < bestLoss) { bestLoss = loss; best = variant; }
          }
          return best;
        }
      }
      // resolve_scry / resolve_surveil / resolve_clash_choice: wymuszona
      // odpowiedź na decyzje (np. Campus, Curate, Release the Ants) — aggro
      // bierze pierwszy wariant z legalCommands (deterministycznie: skry na
      // spód, surveil do grobu, clash na wierzch).
      const simple = ['draw_card', 'play_land', 'tap_for_mana', 'warp_card', 'cast_permanent', 'cast_adventure', 'cast_adventure_creature', 'activate_ability', 'resolve_scry', 'resolve_surveil', 'resolve_clash_choice', 'resolve_backup', 'resolve_room_target', 'resolve_undercity_route', 'resolve_fabricate', 'resolve_sacrifice_choice', 'resolve_food_choice', 'resolve_discover_choice', 'resolve_explore_choice', 'resolve_craft_exile', 'resolve_hand_creature', 'resolve_devour_choice', 'resolve_endure_choice', 'resolve_delirium_target', 'resolve_mentor_target', 'resolve_graveyard_top_choice', 'resolve_legend_choice', 'resolve_reveal_order', 'resolve_proliferate', 'resolve_damage_target', 'resolve_modal_choice', 'resolve_redirect_choice', 'resolve_discard_choice', 'resolve_hand_top_choice', 'resolve_land_type_choice', 'resolve_search_choice', 'resolve_fertile_thicket', 'resolve_springbloom', 'resolve_pay_or_sacrifice', 'resolve_optional_pay_choice', 'resolve_counter_pay_choice', 'resolve_ward_pay_choice', 'resolve_trigger_target', 'resolve_trigger_order', 'resolve_optional_trigger_choice', 'resolve_moonlit_choice', 'resolve_damage_assignment', 'resolve_optional_draw', 'resolve_exploit_choice', 'resolve_reveal_exile_hand', 'resolve_reveal_exile_grave', 'resolve_look_top_choice', 'resolve_satyr_look_choice', 'resolve_epic_choice', 'resolve_suspend_cast', 'resolve_rebound_cast', 'resolve_enter_as_copy', 'resolve_destroy_equipment_choice', 'resolve_replacement_choice', 'resolve_copy_targets', 'resolve_opponent_target', 'resolve_color_choice', 'resolve_index_choice', 'resolve_reveal_choice', 'resolve_madness_cast', 'resolve_damage_division', 'resolve_grave_free_cast', 'resolve_hand_free_cast', 'resolve_aura_host', 'resolve_exile_cast', 'resolve_untap_choice'];
      const CASTY_AGGRO = new Set(['cast_permanent', 'cast_adventure', 'cast_adventure_creature']);
      for (const type of simple) {
        // Batch 77/E6 (CR 712.9): tył karty modalnej (ląd) dopiero, gdy nie ma
        // zwykłego lądu — inaczej aggro marnowałoby front-czar na land drop.
        const ofType = type === 'play_land'
          ? [...byType(view, type)].sort((a, b) => Number(a.face === 'back') - Number(b.face === 'back'))
          : byType(view, type);
        const found = (CASTY_AGGRO.has(type)
          ? filterBeyondAuto(view, ofType)
          : ofType).filter((cmd) => !hasManaActivationOffer(view) || !triggerPaymentBeyondAuto(view, cmd))[0];
        if (!found) continue;
        if (type === 'resolve_suspend_cast') {
          // Suspend (CR 702.62): darmowy rzut jest zawsze dobry dla aggro —
          // bierzemy pierwszy wariant rzutu; rezygnacja tylko, gdy nic nie ma.
          const casts = byType(view, 'resolve_suspend_cast').filter((cmd) => cmd.cast);
          return (casts[0] ?? found);
        }
        if (type === 'resolve_rebound_cast') {
          // Rebound (CR 702.88): jak suspend — darmowy rzut z exile, pierwszy
          // wariant rzutu; rezygnacja tylko, gdy nic nie ma.
          const casts = byType(view, 'resolve_rebound_cast').filter((cmd) => cmd.cast);
          return (casts[0] ?? found);
        }
        if (type === 'resolve_exploit_choice') {
          // M361/B1 (strażnik benchmarku): źródło exploita jest legalnym
          // kandydatem (VOW Release Notes), ale aggro nie poświęca samego
          // siebie — bierzemy pierwszą INNĄ ofiarę, a bez niej skip.
          const others = byType(view, 'resolve_exploit_choice').filter((cmd) => !cmd.skip && cmd.targetId !== cmd.sourceId);
          if (others.length > 0) return others[0];
          const skip = byType(view, 'resolve_exploit_choice').find((cmd) => cmd.skip === true);
          return (skip ?? found);
        }
        if (type === 'resolve_untap_choice') {
          // M431 (CR 502.3): aggra nie obchodzi utrzymywanie blokady — jego
          // źródła mają atakować i płacić {T}, więc bierze wariant
          // „odtapuj wszystkie" (pusty keepTappedIds), a NIE pierwszego kandydata
          // z enumeracji (L169: bez tego decyzja zapadałaby kolejnością ofert).
          const untapAll = byType(view, 'resolve_untap_choice').find(
            (cmd) => (cmd.keepTappedIds ?? []).length === 0,
          );
          // „odtapuj wszystkie" jest w ofercie ZAWSZE (pusty pod zbiór) —
          // jego brak to błąd enumeracji, nie decyzja (głośno, nie ciszej).
          if (!untapAll) {
            throw new Error('oferta resolve_untap_choice bez wariantu „odtapuj wszystkie"');
          }
          return untapAll;
        }
        if (type === 'resolve_aura_host') {
          // Sesja 2026-09-21 (gospodarz-GRACZ, CR 303.4f): „Enchant player"
          // wracające z grobu ma kandydatów-GRACZY — aggro nigdy nie
          // zaczarowuje siebie, gdy może przeciwnika (jedyna aura gracza
          // w katalogu to wroga Curse of the Pierced Heart); przy braku
          // kandydata-gracza wybór idzie zwykłą ścieżką (pierwszy wariant).
          const enemy = byType(view, 'resolve_aura_host').find(
            (cmd) => (view.pendingAuraHost?.candidatePlayerIds ?? []).includes(cmd.auraHostId)
              && cmd.auraHostId !== view.playerId,
          );
          if (enemy) return enemy;
        }
        if (type === 'activate_ability') {
          // Aggro używa wyłącznie equipu własnego equipmentu — darmowy buff
          // najsilniejszego stwora pasuje do planu „atakuj". Zdolności z ręki
          // (cycling: odrzucenie groźby za land) są anty-aggro, pomijane.
          const variants = byType(view, 'activate_ability').filter((cmd) => {
            const source = view.zones.battlefield.find((o) => o.id === cmd.objectId);
            const target = view.zones.battlefield.find((o) => o.id === cmd.targets?.[0]);
            return source?.equipment && source.controllerId === view.playerId
              && target?.controllerId === view.playerId;
          });
          if (!variants.length) continue;
          return variants.reduce((best, cmd) => (powerOf(view, cmd.targets[0]) > powerOf(view, best.targets[0]) ? cmd : best));
        }
        if (type === 'resolve_backup') {
          // Aggro wzmacnia własny, najsilniejszy stwór; gdy brak własnych —
          // najsłabszy obcy (wybór wymuszony przez „target creature").
          const variants = byType(view, 'resolve_backup');
          const own = variants.filter((cmd) => powerOf(view, cmd.targetId) >= 0
            && view.zones.battlefield.find((o) => o.id === cmd.targetId)?.controllerId === view.playerId);
          const pool = own.length > 0 ? own : variants;
          return pool.reduce((best, cmd) => {
            const better = own.length > 0
              ? powerOf(view, cmd.targetId) > powerOf(view, best.targetId)
              : powerOf(view, cmd.targetId) < powerOf(view, best.targetId);
            return better ? cmd : best;
          });
        }
        if (type === 'resolve_room_target') {
          // Wybór celu pokoju lochu (M24) — deterministyczna polityka aggro:
          // Trap! → przeciwnik; Throne → najsilniejszy odsłonięty stwór;
          // Forge/Arena → własny najsilniejszy stwór (goad własnego =
          // gwarantowany atak; goad wroga w 1v1 zmusza go do ataku na nas).
          const variants = byType(view, 'resolve_room_target');
          const pending = view.pendingRoomTarget;
          if (!pending) return variants[0];
          if (pending.kind === 'player') {
            return variants.find((cmd) => cmd.targetId !== view.playerId) ?? variants[0];
          }
          if (pending.kind === 'revealed_creature') {
            const stats = (id) => {
              const card = (pending.cards ?? []).find((c) => c.id === id);
              return card ? (card.power ?? 0) * 2 + (card.toughness ?? 0) : 0;
            };
            return variants.reduce((best, cmd) => (stats(cmd.targetId) > stats(best.targetId) ? cmd : best));
          }
          const own = variants.filter((cmd) => {
            const target = view.zones.battlefield.find((o) => o.id === cmd.targetId);
            return target && target.controllerId === view.playerId;
          });
          const pool = own.length > 0 ? own : variants;
          return pool.reduce((best, cmd) => (powerOf(view, cmd.targetId) > powerOf(view, best.targetId) ? cmd : best));
        }
        if (type === 'resolve_sacrifice_choice') {
          // Grave Exchange: cel poświęca stwora własnego wyboru — aggro
          // deterministycznie poświęca NAJsłabszego własnego stwora (minimalizuje
          // stratę atakującego planu).
          const variants = byType(view, 'resolve_sacrifice_choice');
          return variants.reduce((best, cmd) => (powerOf(view, cmd.targetId) < powerOf(view, best.targetId) ? cmd : best));
        }
        if (type === 'resolve_food_choice') {
          // Insatiable Appetite: aggro poświęca Food (+5/+5).
          return byType(view, 'resolve_food_choice').find((c) => c.sacrifice) ?? found;
        }
        if (type === 'resolve_discover_choice') {
          // Geological Appraiser: aggro rzuca bez kosztu. Etap F/4: oferta
          // niesie cele/tryby/X, więc „pierwsza z brzegu" mogłaby celować we
          // własny permanent albo rzucić czar X za X = 0 (CR 107.3b — efekt
          // skalowany X nic nie robi). Aggro odrzuca oba przypadki i wtedy
          // bierze kartę do ręki (zawsze legalny wynik Discover).
          const offers = byType(view, 'resolve_discover_choice');
          const foundCard = (id) => (view.zones.exile ?? []).find((o) => o.id === id);
          const xAtZero = (cmd) => {
            const spell = foundCard(cmd.objectId)?.spell;
            return Boolean(spell && (spell.xCost || spell.fireball) && (cmd.xValue ?? 0) === 0);
          };
          const hitsOwn = (cmd) => (cmd.targets ?? []).some((id) => id === view.playerId
            || view.zones.battlefield.some((o) => o.id === id && o.controllerId === view.playerId));
          const cast = offers.find((c) => c.castFree && !xAtZero(c) && !hitsOwn(c));
          return cast ?? offers.find((c) => c.castFree === false) ?? found;
        }
        if (type === 'resolve_exile_cast') {
          // Vaan, Street Thief: aggro rzuca ukradzioną kartę TERAZ, jeśli
          // wariant rzutu jest w ofercie; inaczej rezygnacja → Treasure.
          return byType(view, 'resolve_exile_cast').find((c) => c.cast) ?? found;
        }
        if (type === 'resolve_explore_choice') {
          // Guidestone Compass: aggro zachowuje kartę na wierzchu.
          return byType(view, 'resolve_explore_choice').find((c) => !c.putInGraveyard) ?? found;
        }
        if (type === 'resolve_devour_choice') {
          // Aggro nie poświęca ciał pod devour — stwory atakują.
          return byType(view, 'resolve_devour_choice').find((c) => c.done === true) ?? found;
        }
        if (type === 'resolve_endure_choice') {
          // Aggro woli drugie ciało (token Spirit) niż licznik — więcej ataków.
          return byType(view, 'resolve_endure_choice').find((c) => c.mode === 'token') ?? found;
        }
        if (type === 'resolve_delirium_target') {
          // Najsilniejszy stwór poszkodowanego przeciwnika jako cel.
          const variants = byType(view, 'resolve_delirium_target');
          return variants.reduce((best, cmd) => (powerOf(view, cmd.targetId) > powerOf(view, best.targetId) ? cmd : best));
        }
        if (type === 'resolve_mentor_target') {
          // Mentor: licznik na najsilniejszym kandydata-ciele (własny atakujący).
          const variants = byType(view, 'resolve_mentor_target');
          return variants.reduce((best, cmd) => (powerOf(view, cmd.targetId) > powerOf(view, best.targetId) ? cmd : best));
        }
        if (type === 'resolve_graveyard_top_choice') {
          // Aggro nie spowalnia dobrań — przewaga natychmiastowego ataku.
          return byType(view, 'resolve_graveyard_top_choice').find((c) => c.done === true) ?? found;
        }
        if (type === 'resolve_hand_creature') {
          // Położenie wielokolorowego stwora za darmo jest zawsze lepsze niż nic.
          return byType(view, 'resolve_hand_creature').find((c) => c.targetId != null) ?? found;
        }
        if (type === 'resolve_craft_exile') {
          // Lodestone Needle: aggro exile najsłabszy artefakt.
          const variants = byType(view, 'resolve_craft_exile');
          return variants.reduce((best, cmd) => (powerOf(view, cmd.targetId) < powerOf(view, best.targetId) ? cmd : best));
        }
        if (type === 'resolve_fertile_thicket') {
          // Aggro bierze landa z odkrycia na wierzch (dojście do many); gdy
          // brak basic landu — pierwszy wariant oferty (keep/skip).
          const variants = byType(view, 'resolve_fertile_thicket');
          return variants.find((cmd) => cmd.chosenCardId != null) ?? found;
        }
        if (type === 'resolve_springbloom') {
          // Sacrifice landa → 2 basic landy tapped: netto +1 mana od kolejnej
          // tury, aggro dokłada ramp, gdy tylko ETB odpala (od M70 trigger żyje).
          const variants = byType(view, 'resolve_springbloom');
          return variants.find((cmd) => cmd.sacrificeLandId != null) ?? found;
        }
        if (type === 'resolve_search_choice') {
          // Szukanie w bibliotece (Secret Entrance/cyclying/channel/Kor
          // Cartographer): aggro ZAWSZE bierze znalezioną kartę (land) zamiast
          // rezygnować (found: null) — zgłoszenie właściciela B.
          const variants = byType(view, 'resolve_search_choice');
          return variants.find((cmd) => cmd.found != null) ?? found;
        }
        return found;
      }
      // Od czarów: obrażenia w najsilniejszego wroga, wzmocnienie własnego
      // najsilniejszego w fazie combat.
      // Powtórka audytu PR #193 + decyzja właściciela 2026-12-04: tryby
      // one-or-both przychodzą jako JEDNO ziarno z `targetChoice`. Aggro NIE
      // wylicza iloczynu ról — buduje jeden wybór: w każdym slocie
      // najsilniejszy wróg z puli (pierwszy przy remisie), inaczej cel ziarna.
      // Legalność sprawdza silnik tylko dla tej komendy.
      const enemyPower = (id) => {
        const target = view.zones.battlefield.find((o) => o.id === id);
        return target && target.controllerId !== view.playerId ? (target.power ?? 0) : null;
      };
      const constructed = (cmd) => {
        if (!cmd.targetChoice) return cmd;
        return targetCommandForSelection(cmd, strongestPerSlot(cmd.targetChoice, cmd.targets, enemyPower)) ?? cmd;
      };
      const casts = filterBeyondAuto(view, byType(view, 'cast_spell')).map(constructed);
      if (casts.length) {
        const enemyCasts = casts.filter((cmd) => cmd.targets?.some((id) => {
          const target = view.zones.battlefield.find((o) => o.id === id);
          return target && target.controllerId !== view.playerId;
        }));
        if (enemyCasts.length) {
          return enemyCasts.reduce((best, cmd) => (powerOf(view, cmd.targets[0]) > powerOf(view, best.targets[0]) ? cmd : best));
        }
        const inCombat = view.turn.phase === 'combat';
        const ownCasts = casts.filter((cmd) => cmd.targets?.some((id) => {
          const target = view.zones.battlefield.find((o) => o.id === id);
          return target && target.controllerId !== view.playerId;
        }));
        if (inCombat && ownCasts.length) {
          return ownCasts.reduce((best, cmd) => (powerOf(view, cmd.targets[0]) > powerOf(view, best.targets[0]) ? cmd : best));
        }
      }
      // Equip (CR 702.6): gdy nie ma co rzucać, wzmacniamy własnego
      // najsilniejszego stwora — typowe zagranie aggro z ekwipunkiem.
      const equips = byType(view, 'activate_ability').filter((cmd) => {
        const source = view.zones.battlefield.find((o) => o.id === cmd.objectId);
        const target = view.zones.battlefield.find((o) => o.id === cmd.targets?.[0]);
        return source?.equipment && source.controllerId === view.playerId
          && target?.kind === 'creature' && target.controllerId === view.playerId;
      });
      if (equips.length) {
        return equips.reduce((best, cmd) => (powerOf(view, cmd.targets[0]) > powerOf(view, best.targets[0]) ? cmd : best));
      }
      const attacks = byType(view, 'declare_attackers');
      if (attacks.length) {
        return attacks.reduce((best, cmd) => (cmd.attackerIds.length > best.attackerIds.length ? cmd : best));
      }
      const blocks = byType(view, 'declare_blockers');
      if (blocks.length) {
        const size = (cmd) => Object.values(cmd.assignments).reduce((total, ids) => total + ids.length, 0);
        return blocks.reduce((best, cmd) => (size(cmd) > size(best) ? cmd : best));
      }
      const resolve = byType(view, 'resolve_combat')[0];
      if (resolve) return resolve;
      // Fallback dla dowolnej pozostałej decyzji blokującej (np. resolve_color_choice, resolve_index_choice)
      // — aggro bierze pierwszy wariant, jak heuristic (deterministycznie).
      const anyResolve = view.legalCommands.find((c) => c.type.startsWith('resolve_'));
      if (anyResolve) return anyResolve;
      const pass = byType(view, 'pass_priority')[0];
      if (pass) return pass;
      // M255/F (pętla jakości): wyjątek bez kontekstu po ~50 min liczenia
      // pełnej macierzy (23 400 meczów) nie mówił NIC o tym, który mecz i
      // jaki stan go wywołał — diagnoza wymagała zgadywania. Kontroler WIDZI
      // komendy, więc niech o nich powie (wzorzec L73: narzędzie ma
      // raportować to, co widziało, nie tylko że mu się nie udało).
      const types = [...new Set((view.legalCommands ?? []).map((c) => c.type))].sort();
      throw new Error(`Kontroler nie znalazł ruchu mimo legalnych komend`
        + ` [tura ${view.turn?.number ?? '?'} · ${view.turn?.phase ?? '?'}/${view.turn?.step ?? '?'}`
        + ` · priorytet: ${view.playerId} · komendy: ${types.join(', ') || 'BRAK'}]`);
    }
  }
}
