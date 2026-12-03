// Filters the contacts already listed on the page by name.
const searchbox = document.querySelector(".search-admin-doc");

if (searchbox) {
  searchbox.addEventListener("input", (e) => {
    const value = e.target.value.trim().toLowerCase();
    for (const article of document.querySelectorAll(".admin-list article")) {
      const name = article.querySelector("h3")?.textContent.toLowerCase() ?? "";
      article.hidden = value !== "" && !name.includes(value);
    }
  });
}
