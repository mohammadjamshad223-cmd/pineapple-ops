"use client";
import { Slow, Vault, Settle, Drawer, Plug, Turntable } from "@lucasmarkes/hairline/react";

const FIGURES = { Slow, Vault, Settle, Drawer, Plug, Turntable };
export type FigureName = keyof typeof FIGURES;

/**
 * Animated line figure (Hairline) in Pineapple colors, for empty states and "all done" moments.
 * It plays on its own and answers a finger or the mouse.
 */
export function Figure({ name, label, size = 180 }: { name: FigureName; label: string; size?: number }) {
  const F = FIGURES[name];
  return (
    <div className="hairline-brand mx-auto" style={{ width: size }}>
      <F play intensity={0.6} theme="light" aria-label={label} />
    </div>
  );
}
