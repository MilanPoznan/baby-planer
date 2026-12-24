import type {
  Allergen,
  AllergenStatus,
  IngredientCategory,
  MealType,
  RecipeTag,
  Slot,
  StageKey,
  Unit,
} from "@/domain/enums";
import type { Rule } from "@/domain/rules";
import type { ScoreRule } from "@/domain/score";
import type { FieldError } from "@/lib/forms";
import type { InviteError } from "@/db/households";
import type { ProfileError } from "@/db/babies";

/**
 * All user-facing UI strings live here (Serbian, Latin script).
 * Components must not hardcode copy; add a key here instead.
 */
export const sr = {
  app: {
    name: "Beba Planer",
    shortName: "Beba Planer",
    description: "Nedeljni plan obroka za bebu i automatska lista za kupovinu, za oba roditelja.",
  },
  home: {
    tagline: "Šta danas jede beba? Plan za celu nedelju, na oba telefona.",
    comingSoon: "Aplikacija je u izradi. Uskoro: nedeljni plan i lista za kupovinu.",
  },
  disclaimer: {
    short: "Aplikacija ne zamenjuje savet pedijatra. Alergeni i uzrasna pravila su opšte smernice.",
  },
  common: {
    loading: "Učitavam…",
  },
  forms: {
    errors: {
      required: "Obavezno polje.",
      too_long: "Najviše 60 znakova.",
      invalid_email: "Ovo ne liči na email adresu.",
      invalid_date: "Datum nije ispravan: ne može u budućnosti ni pre više od 4 godine.",
    } satisfies Record<FieldError, string>,
    failed: "Nije uspelo. Pokušaj ponovo za minut.",
  },
  auth: {
    title: "Prijava",
    intro: "Upiši svoj email. Poslaćemo ti link za prijavu, bez lozinke.",
    email: "Email",
    emailPlaceholder: "ime@primer.com",
    send: "Pošalji link za prijavu",
    sending: "Šaljem…",
    sentTitle: "Proveri email",
    sent: (email: string) => `Poslali smo link na ${email}. Otvori ga na ovom uređaju.`,
    sentHint: "Ako ga ne vidiš za par minuta, pogledaj i spam. Link važi sat vremena.",
    sendAgain: "Pošalji ponovo",
    rateLimited: "Previše pokušaja za kratko vreme. Sačekaj par minuta pa probaj ponovo.",
    linkInvalid: "Link za prijavu nije važeći ili je istekao. Pošalji novi.",
    account: "Nalog",
    signOut: "Odjavi se",
  },
  setup: {
    title: "Dobro došli!",
    intro:
      "Napravite domaćinstvo i profil bebe. Drugog roditelja pozivate linkom odmah posle ovog koraka.",
    householdName: "Naziv domaćinstva",
    householdNamePlaceholder: "npr. Porodica Petrović",
    displayName: "Tvoje ime",
    displayNamePlaceholder: "npr. Ana",
    babyName: "Ime bebe",
    birthDate: "Datum rođenja bebe",
    submit: "Napravi domaćinstvo",
    submitting: "Pravim…",
  },
  household: {
    members: "Roditelji",
    babies: "Beba",
    you: "ti",
    unnamedMember: "Roditelj",
    born: "Rođenje",
    ageMonths: (months: number) => `${months} mes.`,
    invite: {
      title: "Pozovi drugog roditelja",
      intro:
        "Napravi link i pošalji ga (Viber, WhatsApp, SMS). Važi 7 dana i može da ga iskoristi jedna osoba.",
      create: "Napravi link za poziv",
      creating: "Pravim…",
      copy: "Kopiraj",
      copied: "Kopirano",
      share: "Pošalji",
      shareText: "Pridruži mi se u Beba Planeru:",
      validUntil: (date: string) => `Važi do ${date}`,
    },
  },
  allergens: {
    title: (babyName: string) => `Alergeni: ${babyName}`,
    intro: (babyName: string) =>
      `Za svaku namirnicu označi da li je ${babyName} već jede bez problema. Planer to koristi da složi plan.`,
    unknownNote:
      "„Još nije probano“: planer uvodi jednu novu namirnicu odjednom, samo za doručak, prepodnevnu užinu ili ručak, i najviše jednu na 3 dana, da biste mogli da pratite reakciju.",
    excludedNote:
      "„Bila je reakcija“ i „Izbegavamo“: namirnica se ne pojavljuje ni u jednom planu. Pre ponovnog uvođenja posavetujte se sa pedijatrom.",
    save: "Sačuvaj",
    saving: "Čuvam…",
    back: "Nazad",
    missing: (babyName: string) =>
      `Pre prvog plana označi koje alergene ${babyName} već jede bez problema.`,
    fill: "Označi alergene",
    edit: "Izmeni alergene",
    summary: {
      introduced_ok: "Jede",
      unknown: "Još nije probano",
      reaction: "Reakcija",
      avoid: "Izbegava se",
    } satisfies Record<AllergenStatus, string>,
  },
  plan: {
    title: (babyName: string) => `Plan obroka: ${babyName}`,
    open: "Plan obroka",
    back: "Početna",
    thisWeek: "Ova nedelja",
    nextWeek: "Sledeća nedelja",
    empty: "Za ovu nedelju još nema plana.",
    createHint:
      "Planer bira recepte prema uzrastu, alergenima i pravilima raznovrsnosti. Plan odmah vide oba roditelja.",
    create: "Napravi plan",
    creating: "Pravim plan…",
    allergensFirst:
      "Alergeni još nisu označeni, pa ih planer sve smatra novim i plan verovatno neće uspeti. Prvo ih označi.",
    today: "danas",
    minutes: (n: number) => `${n} min`,
    locked: "zaključano",
    newAllergen: (names: string) => `prvi put: ${names}`,
    blocked: (names: string) => `ne služiti: ${names}`,
    blockedBanner:
      "Neki obroci sadrže namirnicu koju ste posle pravljenja plana označili kao „Bila je reakcija“ ili „Izbegavamo“. Ne služite ih: zamenite ih (dugme „Zameni“ kod obroka) ili napravite plan ponovo.",
    firstOffered: (allergen: string) => `Prvi put: ${allergen}`,
    // ⚠ needs review (pediatrician): general advice, BUSINESS_LOGIC §13.
    firstOfferedAdvice:
      "Pratite bebu nekoliko sati posle tog obroka. Ako primetite osip, otok, povraćanje ili neuobičajeno ponašanje, javite se pedijatru. Ako beba otežano diše ili joj otekne lice ili jezik, odmah pozovite hitnu pomoć (194).",
    goalsTitle: (met: number, total: number) => `Ciljevi nedelje: ispunjeno ${met} od ${total}`,
    goalComparison: { at_least: "≥", at_most: "≤", exactly: "=" },
    goalValue: (actual: string, comparison: string, target: string) =>
      `${actual} (cilj ${comparison} ${target})`,
    failed: "Nije uspelo zbog greške. Pokušaj ponovo.",
    swap: "Zameni",
    lock: "Zaključaj",
    unlock: "Otključaj",
    swapped: (previous: string, next: string) => `Zamenjeno: ${previous} → ${next}.`,
    goalsKept: "Ispunjeni ciljevi nedelje ostaju ispunjeni.",
    goalsWorsened: (goals: string) => `Više nije ispunjeno: ${goals}.`,
    mealLocked: "Obrok je zaključan. Otključaj ga, pa ga zameni.",
    planChanged:
      "Plan je u međuvremenu promenjen, verovatno na drugom telefonu. Prikaz je osvežen, pokušaj ponovo.",
    regenerate: "Napravi plan ponovo",
    regenerateHint:
      "Zaključani obroci ostaju, svi ostali se biraju iznova. Trenutni plan se čuva u arhivi.",
    regenerateConfirm: "Da, napravi ponovo",
    cancel: "Odustani",
    regenerated: "Napravljen je novi plan.",
    lockedReplaced: (where: string, rule: string) =>
      `${where}: zaključani obrok je zamenjen jer više ne poštuje bezbednosna pravila (${rule}).`,
    /** Profile errors; planner errors are in `planner.errors`. */
    errors: {
      BABY_NOT_FOUND: "Beba nije pronađena.",
      AGE_OUT_OF_RANGE: "Plan postoji za uzrast od 6 do 35 meseci.",
    } satisfies Record<ProfileError["code"], string>,
    emptySlots: "Ovi obroci ne mogu da se popune:",
    diagnosis: (where: string, considered: number, reasons: string) =>
      `${where}: od ${considered} recepata nijedan ne odgovara (${reasons})`,
  },
  shopping: {
    title: "Lista za kupovinu",
    open: "Lista za kupovinu",
    backToPlan: "Plan obroka",
    noPlan: "Za ovu nedelju još nema plana. Lista za kupovinu se pravi iz plana.",
    toPlan: "Idi na plan",
    notBuilt: "Plan postoji, ali lista još nije napravljena (plan je napravljen pre liste).",
    build: "Napravi listu iz plana",
    building: "Pravim listu…",
    progress: (checked: number, total: number) => `Kupljeno ${checked} od ${total}`,
    live: "Lista se sama osvežava: šta jedan roditelj štiklira, drugi vidi za nekoliko sekundi.",
    manual: "Dodato ručno",
    noLongerNeeded: "Više nije u planu",
    noLongerNeededHint:
      "Posle izmene plana ovo više ne treba. Ako je već kupljeno, ostaje štiklirano; možeš ga ukloniti.",
    addLabel: "Dodaj stavku",
    addPlaceholder: "npr. pelene",
    add: "Dodaj",
    adding: "Dodajem…",
    remove: (name: string) => `Ukloni: ${name}`,
    failed: "Nije uspelo. Pokušaj ponovo.",
  },
  recipe: {
    back: "Nazad",
    prep: (n: number) => `${n} min pripreme`,
    servings: (n: number, word: string) => `Količine za ${n} ${word}`,
    servingForms: ["porciju", "porcije", "porcija"] as const,
    ingredients: "Sastojci",
    steps: "Priprema",
    allergens: "Alergeni",
    contains: (names: string) => `Sadrži: ${names}`,
    noAllergens: "Ne sadrži nijedan od 9 praćenih alergena.",
    mayContain: (names: string) => `Može sadržati tragove: ${names}`,
    choking: "Pazite na gušenje",
    chokingNote:
      "Iseći ili izgnječiti na odgovarajući način za uzrast. Dete jede sedeći, uvek uz odraslu osobu.",
    stageNote: (stage: string) => `Za uzrast ${stage}`,
    texture: "Tekstura",
    portion: "Porcija",
    needsReview: "Recept još nije pregledao pedijatar ili nutricionista.",
  },
  invite: {
    title: "Poziv u domaćinstvo",
    intro: "Pozvani ste da zajedno sa drugim roditeljem planirate obroke za bebu.",
    displayName: "Tvoje ime",
    displayNamePlaceholder: "npr. Marko",
    accept: "Prihvati poziv",
    accepting: "Prihvatam…",
    errors: {
      INVITE_NOT_FOUND: "Ovaj poziv ne postoji. Proveri da li je link ceo.",
      INVITE_USED: "Ovaj poziv je već iskorišćen. Zatraži novi link.",
      INVITE_EXPIRED: "Poziv je istekao (važi 7 dana). Zatraži novi link.",
    } satisfies Record<InviteError, string>,
  },
  labels: {
    allergens: {
      egg: "jaja",
      milk: "mleko",
      gluten: "gluten",
      peanut: "kikiriki",
      tree_nut: "orašasti plodovi",
      sesame: "susam",
      fish: "riba",
      soy: "soja",
      shellfish: "školjke i rakovi",
    } satisfies Record<Allergen, string>,
    allergenStatus: {
      introduced_ok: "Jede bez problema",
      unknown: "Još nije probano",
      reaction: "Bila je reakcija",
      avoid: "Izbegavamo",
    } satisfies Record<AllergenStatus, string>,
    mealTypes: {
      breakfast: "Doručak",
      snack: "Užina",
      lunch: "Ručak",
      dinner: "Večera",
    } satisfies Record<MealType, string>,
    slots: {
      breakfast: "Doručak",
      snack_am: "Užina (prepodne)",
      lunch: "Ručak",
      snack_pm: "Užina (popodne)",
      dinner: "Večera",
    } satisfies Record<Slot, string>,
    stages: {
      under_12: "Do 12 meseci",
      "12_18": "12–18 meseci",
      "18_24": "18–24 meseca",
      "24_36": "24–36 meseci",
    } satisfies Record<StageKey, string>,
    units: {
      g: "g",
      ml: "ml",
      pcs: "kom",
      tbsp: "kašika",
      tsp: "kašičica",
      pinch: "prstohvat",
      slice: "kriška",
    } satisfies Record<Unit, string>,
    tags: {
      iron_rich: "gvožđe",
      omega3: "omega-3",
      calcium_rich: "kalcijum",
      quick: "brzo",
      finger_food: "jede rukom",
      freezable: "za zamrzivač",
    } satisfies Record<RecipeTag, string>,
    categories: {
      vegetable: "Povrće",
      fruit: "Voće",
      dairy: "Mlečni proizvodi",
      meat: "Meso",
      fish: "Riba",
      grain: "Žitarice",
      legume: "Mahunarke",
      egg: "Jaja",
      other: "Ostalo",
    } satisfies Record<IngredientCategory, string>,
    toTaste: "po ukusu",
    days: ["Ponedeljak", "Utorak", "Sreda", "Četvrtak", "Petak", "Subota", "Nedelja"],
  },
  planner: {
    /** Why a recipe cannot go into a slot (hard rules). */
    rules: {
      stage: "nije za ovaj uzrast",
      allergen: "sadrži alergen koji se izbegava",
      excluded_ingredient: "sadrži isključenu namirnicu",
      age: "sadrži namirnicu koja nije za ovaj uzrast",
      blocked: "sadrži zabranjenu namirnicu",
      new_allergen_paused: "uvođenje novih alergena je pauzirano",
      new_allergen_multiple: "uvodi više novih alergena odjednom",
      meal_type: "nije za ovaj obrok",
      new_allergen_slot: "nov alergen ne ide na večeru ni popodnevnu užinu",
      prep_time: "predugo se sprema za radni dan",
      refused_cooldown: "beba ga je nedavno odbila (pauza 14 dana)",
      same_day: "već je u planu tog dana",
      repeat: "već je u planu ove nedelje",
      weekly_limit: "nedeljni limit namirnice je potrošen",
      same_main_consecutive: "ista glavna namirnica kao dan pre ili posle",
      lunch_dinner_same_main: "ista glavna namirnica kao drugi glavni obrok tog dana",
      new_allergen_gap: "prerano posle drugog novog alergena",
    } satisfies Record<Rule, string>,
    /** Weekly goals and bonuses (soft rules). */
    goals: {
      main_variety: "Vrsta glavnih namirnica u ručku i večeri",
      main_overuse: "Višak iste glavne namirnice (preko 6×)",
      vegetable_each_meal: "Ručkova i večera sa povrćem",
      distinct_vegetables: "Različitih vrsta povrća",
      distinct_fruits: "Različitih vrsta voća",
      ingredient_overuse: "Višak istog sastojka (preko 8 obroka)",
      rice_limit: "Obroka sa pirinčem",
      finger_food_daily: "Dana sa hranom koju jede rukom",
      iron_weekly: "Glavnih obroka bogatih gvožđem",
      iron_daily: "Dana sa bar jednim obrokom bogatim gvožđem",
      red_meat_or_legume: "Ručkova/večera sa crvenim mesom ili mahunarkama",
      meat_weekly: "Obroka sa mesom",
      animal_source_daily: "Dana sa mesom, ribom ili jajetom",
      iron_vitamin_c: "Gvožđe uz vitamin C u istom obroku",
      fish_target: "Ribljih obroka",
      oily_fish: "Obroka sa masnom ribom",
      calcium_daily: "Obroka bogatih kalcijumom (2 dnevno)",
      quick_weekday: "Radnih dana sa brzim ili zamrznutim obrokom",
      prep_total: "Ukupno minuta pripreme",
      tolerance: "Uvedenih alergena koji se ponavljaju bar 2×",
      preference: "Jela prema ocenama (voli / ne voli)",
    } satisfies Record<ScoreRule, string>,
    errors: {
      INVALID_WEEK_START: "Plan mora da počne ponedeljkom.",
      STAGE_NOT_SUPPORTED: "Plan za ovaj uzrast još ne postoji.",
      NOT_ENOUGH_RECIPES:
        "Nema dovoljno recepata koji poštuju sva pravila. Planer ne popušta pravila da bi popunio prazno mesto.",
      NO_ALTERNATIVE: "Nema zamene koja poštuje sva pravila.",
    },
    warnings: {
      LOCKED_UNSAFE_REPLACED:
        "Zaključani obrok je zamenjen jer više ne poštuje bezbednosna pravila",
    },
  },
} as const;

export type Messages = typeof sr;
