import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/12.9.0/firebase-app.js";
import { getAuth, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.9.0/firebase-auth.js";
import {
    getFirestore, doc, getDoc, updateDoc, collection,
    query, where, getDocs, addDoc, serverTimestamp, orderBy, onSnapshot
} from "https://www.gstatic.com/firebasejs/12.9.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyChL368303bpVdtoaJMspJjEKohwwxL-30",
    authDomain: "farmconnect-6fc73.firebaseapp.com",
    projectId: "farmconnect-6fc73",
    storageBucket: "farmconnect-6fc73.firebasestorage.app",
    messagingSenderId: "206628069385",
    appId: "1:206628069385:web:c0ed29732f794b9f1298d8"
};

const app  = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db   = getFirestore(app);

let currentUser = JSON.parse(localStorage.getItem("userData"));
if (!currentUser || currentUser.role.toLowerCase() !== "worker") {
    window.location.href = "index.html";
}
onAuthStateChanged(auth, (user) => {
    if (!user && !localStorage.getItem("userData")) {
        window.location.href = "index.html";
    }
});

function notify(msg, type = "info") {
    if (window.showToast) window.showToast(msg, type);
}

function populateDash(user) {
    document.getElementById("heroName").textContent = user.fullName || "Worker";
    document.getElementById("heroInitial").textContent = (user.fullName || "W").charAt(0).toUpperCase();
    document.getElementById("heroUID").textContent = "UID: " + (user.uid || "Not Assigned");
    document.getElementById("infoMobile").textContent   = user.mobile   || "—";
    document.getElementById("infoEmail").textContent    = user.email    || "—";
    
    // Format location (handle both object and string formats)
    let locationText = "—";
    if (user.location) {
        if (typeof user.location === 'object') {
            const { village, city, state } = user.location;
            locationText = [village, city, state].filter(Boolean).join(", ");
        } else {
            locationText = user.location;
        }
    }
    document.getElementById("infoLocation").textContent = locationText;
    
    document.getElementById("infoAge").textContent      = user.age ? user.age + " years" : "—";
    document.getElementById("infoGender").textContent   = user.gender   || "—";
    const skills = user.skills || [];
    document.getElementById("infoSkills").textContent = skills.length ? skills.join(", ") : "—";
    renderSkillTags(skills);
    if (user.avgRating) document.getElementById("statRating").textContent = user.avgRating + " ⭐";
    if (user.completed) document.getElementById("statJobs").textContent   = user.completed;
    updateAvailUI(user.available !== false);
}

function renderSkillTags(skills) {
    const el = document.getElementById("skillTagsDisplay");
    if (!skills || !skills.length) {
        el.innerHTML = "<span class='skill-empty'>No skills added yet. Edit profile to add.</span>";
        return;
    }
    el.innerHTML = skills.map(s => "<span class='skill-tag'>" + s.trim() + "</span>").join("");
}

function updateAvailUI(isAvail) {
    const toggle  = document.getElementById("availToggle");
    const label   = document.getElementById("availLabel");
    const dot     = document.getElementById("availDot");
    const statusEl = document.getElementById("statStatus");
    toggle.checked = isAvail;
    if (isAvail) {
        label.textContent  = "Available";
        label.style.color  = "#52b788";
        if (dot) dot.className = "avail-dot dot-green";
        statusEl.textContent = "✅ Available";
        statusEl.style.color = "#52b788";
    } else {
        label.textContent  = "Not Available";
        label.style.color  = "#e74a3b";
        if (dot) dot.className = "avail-dot dot-red";
        statusEl.textContent = "❌ Not Available";
        statusEl.style.color = "#e74a3b";
    }
}

populateDash(currentUser);

// ──────────────────────────────────────────────────────
//  SKILL SUGGESTION MODAL
// ──────────────────────────────────────────────────────

// AI-suggested farming skills
const suggestedSkills = [
    "Tractor Driving",
    "Harvesting",
    "Plowing",
    "Seeding",
    "Irrigation",
    "Pesticide Spraying",
    "Fertilizer Application",
    "Crop Monitoring",
    "Animal Husbandry",
    "Dairy Farming",
    "Poultry Care",
    "Fence Repair",
    "Equipment Maintenance",
    "Weeding",
    "Pruning",
    "Soil Preparation",
    "Greenhouse Work",
    "Fruit Picking",
    "Vegetable Farming",
    "Organic Farming"
];

let selectedSkillsSet = new Set();

