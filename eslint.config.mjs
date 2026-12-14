import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      "src/themes/**/*.d.ts",
      "src/themes/**/*.js",
      "src/themes/**/*.mjs",
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      "supabase/**",
    ],
  },
  {
    // Photos are private signed URLs that expire; next/image optimization doesn't apply.
    rules: { "@next/next/no-img-element": "off" },
  },
];

export default eslintConfig;
