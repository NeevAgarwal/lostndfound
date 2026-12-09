document.addEventListener("DOMContentLoaded", initialiseAuthorityPortal);

let authorityItems = [];
let reasonDialogResolver = null;

async function initialiseAuthorityPortal() {
    try {
        const user = await FindIt.getSession();
        if (!user || user.role !== "authority" || user.approvalStatus !== "approved") {
            window.location.replace("admin-login.html");
            return;
        }

        document.getElementById("logoutButton").addEventListener("click", logoutAuthority);
        document.addEventListener("click", handleAuthorityAction);
        document.getElementById("announcementForm").addEventListener("submit", publishAnnouncement);
        document.getElementById("adminItemSearch").addEventListener("input", renderFilteredItems);
        document.getElementById("adminItemType").addEventListener("change", renderFilteredItems);
        document.getElementById("adminItemReview").addEventListener("change", renderFilteredItems);
        document.getElementById("authorityReasonForm")?.addEventListener("submit", submitReasonDialog);
        document.getElementById("cancelReasonDialog")?.addEventListener("click", () => closeReasonDialog(null));
        document.getElementById("cancelReasonDialogSecondary")?.addEventListener("click", () => closeReasonDialog(null));
        await loadAdminDashboard();
    } catch (error) {
        showAdminMessage(error.message, "error");
    }
}

async function logoutAuthority() {
    try {
        await FindIt.logout();
    } finally {
        window.location.assign("admin-login.html");
    }
}

async function loadAdminDashboard() {
    const data = await FindIt.getAuthorityDashboard();
    const stats = data.stats;
    setText("adminTotalItems", stats.total || 0);
    setText("adminLostItems", stats.lost || 0);
    setText("adminFoundItems", stats.found || 0);
    setText("adminReturnedItems", stats.returned || 0);
    setText("adminResolvedItems", stats.resolved || 0);
    setText("adminPendingClaims", stats.pendingClaims || 0);
    setText("adminUnderReview", stats.underReview || 0);
    setText("adminRejectedClaims", stats.rejectedClaims || 0);
    renderPendingUsers(data.pendingUsers);
    renderPendingReports(data.pendingReports);
    renderPendingClaims(data.pendingClaims);
    authorityItems = data.items;
    renderFilteredItems();
    renderClaimHistory(data.claimHistory);
    renderAnnouncements(data.announcements);
    renderAuditLog(data.audit);
}

function renderPendingUsers(users) {
    const container = document.getElementById("pendingUsers");
    if (!users.length) return showEmpty(container, "No student accounts need approval.");

    container.innerHTML = users.map(user => `
        <article class="admin-claim-card">
            <div class="admin-card-header">
                <div>
                    <h3>${FindIt.escapeHTML(user.fullName)}</h3>
                    <span>${FindIt.escapeHTML(user.email)} · Student ID ${FindIt.escapeHTML(user.studentId)}</span>
                </div>
                <span class="status-badge pending">Awaiting Approval</span>
            </div>
            <div class="admin-actions">
                <button class="btn btn-success" data-admin-action="approve-student" data-id="${user.id}">Approve Account</button>
                <button class="btn btn-danger" data-admin-action="reject-student" data-id="${user.id}">Reject Account</button>
            </div>
        </article>`).join("");
}

function renderPendingReports(reports) {
    const container = document.getElementById("pendingReports");
    if (!reports.length) return showEmpty(container, "No reports are waiting for approval.");

    container.innerHTML = reports.map(item => `
        <article class="admin-claim-card">
            <div class="admin-card-header">
                <div>
                    <span class="type-badge ${FindIt.escapeHTML(item.type)}">${FindIt.escapeHTML(item.type)}</span>
                    <h3>${FindIt.escapeHTML(item.name)}</h3>
                    <span>Submitted by ${FindIt.escapeHTML(item.reporterName)} · ID ${FindIt.escapeHTML(item.reporterStudentId)}</span>
                </div>
                <span class="status-badge pending">Pending Report Review</span>
            </div>
            ${item.image ? `<img src="${FindIt.getSafeImageSource(item.image)}" alt="Reported ${FindIt.escapeHTML(item.name)}" class="item-image">` : ""}
            <div class="admin-claim-grid">
                <div><p><strong>Category:</strong> ${FindIt.escapeHTML(item.category)}</p><p><strong>Location:</strong> ${FindIt.escapeHTML(item.location)}</p></div>
                <div><p><strong>Date:</strong> ${FindIt.formatDate(item.date)}</p><p><strong>Student email:</strong> ${FindIt.escapeHTML(item.reporterEmail)}</p></div>
            </div>
            <p class="item-description">${FindIt.escapeHTML(item.description || "No description provided.")}</p>
            <div class="admin-actions">
                <button class="btn btn-success" data-admin-action="approve-report" data-id="${FindIt.escapeHTML(item.id)}">Approve Report</button>
                <button class="btn btn-danger" data-admin-action="reject-report" data-id="${FindIt.escapeHTML(item.id)}">Reject Report</button>
            </div>
        </article>`).join("");
}