window.showSkillSuggestionModal = function() {
    const modal = document.getElementById("skillSuggestionModal");
    const suggestionsContainer = document.getElementById("skillSuggestions");
    
    // Populate suggested skills
    suggestionsContainer.innerHTML = suggestedSkills.map(skill => 
        `<div class="skill-suggestion-chip" data-skill="${skill}">${skill}</div>`
    ).join("");
    
    // Add click listeners to suggestion chips
    suggestionsContainer.querySelectorAll(".skill-suggestion-chip").forEach(chip => {
        chip.addEventListener("click", () => {
            const skill = chip.dataset.skill;
            if (selectedSkillsSet.has(skill)) {
                selectedSkillsSet.delete(skill);
                chip.classList.remove("selected");
            } else {
                selectedSkillsSet.add(skill);
                chip.classList.add("selected");
            }
            updateSelectedSkillsDisplay();
        });
    });
    
    // Add custom skill input handler
    const customInput = document.getElementById("customSkillInput");
    customInput.value = "";
    customInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter" && customInput.value.trim()) {
            const customSkill = customInput.value.trim();
            if (!selectedSkillsSet.has(customSkill)) {
                selectedSkillsSet.add(customSkill);
                updateSelectedSkillsDisplay();
                customInput.value = "";
            }
        }
    });
    
    modal.style.display = "flex";
    selectedSkillsSet.clear();
    updateSelectedSkillsDisplay();
}

function updateSelectedSkillsDisplay() {
    const container = document.getElementById("selectedSkillsContainer");
    
    if (selectedSkillsSet.size === 0) {
        container.innerHTML = '<span class="no-skills-msg">Click skills above to add them</span>';
    } else {
        container.innerHTML = Array.from(selectedSkillsSet).map(skill => 
            `<span class="selected-skill-tag">
                ${skill}
                <button class="selected-skill-remove" data-skill="${skill}">✕</button>
            </span>`
        ).join("");
        
        // Add remove listeners
        container.querySelectorAll(".selected-skill-remove").forEach(btn => {
            btn.addEventListener("click", () => {
                const skill = btn.dataset.skill;
                selectedSkillsSet.delete(skill);
                
                // Also unselect from suggestions if it's there
                const suggestionChip = document.querySelector(`.skill-suggestion-chip[data-skill="${skill}"]`);
                if (suggestionChip) {
                    suggestionChip.classList.remove("selected");
                }
                
                updateSelectedSkillsDisplay();
            });
        });
    }
}

window.saveSelectedSkillsFromModal = async function() {
    if (selectedSkillsSet.size === 0) {
        notify("Please select at least one skill", "error");
        return;
    }
    
    const skillsArray = Array.from(selectedSkillsSet);
    
    try {
        await updateDoc(doc(db, "users", currentUser.firebaseUID), {
            skills: skillsArray
        });
        
        currentUser.skills = skillsArray;
        localStorage.setItem("userData", JSON.stringify(currentUser));
        
        populateDash(currentUser);
        document.getElementById("skillSuggestionModal").style.display = "none";
        
        notify(`Added ${skillsArray.length} skill${skillsArray.length > 1 ? 's' : ''} successfully! 🎉`, "success");
    } catch (err) {
        console.error("Error saving skills:", err);
        notify("Failed to save skills. Please try again.", "error");
    }
};

// Check if worker has no skills and show suggestion modal
function checkAndShowSkillSuggestion() {
    const skills = currentUser.skills || [];
    if (skills.length === 0) {
        // Show modal after a short delay so the page loads first
        setTimeout(() => {
            showSkillSuggestionModal();
        }, 1000);
    }
}

// Show skill suggestion if no skills present
checkAndShowSkillSuggestion();

// ──────────────────────────────────────────────────────
//  REAL-TIME BOOKING REQUESTS LISTENER
// ──────────────────────────────────────────────────────
function listenForBookingRequests() {
    const q = query(
        collection(db, "bookings"),
        where("workerMobile", "==", currentUser.firebaseUID),
        where("status", "==", "pending")
    );
    let isInitialSnapshot = true;
    onSnapshot(q, (snap) => {
        const count = snap.size;
        // Update tab badge (always, even on initial snapshot)
        const reqTab = document.querySelector('.dtab[data-tab="requests"]');
        if (reqTab) {
            reqTab.innerHTML = count > 0
                ? `📩 Requests <span class="tab-badge">${count}</span>`
                : `📩 Requests`;
        }
        
        // Reload if on that tab, but skip on initial snapshot to prevent duplicates
        if (!isInitialSnapshot) {
            const tabEl = document.getElementById("tab-requests");
            if (tabEl && tabEl.classList.contains("active")) {
                loadBookingRequests();
            }
        }
        
        isInitialSnapshot = false;
    });
}

