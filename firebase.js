// Import the functions you need from the SDKs you need
import { initializeApp, getApp,getApps } from "firebase/app";
import { getAuth } from "firebase/auth";




// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyChL368303bpVdtoaJMspJjEKohwwxL-30",
  authDomain: "farmconnect-6fc73.firebaseapp.com",
  projectId: "farmconnect-6fc73",
  storageBucket: "farmconnect-6fc73.firebasestorage.app",
  messagingSenderId: "206628069385",
  appId: "1:206628069385:web:c0ed29732f794b9f1298d8",
  measurementId: "G-Z0F7GJ0SPE"
};

// Initialize Firebase
const app = getApps().length ===0?  initializeApp(firebaseConfig) : getApp();
const auth = getAuth();
auth.useDeviceLanguage();