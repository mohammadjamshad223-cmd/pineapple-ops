"use client";
import Link from "next/link";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { themes, defaultThemeSlug, themeModes } from "@/astryx-themes";

/** Astryx theme (Pineapple: black + orange) and Next.js routing for every Astryx link. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={themeModes[defaultThemeSlug] ?? "light"}>
      <LinkProvider component={Link}>{children}</LinkProvider>
    </Theme>
  );
}