// ──────────────────── LOAD BOOKING REQUESTS ────────────────────
async function loadBookingRequests() {
    const container = document.getElementById("requestsList");
    container.innerHTML = "<div class='history-empty'>Loading...</div>";
    try {
        // NOTE: No orderBy here — combining where+where+orderBy needs a Firestore
        // composite index. We sort in JS instead to avoid that requirement.
        const q = query(
            collection(db, "bookings"),
            where("workerMobile", "==", currentUser.firebaseUID),
            where("status", "==", "pending")
        );
        const snap = await getDocs(q);
        if (snap.empty) {
            container.innerHTML = "<div class='history-empty'>📭 No pending booking requests.</div>";
            return;
        }

        // Sort newest first in JavaScript
        const docs = snap.docs.slice().sort((a, b) => {
            const ta = a.data().createdAt?.toMillis?.() || 0;
            const tb = b.data().createdAt?.toMillis?.() || 0;
            return tb - ta;
        });

        container.innerHTML = "";
        for (const d of docs) {
            const b    = d.data();
            const bid  = d.id;
            const date = b.createdAt && b.createdAt.toDate
                ? b.createdAt.toDate().toLocaleDateString("en-IN", {day:"2-digit",month:"short",year:"numeric"})
                : "—";

            // Fetch farmer details
            let farmerInfo = { fullName: b.farmerName || "Farmer", mobile: b.farmerPhone || "—", location: "—" };
            try {
                const fSnap = await getDoc(doc(db, "users", b.farmerMobile));
                if (fSnap.exists()) {
                    const fd = fSnap.data();
                    let locText = "—";
                    if (fd.location) {
                        if (typeof fd.location === "object") {
                            const { village, city, state } = fd.location;
                            locText = [village, city, state].filter(Boolean).join(", ");
                        } else {
                            locText = fd.location;
                        }
                    }
                    farmerInfo = {
                        fullName: fd.fullName || b.farmerName || "Farmer",
                        mobile:   fd.mobile   || b.farmerPhone || "—",
                        email:    fd.email    || "—",
                        location: locText
                    };
                }
            } catch(e) {}

            const card = document.createElement("div");
            card.className = "booking-request-card";
            card.id = "req-" + bid;
            // Build work details section
            const workType  = b.workType  || null;
            const startDate = b.startDate || null;
            const endDate   = b.endDate   || null;

            let durationText = "";
            if (startDate && endDate) {
                const diff = Math.round((new Date(endDate) - new Date(startDate)) / 86400000) + 1;
                durationText = `${diff} day${diff !== 1 ? "s" : ""}`;
            }

            const formatDate = (d) => d
                ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
                : "—";

            const workDetailsHTML = (workType || startDate || endDate) ? `
                <div class="brq-work-details">
                    ${workType  ? `<div class="brq-work-type">🔨 <strong>Work:</strong> ${workType}</div>` : ""}
                    ${(startDate || endDate) ? `
                    <div class="brq-work-dates">
                        📅 <strong>From:</strong> ${formatDate(startDate)} &nbsp;→&nbsp; <strong>To:</strong> ${formatDate(endDate)}
                        ${durationText ? `&nbsp;|&nbsp; ⏱️ <strong>${durationText}</strong>` : ""}
                    </div>` : ""}
                </div>` : "";

            card.innerHTML = `
                <div class="brq-header">
                    <div class="brq-avatar">${farmerInfo.fullName.charAt(0).toUpperCase()}</div>
                    <div class="brq-info">
                        <div class="brq-name">${farmerInfo.fullName}</div>
                        <div class="brq-meta">📞 ${farmerInfo.mobile} &nbsp;|&nbsp; 📍 ${farmerInfo.location}</div>
                        <div class="brq-date">📬 Request received: ${date}</div>
                    </div>
                    <div class="brq-badge">New</div>
                </div>
                ${workDetailsHTML}
                <div class="brq-actions">
                    <button class="brq-btn brq-accept" data-bid="${bid}" data-farmer="${b.farmerMobile}" data-farmername="${farmerInfo.fullName}">
                        ✅ Accept
                    </button>
                    <button class="brq-btn brq-decline" data-bid="${bid}" data-farmer="${b.farmerMobile}" data-farmername="${farmerInfo.fullName}">
                        ❌ Decline
                    </button>
                </div>`;

            card.querySelector(".brq-accept").addEventListener("click", () =>
                respondToBooking(bid, b.farmerMobile, farmerInfo.fullName, "accepted", card, b.startDate)
            );
            card.querySelector(".brq-decline").addEventListener("click", () =>
                respondToBooking(bid, b.farmerMobile, farmerInfo.fullName, "declined", card)
            );

            container.appendChild(card);
        }
    } catch(e) {
        console.error("Requests error:", e);
        container.innerHTML = "<div class='history-empty'>Could not load requests.</div>";
    }
}