function renderPendingClaims(claims) {
    const container = document.getElementById("pendingClaims");
    if (!claims.length) return showEmpty(container, "No return requests are waiting for review.");

    container.innerHTML = claims.map(claim => `
        <article class="admin-claim-card">
            <div class="admin-card-header">
                <div>
                    <h3>${FindIt.escapeHTML(claim.itemName)}</h3>
                    <span>Return request ${FindIt.escapeHTML(claim.id.slice(0, 8))} · ${FindIt.escapeHTML(claim.itemType)} report</span>
                </div>
                <span class="status-badge pending">Pending Ownership Review</span>
            </div>
            <div class="admin-claim-grid">
                <div>
                    <h4>Reported item</h4>
                    <p><strong>Category:</strong> ${FindIt.escapeHTML(claim.itemCategory)}</p>
                    <p><strong>Location:</strong> ${FindIt.escapeHTML(claim.itemLocation)}</p>
                    <p><strong>Reported:</strong> ${FindIt.formatDate(claim.itemDate)}</p>
                    <p>${FindIt.escapeHTML(claim.itemDescription || "No item description was provided.")}</p>
                </div>
                <div>
                    <h4>Claimant</h4>
                    <p><strong>Name:</strong> ${FindIt.escapeHTML(claim.claimantName)}</p>
                    <p><strong>Student ID:</strong> ${FindIt.escapeHTML(claim.studentId)}</p>
                    <p><strong>Email:</strong> ${FindIt.escapeHTML(claim.claimantEmail)}</p>
                    <span class="status-badge ${claim.claimantRole === "student" && claim.claimantApprovalStatus === "approved" ? "approved" : "rejected"}">${claim.claimantRole === "student" && claim.claimantApprovalStatus === "approved" ? "Approved Student" : "Account Needs Review"}</span>
                </div>
            </div>
            <div class="verification-evidence">
                <h4>Claimant's ownership evidence</h4>
                <p>${FindIt.escapeHTML(claim.ownershipProof)}</p>
                ${claim.additionalProof ? `<h4>Additional Information</h4><p>${FindIt.escapeHTML(claim.additionalProof)}</p>` : ""}
            </div>
            <div class="verification-checklist">
                <h4>Required before approving the return</h4>
                <label><input type="checkbox" class="verify-check"> College ID matches this approved student profile</label>
                <label><input type="checkbox" class="verify-check"> Ownership details match the item and available evidence</label>
                <label><input type="checkbox" class="verify-check"> The item has been handed directly to this claimant</label>
            </div>
            <div class="admin-actions">
                <button class="btn btn-success" data-admin-action="approve-claim" data-id="${FindIt.escapeHTML(claim.id)}" ${claim.claimantRole === "student" && claim.claimantApprovalStatus === "approved" ? "" : "disabled title=\"The claimant must have an approved student account.\""}>Approve Return & Mark Complete</button>
                <button class="btn btn-danger" data-admin-action="reject-claim" data-id="${FindIt.escapeHTML(claim.id)}">Reject Request</button>
            </div>
        </article>`).join("");
}

function renderFilteredItems() {
    const query = document.getElementById("adminItemSearch")?.value.trim().toLowerCase() || "";
    const type = document.getElementById("adminItemType")?.value || "all";
    const review = document.getElementById("adminItemReview")?.value || "all";
    const items = authorityItems.filter(item => {
        const searchable = [item.name, item.category, item.location, item.description, item.reporterStudentId, item.reporterEmail]
            .join(" ").toLowerCase();
        return (!query || searchable.includes(query))
            && (type === "all" || item.type === type)
            && (review === "all" || item.approvalStatus === review);
    });
    renderItems(items);
}

