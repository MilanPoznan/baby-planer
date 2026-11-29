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
} as const;

export type Messages = typeof sr;
