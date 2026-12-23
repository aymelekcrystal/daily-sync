import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["node_modules", "profile"] },
  ...tseslint.configs.recommended,
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }] } },
  // Apps Script: top-level functions are entry points that Google calls by name (setup, sortMail, stop)
  { files: ["apps-script/**"], rules: { "@typescript-eslint/no-unused-vars": "off" } },
);
