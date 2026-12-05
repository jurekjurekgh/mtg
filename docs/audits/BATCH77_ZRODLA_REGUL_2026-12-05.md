# Batch 77 (686–696) — źródła reguł i rulingów (ADR 0028/0030)

Pobrano 2026-12-05 w sesji `arena/8648b592-mtg` (PR #195). Bash nie ma
egressu do Scryfalla (`curl` → kod 000), więc druki i rulingi pobrano
narzędziem `fetch_page` z dokładnie tych adresów, a pola przepisano do
`docs/cards/scryfall-<id>.json` (znormalizowany wycinek jednego druku —
pole `weryfikacja` w każdym pliku). CR: mirror
`nwgarne/mtg-data/rules/cr-raw.txt` przez `gh api` (raw), 976 151 B,
SHA-256 `d7cdcc11f2b7ab88b1164791dd0cafb6bf0c4e1f0863e0ee6abca2d3a7fb7674`
— identyczny z wydaniem cytowanym w audytach PR #190/#192/#193. Nie
twierdzimy, że porównano cały mirror z oficjalnym plikiem WotC.

## Druki (źródło = `named?exact=…&set=…`)

| Art | Snapshot | Druk | Koszt / typ | Rulings |
|---|---|---|---|---|
| 686 | `scryfall-dawnhand-eulogist.json` | ECL #99 | `{3}{B}` Creature — Elf Warlock 3/3 | 0 (pusta lista) |
| 687+688 | `scryfall-drowner-of-truth.json` | MH3 #253, `layout: modal_dfc` | front `{5}{G/U}{G/U}` Creature — Eldrazi 7/6 (devoid, bezbarwny); tył Land | 12 |
| 689 | `scryfall-ogre-geargrabber.json` | SOM #99 | `{4}{R}{R}` Creature — Ogre Warrior 4/4 | 4 |
| 690 | `scryfall-skeletal-kathari.json` | ALA #88 | `{4}{B}` Creature — Bird Skeleton 3/2 | 1 |
| 691 | `scryfall-bone-splinters-bfz.json` | BFZ #105 | `{B}` Sorcery | 2 |
| 692 | `scryfall-oscorp-research-team.json` | SPM #40 | `{3}{U}` Creature — Human Scientist 1/5 | 0 |
| 693 | `scryfall-retrofitted-transmogrant.json` | MH3 #106 | `{B}` Artifact Creature — Zombie 1/1 | 0 |
| 694 | `scryfall-aim-for-the-head.json` | VOW #92 | `{2}{B}` Sorcery | 1 |
| 695 | `scryfall-time-wipe.json` | TDC #308 | `{2}{W}{W}{U}` Sorcery | 2 |
| 696 | `scryfall-harvesttide-sentry.json` | MID #186 | `{1}{G}` Creature — Human Warrior 3/1 | 6 |

Drowner of Truth i Drowned Jungle to **dwie twarze jednej karty MDFC**
(`modal_dfc`), nie dwie karty. Token Eldrazi Spawn
(`token_eldrazi_spawn`, 0/1, „Sacrifice this creature: Add {C}.") już jest
w katalogu — nie mnożyć definicji.

Bone Splinters istnieje w katalogu jako druk **ALA** (`bone-splinters`,
art 136, plan Alara). Nowy wpis to **drugi druk** BFZ (art 691, plan
Zendikar) — konwencja repo dla drugich druków: osobne id z sufiksem setu
(`curate-stx`, `negate-m15`, `phyrexian-rager-apc`), pin M197/K3.

## Rulingi istotne dla implementacji (dosłownie, WotC)

- **Drowner of Truth** (2024-06-07): „Drowner of Truth's triggered ability
  will resolve before Drowner of Truth does. If Drowner of Truth is
  countered or otherwise leaves the stack in response to that triggered
  ability, the triggered ability will still resolve as normal." /
  „To determine whether it is legal to play a modal double-faced card,
  consider only the characteristics of the face you're playing…" /
  „The mana value of a modal double-faced card is based on the
  characteristics of the face that's being considered. On the stack or the
  battlefield, consider whichever face is up. In all other zones, consider
  only the front face." / „A modal double-faced card can't be transformed…"
  / „A card with devoid is just colorless." / „Devoid works in all zones."
  / „If an effect allows you to put a card with particular characteristics
  onto the battlefield without instructing you to play or cast it, you
  consider only the characteristics of a modal double-faced card's front
  face… an effect that lets you return a land card from your graveyard to
  your hand won't let you return Garden of Freyalise…" (pełna lista w
  snapshocie).
- **Ogre Geargrabber** (2011-01-01): „If the targeted Equipment can't be
  attached to Ogre Geargrabber for some reason, you'll still gain control of
  it until end of turn." / „Any ability of the targeted Equipment that
  triggers 'whenever equipped creature attacks' won't trigger." / „The
  delayed triggered ability ('When you lose control of that Equipment,
  unattach it') triggers the next time you lose control of the Equipment
  for any reason… The Equipment will become unattached from whatever
  creature it happens to be attached to at that time. It doesn't matter if
  Ogre Geargrabber is still on the battlefield." / „…control-changing effect
  ends during the cleanup step… this causes the delayed triggered ability to
  trigger. It goes on the stack and players can respond… then, once that
  cleanup step ends, another one begins."
- **Skeletal Kathari** (2008-10-01): „You may sacrifice Skeletal Kathari to
  pay for its own regeneration ability. If you do, however, it won't
  regenerate."
- **Bone Splinters** (2022-09-09): „You must sacrifice exactly one creature
  to cast this spell…" / „Once you begin to cast Bone Splinters, no player
  may take actions until you're done."
- **Aim for the Head** (2021-11-19): „If the target opponent only has one
  card in hand, they will exile that card."
- **Time Wipe** (2019-05-03): „You chose which creature to return to its
  owner's hand while Time Wipe is resolving. No player may take any actions
  between the time you choose the creature to return and the time other
  creatures are destroyed." / „If you control no creatures, you simply
  destroy all creatures."
- **Harvesttide Sentry** (2021-09-24): różne moce = różne liczby; „checks
  your creatures' powers both when it triggers and as it tries to resolve";
  „Once its ability resolves, removing one of the creatures with different
  powers won't allow a player to block…"; „The blocking restriction is
  applied only when blockers are declared… reducing that creature's power
  won't make Harvesttide Sentry unblocked."

## CR (dosłownie, mirror jak wyżej)

- **712.6a** „While a double-faced card is outside the game or in a zone
  other than the battlefield or stack, it has only the characteristics of
  its front face."
- **712.6e** „While a modal double-faced spell is on the stack or a modal
  double-faced permanent is on the battlefield, it has only the
  characteristics of the face that's up."
- **712.8b** „A player casting a modal double-faced card … as a spell
  chooses which face they are casting before putting it onto the stack."
- **712.8c** „Only the face that will be face up on the stack is evaluated
  to determine if it can be cast. Only that face is considered to be put
  onto the stack."
- **712.9** „A player playing a modal double-faced card … as a land chooses
  one of its faces that's a land before putting it onto the battlefield. It
  enters the battlefield with that face up. See rule 305, 'Lands.'"
- **712.10** „By default, a resolving double-faced spell that becomes a
  permanent is put onto the battlefield with the same face up that was face
  up on the stack."
- **712.11** „A double-faced card put onto the battlefield from a zone other
  than the stack enters the battlefield with its front face up by default."
- **305.2** „A player can normally play one land during their turn;
  however, continuous effects may increase this number."
- **702.114a** „Devoid is a characteristic-defining ability. 'Devoid' means
  'This object is colorless.' This ability functions everywhere, even
  outside the game."
- **107.4e** „…A hybrid symbol such as {W/U} can be paid with either white
  or blue mana… A hybrid mana symbol is all of its component colors."
- **106.1b** „There are six types of mana: white, blue, black, red, green,
  and colorless."
- **601.2i** „…then the spell becomes cast. Any abilities that trigger when
  a spell is cast or put onto the stack trigger at this time."
- **113.6k** „A trigger condition that can't trigger from the battlefield
  functions in all zones it can trigger from."
- **603.4** „A triggered ability may read 'When/Whenever/At [trigger
  event], if [condition], [effect].' When the trigger event occurs, the
  ability checks whether the stated condition is true. The ability triggers
  only if it is; otherwise it does nothing. If the ability triggers, it
  checks the stated condition again as it resolves…" (intervening if —
  Drowner of Truth, Harvesttide Sentry).
