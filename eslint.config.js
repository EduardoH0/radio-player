import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default [
    { ignores: ["dist", "**/.wrangler"] },
    js.configs.recommended,
    ...tseslint.configs.recommended,
];
