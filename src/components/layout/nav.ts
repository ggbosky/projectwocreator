import {
  Brain,
  ChartNoAxesColumn,
  Folder,
  GalleryHorizontal,
  Home,
  Image,
  LibraryBig,
  Palette,
  CalendarDays,
  Clapperboard,
  SearchCheck,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  id: string;
  to: string;
  label: string;
  sub: string;
  icon: LucideIcon;
  /** Decides the active item from the current location. */
  match: (path: string, search: URLSearchParams) => boolean;
  /** Show the number of unfinished concepts. */
  count?: "concepts";
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

const is = (p: string) => (path: string) => path === p;

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Start",
    items: [
      { id: "prehled", to: "/", label: "Přehled", sub: "rychlý start a rozpracované", icon: Home, match: is("/") },
      { id: "temata", to: "/trends", label: "Témata", sub: "AI najde trendy a zajímavosti", icon: SearchCheck, match: is("/trends") },
      { id: "statistiky", to: "/radar", label: "Statistiky", sub: "co funguje na Instagramu", icon: ChartNoAxesColumn, match: is("/radar") },
      { id: "viral", to: "/viral", label: "Virální potenciál", sub: "AI ohodnotí video: háček, udržení", icon: Brain, match: is("/viral") },
    ],
  },
  {
    title: "Tvořit",
    items: [
      {
        id: "post",
        to: "/studio?format=ig_post",
        label: "Nový post",
        sub: "fotka + titulek + text",
        icon: Image,
        match: (p, s) => p === "/studio" && s.get("format") !== "carousel",
      },
      { id: "carousel", to: "/studio?format=carousel", label: "Carousel", sub: "více slidů, swipe", icon: GalleryHorizontal, match: (p, s) => p === "/studio" && s.get("format") === "carousel" },
      { id: "reels", to: "/video", label: "Reels", sub: "video 9:16 s hlasem", icon: Clapperboard, match: is("/video") },
      { id: "grafika", to: "/graphics", label: "Grafika", sub: "šablony a AI ilustrace", icon: Palette, match: is("/graphics") },
    ],
  },
  {
    title: "Organizace",
    items: [
      { id: "plan", to: "/pipeline?view=calendar", label: "Plán publikace", sub: "kalendář a zásobník nápadů", icon: CalendarDays, match: (p, s) => p === "/pipeline" && s.get("view") === "calendar" },
      { id: "koncepty", to: "/pipeline", label: "Koncepty", sub: "uložená rozpracovaná práce", icon: Folder, match: (p, s) => p === "/pipeline" && s.get("view") !== "calendar", count: "concepts" },
      { id: "knihovna", to: "/media", label: "Knihovna", sub: "fotky, videa, hudba", icon: LibraryBig, match: is("/media") },
    ],
  },
  {
    title: "Nastavení",
    items: [
      { id: "styl", to: "/brand", label: "Můj styl a AI", sub: "hashtagy, výzvy, AI klíč", icon: SlidersHorizontal, match: (p) => p === "/brand" || p === "/settings" },
    ],
  },
];

export const NAV_ITEMS = NAV_SECTIONS.flatMap((s) => s.items);

/** Flat list kept for the command palette. */
export const NAV = NAV_ITEMS.map((i) => ({ to: i.to, label: i.label, icon: i.icon, end: i.to === "/" }));
