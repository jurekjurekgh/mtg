# Zgłoszenie O — Myr Scrapling poświęca jedyny cel własnej zdolności

PR #192, gałąź `arena/573549e6-mtg`.

1. Odtworzyć rzeczywistą aktywację po wystawieniu Myra, legalne cele, opłacenie kosztu i rozstrzygnięcie; ustalić czy wada dotyczy silnika, wyceny, generatora decyzji czy ich połączenia.
2. RED testy na prawdziwej ścieżce bota i silnika: wycelowanie we własne poświęcane źródło; kontrola innego legalnego celu oraz rodzeństwo mechanizmu. Uwzględnić, że wybranie źródła legalnego w chwili aktywacji samo w sobie jest zgodne z CR, i nie blokować legalnych akcji człowieka.
3. Wprowadzić generyczną korektę wyceny bez reguły po nazwie karty; zabezpieczyć trafność dla pozostałych celów, wielocelowych zdolności, innych kosztów i efektów ubocznych poświęcenia; mutacja ma dać RED.
4. Testy ukierunkowane, pełny `npm test`, build, kontrola CR; uzupełnić wyniki, zatwierdzić i wypchnąć inkrementalny commit, zaktualizować PR bez scalania.
