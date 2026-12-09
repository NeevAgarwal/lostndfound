"use strict";

let searchableItems = [];

function getFilters() {
    return {
        type: document.getElementById("typeFilter")?.value || "all",
        category: document.getElementById("categoryFilter")?.value || "all",
        location: document.getElementById("locationFilter")?.value || "all",
        status: document.getElementById("statusFilter")?.value || "all",
        from: document.getElementById("dateFromFilter")?.value || "",
        to: document.getElementById("dateToFilter")?.value || "",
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
            && (!filters.from || item.date >= filters.from)
            && (!filters.to || item.date <= filters.to);
    }).sort((left, right) => {
        const leftDate = filters.sort === "updated" ? left.updatedAt : left.createdAt || left.date;
        const rightDate = filters.sort === "updated" ? right.updatedAt : right.createdAt || right.date;
        const order = Date.parse(rightDate || 0) - Date.parse(leftDate || 0);
        return filters.sort === "oldest" ? -order : order;
    });
}

function performSearch() {
    const grid = document.getElementById("itemsGrid");
    const results = findItems(document.getElementById("searchInput")?.value || "");
    const count = document.getElementById("resultCount");
    if (count) count.textContent = `${results.length} item${results.length === 1 ? "" : "s"}`;
    grid?.setAttribute("aria-busy", "false");
    grid?.removeAttribute("aria-label");
    FindIt.renderItems(grid, results);
}

function quickSearch(term) {
    const input = document.getElementById("searchInput");
    if (!input) return;
    input.value = term;
    performSearch();
    document.querySelector(".search-section")?.scrollIntoView({ behavior: "smooth" });
}

function clearFilters() {
    const input = document.getElementById("searchInput");
    if (input) input.value = "";
    document.querySelectorAll(".filters select").forEach(select => {
        select.value = select.id === "sortFilter" ? "newest" : "all";
    });
    ["dateFromFilter", "dateToFilter"].forEach(id => {
        const field = document.getElementById(id);
        if (field) field.value = "";
    });
    setView("grid");
    performSearch();
}

function setView(mode) {
    const grid = document.getElementById("itemsGrid");
    if (!grid) return;
    grid.classList.toggle("items-grid--list", mode === "list");
    document.querySelectorAll("[data-view]").forEach(button => {
        button.setAttribute("aria-pressed", String(button.dataset.view === mode));
    });
}

function renderSkeletons() {
    const grid = document.getElementById("itemsGrid");
    if (!grid) return;
    grid.setAttribute("aria-busy", "true");
    grid.setAttribute("aria-label", "Loading campus listings");
    grid.replaceChildren(...Array.from({ length: 6 }, () => {
        const card = document.createElement("div");
        card.className = "skeleton-card";
        card.setAttribute("aria-hidden", "true");
        return card;
    }));
}

function renderHeroStats(items) {
    const returned = items.filter(item => item.status === "returned");
    const active = items.filter(item => item.status === "lost" || item.status === "found");
    const durations = returned.map(item => {
        const created = Date.parse(item.createdAt || "");
        const completed = Date.parse(item.updatedAt || "");
        return Number.isFinite(created) && Number.isFinite(completed) && completed >= created
            ? (completed - created) / 86400000 : null;
    }).filter(value => value !== null);
    const average = durations.length >= 3 ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : null;
    const values = { reunited: returned.length, active: active.length, average };
    document.querySelectorAll("[data-count-target]").forEach(element => {
        const key = element.dataset.countTarget;
        const value = values[key];
        element.dataset.target = value === null ? "" : String(value);
        if (key === "average") element.textContent = value === null ? "—" : `${value} days`;
        else element.textContent = "0";
    });
    const note = document.getElementById("averageTimeNote");
    if (note) note.textContent = average === null
        ? "Available after 3 recorded handovers"
        : `From ${durations.length} recorded handovers`;

    const stats = document.getElementById("heroStats");
    if (!stats) return;
    const startCounters = () => {
        stats.querySelectorAll("[data-count-target]").forEach(element => {
            if (element.dataset.target === "") return;
            const target = Number(element.dataset.target || 0);
            const suffix = element.dataset.countTarget === "average" ? " days" : "";
            if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                element.textContent = `${target}${suffix}`;
                return;
            }
            element.textContent = `0${suffix}`;
            const start = performance.now();
            const duration = 650;
            const tick = now => {
                const progress = Math.min(1, (now - start) / duration);
                element.textContent = `${Math.round(target * (1 - Math.pow(1 - progress, 3)))}${suffix}`;
                if (progress < 1) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        });
    };
    if (!("IntersectionObserver" in window)) return startCounters();
    const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
            startCounters();
            observer.disconnect();
        }
    }, { threshold: .3 });
    observer.observe(stats);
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
    document.getElementById("itemsGrid").setAttribute("aria-busy", "false");
    document.getElementById("itemsGrid").removeAttribute("aria-label");
    FindIt.renderItems("itemsGrid", results);
    document.querySelector(".search-section")?.scrollIntoView({ behavior: "smooth" });
}

document.addEventListener("DOMContentLoaded", async () => {
    const grid = document.getElementById("itemsGrid");
    if (!grid) return;
    renderSkeletons();
    try {
        searchableItems = await FindIt.getItems();
        populateFilter("categoryFilter", FindIt.getCategories(searchableItems), "All categories");
        populateFilter("locationFilter", FindIt.getLocations(searchableItems), "All places");
        renderHeroStats(searchableItems);

        let searchTimer;
        document.getElementById("searchInput")?.addEventListener("input", () => {
            window.clearTimeout(searchTimer);
            searchTimer = window.setTimeout(performSearch, 140);
        });
        document.getElementById("searchInput")?.addEventListener("keydown", event => {
            if (event.key === "Enter") performSearch();
        });
        document.getElementById("searchButton")?.addEventListener("click", performSearch);
        document.getElementById("clearFiltersButton")?.addEventListener("click", clearFilters);
        document.querySelectorAll("[data-search-term]").forEach(button => {
            button.addEventListener("click", () => quickSearch(button.dataset.searchTerm));
        });
        document.querySelectorAll(".filters select, .filters input[type='date']").forEach(field => {
            field.addEventListener("change", performSearch);
        });
        document.querySelectorAll("[data-view]").forEach(button => {
            button.addEventListener("click", () => setView(button.dataset.view));
        });
        document.getElementById("imageSearchInput")?.addEventListener("change", searchByImage);
        performSearch();
    } catch (error) {
        grid.setAttribute("aria-busy", "false");
        grid.removeAttribute("aria-label");
        grid.replaceChildren();
        const state = document.createElement("div");
        state.className = "empty-state";
        state.setAttribute("role", "alert");
        const title = document.createElement("h3");
        title.textContent = "The board could not load";
        const detail = document.createElement("p");
        detail.textContent = error.message || "Check your connection and try again.";
        state.append(title, detail);
        grid.appendChild(state);
    }
});

function populateFilter(id, values, label) {
    const select = document.getElementById(id);
    if (!select) return;
    select.replaceChildren(new Option(label, "all"));
    values.forEach(value => select.add(new Option(value, value)));
}