- **608.2c** „The controller of the spell or ability follows its
  instructions in the order written…" (Dawnhand: „mill three cards. Then if
  there is an Elf card…" — warunek EFEKTU czytany PO millu, nie
  intervening-if; Time Wipe: zwrot, potem zniszczenie).
- **702.73a** „Changeling is a characteristic-defining ability.
  'Changeling' means 'This object is every creature type.' This ability
  works everywhere, even outside the game." (karta z changelingiem w grobie
  JEST „Elf card").
- **205.3m** „Creatures and kindreds share their lists of subtypes; these
  subtypes are called creature types…" („target Zombie" = permanent z
  typem stwora Zombie).
- **301.5d** „An Equipment's controller is separate from the equipped
  creature's controller; the two need not be the same…"
- **301.5c** „…An Equipment that equips an illegal or nonexistent permanent
  becomes unattached from that permanent but remains on the battlefield."
- **603.7b** „A delayed triggered ability will trigger only once—the next
  time its trigger event occurs—unless it has a stated duration…"
- **514.3a** „…If so, those state-based actions are performed, then those
  triggered abilities are put on the stack, then the active player gets
  priority… Once the stack is empty and all players pass in succession,
  another cleanup step begins." (Geargrabber: unattach w cleanup).
- **509.1b** „The defending player checks each creature they control to see
  whether it's affected by any restrictions … If any restrictions are being
  disobeyed, the declaration of blockers is illegal." (Harvesttide: próg
  mocy blokera tylko przy deklaracji).
