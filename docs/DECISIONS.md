# DECISIONS — dnevnik odluka

Kratko: šta je odlučeno, zašto, i gde je primenjeno. Najnovije na vrhu.
"Vlasnik" = vlasnik proizvoda; "dev" = sitnica koju je odlučio razvoj (može se promeniti na zahtev).

## 2026-12-24 — M5, korak 4: lista za kupovinu

**Vlasnik**
- Dev sme sam da spaja svoje PR-ove kad CI prođe.

**Dev (sitnice; menjaju se na zahtev)**
- Lista se sinhronizuje u istoj transakciji sa pravljenjem plana i zamenom obroka (nema posebnog dugmeta);
  nove stavke se upisuju jednom naredbom (lista ima ~40 stavki, Supabase je udaljen).
- Ponovno pravljenje nedelje premešta listu starog plana na novi (`savePlan`), pa sinhronizacija označi šta
  više ne treba. Alternativa (kopiranje) bi ostavljala liste i na arhiviranim planovima, bez koristi.
- Plan napravljen pre ovog koraka nema listu: ekran nudi "Napravi listu iz plana" (GET stranica ne upisuje).
- Ekran liste (`/babies/<id>/shopping?week=`): grupe po redosledu prodavnice (konfiguracija plana), količine
  zaokružene za prikaz (§10), "Kupljeno X od Y", ručne stavke u svojoj grupi, "Više nije u planu" na dnu sa
  dugmetom za uklanjanje. Štiklirana stavka ostaje na mestu (lista ne skače dok se kupuje).
- "Uživo" za sada: plan i lista se osvežavaju na 10 s dok su na ekranu i čim se aplikacija vrati u prvi plan.
  Supabase Realtime (trenutno) posle deploy-a, kada može da se proveri sa dva prava naloga.

## 2026-12-20 — M5, korak 3: zameni, zaključaj, napravi ponovo

**Dev (sitnice; menjaju se na zahtev)**
- Svaki obrok ima dugme "Zaključaj" (katanac) i "Zameni"; zaključan obrok nema dugme "Zameni" (i server ga
  odbija), da se ne izgubi nešto što je roditelj namerno zadržao.
- Zamena (`swapPlanMeal`) radi sa konfiguracijom sačuvanom uz plan i novim slučajnim seed-om; posle zamene
  ocena plana se čuva ponovo. Poruka ispod obroka: "Zamenjeno: A → B" + da li je neki cilj nedelje izgubljen.
- "Napravi plan ponovo" traži potvrdu (menja sve nezaključane obroke); stari plan se arhivira. Zaključan obrok
  koji više nije bezbedan se menja uz upozorenje (`LOCKED_UNSAFE_REPLACED`).
- Svaka izmena nosi id plana koji je korisnik video; ako plan više nije aktivan (drugi roditelj ga je napravio
  ponovo), izmena se odbija i prikaz osvežava. → BUSINESS_LOGIC §4.6–4.7
- Argumenti server akcija (id plana, dan, obrok) se proveravaju na serveru; RLS proverava pripadnost.
- Provera na pravom planu (samo čitanje): svih 35 obroka ima zamenu, 28 bez gubitka ijednog cilja.

## 2026-12-18 — M5, korak 2: nedeljni plan i recept

**Dev (sitnice; menjaju se na zahtev)**
- Ekran plana (`/babies/<id>/plan?week=<ponedeljak>`): kartice "Ova nedelja" / "Sledeća nedelja" (po lokalnom
  datumu domaćinstva), 7 dana × 5 obroka, današnji dan istaknut, ciljevi nedelje na rasklapanje (sačuvana
  ocena iz trenutka pravljenja plana).
- "Napravi plan" pravi plan samo ako nedelja još nema plan (drugi roditelj ga je možda upravo napravio).
  Seed je slučajan (1–999 999) i čuva se uz plan, pa se isti plan može ponoviti. Ponovno pravljenje je korak 3.
