"use strict";

const FindIt = (() => {
    const db = () => {
        if (window.FindItConfigError) throw new Error(window.FindItConfigError);
        if (!window.supabaseClient) throw new Error("Supabase is not configured. Add your project URL and publishable key.");
        return window.supabaseClient;
    };
    const data = result => {
        if (result.error) throw new Error(result.error.message || "The request could not be completed.");
        return result.data;
    };
    const profileMap = row => ({
        id: row.id, fullName: row.full_name, email: row.email, studentId: row.student_id,
        role: row.role, approvalStatus: row.approval_status, rejectionReason: row.rejection_reason || "",
        createdAt: row.created_at
    });
    const itemMap = row => ({
        id: row.id, reporterId: row.reporter_id || "", reporterName: row.reporter?.full_name || row.reporter_name || "",
        reporterStudentId: row.reporter?.student_id || row.reporter_student_id || "",
        reporterEmail: row.reporter?.email || row.reporter_email || "",
        type: row.type, name: row.name, category: row.category, description: row.description || "",
        location: row.location, date: row.date, imagePath: row.image_path || "", image: "",
        status: row.status, approvalStatus: row.approval_status, approvalReason: row.approval_reason || "",
        createdAt: row.created_at, updatedAt: row.updated_at, claimPending: false
    });
    async function authUser() {
        const result = await db().auth.getSession();
        if (result.error) throw result.error;
        return result.data.session?.user || null;
    }
    async function getProfile(id) {
        const result = await db().from("profiles")
            .select("id,full_name,email,student_id,role,approval_status,rejection_reason,created_at")
            .eq("id", id).maybeSingle();
        const row = data(result);
        return row ? profileMap(row) : null;
    }
    async function withImages(items) {
        const refreshBefore = Date.now() + 60_000;
        const paths = [...new Set(items.filter(item => item.imagePath && (!item.image || !item.imageExpiresAt || item.imageExpiresAt < refreshBefore))
            .map(item => item.imagePath))];
        if (!paths.length) return items;
        const result = await db().storage.from("item-photos").createSignedUrls(paths, 3600);
        const urls = new Map((data(result) || []).map(entry => [entry.path, entry.signedUrl || ""]));
        items.forEach(item => {
            if (!item.imagePath || !urls.has(item.imagePath)) return;
            item.image = urls.get(item.imagePath) || "";
            item.imageExpiresAt = Date.now() + 55 * 60 * 1000;
        });
        return items;
    }
    async function itemsFrom(query) {
        return withImages((data(await query) || []).map(itemMap));
    }
    async function currentUser() {
        const user = await authUser();
        if (!user) throw new Error("Sign in to continue.");
        return user;
    }
    async function callRpc(name, args) {
        return data(await db().rpc(name, args));
    }
    const esc = value => String(value == null ? "" : value).replace(/&/g, "&amp;")
        .replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");

    const api = {
        async getSession() {
            const user = await authUser();
            if (!user) return null;
            const profile = await getProfile(user.id);
            if (!profile) {
                await db().auth.signOut();
                throw new Error("Your college account profile could not be loaded. Contact the site administrator.");
            }
            if (profile.role !== "student" && profile.role !== "authority") {
                await db().auth.signOut();
                throw new Error("This account does not have access to FindIt.");
            }
            if (profile.role === "authority" && profile.approvalStatus !== "approved") {
                await db().auth.signOut();
                throw new Error("This authority account has not been enabled. Contact the project administrator.");
            }
            return profile;
        },
        async login(email, password) {
            const normalizedEmail = String(email || "").trim().toLowerCase();
            const secret = String(password || "");
            if (!normalizedEmail || !secret) throw new Error("Enter your email and password.");
            const result = await db().auth.signInWithPassword({ email: normalizedEmail, password: secret });
            if (result.error) throw result.error;
            const profile = await getProfile(result.data.user.id);
            if (!profile) {
                await db().auth.signOut();
                throw new Error("This account has no FindIt profile. Contact the college administrator.");
            }
            if (profile.role !== "student" && profile.role !== "authority") {
                await db().auth.signOut();
                throw new Error("This account does not have access to FindIt.");
            }
            if (profile.role === "authority" && profile.approvalStatus !== "approved") {
                await db().auth.signOut();
                throw new Error("This authority account has not been enabled. Contact the project administrator.");
            }
            return profile;
        },
        async registerStudent(form) {
            const fullName = String(form.fullName || "").trim();
            const studentId = String(form.studentId || "").trim();
            const email = String(form.email || "").trim().toLowerCase();
            const password = String(form.password || "");
            if (fullName.length < 2 || fullName.length > 120 || studentId.length < 2 || studentId.length > 80
                || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
                || password.length < 12 || password.length > 128) {
                throw new Error("Enter your name, student ID, a valid college email, and a password between 12 and 128 characters.");
            }
            const result = await db().auth.signUp({
                email,
                password,
                options: {
                    data: { full_name: fullName, student_id: studentId },
                    emailRedirectTo: new URL("admin-login.html", window.location.href).href
                }
            });
            if (result.error) throw result.error;
            if (!result.data.user) throw new Error("The account could not be created.");
            const requiresEmailConfirmation = !result.data.session;
            if (result.data.session) {
                const signOut = await db().auth.signOut();
                if (signOut.error) throw signOut.error;
            }
            return {
                user: { email },
                requiresEmailConfirmation,
                message: requiresEmailConfirmation
                    ? "Account created. Check your inbox for the verification link, then sign in with your email and password."
                    : "Account created. You can now sign in with your email and password."
            };
        },
        async resendSignupConfirmation(email) {
            const normalizedEmail = String(email || "").trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
                throw new Error("Enter your college email first.");
            }
            const emailRedirectTo = new URL("admin-login.html", window.location.href).href;
            const result = await db().auth.resend({
                type: "signup", email: normalizedEmail, options: { emailRedirectTo }
            });
            if (result.error) throw result.error;
        },
        async requestPasswordReset(email) {
            const normalizedEmail = String(email || "").trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
                throw new Error("Enter a valid email address.");
            }
            const redirectTo = new URL("reset-password.html", window.location.href).href;
            const result = await db().auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
            if (result.error) throw result.error;
        },
        async updatePassword(password) {
            const secret = String(password || "");
            if (secret.length < 12 || secret.length > 128) {
                throw new Error("Choose a password between 12 and 128 characters.");
            }
            const session = await db().auth.getSession();
            if (session.error) throw session.error;
            if (!session.data.session) throw new Error("This password reset link is invalid or has expired. Request a new link.");
            const result = await db().auth.updateUser({ password: secret });
            if (result.error) throw result.error;
            return result.data.user;
        },
        async logout() { data(await db().auth.signOut()); },
        async getItems() {
            return itemsFrom(db().from("items")
                .select("id,type,name,category,description,location,date,image_path,status,approval_status,approval_reason,created_at,updated_at")
                .in("approval_status", ["pending", "approved"]).order("created_at", { ascending: false }));
        },
        async getItemById(id) {
            const row = data(await db().from("items")
                .select("id,type,name,category,description,location,date,image_path,status,approval_status,approval_reason,created_at,updated_at")
                .eq("id", id).maybeSingle());
            if (!row) throw new Error("This item is unavailable or has not been approved for publication.");
            const item = (await withImages([itemMap(row)]))[0];
            const user = await authUser();
            if (item.status === "found" && user) {
                const claims = data(await db().from("claims").select("id").eq("item_id", id)
                    .eq("claimant_id", user.id).eq("status", "pending").limit(1));
                item.claimPending = Boolean(claims && claims.length);
            }
            return item;
        },
        async addItem(form) {
            const user = await currentUser();
            const profile = await getProfile(user.id);
            if (!profile || profile.role !== "student") {
                throw new Error("Sign in with a student account to submit reports.");
            }
            const id = crypto.randomUUID();
            const row = {
                id, reporter_id: user.id, type: form.type, name: String(form.name || "").trim(),
                category: String(form.category || "").trim(), description: String(form.description || "").trim(),
                location: String(form.location || "").trim(), date: form.date, status: form.type,
                approval_status: "pending", image_path: null
            };
            if (!["lost", "found"].includes(row.type)) throw new Error("Choose whether the item was lost or found.");
            if (row.name.length < 2 || row.name.length > 120 || row.category.length < 1 || row.category.length > 80
                || row.location.length < 1 || row.location.length > 160 || row.description.length > 2000
                || !/^\d{4}-\d{2}-\d{2}$/.test(row.date || "")) {
                throw new Error("Check the item name, category, location, description, and date before submitting.");
            }
            let uploadedPath = "";
            if (form.image) {
                uploadedPath = user.id + "/" + id + ".jpg";
                const blob = await (await fetch(form.image)).blob();
                if (blob.size > 5 * 1024 * 1024) throw new Error("The compressed photo is still over 5 MB. Choose a smaller image.");
                data(await db().storage.from("item-photos").upload(uploadedPath, blob, {
                    contentType: "image/jpeg", cacheControl: "3600", upsert: false
                }));
                row.image_path = uploadedPath;
            }
            try {
                data(await db().from("items").insert(row).select("id").single());
            } catch (error) {
                if (uploadedPath) await db().storage.from("item-photos").remove([uploadedPath]).catch(() => {});
                throw error;
            }
            return { message: "Report submitted. It is now listed publicly as under review.", item: { id } };
        },
        async getAnnouncements() {
            const rows = data(await db().from("announcements")
                .select("*,item:items!announcements_item_id_fkey(id,type,name,category,location,date,image_path,status,approval_status)")
                .eq("active", true).order("created_at", { ascending: false })) || [];
            const itemRows = rows.filter(row => row.item).map(row => itemMap(row.item));
            await withImages(itemRows);
            const itemsById = new Map(itemRows.map(item => [item.id, item]));
            return rows.map(row => ({
                id: row.id, title: row.title, message: row.message, category: row.category, priority: row.priority,
                itemId: row.item_id, item: itemsById.get(row.item_id) || null,
                active: row.active, autoGenerated: Boolean(row.item_id), createdAt: row.created_at
            }));
        },
        async getStudentDashboard() {
            const user = await currentUser();
            const results = await Promise.all([
                itemsFrom(db().from("my_items")
                    .select("id,type,name,category,description,location,date,image_path,status,approval_status,approval_reason,created_at,updated_at")
                    .order("created_at", { ascending: false })),
                db().from("claims").select("id,item_id,ownership_proof,additional_proof,status,rejection_reason,created_at,reviewed_at,item:items!claims_item_id_fkey(id,name)")
                    .eq("claimant_id", user.id).order("created_at", { ascending: false })
            ]);
            const claims = (data(results[1]) || []).map(row => ({
                id: row.id, itemId: row.item_id, itemName: row.item?.name || "Item",
                ownershipProof: row.ownership_proof, additionalProof: row.additional_proof, status: row.status,
                rejectionReason: row.rejection_reason || "", createdAt: row.created_at, reviewedAt: row.reviewed_at
            }));
            return { reports: results[0], claims };
        },
        async getAuthorityDashboard() {
            const client = db();
            const results = await Promise.all([
                client.from("authority_items").select("*").order("created_at", { ascending: false }),
                client.from("claims").select("*,item:items!claims_item_id_fkey(id,name,type,category,description,location,date),claimant:profiles!claims_claimant_id_fkey(full_name,student_id,email,role)").order("created_at", { ascending: false }),
                client.from("announcements").select("*").order("created_at", { ascending: false }),
                client.from("audit_log").select("*,authority:profiles!audit_log_authority_id_fkey(full_name)").order("created_at", { ascending: false }).limit(100)
            ]);
            const rawItems = data(results[0]) || [];
            const rawClaims = data(results[1]) || [];
            const rawAnnouncements = data(results[2]) || [];
            const rawAudit = data(results[3]) || [];
            const items = await withImages(rawItems.map(itemMap));
            const pendingIds = new Set(rawClaims.filter(row => row.status === "pending").map(row => row.item_id));
            items.forEach(item => { item.claimPending = pendingIds.has(item.id); });
            const claims = rawClaims.map(row => ({
                id: row.id, itemId: row.item_id, itemName: row.item?.name || "Item",
                claimantName: row.claimant?.full_name || "", claimantEmail: row.claimant?.email || "",
                studentId: row.claimant?.student_id || "", claimantRole: row.claimant?.role || "",
                itemType: row.item?.type || "", itemCategory: row.item?.category || "",
                itemDescription: row.item?.description || "", itemLocation: row.item?.location || "",
                itemDate: row.item?.date || "", reporterId: "",
                ownershipProof: row.ownership_proof,
                additionalProof: row.additional_proof, status: row.status, rejectionReason: row.rejection_reason || "",
                createdAt: row.created_at
            }));
            const announcements = rawAnnouncements.map(row => ({
                id: row.id, title: row.title, message: row.message, category: row.category, priority: row.priority,
                itemId: row.item_id, active: row.active, autoGenerated: Boolean(row.item_id), createdAt: row.created_at
            }));
            const audit = rawAudit.map(row => ({
                action: row.action, targetType: row.target_type, targetId: row.target_id, note: row.note,
                authorityName: row.authority?.full_name || "College authority", createdAt: row.created_at
            }));
            return {
                pendingReports: items.filter(item => item.approvalStatus === "pending"),
                pendingClaims: claims.filter(claim => claim.status === "pending"), items, announcements, audit,
                claimHistory: claims.filter(claim => claim.status !== "pending").slice(0, 30),
                stats: {
                    total: items.length,
                    lost: items.filter(item => item.type === "lost" && item.status === "lost").length,
                    found: items.filter(item => item.type === "found" && item.status === "found").length,
                    returned: items.filter(item => item.status === "returned").length,
                    resolved: items.filter(item => item.status === "resolved").length,
                    pendingClaims: claims.filter(claim => claim.status === "pending").length,
                    underReview: items.filter(item => item.approvalStatus === "pending").length,
                    rejectedClaims: claims.filter(claim => claim.status === "rejected").length
                }
            };
        },
        async createClaimRequest(itemId, form) {
            const user = await currentUser();
            const profile = await getProfile(user.id);
            if (!profile || profile.role !== "student") {
                throw new Error("Sign in with a student account to request an item return.");
            }
            const result = await db().from("claims").insert({
                item_id: itemId, claimant_id: user.id, ownership_proof: String(form.ownershipProof || "").trim(),
                additional_proof: String(form.additionalProof || "").trim(), status: "pending"
            }).select("id,item_id").single();
            if (result.error?.code === "23505") {
                throw new Error("You already have an active return request for this item.");
            }
            const row = data(result);
            return { claim: { id: row.id, itemId: row.item_id } };
        },
        async decideItem(id, decision, reason) {
            return callRpc("review_item", { p_item_id: id, p_decision: decision, p_reason: reason || "" });
        },
        async removeItem(id, reason) {
            return callRpc("remove_report", { p_item_id: id, p_reason: String(reason || "").trim() });
        },
        async resolveLostReport(id, reason) {
            return callRpc("resolve_lost_report", { p_item_id: id, p_reason: String(reason || "").trim() });
        },
        async deactivateAnnouncement(id) {
            return callRpc("deactivate_announcement", { p_announcement_id: id });
        },
        async decideClaim(id, decision, reason, verification) {
            return callRpc("review_claim", {
                p_claim_id: id,
                p_decision: decision,
                p_reason: reason || "",
                p_identity_verified: Boolean(verification && verification.identityVerified),
                p_ownership_verified: Boolean(verification && verification.ownershipVerified),
                p_handover_completed: Boolean(verification && verification.handoverCompleted)
            });
        },
        async createAnnouncement(form) {
            return callRpc("create_official_announcement", {
                p_title: String(form.title || "").trim(), p_message: String(form.message || "").trim(),
                p_category: String(form.category || "General").trim(),
                p_priority: form.priority === "high" ? "high" : "normal"
            });
        },
        async renderItems(target, items) {
            const container = typeof target === "string" ? document.getElementById(target) : target;
            if (!container) return;
            await withImages(items || []);
            container.replaceChildren();
            if (!items?.length) {
                const empty = document.createElement("div");
                empty.className = "empty-state empty-state--wide";
                empty.innerHTML = '<div class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg></div><h3>No matching items yet</h3><p>Try a different word or clear a filter. If you lost or found something, you can add it to the board.</p><div class="empty-actions"><a class="btn btn-primary" href="report-lost.html">Report a lost item</a><a class="btn btn-outline" href="report-found.html">Report a found item</a></div>';
                container.appendChild(empty);
                return;
            }
            items.forEach(item => {
                const card = document.createElement("article");
                card.className = "item-card";
                const imageUrl = this.getSafeImageSource(item.image);
                if (imageUrl) {
                    const image = document.createElement("img");
                    image.src = imageUrl; image.alt = item.name; image.className = "item-card-image";
                    image.loading = "lazy"; image.decoding = "async";
                    card.appendChild(image);
                } else {
                    const placeholder = document.createElement("div");
                    placeholder.className = "item-card-image placeholder-image";
                    placeholder.setAttribute("role", "img");
                    placeholder.setAttribute("aria-label", "No item photo");
                    placeholder.innerHTML = '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 10h25l8 8v28H12z"/><path d="M37 10v8h8M19 27h18M19 33h14"/><circle cx="20" cy="18" r="2.5"/></svg>';
                    card.appendChild(placeholder);
                }
                const content = document.createElement("div");
                content.className = "item-card-content";
                const badges = document.createElement("div");
                badges.className = "item-card-badges";
                const type = document.createElement("span");
                type.className = "type-badge " + item.type;
                type.textContent = item.type === "lost" ? "Lost" : "Found";
                const status = document.createElement("span");
                const statusName = this.getItemStatus(item);
                status.className = "status-badge " + statusName;
                status.textContent = this.getStatusText(statusName);
                badges.append(type, status);
                content.append(badges, Object.assign(document.createElement("h3"), { textContent: item.name }));
                const description = document.createElement("p");
                description.className = "item-description";
                description.textContent = (item.description || "No description provided.").slice(0, 120);
                content.appendChild(description);
                const meta = document.createElement("div");
                meta.className = "item-meta";
                [["Category", item.category], ["Place", item.location], ["Date", this.formatDate(item.date)]]
                    .forEach(([label, value]) => {
                        const entry = document.createElement("span");
                        const title = document.createElement("strong");
                        title.textContent = label + " · ";
                        entry.append(title, document.createTextNode(value || "Not specified"));
                        meta.appendChild(entry);
                    });
                content.appendChild(meta);
                const footer = document.createElement("div");
                footer.className = "item-footer";
                const ref = document.createElement("small");
                ref.className = "item-id-label"; ref.textContent = "LF-" + item.id.slice(0, 6).toUpperCase();
                const link = document.createElement("a");
                link.href = "item-details.html?id=" + encodeURIComponent(item.id);
                link.className = "btn btn-primary btn-sm"; link.textContent = "View Details";
                footer.append(ref, link); content.appendChild(footer); card.appendChild(content);
                container.appendChild(card);
            });
        },
        getCategories(items) {
            const defaults = ["Accessories", "Bag", "Books", "Clothing", "Documents", "Electronics", "ID Card", "Keys", "Other", "Pets", "Wallet"];
            return [...new Set(defaults.concat((items || []).map(item => item.category).filter(Boolean)))].sort((a, b) => a.localeCompare(b));
        },
        getLocations(items) {
            const defaults = ["Block A", "Block B", "Block C", "Cafeteria", "Ground", "Library", "Main Gate", "Parking"];
            return [...new Set(defaults.concat((items || []).map(item => item.location).filter(Boolean)))].sort((a, b) => a.localeCompare(b));
        },
        getItemStatus(item) {
            if (item.approvalStatus === "pending") return "under_review";
            if (item.approvalStatus === "rejected") return "rejected";
            if (item.status === "returned" || item.status === "resolved") return item.status;
            return "verified";
        },
        getStatusText(status) {
            const labels = { lost: "Lost", found: "Found", pending_approval: "Awaiting Approval", claim_requested: "Claim Requested", under_review: "Under Review", verified: "Verified", returned: "Returned", resolved: "Resolved", rejected: "Rejected", approved: "Approved", pending: "Pending" };
            return labels[status] || "Unknown";
        },
        getStatusBadge(status) {
            return '<span class="status-badge ' + esc(status) + '">' + esc(this.getStatusText(status)) + "</span>";
        },
        formatDate(value) {
            if (!value) return "Not specified";
            const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
            const date = match ? new Date(+match[1], +match[2] - 1, +match[3]) : new Date(value);
            return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
        },
        formatDateTime(value) {
            const date = new Date(value);
            return !value || Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-IN", {
                day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
            });
        },
        escapeHTML: esc,
        getSafeImageSource(value) {
            if (!value || !window.FINDIT_SUPABASE_URL) return "";
            try {
                const source = new URL(String(value));
                return source.protocol === "https:" && source.origin === new URL(window.FINDIT_SUPABASE_URL).origin
                    && source.pathname.includes("/storage/v1/object/sign/item-photos/") ? source.href : "";
            } catch (_) { return ""; }
        },
        compressImage(file, maxSize, quality) {
            maxSize = maxSize || 1000; quality = quality || 0.72;
            return new Promise((resolve, reject) => {
                if (!file) return resolve("");
                if (!/^image\/(?:jpeg|png|webp)$/i.test(file.type)) return reject(new Error("Choose a JPEG, PNG, or WebP image."));
                const reader = new FileReader();
                reader.onerror = () => reject(new Error("Unable to read this image."));
                reader.onload = () => {
                    const image = new Image();
                    image.onerror = () => reject(new Error("Unable to process this image."));
                    image.onload = () => {
                        const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
                        const canvas = document.createElement("canvas");
                        canvas.width = Math.max(1, Math.round(image.width * scale));
                        canvas.height = Math.max(1, Math.round(image.height * scale));
                        const context = canvas.getContext("2d");
                        if (!context) return reject(new Error("Image processing is unavailable in this browser."));
                        context.drawImage(image, 0, 0, canvas.width, canvas.height);
                        resolve(canvas.toDataURL("image/jpeg", quality));
                    };
                    image.src = reader.result;
                };
                reader.readAsDataURL(file);
            });
        }
    };
    return api;
})();

