import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity, Brain, CalendarDays, CheckCircle2, Clock, GraduationCap, HeartPulse,
  LayoutDashboard, LogOut, MessageCircle, Plus, ShieldCheck, Sparkles, UserRound,
  Users, UserCheck, UserX, Lock, Mail, School, BookOpen
} from "lucide-react";
import { auth, db } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "firebase/auth";
import {
  addDoc, collection, deleteDoc, doc, getDoc, onSnapshot, query,
  serverTimestamp, setDoc, updateDoc, where
} from "firebase/firestore";
import "./styles.css";

const ADMIN_EMAIL = "admin@studysync.com";

const todayISO = () => new Date().toISOString().slice(0, 10);

const addDaysISO = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const formatDate = (dateString) =>
  new Date(dateString + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

function getDaysLeft(dateString) {
  const today = new Date(todayISO() + "T00:00:00");
  const due = new Date(dateString + "T00:00:00");
  return Math.ceil((due - today) / 86400000);
}

function getStressLevel(score) {
  if (score <= 30) return "Low";
  if (score <= 60) return "Moderate";
  if (score <= 80) return "High";
  return "Critical";
}

function calculateTaskPressure(tasks) {
  const pressure = tasks
    .filter((task) => task.status !== "Completed")
    .reduce((sum, task) => {
      const left = getDaysLeft(task.dueDate);
      const urgency = left <= 0 ? 20 : left === 1 ? 16 : left <= 3 ? 11 : left <= 7 ? 6 : 2;
      const typeWeight = task.type === "Exam" ? 8 : task.type === "Practical" ? 5 : 3;
      return sum + urgency + Number(task.difficulty) * 2 + typeWeight;
    }, 0);

  return Math.min(100, Math.round(pressure));
}

function calculateStressScore(form, tasks) {
  const pressure = calculateTaskPressure(tasks);
  const score =
    Number(form.selfStress) * 4 +
    Math.max(0, 8 - Number(form.sleepHours)) * 5 +
    Math.max(0, 10 - Number(form.focus)) * 2 +
    pressure * 0.45;

  return Math.min(100, Math.round(score));
}

function makeStudyPlan(tasks) {
  const pending = tasks
    .filter((task) => task.status !== "Completed")
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
    .slice(0, 3);

  if (!pending.length) return ["No urgent academic load today", "Revise one easy topic", "Sleep on time"];

  return pending.map((task, index) =>
    `${index + 1}. ${task.subject}: ${task.title} — ${task.type === "Exam" ? "50 min" : "35 min"} focus`
  );
}

function makeRescuePlan(score, tasks) {
  const urgent = tasks
    .filter((task) => task.status !== "Completed")
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))[0];

  if (score <= 30) return ["Continue your normal routine", "Complete one small task", "Take a short walk"];
  if (score <= 60) return ["Pick one priority task", urgent ? `Start: ${urgent.title}` : "Revise one topic", "Use 25 + 5 focus cycle"];
  if (score <= 80) return ["2-minute breathing reset", urgent ? `Complete first 20% of: ${urgent.title}` : "Write all pending tasks", "Ask peer/mentor support if stuck"];
  return ["Pause for 2 minutes", "Request mentor support", "Avoid handling all tasks together", "Talk to a trusted person if overwhelmed"];
}

function pressureWeek(tasks) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDaysISO(index);
    const dayTasks = tasks.filter((task) => task.dueDate === date && task.status !== "Completed");
    const points = dayTasks.reduce((sum, task) => sum + Number(task.difficulty) * 12 + (task.type === "Exam" ? 20 : 8), 0);
    const level = points > 70 ? "High" : points > 30 ? "Medium" : "Low";
    return { date, tasks: dayTasks, points: Math.min(100, points), level };
  });
}

const buddies = [
  { id: "B1", name: "Aarav Sharma", subject: "Mathematics", strength: "Calculus + PYQ practice", slot: "5:00 PM - 6:00 PM" },
  { id: "B2", name: "Neha Singh", subject: "Physics", strength: "Numericals + derivations", slot: "4:00 PM - 5:00 PM" },
  { id: "B3", name: "Kabir Verma", subject: "C Programming", strength: "Arrays + functions", slot: "7:30 PM - 8:30 PM" }
];

