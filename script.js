// ─── FIREBASE IMPORTS ──────────────────────────────────────────────────────
import { initializeApp, getApps, getApp }
    from "https://www.gstatic.com/firebasejs/12.9.0/firebase-app.js";

import {
    getAuth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    sendEmailVerification,
    sendPasswordResetEmail,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.9.0/firebase-auth.js";

import {
    getFirestore, doc, setDoc, getDoc
} from "https://www.gstatic.com/firebasejs/12.9.0/firebase-firestore.js";

// ─── FIREBASE CONFIG ────────────────────────────────────────────────────────
const firebaseConfig = {
    apiKey:            "AIzaSyChL368303bpVdtoaJMspJjEKohwwxL-30",
    authDomain:        "farmconnect-6fc73.firebaseapp.com",
    projectId:         "farmconnect-6fc73",
    storageBucket:     "farmconnect-6fc73.firebasestorage.app",
    messagingSenderId: "206628069385",
    appId:             "1:206628069385:web:c0ed29732f794b9f1298d8"
};

const app  = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db   = getFirestore(app);
console.log("Firebase Auth + Firestore Initialized ✅");

// ─── HELPERS ────────────────────────────────────────────────────────────────
function notify(msg, type = "info") {
    if (window.showToast) window.showToast(msg, type);
}

function setLoading(btnId, loading, defaultText) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.disabled = loading;
    btn.querySelector(".btn-text").textContent = loading ? "Please wait..." : defaultText;
}

function redirectByRole(role) {
    window.location.href = (role && role.toLowerCase() === "worker")
        ? "worker.html" : "farmer.html";
}

function friendlyError(code) {
    const map = {
        "auth/email-already-in-use":    "This email is already registered. Please sign in.",
        "auth/invalid-email":           "Please enter a valid email address.",
        "auth/weak-password":           "Password must be at least 6 characters.",
        "auth/user-not-found":          "No account found with this email.",
        "auth/wrong-password":          "Incorrect password. Please try again.",
        "auth/too-many-requests":       "Too many attempts. Please wait and try again.",
        "auth/network-request-failed":  "Network error. Check your internet connection.",
        "auth/invalid-credential":      "Invalid email or password. Please check and retry.",
        "auth/user-disabled":           "This account has been disabled. Contact support.",
    };
    return map[code] || "Something went wrong. Please try again.";
}

// ─── SESSION PERSISTENCE ────────────────────────────────────────────────────
// If user is already verified and logged in, skip the login page entirely.
// Guard: only redirect if we're actually on index.html (avoid redirect loops).
onAuthStateChanged(auth, async (user) => {
    const onIndexPage = window.location.pathname.includes("index") ||
                        window.location.pathname === "/" ||
                        window.location.pathname.endsWith("/");
    if (!onIndexPage) return; // Let farmer.js / worker.js handle their own pages

    if (user && user.emailVerified) {
        const stored = localStorage.getItem("userData");
        if (stored) {
            redirectByRole(JSON.parse(stored).role);
            return;
        }
        try {
            let snap = await getDoc(doc(db, "users", user.uid));

            // Firestore profile missing — try to recover from sessionStorage
            if (!snap.exists()) {
                const pending = sessionStorage.getItem("pendingProfile");
                if (pending) {
                    await setDoc(doc(db, "users", user.uid), JSON.parse(pending));
                    sessionStorage.removeItem("pendingProfile");
                    snap = await getDoc(doc(db, "users", user.uid));
                } else {
                    // No pending data — sign out and ask to register again
                    await signOut(auth);
                    return;
                }
            }

            if (snap.exists()) {
                localStorage.setItem("userData", JSON.stringify(snap.data()));
                redirectByRole(snap.data().role);
            }
        } catch(e) { console.error(e); }
    }
});

