// Shows the quote form of a business on its own website.
// <script async src="https://…/quote-form.js" data-form="…"></script>
(function () {
  var script = document.currentScript;
  var key = script && script.getAttribute("data-form");
  if (!key || !/^[A-Za-z0-9_-]{22}$/.test(key)) return;
  var names = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];
  // The link of a post names the post. Nothing is stored on the device for it.
  function named(search) {
    var found = new URLSearchParams(search);
    return names.every(function (n) {
      return found.get(n);
    })
      ? found
      : null;
  }
  var home = new URL(script.src).origin;
  var query = named(location.search);
  if (!query && document.referrer) {
    // The visitor may have opened the contact page from the first page.
    var before = new URL(document.referrer);
    if (before.origin === location.origin) query = named(before.search);
  }
  var address = new URL(home + "/quote/" + key);
  address.searchParams.set("embed", "1");
  if (query)
    names.forEach(function (n) {
      address.searchParams.set(n, query.get(n).slice(0, 200));
    });
  var frame = document.createElement("iframe");
  frame.src = address.href;
  frame.title = "Ask for a quote";
  frame.style.cssText =
    "display:block;width:100%;height:900px;border:0;color-scheme:light";
  addEventListener("message", function (e) {
    if (
      e.source === frame.contentWindow &&
      e.origin === home &&
      e.data &&
      e.data.quoteForm === key &&
      e.data.height > 0
    )
      frame.style.height = Math.min(e.data.height, 5000) + "px";
  });
  script.parentNode.insertBefore(frame, script.nextSibling);
})();