function StatCard({ icon: Icon, title, value, hint, danger }) {
  return (
    <div className={`stat-card ${danger ? "danger" : ""}`}>
      <div className="stat-icon"><Icon size={22} /></div>
      <div>
        <p>{title}</p>
        <h3>{value}</h3>
        <span>{hint}</span>
      </div>
    </div>
  );
}

function SectionTitle({ icon: Icon, title, subtitle }) {
  return (
    <div className="section-title">
      <div className="section-icon"><Icon size={20} /></div>
      <div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

function AuthPage() {
  const [mode, setMode] = useState("login");
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [signupForm, setSignupForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "student",
    branch: "CSE",
    year: "1st Year",
    section: "A"
  });
  const [loading, setLoading] = useState(false);

  async function login(event) {
    event.preventDefault();
    if (!loginForm.email || !loginForm.password) return alert("Enter email and password.");
    try {
      setLoading(true);
      await signInWithEmailAndPassword(auth, loginForm.email.trim(), loginForm.password);
    } catch (error) {
      alert("Login failed: " + error.message);
    } finally {
      setLoading(false);
    }
  }

  async function signup(event) {
    event.preventDefault();
    if (!signupForm.name || !signupForm.email || !signupForm.password) return alert("Fill all required details.");
    if (signupForm.password.length < 6) return alert("Password should be at least 6 characters.");

    try {
      setLoading(true);
      const credential = await createUserWithEmailAndPassword(auth, signupForm.email.trim(), signupForm.password);
      const role = signupForm.email.trim().toLowerCase() === ADMIN_EMAIL ? "admin" : signupForm.role;
      const status = role === "student" ? "approved" : role === "admin" ? "approved" : "pending";

      await setDoc(doc(db, "users", credential.user.uid), {
        uid: credential.user.uid,
        name: signupForm.name.trim(),
        email: signupForm.email.trim().toLowerCase(),
        role,
        branch: signupForm.branch,
        year: signupForm.year,
        section: signupForm.section,
        status,
        createdAt: serverTimestamp()
      });

      alert(status === "pending" ? "Account created. Please wait for admin approval." : "Account created successfully.");
    } catch (error) {
      alert("Signup failed: " + error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-left">
        <div className="brand">
          <div className="brand-logo"><Brain size={32} /></div>
          <div>
            <h1>StudySync</h1>
            <p>Academic Stress Load Balancer</p>
          </div>
        </div>
        <h2>Plan better. Stress less. Learn together.</h2>
        <p>
          A public role-based platform for students, mentors and faculty to manage academic pressure,
          support requests and anonymous stress analytics.
        </p>
        <div className="feature-list">
          <span><ShieldCheck size={18} /> Secure role-based dashboards</span>
          <span><HeartPulse size={18} /> Personal stress check-ins</span>
          <span><Users size={18} /> Mentor + faculty support flow</span>
        </div>
      </div>

      <div className="auth-card">
        <div className="auth-switch">
          <button className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>Login</button>
          <button className={mode === "signup" ? "active" : ""} onClick={() => setMode("signup")}>Create Account</button>
        </div>

        {mode === "login" ? (
          <form className="form" onSubmit={login}>
            <h3>Login</h3>
            <label>Email<input type="email" value={loginForm.email} onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })} placeholder="you@example.com" /></label>
            <label>Password<input type="password" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} placeholder="Your password" /></label>
            <button className="primary-btn" disabled={loading}>{loading ? "Please wait..." : "Login"}</button>
            <p className="tiny-note">Admin login: admin@studysync.com</p>
          </form>
        ) : (
          <form className="form" onSubmit={signup}>
            <h3>Create Account</h3>
            <label>Full Name<input value={signupForm.name} onChange={(e) => setSignupForm({ ...signupForm, name: e.target.value })} placeholder="Enter your name" /></label>
            <label>Email<input type="email" value={signupForm.email} onChange={(e) => setSignupForm({ ...signupForm, email: e.target.value })} placeholder="you@example.com" /></label>
            <label>Password<input type="password" value={signupForm.password} onChange={(e) => setSignupForm({ ...signupForm, password: e.target.value })} placeholder="Minimum 6 characters" /></label>

            <div className="form-row">
              <label>Role
                <select value={signupForm.role} onChange={(e) => setSignupForm({ ...signupForm, role: e.target.value })}>
                  <option value="student">Student</option>
                  <option value="mentor">Mentor</option>
                  <option value="faculty">Faculty</option>
                </select>
              </label>
              <label>Branch
                <select value={signupForm.branch} onChange={(e) => setSignupForm({ ...signupForm, branch: e.target.value })}>
                  <option>CSE</option>
                  <option>CSE-IoT</option>
                  <option>IT</option>
                  <option>ECE</option>
                  <option>Mechanical</option>
                  <option>Civil</option>
                </select>
              </label>
            </div>

            <div className="form-row">
              <label>Year
                <select value={signupForm.year} onChange={(e) => setSignupForm({ ...signupForm, year: e.target.value })}>
                  <option>1st Year</option>
                  <option>2nd Year</option>
                  <option>3rd Year</option>
                  <option>4th Year</option>
                </select>
              </label>
              <label>Section<input value={signupForm.section} onChange={(e) => setSignupForm({ ...signupForm, section: e.target.value })} /></label>
            </div>

            <button className="primary-btn" disabled={loading}>{loading ? "Creating..." : "Sign Up"}</button>
            <p className="tiny-note">Students are approved automatically. Mentor/faculty accounts need admin approval.</p>
          </form>
        )}
      </div>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="loading-page">
      <Brain size={50} />
      <h2>Loading StudySync...</h2>
    </div>
  );
}

