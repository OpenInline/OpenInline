// The links still jump to the complete sections when scripting is unavailable.
(() => {
  const nav = document.querySelector(".features .categories");
  const groups = [...document.querySelectorAll(".features .feature-list")];
  const all = nav.querySelector('a[href="#all-features"]');
  const links = [...nav.querySelectorAll("a")];

  function showCategory(active) {
    for (const link of links) {
      if (link === active) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }

    for (const group of groups) {
      const visible = active === all || group.querySelector(active.hash);
      if (visible) group.removeAttribute("hidden");
      else group.setAttribute("hidden", "until-found");
    }
  }

  function selectFromLocation() {
    const selected = links.find((link) => link.hash === location.hash);
    showCategory(selected ?? links[0]);
    if (selected) document.getElementById("all-features").scrollIntoView();
  }

  for (const link of links) {
    const scope = link === all ? groups : [document.querySelector(link.hash).parentElement];
    const count = document.createElement("span");
    count.className = "total";
    count.textContent = scope.reduce((sum, group) => sum + group.querySelectorAll("li").length, 0);
    link.append(count);

    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      if (location.hash !== link.hash) history.pushState(null, "", link.hash);
      showCategory(link);
    });
  }

  // Keep browser Find useful when its match is in a different category.
  for (const group of groups) {
    group.addEventListener("beforematch", () => {
      // Fragment navigation also fires beforematch, just before hashchange.
      if (location.hash === "#" + group.getAttribute("aria-labelledby")) return;

      history.replaceState(null, "", all.hash);
      showCategory(all);
    });
  }

  window.addEventListener("hashchange", selectFromLocation);
  selectFromLocation();
})();