// ─── REGISTER ───────────────────────────────────────────────────────────────
window.registerUser = async function () {
    const name     = document.getElementById("regName").value.trim();
    const email    = document.getElementById("regEmail").value.trim();
    const password = document.getElementById("regPassword").value;
    const phone    = document.getElementById("regPhone").value.trim();
    const state    = document.getElementById("regState").value;
    const city     = document.getElementById("regCity").value;
    const village  = document.getElementById("regVillage").value;
    const age      = parseInt(document.getElementById("regAge").value);
    const genderEl = document.querySelector('input[name="gender"]:checked');
    const roleEl   = document.querySelector('input[name="role"]:checked');

    // Validation
    if (!name || name.length < 2)  { notify("Enter your full name (min 2 chars)", "error"); return; }
    if (!email)                    { notify("Enter a valid email address", "error"); return; }
    if (!password || password.length < 6) { notify("Password must be at least 6 characters", "error"); return; }
    if (!phone || !/^\d{10}$/.test(phone)) { notify("Enter a valid 10-digit phone number", "error"); return; }
    if (!state)                    { notify("Please select your state", "error"); return; }
    if (!city)                     { notify("Please select your city/district", "error"); return; }
    if (!village)                  { notify("Please select your village/town", "error"); return; }
    if (!age || age < 18 || age > 100) { notify("Age must be between 18 and 100", "error"); return; }
    if (!genderEl)                 { notify("Please select your gender", "error"); return; }
    if (!roleEl)                   { notify("Please select Farmer or Worker", "error"); return; }

    setLoading("registerBtn", true, "Create Account");
    if (window.showLoading) window.showLoading("Creating your account...");

    try {
        // 1. Create Firebase Auth user
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        const user = cred.user;

        // 2. Send email verification
        await sendEmailVerification(user);

        // 3. Build user profile
        const uid = "FC" + Math.floor(100000 + Math.random() * 900000);
        const userData = {
            uid:         uid,
            firebaseUID: user.uid,
            email:       email,
            mobile:      phone,
            fullName:    name,
            location:    {
                state:   state,
                city:    city,
                village: village
            },
            age:         age,
            role:        roleEl.value,
            gender:      genderEl.value,
            available:   true,
            skills:      [],
            avgRating:   0,
            completed:   0,
            createdAt:   new Date().toISOString()
        };

        // 4. Store profile in sessionStorage — NOT Firestore yet.
        //    Firestore write happens only after email is verified.
        sessionStorage.setItem("pendingProfile", JSON.stringify(userData));

        // 5. Show verification screen
        document.getElementById("verifyEmailDisplay").textContent = email;
        ["loginCard","registerCard","forgotCard"].forEach(id =>
            document.getElementById(id).style.display = "none");
        document.getElementById("verifyCard").style.display = "block";
        document.getElementById("authTabs").style.display = "none";
        notify("Verification email sent! Please check your inbox ✅", "success");
        
        // Start checking for email verification status
        startEmailVerificationCheck();

    } catch (err) {
        console.error(err);
        notify(friendlyError(err.code), "error");
    } finally {
        if (window.hideLoading) window.hideLoading();
        setLoading("registerBtn", false, "Create Account");
    }
};

// ─── LOGIN ───────────────────────────────────────────────────────────────────
window.loginUser = async function () {
    const email    = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    if (!email)    { notify("Enter your email address", "error"); return; }
    if (!password) { notify("Enter your password", "error"); return; }

    setLoading("loginBtn", true, "Sign In");
    if (window.showLoading) window.showLoading("Signing you in...");

    try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const user = cred.user;

        // Check email verification
        if (!user.emailVerified) {
            // Do NOT sign out — keep auth.currentUser alive so resend works
            // But reload the auth user to get latest emailVerified status
            await user.reload();
            if (!user.emailVerified) {
                document.getElementById("verifyEmailDisplay").textContent = email;
                ["loginCard","registerCard","forgotCard"].forEach(id =>
                    document.getElementById(id).style.display = "none");
                document.getElementById("verifyCard").style.display = "block";
                document.getElementById("authTabs").style.display = "none";
                notify("Please verify your email first. Check your inbox. 📧", "error");
                
                // Start checking for email verification status
                startEmailVerificationCheck();
                return;
            }
            // Email was just verified — fall through to login success
        }

        // Fetch user data from Firestore
        const snap = await getDoc(doc(db, "users", user.uid));
        if (!snap.exists()) {
            notify("User profile not found. Please contact support.", "error");
            await signOut(auth);
            return;
        }

        const userData = snap.data();
        localStorage.setItem("userData", JSON.stringify(userData));
        notify("Welcome back, " + (userData.fullName || "User") + "! ✅", "success");

        setTimeout(() => redirectByRole(userData.role), 800);

    } catch (err) {
        console.error(err);
        notify(friendlyError(err.code), "error");
    } finally {
        if (window.hideLoading) window.hideLoading();
        setLoading("loginBtn", false, "Sign In");
    }
};

