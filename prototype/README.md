# Prototip (referenca)

Prvi radni prototip logike, čist Node.js (ESM), bez zavisnosti.

```
node test.mjs                      # validacija podataka + pravila na 30 seed-ova
node cli.mjs --seed=7 --lista      # nedeljni plan + lista za kupovinu
node cli.mjs --seed=3 --bez=jaja,riba --ne=tofu
node cli.mjs --seed=3 --swap=2-rucak
```

Šta sadrži: `recipes.mjs` (60 recepata, srpski, bez užina), `planner.mjs` (generisanje, zamena, lista).

Šta v1 menja (vidi CLAUDE.md "Poznate mane"): užine, katalog sastojaka, derivacija alergena, stroža definicija
gvožđa, engleski ključevi (`breakfast…`), feedback, praćenje alergena, stepeni uzrasta, korisnički recepti.

Tekstove recepata (nazivi, koraci) možeš preneti u `data/seed/`, ali sastojke mapiraj na katalog,
a polje `allergens` iz prototipa ignoriši (računa se iz sastojaka). Svi recepti su i dalje `needs_review`.
