import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/12.9.0/firebase-app.js";
import { getAuth, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.9.0/firebase-auth.js";
import {
    getFirestore, collection, getDocs, query, where,
    doc, getDoc, updateDoc, addDoc, serverTimestamp, orderBy, onSnapshot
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
if (!currentUser || currentUser.role !== "FARMER") {
    window.location.href = "index.html";
}

// Clean up any leftover listeners from previous farmer session
// (will be initialized properly below)
let notifUnsub = null;
let farmerDocUnsub = null;
let workersUnsub = null;

// Function to cleanup listeners
function cleanupListeners() {
    if (notifUnsub) {
        notifUnsub();
        notifUnsub = null;
    }
    if (farmerDocUnsub) {
        farmerDocUnsub();
        farmerDocUnsub = null;
    }
    if (workersUnsub) {
        workersUnsub();
        workersUnsub = null;
    }
}

// Clean up any previous listeners from last farmer session
cleanupListeners();

onAuthStateChanged(auth, (user) => {
    if (!user && !localStorage.getItem("userData")) {
        window.location.href = "index.html";
    }
});

const chipAvatar = document.getElementById("chipAvatar");
const chipName   = document.getElementById("chipName");
if (currentUser.fullName) {
    chipName.textContent   = currentUser.fullName.split(" ")[0];
    chipAvatar.textContent = currentUser.fullName.charAt(0).toUpperCase();
}

// Load saved profile photo for navbar if exists
const savedNavPhoto = localStorage.getItem("farmerProfilePhoto_" + currentUser.firebaseUID);
if (savedNavPhoto) {
    chipAvatar.innerHTML = `<img src="${savedNavPhoto}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">`;
}

const workerList = document.getElementById("workerList");
const searchBox  = document.querySelector(".search-box");
const filterTags = document.querySelectorAll(".ftag");

let allWorkers = [];
let activeMenu = "Available";

// Location filter state
let locationFilters = {
    state: "",
    city: "",
    village: ""
};

function notify(msg, type = "info") {
    if (window.showToast) window.showToast(msg, type);
}

// ──────────────────────────────────────────────────────
//  BOOKING MODAL — schedule work with date range & type
// ──────────────────────────────────────────────────────
let _bookingWorker = null;

function openBookingModal(worker) {
    _bookingWorker = worker;

    // Set worker name heading
    document.getElementById("bookingWorkerName").textContent = worker.fullName || "Worker";

    // Reset fields
    const workTypeEl  = document.getElementById("bookingWorkType");
    const startEl     = document.getElementById("bookingStartDate");
    const endEl       = document.getElementById("bookingEndDate");
    const durationEl  = document.getElementById("bookingDuration");

    workTypeEl.value = "";
    startEl.value    = "";
    endEl.value      = "";
    durationEl.textContent = "";
    document.getElementById("submitBookingBtn").disabled = false;

    // Restrict past dates
    const today = new Date().toISOString().split("T")[0];
    startEl.min = today;
    endEl.min   = today;

    // Duration calculator — always reads live values from DOM
    function recalcDuration() {
        const s = document.getElementById("bookingStartDate").value;
        const e = document.getElementById("bookingEndDate").value;
        const dur = document.getElementById("bookingDuration");
        if (s && e && e >= s) {
            const diff = Math.round((new Date(e) - new Date(s)) / 86400000) + 1;
            dur.textContent = `${diff} day${diff !== 1 ? "s" : ""}`;
            dur.style.color = "#2d6a4f";
        } else if (s && e && e < s) {
            dur.textContent = "End date must be after start date.";
            dur.style.color = "#c0392b";
        } else {
            dur.textContent = "Select dates";
            dur.style.color = "#2d6a4f";
        }
    }

    // Remove old listeners by replacing nodes
    const newStart = startEl.cloneNode(true);
    const newEnd   = endEl.cloneNode(true);
    startEl.parentNode.replaceChild(newStart, startEl);
    endEl.parentNode.replaceChild(newEnd, endEl);
    newStart.min = today;
    newEnd.min   = today;

    newStart.addEventListener("change", () => {
        newEnd.min = newStart.value || today;
        recalcDuration();
    });
    newEnd.addEventListener("change", recalcDuration);

    // Show modal
    const modal = document.getElementById("bookingModal");
    modal.style.display = "flex";

    // Cancel button
    document.getElementById("cancelBookingBtn").onclick = () => {
        modal.style.display = "none";
        _bookingWorker = null;
    };

    // Submit button
    document.getElementById("submitBookingBtn").onclick = async () => {
        const workType = document.getElementById("bookingWorkType").value;
        const startDate = document.getElementById("bookingStartDate").value;
        const endDate   = document.getElementById("bookingEndDate").value;

        if (!workType)  { notify("Please select a work type.", "error"); return; }
        if (!startDate) { notify("Please select a start date.", "error"); return; }
        if (!endDate)   { notify("Please select an end date.", "error"); return; }
        if (endDate < startDate) { notify("End date must be on or after start date.", "error"); return; }

        const w = _bookingWorker;
        try {
            document.getElementById("submitBookingBtn").disabled = true;

            // Create booking document
            await addDoc(collection(db, "bookings"), {
                farmerMobile: currentUser.firebaseUID,
                farmerName:   currentUser.fullName,
                farmerPhone:  currentUser.mobile,
                workerMobile: w.firebaseUID,
                workerName:   w.fullName,
                workType,
                startDate,
                endDate,
                status:   "pending",
                rating:   0,
                createdAt: serverTimestamp()
            });

            // Add worker to farmer's booked list
            const farmerRef = doc(db, "users", currentUser.firebaseUID);
            const fs = await getDoc(farmerRef);
            const curBook = fs.data()?.booked || [];
            if (!curBook.includes(w.firebaseUID)) {
                await updateDoc(farmerRef, { booked: [...curBook, w.firebaseUID] });
            }

            // Mark worker as pending and unavailable
            await updateDoc(doc(db, "users", w.firebaseUID), {
                pendingBookingFrom: currentUser.firebaseUID,
                available: false
            });

            modal.style.display = "none";
            _bookingWorker = null;
            notify(`Booking request sent to ${w.fullName}! ✅`, "success");
            loadWorkers();
        } catch (err) {
            console.error("Booking error:", err);
            notify("Failed to send booking request. Please try again.", "error");
            document.getElementById("submitBookingBtn").disabled = false;
        }
    };
}

// ──────────────────────────────────────────────────────
//  HELPER: Format location from object or string
// ──────────────────────────────────────────────────────
function formatLocation(location) {
    if (!location) return "N/A";
    if (typeof location === 'object') {
        const { village, city, state } = location;
        return [village, city, state].filter(Boolean).join(", ");
    }
    return location;
}

// ──────────────────────────────────────────────────────
//  NOTIFICATION PANEL — stored in farmer's user doc
// ──────────────────────────────────────────────────────
async function loadStoredNotifications() {
    const farmerRef  = doc(db, "users", currentUser.firebaseUID);
    const farmerSnap = await getDoc(farmerRef);
    const notifs     = (farmerSnap.data()?.notifications || [])
        .slice()
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

    const unread = notifs.filter(n => !n.read).length;
    updateNotifBell(unread);
    renderNotifPanel(notifs, farmerRef);
}

function updateNotifBell(unread) {
    const btn = document.querySelector(".notif-btn");
    if (!btn) return;
    if (unread > 0) {
        btn.innerHTML = `🔔<span class="notif-dot">${unread}</span>`;
        btn.title     = `${unread} unread notification(s)`;
    } else {
        btn.innerHTML = `🔔`;
        btn.title     = "Notifications";
    }
}

function renderNotifPanel(notifs, farmerRef) {
    const panel = document.getElementById("notifPanel");
    if (!panel) return;
    if (!notifs.length) {
        panel.querySelector(".notif-panel-list").innerHTML =
            `<div style="text-align:center;padding:24px;color:#bbb;font-size:14px;">No notifications yet.</div>`;
        return;
    }
    panel.querySelector(".notif-panel-list").innerHTML = notifs.map(n => {
        const icon  = n.type === "accepted" ? "✅" : "❌";
        const color = n.type === "accepted" ? "#2d6a4f" : "#e74a3b";
        const bg    = n.read ? "#fafafa" : (n.type === "accepted" ? "#f0faf4" : "#fff5f5");
        const date  = n.createdAt
            ? new Date(n.createdAt).toLocaleString("en-IN", {day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"})
            : "";
        return `<div class="notif-panel-item" style="background:${bg};" data-id="${n.id}">
            <span class="notif-item-icon" style="color:${color}">${icon}</span>
            <div class="notif-item-body">
                <div class="notif-item-msg">${n.message}</div>
                <div class="notif-item-date">${date}</div>
            </div>
            ${!n.read ? `<span class="notif-unread-dot"></span>` : ""}
        </div>`;
    }).join("");
}

window.toggleNotifPanel = async function() {
    const panel = document.getElementById("notifPanel");
    if (!panel) return;
    const isOpen = panel.style.display === "block";
    panel.style.display = isOpen ? "none" : "block";
    if (!isOpen) {
        // Mark all as read
        const farmerRef  = doc(db, "users", currentUser.firebaseUID);
        const farmerSnap = await getDoc(farmerRef);
        const notifs     = farmerSnap.data()?.notifications || [];
        if (notifs.some(n => !n.read)) {
            const marked = notifs.map(n => ({ ...n, read: true }));
            await updateDoc(farmerRef, { notifications: marked });
            updateNotifBell(0);
            renderNotifPanel(marked, farmerRef);
        }
    }
};

// Close panel when clicking outside
document.addEventListener("click", (e) => {
    const panel = document.getElementById("notifPanel");
    const bell  = document.querySelector(".notif-btn");
    if (panel && bell && !panel.contains(e.target) && !bell.contains(e.target)) {
        panel.style.display = "none";
    }
});

// ──────────────────────────────────────────────────────
//  REAL-TIME NOTIFICATION LISTENER (booking status changes)
// ──────────────────────────────────────────────────────

// Listen to farmer's own document for changes (booked array updates)
function listenToFarmerDocument() {
    if (farmerDocUnsub) farmerDocUnsub();
    const farmerDocRef = doc(db, "users", currentUser.firebaseUID);
    let isInitialSnapshot = true;
    farmerDocUnsub = onSnapshot(farmerDocRef, (snap) => {
        if (snap.exists()) {
            // Only refresh worker list on actual changes, not initial snapshot
            // (initial load is already done by loadWorkers() at page load)
            if (!isInitialSnapshot && (activeMenu === "Booked" || activeMenu === "Available")) {
                loadWorkers();
            }
        }
        isInitialSnapshot = false;
    });
}

// Real-time listener for worker updates (so farmer sees fresh data when workers update profiles)
function listenForWorkerUpdates() {
    if (workersUnsub) workersUnsub();
    const q = query(
        collection(db, "users"),
        where("role", "in", ["WORKER", "worker", "Worker"])
    );
    let isInitialSnapshot = true;
    workersUnsub = onSnapshot(q, (snap) => {
        // Update allWorkers array with latest data - deduplicate by firebaseUID
        const seenUIDs = new Set();
        allWorkers = [];
        snap.docs.forEach(d => {
            const worker = d.data();
            // Deduplicate by firebaseUID to prevent same worker appearing twice
            if (worker.firebaseUID && !seenUIDs.has(worker.firebaseUID)) {
                seenUIDs.add(worker.firebaseUID);
                allWorkers.push(worker);
            }
        });
        
        // Only refresh display on actual changes, not initial snapshot
        // (initial load is already done by loadWorkers() at page load)
        if (!isInitialSnapshot && activeMenu) {
            applyMenuFilter();
        }
        isInitialSnapshot = false;
    });
}

function listenForBookingUpdates() {
    if (notifUnsub) notifUnsub();
    const q = query(
        collection(db, "bookings"),
        where("farmerMobile", "==", currentUser.firebaseUID)
    );
    let isInitialSnapshot = true;
    notifUnsub = onSnapshot(q, (snap) => {
        let pendingCount = 0;
        
        // Show notifications only for actual changes, not initial snapshot
        if (!isInitialSnapshot) {
            snap.docChanges().forEach(change => {
                if (change.type === "modified") {
                    const b = change.doc.data();
                    if (b.status === "accepted") {
                        showNotifBanner(`✅ ${b.workerName || "Worker"} accepted your booking request!`, "success");
                    }
                    if (b.status === "ongoing") {
                        showNotifBanner(`🔄 Work with ${b.workerName || "Worker"} has started — Ongoing!`, "info");
                    }
                    if (b.status === "completed") {
                        showNotifBanner(`🎉 Booking with ${b.workerName || "Worker"} is Completed! Go to History to rate.`, "success");
                    }
                    if (b.status === "declined") {
                        showNotifBanner(`❌ ${b.workerName || "Worker"} declined your booking request.`, "error");
                        // Refresh worker list when someone declines so they appear in Available
                        loadWorkers();
                    }
                }
            });
        }
        
        snap.forEach(d => { if (d.data().status === "pending") pendingCount++; });
        // Reload stored notifications to update bell badge
        loadStoredNotifications();
        
        // Refresh worker cards only if not initial snapshot
        if (!isInitialSnapshot && (activeMenu === "Booked" || activeMenu === "Available")) {
            loadWorkers();
        }
        
        isInitialSnapshot = false;
    });
}

function showNotifBanner(msg, type) {
    const banner = document.getElementById("notifBanner");
    if (!banner) return;
    banner.textContent = msg;
    banner.className = "notif-banner show " + type;
    setTimeout(() => { banner.className = "notif-banner"; }, 5000);
}

// Function to refresh current view when profile data changes
function refreshWorkerDisplay() {
    if (activeMenu && allWorkers.length > 0) {
        applyMenuFilter();
    }
}

// ──────────────────── LOCATION FILTER INITIALIZATION ────────────────────
function initializeLocationFilters() {
    const stateSelect = document.getElementById('filterState');
    if (!stateSelect) return;
    
    // This will be populated after locationData is loaded
    // (locationData is defined later in farmer.js)
}

function populateLocationFilters() {
    const stateSelect = document.getElementById('filterState');
    if (!stateSelect || typeof locationData === 'undefined') return;
    
    stateSelect.innerHTML = '<option value="">All States</option>';
    Object.keys(locationData).sort().forEach(state => {
        const option = document.createElement('option');
        option.value = state;
        option.textContent = state;
        stateSelect.appendChild(option);
    });
}

window.filterLocationCities = function() {
    const state = document.getElementById('filterState').value;
    const citySelect = document.getElementById('filterCity');
    const villageSelect = document.getElementById('filterVillage');
    
    citySelect.innerHTML = '<option value="">All Cities</option>';
    villageSelect.innerHTML = '<option value="">All Villages</option>';
    villageSelect.disabled = true;
    locationFilters.city = "";
    locationFilters.village = "";
    
    if (state && locationData[state]) {
        locationFilters.state = state;
        citySelect.disabled = false;
        Object.keys(locationData[state]).sort().forEach(city => {
            const option = document.createElement('option');
            option.value = city;
            option.textContent = city;
            citySelect.appendChild(option);
        });
    } else {
        locationFilters.state = "";
        citySelect.disabled = true;
    }
    applyLocationFilter();
};

window.filterLocationVillages = function() {
    const state = document.getElementById('filterState').value;
    const city = document.getElementById('filterCity').value;
    const villageSelect = document.getElementById('filterVillage');
    
    villageSelect.innerHTML = '<option value="">All Villages</option>';
    
    if (state && city && locationData[state] && locationData[state][city]) {
        locationFilters.city = city;
        villageSelect.disabled = false;
        locationData[state][city].forEach(village => {
            const option = document.createElement('option');
            option.value = village;
            option.textContent = village;
            villageSelect.appendChild(option);
        });
    } else {
        locationFilters.city = "";
        villageSelect.disabled = true;
    }
    applyLocationFilter();
};

window.applyLocationFilter = async function() {
    const villageSelect = document.getElementById('filterVillage');
    if (villageSelect) {
        locationFilters.village = villageSelect.value;
    }
    await applyMenuFilter();
};

// ──────────────────── SKELETON LOADER ────────────────────
function showSkeletonCards(count = 6) {
    const skeletonHTML = Array.from({length: count}, () => `
        <div class="skeleton-card">
            <div class="skel skel-strip"></div>
            <div class="skel-top">
                <div class="skel skel-avatar"></div>
                <div class="skel-meta">
                    <div class="skel skel-line" style="width:70%;"></div>
                    <div class="skel skel-line short"></div>
                </div>
            </div>
            <div class="skel-pill-row">
                <div class="skel skel-pill"></div>
                <div class="skel skel-pill wide"></div>
                <div class="skel skel-pill"></div>
            </div>
            <div class="skel skel-line"></div>
            <div class="skel-btn-row">
                <div class="skel skel-btn"></div>
                <div class="skel skel-btn"></div>
                <div class="skel skel-btn"></div>
            </div>
        </div>`).join("");
    workerList.innerHTML = `<div style="display:contents;">${skeletonHTML}</div>`;
}

// ──────────────────── LOAD WORKERS ────────────────────
async function loadWorkers() {
    showSkeletonCards(6);
    const q = query(collection(db, "users"), where("role", "in", ["WORKER","worker","Worker"]));
    const snap = await getDocs(q);
    allWorkers = [];
    const seenUIDs = new Set();
    snap.forEach(d => {
        const worker = d.data();
        // Deduplicate by firebaseUID to prevent same worker appearing twice
        if (worker.firebaseUID && !seenUIDs.has(worker.firebaseUID)) {
            seenUIDs.add(worker.firebaseUID);
            allWorkers.push(worker);
        }
    });
    await applyMenuFilter();
}

// ──────────────────── RENDER WORKERS ────────────────────
async function renderWorkers(workers) {
    workerList.innerHTML = "";
    if (!workers.length) {
        workerList.innerHTML = `<div class="empty-state"><span class="empty-icon">🌾</span><p>No workers found in this category</p><small>Try adjusting your filters or check back later</small></div>`;
        return;
    }
    const farmerRef  = doc(db, "users", currentUser.firebaseUID);
    const farmerSnap = await getDoc(farmerRef);
    const { selected = [], booked = [], favorites = [] } = farmerSnap.data() || {};

    // Fetch booking statuses for all workers (active statuses only)
    const bookingStatusMap = {};
    const bookingDocMap   = {}; // keeps ref + data for each active booking
    const bq = query(collection(db, "bookings"),
        where("farmerMobile", "==", currentUser.firebaseUID),
        where("status", "in", ["pending", "accepted", "ongoing"])
    );
    const bs = await getDocs(bq);
    const todayStr     = new Date().toISOString().split("T")[0];
    const autoPromises = [];
    bs.forEach(d => {
        const b = d.data();
        let effectiveStatus = b.status;
        // Auto-promote accepted → ongoing when start date is reached
        if (b.status === "accepted" && b.startDate && b.startDate <= todayStr) {
            effectiveStatus = "ongoing";
            autoPromises.push(updateDoc(d.ref, { status: "ongoing" }));
        }
        bookingStatusMap[b.workerMobile] = effectiveStatus;
        bookingDocMap[b.workerMobile]    = { ref: d.ref, data: b };
    });
    // Fire auto-promotions in background without blocking render
    if (autoPromises.length) Promise.all(autoPromises).catch(console.error);

    workers.forEach((worker, idx) => {
        const isSel   = selected.includes(worker.firebaseUID);
        const isFav   = favorites.includes(worker.firebaseUID);
        const isAvail = worker.available !== false;
        const bookStatus = bookingStatusMap[worker.firebaseUID] || null;
        // Consider worker as "booked" if they're in booked array OR have an active booking status
        const isBook  = booked.includes(worker.firebaseUID) || (bookStatus !== null);

        const strip = isBook ? "booked" : isSel ? "selected" : "";
        const rating = worker.avgRating || worker.rating || null;
        const ratingVal = rating ? parseFloat(rating).toFixed(1) : null;
        const starsHtml = ratingVal
            ? `<span class="stars">${"★".repeat(Math.round(ratingVal))}${"☆".repeat(5 - Math.round(ratingVal))}</span><span class="rating-val">${ratingVal}</span>`
            : `<span style="font-size:12px;color:#bbb">No rating yet</span>`;

        const availBadge = isAvail
            ? `<span class="avail-badge avail-yes">● Available</span>`
            : `<span class="avail-badge avail-no">● Not Available</span>`;

        const skills = worker.skills || [];
        const skillsHtml = skills.length
            ? skills.slice(0,3).map(s => `<span class="wpill skill-wpill">${s}</span>`).join("") +
              (skills.length > 3 ? `<span class="wpill">+${skills.length-3}</span>` : "")
            : "";

        // Booking status badge
        let bookStatusBadge = "";
        if (bookStatus === "pending")  bookStatusBadge = `<span class="book-status-badge bsb-pending">⏳ Awaiting Response</span>`;
        if (bookStatus === "accepted") bookStatusBadge = `<span class="book-status-badge bsb-accepted">✅ Accepted · Not started</span>`;
        if (bookStatus === "ongoing")  bookStatusBadge = `<span class="book-status-badge bsb-ongoing">🔄 Ongoing</span>`;

        // Action buttons — change based on status flow
        // Pending → Accepted → Ongoing → Completed  |  Rate only unlocks after Completed
        let actionBtns = "";
        if (isBook) {
            if (bookStatus === "ongoing") {
                actionBtns = `<button class="wbtn wbtn-finish" style="background:linear-gradient(135deg,#2d6a4f,#52b788);color:#fff;border:none;">✔ Mark Finished</button>
                              <button class="wbtn wbtn-cancel-accepted" style="background:#fff0f0;color:#e74a3b;border-color:#f5c6c6;">✕ Cancel</button>`;
            } else if (bookStatus === "accepted") {
                actionBtns = `<button class="wbtn wbtn-start" style="background:linear-gradient(135deg,#1a3c2e,#2d6a4f);color:#fff;border:none;">▶ Start Work</button>
                              <button class="wbtn wbtn-cancel-accepted" style="background:#fff0f0;color:#e74a3b;border-color:#f5c6c6;">✕ Cancel</button>`;
            } else if (bookStatus === "pending") {
                actionBtns = `<button class="wbtn" disabled style="opacity:0.5;cursor:not-allowed;">⏳ Awaiting...</button>
                              <button class="wbtn wbtn-cancel-book" style="background:#fff0f0;color:#e74a3b;border-color:#f5c6c6;">✕ Cancel</button>`;
            } else {
                // legacy fallback
                actionBtns = `<button class="wbtn wbtn-finish">✔ Mark Finished</button>`;
            }
        } else {
            actionBtns = `
                <button class="wbtn wbtn-fav ${isFav ? "is-fav" : ""}">${isFav ? "❤ Saved" : "🤍 Save"}</button>
                <button class="wbtn wbtn-book" ${!isAvail ? "disabled title='Worker not available'" : ""}>📋 Book</button>
            `;
        }

        const card = document.createElement("div");
        card.className = "wcard";
        card.style.animationDelay = (idx * 0.05) + "s";
        // Avatar: show photo if worker has uploaded one, otherwise show initial
        const avatarHtml = worker.photoURL
            ? `<div class="wcard-avatar" style="padding:0;overflow:hidden;"><img src="${worker.photoURL}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;" alt="${worker.fullName||'W'}"></div>`
            : `<div class="wcard-avatar">${worker.fullName ? worker.fullName.charAt(0).toUpperCase() : "W"}</div>`;
        card.innerHTML = `
        <div class="wcard-strip ${strip}"></div>
        <div class="wcard-body">
            <div class="wcard-top">
                ${avatarHtml}
                <div class="wcard-meta">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <div class="wcard-name">${worker.fullName || "Unknown"}</div>
                        ${availBadge}
                    </div>
                    <div class="wcard-uid">UID: ${worker.uid || "N/A"}</div>
                    ${bookStatusBadge}
                </div>
                <button class="wcard-select ${isSel ? "is-selected" : ""}" data-uid="${worker.firebaseUID}">
                    ${isSel ? "✔ Selected" : "Select"}
                </button>
            </div>
            <div class="wcard-pills">
                <span class="wpill">📞 ${worker.mobile || "N/A"}</span>
                <span class="wpill">📍 ${formatLocation(worker.location)}</span>
                <span class="wpill">👤 ${worker.gender || "N/A"}</span>
                <span class="wpill">🎂 ${worker.age || "N/A"} yrs</span>
            </div>
            ${skillsHtml ? `<div class="wcard-pills">${skillsHtml}</div>` : ""}
            <div class="wcard-rating">
                ${starsHtml}
                <span class="completed-ct">${worker.completed || 0} jobs done</span>
            </div>
        </div>
        <div class="wcard-actions">
            ${actionBtns}
            <button class="wbtn wbtn-view">👁 View</button>
        </div>`;

        const farmerRef2 = doc(db, "users", currentUser.firebaseUID);

        card.querySelector(".wcard-select").addEventListener("click", async () => {
            const s = await getDoc(farmerRef2);
            const cur = s.data()?.selected || [];
            const updated = cur.includes(worker.firebaseUID)
                ? cur.filter(m => m !== worker.firebaseUID)
                : [...cur, worker.firebaseUID];
            await updateDoc(farmerRef2, { selected: updated });
            notify(updated.includes(worker.firebaseUID)
                ? `${worker.fullName} selected ✔`
                : `${worker.fullName} unselected`, "info");
            loadWorkers();
        });

        card.querySelector(".wbtn-fav")?.addEventListener("click", async () => {
            const s = await getDoc(farmerRef2);
            const cur = s.data()?.favorites || [];
            const updated = cur.includes(worker.firebaseUID)
                ? cur.filter(m => m !== worker.firebaseUID)
                : [...cur, worker.firebaseUID];
            await updateDoc(farmerRef2, { favorites: updated });
            notify(updated.includes(worker.firebaseUID) ? "Added to favourites ❤" : "Removed from favourites", "info");
            loadWorkers();
        });

        card.querySelector(".wbtn-book")?.addEventListener("click", async () => {
            if (!isAvail) { notify("This worker is not available right now.", "error"); return; }
            const s = await getDoc(farmerRef2);
            const curSel  = s.data()?.selected || [];
            if (!curSel.includes(worker.firebaseUID)) {
                notify("Select this worker first before booking!", "error"); return;
            }
            // Open booking modal instead of immediately creating booking
            openBookingModal(worker);
        });

        card.querySelector(".wbtn-cancel-book")?.addEventListener("click", async () => {
            if (!confirm(`Cancel booking request to ${worker.fullName}?`)) return;
            // Find pending booking and mark cancelled
            const bq = query(collection(db, "bookings"),
                where("farmerMobile","==",currentUser.firebaseUID),
                where("workerMobile","==",worker.firebaseUID),
                where("status","==","pending"));
            const bs = await getDocs(bq);
            bs.forEach(async bd => updateDoc(bd.ref, { status: "cancelled" }));
            // Remove from farmer booked
            const s = await getDoc(farmerRef2);
            const curBook = s.data()?.booked || [];
            await updateDoc(farmerRef2, { booked: curBook.filter(m => m !== worker.firebaseUID) });
            // Clear worker pending and restore availability
            await updateDoc(doc(db, "users", worker.firebaseUID), { 
                pendingBookingFrom: null,
                available: true
            });
            notify(`Booking request cancelled.`, "info");
            loadWorkers();
        });

        card.querySelector(".wbtn-cancel-accepted")?.addEventListener("click", async () => {
            if (!confirm(`Cancel this booking with ${worker.fullName}?`)) return;
            // Find accepted/ongoing booking and mark cancelled
            const bq = query(collection(db, "bookings"),
                where("farmerMobile","==",currentUser.firebaseUID),
                where("workerMobile","==",worker.firebaseUID),
                where("status","in",["accepted","ongoing"]));
            const bs = await getDocs(bq);
            bs.forEach(async bd => updateDoc(bd.ref, { status: "cancelled" }));
            // Remove from farmer booked
            const s = await getDoc(farmerRef2);
            const curBook = s.data()?.booked || [];
            await updateDoc(farmerRef2, { booked: curBook.filter(m => m !== worker.firebaseUID) });
            // Clear worker's current booking and restore availability
            await updateDoc(doc(db, "users", worker.firebaseUID), { 
                currentBookedBy: null,
                pendingBookingFrom: null,
                available: true
            });
            notify(`Booking cancelled. Worker is now available.`, "info");
            loadWorkers();
        });

        // Note: Declined workers now appear in available list, no need for rebook button

        card.querySelector(".wbtn-start")?.addEventListener("click", async () => {
            if (!confirm(`Mark work with ${worker.fullName} as Started (Ongoing)?`)) return;
            const bqSt = query(collection(db, "bookings"),
                where("farmerMobile","==",currentUser.firebaseUID),
                where("workerMobile","==",worker.firebaseUID),
                where("status","==","accepted"));
            const bsSt = await getDocs(bqSt);
            bsSt.forEach(async bd => updateDoc(bd.ref, { status: "ongoing", startedAt: new Date().toISOString() }));
            notify(`Work with ${worker.fullName} is now Ongoing! 🔄`, "success");
            loadWorkers();
        });

        card.querySelector(".wbtn-finish")?.addEventListener("click", async () => {
            if (!confirm(`Mark work with ${worker.fullName} as finished?`)) return;

            // 1. Remove from farmer's booked list
            const s = await getDoc(farmerRef2);
            const curBook = s.data()?.booked || [];
            await updateDoc(farmerRef2, { booked: curBook.filter(m => m !== worker.firebaseUID) });

            // 2. Mark all active bookings as completed & capture the booking doc ID
            const bq = query(collection(db, "bookings"),
                where("farmerMobile","==",currentUser.firebaseUID),
                where("workerMobile","==",worker.firebaseUID),
                where("status","in",["accepted","ongoing"]));
            const bs = await getDocs(bq);
            let completedBookingId = null;
            let latestMillis = 0;
            const completionPromises = [];
            bs.forEach(bd => {
                completionPromises.push(updateDoc(bd.ref, { status: "completed", completedAt: new Date().toISOString() }));
                // Track the most recent booking to pass to the rating modal
                const t = bd.data().createdAt?.toMillis?.() || 0;
                if (t >= latestMillis) { latestMillis = t; completedBookingId = bd.id; }
            });
            await Promise.all(completionPromises);

            // 3. Update worker's completed count + free them up
            const completedBq = query(collection(db, "bookings"),
                where("workerMobile","==",worker.firebaseUID),
                where("status","==","completed"));
            const completedBs = await getDocs(completedBq);
            await updateDoc(doc(db, "users", worker.firebaseUID), {
                currentBookedBy: null,
                pendingBookingFrom: null,
                available: true,
                completed: completedBs.size
            });

            // 4. Refresh worker list in the background
            loadWorkers();

            // 5. Auto-open rating modal immediately
            notify(`Work with ${worker.fullName} marked as finished! ⭐ Please rate them below.`, "success");
            showRatingModal(worker, completedBookingId);
        });


        card.querySelector(".wbtn-rate")?.addEventListener("click", () => {
            showRatingModal(worker);
        });

        card.querySelector(".wbtn-view").addEventListener("click", async () => {
            await showWorkerModal(worker);
        });

        workerList.appendChild(card);
    });
}

// ──────────────────── RATING MODAL ────────────────────
function showRatingModal(worker, specificBookingId = null) {
    let selectedRating = 0;
    const modal = document.getElementById("ratingModal");
    document.getElementById("ratingWorkerName").textContent = worker.fullName || "Worker";
    document.getElementById("ratingWorkerUID").textContent  = "UID: " + (worker.uid || "N/A");
    const starsEl = document.getElementById("ratingStar");
    starsEl.innerHTML = [1,2,3,4,5].map(n =>
        `<span class="rstar" data-val="${n}">☆</span>`
    ).join("");
    starsEl.querySelectorAll(".rstar").forEach(s => {
        s.addEventListener("click", () => {
            selectedRating = parseInt(s.dataset.val);
            starsEl.querySelectorAll(".rstar").forEach((st, i) => {
                st.textContent = i < selectedRating ? "★" : "☆";
                st.style.color = i < selectedRating ? "#d4a017" : "#ccc";
            });
        });
        s.addEventListener("mouseenter", () => {
            const v = parseInt(s.dataset.val);
            starsEl.querySelectorAll(".rstar").forEach((st, i) => {
                st.style.color = i < v ? "#d4a017" : "#ccc";
            });
        });
        s.addEventListener("mouseleave", () => {
            starsEl.querySelectorAll(".rstar").forEach((st, i) => {
                st.style.color = i < selectedRating ? "#d4a017" : "#ccc";
            });
        });
    });

    const submitBtn = document.getElementById("submitRatingBtn");
    const cancelBtn = document.getElementById("cancelRatingBtn");

    // Reset button state each time modal opens
    submitBtn.disabled = false;
    submitBtn.textContent = "Submit Rating";

    submitBtn.onclick = async () => {
        if (!selectedRating) { notify("Please select a rating", "error"); return; }

        // Disable button immediately to prevent double-submit
        submitBtn.disabled = true;
        submitBtn.textContent = "Saving…";

        try {
            let latestDoc = null;
            if (specificBookingId) {
                latestDoc = await getDoc(doc(db, "bookings", specificBookingId));
                if (!latestDoc.exists()) {
                    notify("Booking not found", "error");
                    submitBtn.disabled = false;
                    submitBtn.textContent = "Submit Rating";
                    return;
                }
            } else {
                const bq = query(collection(db, "bookings"),
                    where("farmerMobile","==",currentUser.firebaseUID),
                    where("workerMobile","==",worker.firebaseUID),
                    where("status","==","completed"));
                const bs = await getDocs(bq);
                if (bs.empty) {
                    notify("No completed booking found for this worker", "error");
                    submitBtn.disabled = false;
                    submitBtn.textContent = "Submit Rating";
                    return;
                }
                bs.forEach(bd => {
                    if (!latestDoc || (bd.data().createdAt?.toMillis?.() || 0) > (latestDoc.data().createdAt?.toMillis?.() || 0)) {
                        latestDoc = bd;
                    }
                });
            }

            await updateDoc(latestDoc.ref, { rating: selectedRating });

            // Recalculate avg rating from all completed bookings, filter rated ones in JS
            // (avoids Firestore composite index requirement for workerMobile+status+rating)
            const allBq = query(collection(db, "bookings"),
                where("workerMobile","==",worker.firebaseUID),
                where("status","==","completed"));
            const allBs = await getDocs(allBq);
            let tot = 0, cnt = 0;
            allBs.forEach(d => {
                const r = d.data().rating;
                if (r && r > 0) { tot += r; cnt++; }
            });
            const avg = cnt > 0 ? parseFloat((tot/cnt).toFixed(1)) : 0;
            await updateDoc(doc(db, "users", worker.firebaseUID), { avgRating: avg, completed: allBs.size });

            notify(`Rated ${worker.fullName} ${selectedRating} ★ — Thank you!`, "success");
            modal.style.display = "none";
            loadWorkers();
        } catch(err) {
            console.error("Rating error:", err);
            notify("Failed to save rating. Please try again.", "error");
            submitBtn.disabled = false;
            submitBtn.textContent = "Submit Rating";
        }
    };

    cancelBtn.onclick = () => { modal.style.display = "none"; };
    modal.style.display = "flex";
}

// ──────────────────── WORKER DETAIL MODAL ────────────────────
// Show worker modal with fresh data fetched from Firestore
async function showWorkerModal(w) {
    const modal = document.getElementById("workerModal");
    
    // Fetch fresh data from Firestore to ensure we show latest profile
    try {
        const workerRef = doc(db, "users", w.firebaseUID);
        const workerSnap = await getDoc(workerRef);
        if (workerSnap.exists()) {
            w = workerSnap.data();
        }
    } catch (e) {
        console.error("Error fetching worker data:", e);
        // Use cached data if fetch fails
    }
    
    const skills = w.skills || [];
    const skillsHtml = skills.length
        ? skills.map(s => `<span style="display:inline-block;background:#f0faf4;border:1px solid #52b788;color:#2d6a4f;padding:3px 10px;border-radius:100px;font-size:12px;font-weight:600;margin:3px;">${s}</span>`).join("")
        : "<span style='color:#bbb;font-size:13px;'>No skills listed</span>";
    const rating = w.avgRating || w.rating || null;
    const starsStr = rating ? "★".repeat(Math.round(rating)) + "☆".repeat(5 - Math.round(rating)) : "No rating";
    const availText = w.available !== false ? "✅ Available" : "❌ Not Available";
    const locationText = formatLocation(w.location);
    
    document.getElementById("wmodalContent").innerHTML = `
        <div style="display:flex;align-items:center;gap:16px;margin-bottom:20px;">
            ${w.photoURL
                ? `<div style="width:64px;height:64px;border-radius:18px;overflow:hidden;flex-shrink:0;"><img src="${w.photoURL}" style="width:100%;height:100%;object-fit:cover;" alt="${w.fullName||'W'}"></div>`
                : `<div class="wcard-avatar" style="width:64px;height:64px;font-size:28px;border-radius:18px;">${w.fullName ? w.fullName.charAt(0).toUpperCase() : "W"}</div>`
            }
            <div>
                <div style="font-size:20px;font-weight:700;color:#1a1a1a;">${w.fullName || "Unknown"}</div>
                <div style="font-size:13px;color:#888;">UID: ${w.uid || "N/A"}</div>
                <div style="font-size:13px;margin-top:4px;">${availText}</div>
            </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px;">
            <div style="background:#f4f6f4;border-radius:12px;padding:12px;"><div style="font-size:11px;color:#888;font-weight:600;margin-bottom:4px;">MOBILE</div><div style="font-weight:600;">📞 ${w.mobile || "N/A"}</div></div>
            <div style="background:#f4f6f4;border-radius:12px;padding:12px;"><div style="font-size:11px;color:#888;font-weight:600;margin-bottom:4px;">EMAIL</div><div style="font-weight:600;font-size:12px;">✉️ ${w.email || "N/A"}</div></div>
            <div style="background:#f4f6f4;border-radius:12px;padding:12px;"><div style="font-size:11px;color:#888;font-weight:600;margin-bottom:4px;">LOCATION</div><div style="font-weight:600;">📍 ${locationText}</div></div>
            <div style="background:#f4f6f4;border-radius:12px;padding:12px;"><div style="font-size:11px;color:#888;font-weight:600;margin-bottom:4px;">AGE</div><div style="font-weight:600;">🎂 ${w.age || "N/A"} yrs</div></div>
            <div style="background:#f4f6f4;border-radius:12px;padding:12px;"><div style="font-size:11px;color:#888;font-weight:600;margin-bottom:4px;">GENDER</div><div style="font-weight:600;">👤 ${w.gender || "N/A"}</div></div>
            <div style="background:#f4f6f4;border-radius:12px;padding:12px;"><div style="font-size:11px;color:#888;font-weight:600;margin-bottom:4px;">RATING</div><div style="font-weight:600;color:#d4a017;">${starsStr} ${rating ? "("+rating+")" : ""}</div></div>
            <div style="background:#f4f6f4;border-radius:12px;padding:12px;"><div style="font-size:11px;color:#888;font-weight:600;margin-bottom:4px;">JOBS DONE</div><div style="font-weight:600;">✅ ${w.completed || 0}</div></div>
        </div>
        <div style="margin-bottom:16px;"><div style="font-size:11px;color:#888;font-weight:600;margin-bottom:8px;">SKILLS</div>${skillsHtml}</div>
        <button onclick="document.getElementById('workerModal').style.display='none'"
                style="width:100%;padding:12px;background:#f4f6f4;border:none;border-radius:12px;font-family:'DM Sans',sans-serif;font-size:14px;font-weight:600;cursor:pointer;color:#444;">
            Close
        </button>`;
    modal.style.display = "flex";
}

document.getElementById("workerModal").addEventListener("click", (e) => {
    if (e.target === document.getElementById("workerModal"))
        document.getElementById("workerModal").style.display = "none";
});
document.getElementById("ratingModal").addEventListener("click", (e) => {
    if (e.target === document.getElementById("ratingModal"))
        document.getElementById("ratingModal").style.display = "none";
});

// ──────────────────── MENU FILTER ────────────────────
async function applyMenuFilter() {
    const farmerRef  = doc(db, "users", currentUser.firebaseUID);
    const snap       = await getDoc(farmerRef);
    const { selected = [], booked = [], favorites = [] } = snap.data() || {};
    
    // Fetch booking statuses to determine which workers have active bookings
    const bookingStatusMap = {};
    const bq = query(collection(db, "bookings"),
        where("farmerMobile", "==", currentUser.firebaseUID),
        where("status", "in", ["pending", "accepted"])
    );
    const bs = await getDocs(bq);
    bs.forEach(d => {
        const b = d.data();
        bookingStatusMap[b.workerMobile] = b.status;
    });
    
    const sub = document.getElementById("headerSub");
    let filtered;
    switch (activeMenu) {
        case "Available":
            // Show workers who are available AND don't have active booking requests
            filtered = allWorkers.filter(w => 
                w.available !== false && 
                !booked.includes(w.firebaseUID) && 
                !bookingStatusMap[w.firebaseUID]
            );
            sub.textContent = `${filtered.length} available workers`;
            break;
        case "Favourite":
            filtered = allWorkers.filter(w => favorites.includes(w.firebaseUID));
            sub.textContent = `${filtered.length} saved workers`;
            break;
        case "Selected":
            filtered = allWorkers.filter(w => selected.includes(w.firebaseUID));
            sub.textContent = `${filtered.length} workers selected`;
            break;
        case "Booked":
            // Show workers who are in booked array OR have active booking status
            filtered = allWorkers.filter(w => 
                booked.includes(w.firebaseUID) || bookingStatusMap[w.firebaseUID]
            );
            sub.textContent = `${filtered.length} workers currently booked`;
            break;
        case "History":
            showBookingHistory();
            return;
        default:
            filtered = allWorkers;
            sub.textContent = "";
    }
    
    // Apply location filters
    filtered = filtered.filter(w => {
        if (locationFilters.state) {
            const workerState = w.location?.state;
            if (workerState !== locationFilters.state) return false;
        }
        if (locationFilters.city) {
            const workerCity = w.location?.city;
            if (workerCity !== locationFilters.city) return false;
        }
        if (locationFilters.village) {
            const workerVillage = w.location?.village;
            if (workerVillage !== locationFilters.village) return false;
        }
        return true;
    });
    
    renderWorkers(filtered);
}

// ──────────────────── BOOKING HISTORY ────────────────────
async function showBookingHistory() {
    const sub = document.getElementById("headerSub");
    sub.textContent = "Your booking history";
    workerList.innerHTML = `<div class="loading-state"><div class="loader"></div><p>Loading history...</p></div>`;
    try {
        const q = query(collection(db, "bookings"),
            where("farmerMobile", "==", currentUser.firebaseUID));
        const snap = await getDocs(q);
        if (snap.empty) {
            workerList.innerHTML = `<div class="empty-state"><span class="empty-icon">📋</span><p>No bookings yet</p><small>Book your first worker from the Available tab</small></div>`;
            return;
        }
        // Sort newest first in JS — avoids needing a Firestore composite index
        const docs = snap.docs.slice().sort((a, b) => {
            const ta = a.data().createdAt?.toMillis?.() || 0;
            const tb = b.data().createdAt?.toMillis?.() || 0;
            return tb - ta;
        });
        workerList.innerHTML = "";
        docs.forEach(d => {
            const b = d.data();
            const statusClass = b.status === "completed"  ? "status-done"     :
                                b.status === "ongoing"    ? "status-ongoing"  :
                                b.status === "accepted"   ? "status-active"   :
                                b.status === "pending"    ? "status-pending"  :
                                b.status === "cancelled"  ? "status-cancelled":
                                b.status === "declined"   ? "status-declined" : "status-pending";
            const statusText  = b.status === "completed"  ? "✅ Completed"   :
                                b.status === "ongoing"    ? "🔄 Ongoing"     :
                                b.status === "accepted"   ? "🔵 Accepted"    :
                                b.status === "pending"    ? "⏳ Pending"     :
                                b.status === "cancelled"  ? "🚫 Cancelled"   :
                                b.status === "declined"   ? "❌ Declined"    : "⏳ Pending";
            const ratingHtml  = (b.rating && b.rating > 0)
                ? `<div style="color:#d4a017;font-size:13px;margin-top:6px;">${"★".repeat(b.rating)}${"☆".repeat(5-b.rating)} <span style="color:#888;">(${b.rating}/5)</span></div>`
                : (b.status === "completed"
                    ? `<div style="margin-top:8px;"><button class="wbtn wbtn-rate-hist" style="padding:6px 16px;font-size:12px;background:linear-gradient(135deg,#d4a017,#f6c23e);color:#1a1a1a;border:none;cursor:pointer;border-radius:8px;font-weight:700;" data-bid="${d.id}" data-wuid="${b.workerMobile}" data-wname="${b.workerName||'Worker'}">⭐ Rate Worker</button></div>`
                    : `<div style="color:#bbb;font-size:12px;margin-top:6px;">Not rated yet</div>`);
            const date = b.createdAt && b.createdAt.toDate
                ? b.createdAt.toDate().toLocaleDateString("en-IN", {day:"2-digit",month:"short",year:"numeric"})
                : "—";
            const card = document.createElement("div");
            card.className = "wcard";
            // Work type and date info
            const workTypeHTML = b.workType
                ? `<span class="wpill">🔧 ${b.workType}</span>` : "";
            const dateRangeHTML = (b.startDate && b.endDate)
                ? `<span class="wpill">📅 ${b.startDate} → ${b.endDate}</span>` : `<span class="wpill">📅 ${date}</span>`;
            card.innerHTML = `
            <div class="wcard-strip ${b.status === "completed" ? "" : b.status === "ongoing" ? "selected" : b.status === "accepted" ? "selected" : b.status === "pending" ? "booked" : ""}"></div>
            <div class="wcard-body">
                <div class="wcard-top">
                    <div class="wcard-avatar">${(b.workerName||"W").charAt(0)}</div>
                    <div class="wcard-meta">
                        <div class="wcard-name">${b.workerName || "Worker"}</div>
                        <div class="wcard-uid">Phone: ${b.workerMobile || "—"}</div>
                    </div>
                    <span class="hist-status ${statusClass}">${statusText}</span>
                </div>
                <div class="wcard-pills">
                    ${workTypeHTML}
                    ${dateRangeHTML}
                </div>
                ${ratingHtml}
            </div>`;
            workerList.appendChild(card);
        });
        // Delegate ⭐ Rate Worker button clicks from history cards
        workerList.querySelectorAll(".wbtn-rate-hist").forEach(btn => {
            btn.addEventListener("click", () => {
                const wuid  = btn.dataset.wuid;
                const wname = btn.dataset.wname;
                const bid   = btn.dataset.bid;
                const wobj  = allWorkers.find(w => w.firebaseUID === wuid)
                           || { firebaseUID: wuid, fullName: wname };
                showRatingModal(wobj, bid);
            });
        });
    } catch(e) {
        console.error(e);
        workerList.innerHTML = `<div class="empty-state"><span class="empty-icon">⚠️</span><p>Could not load history</p><small>Please refresh the page and try again</small></div>`;
    }
}

// ──────────────────── SEARCH + FILTER BAR ────────────────────
searchBox.addEventListener("input", () => {
    const v = searchBox.value.trim().toLowerCase();
    if (!v) { applyMenuFilter(); return; }
    const filtered = allWorkers.filter(w => {
        const locationText = formatLocation(w.location).toLowerCase();
        return (w.fullName||"").toLowerCase().includes(v) ||
            (w.uid||"").toLowerCase().includes(v) ||
            locationText.includes(v) ||
            (w.skills||[]).some(s => s.toLowerCase().includes(v));
    });
    renderWorkers(filtered);
});

document.getElementById("advFilterBtn").addEventListener("click", () => {
    const bar = document.getElementById("advFilterBar");
    bar.style.display = bar.style.display === "none" ? "flex" : "none";
});

document.getElementById("applyFilterBtn").addEventListener("click", () => {
    const loc   = document.getElementById("filterLocation").value.trim().toLowerCase();
    const minR  = parseFloat(document.getElementById("filterRating").value) || 0;
    const skill = document.getElementById("filterSkill").value.trim().toLowerCase();
    let filtered = [...allWorkers];
    // Use formatLocation() so object-based {state,city,village} is searched correctly
    if (loc)   filtered = filtered.filter(w => formatLocation(w.location).toLowerCase().includes(loc));
    if (minR)  filtered = filtered.filter(w => (w.avgRating || w.rating || 0) >= minR);
    if (skill) filtered = filtered.filter(w => (w.skills||[]).some(s => s.toLowerCase().includes(skill)));
    renderWorkers(filtered);
});

document.getElementById("clearFilterBtn").addEventListener("click", () => {
    document.getElementById("filterLocation").value = "";
    document.getElementById("filterRating").value   = "";
    document.getElementById("filterSkill").value    = "";
    applyMenuFilter();
});

filterTags.forEach(tag => {
    tag.addEventListener("click", async () => {
        filterTags.forEach(t => t.classList.remove("active"));
        tag.classList.add("active");
        activeMenu = tag.dataset.menu;
        await applyMenuFilter();
    });
});

window.goHistory = function() {
    activeMenu = "History";
    filterTags.forEach(t => {
        t.classList.toggle("active", t.dataset.menu === "History");
    });
    showBookingHistory();
    document.getElementById("chipDropdown").style.display = "none";
};

// ──────────────────── FARMER PROFILE ────────────────────
window.openFarmerProfile = async function() {
    try {
        // Fetch latest farmer data
        const farmerRef = doc(db, "users", currentUser.firebaseUID);
        const farmerSnap = await getDoc(farmerRef);
        
        if (farmerSnap.exists()) {
            const farmerData = farmerSnap.data();
            
            // Update profile modal
            document.getElementById("profileAvatar").textContent = (farmerData.fullName || "F").charAt(0).toUpperCase();
            document.getElementById("profileName").textContent = farmerData.fullName || "Farmer";
            document.getElementById("profileUID").textContent = "UID: " + (farmerData.uid || "N/A");
            document.getElementById("profileEmail").textContent = farmerData.email || "—";
            document.getElementById("profilePhone").textContent = farmerData.mobile || "—";
            
            // Format location (handle both object and string formats)
            let locationText = "—";
            if (farmerData.location) {
                if (typeof farmerData.location === 'object') {
                    const { village, city, state } = farmerData.location;
                    locationText = [village, city, state].filter(Boolean).join(", ");
                } else {
                    locationText = farmerData.location;
                }
            }
            document.getElementById("profileLocation").textContent = locationText;
            
            document.getElementById("profileAge").textContent = farmerData.age ? farmerData.age + " years" : "—";
            document.getElementById("profileGender").textContent = farmerData.gender || "—";
            
            // Format created date
            if (farmerData.createdAt) {
                const date = new Date(farmerData.createdAt);
                const formatted = date.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
                document.getElementById("profileCreatedAt").textContent = formatted;
            } else {
                document.getElementById("profileCreatedAt").textContent = "—";
            }
            
            // Load profile photo if exists
            const savedPhoto = localStorage.getItem("farmerProfilePhoto_" + currentUser.firebaseUID);
            const photoEl = document.getElementById("farmerProfilePhoto");
            if (savedPhoto) {
                photoEl.src = savedPhoto;
                photoEl.style.display = "block";
            } else {
                photoEl.style.display = "none";
            }
            
            // Calculate and display stats
            await loadFarmerStats();
            
            // Show modal
            document.getElementById("farmerProfileModal").style.display = "flex";
        }
    } catch(e) {
        console.error("Error loading farmer profile:", e);
        notify("Failed to load profile", "error");
    }
};

async function loadFarmerStats() {
    try {
        // Get booking stats
        const bookingsQuery = query(
            collection(db, "bookings"),
            where("farmerMobile", "==", currentUser.firebaseUID)
        );
        const bookingsSnap = await getDocs(bookingsQuery);
        const totalBookings = bookingsSnap.size;
        
        // Count active bookings
        let activeBookings = 0;
        bookingsSnap.forEach(doc => {
            const status = doc.data().status;
            if (status === "pending" || status === "accepted") {
                activeBookings++;
            }
        });
        
        // Get favorites count
        const farmerRef = doc(db, "users", currentUser.firebaseUID);
        const farmerSnap = await getDoc(farmerRef);
        const favorites = (farmerSnap.data()?.favorites || []).length;
        
        // Update UI
        document.getElementById("profileTotalBookings").textContent = totalBookings;
        document.getElementById("profileActiveBookings").textContent = activeBookings;
        document.getElementById("profileFavorites").textContent = favorites;
        
    } catch(e) {
        console.error("Error loading stats:", e);
        document.getElementById("profileTotalBookings").textContent = "0";
        document.getElementById("profileActiveBookings").textContent = "0";
        document.getElementById("profileFavorites").textContent = "0";
    }
}

window.openFarmerPhotoUpload = function() {
    document.getElementById("farmerPhotoInput").click();
};

// Handle photo upload
document.addEventListener("DOMContentLoaded", () => {
    const photoInput = document.getElementById("farmerPhotoInput");
    if (photoInput) {
        photoInput.addEventListener("change", (e) => {
            const file = e.target.files[0];
            if (!file) return;
            
            // Validate file size (max 2MB)
            if (file.size > 2 * 1024 * 1024) {
                notify("Photo size must be less than 2MB", "error");
                return;
            }
            
            // Validate file type
            if (!file.type.startsWith("image/")) {
                notify("Please select a valid image file", "error");
                return;
            }
            
            const reader = new FileReader();
            reader.onload = (ev) => {
                const photoData = ev.target.result;
                
                // Save to localStorage
                localStorage.setItem("farmerProfilePhoto_" + currentUser.firebaseUID, photoData);
                
                // Update UI in modal
                const photoEl = document.getElementById("farmerProfilePhoto");
                photoEl.src = photoData;
                photoEl.style.display = "block";
                
                // Update navbar avatar
                const navAvatar = document.getElementById("chipAvatar");
                navAvatar.innerHTML = `<img src="${photoData}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">`;
                
                notify("Profile photo updated! 📷", "success");
            };
            reader.readAsDataURL(file);
        });
    }
});

window.openEditFarmerProfileModal = async function() {
    try {
        // Fetch latest farmer data
        const farmerRef = doc(db, "users", currentUser.firebaseUID);
        const farmerSnap = await getDoc(farmerRef);
        
        if (farmerSnap.exists()) {
            const farmerData = farmerSnap.data();
            
            // Populate basic fields
            document.getElementById("editFarmerName").value = farmerData.fullName || "";
            document.getElementById("editFarmerPhone").value = farmerData.mobile || "";
            document.getElementById("editFarmerAge").value = farmerData.age || "";
            
            // Initialize state dropdown
            initializeEditStates();
            
            // Handle location (check if it's an object or string)
            if (farmerData.location) {
                if (typeof farmerData.location === 'object') {
                    // New hierarchical format
                    const { state, city, village } = farmerData.location;
                    
                    if (state) {
                        document.getElementById("editFarmerState").value = state;
                        loadEditCities();
                        
                        if (city) {
                            setTimeout(() => {
                                document.getElementById("editFarmerCity").value = city;
                                loadEditVillages();
                                
                                if (village) {
                                    setTimeout(() => {
                                        document.getElementById("editFarmerVillage").value = village;
                                    }, 50);
                                }
                            }, 50);
                        }
                    }
                } else {
                    // Old string format - clear the dropdowns
                    console.log("Old location format detected:", farmerData.location);
                    // User will need to re-select location in new format
                }
            }
            
            // Show modal
            document.getElementById("editFarmerProfileModal").style.display = "flex";
        }
    } catch(e) {
        console.error("Error loading edit form:", e);
        notify("Failed to load edit form", "error");
    }
};

window.saveFarmerProfile = async function() {
    const name = document.getElementById("editFarmerName").value.trim();
    const phone = document.getElementById("editFarmerPhone").value.trim();
    const state = document.getElementById("editFarmerState").value;
    const city = document.getElementById("editFarmerCity").value;
    const village = document.getElementById("editFarmerVillage").value;
    const age = parseInt(document.getElementById("editFarmerAge").value.trim());
    
    // Validation
    if (!name || name.length < 2) {
        notify("Name must be at least 2 characters", "error");
        return;
    }
    if (!state) {
        notify("Please select your state", "error");
        return;
    }
    if (!city) {
        notify("Please select your city/district", "error");
        return;
    }
    if (!village) {
        notify("Please select your village/town", "error");
        return;
    }
    if (!age || age < 18 || age > 100) {
        notify("Age must be between 18 and 100", "error");
        return;
    }
    if (phone && !/^\d{10}$/.test(phone)) {
        notify("Phone must be a 10-digit number", "error");
        return;
    }
    
    try {
        const updateData = {
            fullName: name,
            location: {
                state: state,
                city: city,
                village: village
            },
            age: age
        };
        
        if (phone) {
            updateData.mobile = phone;
        }
        
        const farmerRef = doc(db, "users", currentUser.firebaseUID);
        await updateDoc(farmerRef, updateData);
        
        // Update local storage
        currentUser.fullName = name;
        currentUser.location = { state, city, village };
        currentUser.age = age;
        if (phone) currentUser.mobile = phone;
        localStorage.setItem("userData", JSON.stringify(currentUser));
        
        // Update UI in navbar
        chipName.textContent = name.split(" ")[0];
        chipAvatar.textContent = name.charAt(0).toUpperCase();
        
        // Close edit modal
        document.getElementById("editFarmerProfileModal").style.display = "none";
        
        notify("Profile updated successfully! ✅", "success");
        
        // Reopen profile modal with updated data
        setTimeout(() => openFarmerProfile(), 300);
        
    } catch(e) {
        console.error("Error updating profile:", e);
        notify("Failed to update profile", "error");
    }
};

window.logout = async function () {
    cleanupListeners(); // Unsubscribe from all listeners before logout
    try { await signOut(auth); } catch(e) { console.error(e); }
    localStorage.removeItem("userData");
    window.location.href = "index.html";
};

window.closeFarmerProfileAndLogout = async function() {
    // Close the profile modal first
    document.getElementById("farmerProfileModal").style.display = "none";
    // Then logout
    await logout();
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
    const stateSelect = document.getElementById('editFarmerState');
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
    const state = document.getElementById('editFarmerState').value;
    const citySelect = document.getElementById('editFarmerCity');
    const villageSelect = document.getElementById('editFarmerVillage');
    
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
    const state = document.getElementById('editFarmerState').value;
    const city = document.getElementById('editFarmerCity').value;
    const villageSelect = document.getElementById('editFarmerVillage');
    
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

loadWorkers();
listenForWorkerUpdates(); // Set up real-time listener for worker profile updates
populateLocationFilters(); // Initialize location filter dropdowns
listenForBookingUpdates();
listenToFarmerDocument();
loadStoredNotifications();