async function respondToBooking(bookingId, farmerUID, farmerName, response, cardEl, startDate = null) {
    const btns = cardEl.querySelectorAll(".brq-btn");
    btns.forEach(b => { b.disabled = true; b.style.opacity = "0.5"; });

    try {
        const workerName = currentUser.fullName || "Worker";
        const now        = new Date().toISOString();

        // 1. First, handle farmer's booked array and worker availability
        //    This must happen BEFORE updating booking status to avoid race conditions
        if (response === "accepted") {
            // Add to farmer's booked array
            const farmerSnap = await getDoc(doc(db, "users", farmerUID));
            if (farmerSnap.exists()) {
                const curBooked = farmerSnap.data()?.booked || [];
                if (!curBooked.includes(currentUser.firebaseUID)) {
                    await updateDoc(doc(db, "users", farmerUID), {
                        booked: [...curBooked, currentUser.firebaseUID]
                    });
                }
            }
            // Update worker availability
            await updateDoc(doc(db, "users", currentUser.firebaseUID), {
                available:          false,
                currentBookedBy:    farmerUID,
                pendingBookingFrom: null
            });
            currentUser.available = false;
            currentUser.currentBookedBy = farmerUID;
            currentUser.pendingBookingFrom = null;
            localStorage.setItem("userData", JSON.stringify(currentUser));
            updateAvailUI(false);
        } else {
            // Declined — remove from farmer's booked array first
            try {
                const farmerSnap = await getDoc(doc(db, "users", farmerUID));
                if (farmerSnap.exists()) {
                    const farmerData = farmerSnap.data();
                    const curBooked = Array.isArray(farmerData.booked) ? farmerData.booked : [];
                    
                    // Filter out the worker from booked array
                    const updatedBooked = curBooked.filter(uid => 
                        String(uid) !== String(currentUser.firebaseUID)
                    );
                    
                    // Update Firestore immediately (this triggers farmer's listener)
                    await updateDoc(doc(db, "users", farmerUID), {
                        booked: updatedBooked
                    });
                } 
            } catch (e) {
                console.error("Error updating farmer booked array:", e);
            }
            
            // Free the worker and make them available again
            await updateDoc(doc(db, "users", currentUser.firebaseUID), {
                pendingBookingFrom: null,
                available: true
            });
            currentUser.available = true;
            currentUser.pendingBookingFrom = null;
            localStorage.setItem("userData", JSON.stringify(currentUser));
            updateAvailUI(true);
        }

        // 2. Now update booking document status (this triggers farmer's listener)
        //    Auto-promote accepted → ongoing if the start date is already reached
        let finalStatus = response;
        if (response === "accepted" && startDate) {
            const todayStr = new Date().toISOString().split("T")[0];
            if (startDate <= todayStr) finalStatus = "ongoing";
        }
        await updateDoc(doc(db, "bookings", bookingId), {
            status:      finalStatus,
            respondedAt: now
        });

        // 3. Push a persistent notification to the farmer's user doc
        //    so they see it even after refreshing the page
        const farmerDocRef = doc(db, "users", farmerUID);
        const farmerSnap2  = await getDoc(farmerDocRef);
        const existingNotifs = farmerSnap2.data()?.notifications || [];
        const newNotif = {
            id:         bookingId + "_" + response,
            type:       response,                          // "accepted" | "declined"
            workerName: workerName,
            workerUID:  currentUser.firebaseUID,
            bookingId:  bookingId,
            message:    response === "accepted"
                ? `✅ ${workerName} accepted your booking request!`
                : `❌ ${workerName} declined your booking request.`,
            read:       false,
            createdAt:  now
        };
        await updateDoc(farmerDocRef, {
            notifications: [...existingNotifs, newNotif]
        });

        // 4. Show local toast to the worker
        if (response === "accepted") {
            if (finalStatus === "ongoing") {
                notify(`You accepted the booking from ${farmerName}! Start date already reached — Status: Ongoing 🔄`, "success");
            } else {
                notify(`You accepted the booking from ${farmerName}! 🎉 You are now marked as unavailable.`, "success");
            }
        } else {
            notify(`You declined the booking from ${farmerName}.`, "info");
        }

        // 5. Animate card out
        cardEl.style.transition = "opacity 0.4s, transform 0.4s";
        cardEl.style.opacity    = "0";
        cardEl.style.transform  = "translateX(30px)";
        setTimeout(() => {
            cardEl.remove();
            const container = document.getElementById("requestsList");
            if (!container.querySelector(".booking-request-card")) {
                container.innerHTML = "<div class='history-empty'>📭 No pending booking requests.</div>";
            }
        }, 400);

    } catch(err) {
        console.error("respondToBooking error:", err);
        notify("Failed to respond. Please try again.", "error");
        btns.forEach(b => { b.disabled = false; b.style.opacity = "1"; });
    }
}

async function loadLiveData() {
    try {
        const snap = await getDoc(doc(db, "users", currentUser.firebaseUID));
        if (snap.exists()) {
            const data = snap.data();
            Object.assign(currentUser, data);
            localStorage.setItem("userData", JSON.stringify(currentUser));
            populateDash(currentUser);
            checkCurrentBooking(data);
        }
    } catch (e) { console.error(e); }
    loadWorkHistory();
    loadRatings();
    loadBookingRequests();
}

