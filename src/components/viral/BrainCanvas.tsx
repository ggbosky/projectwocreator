import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Brain, type BrainView } from "@/lib/viral/brain";
import type { RegionKey } from "@/lib/viral/model";
import { cn } from "@/lib/utils";

export interface BrainHandle {
  view: (v: BrainView | "otacet") => boolean;
  set: (values: Partial<Record<RegionKey, number>> | null, idle?: boolean) => void;
}

interface Props {
  values: Partial<Record<RegionKey, number>> | null;
  highlight?: RegionKey | null;
  small?: boolean;
  className?: string;
}

/** React wrapper around the Three.js brain. One WebGL context per instance, freed on unmount. */
export const BrainCanvas = forwardRef<BrainHandle, Props>(function BrainCanvas({ values, highlight = null, small = false, className }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const brain = useRef<Brain | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const b = new Brain(host.current, small);
    b.onError = (m) => setError(m);
    brain.current = b;
    return () => {
      b.dispose();
      brain.current = null;
    };
  }, [small]);

  useEffect(() => {
    brain.current?.set(values, !values);
  }, [values]);

  useEffect(() => {
    brain.current?.highlight(highlight);
  }, [highlight]);

  useImperativeHandle(ref, () => ({
    view: (v) => brain.current?.view(v) ?? false,
    set: (vals, idle = false) => brain.current?.set(vals, idle),
  }));

  return (
    <div ref={host} className={cn("relative", className)}>
      {error && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted">3D mozek se nepodařilo načíst ({error}).</p>}
    </div>
  );
});
