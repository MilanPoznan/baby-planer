# PRODUCT — definicija proizvoda

## Problem
Roditelji male dece svaki dan odgovaraju na isto pitanje: "šta danas da jede beba?". Teško je pratiti
raznovrsnost, gvožđe, alergene, šta je već probalo i šta voli, i istovremeno kupiti sve što treba.
Dva roditelja često nemaju zajednički plan, pa se obroci ponavljaju ili se kupuje višak.

## Rešenje
Aplikacija koja za jedno dete generiše nedeljni plan (5 obroka dnevno), po pravilima za uzrast,
pamti šta dete voli i koje je alergene uvelo, pravi listu za kupovinu i omogućava da oba roditelja
vide i menjaju isti plan uživo.

## Korisnici
- **Primarni (v1 test):** vlasnik proizvoda i supruga (jedno domaćinstvo, jedno dete, 14 meseci),
  zatim nekoliko poznanika (testeri, svako svoje domaćinstvo).
- **Kasnije:** šira publika; moguće sopstvena aplikacija / monetizacija. Ništa ne graditi što to
  onemogućava (višedomaćinstveni model, RLS, bez hardkodovanja jednog korisnika).

## Uzrasni stepeni (stages)
Plan, pravila i recepti zavise od uzrasta deteta. Stepen se **računa iz datuma rođenja**, uz mogućnost
ručnog izbora (npr. dete koje kasni sa čvrstom hranom).

| Stepen | Ključ | Status u v1 |
|---|---|---|
| Do 12 meseci | `under_12` | placeholder (kasnije podeliti na 6–8 i 9–11; drugačija pravila: pire, uvođenje alergena) |
| 12–18 meseci | `12_18` | **implementirano** (20 recepata po glavnom obroku + užine) |
| 18–24 meseca | `18_24` | placeholder |
| 24–36 meseci | `24_36` | placeholder (uglavnom porodična hrana; važna je lista za kupovinu i skaliranje) |

Placeholder znači: stepen postoji u modelu i UI-ju, može se izabrati, ali prikazuje "uskoro" i ne
generiše plan (ili generiše iz recepata koji su označeni da važe za taj stepen, ako ih ima).

## Obroci (slotovi)
Za `12_18`: `breakfast`, `snack_am`, `lunch`, `snack_pm`, `dinner` (5 dnevno, 35 nedeljno).
Broj i vrsta slotova je konfiguracija po stepenu (vidi BUSINESS_LOGIC §1).
**Užina je obavezna** (odluka vlasnika).

## v1 feature-i (ulaze u prvu verziju za testere)
1. Registracija (magic link), domaćinstvo, pozivnica za drugog roditelja (link/kod)
2. Profil deteta (ime, datum rođenja, alergije/isključenja, već uvedeni alergeni, stepen auto/ručno)
3. Generisanje nedeljnog plana (5 slotova × 7 dana), deterministički po seed-u
4. Zaključavanje obroka 🔒, zamena jednog obroka 🔄, ponovno generisanje ostatka
5. Detalj recepta (sastojci, koraci, alergeni, vreme, napomena o seckanju/gušenju)
6. **Feedback po obroku:** voli / okej / ne voli / odbio (jedan klik) + beleška → utiče na planer
7. **Praćenje alergena:** šta je uvedeno, kada, reakcija; planer poštuje pravila uvođenja
8. **Lista za kupovinu uživo:** automatska, grupisana po kategorijama, oba telefona vide štikliranje odmah,
   mogućnost ručnog dodavanja stavki
9. **Korisnički recepti:** korisnik dodaje svoje recepte (sastojci iz kataloga), ulaze u njegov planer
10. Napomena "nije medicinski savet", osnovna politika privatnosti

## Kasnije (backlog, redosled okvirno)
- Kuvaj jednom, jedi dva puta (batch groups) + oznaka "u zamrzivač / odmrzni"
- Porodični obrok (skaliranje recepta na N osoba; bitno od 18 meseci)
- "Šta imam kod kuće" (zalihe; plan prvo troši njih; oduzimanje od liste za kupovinu)
- Podsetnici (push): "sutra odmrzni ćufte", "večeras namoči sočivo"
- Nedeljni nutritivni pregled (gvožđe, kalcijum, riba, povrće, raznovrsnost boja)
- Više dece u domaćinstvu (blizanci), poseban profil za svako
- Štampa/PDF plana
- Deljenje recepata među korisnicima (traži moderaciju)
- Dijeta: vegetarijanska / veganska
- Mleko/tečnosti u planu (zahteva pregled pedijatra)
- Nativna aplikacija (Capacitor/Expo) kad PWA dostigne limit

## Ne-ciljevi (v1)
- Medicinske preporuke, brojanje kalorija, praćenje rasta
- Društvena mreža, komentari, javni profili
- Plaćanje / pretplata
- Offline-first (PWA može da kešira, ali nije cilj)

## Uspeh testa (kako znamo da radi)
- Vlasnik i supruga ga koriste bar 3 nedelje zaredom bez vraćanja na papir/beleške
- ≥ 70% generisanih obroka prihvaćeno bez zamene
- Testeri: ≥ 3 domaćinstva generišu drugu nedelju plana
- Nula slučajeva da planer predloži obrok sa alergenom koji je korisnik isključio

## Otvorena pitanja (čekaju vlasnika proizvoda)
1. Naziv proizvoda (radni: "Beba Planer")
2. Ko je pedijatar/nutricionista koji pregleda sadržaj? (bez toga recepti ostaju `needs_review`)
3. Supabase nalog i domen (za M4)
4. Da li testerima treba pristup bez prijave (samo kod domaćinstva)? Podrazumevano: magic link.