- Greške planera se prikazuju kao u `pnpm plan`: za svaki obrok koji ne može da se popuni, koliko recepata
  je koje pravilo isključilo (zajednički tekst u `src/i18n/format.ts`).
- Oznake alergena u planu se računaju iz **trenutnih** statusa bebe (`markPlanAllergens`): "prvi put: …" i
  savet tog dana (§13); alergen označen kao reakcija/izbegavamo **posle** pravljenja plana → obrok dobija
  crvenu oznaku "ne služiti" i plan upozorenje, dok se ne zameni (korak 3). → BUSINESS_LOGIC §13
- Strana recepta (`/recipes/<slug>`): sastojci i količine za osnovni broj porcija, koraci, alergeni i oznake
  izvedeni iz sastojaka, napomena o gušenju sa napomenama sastojaka (`choking_hazard`), napomene po uzrastu,
  diskretna oznaka "još nije pregledao pedijatar" (test režim, §13).
- ⚠ Tekst saveta pri prvom alergenu (znaci reakcije, hitna pomoć 194) i napomena o gušenju su opšti saveti;
  čekaju pregled pedijatra kao i recepti.

## 2026-12-18 — M5, korak 1: alergeni bebe

**Vlasnik**
- Prvo M5 (ekran sa planom) na računaru, pa tek onda aplikacija na internetu (Vercel, mejl).

**Dev (sitnice; menjaju se na zahtev)**
- M5 ide u 5 koraka, svaki svoj PR: alergeni → nedeljni plan i recept → zameni/zaključaj/ponovo →
  lista za kupovinu → ocene i "pojedeno".
- Ekran "Alergeni" (`/babies/<id>/allergens`): za svih 9 alergena jedan od 4 statusa (§7); čuva se svih 9
  odjednom. Bez ijednog sačuvanog statusa početna strana traži da se popuni pre prvog plana (BUSINESS_LOGIC
  §7: bez toga planer za dete 12+ meseci najčešće nema plan). Nepopunjen alergen = `unknown`.
- Tekstovi uz izbor objašnjavaju šta planer radi sa "još nije probano" (jedan nov, samo doručak / prepodnevna
  užina / ručak, razmak 3 dana) i da "reakcija"/"izbegavamo" isključuje namirnicu uz savet pedijatra.

## 2026-12-15 — M4: prijava, domaćinstvo, pozivnice, RLS

**Vlasnik**
- Model prijave i pozivnica: "super" (magic link na email, domaćinstvo, link za drugog roditelja).
- Nema mobilne (React Native) aplikacije za početak: web mora da bude **responsive** (telefon prvo).

**Dev (sitnice; menjaju se na zahtev)**
- Bezbednost na nivou baze (RLS), ne samo u kodu: server se kači kao vlasnik baze, ali sav kod
  aplikacije ide kroz `withUser` → `asUser` (uloga `authenticated` + id iz proverene sesije). Greška u
  kodu ne može da pokaže tuđe domaćinstvo. Isti RLS štiti i direktan pristup Supabase API-ju.
- Pozivnica: link `/invite/<kod>`, važi 7 dana, za jednu osobu; može ih biti više otvorenih.
  Ime domaćinstva se ne vidi pre prihvatanja (RLS), pa strana poziva ima opšti tekst.
- Prvo podešavanje (domaćinstvo + ime roditelja + beba) je jedan korak u jednoj transakciji; dvaput
  poslata forma ne pravi drugo domaćinstvo. Datum rođenja: ne u budućnosti, najviše 4 godine unazad.
- Ako je korisnik u više domaćinstava (npr. sam napravio svoje pa prihvatio poziv), početna strana
  prikazuje sva, jedno ispod drugog. Izbor "aktivnog" domaćinstva čeka M5 ako zatreba.
- Prijava: `proxy.ts` (Next 16 ime za middleware) osvežava sesiju i šalje neprijavljene na `/login`,
  uz povratak na traženu stranu (`?next=`, samo adrese unutar aplikacije). `/auth/confirm` prima i
  podrazumevani Supabase link (`?code=`, radi u istom pregledaču) i `?token_hash=` (radi na svakom
  uređaju, uz izmenjen email šablon).
