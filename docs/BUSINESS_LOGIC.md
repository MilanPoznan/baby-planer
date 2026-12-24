# BUSINESS LOGIC — pravila planiranja i bezbednosti

Ovo je izvor istine za `src/domain/`. Svaka brojka koja piše "podrazumevano" je **konfiguracija**
(jedan `config.ts`), ne razbacan literal. Sve što je označeno ⚠ čeka pregled pedijatra/nutricioniste.

Pojmovi: **slot** = (dan 0–6, vrsta obroka). **Plan** = skup slotova za jednu nedelju (pon–ned) za jedno
dete. **Hard constraint** = nikad se ne krši. **Soft pravilo** = ulazi u ocenu (score), planer teži njemu.

---
## 1. Uzrasni stepeni i slotovi

Uzrast u mesecima = pun broj meseci od datuma rođenja do **prvog dana plana** (ne do "danas").

| Stepen | Meseci | Slotovi po danu |
|---|---|---|
| `under_12` | 6–11 | placeholder (kasnije 6–8, 9–11) |
| `12_18` | 12–17 | `breakfast, snack_am, lunch, snack_pm, dinner` |
| `18_24` | 18–23 | placeholder (isti slotovi kao 12_18 dok se ne definiše drugačije) |
| `24_36` | 24–35 | placeholder |

- Dete na granici (tačno 18 meseci) ide u viši stepen.
- Roditelj može ručno da prepiše stepen (`baby.stage_override`). Ručni izbor pobeđuje izračunati.
- Konfiguracija stepena (`StageConfig`): `key, minMonths, maxMonths, slots[], status: 'active'|'placeholder',
  weekdayMaxPrepMin (default 40), snackRepeatMax (default 2), texture note, portion note`.
- Recept pripada stepenu preko `recipe_stage` (vidi DATA_MODEL). Isti recept može važiti za više stepena
  sa različitom napomenom o teksturi/porciji. U v1 svi seed recepti važe samo za `12_18`.

## 2. Vrste obroka i recepti

- `meal_type` recepta: `breakfast | snack | lunch | dinner`. Recept može imati više tipova
  (npr. frittata: `breakfast, lunch`) preko `recipe_meal_type`.
- `snack` recept važi i za `snack_am` i `snack_pm`.
- Seed cilj za `12_18`: **20 doručaka, 20 ručkova, 20 večera, ~30 užina**.
  Razlog za 30 užina: 14 užina nedeljno uz ograničeno ponavljanje.
- `main` (glavna osnova) — enum: `egg, dairy, grain, meat, fish, legume, vegetable, fruit`.
  Korisnički recept dobija predlog iz sastojaka (najzastupljenija kategorija proteina), korisnik može da promeni.
- `prep_minutes` — aktivno + pasivno vreme ukupno. `base_servings` — za koliko porcija deteta su količine.
- `tags` (zatvorena lista): `iron_rich, finger_food, freezable, quick (<=15), calcium_rich, omega3`.
  `iron_rich`, `omega3`, `calcium_rich` i `quick` se NE unose ručno: računaju se iz sastojaka i vremena
  pripreme (§5.2); `finger_food` i `freezable` bira autor recepta. `high_fiber` je odložen dok se ne
  definiše pravilo.

## 3. Hard constraints (generisanje i zamena)

Recept R sme u slot S samo ako SVE važi:

1. **Stepen:** R ima red u `recipe_stage` za stepen deteta.
2. **Tip obroka:** R ima `meal_type` koji odgovara slotu.
3. **Vidljivost:** R je sistemski, ili pripada domaćinstvu deteta (i `status = active`).
4. **Alergije/isključenja deteta:** ni jedan alergen R (izveden, §6) nije u `baby_allergen_status` sa
   statusom `avoid` ili `reaction`; nijedan sastojak R nije u `baby_excluded_ingredient`.
