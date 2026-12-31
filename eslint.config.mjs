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
  {
    files: ["apps/web/**", "packages/ui/**", "packages/mobile/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/providers", "**/providers/*", "nodemailer"],
              message: "These read server secrets. Call the API instead.",
            },
          ],
        },
      ],
    },
  },
];
