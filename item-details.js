document.addEventListener("DOMContentLoaded", () => {
    renderItemDetails();

    const claimForm = document.getElementById("claimForm");
    if (claimForm) {
        claimForm.addEventListener("submit", submitClaim);
    }
    document.getElementById("closeClaimModalButton")?.addEventListener("click", closeClaimModal);
    document.getElementById("claimModal")?.addEventListener("click", event => {
        if (event.target.id === "claimModal") closeClaimModal();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeClaimModal();
        }
    });
});

async function renderItemDetails() {
    const container = document.getElementById("itemDetails");
    const id = new URLSearchParams(window.location.search).get("id");

    if (!container) {
        return;
    }
    if (!id) {
        showItemMessage(container, "Invalid Item", "No item ID was provided.");
        return;
    }

    let item;
    let user;
    try {
        [item, user] = await Promise.all([FindIt.getItemById(id), FindIt.getSession()]);
    } catch (error) {
        showItemMessage(container, "Unable to Load Item", error.message);
        return;
    }

    const returned = item.status === "returned";
    const resolved = item.status === "resolved";
    const action = item.approvalStatus === "pending"
        ? `<div class="verification-pending"><strong>Under College Review</strong><p>This report is visible in campus listings while a college authority reviews it. Return requests open after approval.</p></div>`
        : item.approvalStatus === "rejected"
            ? `<div class="verification-pending"><strong>Report Not Approved</strong><p>${FindIt.escapeHTML(item.approvalReason || "Review the decision in My Reports.")}</p></div>`
            : returned
                ? `<div class="verification-success"><strong>Item Returned</strong><p>A college authority has recorded the completed handover.</p></div>`
                : resolved
                    ? `<div class="verification-success"><strong>Report Resolved</strong><p>A college authority has recorded this report as resolved.</p></div>`
                : item.type === "found"
                    ? item.claimPending
                        ? `<div class="verification-pending"><strong>Verification in Progress</strong><p>A return request is awaiting review.</p></div>`
                        : user?.role === "student" && user.approvalStatus === "approved"
                            ? `<button class="btn btn-primary" type="button" data-action="request-return">Request Return</button>`
                            : `<a class="btn btn-primary" href="admin-login.html">Sign in with an approved student account to request return</a>`
                    : `<a href="report-found.html" class="btn btn-primary">Found This Item? Submit Found Report</a>`;

    const imageSource = FindIt.getSafeImageSource(item.image);
    const image = imageSource
        ? `<img src="${imageSource}" alt="${FindIt.escapeHTML(item.name)}" class="item-detail-image">`
        : `<div class="item-detail-image placeholder-image" role="img" aria-label="No item photo">${item.type === "lost" ? "❓" : "📦"}</div>`;

    container.innerHTML = `
        <section class="item-detail">
            <div class="item-detail-media">${image}</div>
            <div class="item-detail-content">
                <div class="item-card-badges">
                    <span class="type-badge ${FindIt.escapeHTML(item.type)}">${item.type === "lost" ? "Lost" : "Found"}</span>
                    ${FindIt.getStatusBadge(FindIt.getItemStatus(item))}
                </div>
                <h1>${FindIt.escapeHTML(item.name)}</h1>
                <p class="item-description">${FindIt.escapeHTML(item.description || "No description provided.")}</p>
                <div class="item-information">
                    <div><strong>Category</strong><span>${FindIt.escapeHTML(item.category)}</span></div>
                    <div><strong>Location</strong><span>${FindIt.escapeHTML(item.location)}</span></div>
                    <div><strong>Date</strong><span>${FindIt.escapeHTML(FindIt.formatDate(item.date))}</span></div>
                    <div><strong>Report ID</strong><span>${FindIt.escapeHTML(item.id)}</span></div>
                </div>
                <div class="item-action">${action}</div>
                <div class="privacy-notice">
                    <strong>College reviewed</strong>
                    <p>Report details are public. Return request evidence is visible only to the claimant and college authorities reviewing it.</p>
                </div>
            </div>
        </section>
    `;

    container.querySelector('[data-action="request-return"]')?.addEventListener("click", () => {
        openClaimModal(item.id);
    });
}

function showItemMessage(container, title, detail) {
    container.innerHTML = `<div class="empty-state"><h2>${FindIt.escapeHTML(title)}</h2><p>${FindIt.escapeHTML(detail)}</p></div>`;
}

function openClaimModal(itemId) {
    const modal = document.getElementById("claimModal");
    const itemInput = document.getElementById("claimItemId");
    if (!modal || !itemInput) {
        return;
    }
    itemInput.value = itemId;
    window.claimReturnFocus = document.activeElement;
    modal.hidden = false;
    modal.style.display = "flex";
    document.getElementById("ownershipProof")?.focus();
}

function closeClaimModal() {
    const modal = document.getElementById("claimModal");
    if (modal) {
        modal.hidden = true;
        modal.style.display = "none";
    }
    window.claimReturnFocus?.focus?.();
}

async function submitClaim(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = document.getElementById("claimMessage");
    const submitButton = form.querySelector('[type="submit"]');
    if (submitButton.disabled) return;
    submitButton.disabled = true;
    message.hidden = true;

    try {
        const { claim } = await FindIt.createClaimRequest(
            document.getElementById("claimItemId").value,
            {
                ownershipProof: document.getElementById("ownershipProof").value,
                additionalProof: document.getElementById("additionalProof").value
            }
        );

        message.className = "form-message success";
        message.textContent = `Request ${claim.id} submitted. A college authority will review the ownership evidence.`;
        message.hidden = false;
        message.style.display = "block";
        form.reset();
        window.setTimeout(() => {
            closeClaimModal();
            renderItemDetails();
        }, 1800);
    } catch (error) {
        message.className = "form-message error";
        message.textContent = error.message;
        message.hidden = false;
        message.style.display = "block";
    } finally {
        submitButton.disabled = false;
    }
}

