import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCgAEWPZccrQggTrB1LW5hEi2JanCQJfPk",
  authDomain: "studysync-niet.firebaseapp.com",
  projectId: "studysync-niet",
  storageBucket: "studysync-niet.firebasestorage.app",
  messagingSenderId: "129481565785",
  appId: "1:129481565785:web:1a7298a00d432cef5cb348",
  measurementId: "G-0E3FN00TYP"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
