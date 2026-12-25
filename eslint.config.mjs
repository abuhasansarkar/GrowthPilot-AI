import tseslint from "typescript-eslint";
export default [
  {
    ignores: [
      "**/.next/**",
      "dist/**",
      "**/next-env.d.ts",
      "test-results/**",
      ".local/**",
    ],
  },
  ...tseslint.configs.recommended,
];
