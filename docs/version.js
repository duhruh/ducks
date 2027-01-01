(() => {
  const ENDPOINT = "https://api.github.com/repos/duhruh/ducks/releases/latest";
  const SEMVER_TAG = /^v\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

  function applyVersion(tag) {
    if (!SEMVER_TAG.test(tag)) return;
    document.querySelectorAll("[data-ducks-version]").forEach((el) => {
      el.textContent = tag;
    });
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle && ogTitle.content) {
      ogTitle.content = ogTitle.content.replace(/v\d+\.\d+\.\d+/, tag);
    }
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && metaDesc.content) {
      metaDesc.content = metaDesc.content.replace(/v\d+\.\d+\.\d+/, tag);
    }
  }

  fetch(ENDPOINT, { headers: { Accept: "application/vnd.github+json" } })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && typeof data.tag_name === "string") {
        applyVersion(data.tag_name.trim());
      }
    })
    .catch(() => {});
})();