5. **Zabranjeni sastojci za uzrast:** nijedan sastojak R nema `min_age_months` > uzrast deteta;
   nijedan sastojak nije `blocked` (npr. so, šećer, visokožive ribe). Med nije `blocked`, nego ima
   `min_age_months = 12` (odluka 2026-11-29, vidi `docs/DECISIONS.md`).
6. **Ograničenja po sastojku:** sastojci sa `limit_per_week` (npr. konzervirana tuna) ne prelaze limit u nedelji.
7. **Nema ponavljanja:** isti recept ne sme dva puta u nedelji. Izuzetak: `snack` recepti smeju do
   `snackRepeatMax` (podrazumevano 2) puta nedeljno, nikad dva puta istog dana.
8. **Isti `main` dva dana zaredom u istom slotu je zabranjen** (npr. dva dana zaredom `meat` na ručku).
   Za užine se ovo pravilo ne primenjuje.
9. **Ručak i večera istog dana nemaju isti `main`.**
10. **Vreme pripreme:** radnim danima (pon–pet) `prep_minutes <= weekdayMaxPrepMin` (default 40);
    za `snack` default 15. Vikendom bez ograničenja.
11. **Uvođenje alergena (§7):** recept sa alergenom čiji je status `unknown` sme samo u dozvoljene slotove
    i ne krši pravila razmaka.
12. **Zaključani slotovi** (`locked = true`) se ne diraju; njihovi recepti se računaju kao već iskorišćeni.
    Izuzetak (bezbednost): ako zaključani recept u međuvremenu krši bezbednosno pravilo (alergen sa
    statusom `avoid`/`reaction`, isključena ili zabranjena namirnica, uzrast, nov alergen na večeri), planer
    ga zamenjuje i vraća upozorenje `LOCKED_UNSAFE_REPLACED`.

Ako za neki slot nema nijednog kandidata: planer pokušava (a) novi nasumični pokušaj, (b) bira drugi
redosled popunjavanja slotova. Ako i dalje nema — vraća grešku `NOT_ENOUGH_RECIPES` sa listom slotova i
koje pravilo ih je isključilo. **Nikad ne sme da prekrši hard constraint da bi popunio rupu.**

## 4. Algoritam generisanja

1. Ulaz: `baby`, `stage`, `weekStart`, `seed`, `locked slots`, `feedback`, `allergen status`, `config`.
2. Napravi početni plan od zaključanih slotova.
3. Do `N = 400` pokušaja (config): sa `mulberry32(seed * 100003 + attempt)`:
   - redosled popunjavanja: najpre `lunch`, `dinner` (najviše ograničenja), zatim `breakfast`, zatim užine
   - za svaki slot: filtriraj kandidate hard constraint-ima → odaberi **ponderisano nasumično** po težini (§8)
   - parni pokušaji popunjavaju po obroku (svi ručkovi, pa sve večere…), neparni dan po dan — tako dva
     redosleda iz §3 (b) pokrivaju različite slepe ulice
4. Svaki kompletan plan ocenjuje se `scorePlan` (§5). Bira se plan sa najboljom ocenom;
   ravnopravni → onaj sa nižim brojem pokušaja (determinizam).
   **4b. Lokalno poboljšanje** (dodato u M2): `improveTopPlans` (5) najboljih planova se poboljšava tako
   što se za svaki nezaključani slot proba zamena koja podiže ocenu, bez kršenja ijednog hard pravila,
   dok ima poboljšanja (najviše `improvementPasses` = 5 prolaza). Pobeđuje najbolji poboljšani plan.
   Razlog: sam izbor najboljeg od 400 nasumičnih planova često ostavi dan bez gvožđa; sa poboljšanjem je
   cilj ispunjen za svih 200 testiranih seed-ova podrazumevanog profila. Deterministično.