function PendingApproval({ currentUser }) {
  return (
    <div className="loading-page">
      <Lock size={52} />
      <h2>Account Pending Approval</h2>
      <p>{currentUser.name}, your {currentUser.role} account is waiting for admin approval.</p>
      <button className="primary-btn" onClick={() => signOut(auth)}>Logout</button>
    </div>
  );
}

function App() {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [tasks, setTasks] = useState([]);
  const [checkins, setCheckins] = useState([]);
  const [requests, setRequests] = useState([]);
  const [users, setUsers] = useState([]);
  const [focusSessions, setFocusSessions] = useState(0);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      try {
        setAuthLoading(true);
        if (!user) {
          setFirebaseUser(null);
          setCurrentUser(null);
          return;
        }

        const profileRef = doc(db, "users", user.uid);
        const profileSnap = await getDoc(profileRef);

        if (!profileSnap.exists()) {
          const role = user.email.toLowerCase() === ADMIN_EMAIL ? "admin" : "student";
          await setDoc(profileRef, {
            uid: user.uid,
            name: user.email.split("@")[0],
            email: user.email.toLowerCase(),
            role,
            branch: "CSE",
            year: "1st Year",
            section: "A",
            status: "approved",
            createdAt: serverTimestamp()
          });
        }

        const latestProfile = await getDoc(profileRef);
        setFirebaseUser(user);
        setCurrentUser({ uid: user.uid, ...latestProfile.data() });
      } catch (error) {
        alert("Profile error: " + error.message);
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (!currentUser) return;

    let q;
    if (currentUser.role === "student") {
      q = query(collection(db, "tasks"), where("studentId", "==", currentUser.uid));
    } else {
      q = query(collection(db, "tasks"));
    }

    const unsub = onSnapshot(q, (snap) => setTasks(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return () => unsub();
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;

    let q;
    if (currentUser.role === "student") {
      q = query(collection(db, "checkins"), where("studentId", "==", currentUser.uid));
    } else {
      q = query(collection(db, "checkins"));
    }

    const unsub = onSnapshot(q, (snap) => setCheckins(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return () => unsub();
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;

    let q;
    if (currentUser.role === "student") {
      q = query(collection(db, "requests"), where("studentId", "==", currentUser.uid));
    } else {
      q = query(collection(db, "requests"));
    }

    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      data.sort((a, b) => String(b.createdAtText || "").localeCompare(String(a.createdAtText || "")));
      setRequests(data);
    });
    return () => unsub();
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser || currentUser.role !== "admin") return;
    const unsub = onSnapshot(collection(db, "users"), (snap) => setUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return () => unsub();
  }, [currentUser]);

  if (authLoading) return <LoadingScreen />;
  if (!firebaseUser || !currentUser) return <AuthPage />;
  if (currentUser.status !== "approved") return <PendingApproval currentUser={currentUser} />;

  const latest = [...checkins].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))[0];

  const liveStudentScore = latest
    ? calculateStressScore({ selfStress: latest.selfStress ?? 5, sleepHours: latest.sleepHours ?? 7, focus: latest.focus ?? 5 }, tasks)
    : calculateTaskPressure(tasks);

  const score = currentUser.role === "student"
    ? liveStudentScore
    : Math.round(checkins.reduce((sum, c) => sum + (Number(c.score) || 0), 0) / Math.max(checkins.length, 1));

  const level = getStressLevel(score);

  async function logout() {
    await signOut(auth);
  }

  async function addTask(payload) {
    await addDoc(collection(db, "tasks"), {
      studentId: currentUser.uid,
      studentName: currentUser.name,
      branch: currentUser.branch,
      year: currentUser.year,
      section: currentUser.section,
      ...payload,
      status: "Pending",
      createdAt: serverTimestamp()
    });
  }

  async function updateTask(id, status) {
    await updateDoc(doc(db, "tasks", id), { status });
  }

  async function deleteTask(id) {
    await deleteDoc(doc(db, "tasks", id));
  }

  async function addCheckin(form) {
    const newScore = calculateStressScore(form, tasks);
    await addDoc(collection(db, "checkins"), {
      studentId: currentUser.uid,
      studentName: currentUser.name,
      branch: currentUser.branch,
      year: currentUser.year,
      section: currentUser.section,
      date: todayISO(),
      ...form,
      score: newScore,
      level: getStressLevel(newScore),
      createdAt: serverTimestamp()
    });

    if (form.wantMentor) {
      await addRequest("Mentor Help", form.pressureReason, "Student requested support from stress check-in.");
    }

    alert("Check-in saved.");
  }

  async function addRequest(type, topic, message) {
    await addDoc(collection(db, "requests"), {
      studentId: currentUser.uid,
      studentName: currentUser.name,
      branch: currentUser.branch,
      year: currentUser.year,
      section: currentUser.section,
      type,
      topic,
      message,
      status: "Pending",
      createdAtText: new Date().toLocaleString("en-IN"),
      createdAt: serverTimestamp()
    });
  }

  async function updateRequest(id, status) {
    await updateDoc(doc(db, "requests", id), { status });
  }

  async function updateUserStatus(uid, status) {
    await updateDoc(doc(db, "users", uid), { status });
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brand-logo"><Brain size={28} /></div>
          <div>
            <h1>StudySync</h1>
            <p>Public role-based academic stress platform</p>
          </div>
        </div>

        <div className="user-pill">
          <UserRound size={18} />
          <span>{currentUser.name}</span>
          <b>{currentUser.role}</b>
        </div>

        <button className="ghost-btn" onClick={logout}><LogOut size={18} /> Logout</button>
      </header>

      <main className="container">
        <div className="role-banner">
          <span className="pill">Logged in as {currentUser.role.toUpperCase()}</span>
          <h2>
            {currentUser.role === "student" ? "Student Dashboard"
              : currentUser.role === "mentor" ? "Mentor Dashboard"
              : currentUser.role === "faculty" ? "Faculty Analytics Dashboard"
              : "Admin Dashboard"}
          </h2>
          <p>{currentUser.email} • {currentUser.branch} • {currentUser.year || "Staff"}</p>
        </div>

        {currentUser.role === "student" && (
          <StudentDashboard
            currentUser={currentUser}
            tasks={tasks}
            checkins={checkins}
            requests={requests}
            score={score}
            level={level}
            focusSessions={focusSessions}
            setFocusSessions={setFocusSessions}
            addTask={addTask}
            updateTask={updateTask}
            deleteTask={deleteTask}
            addCheckin={addCheckin}
            addRequest={addRequest}
          />
        )}

        {currentUser.role === "mentor" && (
          <MentorDashboard requests={requests} updateRequest={updateRequest} />
        )}

        {currentUser.role === "faculty" && (
          <FacultyDashboard tasks={tasks} checkins={checkins} requests={requests} />
        )}

        {currentUser.role === "admin" && (
          <AdminDashboard users={users} requests={requests} tasks={tasks} checkins={checkins} updateUserStatus={updateUserStatus} />
        )}
      </main>
    </div>
  );
}

