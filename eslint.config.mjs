import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// House rule: no effects. Data that comes from the network or the browser lives
// in a store under lib/ (see lib/store.ts) and is read with useSyncExternalStore;
// loading starts from an event, resets happen by `key`, and page-level behaviour
// (scroll lock, focus) is done with CSS and HTML attributes.
const EFFECT_HOOKS = ["useEffect", "useLayoutEffect", "useInsertionEffect"];
const EFFECT_MESSAGE =
  "No effects in this codebase. Put the data in a store under lib/ (see lib/store.ts), start work from an event handler, or reset with a key.";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "react", importNames: EFFECT_HOOKS, message: EFFECT_MESSAGE },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          // React.useEffect(...) and friends, however React was imported.
          selector: `MemberExpression[property.name=/^(${EFFECT_HOOKS.join("|")})$/]`,
          message: EFFECT_MESSAGE,
        },
      ],
      // Front-end hygiene.
      eqeqeq: ["error", "always"],
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "prefer-const": "error",
      "react/jsx-no-useless-fragment": "error",
      "react/self-closing-comp": "error",
      "react/no-array-index-key": "warn",
      "react/button-has-type": "error",
      "jsx-a11y/no-autofocus": "off", // used on purpose: it is how the viewer gets keyboard focus without an effect
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "test-results/**",
    "playwright-report/**",
    // Wrangler's generated dev/deploy bundles: thousands of lint warnings
    // from code we did not write.
    ".wrangler/**",
  ]),
]);

export default eslintConfig;