async function checkCurrentBooking(data) {
    const el = document.getElementById("statCurrentBooking");
    if (data.currentBookedBy) {
        try {
            const [fSnap, bSnap] = await Promise.all([
                getDoc(doc(db, "users", data.currentBookedBy)),
                getDocs(query(collection(db, "bookings"),
                    where("workerMobile", "==", data.firebaseUID || currentUser.firebaseUID),
                    where("status", "==", "accepted")))
            ]);
            const farmerName = fSnap.exists() ? (fSnap.data().fullName || "Farmer") : "Farmer";
            const activeBooking = bSnap.empty ? null : bSnap.docs[0].data();
            const workType = activeBooking?.workType ? ` · ${activeBooking.workType}` : "";
            el.innerHTML = `<span title="Current booking">${farmerName}${workType}</span>`;
            el.style.color = "#d4a017";
        } catch(e) {
            el.textContent = "Booked";
            el.style.color = "#d4a017";
        }
    } else {
        el.textContent = "None";
        el.style.color = "";
    }
}

window.toggleAvailability = async function() {
    const isAvail = document.getElementById("availToggle").checked;
    
    // Prevent worker from marking available if they have pending request or are currently booked
    if (isAvail && (currentUser.pendingBookingFrom || currentUser.currentBookedBy)) {
        updateAvailUI(false);
        notify("You cannot mark yourself available while you have a pending request or active booking. Please respond to the request or complete the work first.", "error");
        return;
    }
    
    updateAvailUI(isAvail);
    try {
        await updateDoc(doc(db, "users", currentUser.firebaseUID), { available: isAvail });
        currentUser.available = isAvail;
        localStorage.setItem("userData", JSON.stringify(currentUser));
        notify(isAvail ? "You are now Available ✅" : "You are now Not Available ❌", isAvail ? "success" : "error");
    } catch (e) {
        console.error(e);
        notify("Failed to update status", "error");
    }
};

const photoInput  = document.getElementById("photoInput");
const heroPhoto   = document.getElementById("heroPhoto");
const heroInitial = document.getElementById("heroInitial");

// Compress a raw File to a small JPEG dataURL via canvas
function compressImage(file, maxSize = 200, quality = 0.8) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = (ev) => compressDataUrl(ev.target.result, maxSize, quality).then(resolve).catch(reject);
        reader.readAsDataURL(file);
    });
}

// Compress an existing dataURL (e.g. from localStorage) to a small JPEG via canvas
function compressDataUrl(dataUrl, maxSize = 200, quality = 0.8) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
            const canvas = document.createElement("canvas");
            let w = img.width, h = img.height;
            if (w > h) { if (w > maxSize) { h = Math.round(h * maxSize / w); w = maxSize; } }
            else        { if (h > maxSize) { w = Math.round(w * maxSize / h); h = maxSize; } }
            canvas.width = w; canvas.height = h;
            canvas.getContext("2d").drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.src = dataUrl;
    });
}

function showHeroPhoto(url) {
    heroPhoto.src             = url;
    heroPhoto.style.display   = "block";
    heroInitial.style.display = "none";
}

// Load photo on page load:
// 1. If Firestore already has photoURL → use it (this is what farmer sees too)
// 2. If NOT in Firestore but IS in localStorage → compress & sync to Firestore NOW
// 3. Otherwise → show initial letter
async function loadProfilePhoto() {
    try {
        const snap      = await getDoc(doc(db, "users", currentUser.firebaseUID));
        const firestorePhoto = snap.data()?.photoURL || null;

        if (firestorePhoto) {
            // Already in Firestore — farmer can see it too
            showHeroPhoto(firestorePhoto);
            localStorage.setItem("profilePhoto_" + currentUser.firebaseUID, firestorePhoto);
        } else {
            // Not in Firestore yet — check localStorage cache
            const cached = localStorage.getItem("profilePhoto_" + currentUser.firebaseUID);
            if (cached) {
                showHeroPhoto(cached);
                // Auto-sync: compress the cached photo and save it to Firestore
                // so the farmer can finally see it
                notify("Syncing your photo to cloud...", "info");
                try {
                    const compressed = await compressDataUrl(cached, 200, 0.8);
                    await updateDoc(doc(db, "users", currentUser.firebaseUID), { photoURL: compressed });
                    showHeroPhoto(compressed);
                    localStorage.setItem("profilePhoto_" + currentUser.firebaseUID, compressed);
                    currentUser.photoURL = compressed;
                    localStorage.setItem("userData", JSON.stringify(currentUser));
                    notify("Photo synced ✅ Farmers can now see your photo!", "success");
                } catch(syncErr) {
                    console.error("Photo sync error:", syncErr);
                    notify("Could not sync photo to cloud. Please re-upload.", "error");
                }
            }
        }
    } catch(e) {
        console.error("loadProfilePhoto error:", e);
        const cached = localStorage.getItem("profilePhoto_" + currentUser.firebaseUID);
        if (cached) showHeroPhoto(cached);
    }
}
loadProfilePhoto();

photoInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    notify("Uploading photo...", "info");
    try {
        // Compress to 200px JPEG (~15-25KB) — well within Firestore's 1MB doc limit
        const compressed = await compressImage(file, 200, 0.8);
        showHeroPhoto(compressed);
        localStorage.setItem("profilePhoto_" + currentUser.firebaseUID, compressed);
        // Save to Firestore — this triggers onSnapshot on farmer's page → photo appears instantly
        await updateDoc(doc(db, "users", currentUser.firebaseUID), { photoURL: compressed });
        currentUser.photoURL = compressed;
        localStorage.setItem("userData", JSON.stringify(currentUser));
        notify("Photo updated ✅ Now visible to all farmers!", "success");
    } catch(err) {
        console.error("Photo upload error:", err);
        notify("Could not save photo. Please try again.", "error");
    }
});

window.openEditModal = function () {
    document.getElementById("editName").value     = currentUser.fullName || "";
    document.getElementById("editPhone").value    = currentUser.mobile   || "";
    document.getElementById("editAge").value      = currentUser.age      || "";
    document.getElementById("editGender").value   = currentUser.gender    || "";
    const skills = currentUser.skills || [];
    document.getElementById("editSkills").value = skills.join(", ");
    
    // Populate location dropdowns
    initializeEditStates();
    
    // Set current location values if they exist
    if (currentUser.location && typeof currentUser.location === 'object') {
        const { state, city, village } = currentUser.location;
        if (state) {
            document.getElementById("editState").value = state;
            loadEditCities();
            if (city) {
                document.getElementById("editCity").value = city;
                loadEditVillages();
                if (village) {
                    document.getElementById("editVillage").value = village;
                }
            }
        }
    }
    
    document.getElementById("editModal").style.display = "flex";
};

window.saveEdit = async function () {
    const name      = document.getElementById("editName").value.trim();
    const phone     = document.getElementById("editPhone").value.trim();
    const state     = document.getElementById("editState").value;
    const city      = document.getElementById("editCity").value;
    const village   = document.getElementById("editVillage").value;
    const age       = parseInt(document.getElementById("editAge").value.trim());
    const gender    = document.getElementById("editGender").value;
    const skillsRaw = document.getElementById("editSkills").value.trim();
    const skills    = skillsRaw ? skillsRaw.split(",").map(s => s.trim()).filter(Boolean) : [];

    // Validation
    if (!name || name.length < 2) { notify("Name must be at least 2 characters", "error"); return; }
    if (!state) { notify("Please select your state", "error"); return; }
    if (!city) { notify("Please select your city/district", "error"); return; }
    if (!village) { notify("Please select your village/town", "error"); return; }
    if (!age || age < 18 || age > 100) { notify("Age must be between 18 and 100", "error"); return; }
    if (!gender) { notify("Please select your gender", "error"); return; }
    if (phone && !/^\d{10}$/.test(phone)) { notify("Phone must be a 10-digit number", "error"); return; }

    try {
        const updateData = {
            fullName: name,
            location: {
                state: state,
                city: city,
                village: village
            },
            age: age,
            gender: gender,
            skills: skills
        };
        if (phone) updateData.mobile = phone;
        
        await updateDoc(doc(db, "users", currentUser.firebaseUID), updateData);
        
        // Update local storage
        currentUser.fullName = name;
        currentUser.location = { state, city, village };
        currentUser.age      = age;
        currentUser.gender   = gender;
        currentUser.skills   = skills;
        if (phone) currentUser.mobile = phone;
        localStorage.setItem("userData", JSON.stringify(currentUser));
        
        populateDash(currentUser);
        document.getElementById("editModal").style.display = "none";
        notify("Profile updated ✅", "success");
    } catch (err) {
        console.error(err);
        notify("Update failed. Try again.", "error");
    }
};

async function loadWorkHistory() {
    const container = document.getElementById("historyList");
    try {
        const q = query(collection(db, "bookings"),
            where("workerMobile", "==", currentUser.firebaseUID));
        const snap = await getDocs(q);
        if (snap.empty) {
            container.innerHTML = "<div class='history-empty'>📭 No work history yet.</div>";
            return;
        }
        // Sort newest first in JS to avoid needing a Firestore composite index
        const docs = snap.docs.slice().sort((a, b) => {
            const ta = a.data().createdAt?.toMillis?.() || 0;
            const tb = b.data().createdAt?.toMillis?.() || 0;
            return tb - ta;
        });
        container.innerHTML = "";
        let total = 0;
        docs.forEach(d => {
            const b = d.data();
            const statusClass = b.status === "completed" ? "status-done"     :
                                b.status === "ongoing"   ? "status-ongoing"  :
                                b.status === "accepted"  ? "status-active"   :
                                b.status === "cancelled" ? "status-cancelled":
                                b.status === "declined"  ? "status-declined" : "status-pending";
            const statusText = b.status === "completed" ? "✅ Completed" :
                               b.status === "ongoing"   ? "🔄 Ongoing"   :
                               b.status === "accepted"  ? "🔵 Accepted"  :
                               b.status === "cancelled" ? "🚫 Cancelled" :
                               b.status === "declined"  ? "❌ Declined"  : "⏳ Pending";
            const ratingHtml = b.rating
                ? "<div class='hist-rating'>Rating: " + "★".repeat(b.rating) + "☆".repeat(5-b.rating) + " (" + b.rating + "/5)</div>"
                : "";
            const date = b.createdAt && b.createdAt.toDate
                ? b.createdAt.toDate().toLocaleDateString("en-IN") : "—";
            const workTypeHtml = b.workType ? `<div class="hist-date" style="color:#2d6a4f;">🔧 ${b.workType}</div>` : "";
            const dateRangeHtml = (b.startDate && b.endDate)
                ? `<div class="hist-date">📅 ${b.startDate} → ${b.endDate}</div>`
                : `<div class="hist-date">${date}</div>`;
            container.innerHTML += "<div class='history-item'><div class='hist-left'>" +
                "<div class='hist-avatar'>F</div>" +
                "<div><div class='hist-name'>" + (b.farmerName || "Farmer") + "</div>" +
                workTypeHtml + dateRangeHtml + ratingHtml +
                "</div></div><span class='hist-status " + statusClass + "'>" + statusText + "</span></div>";
            if (b.status === "completed") total++;
        });
        document.getElementById("statJobs").textContent = total;
    } catch (e) {
        console.error("History error:", e);
        container.innerHTML = "<div class='history-empty'>Could not load history.</div>";
    }
}

