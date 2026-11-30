# DECISIONS — dnevnik odluka

Kratko: šta je odlučeno, zašto, i gde je primenjeno. Najnovije na vrhu.
"Vlasnik" = vlasnik proizvoda; "dev" = sitnica koju je odlučio razvoj (može se promeniti na zahtev).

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

- Beba puni 18 meseci krajem marta 2027; stepen `18_24` je placeholder. Predlog: do tada ili ručno
  ostaviti `12_18`, ili označiti seed recepte da važe i za `18_24`.
- GitHub repo za CI (fajl `.github/workflows/ci.yml` postoji i čeka remote).