function renderItems(items) {
    const container = document.getElementById("adminItems");
    if (!items.length) return showEmpty(container, authorityItems.length ? "No reports match these filters." : "No reports have been submitted.");

    container.innerHTML = `
        <table class="admin-table">
            <thead><tr><th>Item</th><th>Type</th><th>Location</th><th>Reporter</th><th>Review</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>${items.map(item => `
                <tr>
                    <td><strong>${FindIt.escapeHTML(item.name)}</strong><br><small>${FindIt.escapeHTML(item.category)} · ${FindIt.formatDate(item.date)}</small></td>
                    <td>${FindIt.escapeHTML(item.type)}</td>
                    <td>${FindIt.escapeHTML(item.location)}</td>
                    <td>${FindIt.escapeHTML(item.reporterName)}<br><small>${FindIt.escapeHTML(item.reporterStudentId)}</small></td>
                    <td>${FindIt.getStatusBadge(item.approvalStatus)}</td>
                    <td>${FindIt.getStatusBadge(FindIt.getItemStatus(item))}</td>
                    <td><div class="admin-row-actions">
                        ${item.type === "lost" && item.approvalStatus === "approved" && item.status === "lost"
                            ? `<button class="btn btn-success btn-sm" data-admin-action="resolve-lost" data-id="${FindIt.escapeHTML(item.id)}">Mark Resolved</button>` : ""}
                        ${item.approvalStatus !== "rejected" && item.status !== "returned"
                            ? `<button class="btn btn-danger btn-sm" data-admin-action="remove-report" data-id="${FindIt.escapeHTML(item.id)}">Remove</button>` : ""}
                    </div></td>
                </tr>`).join("")}</tbody>
        </table>`;
}

function renderClaimHistory(claims) {
    const container = document.getElementById("claimHistory");
    if (!claims.length) return showEmpty(container, "No return decisions have been recorded yet.");
    container.innerHTML = claims.map(claim => `
        <article class="admin-announcement-card">
            <div>
                <span class="status-badge ${FindIt.escapeHTML(claim.status)}">${FindIt.escapeHTML(FindIt.getStatusText(claim.status))}</span>
                <h3>${FindIt.escapeHTML(claim.itemName)}</h3>
                <p>${FindIt.escapeHTML(claim.claimantName)} · Student ID ${FindIt.escapeHTML(claim.studentId)}</p>
                <small>Request ${FindIt.escapeHTML(claim.id.slice(0, 8))} · ${FindIt.formatDateTime(claim.createdAt)}</small>
                ${claim.rejectionReason ? `<p>${FindIt.escapeHTML(claim.rejectionReason)}</p>` : ""}
            </div>
        </article>`).join("");
}

function renderAnnouncements(announcements) {
    const container = document.getElementById("adminAnnouncements");
    if (!announcements.length) return showEmpty(container, "No announcements have been published.");

    container.innerHTML = announcements.map(announcement => `
        <article class="admin-announcement-card">
            <div>
                <span class="announcement-category">${FindIt.escapeHTML(announcement.category)}</span>
                <h3>${FindIt.escapeHTML(announcement.title)}</h3>
                <p>${FindIt.escapeHTML(announcement.message)}</p>
                <small>${FindIt.formatDateTime(announcement.createdAt)}${announcement.active ? "" : " · Inactive"}</small>
                ${announcement.active && !announcement.autoGenerated
                    ? `<div class="admin-actions"><button class="btn btn-danger btn-sm" data-admin-action="deactivate-announcement" data-id="${FindIt.escapeHTML(announcement.id)}">Deactivate</button></div>` : ""}
            </div>
        </article>`).join("");
}

function renderAuditLog(entries) {
    const container = document.getElementById("auditLog");
    if (!entries.length) return showEmpty(container, "No authority decisions have been recorded yet.");

    container.innerHTML = entries.map(entry => `
        <article class="admin-announcement-card">
            <div>
                <strong>${FindIt.escapeHTML(entry.action.replaceAll("_", " "))}</strong>
                <p>${FindIt.escapeHTML(entry.targetType)} · ${FindIt.escapeHTML(entry.targetId)}</p>
                <small>${FindIt.escapeHTML(entry.authorityName)} · ${FindIt.formatDateTime(entry.createdAt)}</small>
                ${entry.note ? `<p>${FindIt.escapeHTML(entry.note)}</p>` : ""}
            </div>
        </article>`).join("");
}