- **701.19a** „…'Regenerate [permanent]' means 'The next time [permanent]
  would be destroyed this turn, instead remove all damage marked on it and
  its controller taps it. If it's an attacking or blocking creature, remove
  it from combat.'"
- **701.8a/b** „To destroy a permanent, move it from the battlefield to its
  owner's graveyard." / „…If a permanent is put into its owner's graveyard
  for any other reason, it hasn't been 'destroyed.'"
- **608.2b** — cel nielegalny przy rozstrzyganiu nie jest dotknięty efektem
  (Aim for the Head, Geargrabber, Bone Splinters).
- **400.7** „An object that moves from one zone to another becomes a new
  object with no memory of, or relation to, its previous existence…"
  (Transmogrant z grobu, Drowned Jungle po opuszczeniu pola = karta frontu).

### E5 — Ogre Geargrabber (dosłownie, `cr-raw.txt` mirror jak wyżej)

- **301.5c** „…An Equipment can't equip itself. An Equipment that equips an
  illegal or nonexistent permanent becomes unattached from that permanent
  but remains on the battlefield…"
- **301.5d** „An Equipment's controller is separate from the equipped
  creature's controller; the two need not be the same. Changing control of
  the creature doesn't change control of the Equipment, and vice versa…"
  (przejęty sprzęt zostaje przypięty do wrogiego stwora, dopóki nie zadziała
  przypięcie do Geargrabbera).