async function loadRatings() {
    const container = document.getElementById("ratingsList");
    try {
        // Query only by workerMobile — filter rating > 0 in JS to avoid composite index
        const q = query(collection(db, "bookings"),
            where("workerMobile", "==", currentUser.firebaseUID),
            where("status", "==", "completed"));
        const snap = await getDocs(q);
        const ratedDocs = snap.docs.filter(d => d.data().rating > 0);
        if (!ratedDocs.length) {
            container.innerHTML = "<div class='history-empty'>⭐ No ratings yet.</div>";
            return;
        }
        let total = 0, count = 0;
        container.innerHTML = "";
        ratedDocs.forEach(d => {
            const b = d.data();
            total += b.rating; count++;
            const stars = "★".repeat(b.rating) + "☆".repeat(5 - b.rating);
            const date  = b.createdAt && b.createdAt.toDate
                ? b.createdAt.toDate().toLocaleDateString("en-IN") : "—";
            container.innerHTML += "<div class='history-item'><div class='hist-left'><div class='hist-avatar' style='background:linear-gradient(135deg,#d4a017,#f6c23e);color:#1a1a1a;'>F</div><div><div class='hist-name'>" +
                (b.farmerName || "Farmer") + "</div><div class='hist-date'>" + date + "</div></div></div><div class='stars-display'>" + stars + "</div></div>";
        });
        const avg = (total / count).toFixed(1);
        document.getElementById("bigRating").textContent   = avg;
        document.getElementById("statRating").textContent  = avg + " ⭐";
        document.getElementById("bigStars").textContent    = "★".repeat(Math.round(avg)) + "☆".repeat(5 - Math.round(avg));
        document.getElementById("ratingCount").textContent = count + " rating" + (count > 1 ? "s" : "") + " received";
        await updateDoc(doc(db, "users", currentUser.firebaseUID), { avgRating: parseFloat(avg), completed: count });
    } catch (e) {
        console.error("Ratings error:", e);
    }
}

window.logout = async function () {
    try { await signOut(auth); } catch(e) { console.error(e); }
    localStorage.removeItem("userData");
    window.location.href = "index.html";
};