- `.env` ključevi: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_DB_URL`
  (session pooler, port 5432); primer u `.env.example`. Lozinka baze se u URL-u automatski kodira
  (specijalni znakovi rade kako su upisani). Skripte nikad ne ispisuju URL ni poruku greške veze,
  samo kod ("pogrešna lozinka").
- `pnpm db:migrate --remote`, `db:seed --remote`, `db:check` za Supabase; bez `--remote` sve ostaje
  lokalno (PGlite).

## 2026-12-14 — Meso u planu, redosled ocena

**Vlasnik**
- "Koliko puta nedeljno meso" bira korisnik pri onboardingu; **podrazumevano 5**. → BUSINESS_LOGIC §5.2,
  `baby.meat_meals_per_week` (M7 dodaje pitanje u onboarding).
- Popravka nestabilnog testa ocena: "pravi". Supabase nalog otvoren (M4).

**Dev (sitnice; menjaju se na zahtev)**
- Meso se broji kao glavni obrok sa `main = meat` (kao riba, `main = fish`); užine se ne broje.
- Dodat i cilj "meso, riba ili jaje svaki dan" (SZO 2023, ⚠). Oba cilja su soft, 4 poena po nedostatku.
  Na pravom seed-u: pre 2–3 obroka sa mesom i 35% planova sa izvorom svaki dan; posle 5 i 100%, ostali
  ciljevi isti (60 seed-ova, podrazumevani profil).
- Podešavanje bebe ide u `config` plana (`meatMealsPerWeekMin`), pa se čuva u `config_snapshot` i plan
  ostaje ponovljiv i kad se podešavanje kasnije promeni.
- `meal_feedback.seq` (identity): dve ocene istog dana — važi kasnije upisana. `created_at` + slučajni uuid
  je bio nestabilan (PGlite meri vreme u milisekundama; redovi iste transakcije dele vreme).
- `pnpm plan --meat=N` za probu drugog broja.

## 2026-12-08 — Kinoa (sadržaj)

**Vlasnik**
- "Dodaj kinou." Kinoa ne smeta bebi; nije je bilo jer je nijedan recept nije koristio.

**Dev (sitnice; menjaju se na zahtev)**
- Sastojak `kinoa`: bez alergena; `mayContain: gluten` (informativno, kao heljda); napomena o ispiranju.
  ⚠ Bez `iron_source` dok nutricionista ne potvrdi (kao proso; heljda je `moderate`) — konzervativno:
  planer je ne broji kao izvor gvožđa.
- 4 recepta (`needs_review`): kaša od kinoe sa jabukom i cimetom (doručak **bez mleka**), kinoa sa
  piletinom (batak) i povrćem (ručak), kinoa sa mlevenom junetinom i paradajzom (večera), pljeskavice od
  kinoe i tikvice (večera, jede rukom). Seed: 74 sastojka, 96 recepata.
- Posledica: alergija na mleko sada ima plan (7 doručaka bez mleka); test to sada proverava.
- Test zamene obroka: za seed 9 sreda-ručak nema zamenu (susedni dani i večera blokiraju sve opcije) —
  planer to objašnjava; test sada prihvata objašnjeno odbijanje, a traži bar 8 od 10 uspešnih zamena.

## 2026-12-01 — M3: baza

**Vlasnik**
- "Samo nastavi sa M3" — šema po DATA_MODEL; Supabase nalog se otvara posle M3 (za M4).

**Dev (sitnice; menjaju se na zahtev dok u bazi nema pravih podataka)**
- Drizzle 0.45 + drizzle-kit 0.31 (stabilne; 1.0 je još RC). Lokalna baza i testovi: PGlite 0.5
  (Postgres u WebAssembly-ju, bez Docker-a i bez naloga), u `.pglite/dev`. Drajver za pravi Postgres
  stiže u M4.
- Enum vrednosti u bazi dolaze iz `src/domain/enums.ts`; nema dupliranja lista.
- **Slug je globalni identitet** sastojka i recepta (i budućih korisničkih; M6 generiše jedinstven slug).
  Planer radi sa slug-ovima, pa plan iz baze i plan iz JSON-a za isti profil i seed moraju biti isti — test.
- **Planer ne zavisi od redosleda recepata** (BUSINESS_LOGIC §4.8): pre M3 je isti skup recepata drugim
  redom davao drugi plan; sada ih planer sam poređa po slug-u. Posledica: planovi iz `pnpm plan` za isti seed
  izgledaju drugačije nego pre M3 (pravila su ista).
- Ocena plana više ne sadrži `-0` (JSON u bazi ga pretvara u `0`, pa učitan plan ne bi bio jednak originalu).
- Integritet u bazi, ne samo u kodu: složeni FK (plan ↔ beba istog domaćinstva; stavka liste ↔ plan istog
  domaćinstva), CHECK-ovi (ponedeljak, dan 0–6, količina > 0, `default_unit` ≠ pinch, sistemski recept bez
  domaćinstva), jedinstvenost (jedan aktivni plan po bebi i nedelji, sastojak jednom u receptu).
- Uz plan se čuva korišćena konfiguracija (`config_snapshot`), da isti seed reprodukuje plan i posle
  promene podrazumevanih težina. Ponovno generisanje arhivira stari plan i zadržava zaključane slotove.
- Seed u bazu: validira sve pre upisa; idempotentan (upisuje samo promenjeno); sistemski recept koji
  nestane iz JSON-a se arhivira (stari planovi pokazuju na njega); ne prepisuje recept domaćinstva sa istim slug-om.
- "Poslednje uvođenje alergena" (§7) = najkasniji unos u dnevniku pre ponedeljka planirane nedelje.
  Dve ocene istog dana (§8) ⇒ važi poslednja uneta.
- Odloženo: `household.invite_code` (M4, uz tok pozivnice), `baby.dietary_pattern` (backlog), veza
  korisničkih kolona na `auth.users` (M4), `legacyId` recepta se ne čuva u bazi.
- Brisanje domaćinstva briše sve njegove podatke (bebe, planove, ocene, listu), a katalog ostaje — test (za M7).

## 2026-12-01 — M2: planer

**Vlasnik**
- Beba nema alergija i jede sve; za test je kikiriki označen kao alergen (`pnpm plan` ga podrazumevano izbegava).

**Dev (sitnice; menjaju se na zahtev)**
- Lokalno poboljšanje 5 najboljih planova (BUSINESS_LOGIC §4b): bez njega ~10% planova ima dan bez
  gvožđa; sa njim 0 od 200. Plan traje ~120 ms.
- Ocene obroka ulaze i u ocenu plana (`preference × ln(težina)`, §8), da poboljšanje ne poništi "voli/ne voli".
- Zaključani obrok koji postane nebezbedan (npr. alergen sada `avoid`) se zamenjuje uz upozorenje (§3.12).
- Ciljevi i težine (§5) su u `src/domain/config.ts`; brojevi su početni i podesivi. ⚠
- "Riba" = glavni obrok sa `main = fish`; "crveno meso" = meso sa `strong` izvorom gvožđa.
- Dnevni cilj za gvožđe računa i užine; nedeljni (≥ 7) samo doručak/ručak/večeru.
- Prikaz liste: komadi/kašike ↑ 0,5, kriške ↑ 1, grami ↑ 5, ml ↑ 10; prstohvat = "po ukusu".
- Testovi: 3 property fajla × 200 seed-ova (podrazumevani profil, test-beba, uvođenje alergena) +
  scenariji. `pnpm test:quick` koristi 20 seed-ova za brz lokalni rad; CI pokreće punih 200.
- Katalog: dodato `riceProduct` (pirinač, pirinčani krekeri) za pravilo "najviše 4 obroka sa pirinčem".

**Nalazi za doradu recepata**
- ~~**Alergija na mleko ⇒ nema plana**: samo 6 od 20 doručaka je bez mleka, a nedelji treba 7 različitih.~~
  Rešeno 2026-12-08 kašom od kinoe (7. doručak bez mleka). Još 2–3 bi dala izbor.
- Ručkovi/večere bez povrća (riblji štapići, kesadilja, tost sa ćuretinom) često ruše cilj "povrće u
  svakom ručku i večeri" (~35% planova).
- Kad je riba neuvedena, cilj "2 ribe" se često ne ispuni (riba tada sme samo pre podne, a ribljih
  ručkova je malo).

## 2026-11-29 — M1: domen + podaci

**Vlasnik**
- Užine: uobičajene namirnice (voće, bundeva, povrće), domaće stvari i popularni kupovni bebi grickalice.
  Dev tumačenje "bebicinki": dečiji keks, pirinčani krekeri i kukuruzni štapići za bebe, uvek u verziji
  bez dodatog šećera/soli, uz napomenu "proveriti deklaraciju". ⚠
- Recepti će se dorađivati posle faza; 18 meseci (prelazak u `18_24`) rešavamo posle M-faza.
- Git/GitHub: lični nalog (`MilanPoznan`, poznan.milan@gmail.com), nikako poslovni. Repo:
  `github.com/MilanPoznan/baby-planer`, remote preko SSH aliasa `github-private`.

**Dev (sitnice; menjaju se na zahtev)**
- Enum `eggs` → `egg` (jednina, isto kao kategorija sastojka). `high_fiber` odložen (pravilo nije definisano).
- Jedinice: `default_unit` može biti bilo koja jedinica osim prstohvata (humus u kašikama, hleb u kriškama);
  kašika/kašičica ↔ ml su univerzalne (15/5 ml); sve ostalo samo preko `unitFactors` sastojka; bez
  pogađanja. Zamenjuje `grams_per_piece` / `ml_per_tbsp` iz DATA_MODEL. → BUSINESS_LOGIC §10, DATA_MODEL
- Sastojak ima `mayContain` (tragovi, informativno), `needsReview` i `note`. → DATA_MODEL
- Šeme su stroge: nepoznato polje (greška u kucanju, ili ručno upisani `allergens` na receptu) se odbija.
- Katalog: 73 sastojka. Konzervativni izbori ⚠: ovas = gluten; kore za lazanje = jaja + gluten; dečiji keks =
  mleko + gluten (tragovi jaja); testenina = tragovi jaja; heljda = tragovi glutena; mleveno ćureće meso
  nije izvor gvožđa (nepoznat udeo tamnog mesa); humus = `moderate` izvor gvožđa (leblebije), sadrži susam.
- Validator kataloga zahteva: mlečni proizvod ⇒ `milk`, jaje ⇒ `egg`, riba ⇒ `fish`; jedno ime/alias
  pripada samo jednom sastojku (varijante = isti sastojak). Test dodatno proverava imena (npr. "jogurt" ⇒ mleko).
- Očekivani alergeni za test (nezavisna provera): za 60 starih recepata prepisani iz ručnih lista prototipa,
  za užine napisani ručno. Svi se poklapaju sa izračunatim.
- Izmene sadržaja pri prenosu: r18 paprika 40 g → ¼ kom; v10 "kuvani pirinač 100 g" → pirinač 40 g
  (napomena: može ostatak); v13 dodato ulje (pominje se u koraku); d20 hleb → integralni hleb; v14 pečena
  ćuretina → ćureći file (pečen kod kuće, bez soli); d08 grčki jogurt → jogurt (napomena "grčki");
  ispravljeni koraci d02, d18, r04.
- Alati: `tsx` za skripte; `pnpm seed:check` (provera + pregled na srpskom). Srpske labele u `src/i18n/sr.ts`.

**Zapažanja za doradu recepata (ne blokira M2)**
- Doručak: nijedan od 20 recepata nije bez alergena (dete sa alergijom na mleko + gluten + jaja ne bi
  imalo doručak).
- Bogati gvožđem po strogoj definiciji: doručak 3, ručak 6, večera 2, užina 2. Cilj ≥ 7/21 glavnih obroka
  nedeljno je ostvariv, ali tesan; planer (M2) će pokazati.
- Nijedan ručak nije `quick` (≤ 15 min); radnim danima limit je 40 min, pa to nije problem.

## 2026-11-29 — posle čitanja dokumentacije (pre M0)

1. **Pilot sa ambicijom proizvoda** (vlasnik). Prvo za nas dvoje, ali se gradi tako da se kasnije bilo koji
   roditelj može sam registrovati. Posledice: više domaćinstava + RLS od početka (već u DATA_MODEL);
   onboarding pita koje je alergene dete već uvelo (inače planer za većinu dece ne može da napravi plan);
   pre javnog puštanja obavezan pregled sadržaja (pedijatar/nutricionista) i politika privatnosti.
2. **Gvožđe** (vlasnik: "nije toliko bitno za pilot, smanji"). Nedeljni cilj `iron_rich` smanjen sa ≥ 10 na
   **≥ 7 od 21** glavnih obroka (`ironRichWeeklyMin`). Stroga definicija izvora ostaje.
   Dev: belo pileće/ćureće meso (file) nije `moderate` izvor (doslovno po §5.2 "tamno meso");
   dnevni cilj (≥ 1 `iron_rich`) računa i užine. → BUSINESS_LOGIC §5.2
3. **Uvođenje alergena** (vlasnik prihvatio predlog). Recept uvodi najviše 1 nov alergen; alergen je
   "u uvođenju" do kraja nedelje posle prvog pojavljivanja i sme samo u doručak / prepodnevnu užinu / ručak;
   razmak između prvih pojavljivanja različitih novih alergena ≥ 3 dana. → BUSINESS_LOGIC §7
4. **Med** (vlasnik). Zabranjen pre 12 meseci (`min_age_months = 12`), nije `blocked`.
   Dev: sistemski recepti ipak ne koriste med (kao ni šećer), jer smernice savetuju bez dodatog šećera
   do 2. godine; korisnik ga može staviti u svoj recept od 12 meseci. ⚠ → CLAUDE.md, BUSINESS_LOGIC §3.5
5. **Soft ciljevi u testovima** (dev, prema predlogu). Hard pravila se proveravaju na svim seed-ovima i
   profilima; soft ciljevi (gvožđe dnevno, broj ribljih obroka) samo na podrazumevanom profilu. → BUSINESS_LOGIC §14
6. **Sadržaj** (vlasnik). U M1 dev piše ~30 novih užina i popunjava katalog sastojaka; sve ostaje
   `needs_review` dok ne pregleda pedijatar/nutricionista.

## 2026-11-29 — M0 (dev)

- Next.js 16.4 (App Router, Turbopack), React 19, TypeScript strict + `noUncheckedIndexedAccess`,
  Tailwind 4, shadcn/ui (preset base-nova), Vitest 5, ESLint 9 + Prettier, pnpm 10, Node ≥ 20.9.
- `src/domain` čistoća se proverava ESLint pravilom (zabranjeni importi Next/React/Supabase/Drizzle/Node,
  `Math.random`, `Date.now`, `new Date()` bez argumenta) i testom koji proverava da pravilo radi.
- `pnpm typecheck` = `next typegen && tsc` (Next generiše tipove kao `LayoutProps`).
- Komande `db:*` stižu u M3 zajedno sa Drizzle-om (ne pravimo ništa unapred).
- Ikonice su privremene (zeleni kvadrat, tanjir); prave stižu sa nazivom proizvoda.
- `AGENTS.md` generiše Next (uputstvo za AI alate); čuva se u repou da `next dev` ne prlja git.
- Jezik: UI tekstovi u `src/i18n/sr.ts`; komponente ne hardkoduju tekst.

## Otvoreno (čeka vlasnika)

- Beba puni 18 meseci krajem marta 2027; stepen `18_24` je placeholder. Vlasnik: rešavamo posle M-faza.
  Predlog: ručno ostaviti `12_18`, ili označiti seed recepte da važe i za `18_24`.
