// PMSSB-94 (Batch 77) — lustro: domyślne parametry vs wszystkie pokrętła
// F1–F6 na 0, talie zawierające karty findingów. Mała próba; NIE dowód siły
// gry, tylko kontrola, że poprawki nie psują partii (brak niedokończonych,
// brak wyjątków). Uruchomienie: node tools/pmssb94-batch77-lustro.mjs
import { mirrorEval } from './mirror-eval.mjs';

const WYLACZONE = {
  colorlessCastRewardLeadOn: 0, regenSacrificeSwapCapOn: 0, graveyardReturnLastingOn: 0,
  lethalDrainOverridesLibraryFloorOn: 0, subtypeGraveyardConditionOn: 0,
  wipeSaveEtbWeight: 0, attackStealEquipmentPumpOn: 0,
};
const TALIE = ['zendikar-wu', 'alara', 'dominaria-ub', 'lorwyn', 'ravnica-wur', 'mirrodin-brg'];
const wynik = {};
for (const talia of TALIE) {
  wynik[talia] = mirrorEval({ paramsA: {}, paramsB: WYLACZONE, decks: [talia], seedsCount: 2, seedBase: 9440 });
}
console.log(JSON.stringify(wynik, null, 2));
