/**
 * Protokół komunikacji z silnikiem.
 *
 * Te czwarte kontrakty są jedynym kanałem, przez który kontrolery (boty, UI)
 * rozmawiają z engine; żaden konsument nie mutuje GameState bezpośrednio.
 * Wszystkie fabryki walidują wejście i zwracają zamrożone obiekty.
 *
 * @typedef {{ type: string, playerId: string, [key: string]: unknown }} Command
 *   Intencja gracza — jedyna droga zmiany stanu (np. play_land, declare_attackers).
 *   resolve_discard_choice: cardId (legacy/pojedynczo) albo cardIds (pełny
 *   wybór N różnych instancji); liczba dla UI w PlayerView.pendingDiscardChoice.
 * @typedef {{ type: string, [key: string]: unknown }} Event
 *   Fakt, który zaszedł w engine (np. object_moved, player_lost). Zdarzenia
 *   trafiają do state.events i do wyniku execute.
 * @typedef {{ id: string, type: string, options: unknown[] }} ChoiceRequest
 *   Otwarty wybór, gdy komenda wymaga parametrów (cel, tryb, X). Obecnie
 *   żadna komenda go nie wymaga; mechanizm czeka na pierwszą kartę z celowaniem.
 * @typedef {{ playerId: string, status: string, winnerId: string|null,
 *   players: Array<{id: string, name: string, life: number}>, turn: object,
 *   zones: object, legalCommands: Command[] }} PlayerView
 *   Projekcja stanu dla jednego gracza bez ukrytych informacji (FoW);
 *   legalCommands to kompletne, gwarantowanie akceptowalne działania gracza.
 */

export const COMMAND_TYPES = Object.freeze(['pass_priority', 'move_object', 'draw_card', 'play_land', 'tap_for_mana', 'plot_card', 'suspend_card', 'warp_card', 'cast_permanent', 'cast_spell', 'cast_cleave', 'cast_escape', 'cast_flashback', 'cast_adventure', 'cast_adventure_creature', 'activate_ability', 'declare_attackers', 'declare_blockers', 'resolve_combat', 'resolve_scry', 'resolve_backup', 'resolve_surveil', 'resolve_clash_choice', 'resolve_room_target', 'resolve_undercity_route', 'resolve_fabricate', 'resolve_sacrifice_choice', 'resolve_food_choice', 'resolve_amass_choice', 'resolve_discover_choice', 'resolve_explore_choice', 'resolve_craft_exile', 'resolve_hand_creature', 'resolve_devour_choice', 'resolve_endure_choice', 'resolve_delirium_target', 'resolve_mentor_target', 'resolve_graveyard_top_choice', 'resolve_legend_choice', 'resolve_discard_choice', 'resolve_hand_top_choice', 'resolve_land_type_choice', 'resolve_library_placement', 'resolve_search_choice', 'resolve_pay_or_sacrifice', 'resolve_optional_pay_choice', 'resolve_counter_pay_choice', 'resolve_ward_pay_choice', 'resolve_trigger_target', 'resolve_trigger_order', 'resolve_optional_trigger_choice', 'resolve_moonlit_choice', 'resolve_mulligan_choice', 'resolve_mulligan_bottom_choice', 'resolve_proliferate', 'resolve_reveal_order', 'resolve_damage_target', 'resolve_modal_choice', 'resolve_riot_choice', 'resolve_redirect_choice', 'resolve_fertile_thicket', 'resolve_springbloom', 'resolve_color_choice', 'resolve_index_choice', 'resolve_damage_assignment', 'resolve_optional_draw', 'resolve_exploit_choice', 'resolve_reveal_exile_hand', 'resolve_reveal_exile_grave', 'resolve_look_top_choice', 'resolve_manifest_dread', 'turn_manifest_face_up', 'turn_cloak_face_up', 'resolve_satyr_look_choice', 'resolve_epic_choice', 'resolve_suspend_cast', 'resolve_rebound_cast', 'resolve_enter_as_copy', 'resolve_destroy_equipment_choice', 'resolve_optional_spell_effect', 'resolve_copy_targets', 'resolve_opponent_target', 'resolve_reveal_choice', 'resolve_madness_cast', 'resolve_damage_division', 'resolve_grave_free_cast', 'resolve_exile_cast', 'resolve_replacement_choice', 'resolve_escape_exile', 'resolve_delve_exile', 'resolve_hand_free_cast',
  // Audyt PR #130 (znalezisko D, CR 303.4f): wybór gospodarza aury wracającej
  // z grobu, gdy legalnych gospodarzy jest więcej niż jeden.
  'resolve_aura_host',
  // M431 (uwaga z gry właściciela 2026-09-25, CR 502.3): wybór kontrolera w
  // kroku odkręcania — „You may choose not to untap\". Komenda nosi JAWNY
  // zestaw pozostawionych w tapie ({ keepTappedIds }); pusty zestaw = pełny
  // standard CR (odkręcamy wszystko).
  'resolve_untap_choice', 'concede']);
