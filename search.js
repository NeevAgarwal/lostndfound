let searchableItems = [];

function getFilters() {
    return {
        type: document.getElementById("typeFilter")?.value || "all",
        category: document.getElementById("categoryFilter")?.value || "all",
        location: document.getElementById("locationFilter")?.value || "all",
        status: document.getElementById("statusFilter")?.value || "all",
        date: document.getElementById("dateFilter")?.value || "",
        sort: document.getElementById("sortFilter")?.value || "newest"
    };
}

function findItems(query = "") {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filters = getFilters();

    return searchableItems.filter(item => {
        const displayStatus = FindIt.getItemStatus(item);
        const text = [item.id, item.name, item.category, item.description, item.location, item.type, FindIt.getStatusText(displayStatus)]
            .join(" ").toLowerCase();
        return (!words.length || words.every(word => text.includes(word)))
            && (filters.type === "all" || item.type === filters.type)
            && (filters.category === "all" || item.category.toLowerCase() === filters.category.toLowerCase())
            && (filters.location === "all" || item.location.toLowerCase().includes(filters.location.toLowerCase()))
            && (filters.status === "all" || displayStatus === filters.status)
            && (!filters.date || item.date === filters.date);
    }).sort((left, right) => {
        const order = Date.parse(right.createdAt || right.date) - Date.parse(left.createdAt || left.date);
        return filters.sort === "oldest" ? -order : order;
    });
}

function performSearch() {
    const results = findItems(document.getElementById("searchInput")?.value || "");
    document.getElementById("resultCount").textContent = `${results.length} item${results.length === 1 ? "" : "s"}`;
    FindIt.renderItems("itemsGrid", results);
}

function quickSearch(term) {
    document.getElementById("searchInput").value = term;
    performSearch();
    document.querySelector(".search-section")?.scrollIntoView({ behavior: "smooth" });
}

function clearFilters() {
    document.getElementById("searchInput").value = "";
    document.querySelectorAll(".filters select").forEach(select => { select.value = select.id === "sortFilter" ? "newest" : "all"; });
    document.getElementById("dateFilter").value = "";
    performSearch();
}

async function searchByImage(event) {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;

    const preview = document.getElementById("imageSearchPreview");
    const image = document.createElement("img");
    image.alt = "Selected search image";
    image.src = URL.createObjectURL(file);
    image.addEventListener("load", () => URL.revokeObjectURL(image.src), { once: true });
    preview.replaceChildren(image);

    const words = file.name.toLowerCase().replace(/\.[^/.]+$/, "").split(/[^a-z0-9]+/).filter(word => word.length >= 3);
    document.getElementById("searchInput").value = words.join(" ");
    const results = words.length ? findItems(words.join(" ")) : [];
    document.getElementById("resultCount").textContent = `${results.length} filename match${results.length === 1 ? "" : "es"}`;
    FindIt.renderItems("itemsGrid", results);
    document.querySelector(".search-section")?.scrollIntoView({ behavior: "smooth" });
}

document.addEventListener("DOMContentLoaded", async () => {
    try {
        searchableItems = await FindIt.getItems();
        populateFilter("categoryFilter", FindIt.getCategories(searchableItems), "All Categories");
        populateFilter("locationFilter", FindIt.getLocations(searchableItems), "All Locations");

        let searchTimer;
        document.getElementById("searchInput").addEventListener("input", () => {
            window.clearTimeout(searchTimer);
            searchTimer = window.setTimeout(performSearch, 160);
        });
        document.getElementById("searchInput").addEventListener("keydown", event => {
            if (event.key === "Enter") performSearch();
        });
        document.getElementById("searchButton").addEventListener("click", performSearch);
        document.getElementById("clearFiltersButton").addEventListener("click", clearFilters);
        document.querySelectorAll("[data-search-term]").forEach(button => {
            button.addEventListener("click", () => quickSearch(button.dataset.searchTerm));
        });
        document.querySelector(".filters").addEventListener("change", performSearch);
        document.getElementById("imageSearchInput").addEventListener("change", searchByImage);
        performSearch();
    } catch (error) {
        document.getElementById("itemsGrid").textContent = error.message;
    }
});

function populateFilter(id, values, label) {
    const select = document.getElementById(id);
    select.replaceChildren(new Option(label, "all"));
    values.forEach(value => select.add(new Option(value, value)));
}