async function handleAuthorityAction(event) {
    const button = event.target.closest("[data-admin-action]");
    if (!button || button.disabled) return;

    const action = button.dataset.adminAction;
    const id = button.dataset.id;
    let decision = action.startsWith("approve-") ? "approve" : "reject";
    let reason = "";
    let verification = {};
    button.disabled = true;
    if (action === "approve-claim") {
        const card = button.closest(".admin-claim-card");
        const checks = [...card.querySelectorAll(".verify-check")];
        if (checks.length !== 3 || checks.some(check => !check.checked)) {
            showAdminMessage("Confirm the student ID, ownership evidence, and completed handover before approving.", "error");
            button.disabled = false;
            return;
        }
        if (!window.confirm("This marks the item as returned and closes its announcement. Confirm the physical handover is complete.")) {
            button.disabled = false;
            return;
        }
        verification = {
            identityVerified: checks[0].checked,
            ownershipVerified: checks[1].checked,
            handoverCompleted: checks[2].checked
        };
    }
    const reasonActions = ["reject-student", "reject-report", "reject-claim", "remove-report", "resolve-lost"];
    if (reasonActions.includes(action)) {
        const titles = {
            "reject-student": ["Reject student account", "This reason is stored with the account decision."],
            "reject-report": ["Reject report", "Add the reason visible to the student in My Reports."],
            "reject-claim": ["Reject return request", "Add a reason visible to the claimant."],
            "remove-report": ["Remove report", "Explain why this public report should be removed."],
            "resolve-lost": ["Resolve lost report", "Record how the lost report was resolved."]
        }[action];
        reason = await openReasonDialog(titles[0], titles[1]);
        if (reason === null) {
            button.disabled = false;
            return;
        }
    }

    try {
        if (action.endsWith("student")) await FindIt.decideStudent(id, decision, reason);
        else if (action === "approve-report" || action === "reject-report") await FindIt.decideItem(id, decision, reason);
        else if (action === "approve-claim" || action === "reject-claim") await FindIt.decideClaim(id, decision, reason, verification);
        else if (action === "remove-report") await FindIt.removeItem(id, reason);
        else if (action === "resolve-lost") await FindIt.resolveLostReport(id, reason);
        else if (action === "deactivate-announcement") {
            if (!window.confirm("Deactivate this official announcement?")) {
                button.disabled = false;
                return;
            }
            await FindIt.deactivateAnnouncement(id);
        }
        await loadAdminDashboard();
        showAdminMessage("Authority decision saved.", "success");
    } catch (error) {
        showAdminMessage(error.message, "error");
        button.disabled = false;
    }
}

async function publishAnnouncement(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
        await FindIt.createAnnouncement({
            title: document.getElementById("announcementTitle").value,
            message: document.getElementById("announcementMessage").value,
            category: document.getElementById("announcementCategory").value,
            priority: document.getElementById("announcementPriority").value
        });
        form.reset();
        await loadAdminDashboard();
        showAdminMessage("Announcement published.", "success");
    } catch (error) {
        showAdminMessage(error.message, "error");
    } finally {
        button.disabled = false;
    }
}

function openReasonDialog(title, prompt) {
    const modal = document.getElementById("authorityReasonModal");
    document.getElementById("authorityReasonTitle").textContent = title;
    document.getElementById("authorityReasonPrompt").textContent = prompt;
    document.getElementById("authorityReasonText").value = "";
    document.getElementById("authorityReasonError").hidden = true;
    modal.hidden = false;
    modal.style.display = "flex";
    document.getElementById("authorityReasonText").focus();
    return new Promise(resolve => { reasonDialogResolver = resolve; });
}

function submitReasonDialog(event) {
    event.preventDefault();
    const input = document.getElementById("authorityReasonText");
    const reason = input.value.trim();
    if (reason.length < 5) {
        const error = document.getElementById("authorityReasonError");
        error.textContent = "Enter at least five characters.";
        error.hidden = false;
        input.focus();
        return;
    }
    closeReasonDialog(reason);
}

function closeReasonDialog(value) {
    const modal = document.getElementById("authorityReasonModal");
    if (modal) {
        modal.hidden = true;
        modal.style.display = "none";
    }
    if (reasonDialogResolver) {
        reasonDialogResolver(value);
        reasonDialogResolver = null;
    }
}

function showAdminMessage(message, state = "error") {
    const element = document.getElementById("adminMessage");
    if (!element) return;
    element.textContent = message;
    element.className = `form-message ${state}`;
    element.hidden = false;
    window.clearTimeout(showAdminMessage.timer);
    showAdminMessage.timer = window.setTimeout(() => { element.hidden = true; }, 6000);
}

function showEmpty(container, message) {
    container.innerHTML = `<div class="empty-state"><p>${FindIt.escapeHTML(message)}</p></div>`;
}

function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = String(value);
}
