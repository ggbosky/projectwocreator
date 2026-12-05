import { useMemo, useState } from "react";
import { safeStorage } from "@/lib/storage";
import { useData } from "@/store/data";

const FOX_NAME = /li[sš]k|fox|maskot|mascot/i;
const KEY = "pw-gfx-mascot";

/** Value of the built-in Project Two fox in the mascot pickers. */
export const BUILTIN_FOX = "builtin";
/** The Project Two fox bundled with the app — one waving pose per expression. */
export const BUILTIN_FOX_POSES = [1, 2, 3, 4, 5, 6].map((n) => `/mascot/fox-${n}.webp`);

/**
 * The Project Two fox. One choice shared by Graphics, Video and the carousel
 * designer. Without a choice it uses a fox from the media library (name contains
 * "liška"/"fox") and falls back to the fox bundled with the app. With a library
 * fox, every other fox picture in the library becomes an extra pose / expression.
 */
export function useMascot() {
  const { media } = useData();
  const images = useMemo(() => media.filter((m) => m.kind === "image"), [media]);
  const [mascotId, setMascotId] = useState(() => safeStorage.get(KEY) ?? "");
  const mascot = useMemo(() => {
    if (mascotId === "none" || mascotId === BUILTIN_FOX) return undefined;
    return images.find((m) => m.id === mascotId) ?? images.find((m) => FOX_NAME.test(m.name));
  }, [images, mascotId]);
  const builtin = mascotId !== "none" && !mascot;
  const poses = useMemo(() => {
    if (builtin) return BUILTIN_FOX_POSES;
    if (!mascot) return [];
    const others = images.filter((m) => m.id !== mascot.id && FOX_NAME.test(m.name)).sort((a, b) => a.name.localeCompare(b.name));
    return [mascot.url, ...others.map((m) => m.url)];
  }, [images, mascot, builtin]);
  const pick = (id: string) => {
    setMascotId(id);
    safeStorage.set(KEY, id);
  };
  return { images, mascot, mascotId, poses, pick, builtin };
}

export function MascotSelect({ state, label = "Liška" }: { state: ReturnType<typeof useMascot>; label?: string }) {
  const { images, mascot, mascotId, pick, builtin } = state;
  return (
    <label className="flex items-center gap-1.5">
      {label}
      <select
        value={mascotId === "none" ? "none" : builtin ? BUILTIN_FOX : mascot?.id ?? ""}
        onChange={(e) => pick(e.target.value)}
        className="h-7 max-w-[160px] rounded-md border border-border bg-transparent px-1.5 text-xs text-fg"
        aria-label="Maskot (liška)"
      >
        <option value={BUILTIN_FOX}>Liška Project Two</option>
        <option value="none">Bez lišky</option>
        {images.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export const MASCOT_HINT = "Liška Project Two je v appce už zabudovaná (6 výrazů, střídají se). Vlastní lišku můžete nahrát do Knihovny (PNG s průhledným pozadím, „liška“ v názvu).";