5. Vraća se `{ plan, score, breakdown, warnings }`; `breakdown` objašnjava ocenu (za debug i UI "zašto").
6. **Zamena jednog slota** (`swapSlot`): isti hard constraint-i, uzimajući u obzir susedne dane
   (prethodni i sledeći dan), ne vraća isti recept, i bira kandidata koji najmanje kvari ocenu plana
   (ako postoji alternativa koja ne kvari soft ciljeve, ona ima prednost); vraća `reason` ("zamenjeno jer…").
   U aplikaciji (M5): zamena koristi konfiguraciju sa kojom je plan napravljen; zaključan obrok se ne menja
   dok se ne otključa; posle zamene se ocena plana čuva ponovo (ciljevi na ekranu ostaju tačni), a korisnik
   vidi šta je zamenjeno i koji cilj više nije ispunjen.
7. **Ponovno generisanje**: samo nezaključani slotovi; zaključani ostaju. Zaključan obrok koji u međuvremenu
   više nije bezbedan (npr. alergen označen kao reakcija) se ipak menja, uz upozorenje.
   Zamena, zaključavanje i ponovno generisanje se odbijaju ako plan više nije aktivan (drugi roditelj je
   u međuvremenu napravio novi), da se ne menja plan koji korisnik ne vidi.
8. Plan se čuva (`plan`, `plan_item`) zajedno sa `seed` i korišćenom konfiguracijom (`config_snapshot`);
   isti ulaz reprodukuje isti plan. Ulaz je **skup** recepata: planer ih sam poređa po slug-u (dodato u M3),
   pa redosled kojim ih baza vrati ne menja plan. Ponovno generisanje nedelje arhivira prethodni plan
   (ne briše ga) i zadržava njegove zaključane slotove.

## 5. Soft pravila (score)

Početne težine su podešive. Ocena = zbir (kazne su negativne, bonusi pozitivni).

### 5.1 Raznovrsnost
- Broj različitih `main` kategorija u ručkovima+večerama ≥ 5 → bonus; manje → kazna.
- Isti `main` više od 6 puta nedeljno (ručak+večera+doručak) → kazna po višku.
- Povrće: svaki ručak i večera ima ≥ 1 povrće (iz sastojaka kategorije `vegetable`) — kazna ako nema.
- Bar 5 različitih povrća u nedelji; bar 4 različita voća.
- Isti sastojak (npr. pirinač, krompir) u više od 8 obroka nedeljno → kazna po višku.
- ⚠ Pirinač/proizvodi od pirinča: ne više od 4 obroka nedeljno (raznovrsnost žitarica; arsen).
- Bar 1 obrok dnevno koji je `finger_food` (samostalno jedenje).

### 5.2 Gvožđe (stroga definicija; ispravlja prototip)
- Sastojak ima `iron_source: 'strong' | 'moderate' | null` u katalogu.
  - `strong`: crveno meso (junetina, teletina, jagnjetina), jetra, obogaćene žitarice (ako su u katalogu), žumance sa mesom…
  - `moderate`: piletina/ćuretina (samo tamno meso, npr. batak; file/belo meso nije izvor), jaja, sočivo,
    pasulj, leblebije, tofu, spanać, heljda, ovsene pahuljice
  - ⚠ tačnu klasifikaciju potvrditi sa nutricionistom; držati je samo u katalogu (jedno mesto).
- Recept je `iron_rich` ako ima bar jedan `strong`, ili bar dva `moderate` izvora.
- Cilj nedeljno (soft, jaka težina): `iron_rich` u **≥ 7 od 21** glavnih obroka (`ironRichWeeklyMin`), i
  **bar jedan `iron_rich` obrok svakog dana** (računaju se i užine). Crveno meso ili mahunarke u bar 3 ručka/večere.
  Pilot: cilj je smanjen sa 10 na 7 jer po strogoj definiciji samo 11 od 60 recepata iz prototipa
  ispunjava uslov (odluka 2026-11-29). ⚠