function StudentDashboard({ tasks, requests, score, level, focusSessions, setFocusSessions, addTask, updateTask, deleteTask, addCheckin, addRequest }) {
  const pending = tasks.filter((task) => task.status !== "Completed");
  const plan = makeStudyPlan(tasks);
  const rescue = makeRescuePlan(score, tasks);
  const week = pressureWeek(tasks);

  return (
    <div className="page">
      <div className="hero-card">
        <div>
          <span className="pill">Personal Dashboard</span>
          <h2>Your Academic Control Room</h2>
          <p>Manage tasks, pressure, focus sessions and help requests.</p>
        </div>
        <div className="score-ring" style={{ "--score": score }}><span>{score}</span></div>
      </div>

      <div className="stats-grid">
        <StatCard icon={HeartPulse} title="Stress Level" value={level} hint={`${score}/100 score`} danger={score > 70} />
        <StatCard icon={CalendarDays} title="Pending Load" value={pending.length} hint="your active tasks" />
        <StatCard icon={Clock} title="Focus Sessions" value={focusSessions} hint="completed this visit" />
        <StatCard icon={MessageCircle} title="My Requests" value={requests.length} hint="support requests" />
      </div>

      <div className="two-column">
        <div className="panel">
          <SectionTitle icon={Activity} title="Stress Check-in" subtitle="Saved in your account" />
          <CheckinForm addCheckin={addCheckin} />
        </div>

        <div className="panel highlight">
          <SectionTitle icon={Sparkles} title="5-Minute Rescue Plan" subtitle="Instant action plan" />
          <ol className="step-list">{rescue.map((item) => <li key={item}>{item}</li>)}</ol>
          <button className="primary-btn full" onClick={() => addRequest("Mentor Help", "Academic pressure", `Student requested mentor help. Current stress score: ${score}/100.`)}>
            Request Mentor Help
          </button>
        </div>
      </div>

      <div className="two-column">
        <div className="panel">
          <SectionTitle icon={Plus} title="Add Academic Task" subtitle="Assignment, exam, practical or project" />
          <TaskForm addTask={addTask} />
        </div>

        <div className="panel">
          <SectionTitle icon={CalendarDays} title="7-Day Pressure Calendar" subtitle="Your upcoming workload" />
          <CalendarGrid week={week} />
        </div>
      </div>

      <div className="two-column">
        <div className="panel">
          <SectionTitle icon={GraduationCap} title="Smart Study Plan" subtitle="Generated from your deadlines" />
          <div className="plan-list">{plan.map((item) => <div className="plan-item" key={item}><CheckCircle2 size={18} /><span>{item}</span></div>)}</div>
        </div>

        <div className="panel">
          <SectionTitle icon={Clock} title="Focus Timer" subtitle="Start, pause and complete sessions" />
          <FocusTimer focusSessions={focusSessions} setFocusSessions={setFocusSessions} />
        </div>
      </div>

      <div className="two-column">
        <div className="panel">
          <SectionTitle icon={Users} title="Peer Buddy Match" subtitle="Ask classmates for topic help" />
          <PeerBuddy addRequest={addRequest} />
        </div>

        <div className="panel">
          <SectionTitle icon={BookOpen} title="Your Tasks" subtitle="Complete or delete your own tasks" />
          <TaskList tasks={tasks} updateTask={updateTask} deleteTask={deleteTask} />
        </div>
      </div>
    </div>
  );
}

