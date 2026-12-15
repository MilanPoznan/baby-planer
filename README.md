# Beba Planer (radni naziv)

PWA u kojoj dva roditelja zajedno planiraju nedeljne obroke za bebu (doručak, užina, ručak, užina, večera),
uz automatsku listu za kupovinu. Status: **pilot u izradi** (vidi `docs/ROADMAP.md`).

> Aplikacija ne zamenjuje savet pedijatra. Alergeni i uzrasna pravila su opšte smernice.

## Pokretanje

Potrebno: Node.js ≥ 20.9 i pnpm 10.

```bash
pnpm install
cp .env.example .env   # pa upiši vrednosti iz Supabase projekta
pnpm dev               # http://localhost:3000
```

## Komande

| Komanda | Šta radi |
|---|---|
| `pnpm dev` | razvojni server |
| `pnpm build` / `pnpm start` | produkcijski build / pokretanje builda |
| `pnpm test` | svi testovi (Vitest) |
| `pnpm test:domain` | samo poslovna logika (`src/domain`) |
| `pnpm test:coverage` | testovi + pokrivenost (`src/domain` mora biti 100%) |
| `pnpm typecheck` | provera tipova |
| `pnpm lint` | ESLint |
| `pnpm format` | formatiranje koda (Prettier) |
| `pnpm seed:check` | proveri sastojke i recepte i odštampaj pregled |
| `pnpm seed:check <slug>` | detalj jednog recepta sa izračunatim alergenima i oznakama |
| `pnpm plan` | nedeljni plan za probni profil (14 meseci, izbegava kikiriki) |
| `pnpm plan --seed=7 --list` | drugi plan + lista za kupovinu |
| `pnpm plan --swap=2-lunch` | zameni sredin ručak (dani 0–6, obroci: breakfast, snack_am, lunch, snack_pm, dinner) |
| `pnpm plan --unknown=egg,fish` | jaja i riba još nisu uvedeni (planer ih uvodi po pravilima) |
| `pnpm plan --explain` | ocena plana po pravilima |
| `pnpm test:quick` | testovi sa 20 seed-ova umesto 200 (brže) |
| `pnpm db:migrate` | napravi/ažuriraj lokalnu bazu (`.pglite/dev`; obriši folder `.pglite` za početak od nule) |
| `pnpm db:seed` | upiši sastojke i recepte iz `data/seed` u bazu (ponovno pokretanje menja samo izmenjeno) |
| `pnpm db:demo` | probna porodica u bazi + plan iz baze, snimljen, i provera da isti seed daje isti plan |
| `pnpm db:demo --seed=12` | novi plan za istu nedelju (stari se arhivira) |
| `pnpm db:check` | proveri vezu sa Supabase bazom (bez ispisa lozinke) |
| `pnpm db:migrate --remote` | primeni migracije na Supabase bazu |
| `pnpm db:seed --remote` | upiši sastojke i recepte u Supabase bazu |
| `pnpm db:generate` | nova migracija posle izmene `src/db/schema.ts` (za programere) |

## Struktura

```
src/domain/   poslovna logika: čist, deterministički TypeScript (bez Next/Supabase/Date.now/Math.random)
src/db/       Drizzle šema, migracije, repository (baza ↔ domen), testovi na PGlite-u
src/app/      Next.js UI i server actions (bez poslovnih pravila)
src/server/   serverski pomoćnici za app: Supabase sesija, trenutni korisnik, baza kao korisnik (RLS)
src/lib/      male čiste pomoćne funkcije (forme, putanje prijave, datumi)
src/i18n/     svi UI tekstovi (srpski, latinica)
data/seed/    sistemski sastojci i recepti (JSON, od M1)
docs/         proizvod, poslovna pravila, model podataka, roadmap, odluke
prototype/    stari JS prototip logike (samo referenca)
```

## Dokumentacija

1. `CLAUDE.md` — pravila rada i arhitekture
2. `docs/PRODUCT.md` — šta pravimo i za koga
3. `docs/BUSINESS_LOGIC.md` — sva pravila planiranja i bezbednosti
4. `docs/DATA_MODEL.md` — tabele i RLS
5. `docs/ROADMAP.md` — milestone-ovi
6. `docs/DECISIONS.md` — dnevnik odluka
