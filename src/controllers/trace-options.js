/**
 * Decyzja właściciela (2026-12-04, „Wszystkie te miejsca napraw”): bot nie
 * porównuje wariantów celów — ziarno zastępuje JEDNA komenda zbudowana z
 * kryterium per element. Wartości kryterium dla elementów pul (jedna pozycja
 * zmieniona) bot zapisuje w śladzie jako `elements`. Sondy i testy wyceny
 * celów czytają je obok `options` (opcje decyzji mają pierwszeństwo przy tej
 * samej etykiecie) — to wycena elementów, nie lista konkurujących ofert.
 */
export function traceOptions(entry) {
  const options = [...(entry?.options ?? [])];
  const seen = new Set(options.map((o) => o?.cmd));
  for (const [cmd, score] of Object.entries(entry?.elements ?? {})) {
    if (!seen.has(cmd)) options.push({ cmd, score, element: true });
  }
  return options;
}
