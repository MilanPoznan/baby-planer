# CLAUDE.md — Beba Planer (radni naziv)

Mobilna web aplikacija (PWA) u kojoj dva roditelja zajedno planiraju nedeljne obroke za bebu/dete:
doručak, užina, ručak, užina, večera. Plan se generiše po pravilima (uzrast, alergeni, raznovrsnost,
gvožđe, riba…), oba roditelja ga vide uživo, a lista za kupovinu se pravi automatski.

Prvo se testira na malom broju ljudi (nekoliko domaćinstava), a kasnije možda postaje pravi proizvod.

## Pročitaj prvo (redom)
1. `docs/PRODUCT.md` — šta pravimo, za koga, šta je u v1 a šta kasnije
2. `docs/BUSINESS_LOGIC.md` — SVA pravila planiranja i bezbednosti (srce proizvoda)
3. `docs/DATA_MODEL.md` — tabele, relacije, RLS
4. `docs/ROADMAP.md` — milestone-ovi M0–M7 sa kriterijumima završetka
5. `prototype/` — prvi radni prototip logike (JS). Referenca, NE kopirati slepo (vidi "Poznate mane")

## Stack (odlučeno)
- **Next.js (App Router) + TypeScript (strict)**, PWA (instalira se na telefon)
- **Supabase**: Postgres + Auth (magic link) + Realtime (lista za kupovinu i plan uživo)
- **Drizzle ORM** — šema i migracije su u repou (`src/db`), ne klikamo po Supabase UI-ju
- **Zod** za validaciju, **Vitest** za testove, **PGlite** za DB testove bez spoljnog servera
- **Tailwind + shadcn/ui**, mobile-first (ekran ~380px je primarni)
- Hosting: Vercel + Supabase (free tier za test)

## Arhitektura — pravila koja se ne krše
- `src/domain/` je **čist TypeScript**: bez importa iz Next-a, Supabase-a, Drizzle-a, bez `Date.now()`
  i `Math.random()` (RNG i "danas" se prosleđuju kao parametar). Tu žive: stages, rules, planner,
  scoring, allergens, shopping, units. 100% pokriveno testovima.
- `src/db/` — Drizzle šema, migracije, repository sloj koji mapira DB ↔ domain tipove.
- `src/app/` — UI i server actions. UI NE sadrži poslovna pravila; zove `domain` i `db`.
- `data/seed/` — sistemski sastojci i recepti kao JSON (izvor istine za seed). Seed je idempotentan.
- Planer je **deterministički**: isti `seed` + isti ulaz = isti plan.
- Alergeni recepta se **nikad ne unose ručno** — računaju se iz sastojaka (vidi BUSINESS_LOGIC §6).

## Jezik
- Razgovor sa korisnikom: **srpski (latinica)**, kratko i jasno, bez žargona.
- UI tekstovi: srpski (latinica). Držati ih u jednom mestu (i18n-ready), ne hardkodovati po komponentama.
- Kod, identifikatori, komentari, commit poruke: **engleski**. Enum vrednosti su engleske
  (`breakfast`, `snack_am`, `lunch`, `snack_pm`, `dinner`), a prikazne labele srpske.
- Sadržaj recepata (nazivi, koraci): srpski.

## Bezbednost sadržaja (najvažnije)
- Ovo je hrana za malu decu. Pogrešan alergen ili opasna namirnica je ozbiljan problem.
- Aplikacija **nije medicinski savet**. Prikazati jasnu napomenu pri registraciji i u podešavanjima.
- Svaki novi sistemski recept i svako pravilo o uzrastu/alergenima/količinama mora biti označeno
  `needs_review` dok ga pedijatar/nutricionista ne pregleda. Ne izmišljati brojeve (mg gvožđa,
  grame soli, ml mleka) bez izvora; ako ih treba, staviti TODO sa izvorom.
- Planer **nikad** ne sme da predloži recept koji krši hard constraint (alergen, zabranjena namirnica,
  uzrast). Ako nema dovoljno recepata — greška sa objašnjenjem, ne "snižavanje standarda".
