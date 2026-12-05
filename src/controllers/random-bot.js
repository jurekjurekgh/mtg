import { targetCommandCount, targetCommandAt, targetCommandForSelection, targetSlotPool, targetPrefixFits, targetSelectionVector } from '../protocol/target-choice.js';
import { divisionCommandCount, divisionCommandAt } from '../protocol/division-choice.js';
import { discardCommandForSelection } from '../protocol/discard-choice.js';
import { createRng } from '../engine/rng.js';
import { autoManaUnits, castBeyondAutoMana, triggerPaymentBeyondAuto } from './mana-offer-guards.js';
import { paymentCommandForSelection, sacrificeCommandForSelection } from '../protocol/payment-choice.js';

/**
 * Prosty kontroler testowy: wybiera wyłącznie spośród legalnych komend widoku.
 *
 * `allowConcede: false` usuwa `concede` z losowania — losowa kapitulacja
 * kończyłaby większość partii w pierwszej turze, co czyni bota bezużytecznym
 * jako punkt odniesienia benchmarku B0 (`tools/benchmark.mjs`). Domyślnie
 * zachowanie pozostaje bez zmian (kompatybilność scenariuszy testowych,
 * w tym eksploracji losowych ścieżek z ADR 0004).
 */
export function createRandomBot({ seed, allowConcede = true }) {
  const rng = createRng(seed);
  return Object.freeze({
    chooseCommand(view) {
      if (!view?.legalCommands?.length) throw new Error('Widok nie zawiera legalnych komend');
      // K (Abstruse Interference): oferta „zapłać” przy kontrze/ward powstaje
      // także przy samej ręcznej manie (CR 608.2g — najpierw aktywacja
      // źródła, potem płatność). Losowanie płatności przed wyprodukowaniem
      // many kończy się odrzuceniem komendy, więc losujemy spośród komend
      // wykonywalnych OD RAZU (auto-mana: pula + nietapnięte lądy); aktywacja
      // źródła nadal może wypaść i odblokuje płatność w kolejnej decyzji.
      const autoUnits = autoManaUnits(view);
      const autoMana = autoUnits.length;
      const maAktywacjeMany = view.legalCommands.some((cmd) => cmd.type === 'activate_ability');
      // N (rozszerzenie kontraktu K na rzuty): oferta castu może opierać
      // się na manie z ręcznej aktywacji (poświęcenie Sciona, CR 605.3a).
      // Losowanie takiego castu bez uprzedniej produkcji kończy się
      // odrzuceniem — losujemy spośród wykonywalnych od razu; aktywacja
      // źródła może wypaść i cast odblokuje się w kolejnej decyzji. Koszt
      // liczmy z obiektu widoku (`manaCost` = MV; komendy X/fireball niosą
      // własny `cost`). Bez aktywacji many w ofercie ogniwa filter śpi.
      const CASTY = new Set(['cast_permanent', 'cast_spell', 'cast_cleave',
        'cast_escape', 'cast_flashback', 'cast_adventure', 'cast_adventure_creature']);
      const wykonywalne = view.legalCommands.filter((cmd) => {
        if (!maAktywacjeMany) return true;
        if ((cmd.type === 'resolve_counter_pay_choice' || cmd.type === 'resolve_ward_pay_choice')
          && cmd.pay === true && (cmd.cost ?? 0) > autoMana) return false;
        if (CASTY.has(cmd.type) && castBeyondAutoMana(view, cmd, autoUnits)) return false;
        if (triggerPaymentBeyondAuto(view, cmd, autoUnits)) return false;
        return true;
      });
      const pool = allowConcede
        ? wykonywalne
        : wykonywalne.filter((cmd) => cmd.type !== 'concede');
      if (!pool.length) throw new Error('Widok nie zawiera legalnych komend poza kapitulacją');
      // Wirtualna pełna lista: zachowana waga rzutu i jedna próbka RNG,
      // ale bez materializowania podziałów. Unranking wylicza tylko wybór.
      // Cele i podział to osobne wymiary jednego rzutu: waga = iloczyn liczb
      // (arytmetyka na deskryptorach), wybór = dwa niezależne indeksy.
      const divisionsOf = cmd => cmd.divisionChoice ? divisionCommandCount(cmd) : 1;
      const countOf = cmd => cmd.targetChoice ? targetCommandCount(cmd) * divisionsOf(cmd) : divisionCommandCount(cmd);
      const total = pool.reduce((n, cmd) => n + countOf(cmd), 0);
      let rank = Math.floor(rng() * total), chosen;
      for (const cmd of pool) {
        const count = countOf(cmd);
        if (rank >= count) {rank -= count; continue;}
        const targetCount = cmd.targetChoice ? targetCommandCount(cmd) : 1;
        const divisionRank = cmd.targetChoice ? Math.floor(rank / targetCount) : rank;
        chosen = cmd.targetChoice ? targetCommandAt(cmd, rank % targetCount) : divisionCommandAt(cmd, rank);
        if (!chosen && cmd.targetChoice) {
          // Pozycja wirtualnej listy łamie ograniczenie deskryptora (powtórzony
          // cel w jednym słowie „target”, inny grób): losowanie per pozycja
          // spośród elementów pasujących do już wybranych; bez pasującego —
          // cel ziarna. Bez wyliczania krotek.
          const d = cmd.targetChoice;
          const targets = targetSelectionVector(d, [...cmd.targets]);
          for (let i = 0; i < targets.length; i++) {
            const fitting = [...targetSlotPool(d, i, targets), ...(d.optional?.[i] ? [null] : [])]
              .filter((id) => targetPrefixFits(d, [...targets.slice(0, i), id]));
            if (fitting.length) targets[i] = fitting[Math.floor(rng() * fitting.length)];
          }
          chosen = targetCommandForSelection(cmd, targets) ?? targetCommandForSelection(cmd, cmd.targets);
        }
        // Cele i podział to osobne wybory (CR 601.2c, 601.2d): po celach
        // losujemy podział z jego własnej wirtualnej listy.
        if (cmd.targetChoice && chosen?.divisionChoice) {
          chosen = divisionCommandAt(chosen, divisionRank) ?? chosen;
        }
        break;
      }
      if (chosen?.discardChoice) {
        // Koszt „discard N” (ziarno + pula): częściowe tasowanie Fishera-Yatesa
        // daje jednostajnie każdy N-podzbiór bez wyliczania kombinacji.
        const ids = [...chosen.discardChoice.candidateIds];
        const count = chosen.discardChoice.count;
        for (let i = 0; i < count && i < ids.length; i++) {
          const j = i + Math.floor(rng() * (ids.length - i));
          [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        chosen = discardCommandForSelection(chosen, ids.slice(0, count)) ?? chosen;
      }
      if (chosen?.sacrificeChoice) {
        // Ofiary per kolor: losowanie per pozycja spośród stworów pasujących
        // do już wybranych (bez wyliczania trójek); bez pasującego — ziarno.
        const d = chosen.sacrificeChoice;
        const picked = [];
        for (let i = 0; i < d.slots.length; i++) {
          const fitting = targetSlotPool(d, i, picked).filter((id) => targetPrefixFits(d, [...picked, id]));
          if (!fitting.length) break;
          picked.push(fitting[Math.floor(rng() * fitting.length)]);
        }
        const {sacrificeChoice, ...seedCommand} = chosen;
        chosen = sacrificeCommandForSelection(chosen, picked) ?? seedCommand;
      }
      if (chosen?.paymentChoice) {
        // Convoke/improvise (ziarno + pula): losowa liczność 1..max i częściowe
        // tasowanie Fishera-Yatesa — losowy zbiór źródeł bez wyliczania
        // podzbiorów. Jedno sprawdzenie (koszt pasuje, reszta w automacie);
        // inaczej ziarno silnika.
        const d = chosen.paymentChoice;
        const ids = d.candidates.map((c) => c.id);
        const count = 1 + Math.floor(rng() * d.max);
        for (let i = 0; i < count && i < ids.length; i++) {
          const j = i + Math.floor(rng() * (ids.length - i));
          [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        const built = paymentCommandForSelection(chosen, ids.slice(0, count));
        const {paymentChoice, ...seedCommand} = chosen;
        chosen = built && !castBeyondAutoMana(view, built) ? built : seedCommand;
      }
      if (chosen.type === 'resolve_surveil' && view.pendingSurveil?.playerId === view.playerId
        && Array.isArray(view.pendingSurveil.cards)) {
        // Jedno ziarno nie znaczy „zawsze keep-all”. Tasowanie + losowa
        // granica daje jednostajnie wszystkie (N+1)! partycje/kolejności,
        // bez ich materializowania. Odczyt wyłącznie z jawnego descriptoru.
        const ids = view.pendingSurveil.cards.map(card => card.id);
        for (let i = ids.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        const cut = Math.floor(rng() * (ids.length + 1));
        return {...chosen, millIds: ids.slice(0, cut), topOrder: ids.slice(cut)};
      }
      if (chosen.type === 'resolve_proliferate' && view.pendingProliferate?.playerId === view.playerId
        && Array.isArray(view.pendingProliferate.candidateIds)) {
        // Ziarna to nie komplet: każdy kandydat wchodzi niezależnie z p=1/2,
        // czyli jednostajnie po wszystkich podzbiorach bez ich wyliczania.
        const targetIds = view.pendingProliferate.candidateIds.filter(() => rng() < 0.5);
        const {targetIds: _seed, ...base} = chosen;
        return targetIds.length ? {...base, targetIds} : base;
      }
      if (chosen.type === 'resolve_scry' && view.pendingScry?.playerId === view.playerId
        && Array.isArray(view.pendingScry.cards)) {
        // Scry to samo ziarno (CR 701.22a: spód i wierzch „in any order”):
        // tasowanie + granica daje każdy podział i obie kolejności bez
        // materializowania wariantów.
        const ids = view.pendingScry.cards.map(card => card.id);
        for (let i = ids.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        const cut = Math.floor(rng() * (ids.length + 1));
        const {bottomIds: _seedBottom, topOrder: _seedTop, ...base} = chosen;
        const bottomIds = ids.slice(0, cut);
        const topOrder = ids.slice(cut);
        return {...base, ...(bottomIds.length ? {bottomIds} : {}), ...(topOrder.length ? {topOrder} : {})};
      }
      return chosen;
    },
  });
}