export const EVENT_TYPES = Object.freeze(['game_created', 'object_moved', 'card_drawn', 'damage_dealt', 'life_changed', 'mana_changed', 'land_played', 'mana_produced', 'permanent_cast', 'spell_cast', 'spell_resolved', 'stats_modified', 'mass_stats_modified', 'attackers_declared', 'blockers_declared', 'damage_marked', 'shield_consumed', 'umbra_armor_applied', 'exile_if_dies_marked', 'gain_life_if_dies_marked', 'destroy_pair_color_check', 'creature_destroyed', 'object_tapped', 'object_untapped', 'turn_started', 'player_lost', 'priority_passed', 'step_advanced', 'player_conceded', 'command_rejected', 'ability_activated', 'ability_triggered', 'token_created', 'token_ceased_to_exist', 'counter_added', 'counter_removed', 'object_flipped', 'object_transformed', 'permanent_sacrificed', 'scry_started', 'scry_resolved', 'surveil_started', 'surveil_resolved', 'initiative_taken', 'ventured_into_undercity', 'undercity_route_required', 'undercity_route_chosen', 'fabricate_choice_required', 'fabricate_resolved', 'clash_resolved', 'clash_choice_resolved', 'object_goaded', 'object_detained', 'hexproof_granted', 'room_target_required', 'room_target_resolved', 'sacrifice_choice_required',
  'reflexive_sacrifice_required', 'reflexive_sacrifice_resolved', 'reflexive_sacrifice',
  // M361/B2 (ZŁOTO, Talion's Messenger): refleks „when you discard this way".
  'reflexive_discard',
  // Batch 58/B6 (Prishe's Wanderings): refleks „when you search your library
  // this way" — zdolność na stosie PO przeszukaniu (ruling FIN 2025-06-06).
  'reflexive_search',
  'aura_spell_cast', 'permanent_entered_battlefield', 'object_attached', 'object_detached', 'card_revealed', 'library_searched',
  // Batch 59 (Memory's Journey): tasowanie biblioteki BEZ przeszukania —
  // osobne zdarzenie, bo `library_searched` opisuje szukanie („bez trafienia").
  'library_shuffled', 'backup_resolved', 'keyword_granted', 'permanent_animated', 'poison_counters_added', 'energy_counters_added', 'energy_counters_paid', 'rad_counters_added', 'rad_counters_removed', 'permanent_put_into_graveyard', 'card_discarded', 'card_milled', 'card_put_into_graveyard_from_library', 'card_plotted', 'card_suspended', 'time_counter_removed', 'land_type_changed', 'control_changed', 'object_exiled', 'spell_countered', 'cant_block_granted', 'turn_cant_block', 'cant_be_blocked_granted', 'food_choice_required', 'food_choice_resolved', 'amass_choice_required', 'amass_choice_resolved', 'discover_started', 'discover_resolved', 'explore_choice_required', 'explore_resolved', 'craft_exile_required', 'permanent_destroyed', 'hand_creature_choice_required', 'hand_creature_choice_resolved', 'damage_prevented', 'damage_fizzled', 'damage_prevention_started', 'damage_shield_created', 'regeneration_shield_added', 'permanent_regenerated', 'permanent_animation_ended', 'permanent_removed_from_combat', 'station_status_changed', 'cant_be_regenerated_set', 'saga_chapter_fired', 'opponents_lands_tapped', 'delayed_trigger_armed', 'devour_choice_required', 'devour_choice_resolved', 'discard_choice_required', 'discard_choice_resolved', 'hand_top_choice_required', 'hand_top_choice_resolved', 'land_type_choice_required', 'land_type_choice_resolved', 'library_placement_required', 'library_placement_resolved', 'search_choice_required', 'search_choice_resolved', 'pay_or_sacrifice_required', 'pay_or_sacrifice_resolved', 'optional_pay_required', 'optional_pay_resolved', 'counter_pay_required', 'ward_choice_required', 'ward_pay_resolved', 'counter_pay_resolved', 'trigger_target_required', 'trigger_target_resolved', 'trigger_resolved', 'optional_trigger_required', 'optional_trigger_resolved', 'mulligan_choice_resolved', 'mulligan_taken', 'mulligan_bottom_required', 'mulligan_bottom_resolved', 'game_started', 'untap_choice_required', 'untap_choice_resolved', 'moonlit_choice_required', 'moonlit_choice_resolved', 'endure_choice_required', 'endure_choice_resolved', 'delirium_target_required', 'delirium_target_resolved', 'mentor_target_required', 'mentor_target_resolved', 'graveyard_top_choice_required', 'graveyard_top_choice_resolved', 'legend_rule_choice_started', 'legend_rule_resolved', 'proliferate_started', 'proliferate_resolved', 'proliferate_target_resolved', 'proliferated', 'reveal_started', 'reveal_order_resolved', 'damage_target_required', 'damage_target_resolved', 'cards_milled', 'modal_trigger_required', 'modal_trigger_resolved', 'riot_choice_required', 'riot_choice_resolved', 'speed_changed', 'turned_face_up', 'redirect_choice_required', 'redirect_choice_resolved', 'players_lost_life_fraction', 'became_subtype', 'reveal_choice_required', 'reveal_choice_resolved', 'spell_discount_armed', 'madness_ready_required', 'madness_declined', 'damage_division_required', 'damage_division_resolved', 'grave_free_cast_required', 'grave_free_cast_resolved', 'escape_exile_required', 'escape_exile_resolved',
    // Batch 57/B4 (Delve, CR 702.66): deklaracja rzutu z delve + domknięcie
    // kosztu (rodzina decyzji Escape z liczbą ZMIENNĄ).
    'delve_exile_required', 'delve_exile_resolved',
    // Batch 57/B6a (Baral and Kari Zev, ruling TDC 2023-04-14): darmowy rzut
    // czaru z ręki w oknie zdolności („first instant or sorcery each turn").
    'hand_free_cast_required', 'hand_free_cast_resolved',
    // Audyt PR #130 (znalezisko D, CR 303.4f + ruling OTJ 2024-04-12): aura
    // wracająca z grobu WYBIERA zaczarowany obiekt przy wejściu — przy wielu
    // legalnych gospodarzach to decyzja gracza.
    'aura_host_choice_required', 'aura_host_resolved',
    // Batch 57/B5 (Annie Flash, ruling OTJ 2024-04-12): aura wracająca z grobu
    // bez żadnego legalnego gospodarza ZOSTAJE w grobie (CR 303.4f/704.5m).
    'aura_returned_without_host', 'replacement_choice_required', 'replacement_choice_resolved',
    // Sesja 2026-09-21 (gospodarz-GRACZ, CR 303.4f „object or player"): aura
    // „Enchant player" (Curse of the Pierced Heart) wracająca z grobu
    // zaczarowuje GRACZA — zdarzenie nazywa go w logu (M134: każdy emitowany
    // typ ma opis w `describeGameEvent`).
    'aura_attached_to_player',
    'fertile_thicket_reveal_started', 'fertile_thicket_resolved',
    'springbloom_choice_required', 'springbloom_resolved', 'springbloom_skipped',
    'color_choice_required', 'color_choice_resolved',
    'index_started', 'index_resolved', 'damage_assignment_required', 'damage_assignment_resolved', 'ability_resolved', 'optional_draw_required', 'optional_draw_resolved', 'day_night_changed', 'exploit_choice_required', 'exploit_choice_resolved', 'exploited', 'reveal_exile_required', 'reveal_exile_hand_chosen', 'reveal_exile_grave_required', 'reveal_exile_grave_chosen', 'reveal_exile_resolved', 'look_top_started', 'look_top_resolved', 'manifest_dread_required', 'manifest_dread_resolved', 'satyr_look_started', 'satyr_look_resolved', 'gift_given', 'epic_experiment_started', 'epic_experiment_resolved', 'enter_as_copy_resolved', 'destroy_equipment_choice_resolved', 'optional_spell_effect_required', 'optional_spell_effect_resolved',
    // M109 (Nightsnare): odsłonięcie ręki celu i rezygnacja z wyboru karty
    // do odrzucenia („If you don't" → cel odrzuca dwie karty sam).
    'hand_revealed', 'discard_choice_declined',
    // Batch60 (Revealing Wind): PRYWATNY podgląd zakrytych atakujących/
    // blokujących — event bez nazw kart (tylko licznik obiektów).
    'facedown_looked_at',
    // Vaan, Street Thief (FIN): wygnanie wierzchu biblioteki poszkodowanego
    // + jednorazowa decyzja „rzuć teraz albo Skarb" (resolve_exile_cast).
    'exile_cast_required', 'exile_cast_resolved',
    // M109 (Spare from Evil): ochrona przed jakością do końca tury.
    'protection_granted',
    // M109 (Spreading Insurrection): kopia czaru z storma (CR 702.40).
    'spell_copied',
    // M110 (storm): wybór nowych celów dla kopii czaru (CR 702.40a/706.10c).
    'copy_targets_required', 'copy_targets_resolved',
    // Batch 51 (Renown, CR 702.112, Akroan Sergeant): stwór zadał obrażenia
    // bojowe graczowi i po raz pierwszy stał się „renowned" (liczniki wchodzą
    // w tym samym zdarzeniu obrażeń — log pokazuje jedno, nie dwa).
    'creature_became_renowned',
    // M116 (Cuombajj Witches): cel wskazywany przez przeciwnika.
    'opponent_target_required', 'opponent_target_resolved',
    // M146 (suspend, Mindstab): zdjęcie ostatniego licznika czasu otwiera
    // jednorazową decyzję rzutu (suspend_ready_required) albo rezygnację.
    'suspend_ready_required', 'suspend_declined',
    // M147 (rebound, Ojutai's Breath): na początku następnego upkeepu czar
    // rzucony z ręki z deskryptorem `rebound` otwiera jednorazową decyzję
    // rzutu bez kosztu z exile (rebound_ready_required) albo rezygnację.
    'rebound_ready_required', 'rebound_declined',
    // Batch 77 / E2 (Harvesttide Sentry): próg mocy blokera „this turn".
    'block_power_restriction_granted']);

