// Decyzja właściciela (2026-12-04, druga uwaga): bot nie porównuje wariantów
// deklaracji walki — w śladzie jest tylko JEDNA zbudowana deklaracja. Testy,
// które mierzą wycenę KONKRETNEGO wariantu (np. „block[a33<tok0]"), pytają
// o nią wprost przez `bot.scoreOf(view, cmd)`; ślad zostaje źródłem dla
// opcji, które bot faktycznie rozważył (te same liczby co dotąd).

/** Etykieta śladu (`attack[a,b]`, `block[a<b+c d<e]`) → komenda albo null. */
export function commandFromLabel(label, playerId) {
  const attack = /^attack\[(.*)\]$/.exec(label);
  if (attack) {
    return { type: 'declare_attackers', playerId, attackerIds: attack[1] ? attack[1].split(',') : [] };
  }
  const block = /^block\[(.*)\]$/.exec(label);
  if (block) {
    const assignments = {};
    for (const part of block[1].split(' ').filter(Boolean)) {
      const [attackerId, blockers] = part.split('<');
      assignments[attackerId] = blockers.split('+');
    }
    return { type: 'declare_blockers', playerId, assignments };
  }
  return null;
}

/**
 * Wycena wariantu po etykiecie: z śladu, jeśli bot go rozważał, inaczej
 * `bot.scoreOf` dla komendy zbudowanej z etykiety. Zwraca `{ cmd, score }`
 * albo undefined (etykieta nieznana).
 */
export function variantOption(bot, view, options, label) {
  const found = options.find((o) => o.cmd === label);
  if (found) return found;
  const cmd = commandFromLabel(label, view.playerId);
  return cmd ? { cmd: label, score: bot.scoreOf(view, cmd) } : undefined;
}

/** Mapa „etykieta → wynik” ze śladu, z dopowiedzeniem wariantów walki przez `scoreOf`. */
export function scoresWithVariants(bot, view, options) {
  const base = {};
  for (const o of options ?? []) if (o) base[o.cmd] = o.score;
  return new Proxy(base, {
    get(target, key) {
      if (typeof key !== 'string' || key in target) return target[key];
      return variantOption(bot, view, [], key)?.score;
    },
  });
}
