
import { useEffect, useState, type FormEvent } from 'react'
import { Routes, Route, Link, useNavigate, useParams, useLocation } from 'react-router-dom'
import {
  Activity, ArrowLeft, ArrowRight, AlertTriangle, CheckCircle2,
  ChevronRight, ClipboardList, GraduationCap, ImagePlus, LogOut,
  Plus, Search, ShieldCheck, Users, X, Mail, Lock, User, Phone,
  Eye, EyeOff, MapPin, Navigation, UserCheck, UserX, Clock,
} from 'lucide-react'
import { useAuth, type AppRole } from './context/AuthContext'
import {
  signUpWithEmail, signInWithEmail, sendPasswordResetEmail,
} from './lib/auth'
import { supabase } from './lib/supabase'
import {
  uploadComplaintImage, getComplaintImageUrl, validateComplaintImage,
} from './lib/complaintImages'
import CampusMap, { type CampusLocation } from './components/CampusMap'
import ComplaintRouteMap from './components/ComplaintRouteMap'
import CampusComplaintMap from './components/CampusComplaintsMap'

type Role = AppRole
type Status = 'Pending' | 'Assigned' | 'In Progress' | 'Resolved' | 'Closed'
type Priority = 'Low' | 'Medium' | 'High' | 'Critical'

type TimelineEvent = {
  id: string
  title: string
  detail: string
  actor: string
  at: string
}

type Complaint = {
  id: string
  title: string
  description: string
  category: string
  priority: Priority
  status: Status
  createdBy: string
  creatorRole: 'Student' | 'Staff'
  department: string
  assignedTo: string
  createdAt: string
  timeline: TimelineEvent[]
  imagePath: string | null
  location: CampusLocation | null
}

type NewComplaint = {
  title: string
  description: string
  category: string
  priority: Priority
  image: File | null
  location: CampusLocation
}

const categories = [
  'Classroom & Infrastructure',
  'Wi-Fi & Internet',
  'Electricity',
  'Academic & Faculty',
  'Library & Labs',
  'Water & Cleanliness',
  'Hostel',
  'Transport',
  'Security',
  'Maintenance',
  'Other',
]

const departments = [
  'Administration',
  'Electrical Maintenance',
  'IT Support',
  'Hostel',
  'Transport',
  'Library & Labs',
  'Housekeeping',
]

const statuses: Status[] = [
  'Pending', 'Assigned', 'In Progress', 'Resolved', 'Closed',
]

const priorities: Priority[] = ['Low', 'Medium', 'High', 'Critical']

const inputClass =
  'mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100'

