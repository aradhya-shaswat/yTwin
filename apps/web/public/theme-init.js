(function () {
  try {
    var stored = window.localStorage.getItem("ytwin-theme");
    var mode = stored === "light" || stored === "dark" ? stored : "system";
    var prefersDark =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var resolved = mode === "dark" || (mode === "system" && prefersDark) ? "dark" : "light";
    document.documentElement.dataset.theme = resolved;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", resolved === "dark" ? "#161614" : "#f6f4ef");
    }
  } catch {
    document.documentElement.dataset.theme = "light";
  }
})();
