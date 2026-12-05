import { targetCommandForSelection } from '../../src/protocol/target-choice.js';
// Wspólny odczyt śladu (opcje + elementy pul) — jedno źródło w src.
import { traceOptions } from '../../src/controllers/trace-options.js';
export { traceOptions };

/**
 * Mapa „etykieta → wynik” dla testów wyceny: opcje decyzji i elementy pul
 * ze śladu, a etykieta spoza śladu (`typ(obiekt->a+b)`, pusta pozycja =
 * null) jest budowana z ziarna oferty i wyceniana wprost (`bot.scoreOf`) —
 * jedna wskazana komenda, bez listy krotek.
 */
export function scoresOf(entry, bot, view) {
  const base = Object.fromEntries(traceOptions(entry).map((o) => [o.cmd, o.score]));
  return new Proxy(base, {
    get(target, label) {
      if (typeof label !== 'string' || label in target) return target[label];
      const m = /^([a-z_]+)\(([^>]+?)->(.*)\)$/.exec(label);
      if (!m || !bot?.scoreOf || !view) return undefined;
      const seed = (view.legalCommands ?? []).find((c) => c.type === m[1] && c.objectId === m[2] && c.targetChoice);
      if (!seed) return undefined;
      const cmd = targetCommandForSelection(seed, m[3].split('+').map((x) => (x === '' ? null : x)));
      return cmd ? bot.scoreOf(view, cmd) : undefined;
    },
  });
}