function CheckinForm({ addCheckin }) {
  const [form, setForm] = useState({ selfStress: 6, sleepHours: 6, focus: 5, pressureReason: "Assignments", wantMentor: false });

  function change(event) {
    setForm({ ...form, [event.target.name]: event.target.type === "checkbox" ? event.target.checked : event.target.value });
  }

  return (
    <form className="form" onSubmit={(event) => { event.preventDefault(); addCheckin(form); }}>
      <label>Stress today: {form.selfStress}/10<input type="range" min="1" max="10" name="selfStress" value={form.selfStress} onChange={change} /></label>
      <label>Sleep hours<input type="number" min="0" max="12" name="sleepHours" value={form.sleepHours} onChange={change} /></label>
      <label>Focus level: {form.focus}/10<input type="range" min="1" max="10" name="focus" value={form.focus} onChange={change} /></label>
      <label>Main pressure reason
        <select name="pressureReason" value={form.pressureReason} onChange={change}>
          <option>Assignments</option>
          <option>Exam</option>
          <option>Multiple Deadlines</option>
          <option>Attendance</option>
          <option>Topic Confusion</option>
        </select>
      </label>
      <label className="check"><input type="checkbox" name="wantMentor" checked={form.wantMentor} onChange={change} /> I want mentor support</label>
      <button className="primary-btn">Save Check-in</button>
    </form>
  );
}