- Bonus ako je u istom obroku izvor vitamina C (paradajz, paprika, citrus, bobice, brokoli) — apsorpcija.
- **Meso nedeljno** (soft, `meat_weekly`): bar `meatMealsPerWeekMin` glavnih obroka sa `main = meat`
  (užine se ne broje). Broj bira domaćinstvo pri onboardingu (`baby.meat_meals_per_week`, 0–14);
  podrazumevano **5** (odluka vlasnika 2026-12-14). 0 = bez cilja (ne zabranjuje meso). Nije medicinski broj.
- **Meso, riba ili jaje svaki dan** (soft, `animal_source_daily`): svaki dan bar jedan obrok (i užina) sa
  sastojkom kategorije `meat`, `fish` ili `egg`. Izvor: SZO, smernica za dohranu 6–23 meseca (2023):
  "meso, riba ili jaja svakog dana". ⚠ potvrditi sa pedijatrom.

### 5.3 Riba
- Cilj `fishPerWeek` = 2 (podrazumevano), od toga bar 1 masna riba (losos, pastrmka) ako je dostupna. ⚠
- Kazna `|fish − cilj| × 6`. Hard: visokoživa riba je `blocked` u katalogu (ajkula, mačevalica, marlin);
  tuna `limit_per_week = 1`.
- Ako dete ima alergiju na ribu: cilj = 0, bez kazne.

### 5.4 Kalcijum / mlečni
- Bar 2 `calcium_rich` obroka ili užine dnevno (soft). ⚠ (tečno mleko van planera u v1)

### 5.5 Praktičnost
- Radnim danima bar 1 `quick` ili `freezable` obrok (olakšica roditeljima) — mali bonus.
- Minimalna ukupna aktivna priprema nedelje (bonus za nižu).

## 6. Alergeni (derivacija, ne ručni unos)

- Glavni alergeni (`allergen` enum): `egg, milk, gluten, peanut, tree_nut, sesame, fish, soy, shellfish`.
- Svaki sastojak u katalogu ima listu `allergens`. Ovsene pahuljice se **konzervativno** tretiraju kao `gluten`.
- `recipe.allergens` = unija alergena svih sastojaka (SQL view / funkcija; nikad kolona koju neko ručno unosi).
- Recept može imati dodatno `may_contain` (npr. "može sadržati tragove") — informativno. Izvodi se iz
  `may_contain` sastojaka (npr. testenina: tragovi jaja), bez alergena koji su već stvarno prisutni.
- Recept nema polje za alergene: ulaz koji ga pošalje (seed, forma) se odbija.
- Test (obavezan): za svaki seed recept, `derived == deklarisano u fixture-u`; i test koji hvata slučaj iz
  prototipa (jogurt u receptu ⇒ `milk`).
- Korisnički sastojak izvan kataloga (`status: unverified`): korisnik obavezno bira alergene (ili "nema")
  i min. uzrast; recept dobija vidljivu oznaku "neproveren sastojak". Planer ga tretira kao stvarni
  (deklarisani) alergen.

## 7. Uvođenje alergena (praćenje + planer)

Status po detetu i alergenu (`baby_allergen_status`): `unknown | introduced_ok | reaction | avoid`.

- **Uvedeno:** roditelj beleži (datum, recept/obrok, reakcija: nema / blaga / ozbiljna, beleška).
- `reaction` ili `avoid` ⇒ alergen je **hard-isključen** iz svih planova dok roditelj ne vrati status;
  UI prikazuje napomenu "posavetuj se sa pedijatrom"; ozbiljna reakcija prikazuje upozorenje za hitnu pomoć.
- **Početni status:** pri kreiranju profila roditelj označava koje alergene je dete već jelo bez problema
  (`introduced_ok`); ostali su `unknown`. Bez toga planer za dete od 12+ meseci najčešće ne može da sastavi
  plan, jer skoro svaki recept sadrži mleko, gluten ili jaja.