// ---- Location Data Structure ----
const locationData = {
    "Maharashtra": {
        "Pune": ["Kharadi", "Hinjewadi", "Wakad", "Aundh", "Baner", "Pimpri", "Chinchwad"],
        "Mumbai": ["Andheri", "Borivali", "Thane", "Kurla", "Bandra", "Dadar", "Navi Mumbai"],
        "Nagpur": ["Sitabuldi", "Dharampeth", "Saoner", "Kamptee", "Hingna", "Katol"],
        "Nashik": ["Panchavati", "Deolali", "Satpur", "College Road", "Adgaon"],
        "Aurangabad": ["CIDCO", "Garkheda", "Paithan", "Kannad", "Vaijapur"]
    },
    "Karnataka": {
        "Bangalore": ["Whitefield", "Electronic City", "Koramangala", "Indiranagar", "Jayanagar", "Hebbal"],
        "Mysore": ["Chamundi Hills", "Vijayanagar", "Kuvempunagar", "Jayalakshmipuram"],
        "Hubli": ["Vidyanagar", "Keshwapur", "Unkal", "Navanagar"],
        "Mangalore": ["Kadri", "Bejai", "Hampankatta", "Kankanady"]
    },
    "Gujarat": {
        "Ahmedabad": ["Satellite", "Vastrapur", "Maninagar", "Navrangpura", "Bopal"],
        "Surat": ["Adajan", "Vesu", "Athwa", "Rander", "Udhna"],
        "Vadodara": ["Alkapuri", "Manjalpur", "Gotri", "Vasna"],
        "Rajkot": ["Raiya", "Mavdi", "University Road", "Kalawad Road"]
    },
    "Uttar Pradesh": {
        "Lucknow": ["Gomti Nagar", "Hazratganj", "Alambagh", "Indira Nagar"],
        "Kanpur": ["Civil Lines", "Kalyanpur", "Swaroop Nagar", "Kakadeo"],
        "Agra": ["Sadar Bazaar", "Kamla Nagar", "Sikandra", "Tajganj"],
        "Varanasi": ["Sarnath", "Assi", "Godowlia", "Lanka"]
    },
    "Rajasthan": {
        "Jaipur": ["Malviya Nagar", "Vaishali Nagar", "C-Scheme", "Mansarovar"],
        "Jodhpur": ["Ratanada", "Sardarpura", "Paota", "Chopasni"],
        "Udaipur": ["City Palace", "Fateh Sagar", "Hiran Magri", "Surajpole"],
        "Kota": ["Mahaveer Nagar", "Aerodrome", "Dadabari", "Gumanpura"]
    },
    "Tamil Nadu": {
        "Chennai": ["T Nagar", "Anna Nagar", "Velachery", "Adyar", "Tambaram"],
        "Coimbatore": ["RS Puram", "Gandhipuram", "Saibaba Colony", "Peelamedu"],
        "Madurai": ["Anna Nagar", "KK Nagar", "Thirunagar", "Vilangudi"],
        "Salem": ["Fairlands", "Suramangalam", "Ammapet", "Kondalampatti"]
    },
    "Telangana": {
        "Hyderabad": ["Gachibowli", "Kondapur", "Hitech City", "Kukatpally", "Dilsukhnagar"],
        "Warangal": ["Kazipet", "Hanamkonda", "Erragadda", "Mulugu"],
        "Nizamabad": ["Armoor", "Bodhan", "Banswada", "Dichpally"]
    },
    "West Bengal": {
        "Kolkata": ["Salt Lake", "Park Street", "Howrah", "New Town", "Ballygunge"],
        "Durgapur": ["City Centre", "Bidhannagar", "Benachity", "Fuljhore"],
        "Siliguri": ["Pradhan Nagar", "Matigara", "Dabgram", "Bhaktinagar"]
    },
    "Madhya Pradesh": {
        "Indore": ["Vijay Nagar", "Palasia", "Rau", "Mhow", "Sanwer"],
        "Bhopal": ["MP Nagar", "Arera Colony", "Kolar Road", "Hoshangabad Road"],
        "Jabalpur": ["Napier Town", "Civil Lines", "Wright Town", "Gohalpur"],
        "Gwalior": ["Lashkar", "Morar", "Thatipur", "Jayendraganj"]
    },
    "Punjab": {
        "Ludhiana": ["Model Town", "Sarabha Nagar", "Civil Lines", "Dugri"],
        "Amritsar": ["Ranjit Avenue", "Lawrence Road", "Majitha Road", "Chheharta"],
        "Jalandhar": ["Model Town", "Urban Estate", "Rama Mandi", "Nakodar"]
    }
};

// Initialize states dropdown for edit form
window.initializeEditStates = function() {
    const stateSelect = document.getElementById('editState');
    if (!stateSelect) return;
    
    stateSelect.innerHTML = '<option value="">Select State</option>';
    Object.keys(locationData).sort().forEach(state => {
        const option = document.createElement('option');
        option.value = state;
        option.textContent = state;
        stateSelect.appendChild(option);
    });
};

// Load cities based on selected state (edit form)
window.loadEditCities = function() {
    const state = document.getElementById('editState').value;
    const citySelect = document.getElementById('editCity');
    const villageSelect = document.getElementById('editVillage');
    
    citySelect.innerHTML = '<option value="">Select City/District</option>';
    villageSelect.innerHTML = '<option value="">Select Village/Town</option>';
    villageSelect.disabled = true;
    
    if (state && locationData[state]) {
        citySelect.disabled = false;
        Object.keys(locationData[state]).sort().forEach(city => {
            const option = document.createElement('option');
            option.value = city;
            option.textContent = city;
            citySelect.appendChild(option);
        });
    } else {
        citySelect.disabled = true;
    }
};

// Load villages based on selected city (edit form)
window.loadEditVillages = function() {
    const state = document.getElementById('editState').value;
    const city = document.getElementById('editCity').value;
    const villageSelect = document.getElementById('editVillage');
    
    villageSelect.innerHTML = '<option value="">Select Village/Town</option>';
    
    if (state && city && locationData[state] && locationData[state][city]) {
        villageSelect.disabled = false;
        locationData[state][city].forEach(village => {
            const option = document.createElement('option');
            option.value = village;
            option.textContent = village;
            villageSelect.appendChild(option);
        });
    } else {
        villageSelect.disabled = true;
    }
};

// Expose for switchTab hook
window.loadBookingRequestsExport = loadBookingRequests;

loadLiveData();
listenForBookingRequests();
