document.addEventListener("DOMContentLoaded", loadStudentDashboard);

async function loadStudentDashboard() {
    const greeting = document.getElementById("dashboardGreeting");

    try {
        const user = await FindIt.getSession();
        if (!user) {
            window.location.replace("admin-login.html");
            return;
        }
        if (user.role !== "student") {
            window.location.replace(user.role === "authority" ? "admin.html" : "admin-login.html");
            return;
        }

        greeting.textContent = `Signed in as ${user.fullName} · ${user.studentId}`;
        const data = await FindIt.getStudentDashboard();
        renderMyReports(data.reports);
        renderMyClaims(data.claims);
    } catch (error) {
        greeting.textContent = error.message;
    }
}

function renderMyReports(reports) {
    const container = document.getElementById("myReports");
    if (!reports.length) {
        container.innerHTML = `
            <div class="empty-state empty-state--wide">
                <h3>No reports yet</h3>
                <p>Reports you submit will appear here with their approval status.</p>
            </div>`;
        return;
    }
    FindIt.renderItems(container, reports);
}

function renderMyClaims(claims) {
    const container = document.getElementById("myClaims");
    if (!claims.length) {
        container.innerHTML = `
            <div class="empty-state empty-state--wide">
                <p>You have not submitted a return request.</p>
            </div>`;
        return;
    }

    container.innerHTML = claims.map(claim => `
        <article class="claim-status-card">
            <div class="item-card-badges">
                ${FindIt.getStatusBadge(claim.status === "pending" ? "claim_requested" : claim.status)}
                <small class="item-id-label">Request ${FindIt.escapeHTML(claim.id.slice(0, 8))}</small>
            </div>
            <h3>${FindIt.escapeHTML(claim.itemName)}</h3>
            <small class="tag-number">LF-${FindIt.escapeHTML(claim.itemId.slice(0, 6).toUpperCase())}</small>
            <p class="item-description"><strong>Ownership evidence:</strong> ${FindIt.escapeHTML(claim.ownershipProof)}</p>
            ${claim.rejectionReason ? `<p class="item-description"><strong>Authority response:</strong> ${FindIt.escapeHTML(claim.rejectionReason)}</p>` : ""}
            <div class="item-footer">
                <small class="item-id-label">Submitted ${FindIt.formatDateTime(claim.createdAt)}</small>
                <a class="btn btn-outline btn-sm" href="item-details.html?id=${encodeURIComponent(claim.itemId)}">View Item</a>
            </div>
        </article>`).join("");
}