function TaskForm({ addTask }) {
  const [form, setForm] = useState({ title: "", subject: "Mathematics", type: "Assignment", dueDate: addDaysISO(1), difficulty: 3 });

  function change(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  return (
    <form className="form" onSubmit={(event) => {
      event.preventDefault();
      if (!form.title.trim()) return alert("Enter task title.");
      addTask(form);
      setForm({ ...form, title: "" });
    }}>
      <label>Task title<input name="title" value={form.title} onChange={change} placeholder="Example: Maths assignment" /></label>
      <div className="form-row">
        <label>Subject
          <select name="subject" value={form.subject} onChange={change}>
            <option>Mathematics</option>
            <option>Physics</option>
            <option>C Programming</option>
            <option>Communication Skills</option>
            <option>Engineering Drawing</option>
          </select>
        </label>
        <label>Type
          <select name="type" value={form.type} onChange={change}>
            <option>Assignment</option>
            <option>Exam</option>
            <option>Practical</option>
            <option>Project</option>
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>Due date<input type="date" name="dueDate" value={form.dueDate} onChange={change} /></label>
        <label>Difficulty: {form.difficulty}/5<input type="range" min="1" max="5" name="difficulty" value={form.difficulty} onChange={change} /></label>
      </div>
      <button className="primary-btn">Add Task</button>
    </form>
  );
}

function FocusTimer({ focusSessions, setFocusSessions }) {
  const [seconds, setSeconds] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;

    const timer = setInterval(() => {
      setSeconds((oldSeconds) => {
        if (oldSeconds <= 1) {
          setRunning(false);
          setFocusSessions(focusSessions + 1);
          alert("Focus session completed. Great work!");
          return 25 * 60;
        }
        return oldSeconds - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [running, focusSessions, setFocusSessions]);

  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");

  return (
    <div className="timer-box">
      <div className="timer-time">{minutes}:{secs}</div>
      <p>25 min study + 5 min break</p>
      <div className="button-row">
        <button className="primary-btn" onClick={() => setRunning(!running)}>{running ? "Pause" : "Start Timer"}</button>
        <button className="secondary-btn" onClick={() => { setRunning(false); setSeconds(25 * 60); }}>Reset</button>
        <button className="secondary-btn" onClick={() => setFocusSessions(focusSessions + 1)}>Mark Completed</button>
      </div>
    </div>
  );
}

function CalendarGrid({ week }) {
  return (
    <div className="calendar-grid">
      {week.map((day) => (
        <div key={day.date} className={`day-card ${day.level.toLowerCase()}`}>
          <strong>{formatDate(day.date)}</strong>
          <span>{day.level}</span>
          <div className="mini-bar"><i style={{ width: `${day.points}%` }} /></div>
          <small>{day.tasks.length} task(s)</small>
        </div>
      ))}
    </div>
  );
}

function TaskList({ tasks, updateTask, deleteTask }) {
  if (!tasks.length) return <p className="empty">No tasks yet. Add your first academic task.</p>;

  return (
    <div className="task-list">
      {tasks.map((task) => (
        <div key={task.id} className={`task-card ${task.status === "Completed" ? "done" : ""}`}>
          <div>
            <strong>{task.title}</strong>
            <p>{task.subject} • {task.type} • Difficulty {task.difficulty}/5</p>
            <small>{getDaysLeft(task.dueDate) < 0 ? "Overdue" : `${getDaysLeft(task.dueDate)} day(s) left`}</small>
          </div>
          <div className="button-row">
            <button className="secondary-btn" onClick={() => updateTask(task.id, task.status === "Completed" ? "Pending" : "Completed")}>
              {task.status === "Completed" ? "Undo" : "Complete"}
            </button>
            <button className="danger-btn" onClick={() => deleteTask(task.id)}>Delete</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function PeerBuddy({ addRequest }) {
  const [subject, setSubject] = useState("Mathematics");
  const subjects = [...new Set(buddies.map((buddy) => buddy.subject))];

  return (
    <div>
      <label className="select-label">Choose subject
        <select value={subject} onChange={(event) => setSubject(event.target.value)}>
          {subjects.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>

      <div className="buddy-list">
        {buddies.filter((buddy) => buddy.subject === subject).map((buddy) => (
          <div className="buddy-card" key={buddy.id}>
            <div>
              <strong>{buddy.name}</strong>
              <p>{buddy.strength}</p>
              <small>{buddy.slot}</small>
            </div>
            <button className="secondary-btn" onClick={() => addRequest("Peer Buddy", buddy.subject, `Requested peer help from ${buddy.name}.`)}>
              Request
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function MentorDashboard({ requests, updateRequest }) {
  return (
    <div className="page">
      <div className="hero-card mentor">
        <div>
          <span className="pill">Mentor Area</span>
          <h2>Student Support Requests</h2>
          <p>View, schedule and resolve academic support requests.</p>
        </div>
        <MessageCircle size={80} />
      </div>

      <div className="stats-grid">
        <StatCard icon={MessageCircle} title="Pending" value={requests.filter((r) => r.status === "Pending").length} hint="need action" />
        <StatCard icon={Clock} title="Scheduled" value={requests.filter((r) => r.status === "Scheduled").length} hint="meetings planned" />
        <StatCard icon={CheckCircle2} title="Resolved" value={requests.filter((r) => r.status === "Resolved").length} hint="support closed" />
        <StatCard icon={ShieldCheck} title="Access" value="Approved" hint="mentor dashboard" />
      </div>

      <div className="panel">
        <SectionTitle icon={MessageCircle} title="Requests" subtitle="Student help requests appear here" />
        {requests.length === 0 ? <p className="empty">No requests yet.</p> : (
          <div className="request-list">
            {requests.map((request) => (
              <div className="request-card" key={request.id}>
                <div>
                  <span className={`status ${String(request.status).toLowerCase()}`}>{request.status}</span>
                  <h3>{request.studentName}: {request.type}</h3>
                  <p><b>{request.topic}</b> — {request.message}</p>
                  <small>{request.branch} • {request.year} • {request.section} • {request.createdAtText}</small>
                </div>
                <div className="button-row">
                  <button disabled={request.status === "Scheduled" || request.status === "Resolved"} className="secondary-btn" onClick={() => updateRequest(request.id, "Scheduled")}>Schedule</button>
                  <button disabled={request.status === "Resolved"} className="primary-btn" onClick={() => updateRequest(request.id, "Resolved")}>Resolve</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FacultyDashboard({ tasks, checkins, requests }) {
  const week = pressureWeek(tasks);
  const levels = ["Low", "Moderate", "High", "Critical"].map((level) => ({ level, count: checkins.filter((c) => c.level === level).length }));
  const max = Math.max(...levels.map((x) => x.count), 1);
  const reasons = checkins.reduce((acc, c) => ({ ...acc, [c.pressureReason]: (acc[c.pressureReason] || 0) + 1 }), {});
  const topReason = Object.entries(reasons).sort((a, b) => b[1] - a[1])[0]?.[0] || "No data";

  return (
    <div className="page">
      <div className="hero-card faculty">
        <div>
          <span className="pill">Faculty Area</span>
          <h2>Anonymous Class Analytics</h2>
          <p>See trends, heatmaps and support insights without editing student data.</p>
        </div>
        <LayoutDashboard size={80} />
      </div>

      <div className="stats-grid">
        <StatCard icon={Users} title="Students Tracked" value={new Set(checkins.map((c) => c.studentId)).size} hint="anonymous count" />
        <StatCard icon={Activity} title="High Pressure Days" value={week.filter((d) => d.level === "High").length} hint="next 7 days" danger />
        <StatCard icon={MessageCircle} title="Help Requests" value={requests.length} hint="total cases" />
        <StatCard icon={Brain} title="Top Reason" value={topReason} hint="class trend" />
      </div>

      <div className="two-column">
        <div className="panel">
          <SectionTitle icon={HeartPulse} title="Anonymous Stress Distribution" subtitle="No personal controls shown" />
          <div className="bar-chart">
            {levels.map((item) => (
              <div className="bar-row" key={item.level}>
                <span>{item.level}</span>
                <div className="bar-track"><i style={{ width: `${(item.count / max) * 100}%` }} /></div>
                <b>{item.count}</b>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <SectionTitle icon={CalendarDays} title="Class Pressure Heatmap" subtitle="Deadline overload detection" />
          <CalendarGrid week={week} />
        </div>
      </div>

      <div className="panel">
        <SectionTitle icon={Sparkles} title="Faculty Action Suggestions" subtitle="Recommendation panel only" />
        <div className="suggestion-grid">
          <div className="suggestion-card"><strong>High pressure week?</strong><p>Shift one deadline or arrange doubt session.</p></div>
          <div className="suggestion-card"><strong>Repeated topic confusion?</strong><p>Activate peer buddy group for that subject.</p></div>
          <div className="suggestion-card"><strong>Critical stress pattern?</strong><p>Mentor/counsellor can intervene early.</p></div>
        </div>
      </div>
    </div>
  );
}

function AdminDashboard({ users, requests, tasks, checkins, updateUserStatus }) {
  const pendingUsers = users.filter((user) => user.status === "pending");
  const approvedUsers = users.filter((user) => user.status === "approved");

  return (
    <div className="page">
      <div className="hero-card admin-hero">
        <div>
          <span className="pill">Admin Area</span>
          <h2>User Approval & Platform Control</h2>
          <p>Approve mentor/faculty accounts and monitor platform usage.</p>
        </div>
        <UserCheck size={80} />
      </div>

      <div className="stats-grid">
        <StatCard icon={Users} title="Total Users" value={users.length} hint="all profiles" />
        <StatCard icon={Clock} title="Pending Approval" value={pendingUsers.length} hint="mentor/faculty" danger={pendingUsers.length > 0} />
        <StatCard icon={CheckCircle2} title="Approved Users" value={approvedUsers.length} hint="active accounts" />
        <StatCard icon={MessageCircle} title="Support Requests" value={requests.length} hint="total requests" />
      </div>

      <div className="two-column">
        <div className="panel">
          <SectionTitle icon={UserCheck} title="Pending Approvals" subtitle="Approve or reject mentor/faculty accounts" />
          {pendingUsers.length === 0 ? <p className="empty">No pending users.</p> : (
            <div className="user-list">
              {pendingUsers.map((user) => (
                <div className="user-card" key={user.uid}>
                  <div>
                    <strong>{user.name}</strong>
                    <p>{user.email}</p>
                    <small>{user.role} • {user.branch}</small>
                  </div>
                  <div className="button-row">
                    <button className="primary-btn" onClick={() => updateUserStatus(user.uid, "approved")}>Approve</button>
                    <button className="danger-btn" onClick={() => updateUserStatus(user.uid, "rejected")}>Reject</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel">
          <SectionTitle icon={LayoutDashboard} title="Platform Summary" subtitle="System-wide count" />
          <div className="summary-grid">
            <div><b>{tasks.length}</b><span>Tasks</span></div>
            <div><b>{checkins.length}</b><span>Check-ins</span></div>
            <div><b>{requests.length}</b><span>Requests</span></div>
            <div><b>{users.filter((u) => u.role === "student").length}</b><span>Students</span></div>
          </div>
        </div>
      </div>

      <div className="panel">
        <SectionTitle icon={Users} title="All Users" subtitle="Current user profiles" />
        <div className="user-table">
          {users.map((user) => (
            <div className="user-row" key={user.uid}>
              <span>{user.name}</span>
              <span>{user.email}</span>
              <span>{user.role}</span>
              <span className={`status ${user.status}`}>{user.status}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