- **Pravilo novog alergena (⚠ konfigurabilno; precizirano 2026-11-29):**
  - "nov" alergen = alergen sa statusom `unknown`;
  - jedan recept sme da sadrži **najviše 1** nov alergen (nikad dva nova odjednom);
  - alergen je "u uvođenju" od svog prvog pojavljivanja u planu (po redosledu dana) do kraja tog plana:
    **svako** njegovo pojavljivanje te nedelje sme samo u `breakfast`, `snack_am`, `lunch` (da se reakcija
    prati preko dana), nikad na `dinner`/`snack_pm`; status se menja tek kad roditelj potvrdi (`introduced_ok`);
  - prva pojavljivanja dva različita nova alergena moraju biti razmaknuta bar `newAllergenGapDays`
    (default 3) dana (npr. jaje u ponedeljak ⇒ sledeći nov alergen najranije u četvrtak); isti razmak važi
    i prema poslednjem uvođenju iz dnevnika (`baby_allergen_event`) pre početka plana (= najkasniji datum
    bilo kog unosa u dnevniku pre ponedeljka te nedelje; unosi unutar planirane nedelje se ne računaju);
  - ne uvoditi novi alergen kad je dete bolesno ili na putu: roditelj može da pauzira uvođenje
    (`baby.allergen_introduction_paused`) ⇒ planer ne koristi recepte sa `unknown` alergenima.
- **Održavanje tolerancije:** alergen sa `introduced_ok` treba da se pojavi bar 2× nedeljno (soft bonus)
  da se ne "zaboravi". ⚠
- Planer može da predloži "ove nedelje probajte: X" (kandidat koji ne krši pravila) — v1 opciono.
- Ako recept u planu ima `unknown` alergen i obrok je označen kao pojeden bez reakcije, UI nudi jednim
  klikom: "Označi {alergen} kao uveden".

## 8. Feedback (voli / ne voli) i težine kandidata

Feedback po detetu i receptu: `loved | ok | disliked | refused`, datum, opciona beleška.

Težina kandidata pri nasumičnom izboru:
- osnovna težina = 1
- `loved` u poslednjih 60 dana: × 1.6; `ok`: × 1.0
- `disliked`: × 0.4; `refused`: × 0.1 i **hlađenje 14 dana** (ne nudi se)
- recept koji dete nikad nije probalo: × 1.2 (blago favorizuje novo, uz pravilo uvođenja alergena)
- preferencija na nivou sastojka: ako je 3+ recepta sa istim sastojkom `disliked/refused`, svi recepti
  sa tim sastojkom dobijaju × 0.6 (ne isključuju se — dete treba da vidi hranu više puta pre nego što se odustane;
  UI poruka: "često je potrebno 8–15 izlaganja" ⚠ proveriti formulaciju)
- Opcija domaćinstva `allowLovedTwicePerWeek`: omiljeni recept sme 2× nedeljno.
- "Najnovija ocena" = ocena sa najkasnijim datumom do kraja planirane nedelje (dve ocene istog dana ⇒ važi
  poslednja uneta, po redosledu upisa `meal_feedback.seq`); prozor od 60 dana i
  hlađenje od 14 dana se računaju prema datumu svakog slota.
- **Ocene ulaze i u ocenu plana** (dodato u M2): svaki obrok donosi `preference × ln(težina)` poena
  (podrazumevano 2). Bez toga bi lokalno poboljšanje (§4b) moglo da izbaci omiljeno ili vrati nevoljeno jelo.

## 9. Zaključavanje, zamena, status obroka

- `locked`: roditelj ga zaključava; regeneracija ga ne dira.
- `status` slota: `planned | cooked | skipped`. Označavanje `cooked` otvara brzi feedback (§8) i, ako ima novi
  alergen, ponudu iz §7.
- Zamena nikad ne briše feedback; menja samo `plan_item.recipe_id` (+ audit: ko, kada, razlog).
- Oba roditelja vide promenu uživo (Realtime); poslednja izmena pobeđuje, ali se UI osvežava i prikazuje
  ko je izmenio.