function getTime() {
  return new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function formatDatabaseTime(value: string) {
  return new Date(value).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function getTimelineTitle(action: string) {
  if (action === 'submitted') return 'Complaint submitted'
  return action
}

function getStatusStyle(status: Status) {
  const styles: Record<Status, string> = {
    Pending: 'bg-amber-50 text-amber-700',
    Assigned: 'bg-sky-50 text-sky-700',
    'In Progress': 'bg-violet-50 text-violet-700',
    Resolved: 'bg-emerald-50 text-emerald-700',
    Closed: 'bg-slate-100 text-slate-600',
  }
  return styles[status]
}

function parseComplaintLocation(value: unknown): CampusLocation | null {
  if (!value) return null

  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value

    if (
      parsed &&
      typeof parsed.campus === 'string' &&
      typeof parsed.place === 'string' &&
      Number.isFinite(Number(parsed.latitude)) &&
      Number.isFinite(Number(parsed.longitude))
    ) {
      return {
        campus: parsed.campus,
        place: parsed.place,
        latitude: Number(parsed.latitude),
        longitude: Number(parsed.longitude),
      }
    }
  } catch (error) {
    console.error('Complaint location parsing error:', error)
  }

  return null
}

function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-bold ${getStatusStyle(status)}`}>
      {status}
    </span>
  )
}

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <img
        src="/cutm-logo.png"
        alt="Centurion University"
        className="h-12 w-10 object-contain"
      />
      <div>
        <h1 className="font-black text-[#173b78]">CUTM Smart Campus</h1>
        <p className="text-[9px] font-bold uppercase tracking-widest text-slate-500">
          Complaint Management System
        </p>
      </div>
    </div>
  )
}

function App() {
  const { user, loading, signOut } = useAuth()
  const location = useLocation()
  const [complaints, setComplaints] = useState<Complaint[]>([])
  const [complaintsLoading, setComplaintsLoading] = useState(false)
  const [databaseError, setDatabaseError] = useState('')

  useEffect(() => {
    let active = true

    async function loadComplaints() {
      if (!user?.id) {
        setComplaints([])
        setDatabaseError('')
        setComplaintsLoading(false)
        return
      }

      setComplaintsLoading(true)
      setDatabaseError('')

      try {
        const complaintQuery = supabase
          .from('complaints')
          .select(
            'id, tracking_id, student_id, title, description, category, priority, status, created_at, image_path, location',
          )
          .order('created_at', { ascending: false })

        const { data, error } =
          user.role === 'Student'
            ? await complaintQuery.eq('student_id', user.id)
            : await complaintQuery

        if (error) throw error
        if (!active) return

        const complaintRows = data ?? []
        let timelineRows: any[] = []

        if (complaintRows.length > 0) {
          const complaintIds = complaintRows.map(row => row.id)

          const { data: events, error: timelineError } = await supabase
            .from('complaint_timeline')
            .select(
              'id, complaint_id, actor_id, action, description, old_status, new_status, created_at',
            )
            .in('complaint_id', complaintIds)
            .order('created_at', { ascending: true })

          if (timelineError) {
            console.error('Timeline loading error:', timelineError)
            if (active) {
              setDatabaseError(
                `Complaints loaded, but timeline could not be loaded: ${timelineError.message}`,
              )
            }
          } else {
            timelineRows = events ?? []
          }
        }

        if (!active) return

        const mapped: Complaint[] = complaintRows.map(row => {
          const isOwnComplaint = row.student_id === user.id

          const savedEvents = timelineRows
            .filter(event => event.complaint_id === row.id)
            .map(event => ({
              id: event.id,
              title: getTimelineTitle(event.action),
              detail: event.description,
              actor: event.actor_id === user.id
                ? user.name
                : 'Campus team',
              at: formatDatabaseTime(event.created_at),
            }))

          return {
            id: row.tracking_id,
            title: row.title,
            description: row.description,
            category: row.category,
            priority: row.priority as Priority,
            status: row.status as Status,
            createdBy: isOwnComplaint ? user.name : 'Campus user',
            creatorRole: isOwnComplaint && user.role === 'Staff'
              ? 'Staff'
              : 'Student',
            department: 'Not assigned',
            assignedTo: 'Not assigned',
            createdAt: formatDatabaseTime(row.created_at),
            imagePath: row.image_path ?? null,
            location: parseComplaintLocation(row.location),
            timeline: savedEvents,
          }
        })

        setComplaints(mapped)
      } catch (error) {
        console.error('Complaint loading error:', error)
        if (active) {
          setDatabaseError(
            error instanceof Error
              ? error.message
              : 'Unable to load complaints from the database.',
          )
        }
      } finally {
        if (active) setComplaintsLoading(false)
      }
    }

    void loadComplaints()

    return () => {
      active = false
    }
  }, [user?.id, user?.name, user?.role])

  async function logout() {
    try {
      await signOut()
    } catch (error) {
      console.error('Logout error:', error)
      alert('Unable to log out. Please try again.')
    }
  }

  async function addComplaint(data: NewComplaint): Promise<string> {
    if (!user?.id) {
      throw new Error('Please log in before submitting a complaint.')
    }

    if (!data.location) {
      throw new Error('Please select the complaint location on the campus map.')
    }

    let imagePath: string | null = null

    if (data.image) {
      const validationError = validateComplaintImage(data.image)
      if (validationError) throw new Error(validationError)

      imagePath = await uploadComplaintImage(
        data.image,
        user.id,
        crypto.randomUUID(),
      )
    }

    const { data: inserted, error } = await supabase
      .from('complaints')
      .insert({
        student_id: user.id,
        title: data.title.trim(),
        description: data.description.trim(),
        category: data.category,
        priority: data.priority,
        image_path: imagePath,
        location: JSON.stringify(data.location),
      })
      .select(
        'id, tracking_id, title, description, category, priority, status, created_at, image_path, location',
      )
      .single()

    if (error) {
      console.error('Complaint submission error:', error)
      throw error
    }

    const createdAt = formatDatabaseTime(inserted.created_at)
    const trackingId = inserted.tracking_id

    const { data: timelineEvent, error: timelineError } = await supabase
      .from('complaint_timeline')
      .insert({
        complaint_id: inserted.id,
        actor_id: user.id,
        action: 'submitted',
        description: 'Complaint registered successfully.',
        new_status: inserted.status,
      })
      .select(
        'id, complaint_id, actor_id, action, description, created_at',
      )
      .single()

    if (timelineError) {
      console.error('Initial timeline save error:', timelineError)
      setDatabaseError(
        `Complaint ${trackingId} was submitted successfully, but its timeline event could not be saved: ${timelineError.message}`,
      )
    } else {
      setDatabaseError('')
    }

    const complaint: Complaint = {
      id: trackingId,
      title: inserted.title,
      description: inserted.description,
      category: inserted.category,
      priority: inserted.priority as Priority,
      status: inserted.status as Status,
      createdBy: user.name,
      creatorRole: user.role === 'Staff' ? 'Staff' : 'Student',
      department: 'Not assigned',
      assignedTo: 'Not assigned',
      createdAt,
      imagePath: inserted.image_path ?? null,
      location: parseComplaintLocation(inserted.location),
      timeline: timelineEvent
        ? [{
            id: timelineEvent.id,
            title: 'Complaint submitted',
            detail: timelineEvent.description,
            actor: user.name,
            at: formatDatabaseTime(timelineEvent.created_at),
          }]
        : [],
    }

    setComplaints(old => [complaint, ...old])
    return trackingId
  }

  function updateComplaint(
    id: string,
    updater: (item: Complaint) => Complaint,
  ) {
    setComplaints(old =>
      old.map(item => item.id === id ? updater(item) : item),
    )
  }

  if (loading && location.pathname !== '/reset-password') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f7fc]">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-100 border-t-[#173b78]" />
          <p className="mt-4 text-sm font-semibold text-slate-500">
            Checking your session...
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f4f7fc] text-slate-800">
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.035]"
        style={{
          backgroundImage: 'url(/cutm-logo.png)',
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'center',
          backgroundSize: 'min(65vw, 600px)',
        }}
      />

      <div className="relative z-10">
        <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur">
          <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5">
            <Link to="/"><Logo /></Link>

            {user && (
              <div className="flex items-center gap-3">
                <span className="hidden text-sm font-semibold sm:block">
                  {user.name} · {user.role}
                </span>
                <button
                  onClick={logout}
                  className="rounded-xl border p-2 text-slate-600 hover:bg-slate-100"
                  title="Logout"
                >
                  <LogOut size={18} />
                </button>
              </div>
            )}
          </div>
        </header>

        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/student-login" element={<LoginPage role="Student" />} />
          <Route path="/staff-login" element={<LoginPage role="Staff" />} />
          <Route path="/admin-login" element={<LoginPage role="Admin" />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          <Route
            path="/student"
            element={
              <Dashboard
                role="Student"
                user={user}
                complaints={complaints}
                complaintsLoading={complaintsLoading}
                databaseError={databaseError}
                onCreate={addComplaint}
              />
            }
          />
          <Route
            path="/staff"
            element={
              <Dashboard
                role="Staff"
                user={user}
                complaints={complaints}
                complaintsLoading={complaintsLoading}
                databaseError={databaseError}
                onCreate={addComplaint}
              />
            }
          />
          <Route
            path="/admin"
            element={
              <Dashboard
                role="Admin"
                user={user}
                complaints={complaints}
                complaintsLoading={complaintsLoading}
                databaseError={databaseError}
                onUpdate={updateComplaint}
              />
            }
          />
          <Route
            path="/complaint/:id"
            element={
              <ComplaintDetail
                complaints={complaints}
                complaintsLoading={complaintsLoading}
                user={user}
                onUpdate={updateComplaint}
              />
            }
          />
          <Route path="*" element={<HomePage />} />
        </Routes>

        <footer className="border-t bg-white px-5 py-5 text-center text-xs text-slate-500">
          Centurion University of Technology and Management
        </footer>
      </div>
    </div>
  )
}

function HomePage() {
  const portals = [
    {
      title: 'Student',
      description: 'Submit complaints and track their progress.',
      path: '/student-login',
      icon: GraduationCap,
    },
    {
      title: 'Staff',
      description: 'Raise complaints and resolve assigned work.',
      path: '/staff-login',
      icon: Users,
    },
    {
      title: 'Admin',
      description: 'Manage complaints, departments and assignments.',
      path: '/admin-login',
      icon: ShieldCheck,
    },
  ]

  return (
    <main className="flex min-h-[75vh] items-center justify-center px-5 py-12">
      <div className="w-full max-w-5xl">
        <div className="mb-10 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#173b78] text-white">
            <ClipboardList size={30} />
          </div>
          <p className="text-xs font-bold uppercase tracking-widest text-blue-700">
            Campus Support Portal
          </p>
          <h2 className="mt-3 text-3xl font-black text-[#172b50] sm:text-4xl">
            CUTM Smart Campus
          </h2>
          <p className="mt-3 text-sm text-slate-500">
            Select your portal to continue.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {portals.map(({ title, description, path, icon: Icon }) => (
            <Link
              key={title}
              to={path}
              className="rounded-2xl border bg-white p-7 shadow-sm transition hover:-translate-y-1 hover:shadow-xl"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-blue-50 text-[#173b78]">
                <Icon size={28} />
              </div>
              <h3 className="mt-5 text-xl font-black text-[#172b50]">
                {title} Portal
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                {description}
              </p>
              <div className="mt-6 flex items-center gap-2 text-sm font-bold text-blue-700">
                Continue <ArrowRight size={16} />
              </div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  )
}

type AuthMode = 'login' | 'signup' | 'forgot'

function getDashboardPath(role: Role) {
  if (role === 'Student') return '/student'
  if (role === 'Staff') return '/staff'
  return '/admin'
}

function getAuthError(error: unknown) {
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}

function LoginPage({ role }: { role: Role }) {
  const { user, refreshUser } = useAuth()
  const [mode, setMode] = useState<AuthMode>('login')
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pendingRole, setPendingRole] = useState<Role | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!user || !pendingRole) return

    if (
      pendingRole === 'Staff' &&
      user.role === 'Student' &&
      user.staffRequestStatus === 'pending'
    ) {
      setPendingRole(null)
      setMessage(
        'Your Staff registration request is pending Admin approval. You cannot access the Staff Dashboard until it is approved.',
      )
      setMode('login')
      return
    }

    if (user.role !== pendingRole) {
      setError(
        `This account has the ${user.role} role. Please use the ${user.role} portal.`,
      )
      setPendingRole(null)
      return
    }

    navigate(getDashboardPath(user.role), { replace: true })
  }, [user, pendingRole, navigate])

  async function submitLogin(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)

    try {
      const { data, error: loginError } = await signInWithEmail(
        email.trim(),
        password,
      )

      if (loginError) throw loginError

      // If this is a Staff registration account, ensure its request exists.
      if (role === 'Staff' && data.user) {
        const registrationType =
          data.user.user_metadata?.registration_type

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', data.user.id)
          .single()

        if (profileError) throw profileError

        if (
          registrationType === 'staff' &&
          profile?.role === 'student'
        ) {
          const { data: request, error: requestError } = await supabase
            .from('staff_registration_requests')
            .select('status')
            .eq('user_id', data.user.id)
            .maybeSingle()

          if (requestError) throw requestError

          if (!request || request.status === 'rejected') {
            const { error: requestSubmitError } = await supabase.rpc(
              'submit_staff_registration',
            )

            if (requestSubmitError) throw requestSubmitError
          }
        }
      }

      await refreshUser()
      setPendingRole(role)
      setMessage('Login successful. Loading your profile...')
    } catch (err) {
      setError(getAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  async function submitSignup(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')

    if (role === 'Admin') {
      setError('Admin accounts can only be created by an authorized administrator.')
      return
    }

    if (password.length < 8) {
      setError('Password must contain at least 8 characters.')
      return
    }

    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.')
      return
    }

    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setError('Please enter a valid 10-digit Indian mobile number.')
      return
    }

    setBusy(true)

    try {
      const registrationType = role === 'Staff' ? 'staff' : 'student'

      const { data, error: signupError } = await signUpWithEmail(
        name.trim(),
        mobile,
        email.trim(),
        password,
        registrationType,
      )

      if (signupError) throw signupError

      if (data.session && data.user) {
        if (registrationType === 'staff') {
          const { error: requestError } = await supabase.rpc(
            'submit_staff_registration',
          )

          if (requestError) throw requestError

          await refreshUser()
          setPendingRole('Staff')
          setMessage('Staff account created. Your request is awaiting Admin approval.')
        } else {
          await refreshUser()
          setPendingRole('Student')
          setMessage('Student account created successfully.')
        }
      } else {
        setMessage(
          registrationType === 'staff'
            ? 'Staff account created. Please verify your email, then log in to submit/activate your Staff registration request. Admin approval is required before Staff access.'
            : 'Account created! Please check your email and click the verification link before logging in.',
        )
        setMode('login')
        setPassword('')
        setConfirmPassword('')
      }
    } catch (err) {
      setError(getAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  async function submitForgotPassword(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)

    try {
      const { error: resetError } = await sendPasswordResetEmail(email.trim())
      if (resetError) throw resetError

      setMessage(
        'If an account exists for this email, a password reset link will be sent. Please check your inbox and spam folder.',
      )
    } catch (err) {
      setError(getAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  function googleSignIn() {
    setError('')
    setMessage('Google sign-in will be activated after Google OAuth configuration.')
  }

  const title =
    mode === 'signup'
      ? role === 'Staff'
        ? 'Staff Registration'
        : 'Create Your Account'
      : mode === 'forgot'
        ? 'Reset Password'
        : `${role} Login`

  return (
    <main className="flex min-h-[75vh] items-center justify-center px-5 py-12">
      <div className="w-full max-w-md rounded-3xl border bg-white p-7 shadow-xl sm:p-8">
        <Link to="/" className="text-sm font-bold text-blue-700">
          <ArrowLeft size={15} className="mr-1 inline" /> Back
        </Link>

        <div className="mt-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#173b78]">
            <ShieldCheck size={27} />
          </div>
          <h2 className="mt-4 text-2xl font-black text-[#172b50]">{title}</h2>
          <p className="mt-2 text-sm text-slate-500">
            {mode === 'signup'
              ? role === 'Staff'
                ? 'Register as Staff. Your account requires Admin approval.'
                : 'Register for the Student portal.'
              : mode === 'forgot'
                ? 'Enter your registered email address.'
                : 'Sign in to your campus workspace.'}
          </p>
        </div>

        {mode === 'login' && (
          <>
            <form onSubmit={submitLogin} className="mt-7 space-y-4">
              <label className="block text-sm font-bold">
                Email Address
                <span className="relative block">
                  <Mail size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    required type="email" value={email}
                    onChange={e => setEmail(e.target.value)}
                    className={`${inputClass} pl-10`}
                    placeholder="Enter your email"
                  />
                </span>
              </label>

              <label className="block text-sm font-bold">
                Password
                <span className="relative block">
                  <Lock size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    required type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className={`${inputClass} pl-10 pr-12`}
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
              </label>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot')
                    setMessage('')
                    setError('')
                  }}
                  className="text-xs font-bold text-blue-700 hover:underline"
                >
                  Forgot Password?
                </button>
              </div>

              <button
                disabled={busy}
                className="w-full rounded-xl bg-[#173b78] py-3.5 text-sm font-bold text-white hover:bg-blue-900 disabled:opacity-60"
              >
                {busy ? 'Please wait...' : 'Login'}
              </button>
            </form>

            {role !== 'Admin' && (
              <>
                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-slate-200" />
                  <span className="text-xs text-slate-400">OR</span>
                  <div className="h-px flex-1 bg-slate-200" />
                </div>

                <button
                  type="button"
                  onClick={googleSignIn}
                  className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-200 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  <GoogleIcon /> Continue with Google
                </button>

                <p className="mt-6 text-center text-sm text-slate-600">
                  Don't have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup')
                      setMessage('')
                      setError('')
                    }}
                    className="font-bold text-blue-700 hover:underline"
                  >
                    Create Account
                  </button>
                </p>
              </>
            )}
          </>
        )}

        {mode === 'signup' && (
          <form onSubmit={submitSignup} className="mt-7 space-y-4">
            <label className="block text-sm font-bold">
              Full Name
              <span className="relative block">
                <User size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required value={name}
                  onChange={e => setName(e.target.value)}
                  className={`${inputClass} pl-10`}
                  placeholder="Enter your full name"
                />
              </span>
            </label>

            <label className="block text-sm font-bold">
              Mobile Number
              <span className="relative block">
                <Phone size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required type="tel" inputMode="numeric" maxLength={10}
                  value={mobile}
                  onChange={e => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className={`${inputClass} pl-10`}
                  placeholder="10-digit mobile number"
                />
              </span>
            </label>

            <label className="block text-sm font-bold">
              Email Address
              <span className="relative block">
                <Mail size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required type="email" value={email}
                  onChange={e => setEmail(e.target.value)}
                  className={`${inputClass} pl-10`}
                  placeholder="Enter your email"
                />
              </span>
            </label>

            <label className="block text-sm font-bold">
              Password
              <span className="relative block">
                <Lock size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required minLength={8}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className={`${inputClass} pl-10 pr-12`}
                  placeholder="Create a password (min. 8 characters)"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>

            <label className="block text-sm font-bold">
              Confirm Password
              <span className="relative block">
                <Lock size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required minLength={8} type="password"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  className={`${inputClass} pl-10`}
                  placeholder="Confirm your password"
                />
              </span>
            </label>

            <button
              disabled={busy}
              className="w-full rounded-xl bg-[#173b78] py-3.5 text-sm font-bold text-white hover:bg-blue-900 disabled:opacity-60"
            >
              {busy ? 'Creating account...' : role === 'Staff' ? 'Submit Staff Registration' : 'Create Account'}
            </button>

            <p className="text-center text-sm text-slate-600">
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login')
                  setMessage('')
                  setError('')
                }}
                className="font-bold text-blue-700 hover:underline"
              >
                Login
              </button>
            </p>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={submitForgotPassword} className="mt-7 space-y-4">
            <label className="block text-sm font-bold">
              Registered Email Address
              <span className="relative block">
                <Mail size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required type="email" value={email}
                  onChange={e => setEmail(e.target.value)}
                  className={`${inputClass} pl-10`}
                  placeholder="Enter your registered email"
                />
              </span>
            </label>

            <button
              disabled={busy}
              className="w-full rounded-xl bg-[#173b78] py-3.5 text-sm font-bold text-white hover:bg-blue-900 disabled:opacity-60"
            >
              {busy ? 'Sending...' : 'Send Reset Link'}
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('login')
                setMessage('')
                setError('')
              }}
              className="w-full text-sm font-bold text-blue-700 hover:underline"
            >
              Back to Login
            </button>
          </form>
        )}

        {error && (
          <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        {message && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-blue-50 p-3 text-xs leading-5 text-blue-800">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
            {message}
          </p>
        )}


      </div>
    </main>
  )
}


function ResetPasswordPage() {
  const {
    isPasswordRecovery,
    clearPasswordRecovery,
    signOut,
  } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')

    if (!isPasswordRecovery) {
      setError('This password reset link is invalid or has expired. Please request a new reset link.')
      return
    }

    if (password.length < 8) {
      setError('Your new password must contain at least 8 characters.')
      return
    }

    if (password !== confirmPassword) {
      setError('New Password and Confirm Password do not match.')
      return
    }

    setBusy(true)

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      })

      if (updateError) throw updateError

      setSuccess(true)
      setPassword('')
      setConfirmPassword('')
      clearPasswordRecovery()

      // The password is already updated. Sign-out is best-effort so a
      // sign-out issue cannot incorrectly report that the password failed.
      try {
        await signOut()
      } catch (signOutError) {
        console.error('Sign-out after password reset:', signOutError)
      }
    } catch (err) {
      setError(getAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-[75vh] items-center justify-center px-5 py-12">
      <div className="w-full max-w-md rounded-3xl border bg-white p-7 shadow-xl sm:p-8">
        <Link
          to="/admin-login"
          className="text-sm font-bold text-blue-700"
        >
          <ArrowLeft size={15} className="mr-1 inline" /> Admin Login
        </Link>

        <div className="mt-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#173b78]">
            {success
              ? <CheckCircle2 size={27} />
              : <Lock size={27} />}
          </div>
          <h2 className="mt-4 text-2xl font-black text-[#172b50]">
            {success ? 'Password Updated' : 'Create New Password'}
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            {success
              ? 'Your password has been changed successfully. You can now sign in using your new password.'
              : 'Enter and confirm a new password for your account.'}
          </p>
        </div>

        {success ? (
          <button
            type="button"
            onClick={() => navigate('/admin-login', { replace: true })}
            className="mt-7 w-full rounded-xl bg-[#173b78] py-3.5 text-sm font-bold text-white hover:bg-blue-900"
          >
            Continue to Admin Login
          </button>
        ) : !isPasswordRecovery ? (
          <div className="mt-7">
            <div className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-800">
              This reset session is not valid or has expired. Please return to Admin Login and request a fresh password reset link.
            </div>
            <button
              type="button"
              onClick={() => navigate('/admin-login', { replace: true })}
              className="mt-5 w-full rounded-xl bg-[#173b78] py-3.5 text-sm font-bold text-white hover:bg-blue-900"
            >
              Back to Admin Login
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-7 space-y-4">
            <label className="block text-sm font-bold">
              New Password
              <span className="relative block">
                <Lock size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  minLength={8}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  className={`${inputClass} pl-10 pr-12`}
                  placeholder="Enter new password (min. 8 characters)"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(value => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>

            <label className="block text-sm font-bold">
              Confirm New Password
              <span className="relative block">
                <Lock size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  minLength={8}
                  type="password"
                  value={confirmPassword}
                  onChange={event => setConfirmPassword(event.target.value)}
                  className={`${inputClass} pl-10`}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                />
              </span>
            </label>

            {error && (
              <p className="rounded-xl bg-red-50 p-3 text-xs leading-5 text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#173b78] py-3.5 text-sm font-bold text-white hover:bg-blue-900 disabled:opacity-60"
            >
              {busy ? 'Updating Password...' : 'Update Password'}
            </button>
          </form>
        )}
      </div>
    </main>
  )
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" transform="translate(0 4)" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 37.95 46.98 31.85 46.98 24.55Z" />
      <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.88.93 7.55 2.56 10.78l7.97-6.19Z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.14 1.44-4.89 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
    </svg>
  )
}

function Dashboard({
  role, user, complaints, complaintsLoading, databaseError, onCreate, onUpdate,
}: {
  role: Role
  user: { id: string; name: string; role: Role } | null
  complaints: Complaint[]
  complaintsLoading: boolean
  databaseError: string
  onCreate?: (data: NewComplaint) => Promise<string>
  onUpdate?: (id: string, updater: (item: Complaint) => Complaint) => void
}) {
  const [showForm, setShowForm] = useState(false)
  const [search, setSearch] = useState('')
  const [assignedOnly, setAssignedOnly] = useState(false)
  const navigate = useNavigate()

  if (!user || user.role !== role) return <AccessRequired role={role} />

  const visible = complaints.filter(item => {
    if (role === 'Student') {
      return item.createdBy === user.name &&
        item.creatorRole === 'Student'
    }

    if (role === 'Staff') return true
    return true
  }).filter(item =>
    `${item.id} ${item.title} ${item.category} ${item.location?.campus ?? ''} ${item.location?.place ?? ''}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  )

  async function create(data: NewComplaint): Promise<string> {
    if (!onCreate) throw new Error('Complaint submission is unavailable.')
    return onCreate(data)
  }

  return (
    <main className="mx-auto min-h-[75vh] max-w-7xl px-5 py-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-blue-700">
            {role} Workspace
          </p>
          <h2 className="mt-2 text-3xl font-black text-[#172b50]">
            {role} Dashboard
          </h2>
          <p className="mt-2 text-sm text-slate-500">Welcome, {user.name}</p>
        </div>

        {role !== 'Admin' && (
          <button
            onClick={() => setShowForm(!showForm)}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#173b78] px-5 py-3 text-sm font-bold text-white"
          >
            <Plus size={17} /> Raise Complaint
          </button>
        )}
      </div>

      {databaseError && (
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <strong>Database notice:</strong> {databaseError}
        </div>
      )}

      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {statuses.slice(0, 4).map(status => (
          <div key={status} className="rounded-2xl border bg-white p-5">
            <p className="text-xs font-semibold text-slate-500">{status}</p>
            <p className="mt-3 text-3xl font-black text-[#172b50]">
              {visible.filter(c => c.status === status).length}
            </p>
          </div>
        ))}
      </div>

      {role !== 'Student' && (
        <div className="mt-7">
          <CampusComplaintMap
            complaints={complaints}
            onComplaintSelect={complaint =>
              navigate(`/complaint/${encodeURIComponent(complaint.id)}`)
            }
          />
        </div>
      )}

      {showForm && (
        <ComplaintForm
          onCancel={() => setShowForm(false)}
          onSubmit={create}
        />
      )}

      {role === 'Admin' && (
        <>
          <StaffRegistrationRequests />
          <AdminAssignments complaints={complaints} onUpdate={onUpdate!} />
        </>
      )}

      {role === 'Staff' && (
        <div className="mt-7 flex flex-wrap gap-2">
          <button
            onClick={() => setAssignedOnly(false)}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${!assignedOnly ? 'bg-[#173b78] text-white' : 'border bg-white'}`}
          >
            All Campus Complaints
          </button>
          <button
            onClick={() => setAssignedOnly(true)}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${assignedOnly ? 'bg-[#173b78] text-white' : 'border bg-white'}`}
          >
            Assigned to Me (Preview)
          </button>
        </div>
      )}

      <section className="mt-7 overflow-hidden rounded-2xl border bg-white">
        <div className="flex flex-col justify-between gap-3 border-b p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-black text-[#172b50]">
              {role === 'Admin'
                ? 'All Campus Complaints'
                : role === 'Staff'
                  ? 'Campus Complaints'
                  : 'My Complaints'}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Select a complaint to see its details, location and activity timeline.
            </p>
          </div>

          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search complaints"
              className="rounded-lg border py-2 pl-9 pr-3 text-sm"
            />
          </div>
        </div>

        {complaintsLoading ? (
          <div className="p-12 text-center">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-100 border-t-[#173b78]" />
            <p className="mt-3 text-sm text-slate-500">Loading complaints...</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="p-12 text-center">
            <ClipboardList className="mx-auto text-slate-300" size={35} />
            <p className="mt-3 font-bold text-slate-600">No complaints found</p>
            <p className="mt-1 text-xs text-slate-400">
              Submitted complaints will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y">
            {visible
              .filter(item => {
                if (role === 'Staff' && assignedOnly) {
                  return item.assignedTo === user.name
                }
                return true
              })
              .map(item => (
                <Link
                  key={item.id}
                  to={`/complaint/${encodeURIComponent(item.id)}`}
                  className="flex flex-col justify-between gap-3 p-5 hover:bg-blue-50 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-xs font-bold text-blue-700">{item.id}</p>
                    <h4 className="mt-1 font-bold text-[#172b50]">{item.title}</h4>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.category} · {item.createdAt}
                    </p>

                    {role !== 'Student' && (
                      <p className="mt-1 text-xs text-slate-500">
                        Raised by: {item.createdBy}
                      </p>
                    )}

                    {item.location && (
                      <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-blue-700">
                        <MapPin size={13} />
                        {item.location.place}, {item.location.campus}
                      </p>
                    )}

                    {item.imagePath && (
                      <p className="mt-1 text-xs font-semibold text-emerald-700">
                        <ImagePlus size={12} className="mr-1 inline" />
                        Photo attached
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={item.status} />
                    <ChevronRight size={17} className="text-slate-400" />
                  </div>
                </Link>
              ))}
          </div>
        )}
      </section>

      <p className="mt-5 text-xs text-slate-400">
        Complaint submission, image upload, personal complaint listing,
        saved location and submission timeline are connected to Supabase.
        Assignment and status updates are currently local preview features.
      </p>
    </main>
  )
}

