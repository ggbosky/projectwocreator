# Project Two — Creator Studio

Interní nástroj [Project Two](https://projectwo.com/) pro tvorbu virálního obsahu (Instagram Reels, TikTok, LinkedIn, X):
**najdi virální tvůrce → pochop, proč to fungovalo → vygeneruj hotový scénář / post pro Project Two → naplánuj → pošli do CRM.**

Designově navazuje na [Project Two CRM](https://ggbosky.github.io/projectwodashboard/) — tmavé UI, ember oranžová `#FF5A0F`,
Inter + Instrument Serif, skleněné panely, světlý režim jedním klikem.

| Sekce | Co umí |
|---|---|
| **Virální potenciál** | Nahrajete video → v prohlížeči se změří střih, pohyb a hlasitost, AI (Gemini video vidí i slyší, Claude dostane snímky) odhadne odezvu mozku diváka: **3D model skutečného mozku s fMRI heatmapou** (FreeSurfer fsaverage5), virální skóre, síla háčku, hold rate, 7 oblastí s cílovými zónami a tipy, křivka pozornosti synchronizovaná s videem, co vylepšit, úpravy střihu, lepší háčky, historie verzí. Je to odhad (AI + měření), ne skutečné fMRI. |
| **Dashboard** | KPI pipeline, nejvirálnější posty v oboru, stav Brand Brain, plán na 14 dní |
| **Trend Radar** | Živé hledání trendů (Claude + web search), kalendář příležitostí (Black Friday, Wrapped, Vánoce…), knihovna virálních formátů včetně „Tehdy vs. dnes (GTA V → GTA VI)“, žhavost × shoda se značkou, nápady pro Project Two jedním klikem do Studia nebo videa |
| **Video Studio** | AI storyboard po záběrech (prompty pro Veo, Kling, Sora, Runway, Hailuo, Higgsfield, Midjourney), přímé generování klipů přes fal.ai / Replicate, nahrání vlastních klipů, sestřih s virálními titulky (karaoke, herní, minimal), přechody, progress bar, hudba a voiceover, **export hotového MP4/WebM** |
| **Grafika** | 9 animovaných šablon (web v mobilu se scrollem, web v prohlížeči, před/po, notifikace poptávek, počítadlo, checklist, recenze, meme, titulek) → PNG, animace MP4 nebo scéna do videa; AI vyplní texty; **AI ilustrace** (Claude kreslí SVG mockupy, infografiky, scény) |
| **Knihovna médií** | Nahrávání (drag & drop), fotky, screenshoty, AI klipy, hudba; **natáčení kamerou s teleprompterem** a **záznam obrazovky**; vše použitelné ve videích, karuselech a grafikách |
| **Viral Radar** | Hledání tvůrců a trendů podle klíčových slov, filtry platforem/jazyka/dosahu, Viral Score, engagement, štítky (Edukace, Kontroverze, Příběh…), Swipe File, **rozbor odkazu** (Hook · Retence · Storytelling · Vizuál · CTA) |
| **AI Content Studio** | Trend-jacking, designer karuselů (PNG 1080×1350, šablona tehdy/dnes, AI obrázky), remix virální reference → 3 hooky (text na obrazovce + mluvené slovo), scénář po vteřinách, B-roll/kamera/střih/titulky, popisek + hashtagy; karusel 7 slidů; LinkedIn post; X vlákno |
| **Pipeline & Kalendář** | Kanban (Nápady → Vygenerováno → K natočení → Hotovo → Publikováno) a měsíční kalendář, obojí drag & drop; **Odeslat do Project Two CRM** (podepsaný JSON webhook) |
| **Brand Brain** | Popis byznysu, produkty, USP, persony (bolesti/touhy), tone of voice, zakázaná slova, referenční posty |
| **Nastavení** | API klíče (šifrovaně v Supabase Vault), tým a role, CRM webhook, export/seed dat, motiv |

## Rychlý start (demo, bez backendu)

```bash
npm install
```

```bash
npm run dev
```

Otevřete <http://localhost:5173>, přihlaste se jménem `karel` nebo `marek` a výchozím heslem týmu. Při prvním přihlášení aplikace vynutí nastavení vlastního hesla. Jiné účty neexistují.

## Ostrý provoz

Supabase Auth (bez veřejné registrace) + Postgres s RLS + Edge Functions s Claude/Apify/YouTube:
**[docs/SETUP.md](docs/SETUP.md)** — návod krok za krokem (založení projektu, admin účet, vypnutí registrací, API klíče, nasazení).

Architektura, bezpečnostní tok, datový model a formát CRM payloadu: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Struktura

```
src/
  pages/            Login, ResetPassword, Dashboard, Radar, Studio, Pipeline, Brand, Settings
  components/       ui/ (shadcn-style primitiva), layout/, radar/, studio/, pipeline/
  store/            auth (demo + Supabase), data (optimistické mutace), ui (motiv)
  lib/repo/         Repository: LocalRepository (demo) | SupabaseRepository (RLS)
  lib/ai/           service (přepínač), localEngine (demo AI), localRadar
  lib/crm.ts        CRM payload + odeslání
  data/seed.ts      Brand Brain Project Two + ukázkoví (fiktivní) tvůrci a virální posty
supabase/
  migrations/       SQL schéma, RLS politiky, Vault funkce
  functions/        ai-generate, ai-analyze, viral-radar, crm-sync, admin-users (Deno)
```

## Skripty

| Příkaz | Popis |
|---|---|
| `npm run dev` | vývojový server |
| `npm run build` | typecheck + produkční build do `dist/` (+ `404.html` pro SPA routing) |
| `npm run preview` | náhled buildu |
| `npm run hash-password -- "heslo"` | PBKDF2 `salt:hash` výchozího hesla pro `VITE_DEMO_USERS` |

> Ukázkoví tvůrci v `src/data/seed.ts` jsou fiktivní profily sloužící k vyzkoušení. Skutečná data dodá Viral Radar
> po vložení Apify / YouTube klíčů.