// ─── RESEND VERIFICATION ─────────────────────────────────────────────────────
window.resendVerification = async function () {
    const user = auth.currentUser;
    if (!user) {
        // Session expired — prompt them to sign in again to resend
        notify("Please sign in again to resend the verification email.", "error");
        setTimeout(() => window.showLogin && window.showLogin(), 1500);
        return;
    }
    try {
        await sendEmailVerification(user);
        notify("Verification email resent! Check your inbox 📧", "success");
    } catch (err) {
        if (err.code === "auth/too-many-requests") {
            notify("Too many requests. Please wait a few minutes and try again.", "error");
        } else {
            notify(friendlyError(err.code), "error");
        }
    }
};

// ─── CHECK EMAIL VERIFICATION (while on verify screen) ─────────────────────
let verificationCheckInterval = null;

function startEmailVerificationCheck() {
    // Clear any existing interval before starting a new one
    if (verificationCheckInterval) {
        clearInterval(verificationCheckInterval);
        verificationCheckInterval = null;
    }
    // Check every 2 seconds if email has been verified
    verificationCheckInterval = setInterval(async () => {
        const user = auth.currentUser;
        if (!user) {
            clearInterval(verificationCheckInterval);
            return;
        }
        
        try {
            await user.reload();
            if (user.emailVerified) {
                clearInterval(verificationCheckInterval);
                
                try {
                    // Check if Firestore profile already exists
                    let snap = await getDoc(doc(db, "users", user.uid));

                    if (!snap.exists()) {
                        // First time after verification — write the pending profile
                        const pending = sessionStorage.getItem("pendingProfile");
                        if (pending) {
                            await setDoc(doc(db, "users", user.uid), JSON.parse(pending));
                            sessionStorage.removeItem("pendingProfile");
                            snap = await getDoc(doc(db, "users", user.uid));
                        } else {
                            notify("Profile data missing. Please register again.", "error");
                            await signOut(auth);
                            window.showRegister && window.showRegister();
                            return;
                        }
                    }

                    localStorage.setItem("userData", JSON.stringify(snap.data()));
                    notify("Email verified! ✅ Logging you in...", "success");
                    setTimeout(() => redirectByRole(snap.data().role), 800);
                } catch (e) {
                    console.error("Error saving/fetching user data after verification:", e);
                }
            }
        } catch (err) {
            console.error("Error checking verification status:", err);
        }
    }, 2000); // Check every 2 seconds
}

window.stopEmailVerificationCheck = function () {
    if (verificationCheckInterval) {
        clearInterval(verificationCheckInterval);
        verificationCheckInterval = null;
    }
};

// ─── FORGOT PASSWORD ─────────────────────────────────────────────────────────
window.sendPasswordReset = async function () {
    const email = document.getElementById("forgotEmail").value.trim();
    if (!email) { notify("Enter your registered email address", "error"); return; }

    setLoading("forgotBtn", true, "Send Reset Link");
    if (window.showLoading) window.showLoading("Sending reset link...");

    try {
        await sendPasswordResetEmail(auth, email);
        notify("Password reset email sent! Check your inbox 📧", "success");
        setTimeout(() => window.showLogin && window.showLogin(), 2000);
    } catch (err) {
        notify(friendlyError(err.code), "error");
    } finally {
        if (window.hideLoading) window.hideLoading();
        setLoading("forgotBtn", false, "Send Reset Link");
    }
};
