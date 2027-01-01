// Runs before anything else in the browser. The server puts this page's number on its own
// script tags. Webpack puts it on the tags of parts that load later, once it knows the number.
__webpack_nonce__ =
  document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce;
export {};
