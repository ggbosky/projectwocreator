/**
 * House style of @projectwoofficial (Instagram). The user only writes the TOPIC;
 * these rules are appended to every AI illustration while the style is on.
 */
export type PwBackground = "auto" | "light" | "dark" | "orange";

export const PW_BACKGROUNDS: Record<PwBackground, string> = {
  auto: "Auto podle tématu",
  light: "Světlé — krémová mřížka",
  dark: "Tmavé — oranžová záře",
  orange: "Oranžové — paprsky (versus)",
};

const BG_RULES: Record<Exclude<PwBackground, "auto">, string> = {
  light: "Světlé: teplá krémová #F6F2EC s jemnou šedou mřížkou (čtverečky cca 40 px, čáry #E8E2D9) a pár rozházenými drobnými oranžovými tečkami.",
  dark: "Tmavé: téměř černá #141210 s jemnou mřížkou a slabou oranžovou září (radial glow) zdola.",
  orange: "Oranžové (pro „versus“/kontroverzní témata): sytá oranžová #FF5A1F s paprsky (sunburst) ze středu.",
};

export function projectwoStylePrompt(topic: string, bg: PwBackground, mascotSpace: boolean) {
  const background =
    bg === "auto"
      ? `Vyber jedno podle nálady tématu (výchozí světlé):\n- ${BG_RULES.light}\n- ${BG_RULES.dark}\n- ${BG_RULES.orange}`
      : `- ${BG_RULES[bg]}`;
  return `Nakresli grafiku pro Instagram Project Two (webové studio) přesně ve stylu účtu @projectwoofficial. Pravidla stylu:

FORMÁT A KOMPOZICE
- Svislý formát. Nahoře vlevo krátký nadpis-háček, uprostřed jedna hlavní „UI scéna“${mascotSpace ? ", vpravo dole volné místo pro maskota" : ""}.
- Hodně vzduchu, max. 1 hlavní motiv + 2–3 malé doplňky. Žádné přeplácání.

POZADÍ
${background}

NADPIS
- Vlevo nahoře, bezpatkové tučné písmo (font-family="Inter, 'Helvetica Neue', Arial, sans-serif", font-weight 800), černé #111 na světlém, bílé na tmavém, velikost cca 6 % výšky plátna.
- Jedno klíčové slovo zvýrazněné: kurzíva v patkovém písmu (font-family="'Instrument Serif', 'Playfair Display', Georgia, serif", font-style italic) oranžově #FF5A1F, NEBO přeškrtnuté/vybledlé šedé slovo na konci (efekt „nedopsané věty“).
- Nadpis je krátký, hovorový, česky, max. 6 slov. Text se nesmí dotýkat okrajů (min. 6 % odsazení).

HLAVNÍ MOTIV = PLOCHÉ UI KARTY
- Kreslené rozhraní: mobil (iPhone s tlustým černým rámem), okno prohlížeče, e-shop karta produktu, mapa, recenze s hvězdičkami, kolo štěstí, tlačítka.
- Karty: bílé, zaoblené rohy 16–20 px, tlustý černý obrys 3–4 px a TVRDÝ posunutý stín (neo-brutalism: černý obdélník stejného tvaru posunutý 6 px dolů-doprava pod kartou, bez rozmazání — žádný feGaussianBlur). Lehce natočené o 2–5° (transform rotate).
- Velká čísla a ceny tučně oranžově #FF5A1F (např. „2“, „299 Kč“), stará cena přeškrtnutá šedě.
- Malé černé pill štítky (rx = poloviční výška) s bílým textem (např. „žádný hovor“, „zatoč a vyhraj!“).
- Monospace poznámky v šedé #8A847C (font-family="ui-monospace, Menlo, monospace"), styl kódu: „// ťuk 1 · nic“, „// ilustrace“, „napiš do komentářů“.

DOPLŇKY
- 2–3 emoji jako <text> (👆 🤔 🛍️ 🎁 🚫 ✨ …), velké, s jemným stínem — působí jako 3D glossy ikony.
- Oranžové rohové závorky kolem výřezu (jako hledáček foťáku), krátké černé „akční čárky“ kolem důležitých věcí.

BARVY
- Jen: oranžová #FF5A1F (akcent), černá #111, bílá, krémová #F6F2EC, teplé šedé. Výjimečně jedna doplňková (zelený štítek, růžový pin), když to dává smysl. Žádné modré gradienty, žádný fialový AI vzhled.
${mascotSpace ? `
MASKOT
- Vpravo dole nech PRÁZDNÝ prostor cca 30 % šířky a 25 % výšky pro maskota (oranžová liška Project Two) — lišku NEKRESLI, vloží se dodatečně. Kolem toho místa můžou být 3–5 krátkých černých „wow“ čárek.
` : ""}
ZAKÁZÁNO
- Fotorealismus, stock fotky, gradientové bloby, neon, dlouhé texty, anglické nápisy (pokud nejde o název značky), logo jiné firmy jako hlavní prvek.

TÉMA: ${topic}`;
}

export const PW_TOPICS: { label: string; topic: string }[] = [
  { label: "Číslo nejde ťuknout", topic: "web kadeřnictví, kde na mobilu nejde kliknout na telefonní číslo; nadpis „Číslo, které nejde ťuknout“; mobil se zašedlým číslem a poznámkami „// ťuk 1 · nic“, „// ťuk 2 · nic“" },
  { label: "Otevírací doba", topic: "zákazník hledá otevírací dobu podniku a na webu ji nenajde; nadpis „Kdy máte otevřeno?“; okno prohlížeče s prázdnou sekcí a přemýšlejícím smajlíkem 🤔" },
  { label: "Starý vs. nový web", topic: "versus: starý web z roku 2014 vs. nový web od Project Two; nadpis „Web, který prodává“ s vybledlým slovem „nebo ne“; dvě karty vedle sebe, oranžové pozadí s paprsky" },
  { label: "E-shop cena", topic: "e-shop karta produktu, kde je cena schovaná až v košíku; nadpis „Kolik to stojí?“; velká cena 299 Kč oranžově, stará cena přeškrtnutá" },
  { label: "Recenze na Googlu", topic: "firma má skvělé recenze na Googlu, ale web je vůbec neukazuje; nadpis „5 hvězd, které nikdo nevidí“; karta recenze s hvězdičkami a mapa" },
  { label: "Kolo štěstí", topic: "web jako kolo štěstí — zákazník neví, kam kliknout; nadpis „Zatoč a najdi kontakt“; kolo štěstí s černým štítkem „zatoč a vyhraj!“" },
];