## 10. Lista za kupovinu

- Izvor: svi slotovi plana sa `status != skipped` i `recipe.base_servings` pokrivaju slot. Svaki slot = jedno
  kuvanje recepta (količine iz recepta). ⚠ Ostaci i zamrzivač su "kasnije" (batch groups).
- Agregacija po `ingredient_id` (ne po tekstu!) i jedinici. Svaki sastojak ima `default_unit` (bilo koja
  jedinica osim prstohvata: npr. humus u kašikama, hleb u kriškama). Pretvaranje u `default_unit`:
  kašika = 15 ml, kašičica = 5 ml (univerzalno); ostalo samo preko faktora tog sastojka (`unit_factors`,
  npr. `pcs → g`). Ako je konverzija poznata → sabira se u `default_unit`, ako nije → ostaju odvojene
  stavke (nikad se ne pogađa). Prstohvat se ne sabira (stavka bez količine).
- Varijante istog sastojka (`jogurt` / `jogurt nezaslađen`) u katalogu su **isti sastojak** sa opcionalnom
  `variant_note`, ili alias — nikad dve različite stavke za kupovinu.
- Zaokruživanje za prikaz: komadi ↑ na 0.5, grami ↑ na 5, ml ↑ na 10.
- Grupisanje po `category` kataloga (povrće, voće, mlečni, meso, riba, žitarice, mahunarke, jaja, ostalo)
  u redosledu koji prati prodavnicu (podesivo).
- Stavka ima `checked`, `checked_by`, `checked_at`, `source: 'plan' | 'manual'`.
- **Regeneracija liste** (posle promene plana) čuva `checked` i `manual` stavke po ključu
  `(ingredient_id, unit)`; stavke kojih više nema u planu se označavaju `no_longer_needed`, ne brišu odmah.
- Lista se pravi/ažurira automatski posle svakog pravljenja plana, zamene obroka i ponovnog pravljenja.
  Pri ponovnom pravljenju nedelje lista **prelazi na novi plan** (štiklirane i ručne stavke ostaju), pa se
  ažurira po novom planu. Roditelj može ukloniti ručnu stavku i stavku označenu `no_longer_needed`;
  stavke koje plan i dalje traži ne mogu se ukloniti (mogu se štiklirati).
- Realtime: štikliranje se odmah vidi na drugom telefonu. (M5: ekran se osvežava na 10 s i pri povratku u
  aplikaciju; Supabase Realtime kad aplikacija bude na internetu.)
- Kasnije: oduzimanje zaliha ("šta imam kod kuće"), skaliranje za porodicu.

## 11. Korisnički recepti

Korisnik (član domaćinstva) kreira recept; vidljiv samo njegovom domaćinstvu (v1).

Obavezno polja: naziv, tipovi obroka, stepeni (bar jedan), `prep_minutes`, `base_servings`,
sastojci (iz kataloga: `ingredient_id`, količina, jedinica), koraci.

Validacija (Zod + domain):
- svaki sastojak mora postojati u katalogu (ili biti `unverified` sa obaveznom deklaracijom, §6)
- recept se ne može dodeliti stepenu ako neki sastojak ima `min_age_months` veći od početka stepena
  → jasna poruka ("med nije dozvoljen pre 12 meseci")
- `blocked` sastojke (so, šećer…) UI ne nudi
- alergeni se izvode automatski i prikazuju korisniku pre čuvanja ("ovaj recept sadrži: jaja, mleko")
- `iron_rich`, `omega3`, `calcium_rich` izvode se iz sastojaka; `finger_food`, `quick`, `freezable` korisnik bira
  (`quick` se proverava prema `prep_minutes`)
