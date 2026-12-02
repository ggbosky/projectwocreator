import { useMemo, useState } from "react";
import { safeStorage } from "@/lib/storage";
import { useData } from "@/store/data";

const FOX_NAME = /li[sš]k|fox|maskot|mascot/i;
const KEY = "pw-gfx-mascot";

/**
 * The Project Two fox from the media library. One choice shared by Graphics,
 * Video and the carousel designer. Every other fox picture in the library
 * (name contains "liška"/"fox") becomes an extra pose / expression.
 */
export function useMascot() {
  const { media } = useData();
  const images = useMemo(() => media.filter((m) => m.kind === "image"), [media]);
  const [mascotId, setMascotId] = useState(() => safeStorage.get(KEY) ?? "");
  const mascot = useMemo(() => {
    if (mascotId === "none") return undefined;
    return images.find((m) => m.id === mascotId) ?? (mascotId ? undefined : images.find((m) => FOX_NAME.test(m.name)));
  }, [images, mascotId]);
  const poses = useMemo(() => {
    if (!mascot) return [];
    const others = images.filter((m) => m.id !== mascot.id && FOX_NAME.test(m.name)).sort((a, b) => a.name.localeCompare(b.name));
    return [mascot.url, ...others.map((m) => m.url)];
  }, [images, mascot]);
  const pick = (id: string) => {
    setMascotId(id);
    safeStorage.set(KEY, id);
  };
  return { images, mascot, mascotId, poses, pick };
}

export function MascotSelect({ state, label = "Liška" }: { state: ReturnType<typeof useMascot>; label?: string }) {
  const { images, mascot, mascotId, pick } = state;
  return (
    <label className="flex items-center gap-1.5">
      {label}
      <select
        value={mascotId === "none" ? "none" : mascot?.id ?? ""}
        onChange={(e) => pick(e.target.value)}
        className="h-7 max-w-[160px] rounded-md border border-border bg-transparent px-1.5 text-xs text-fg"
        aria-label="Maskot (liška)"
      >
        <option value="none">Bez lišky</option>
        {!mascot && mascotId !== "none" && <option value="">Vyberte z knihovny…</option>}
        {images.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export const MASCOT_HINT = "Nahrajte lišku (PNG s průhledným pozadím, „liška“ v názvu) do Knihovny — pak stojí v pravém dolním rohu. Víc obrázků lišky = střídá výrazy.";
