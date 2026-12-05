import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import {
  Home,
  Timer,
  BookOpen,
  CalendarCheck,
  Trophy,
  User,
  Settings,
  LogOut,
  Play,
  Pause,
  RotateCcw,
  Plus,
  Check,
  Send,
  Clock,
  LoaderCircle,
} from 'lucide-react';
import './style.css';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const sb = url && key && !url.includes('YOUR_PROJECT') ? createClient(url, key) : null;

const nav = [
  ['home', 'Басты бет', Home],
  ['timer', 'Study Timer', Timer],
  ['tasks', 'Тапсырмалар', BookOpen],
  ['plan', 'Күндік жоспар', CalendarCheck],
  ['rating', 'Рейтинг', Trophy],
  ['profile', 'Профиль', User],
  ['admin', 'Admin панель', Settings],
];

const subjectsFallback = [
  'Математика',
  'Логика',
  'Оқу сауаттылығы',
  'Ағылшын тілі',
  'Қазақстан тарихы',
];

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [page, setPage] = useState('home');
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [error, setError] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [plans, setPlans] = useState([]);
  const [subs, setSubs] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [board, setBoard] = useState([]);
  const [timerSubject, setTimerSubject] = useState('Математика');
  const [secs, setSecs] = useState(0);
  const [active, setActive] = useState(false);
  const [taskAnswers, setTaskAnswers] = useState({});
  const [quizAnswers, setQuizAnswers] = useState({});
  const [profileForm, setProfileForm] = useState({
    full_name: '',
    choice_subject: 'Математика',
    region: '',
    whatsapp: '',
  });
  const [adminForm, setAdminForm] = useState({
    title: '',
    subject: 'Математика',
    description: '',
    points: 10,
  });
  const [planForm, setPlanForm] = useState({
    title: '',
    subject: 'Математика',
    description: '',
  });
  const [gradeForm, setGradeForm] = useState({});

  useEffect(() => {
    if (!sb) {
      setLoading(false);
      return;
    }
    sb.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const {
      data: { subscription },
    } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) loadAll();
  }, [session]);

  useEffect(() => {
    let t;
    if (active) t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [active]);

  async function loadAll() {
    setLoading(true);
    try {
      const [
        { data: p },
        { data: su },
        { data: ta },
        { data: pl },
        { data: sbj },
        { data: bo },
        { data: ss },
      ] = await Promise.all([
        sb.from('profiles').select('*').eq('id', session.user.id).single(),
        sb
          .from('submissions')
          .select('*,tasks(title,max_points,subjects(name))')
          .order('submitted_at', { ascending: false }),
        sb
          .from('tasks')
          .select('*,subjects(name)')
          .eq('published', true)
          .order('created_at', { ascending: false }),
        sb.from('daily_plans').select('*,subjects(name)').order('plan_date', { ascending: false }),
        sb.from('subjects').select('*').order('name'),
        sb.rpc('leaderboard'),
        sb.from('study_sessions').select('*,subjects(name)').order('started_at', { ascending: false }),
      ]);

      setProfile(p);
      setProfileForm({
        full_name: p?.full_name || '',
        choice_subject: p?.choice_subject || 'Математика',
        region: p?.region || '',
        whatsapp: p?.whatsapp || '',
      });
      setSubs(su || []);
      setTasks(ta || []);
      setPlans(pl || []);
      setSubjects(sbj?.map((x) => x.name) || subjectsFallback);
      setBoard(bo || []);
      setSessions(ss || []);
      setTimerSubject(p?.choice_subject || 'Математика');
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  }

  async function auth(e) {
    e.preventDefault();
    setError('');
    const f = new FormData(e.target);
    const email = f.get('email');
    const password = f.get('password');
    let r;

    if (authMode === 'signup') {
      r = await sb.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: f.get('full_name'),
            choice_subject: f.get('choice_subject'),
            region: f.get('region'),
            whatsapp: f.get('whatsapp'),
          },
        },
      });
    } else {
      r = await sb.auth.signInWithPassword({ email, password });
    }

    if (r.error) setError(r.error.message);
    else if (authMode === 'signup' && !r.data.session) {
      setError('Тіркелу сәтті. Email-ге келген растау сілтемесін басып, кейін кір.');
    }
  }

  async function saveProfile(e) {
    e.preventDefault();
    const { error: e1 } = await sb
      .from('profiles')
      .update(profileForm)
      .eq('id', session.user.id);
    if (e1) setError(e1.message);
    else loadAll();
  }

  async function addTask(e) {
    e.preventDefault();
    const s = subjects.find((x) => x === adminForm.subject);
    const { data: sub } = await sb.from('subjects').select('id').eq('name', s).single();
    const { error: e1 } = await sb.from('tasks').insert({
      title: adminForm.title,
      description: adminForm.description,
      max_points: +adminForm.points,
      subject_id: sub?.id,
      created_by: session.user.id,
    });
    if (e1) setError(e1.message);
    else {
      setAdminForm({ ...adminForm, title: '', description: '' });
      loadAll();
    }
  }

  async function addPlan(e) {
    e.preventDefault();
    const { data: sub } = await sb.from('subjects').select('id').eq('name', planForm.subject).single();
    const { error: e1 } = await sb.from('daily_plans').insert({
      ...planForm,
      subject_id: sub?.id,
      created_by: session.user.id,
    });
    if (e1) setError(e1.message);
    else {
      setPlanForm({ ...planForm, title: '', description: '' });
      loadAll();
    }
  }

  async function submitTask(task) {
    const { error: e1 } = await sb.from('submissions').upsert(
      {
        task_id: task.id,
        student_id: session.user.id,
        answer: taskAnswers[task.id] || '',
        quiz_answers: quizAnswers[task.id] || [],
        status: 'submitted',
        score: null,
      },
      { onConflict: 'task_id,student_id' }
    );
    if (e1) setError(e1.message);
    else {
      setError('Жауап жіберілді!');
      loadAll();
    }
  }

  async function grade(sub) {
    const score = Number(gradeForm[sub.id] ?? 0);
    const { error: e1 } = await sb
      .from('submissions')
      .update({ score, status: 'graded', feedback: '', graded_at: new Date().toISOString() })
      .eq('id', sub.id);
    if (e1) setError(e1.message);
    else loadAll();
  }

  async function saveSession() {
    setActive(false);
    if (secs < 1) return;
    const end = new Date();
    const start = new Date(end.getTime() - secs * 1000);
    const { data: sub } = await sb.from('subjects').select('id').eq('name', timerSubject).single();
    const { error: e1 } = await sb.from('study_sessions').insert({
      student_id: session.user.id,
      subject_id: sub?.id,
      started_at: start.toISOString(),
      ended_at: end.toISOString(),
      duration_seconds: secs,
    });
    if (e1) setError(e1.message);
    else {
      setSecs(0);
      loadAll();
    }
  }

  async function checkPlan(plan, done) {
    const { error: e1 } = await sb
      .from('plan_checks')
      .upsert(
        { plan_id: plan.id, student_id: session.user.id, completed: done },
        { onConflict: 'plan_id,student_id' }
      );
    if (e1) setError(e1.message);
  }

  const fmt = (n) =>
    `${String(Math.floor(n / 3600)).padStart(2, '0')}:${String(
      Math.floor((n % 3600) / 60)
    ).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

  const totalTime = sessions
    .filter((x) => x.student_id === session?.user?.id)
    .reduce((a, x) => a + x.duration_seconds, 0);

  const points = subs
    .filter((x) => x.status === 'graded')
    .reduce((a, x) => a + (x.score || 0), 0);

  const isAdmin = profile?.role === 'admin';

  if (!sb) return <Setup />;
  if (loading)
    return (
      <div className="loading">
        <LoaderCircle /> IQ SHYN жүктелуде...
      </div>
    );
  if (!session)
    return <Auth mode={authMode} setMode={setAuthMode} auth={auth} error={error} />;

  return (
    <div className="layout">
      <aside className="side">
        <div className="brand">
          IQ <span>SHYN</span>
        </div>
        <p className="tagline">Айқанатқа бірге дайындаламыз</p>
        <nav>
          {nav
            .filter((x) => x[0] !== 'admin' || isAdmin)
            .map(([id, label, Icon]) => (
              <button
                key={id}
                className={page === id ? 'chosen' : ''}
                onClick={() => setPage(id)}
              >
                <Icon size={18} />
                {label}
              </button>
            ))}
        </nav>
        <button className="logout" onClick={() => sb.auth.signOut()}>
          <LogOut size={17} /> Шығу
        </button>
      </aside>

      <main className="main">
        <header>
          <div>
            <h1>
              {
                {
                  home: 'Сәлем, ' + (profile?.full_name || 'оқушы') + '! 👋',
                  timer: 'Study Timer',
                  tasks: 'Тапсырмалар',
                  plan: 'Күндік жоспар',
                  rating: 'Оқушылар рейтингі',
                  profile: 'Менің профилім',
                  admin: 'Admin панель',
                }[page]
              }
            </h1>
            <p>Айқанат олимпиадасына дайындық платформасы</p>
          </div>
          <span className="badge">{isAdmin ? 'ADMIN' : 'STUDENT'}</span>
        </header>

        {error && (
          <div className="notice">
            {error}
            <button onClick={() => setError('')}>✕</button>
          </div>
        )}

        {page === 'home' && (
          <div className="cards">
            <Stat label="Жинаған балл" value={`${points} XP`} icon={<Trophy />} />
            <Stat
              label="Жалпы оқу уақыты"
              value={`${Math.floor(totalTime / 3600)}с ${Math.floor((totalTime % 3600) / 60)}м`}
              icon={<Clock />}
            />
            <Stat label="Жіберілген жұмыс" value={subs.length} icon={<BookOpen />} />

            <section className="panel span2">
              <div className="sectionhead">
                <h2>Бүгінгі жоспар</h2>
                <button className="ghost" onClick={() => setPage('plan')}>
                  Барлығын көру →
                </button>
              </div>
              {plans
                .filter((x) => x.plan_date === new Date().toISOString().slice(0, 10))
                .map((x) => (
                  <PlanRow key={x.id} plan={x} checkPlan={checkPlan} />
                ))}
              {!plans.length && <p className="muted">Жоспар әлі жарияланбаған.</p>}
            </section>

            <section className="panel">
              <h2>Фокус уақыты</h2>
              <p className="muted">Пәнді таңдап, оқу таймерін баста.</p>
              <button onClick={() => setPage('timer')}>Таймерді ашу →</button>
            </section>

            <section className="panel span2">
              <h2>Топ рейтинг</h2>
              {board.slice(0, 5).map((x, i) => (
                <Rank key={x.id || i} x={x} i={i} />
              ))}
            </section>
          </div>
        )}

        {page === 'timer' && (
          <div className="cards">
            <section className="panel span2">
              <h2>Оқу пәнін таңда</h2>
              <div className="chips">
                {subjects.map((s) => (
                  <button
                    key={s}
                    className={timerSubject === s ? 'chip selected' : 'chip'}
                    onClick={() => {
                      setTimerSubject(s);
                      setActive(false);
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="timerface">
                <p>{timerSubject} • фокус</p>
                <strong>{fmt(secs)}</strong>
                <div className="actions">
                  <button onClick={() => setActive(!active)}>
                    {active ? <Pause /> : <Play />}
                    {active ? ' Үзіліс' : ' Бастау'}
                  </button>
                  <button
                    className="ghost"
                    onClick={() => {
                      setActive(false);
                      setSecs(0);
                    }}
                  >
                    <RotateCcw /> Қайта бастау
                  </button>
                  <button className="ghost" onClick={saveSession}>
                    <Check /> Сақтап тоқтату
                  </button>
                </div>
              </div>
              <p className="muted">
                Таймер тоқтағанда «Сақтап тоқтату» басып, оқу уақытын профиліңе жаз.
              </p>
            </section>

            <section className="panel">
              <h2>Пән бойынша уақыт</h2>
              {subjects.map((s) => (
                <div key={s} className="time-row">
                  <span>{s}</span>
                  <b>
                    {fmt(
                      sessions
                        .filter((x) => x.subjects?.name === s && x.student_id === session.user.id)
                        .reduce((a, x) => a + x.duration_seconds, 0)
                    )}
                  </b>
                </div>
              ))}
            </section>
          </div>
        )}

        {page === 'tasks' && (
          <div className="cards">
            {tasks.map((t) => {
              const subItem = subs.find((x) => x.task_id === t.id);
              return (
                <section key={t.id} className="panel">
                  <span className="badge">{t.subjects?.name || 'Пән'}</span>
                  <h2>{t.title}</h2>
                  <p>{t.description}</p>
                  <p className="muted">Ең жоғары балл: {t.max_points}</p>
                  <textarea
                    placeholder="Жауабыңды осында жаз..."
                    value={taskAnswers[t.id] || ''}
                    onChange={(e) => setTaskAnswers({ ...taskAnswers, [t.id]: e.target.value })}
                  />
                  <button onClick={() => submitTask(t)}>
                    <Send /> Жауап жіберу
                  </button>
                  {subItem && (
                    <p className="muted">
                      Статус:{' '}
                      {subItem.status === 'graded' ? 'Бағаланды: ' + subItem.score : 'Тексерілуде'}
                    </p>
                  )}
                </section>
              );
            })}
            {!tasks.length && <section className="panel">Тапсырма әзірге жарияланбаған.</section>}
          </div>
        )}

        {page === 'plan' && (
          <div className="panel">
            <h2>Күнделікті міндеттер</h2>
            {plans.map((p) => (
              <PlanRow key={p.id} plan={p} checkPlan={checkPlan} />
            ))}
          </div>
        )}

        {page === 'rating' && (
          <div className="panel">
            <h2>🏆 Жалпы рейтинг</h2>
            {board.map((x, i) => (
              <Rank key={x.id || i} x={x} i={i} />
            ))}
            <p className="muted">Рейтинг бағаланған тапсырмалар баллы бойынша жасалады.</p>
          </div>
        )}

        {page === 'profile' && (
          <div className="cards">
            <form className="panel span2" onSubmit={saveProfile}>
              <h2>Профиль мәліметтері</h2>
              <Field label="Толық аты-жөнің">
                <input
                  required
                  value={profileForm.full_name}
                  onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
                />
              </Field>
              <Field label="Таңдау пәні">
                <select
                  value={profileForm.choice_subject}
                  onChange={(e) => setProfileForm({ ...profileForm, choice_subject: e.target.value })}
                >
                  {subjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Облыс">
                <input
                  required
                  value={profileForm.region}
                  onChange={(e) => setProfileForm({ ...profileForm, region: e.target.value })}
                />
              </Field>
              <Field label="WhatsApp нөмірі">
                <input
                  required
                  value={profileForm.whatsapp}
                  onChange={(e) => setProfileForm({ ...profileForm, whatsapp: e.target.value })}
                />
              </Field>
              <button>Сақтау</button>
            </form>

            <section className="panel">
              <h2>Оқу статистикасы</h2>
              <div className="bigstat">{fmt(totalTime)}</div>
              <p>Жалпы оқу уақыты</p>
              <div className="bigstat">{points} XP</div>
              <p>Жинаған балл</p>
            </section>
          </div>
        )}

        {page === 'admin' && isAdmin && (
          <div className="cards">
            <form className="panel" onSubmit={addTask}>
              <h2>Тапсырма жариялау</h2>
              <Field label="Атауы">
                <input
                  required
                  value={adminForm.title}
                  onChange={(e) => setAdminForm({ ...adminForm, title: e.target.value })}
                />
              </Field>
              <Field label="Пән">
                <select
                  value={adminForm.subject}
                  onChange={(e) => setAdminForm({ ...adminForm, subject: e.target.value })}
                >
                  {subjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Тапсырма сипаттамасы">
                <textarea
                  value={adminForm.description}
                  onChange={(e) => setAdminForm({ ...adminForm, description: e.target.value })}
                />
              </Field>
              <Field label="Балл">
                <input
                  type="number"
                  min="0"
                  value={adminForm.points}
                  onChange={(e) => setAdminForm({ ...adminForm, points: e.target.value })}
                />
              </Field>
              <button>
                <Plus /> Жариялау
              </button>
            </form>

            <form className="panel" onSubmit={addPlan}>
              <h2>Күндік жоспар жариялау</h2>
              <Field label="Тапсырма">
                <input
                  required
                  value={planForm.title}
                  onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })}
                />
              </Field>
              <Field label="Пән">
                <select
                  value={planForm.subject}
                  onChange={(e) => setPlanForm({ ...planForm, subject: e.target.value })}
                >
                  {subjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Сипаттама">
                <textarea
                  value={planForm.description}
                  onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                />
              </Field>
              <button>
                <Plus /> Жоспар жариялау
              </button>
            </form>

            <section className="panel span2">
              <h2>Оқушылар жіберген тапсырмалар</h2>
              {subs.map((s) => (
                <div key={s.id} className="submission">
                  <div>
                    <b>{s.profiles?.full_name || 'Оқушы'}</b>
                    <p>{s.tasks?.title}</p>
                    <p className="muted">{s.answer}</p>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={s.tasks?.max_points || 100}
                    placeholder="Балл"
                    value={gradeForm[s.id] ?? s.score ?? ''}
                    onChange={(e) => setGradeForm({ ...gradeForm, [s.id]: e.target.value })}
                  />
                  <button onClick={() => grade(s)}>Бағалау</button>
                </div>
              ))}
            </section>

            <section className="panel span2">
              <h2>Оқушылар және оқу уақыты</h2>
              {sessions.map((s) => (
                <div key={s.id} className="time-row">
                  <span>
                    {s.student_id} • {s.subjects?.name}
                  </span>
                  <b>{fmt(s.duration_seconds)}</b>
                </div>
              ))}
            </section>
          </div>
        )}

        <footer>IQ SHYN • Жеке деректер тек оқушы мен admin-ге қолжетімді.</footer>
      </main>
    </div>
  );
}

function Auth({ mode, setMode, auth, error }) {
  return (
    <div className="authbg">
      <form className="authbox" onSubmit={auth}>
        <div className="brand">
          IQ <span>SHYN</span>
        </div>
        <p>Айқанатқа бірге дайындаламыз</p>
        <h1>{mode === 'signup' ? 'Оқушы тіркелуі' : 'Қош келдің!'}</h1>
        {mode === 'signup' && (
          <>
            <Field label="Толық аты-жөнің">
              <input name="full_name" required />
            </Field>
            <Field label="Таңдау пәні">
              <select name="choice_subject">
                {subjectsFallback.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Облыс">
              <input name="region" required />
            </Field>
            <Field label="WhatsApp нөмірі">
              <input name="whatsapp" required placeholder="+7" />
            </Field>
          </>
        )}
        <Field label="Email">
          <input name="email" type="email" required />
        </Field>
        <Field label="Құпиясөз (кемінде 6 таңба)">
          <input name="password" type="password" minLength="6" required />
        </Field>
        {error && <div className="notice">{error}</div>}
        <button className="full">{mode === 'signup' ? 'Тіркелу' : 'Кіру'}</button>
        <button
          type="button"
          className="ghost full"
          onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}
        >
          {mode === 'signup' ? 'Аккаунтың бар ма? Кіру' : 'Аккаунт жоқ па? Тіркелу'}
        </button>
      </form>
    </div>
  );
}

function Setup() {
  return (
    <div className="authbg">
      <div className="authbox">
        <div className="brand">
          IQ <span>SHYN</span>
        </div>
        <h1>Онлайн сайтты іске қосу</h1>
        <p>
          Бұл нұсқа Supabase дерекқорымен жұмыс істейді. <code>.env</code> файлына Project URL
          және anon key енгізіп, төмендегі SQL-ді Supabase SQL Editor-де орында:
        </p>
        <ol>
          <li>Supabase жобасын аш.</li>
          <li>
            <code>supabase/schema.sql</code> кодын SQL Editor-ге көшіріп Run жаса.
          </li>
          <li>
            <code>.env.example</code> файлын <code>.env</code> деп көшіріп, URL және anon key толтыр.
          </li>
          <li>
            <code>npm install</code> және <code>npm run dev</code> орында.
          </li>
          <li>Өз аккаунтыңды admin ету үшін SQL-де профиль UUID-ін жаңарт.</li>
        </ol>
        <p className="muted">
          Құпия service_role key-ді браузерге/ .env VITE_ айнымалысына ешқашан салма.
        </p>
      </div>
    </div>
  );
}

function Stat({ label, value, icon }) {
  return (
    <section className="panel statcard">
      <div className="staticon">{icon}</div>
      <p>{label}</p>
      <strong>{value}</strong>
    </section>
  );
}

function Rank({ x, i }) {
  return (
    <div className="rankrow">
      <b className="ranknum">#{i + 1}</b>
      <div className="avatar">{x.full_name?.[0] || 'О'}</div>
      <div className="grow">
        <b>{x.full_name}</b>
        <p className="muted">Оқушы</p>
      </div>
      <strong>{x.total_points} XP</strong>
    </div>
  );
}

function PlanRow({ plan, checkPlan }) {
  const [done, setDone] = useState(false);
  return (
    <div className="planrow">
      <input
        type="checkbox"
        checked={done}
        onChange={(e) => {
          setDone(e.target.checked);
          checkPlan(plan, e.target.checked);
        }}
      />
      <div>
        <b>{plan.title}</b>
        <p className="muted">
          {plan.subjects?.name || ''} {plan.description}
        </p>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

createRoot(document.getElementById('root')).render(<App />);