window.FindIt = FindIt;

document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.querySelector("[data-menu-toggle]");
    if (!toggle) return;
    const header = toggle.closest(".navbar");
    const menu = document.getElementById(toggle.getAttribute("aria-controls"));
    if (!header || !menu) return;

    const closeMenu = (restoreFocus = false) => {
        menu.classList.remove("is-open");
        header.classList.remove("menu-open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Open navigation");
        if (restoreFocus) toggle.focus();
    };
    toggle.addEventListener("click", () => {
        const isOpen = toggle.getAttribute("aria-expanded") === "true";
        if (isOpen) return closeMenu();
        menu.classList.add("is-open");
        header.classList.add("menu-open");
        toggle.setAttribute("aria-expanded", "true");
        toggle.setAttribute("aria-label", "Close navigation");
        menu.querySelector("a, button")?.focus();
    });
    menu.addEventListener("click", event => {
        if (event.target.closest("a")) closeMenu();
    });
    document.addEventListener("click", event => {
        if (!header.contains(event.target)) closeMenu();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") closeMenu(true);
    });
    window.addEventListener("resize", () => {
        if (window.innerWidth > 720) closeMenu();
    });
});

document.addEventListener("DOMContentLoaded", () => {
    const links = document.querySelectorAll("[data-auth-link]");
    const providedSignOut = document.getElementById("logoutButton");
    let signOutButton = providedSignOut;
    if (!signOutButton) {
        const actions = document.querySelector(".nav-actions");
        if (actions) {
            signOutButton = document.createElement("button");
            signOutButton.type = "button";
            signOutButton.className = "btn btn-outline";
            signOutButton.textContent = "Sign out";
            signOutButton.hidden = true;
            signOutButton.setAttribute("data-auth-signout", "");
            actions.append(signOutButton);
            signOutButton.addEventListener("click", async () => {
                signOutButton.disabled = true;
                try {
                    await FindIt.logout();
                    window.location.assign("index.html");
                } catch (error) {
                    console.error(error);
                    signOutButton.disabled = false;
                }
            });
        }
    } else {
        signOutButton.hidden = true;
    }
    if (!links.length && !signOutButton) return;

    const setSignedOutLinks = () => links.forEach(link => {
        link.href = "admin-login.html";
        link.textContent = "Sign In";
    });
    const refreshLinks = async () => {
        try {
            const user = await FindIt.getSession();
            if (signOutButton) signOutButton.hidden = !user;
            links.forEach(link => {
                if (!user) {
                    link.href = "admin-login.html";
                    link.textContent = "Sign In";
                } else if (user.role === "authority") {
                    link.href = "admin.html";
                    link.textContent = "Authority Portal";
                } else {
                    link.href = "profile.html";
                    link.textContent = "My Reports";
                }
            });
        } catch (error) {
            if (signOutButton) signOutButton.hidden = true;
            setSignedOutLinks();
            if (!window.FindItConfigError) console.error(error);
        }
    };

    setSignedOutLinks();
    void refreshLinks();
    const auth = window.supabaseClient?.auth;
    if (auth?.onAuthStateChange) {
        const { data } = auth.onAuthStateChange(() => {
            window.setTimeout(() => void refreshLinks(), 0);
        });
        window.addEventListener("pagehide", () => data?.subscription?.unsubscribe(), { once: true });
    }
});