- napomena o seckanju/gušenju: ako sastojak ima `choking_hazard`, prikazati standardnu napomenu
- duplikat: "Napravi svoju verziju" kopira sistemski recept u vlasništvo domaćinstva
- brisanje je soft delete; ako je recept u aktivnom planu, traži zamenu
- korisnički recept ulazi u planer pod istim hard constraint-ima kao sistemski (nema izuzetaka)
- Opcija domaćinstva: "koristi samo moje recepte" / "samo sistemske" / "oba" (default oba)

## 12. Profili, domaćinstvo, ovlašćenja

- Domaćinstvo (`household`) ima 1+ članova, pozivni kod/link, 1+ deteta. U v1 svi članovi imaju ista prava.
- Dete: ime, datum rođenja, `stage_override?`, alergije/isključenja, `allergen_introduction_paused`.
- RLS: korisnik vidi i menja samo podatke domaćinstava čiji je član. Sistemski recepti i katalog su
  čitljivi svima, pisivi nikome iz klijenta (samo seed/admin).
- Sve vremenske zone: plan koristi lokalni datum domaćinstva (default `Europe/Belgrade`); nedelja počinje ponedeljkom.

## 13. Bezbednosne napomene u UI

- Pri registraciji: "Aplikacija ne zamenjuje savet pedijatra. Alergeni i uzrasna pravila su opšte smernice."
- Na receptu sa rizikom od gušenja: "Iseći/izgnječiti na odgovarajući način…"
- Na prvoj upotrebi novog alergena: poruka sa savetom o praćenju i kada se obratiti lekaru.
  Oznake "prvi put" računaju se iz **trenutnih** statusa bebe, ne iz statusa u trenutku pravljenja plana.
- Ako je alergen posle pravljenja plana označen kao `reaction`/`avoid`, svaki obrok sa njim u tom planu
  dobija upozorenje "ne služiti" dok se ne zameni (planer ga nikad ne bi stavio, §3).
- Svaki recept `needs_review` ima diskretnu oznaku dok nije pregledan (vidljivo samo adminu/test režimu).

## 14. Testovi koje logika MORA imati

- **Podaci:** 20/20/20/≥30 recepata za `12_18`; jedinstveni ID; alergeni derivirani = očekivani; nijedan blocked
  sastojak; svaka jedinica u sistemskom receptu se može pretvoriti u `default_unit` sastojka (prstohvat se
  ne sabira); svaki recept ima bar 2 sastojka i 1 korak.
- **Property testovi** nad ≥ 200 seed-ova (hard pravila, za svaki profil): nema ponavljanja (osim užina po
  pravilu), nema istog `main` uzastopno, radni dan ≤ limit, ručak≠večera main, nema `unknown` alergena
  u `dinner/snack_pm`, najviše 1 novi alergen po receptu i u prozoru.
- **Soft ciljevi** (≥ 1 `iron_rich` dnevno, riba == cilj) se proveravaju samo na podrazumevanom profilu
  (bez isključenja, svi alergeni uvedeni), jer su to ciljevi ocene, a ne garancije (odluka 2026-11-29).
- **Isključenja:** alergija/sastojak ⇒ nikad u planu; `reaction` status ⇒ isključen.
- **Zaključavanje/zamena:** zaključani slot ostaje; zamena ne krši constraint-e i ne vraća isti recept.
- **Feedback:** `refused` ⇒ recept se ne pojavljuje 14 dana; `loved` povećava učestalost (statistički test na 500 seed-ova).
- **Lista za kupovinu:** agregacija po sastojku, pretvaranje jedinica, regeneracija čuva `checked` i `manual`.
- **Determinizam:** isti ulaz + seed ⇒ identičan plan, i kad recepti stignu drugim redom; plan snimljen u
  bazu i ponovo generisan iz baze sa istim seed-om je identičan (M3).
- **Greške:** nedovoljno recepata ⇒ `NOT_ENOUGH_RECIPES` sa objašnjenjem, ne tihi pad pravila.

## 15. Šta je (namerno) van planera u v1
Mleko/formula, suplementi (vitamin D), količine u gramima po porciji, kalorije. Sve ⚠ pregled lekara.