- **701.3b** „If an effect tries to attach an Aura, Equipment, or
  Fortification to an object or player it can't be attached to, the Aura,
  Equipment, or Fortification doesn't move. If an effect tries to attach …
  to the object or player it's already attached to, the effect does
  nothing…" (ruling 1: kontrola i tak przejęta; ochrona przed artefaktami
  albo brak Geargrabbera na polu = sprzęt się nie rusza, bez wyjątku).
- **701.3c** — przypięcie do innego obiektu daje nowy timestamp.
- **701.3d** „To 'unattach' an Equipment from a creature means to move it
  away from that creature so the Equipment is on the battlefield but is not
  equipping anything…"
- **603.7b** „A delayed triggered ability will trigger only once—the next
  time its trigger event occurs—unless it has a stated duration…"
  (ruling 3: PIERWSZA utrata kontroli, niezależnie od Geargrabbera).
- **603.7c** „…if that object is no longer in the zone it's expected to be
  in at the time the delayed triggered ability resolves, the ability won't
  affect it…" (sprzęt poza polem → wpis gaśnie).
- **514.2** „…all damage marked on permanents … is removed and all 'until end
  of turn' and 'this turn' effects end…"
- **514.3a** „…checks to see if any state-based actions would be performed
  and/or any triggered abilities are waiting to be put onto the stack … then
  the active player gets priority… Once the stack is empty and all players
  pass in succession, another cleanup step begins." (ruling 4).
- **506.4** — permanent zostaje usunięty z walki, gdy „its controller or
  protector changes" (bareControl woła `removeFromCombat`, jak wariant z haste).
- **508.2b** — triggery ataku idą na stos, zanim aktywny gracz dostanie
  priorytet (ruling 2: „whenever equipped creature attacks" przejętego
  sprzętu już nie odpali — atak został zadeklarowany wcześniej).

### E6 — Drowner of Truth // Drowned Jungle (dosłownie, `cr-raw.txt` mirror jak wyżej)

Uzupełnienie cytatów 712.x/601.2i/113.6k/603.4/702.114a z sekcji „CR" wyżej:

- **712.3** „Modal double-faced cards have a Magic card face on each side.
  These faces are usually independent from one another…" (pole `modalBackFace`
  frontu + `modalFaces {front, back}` na obiekcie gry).
- **712.3b** „A modal double-faced card's back face is marked by a back-face
  symbol in its upper left corner…" (tył `support.status: 'back'`).
- **712.4** „Players who are allowed to look at a double-faced card may look
  at both sides of that card." (ręka: `modalBack` w `playerView`; pole:
  `transformToCardId` = druga twarz).
- **712.6c** „While a double-faced permanent has its front face up, it has
  only the characteristics of its front face."
- **202.3a** „The mana value of an object with no mana cost is 0, unless that
  object is the back face of a nonmodal double-faced permanent or spell, or it
  is a melded permanent." (Drowned Jungle na polu: MV 0).
- **305.2** „A player can normally play one land during their turn; however,
  continuous effects may increase this number." (zagranie tyłem zużywa land
  drop; ta sama akcja specjalna `play_land` z `face: 'back'`).
- **106.1b** „There are six types of mana: white, blue, black, red, green, and
  colorless." / **107.4c** „The colorless mana symbol {C} is used to represent
  one colorless mana…" (wydanie jednostki bezbarwnej księguje się znacznikiem
  `'C'` w `manaColorsSpent`; to nie kolor — `countColorsOfManaSpent` i Adamant
  liczą wyłącznie WUBRG).

Decyzje projektowe (bez nazw kart, ADR 0002): auto-płatność nadal nigdy nie
poświęca (Spawn „Sacrifice: Add {C}" aktywuje gracz/bot przed rzutem — ten sam
kontrakt co dotąd, `paymentReachableMana`); generator talii liczy hybrydę
`{G/U}` do pierwszego koloru pary w WUBRG (`coloredPips`, M389), więc
bezbarwny (devoid) Drowner trafił do `zendikar-wu` (talia 26/9/17).
