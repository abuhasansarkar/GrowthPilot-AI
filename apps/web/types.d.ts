// next-env.d.ts exists only after a build. A clean checkout needs these types before it.
/// <reference types="next" />
/// <reference types="next/image-types/global" />
// Webpack reads this name. See instrumentation-client.ts.
declare let __webpack_nonce__: string | undefined;
