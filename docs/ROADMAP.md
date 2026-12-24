# ROADMAP — milestone-ovi

Svaki milestone ima kriterijum završetka. Radi se redom; M0–M2 ne zahtevaju nikakve spoljne naloge.

## M0 — Scaffold
- Next.js + TS strict, pnpm, Vitest, ESLint/Prettier, Tailwind + shadcn/ui, PWA manifest
- Struktura: `src/domain`, `src/db`, `src/app`, `data/seed`, `docs`
- Skripte iz CLAUDE.md, CI (typecheck + lint + test)
- **Gotovo kad:** `pnpm test` i `pnpm dev` rade; prazna početna strana; README sa komandama.

## M1 — Domen + podaci
- Tipovi: `Stage, Slot, MealType, Allergen, Ingredient, Recipe, Plan…`
- `stages.ts` (izračunavanje stepena iz datuma rođenja, config po stepenu)
- Katalog sastojaka (`ingredients.json`) i konverzije jedinica (`units.ts`)
- Derivacija alergena i oznaka (`iron_rich`, `omega3`, `calcium_rich`, `quick`) iz sastojaka
- Prenos 60 recepata iz prototipa na nov format + **~30 novih užina**; ispravljeni alergeni
- Validator seed-a + testovi iz BUSINESS_LOGIC §14 (deo "Podaci")
- **Gotovo kad:** seed prolazi validaciju; 20/20/20/≥30; testovi zeleni.

## M2 — Planer v2 (čista logika, CLI)
- 5 slotova, hard constraints (§3), soft score (§5), uvođenje alergena (§7), feedback težine (§8)
- `generatePlan`, `swapSlot`, `regenerateUnlocked`, `explain`
- Lista za kupovinu (§10) sa agregacijom po sastojku
- CLI: `pnpm plan --seed=7 --baby-age=14 --list` štampa plan i listu
- Property testovi nad ≥ 200 seed-ova
- **Gotovo kad:** svi testovi iz §14 zeleni; CLI daje razuman plan; vlasnik je pregledao primer plana.

## M3 — Baza
- Drizzle šema (DATA_MODEL), migracije, seed u bazu, repository sloj
- DB testovi na PGlite (uklj. view `recipe_allergen`, ograničenja, unique indeksi)
- **Gotovo kad:** plan generisan iz baze i snimljen; isti seed reprodukuje isti plan.

## M4 — Auth, domaćinstvo, RLS (traži Supabase nalog)
- Magic link prijava, kreiranje domaćinstva, pozivnica (kod/link), profil deteta ✅ (kod)
- RLS politike + testovi izolacije domaćinstava ✅
- Ostalo: migracije i seed na Supabase (`pnpm db:migrate --remote`, `db:seed --remote`) i proba
  prijave uživo, čim veza sa bazom proradi
- **Gotovo kad:** dva naloga u istom domaćinstvu vide ista podatke; treći nalog ne vidi ništa.

## M5 — UI za planiranje (mobile-first)
- Alergeni bebe (početni statusi, izmena) ✅
- Nedeljni prikaz (dani × 5 slotova), "Napravi plan", detalj recepta ✅
- 🔒 zaključaj, 🔄 zameni, regeneriši ✅
- Feedback jednim klikom (voli/okej/ne voli/odbio), označi "pojedeno"
- Praćenje alergena (ekran + predlog iz §7)
- Lista za kupovinu sa štikliranjem + ručno dodavanje ✅ (osvežavanje na 10 s; Realtime posle deploy-a)
- Disclaimer ekrani
- **Gotovo kad:** vlasnik i supruga mogu da planiraju nedelju na telefonima, uživo.

## M6 — Korisnički recepti
- Forma za recept (sastojci iz kataloga, auto-alergeni, validacija po uzrastu), kloniranje sistemskog
- Neproveren sastojak sa deklaracijom
- Podešavanje: koristi sistemske / moje / oba
- **Gotovo kad:** dodat recept ulazi u planer i poštuje sva pravila.

## M7 — Priprema za testere
- Onboarding (uzrast, alergije, koliko puta nedeljno meso — podrazumevano 5), prazna stanja, greške razumljive
- Prikaz napomene "nije medicinski savet", politika privatnosti, brisanje naloga/podataka
- Minimalna analitika (bez ličnih podataka): generisano planova, zamena, feedback
- Obrazac za povratnu informaciju unutar aplikacije
- Deploy (Vercel + Supabase prod projekat), backup plan
- **Gotovo kad:** 3 testera domaćinstva mogu da se registruju sami, bez pomoći.

## Posle testa (Backlog) — vidi PRODUCT.md
Batch kuvanje, porodični obrok, zalihe, podsetnici, nutritivni pregled, više dece, PDF, deljenje recepata, ostali stepeni.

## Rizici
- **Sadržaj bez pregleda pedijatra/nutricioniste** → recepti ostaju `needs_review`; ne reklamirati kao savet.
- **Premalo recepata za raznovrsnost** → proveriti `NOT_ENOUGH_RECIPES` na realnim isključenjima (3 alergena).
- **Realtime konflikti** (dva roditelja menjaju isto) → last-write-wins + prikaz ko je menjao.
- **Supabase free tier pauza** posle neaktivnosti → pre testa preći na pro ili podesiti "keep alive".
- **Obim** → držati se redosleda; UI tek posle M2 (logika prvo).