/**
 * Tworzy zamrożoną komendę. Nieznany typ albo brak playerId to błąd programisty —
 * odrzucenie maszynowe (command_rejected) dotyczy komend dochodzących przez execute.
 */
export function command(type, playerId, data = {}) {
  if (!COMMAND_TYPES.includes(type) || !playerId) throw new TypeError('Nieprawidłowa komenda');
  return Object.freeze({ type, playerId, ...data });
}

/** Tworzy zamrożony wybór z jawnym, niepustym kształtem opcji. */
export function choiceRequest({ id, type, options }) {
  if (!id || !type || !Array.isArray(options)) throw new TypeError('ChoiceRequest wymaga id, type i options');
  return Object.freeze({ id, type, options: options.slice() });
}

/** Odpowiedź na ChoiceRequest; wartość spoza opcji jest odrzucana. */
export function choiceResponse(request, value) {
  if (!request || !Array.isArray(request.options)) throw new TypeError('Odpowiedź wymaga poprawnego ChoiceRequest');
  if (!request.options.some((option) => Object.is(option, value))) {
    throw new RangeError('Odpowiedź nie jest jedną z opcji ChoiceRequest');
  }
  return Object.freeze({ requestId: request.id, value });
}

/** Tworzy zamrożone zdarzenie znajomego typu. */
export function event(type, data = {}) {
  if (!EVENT_TYPES.includes(type)) throw new TypeError('Nieznany typ zdarzenia');
  return Object.freeze({ type, ...data });
}
