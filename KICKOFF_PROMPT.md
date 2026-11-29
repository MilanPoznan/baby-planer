# KICKOFF PROMPT — nalepi ovo kao prvu poruku u novoj sesiji (VS Code / Claude Code)

Pre toga: napravi prazan folder za projekat, kopiraj u njega sadržaj ovog paketa (`CLAUDE.md`, `docs/`,
`prototype/`), otvori ga u VS Code-u i pokreni Claude Code u tom folderu.

---

Zdravo. Gradimo **Beba Planer** — mobilnu web aplikaciju (PWA) za dva roditelja da zajedno planiraju
nedeljne obroke za bebu (doručak, užina, ručak, užina, večera) uz automatsku listu za kupovinu.

Ja (vlasnik proizvoda) i supruga ćemo je koristiti za našu bebu od 14 meseci, zatim je dajemo nekolicini
poznanika da testiraju, a kasnije možda postaje pravi proizvod. Poslovnu logiku smo već razradili u
prethodnom razgovoru; ovde je cela dokumentovana. Ja nisam stručnjak za programiranje, volim da radimo
"polako", korak po korak, i da pre UI-ja vidim kako logika radi.

## Šta da uradiš PRVO (pre bilo kakvog koda)
1. Pročitaj redom: `CLAUDE.md`, `docs/PRODUCT.md`, `docs/BUSINESS_LOGIC.md`, `docs/DATA_MODEL.md`,
   `docs/ROADMAP.md`. Pregledaj `prototype/` (stari JS prototip logike; koristi ga kao referencu, ne kopiraj slepo).
2. Odgovori mi na srpskom (latinica), **do 15 rečenica**:
   - kako razumeš proizvod i ključna pravila (uzrasni stepeni, 5 slotova, alergeni izvedeni iz sastojaka,
     uvođenje alergena, feedback, lista za kupovinu, korisnički recepti)
   - šta ti je nejasno ili kontradiktorno u dokumentima (konkretno, sa referencom na odeljak)
   - koje odluke očekuješ od mene
3. Tek kad potvrdim, počni **M0 (scaffold)** pa **M1 (domen + podaci)** iz `docs/ROADMAP.md`.
   Posle svakog milestone-a: kratak rezime, šta radi, šta je sledeće, šta treba od mene.

## Najvažnija pravila (detalji u dokumentima)
- Stack je odlučen: Next.js (App Router) + TypeScript strict + Supabase (Postgres/Auth/Realtime) +
  Drizzle + Zod + Vitest + PGlite + Tailwind/shadcn. Ne menjaj bez razgovora sa mnom.
- `src/domain` je čist TypeScript, deterministički (seed, bez `Math.random`/`Date.now`), 100% testiran.
  UI ne sadrži poslovna pravila.
- **Alergeni recepta se ne unose ručno** — računaju se iz kataloga sastojaka. (U prototipu je baš to
  proizvelo grešku: mafini sa jogurtom bez oznake mleka.)
- Planer **nikad** ne krši hard constraint (alergen, zabranjena namirnica, uzrast). Ako nema dovoljno
  recepata, vraća jasnu grešku umesto da popusti.
- Ovo je hrana za malu decu: ne izmišljaj medicinske brojke; sve što je ⚠ ili `needs_review` čeka pregled
  pedijatra/nutricioniste. Aplikacija nije medicinski savet.
- Kod/komentari/commit-ovi na engleskom; UI i sadržaj recepata na srpskom (latinica); razgovor sa mnom na srpskom.
- Mali commit-ovi, jedan milestone po grani; prvo plan u par rečenica, pa rad; pitaj pre odluka koje se teško vraćaju
  (šema, auth model).

## Šta već imamo
- `prototype/` — radi u Node-u (`node test.mjs`, `node cli.mjs --seed=7 --lista`): 60 recepata
  (20 doručaka, 20 ručkova, 20 večera, bez užina), planer sa tri obroka dnevno, lista za kupovinu.
- Poznate mane prototipa su navedene u `CLAUDE.md` — v1 ih mora ispraviti (užine, strožije gvožđe,
  katalog sastojaka, alergeni iz sastojaka, engleski enum ključevi, feedback, praćenje alergena…).

## Šta mi neće trebati odmah, ali će kasnije (nemoj ništa da pravis unapred)
Supabase nalog (M4), pedijatar/nutricionista za pregled sadržaja, naziv proizvoda, domen.

Kreni od koraka 1 (čitanje) i 2 (tvoj rezime i pitanja).
