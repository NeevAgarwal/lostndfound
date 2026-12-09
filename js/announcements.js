"use strict";

document.addEventListener("DOMContentLoaded", renderAnnouncements);

async function renderAnnouncements() {
    const container = document.getElementById("announcementsList");
    const emptyState = document.getElementById("emptyAnnouncements");
    const count = document.getElementById("announcementCount");
    if (!container || !emptyState || !count) return;

    try {
        const announcements = await FindIt.getAnnouncements();
        count.textContent = `${announcements.length} announcement${announcements.length === 1 ? "" : "s"}`;
        emptyState.hidden = announcements.length > 0;
        container.replaceChildren();

        announcements.forEach(announcement => {
            const card = document.createElement("article");
            card.className = `announcement-card${announcement.item ? " announcement-card--item" : ""}`;

            if (announcement.item) renderItemAnnouncement(card, announcement);
            else renderOfficialAnnouncement(card, announcement);
            container.appendChild(card);
        });
    } catch (error) {
        container.textContent = error.message || "Announcements could not be loaded.";
    }
}

function renderItemAnnouncement(card, announcement) {
    const item = announcement.item;
    const type = document.createElement("span");
    type.className = `type-badge ${item.type}`;
    type.textContent = item.type === "lost" ? "Lost" : "Found";

    const status = document.createElement("span");
    const state = FindIt.getItemStatus(item);
    status.className = `status-badge ${state}`;
    status.textContent = FindIt.getStatusText(state);

    const posted = document.createElement("time");
    posted.className = "announcement-date";
    posted.dateTime = announcement.createdAt;
    posted.textContent = `Posted ${FindIt.formatDateTime(announcement.createdAt)}`;

    const top = document.createElement("div");
    top.className = "announcement-top";
    top.append(type, status, posted);

    const image = document.createElement("div");
    image.className = "announcement-item-image";
    const imageSource = FindIt.getSafeImageSource(item.image);
    if (imageSource) {
        const photo = document.createElement("img");
        photo.src = imageSource;
        photo.alt = item.name;
        photo.loading = "lazy";
        photo.decoding = "async";
        image.appendChild(photo);
    } else {
        image.setAttribute("aria-hidden", "true");
        image.textContent = item.type === "lost" ? "?" : "□";
    }

    const body = document.createElement("div");
    body.className = "announcement-item-body";
    const heading = document.createElement("h3");
    heading.textContent = item.name;
    const tagNumber = document.createElement("small");
    tagNumber.className = "tag-number";
    tagNumber.textContent = `LF-${item.id.slice(0, 6).toUpperCase()}`;
    const message = document.createElement("p");
    message.className = "announcement-message";
    message.textContent = announcement.message;

    const meta = document.createElement("div");
    meta.className = "announcement-item-meta";
    [
        ["Category", item.category],
        ["Location", item.location],
        ["Date", FindIt.formatDate(item.date)]
    ].forEach(([label, value]) => {
        const entry = document.createElement("span");
        const name = document.createElement("strong");
        name.textContent = `${label}: `;
        entry.append(name, document.createTextNode(value || "Not specified"));
        meta.appendChild(entry);
    });

    body.append(heading, tagNumber, message, meta);
    const content = document.createElement("div");
    content.className = "announcement-item-content";
    content.append(image, body);

    const footer = document.createElement("div");
    footer.className = "announcement-footer";
    const source = document.createElement("span");
    source.className = "announcement-source";
    source.textContent = "Campus report · student details are private";
    const link = document.createElement("a");
    link.href = `item-details.html?id=${encodeURIComponent(item.id)}`;
    link.className = "btn btn-primary btn-sm";
    link.textContent = "View Item";
    footer.append(source, link);

    card.append(top, content, footer);
}

function renderOfficialAnnouncement(card, announcement) {
    const top = document.createElement("div");
    top.className = "announcement-top";
    const category = document.createElement("span");
    category.className = "announcement-category";
    category.textContent = announcement.category;
    const posted = document.createElement("time");
    posted.className = "announcement-date";
    posted.dateTime = announcement.createdAt;
    posted.textContent = FindIt.formatDateTime(announcement.createdAt);
    top.append(category, posted);

    const heading = document.createElement("h3");
    heading.textContent = announcement.title;
    const message = document.createElement("p");
    message.className = "announcement-message";
    message.textContent = announcement.message;
    const footer = document.createElement("div");
    footer.className = "announcement-footer";
    const source = document.createElement("span");
    source.className = "announcement-source";
    source.textContent = "College Authority";
    footer.appendChild(source);
    card.append(top, heading, message, footer);
}