- Podrazumevano: bez dodate soli i šećera; med je zabranjen pre 12 meseci (`min_age_months = 12`), a
  sistemski recepti ga ne koriste (⚠ smernice savetuju bez dodatog šećera do 2. godine); jaja potpuno
  ispečena, rizik od gušenja (cele orašaste plodove, celo grožđe, bobice treba seći/mrviti).

## Radni stil
- Vlasnik proizvoda nije programer-specijalista; voli korak-po-korak ("polako"), da vidi logiku kako
  radi pre nego što se pravi UI. Prvo objasni plan u 5–10 rečenica, pa radi.
- Mali commit-ovi, jedan milestone po grani. Posle svakog milestone-a: kratak rezime + šta je sledeće.
- Pre veće odluke koja se teško vraća (šema, auth model, naziv tabela) — pitaj. Sitnice odluči sam i zabeleži.
- Svaka promena pravila u BUSINESS_LOGIC.md mora imati test koji je pokriva.

## Komande
```
pnpm dev            # Next dev server (http://localhost:3000)
pnpm build          # produkcijski build
pnpm test           # Vitest (svi testovi)
pnpm test:domain    # samo src/domain
pnpm test:coverage  # testovi + pokrivenost (src/domain mora biti 100%)
pnpm typecheck      # next typegen + tsc
pnpm lint           # ESLint (uključuje pravilo "čist domain")
pnpm format         # Prettier
pnpm seed:check     # proveri data/seed i odštampaj pregled; `pnpm seed:check <slug>` = detalj recepta
pnpm plan           # nedeljni plan u terminalu (opcije: vidi zaglavlje scripts/plan.ts)
pnpm test:quick     # testovi sa 20 umesto 200 seed-ova (brzo, lokalno)
pnpm db:generate    # nova migracija iz src/db/schema.ts (posle svake izmene šeme; CI proverava)
pnpm db:migrate     # primeni migracije na lokalnu bazu (PGlite u .pglite/dev; `rm -rf .pglite` = reset)
pnpm db:seed        # idempotentan upis data/seed u lokalnu bazu
pnpm db:check       # veza sa Supabase bazom (SUPABASE_DB_URL u .env); `db:migrate|db:seed --remote` = Supabase
pnpm db:demo        # probna porodica + plan iz baze, snimljen; provera da isti seed daje isti plan
```
DB testovi (`src/db/*.test.ts`) rade na PGlite-u u memoriji — ne treba server ni nalog.
U transakciji uvek koristiti `tx`, nikad spoljni `db` (PGlite ima jednu konekciju ⇒ zaglavi se).
App kod (server actions, stranice) ide u bazu **samo** kroz `withUser(user, fn)` iz `src/server/db.ts`
(RLS kao prijavljeni korisnik). Nikad ne štampati `.env` vrednosti ni poruke grešaka veze (sadrže URL).

Odluke donete usput (sa datumom i razlogom) beleže se u `docs/DECISIONS.md`.

## Poznate mane prototipa (`prototype/`) koje v1 mora da ispravi
1. Nema užina (samo 3 obroka). Nova verzija: 5 slotova za 12–18 meseci.
2. Pravilo za gvožđe je preblago (skoro svaki recept ima oznaku). Treba stroga definicija izvora.
3. Lista za kupovinu ne spaja varijante istog sastojka ("jogurt" vs "jogurt (nezaslađen)") → treba katalog.
4. Alergeni su bili ručno upisani → greške (d11 mafini bez oznake mleka). Treba derivacija iz sastojaka.
5. Ključevi obroka su srpski bez dijakritika → preći na engleske enum-e.
6. Nema stepena uzrasta, feedback-a, praćenja alergena, korisničkih recepata, domaćinstva.
7. Količine u receptima su okvirne i nepregledane.

## Definition of Done (svaki milestone)
- Testovi zeleni, typecheck i lint čisti
- Dokumentacija (ovaj fajl + docs/) ažurirana ako se pravilo promenilo
- Kratak rezime korisniku na srpskom: šta radi, šta je ostalo, šta treba od njega