function StaffRegistrationRequests() {
  const [requests, setRequests] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadRequests() {
    setLoading(true)
    setError('')

    const { data, error: loadError } = await supabase
      .from('staff_registration_requests')
      .select('id, full_name, mobile, status, created_at')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })

    if (loadError) {
      setError(loadError.message)
      setRequests([])
    } else {
      setRequests(data ?? [])
    }

    setLoading(false)
  }

  useEffect(() => {
    void loadRequests()
  }, [])

  async function reviewRequest(id: string, decision: 'approve' | 'reject') {
    const actionLabel = decision === 'approve' ? 'approve' : 'reject'

    if (!window.confirm(`Are you sure you want to ${actionLabel} this Staff registration?`)) {
      return
    }

    setBusyId(id)
    setError('')
    setNotice('')

    try {
      const { error: reviewError } = await supabase.rpc(
        'review_staff_registration',
        {
          p_request_id: id,
          p_decision: decision,
        },
      )

      if (reviewError) throw reviewError

      setNotice(
        decision === 'approve'
          ? 'Staff registration approved successfully.'
          : 'Staff registration rejected.',
      )

      await loadRequests()
    } catch (err) {
      setError(getAuthError(err))
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="mt-7 rounded-2xl border bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Users size={20} className="text-blue-700" />
            <h3 className="font-black text-[#172b50]">
              Staff Registration Requests
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Review and approve staff accounts before they can access the Staff Portal.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadRequests()}
          disabled={loading}
          className="rounded-lg border px-3 py-2 text-xs font-bold hover:bg-slate-50 disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {error && (
        <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-700">
          {error}
        </p>
      )}

      {notice && (
        <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">
          {notice}
        </p>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-400">
          Loading registration requests...
        </p>
      ) : requests.length === 0 ? (
        <div className="py-8 text-center">
          <Clock size={28} className="mx-auto text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-500">
            No pending Staff registration requests.
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {requests.map(request => (
            <div
              key={request.id}
              className="flex flex-col justify-between gap-4 rounded-xl border p-4 sm:flex-row sm:items-center"
            >
              <div>
                <p className="font-bold text-[#172b50]">{request.full_name}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Mobile: {request.mobile}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Requested: {formatDatabaseTime(request.created_at)}
                </p>
                <span className="mt-2 inline-block rounded-full bg-amber-50 px-3 py-1 text-[10px] font-bold text-amber-700">
                  Pending approval
                </span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busyId !== ''}
                  onClick={() => void reviewRequest(request.id, 'approve')}
                  className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <UserCheck size={15} />
                  {busyId === request.id ? 'Processing...' : 'Approve'}
                </button>
                <button
                  type="button"
                  disabled={busyId !== ''}
                  onClick={() => void reviewRequest(request.id, 'reject')}
                  className="flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  <UserX size={15} /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function ComplaintForm({
  onCancel, onSubmit,
}: {
  onCancel: () => void
  onSubmit: (data: NewComplaint) => Promise<string>
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState(categories[0])
  const [priority, setPriority] = useState<Priority>('Medium')
  const [image, setImage] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState('')
  const [location, setLocation] = useState<CampusLocation | null>(null)
  const [mapKey, setMapKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [successId, setSuccessId] = useState('')

  useEffect(() => {
    if (!image) {
      setImagePreview('')
      return
    }

    const previewUrl = URL.createObjectURL(image)
    setImagePreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [image])

  function handleImageChange(file: File | null) {
    setError('')
    setImage(null)
    if (!file) return

    const validationError = validateComplaintImage(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setImage(file)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setSuccessId('')

    if (!location) {
      setError('Please select the exact complaint location on the campus map.')
      return
    }

    setBusy(true)

    try {
      const trackingId = await onSubmit({
        title,
        description,
        category,
        priority,
        image,
        location,
      })

      setSuccessId(trackingId)
      setTitle('')
      setDescription('')
      setCategory(categories[0])
      setPriority('Medium')
      setImage(null)
      setLocation(null)
      setMapKey(old => old + 1)
    } catch (err) {
      console.error('Submit complaint error:', err)
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to submit complaint. Please try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-7 rounded-2xl border bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-black text-[#172b50]">New Complaint</h3>
        <button onClick={onCancel} type="button"><X size={19} /></button>
      </div>

      {successId && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 size={18} /> Complaint submitted successfully!
          </div>
          <p className="mt-2">
            Your tracking ID is <strong>{successId}</strong>
          </p>
          <p className="mt-1 text-xs">
            Your selected campus location has also been saved.
          </p>
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={submit} className="mt-5 grid gap-4 md:grid-cols-2">
        <label className="text-sm font-bold">
          Complaint Title
          <input
            required maxLength={150} value={title}
            onChange={e => setTitle(e.target.value)}
            className={inputClass}
            placeholder="Enter complaint title"
          />
        </label>

        <label className="text-sm font-bold">
          Category
          <select
            value={category}
            onChange={e => setCategory(e.target.value)}
            className={inputClass}
          >
            {categories.map(c => <option key={c}>{c}</option>)}
          </select>
        </label>

        <label className="text-sm font-bold">
          Priority
          <select
            value={priority}
            onChange={e => setPriority(e.target.value as Priority)}
            className={inputClass}
          >
            {priorities.map(p => <option key={p}>{p}</option>)}
          </select>
        </label>

        <label className="text-sm font-bold md:col-span-2">
          Description
          <textarea
            required rows={4} maxLength={5000} value={description}
            onChange={e => setDescription(e.target.value)}
            className={inputClass}
            placeholder="Describe the issue in detail..."
          />
        </label>

        <div className="md:col-span-2">
          <div className="mb-3">
            <h4 className="text-sm font-bold text-[#172b50]">
              Select Exact Complaint Location
            </h4>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Select the campus, choose the facility and click the exact spot
              on the map where the problem is located.
            </p>
          </div>

          <CampusMap
            key={mapKey}
            initialCampus="Paralakhemundi"
            onLocationSelect={setLocation}
          />

          {location ? (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-start gap-2">
                <MapPin size={19} className="mt-0.5 shrink-0 text-emerald-700" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-emerald-800">
                    Complaint location selected
                  </p>
                  <p className="mt-1 text-sm text-emerald-800">
                    {location.place}, {location.campus}
                  </p>
                  <p className="mt-1 break-all text-xs text-emerald-700">
                    Latitude: {location.latitude} · Longitude: {location.longitude}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLocation(null)}
                disabled={busy}
                className="mt-3 text-xs font-bold text-red-700 hover:underline"
              >
                Remove selected location
              </button>
            </div>
          ) : (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
              Please select a location on the map before submitting your complaint.
            </p>
          )}
        </div>

        <div className="md:col-span-2">
          <label className="block text-sm font-bold">
            Attach Complaint Photo
            <div className="mt-2 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-7 text-center transition hover:border-blue-400 hover:bg-blue-50">
              <ImagePlus size={30} className="text-blue-700" />
              <span className="mt-2 text-sm font-bold text-slate-700">
                Click to select an image
              </span>
              <span className="mt-1 text-xs text-slate-400">
                JPG, PNG or WEBP · Maximum 5 MB
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={busy}
                onChange={e => handleImageChange(e.target.files?.[0] ?? null)}
              />
            </div>
          </label>

          {image && (
            <div className="mt-4 rounded-xl border p-3">
              {imagePreview && (
                <img
                  src={imagePreview}
                  alt="Selected complaint"
                  className="max-h-64 w-full rounded-lg object-contain"
                />
              )}
              <div className="mt-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{image.name}</p>
                  <p className="text-xs text-slate-400">
                    {(image.size / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setImage(null)}
                  className="rounded-lg border p-2 text-red-600 hover:bg-red-50"
                  aria-label="Remove selected image"
                >
                  <X size={17} />
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 md:col-span-2">
          <button
            disabled={busy}
            className="rounded-xl bg-[#173b78] px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Uploading & Submitting...' : 'Submit Complaint'}
          </button>
        </div>
      </form>
    </section>
  )
}

function AdminAssignments({
  complaints, onUpdate,
}: {
  complaints: Complaint[]
  onUpdate: (id: string, updater: (item: Complaint) => Complaint) => void
}) {
  return (
    <section className="mt-7 rounded-2xl border bg-white p-5">
      <h3 className="font-black text-[#172b50]">Complaint Assignment Preview</h3>
      <p className="mt-1 text-xs text-slate-500">
        These assignment changes are currently temporary and are not saved to Supabase.
      </p>

      {complaints.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">
          No complaints visible to this account.
        </p>
      ) : (
        <div className="mt-5 space-y-3">
          {complaints.map(item => (
            <div key={item.id} className="grid gap-3 rounded-xl border p-3 md:grid-cols-3">
              <div>
                <p className="text-xs font-bold text-blue-700">{item.id}</p>
                <p className="mt-1 text-sm font-bold">{item.title}</p>
                <p className="text-xs text-slate-400">Raised by {item.createdBy}</p>
                {item.location && (
                  <p className="mt-1 text-xs text-blue-700">
                    <MapPin size={12} className="mr-1 inline" />
                    {item.location.place}, {item.location.campus}
                  </p>
                )}
              </div>

              <select
                value={item.department}
                onChange={e => onUpdate(item.id, c => {
                  const time = getTime()
                  return {
                    ...c,
                    department: e.target.value,
                    status: c.status === 'Pending' ? 'Assigned' : c.status,
                    timeline: [...c.timeline, {
                      id: `${Date.now()}`,
                      title: 'Department assigned',
                      detail: `Assigned to ${e.target.value}`,
                      actor: 'Admin',
                      at: time,
                    }],
                  }
                })}
                className="rounded-lg border px-3 py-2 text-xs"
              >
                <option>Not assigned</option>
                {departments.map(d => <option key={d}>{d}</option>)}
              </select>

              <input
                placeholder="Staff member name"
                defaultValue={item.assignedTo === 'Not assigned' ? '' : item.assignedTo}
                onBlur={e => {
                  const value = e.target.value.trim()
                  if (!value || value === item.assignedTo) return

                  onUpdate(item.id, c => {
                    const time = getTime()
                    return {
                      ...c,
                      assignedTo: value,
                      status: c.status === 'Pending' ? 'Assigned' : c.status,
                      timeline: [...c.timeline, {
                        id: `${Date.now()}`,
                        title: 'Staff member assigned',
                        detail: `Assigned to ${value}`,
                        actor: 'Admin',
                        at: time,
                      }],
                    }
                  })
                }}
                className="rounded-lg border px-3 py-2 text-xs"
              />

              <select
                value={item.status}
                onChange={e => onUpdate(item.id, c => {
                  const time = getTime()
                  const status = e.target.value as Status
                  return {
                    ...c,
                    status,
                    timeline: [...c.timeline, {
                      id: `${Date.now()}`,
                      title: `Status changed to ${status}`,
                      detail: 'Status updated by Admin.',
                      actor: 'Admin',
                      at: time,
                    }],
                  }
                })}
                className="rounded-lg border px-3 py-2 text-xs"
              >
                {statuses.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function ComplaintDetail({
  complaints, complaintsLoading, user, onUpdate,
}: {
  complaints: Complaint[]
  complaintsLoading: boolean
  user: { name: string; role: Role } | null
  onUpdate: (id: string, updater: (item: Complaint) => Complaint) => void
}) {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [remark, setRemark] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [imageError, setImageError] = useState('')
  const decodedId = decodeURIComponent(id)
  const item = complaints.find(c => c.id === decodedId)

  useEffect(() => {
    let active = true

    async function loadImage() {
      setImageUrl('')
      setImageError('')
      if (!item?.imagePath) return

      try {
        const url = await getComplaintImageUrl(item.imagePath)
        if (active) setImageUrl(url)
      } catch (error) {
        console.error('Complaint image loading error:', error)
        if (active) setImageError('Unable to load this complaint image.')
      }
    }

    void loadImage()
    return () => { active = false }
  }, [item?.imagePath])

  if (complaintsLoading) {
    return (
      <main className="min-h-[70vh] p-12 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-100 border-t-[#173b78]" />
        <p className="mt-3 text-sm text-slate-500">Loading complaint...</p>
      </main>
    )
  }

  if (!item) {
    return (
      <main className="min-h-[70vh] p-12 text-center">
        <h2 className="font-bold">Complaint not found.</h2>
        <p className="mt-2 text-sm text-slate-500">
          This complaint may not belong to the currently logged-in account.
        </p>
        <button onClick={() => navigate(-1)} className="mt-4 text-blue-700">
          Go Back
        </button>
      </main>
    )
  }

  const canUpdate =
    user?.role === 'Admin' ||
    (
      user?.role === 'Staff' &&
      (item.assignedTo === user.name || item.createdBy === user.name)
    )

  const itemId = item.id

  function updateStatus(status: Status) {
    onUpdate(itemId, c => ({
      ...c,
      status,
      timeline: [...c.timeline, {
        id: `${Date.now()}`,
        title: `Status changed to ${status}`,
        detail: 'Complaint work status updated.',
        actor: user?.name ?? 'User',
        at: getTime(),
      }],
    }))
  }

  function addRemark(event: FormEvent) {
    event.preventDefault()
    if (!remark.trim()) return

    onUpdate(itemId, c => ({
      ...c,
      timeline: [...c.timeline, {
        id: `${Date.now()}`,
        title: 'Work update added',
        detail: remark.trim(),
        actor: user?.name ?? 'User',
        at: getTime(),
      }],
    }))
    setRemark('')
  }

  return (
    <main className="mx-auto min-h-[75vh] max-w-5xl px-5 py-10">
      <button
        onClick={() => navigate(-1)}
        className="mb-5 flex items-center gap-2 text-sm font-bold text-blue-700"
      >
        <ArrowLeft size={16} /> Back to Dashboard
      </button>

      <section className="rounded-2xl border bg-white p-6">
        <p className="text-xs font-bold text-blue-700">{item.id}</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-black text-[#172b50]">{item.title}</h2>
          <StatusBadge status={item.status} />
        </div>
        <p className="mt-3 text-xs text-slate-500">
          {item.category} · Submitted by {item.createdBy} · {item.createdAt}
        </p>
        <p className="mt-6 whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-600">
          {item.description}
        </p>

        {item.imagePath && (
          <div className="mt-5">
            <h3 className="mb-3 text-sm font-bold text-[#172b50]">
              Attached Complaint Photo
            </h3>

            {imageUrl ? (
              <img
                src={imageUrl}
                alt="Complaint attachment"
                className="max-h-[500px] w-full rounded-xl border bg-slate-50 object-contain"
              />
            ) : imageError ? (
              <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {imageError}
              </p>
            ) : (
              <p className="text-sm text-slate-400">Loading image...</p>
            )}
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Info label="Priority" value={item.priority} />
          <Info label="Department" value={item.department} />
          <Info label="Assigned Staff" value={item.assignedTo} />
        </div>
      </section>

      <section className="mt-5 rounded-2xl border bg-white p-6">
        <div className="flex items-center gap-2">
          <MapPin className="text-blue-700" size={21} />
          <h3 className="text-lg font-black text-[#172b50]">
            Complaint Location
          </h3>
        </div>

        {item.location ? (
          <>
            <div className="mt-4 rounded-xl bg-blue-50 p-4">
              <p className="font-bold text-[#173b78]">
                {item.location.place}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {item.location.campus} Campus
              </p>
              <p className="mt-2 break-all text-xs text-slate-500">
                Latitude: {item.location.latitude} · Longitude: {item.location.longitude}
              </p>
            </div>

            <div className="mt-5">
              <div className="mb-3 flex items-center gap-2">
                <Navigation size={18} className="text-blue-700" />
                <h4 className="font-bold text-[#172b50]">
                  Get Directions
                </h4>
              </div>
              <p className="mb-3 text-xs leading-5 text-slate-500">
                Directions will start from the current GPS location of the
                logged-in user and end at this saved complaint location.
                Allow location access when your browser asks.
              </p>

              <ComplaintRouteMap
                latitude={item.location.latitude}
                longitude={item.location.longitude}
                place={item.location.place}
                campus={item.location.campus}
              />
            </div>
          </>
        ) : (
          <div className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
            No saved map location is available for this complaint. Older
            complaints submitted before location integration will not have
            coordinates.
          </div>
        )}
      </section>

      {canUpdate && (
        <section className="mt-5 rounded-2xl border bg-white p-6">
          <h3 className="font-black text-[#172b50]">Update Work Preview</h3>
          <p className="mt-1 text-xs text-amber-700">
            These updates are temporary and will not be saved permanently yet.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {(['Assigned', 'In Progress', 'Resolved'] as Status[]).map(s => (
              <button
                key={s}
                onClick={() => updateStatus(s)}
                className="rounded-lg border px-3 py-2 text-xs font-bold hover:bg-blue-50"
              >
                {s}
              </button>
            ))}
          </div>

          <form onSubmit={addRemark} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              value={remark}
              onChange={e => setRemark(e.target.value)}
              placeholder="Add work remarks or progress update"
              className="flex-1 rounded-lg border px-3 py-3 text-sm"
            />
            <button className="rounded-lg bg-[#173b78] px-5 py-3 text-xs font-bold text-white">
              Add Update
            </button>
          </form>
        </section>
      )}

      <section className="mt-5 rounded-2xl border bg-white p-6">
        <div className="flex items-center gap-2">
          <Activity className="text-blue-700" size={21} />
          <h3 className="text-lg font-black text-[#172b50]">
            Complaint Activity Timeline
          </h3>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Saved complaint history with date, time, action and updated-by details.
        </p>

        <div className="mt-7 space-y-6">
          {item.timeline.length === 0 ? (
            <p className="text-sm text-slate-400">
              No saved activity events are available for this complaint yet.
            </p>
          ) : (
            item.timeline.map((event, index) => (
              <div key={event.id} className="flex gap-4">
                <div className="flex w-4 shrink-0 justify-center">
                  <span className={`mt-1 h-3 w-3 rounded-full ${index === 0 ? 'bg-blue-600' : 'bg-emerald-500'}`} />
                </div>
                <div className="flex-1">
                  <div className="flex flex-col justify-between gap-1 sm:flex-row">
                    <h4 className="text-sm font-bold">{event.title}</h4>
                    <span className="text-xs text-slate-400">{event.at}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">{event.detail}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Updated by {event.actor}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <p className="mt-4 text-xs text-slate-400">
        Complaint details, image path, saved location and activity history
        are loaded from Supabase. Admin and staff status updates remain preview-only.
      </p>
    </main>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4">
      <p className="text-xs font-bold uppercase text-slate-400">{label}</p>
      <p className="mt-2 text-sm font-semibold">{value}</p>
    </div>
  )
}

function AccessRequired({ role }: { role: Role }) {
  return (
    <main className="flex min-h-[65vh] flex-col items-center justify-center px-5 text-center">
      <AlertTriangle size={32} className="text-amber-600" />
      <h2 className="mt-4 text-xl font-black">{role} login required</h2>
      <p className="mt-2 text-sm text-slate-500">
        Sign in to access this dashboard.
      </p>
      <Link
        to={`/${role.toLowerCase()}-login`}
        className="mt-5 rounded-xl bg-[#173b78] px-5 py-3 text-sm font-bold text-white"
      >
        Go to Login
      </Link>
    </main>
  )
}

export default App
