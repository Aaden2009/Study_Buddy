import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, ScatterChart, Scatter, Cell
} from 'recharts';
import { 
  Timer, BookOpen, GraduationCap, HelpCircle, Target, 
  Volume2, VolumeX, Play, Pause, RotateCcw, 
  ChevronRight, ChevronLeft, CheckCircle2, XCircle,
  Brain, Send, Sparkles, Share2, LogIn, LogOut, User as UserIcon,
  Menu, X, Plus, Trash2, ExternalLink, AlertTriangle, Upload, Music,
  Sun, Moon, Calculator, History, Mic, Square, Radio, FileAudio, Youtube, Bookmark, Library
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { auth, db, storage, login, logout, handleFirestoreError, OperationType } from './firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, onSnapshot, setDoc, collection, addDoc, updateDoc, deleteDoc, query, where, serverTimestamp, increment, orderBy } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { UserProfile, Note, WeakQuestion, FocusSession, View, Question, CustomSound, TutorSession, Resource } from './types';
import { SoundEngine } from './audioEngine';
import { detectSubject, getTutorResponse, generateQuestionsFromNotes, generateTestQuestions, generateQuizFromNotes, generateNotesFromAudio, generateNotesFromTopic } from './geminiService';
import { GraphingCalculator } from './components/GraphingCalculator';
import { parseDocument } from './lib/documentParser';

// --- Error Boundary ---
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, errorInfo: string }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, errorInfo: '' };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, errorInfo: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4 bg-red-50 dark:bg-red-900/10">
          <Card className="max-w-md p-8 text-center border-red-200 dark:border-red-900/50">
            <AlertTriangle size={48} className="text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-red-900 dark:text-red-400 mb-2">Something went wrong</h2>
            <p className="text-sm text-red-700 dark:text-red-300/80 mb-6">{this.state.errorInfo}</p>
            <Button onClick={() => window.location.reload()} variant="danger">Reload Application</Button>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- Utility Functions ---
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function shuffleArray<T>(array: T[]): T[] {
  const newArray = [...array];
  for (let i = newArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
  }
  return newArray;
}

// --- Components ---

function LoadingSpinner({ size = 24, className }: { size?: number, className?: string }) {
  return (
    <div className={cn("animate-spin text-primary", className)}>
      <RotateCcw size={size} />
    </div>
  );
}

function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn("animate-pulse bg-gray-200 dark:bg-white/5 rounded-xl", className)} />
  );
}

const Button = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger', size?: 'sm' | 'md' | 'lg' }>(
  ({ className, variant = 'primary', size = 'md', ...props }, ref) => {
    const variants = {
      primary: 'bg-primary text-white hover:bg-primary-hover shadow-sm',
      secondary: 'bg-teal-500 text-white hover:bg-teal-600 shadow-sm dark:bg-teal-600 dark:hover:bg-teal-700',
      ghost: 'bg-transparent hover:bg-black/5 text-gray-600 dark:text-gray-300 dark:hover:bg-white/5',
      danger: 'bg-red-500 text-white hover:bg-red-600 shadow-sm dark:bg-red-600 dark:hover:bg-red-700',
    };
    const sizes = {
      sm: 'px-3 py-1.5 text-sm',
      md: 'px-4 py-2',
      lg: 'px-6 py-3 text-lg',
    };
    return (
      <button
        ref={ref}
        className={cn('inline-flex items-center justify-center rounded-xl font-medium transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none', variants[variant], sizes[size], className)}
        {...props}
      />
    );
  }
);

const Card = ({ children, className, onClick }: { children: React.ReactNode, className?: string, onClick?: () => void }) => (
  <div 
    onClick={onClick}
    className={cn('bg-white dark:bg-card-dark rounded-2xl border border-black/5 dark:border-white/5 shadow-sm overflow-hidden', className, onClick && 'cursor-pointer')}
  >
    {children}
  </div>
);

// --- Graph Component ---
const GraphComponent = ({ data }: { data: string }) => {
  try {
    const parsed = JSON.parse(data);
    const { type, title, data: chartData } = parsed;

    return (
      <div className="my-4 p-4 bg-white dark:bg-black/20 rounded-xl border border-black/5 dark:border-white/5">
        {title && <h4 className="text-sm font-bold mb-4 text-center">{title}</h4>}
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {type === 'bar' ? (
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={0.1} />
                <XAxis dataKey="x" stroke="currentColor" opacity={0.5} fontSize={12} />
                <YAxis stroke="currentColor" opacity={0.5} fontSize={12} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'rgba(0,0,0,0.8)', border: 'none', borderRadius: '8px', color: '#fff' }}
                  itemStyle={{ color: '#fff' }}
                />
                <Bar dataKey="y" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
              </BarChart>
            ) : type === 'scatter' ? (
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.1} />
                <XAxis type="number" dataKey="x" stroke="currentColor" opacity={0.5} fontSize={12} />
                <YAxis type="number" dataKey="y" stroke="currentColor" opacity={0.5} fontSize={12} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'rgba(0,0,0,0.8)', border: 'none', borderRadius: '8px', color: '#fff' }}
                  itemStyle={{ color: '#fff' }}
                />
                <Scatter name={title} data={chartData} fill="var(--color-primary)" />
              </ScatterChart>
            ) : (
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" opacity={0.1} />
                <XAxis dataKey="x" stroke="currentColor" opacity={0.5} fontSize={12} />
                <YAxis stroke="currentColor" opacity={0.5} fontSize={12} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'rgba(0,0,0,0.8)', border: 'none', borderRadius: '8px', color: '#fff' }}
                  itemStyle={{ color: '#fff' }}
                />
                <Line type="monotone" dataKey="y" stroke="var(--color-primary)" strokeWidth={3} dot={{ r: 4, fill: 'var(--color-primary)' }} activeDot={{ r: 6 }} />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
    );
  } catch (e) {
    return <pre className="text-xs text-red-500">Invalid graph data</pre>;
  }
};

// --- Logo Component ---
const Logo = () => {
  const [error, setError] = useState(false);
  
  if (error) {
    return <GraduationCap size={24} />;
  }

  return (
    <img 
      src="/logo.png" 
      alt="Logo" 
      className="w-full h-full object-cover"
      onError={() => setError(true)}
    />
  );
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [currentView, setCurrentView] = useState<View>('home');
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [weakQuestionsCount, setWeakQuestionsCount] = useState(0);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('theme') === 'dark' || 
             (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    }
    return false;
  });
  const [showCalculator, setShowCalculator] = useState(false);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  // Sound Engine
  const soundEngine = useRef<SoundEngine | null>(null);
  useEffect(() => {
    soundEngine.current = new SoundEngine();
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      setWeakQuestionsCount(0);
      return;
    }

    // Listen to profile
    const profileRef = doc(db, 'users', user.uid);
    const unsubProfile = onSnapshot(profileRef, (doc) => {
      if (doc.exists()) {
        setProfile(doc.data() as UserProfile);
      } else {
        // Initialize profile
        const newProfile: UserProfile = {
          uid: user.uid,
          displayName: user.displayName || 'Student',
          email: user.email || '',
          totalFocusMinutes: 0,
          masteredQuestionsCount: 0,
          createdAt: new Date().toISOString(),
        };
        setDoc(profileRef, newProfile).catch(e => handleFirestoreError(e, OperationType.CREATE, 'users'));
      }
    }, (e) => handleFirestoreError(e, OperationType.GET, 'users'));

    // Listen to weak questions count
    const weakRef = collection(db, 'users', user.uid, 'weakQuestions');
    const unsubWeak = onSnapshot(weakRef, (snap) => {
      setWeakQuestionsCount(snap.size);
    }, (e) => handleFirestoreError(e, OperationType.GET, 'weakQuestions'));

    return () => {
      unsubProfile();
      unsubWeak();
    };
  }, [user]);

  const renderView = () => {
    switch (currentView) {
      case 'home': return <HomeView />;
      case 'focus': return <FocusView user={user} soundEngine={soundEngine.current!} />;
      case 'notes': return <NotesView user={user} />;
      case 'test-prep': return <TestPrepView user={user} />;
      case 'homework-help': return <HomeworkHelpView user={user} />;
      case 'targeted-practice': return <TargetedPracticeView user={user} />;
      default: return <HomeView />;
    }
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-bg-cream dark:bg-bg-dark flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 flex items-center justify-center text-primary animate-pulse">
            <GraduationCap size={48} />
          </div>
          <p className="text-sm font-bold text-gray-500 animate-pulse">Initializing Study Buddy...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-cream dark:bg-bg-dark text-gray-900 dark:text-gray-100 font-sans transition-colors duration-300">
      {/* Navigation */}
      {/* Top Navigation - Hidden on mobile, shown on sm+ */}
      <nav className="sticky top-0 z-50 bg-white/80 dark:bg-bg-dark/80 backdrop-blur-md border-b border-black/5 dark:border-white/5 px-4 py-3 hidden sm:block">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <button 
            onClick={() => setCurrentView('home')}
            className="flex items-center gap-3 hover:opacity-80 transition-opacity"
          >
            <div className="w-10 h-10 flex items-center justify-center text-primary overflow-hidden">
              <Logo />
            </div>
            <span className="text-xl font-bold tracking-tight">Study Buddy</span>
          </button>

          <div className="flex items-center gap-4">
            <NavButton active={currentView === 'focus'} onClick={() => setCurrentView('focus')} icon={<Timer size={20} />} label="Focus" />
            <NavButton active={currentView === 'notes'} onClick={() => setCurrentView('notes')} icon={<BookOpen size={20} />} label="Notes" />
            <NavButton active={currentView === 'test-prep'} onClick={() => setCurrentView('test-prep')} icon={<GraduationCap size={20} />} label="Tests" />
            <NavButton active={currentView === 'homework-help'} onClick={() => setCurrentView('homework-help')} icon={<HelpCircle size={20} />} label="Tutor" />
            <NavButton 
              active={currentView === 'targeted-practice'} 
              onClick={() => setCurrentView('targeted-practice')} 
              icon={<Target size={20} />} 
              label="Practice" 
              badge={weakQuestionsCount > 0 ? weakQuestionsCount : undefined}
            />
          </div>

          <div className="flex items-center gap-2">
            <button 
              onClick={() => setShowCalculator(!showCalculator)}
              className={cn(
                "p-2 rounded-full transition-all",
                showCalculator ? "bg-primary text-white shadow-lg shadow-primary/20" : "hover:bg-black/5 dark:hover:bg-white/5 text-gray-500 dark:text-gray-400"
              )}
              title="Graphing Calculator"
            >
              <Calculator size={20} />
            </button>
            <button 
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-full transition-colors text-gray-500 dark:text-gray-400"
              title={isDarkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {isDarkMode ? <Sun size={20} className="text-yellow-500" /> : <Moon size={20} className="text-slate-700" />}
            </button>
            {user ? (
              <div className="flex items-center gap-2">
                <div className="hidden md:block text-right">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">Welcome back,</p>
                  {profile ? (
                    <p className="text-sm font-bold">{profile.displayName}</p>
                  ) : (
                    <Skeleton className="w-20 h-4 mt-1" />
                  )}
                </div>
                <button onClick={logout} className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-full transition-colors">
                  <LogOut size={20} className="text-gray-500 dark:text-gray-400" />
                </button>
              </div>
            ) : (
              <Button onClick={login} size="sm" className="gap-2">
                <LogIn size={18} />
                <span>Sign In</span>
              </Button>
            )}
          </div>
        </div>
      </nav>

      {/* Mobile Header - Shown only on mobile */}
      <nav className="sticky top-0 z-50 bg-white/80 dark:bg-bg-dark/80 backdrop-blur-md border-b border-black/5 dark:border-white/5 px-4 py-3 sm:hidden flex items-center justify-between">
        <button 
          onClick={() => setCurrentView('home')}
          className="flex items-center gap-2"
        >
          <div className="w-8 h-8 flex items-center justify-center text-primary overflow-hidden">
            <Logo />
          </div>
          <span className="text-lg font-bold tracking-tight">Study Buddy</span>
        </button>
        <div className="flex items-center gap-1">
          <button 
            onClick={() => setShowCalculator(!showCalculator)}
            className={cn(
              "p-2 rounded-full transition-all",
              showCalculator ? "bg-primary text-white shadow-lg shadow-primary/20" : "text-gray-500 dark:text-gray-400"
            )}
          >
            <Calculator size={20} />
          </button>
          <button 
            onClick={() => setIsDarkMode(!isDarkMode)}
            className="p-2 text-gray-500 dark:text-gray-400"
          >
            {isDarkMode ? <Sun size={20} className="text-yellow-500" /> : <Moon size={20} className="text-slate-700" />}
          </button>
          {user ? (
            <button onClick={logout} className="p-2 text-gray-500 dark:text-gray-400">
              <LogOut size={20} />
            </button>
          ) : (
            <button onClick={login} className="p-2 text-primary">
              <LogIn size={20} />
            </button>
          )}
        </div>
      </nav>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 pb-24 sm:pb-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentView}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            {renderView()}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 bg-white/90 dark:bg-bg-dark/90 backdrop-blur-lg border-t border-black/5 dark:border-white/5 p-2 sm:hidden flex items-center justify-around">
        <NavButton active={currentView === 'focus'} onClick={() => setCurrentView('focus')} icon={<Timer size={20} />} label="Focus" />
        <NavButton active={currentView === 'notes'} onClick={() => setCurrentView('notes')} icon={<BookOpen size={20} />} label="Notes" />
        <NavButton active={currentView === 'test-prep'} onClick={() => setCurrentView('test-prep')} icon={<GraduationCap size={20} />} label="Tests" />
        <NavButton active={currentView === 'homework-help'} onClick={() => setCurrentView('homework-help')} icon={<HelpCircle size={20} />} label="Tutor" />
        <NavButton 
          active={currentView === 'targeted-practice'} 
          onClick={() => setCurrentView('targeted-practice')} 
          icon={<Target size={20} />} 
          label="Practice" 
          badge={weakQuestionsCount > 0 ? weakQuestionsCount : undefined}
        />
      </nav>

      {/* Footer / Stats */}
      {user && profile && (
        <div className="fixed bottom-4 right-4 z-40 hidden md:block">
          <Card className="p-3 flex items-center gap-4 bg-white/90 dark:bg-card-dark/90 backdrop-blur-sm">
            <div className="flex items-center gap-2">
              <Timer size={16} className="text-primary" />
              <span className="text-sm font-bold">{profile.totalFocusMinutes}m focused</span>
            </div>
            <div className="w-px h-4 bg-black/10 dark:bg-white/10" />
            <div className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-teal-500" />
              <span className="text-sm font-bold">{profile.masteredQuestionsCount} mastered</span>
            </div>
          </Card>
        </div>
      )}

      <AnimatePresence>
        {showCalculator && (
          <GraphingCalculator onClose={() => setShowCalculator(false)} />
        )}
      </AnimatePresence>
    </div>
  );
}

function NavButton({ active, onClick, icon, label, badge }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string, badge?: number }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'relative flex flex-col sm:flex-row items-center gap-1 sm:gap-2 px-3 py-2 rounded-xl transition-all',
        active ? 'bg-primary/10 text-primary' : 'text-gray-500 dark:text-gray-400 hover:bg-black/5 dark:hover:bg-white/5'
      )}
    >
      {icon}
      <span className="text-[10px] sm:text-sm font-medium">{label}</span>
      {badge !== undefined && (
        <span className="absolute -top-1 -right-1 sm:static bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center">
          {badge}
        </span>
      )}
    </button>
  );
}

// --- Home View ---

function HomeView() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center text-center space-y-8 px-4">
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5 }}
        className="w-24 h-24 sm:w-32 sm:h-32 text-primary"
      >
        <Logo />
      </motion.div>
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2, duration: 0.5 }}
        className="space-y-4"
      >
        <h1 className="text-4xl sm:text-6xl font-black tracking-tighter">Study Buddy</h1>
        <p className="text-lg sm:text-xl text-gray-500 dark:text-gray-400 max-w-md mx-auto font-medium">
          Your all-in-one companion for focus, notes, and academic success.
        </p>
      </motion.div>
    </div>
  );
}

// --- Focus View ---

const SOUNDS = [
  { id: 'rain', label: 'Rain', type: 'rain' },
  { id: 'wind', label: 'Wind', type: 'wind' },
  { id: 'ocean', label: 'Ocean', type: 'ocean' },
  { id: 'forest', label: 'Forest', type: 'forest' },
  { id: 'fireplace', label: 'Fireplace', type: 'fireplace' },
  { id: 'cafe', label: 'Café', type: 'cafe' },
  { id: 'thunder', label: 'Thunder', type: 'thunder' },
  { id: 'typing', label: 'Typing', type: 'typing' },
  { id: 'white', label: 'White Noise', type: 'white' },
  { id: 'brown', label: 'Brown Noise', type: 'brown' },
];

function FocusView({ user, soundEngine }: { user: User | null, soundEngine: SoundEngine }) {
  const [timeLeft, setTimeLeft] = useState(25 * 60);
  const [isActive, setIsActive] = useState(false);
  const [mode, setMode] = useState<'focus' | 'short-break' | 'long-break'>('focus');
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [config, setConfig] = useState({ focus: 25, short: 5, long: 15, sessions: 4 });
  const [activeSounds, setActiveSounds] = useState<Record<string, number>>({});
  const [customSounds, setCustomSounds] = useState<CustomSound[]>([]);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    if (!user) {
      setCustomSounds([]);
      return;
    }
    const soundsRef = collection(db, 'users', user.uid, 'customSounds');
    const unsub = onSnapshot(soundsRef, (snap) => {
      setCustomSounds(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as CustomSound)));
    }, (e) => handleFirestoreError(e, OperationType.GET, 'customSounds'));
    return unsub;
  }, [user]);

  useEffect(() => {
    let interval: any;
    if (isActive && timeLeft > 0) {
      interval = setInterval(() => setTimeLeft(prev => prev - 1), 1000);
    } else if (timeLeft === 0) {
      handleTimerComplete();
    }
    return () => clearInterval(interval);
  }, [isActive, timeLeft]);

  const handleTimerComplete = () => {
    setIsActive(false);
    soundEngine.playChime();
    
    if (mode === 'focus') {
      const newCount = sessionsCompleted + 1;
      setSessionsCompleted(newCount);
      if (newCount % config.sessions === 0) {
        setMode('long-break');
        setTimeLeft(config.long * 60);
      } else {
        setMode('short-break');
        setTimeLeft(config.short * 60);
      }
      
      // Save session
      if (user) {
        const session: FocusSession = {
          uid: user.uid,
          duration: config.focus,
          type: 'focus',
          completedAt: new Date().toISOString(),
        };
        addDoc(collection(db, 'users', user.uid, 'focusSessions'), session).catch(e => handleFirestoreError(e, OperationType.CREATE, 'focusSessions'));
        
        // Update total focus time
        const profileRef = doc(db, 'users', user.uid);
        updateDoc(profileRef, {
          totalFocusMinutes: increment(config.focus)
        }).catch(e => handleFirestoreError(e, OperationType.UPDATE, 'users'));
      }
    } else {
      setMode('focus');
      setTimeLeft(config.focus * 60);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith('audio/')) {
      alert('Please upload an audio file.');
      return;
    }

    setIsUploading(true);
    try {
      const storageRef = ref(storage, `users/${user.uid}/sounds/${Date.now()}_${file.name}`);
      const snapshot = await uploadBytes(storageRef, file);
      const url = await getDownloadURL(snapshot.ref);

      const sound: Omit<CustomSound, 'id'> = {
        uid: user.uid,
        name: file.name.replace(/\.[^/.]+$/, ""),
        url,
        createdAt: new Date().toISOString(),
      };

      await addDoc(collection(db, 'users', user.uid, 'customSounds'), sound);
    } catch (error) {
      console.error('Upload error:', error);
      alert('Failed to upload audio file.');
    } finally {
      setIsUploading(false);
    }
  };

  const deleteCustomSound = async (id: string, url: string) => {
    if (!user) return;
    try {
      // We don't strictly need to delete from storage for this demo, but we delete from Firestore
      await deleteDoc(doc(db, 'users', user.uid, 'customSounds', id));
      if (activeSounds[id]) {
        soundEngine.stop(id);
        setActiveSounds(prev => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'customSounds');
    }
  };

  const toggleSound = (id: string, type: string, url?: string) => {
    if (id in activeSounds) {
      soundEngine.stop(id);
      setActiveSounds(prev => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } else {
      if (url) {
        soundEngine.playUrl(id, url, 0.5);
      } else {
        soundEngine.play(id, type, 0.5);
      }
      setActiveSounds(prev => ({ ...prev, [id]: 0.5 }));
    }
  };

  const updateVolume = (id: string, vol: number) => {
    soundEngine.setVolume(id, vol);
    setActiveSounds(prev => ({ ...prev, [id]: vol }));
  };

  const stopAllSounds = () => {
    soundEngine.stopAll();
    setActiveSounds({});
  };

  const nextMode = () => {
    setIsActive(false);
    const modes: ('focus' | 'short-break' | 'long-break')[] = ['focus', 'short-break', 'long-break'];
    const currentIndex = modes.indexOf(mode);
    const nextIndex = (currentIndex + 1) % modes.length;
    const nextModeName = modes[nextIndex];
    setMode(nextModeName);
    setTimeLeft(nextModeName === 'focus' ? config.focus * 60 : nextModeName === 'short-break' ? config.short * 60 : config.long * 60);
  };

  const prevMode = () => {
    setIsActive(false);
    const modes: ('focus' | 'short-break' | 'long-break')[] = ['focus', 'short-break', 'long-break'];
    const currentIndex = modes.indexOf(mode);
    const prevIndex = (currentIndex - 1 + modes.length) % modes.length;
    const prevModeName = modes[prevIndex];
    setMode(prevModeName);
    setTimeLeft(prevModeName === 'focus' ? config.focus * 60 : prevModeName === 'short-break' ? config.short * 60 : config.long * 60);
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const progress = 1 - (timeLeft / (mode === 'focus' ? config.focus * 60 : mode === 'short-break' ? config.short * 60 : config.long * 60));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {/* Timer Section */}
      <div className="lg:col-span-2 space-y-8">
        <Card className="p-8 flex flex-col items-center text-center">
          <div className="relative w-64 h-64 mb-8">
            <svg className="w-full h-full transform -rotate-90">
              <circle
                cx="128"
                cy="128"
                r="120"
                stroke="currentColor"
                strokeWidth="8"
                fill="transparent"
                className="text-gray-100 dark:text-white/5"
              />
              <motion.circle
                cx="128"
                cy="128"
                r="120"
                stroke="currentColor"
                strokeWidth="8"
                fill="transparent"
                strokeDasharray={754}
                strokeDashoffset={754 * (1 - progress)}
                className={cn(mode === 'focus' ? 'text-primary' : 'text-teal-500')}
                transition={{ duration: 0.5 }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-6xl font-black tracking-tighter">{formatTime(timeLeft)}</span>
              <div className="flex items-center gap-3 mt-4">
                <button 
                  onClick={prevMode}
                  className="p-1 hover:bg-black/5 dark:hover:bg-white/5 rounded-full transition-colors text-gray-400 hover:text-primary"
                  title="Previous Mode"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400">
                  {mode.replace('-', ' ')}
                </span>
                <button 
                  onClick={nextMode}
                  className="p-1 hover:bg-black/5 dark:hover:bg-white/5 rounded-full transition-colors text-gray-400 hover:text-primary"
                  title="Next Mode"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <Button 
              size="lg" 
              variant={mode === 'focus' ? 'primary' : 'secondary'}
              onClick={() => setIsActive(!isActive)}
              className="w-40 gap-2"
            >
              {isActive ? <Pause size={24} /> : <Play size={24} />}
              {isActive ? 'Pause' : 'Start'}
            </Button>
            <Button 
              size="lg" 
              variant="ghost" 
              onClick={() => {
                setIsActive(false);
                setTimeLeft(mode === 'focus' ? config.focus * 60 : mode === 'short-break' ? config.short * 60 : config.long * 60);
              }}
            >
              <RotateCcw size={24} />
            </Button>
          </div>

          <div className="mt-8 flex gap-2">
            {Array.from({ length: config.sessions }).map((_, i) => (
              <div 
                key={i} 
                className={cn(
                  "w-3 h-3 rounded-full transition-all",
                  i < (sessionsCompleted % config.sessions) ? "bg-primary" : "bg-gray-200 dark:bg-white/10"
                )} 
              />
            ))}
          </div>
        </Card>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ConfigInput 
            label="Focus Duration" 
            value={config.focus} 
            onChange={v => {
              setConfig({...config, focus: v});
              if (mode === 'focus' && !isActive) setTimeLeft(v * 60);
            }} 
          />
          <ConfigInput 
            label="Short Break" 
            value={config.short} 
            onChange={v => {
              setConfig({...config, short: v});
              if (mode === 'short-break' && !isActive) setTimeLeft(v * 60);
            }} 
          />
          <ConfigInput 
            label="Long Break" 
            value={config.long} 
            onChange={v => {
              setConfig({...config, long: v});
              if (mode === 'long-break' && !isActive) setTimeLeft(v * 60);
            }} 
          />
          <ConfigInput label="Sessions before Long Break" value={config.sessions} onChange={v => setConfig({...config, sessions: v})} />
        </div>
      </div>

      {/* Sound Mixer Section */}
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Volume2 size={24} className="text-primary" />
            Ambient Mixer
          </h2>
          {Object.keys(activeSounds).length > 0 && (
            <Button variant="ghost" size="sm" className="text-[10px] uppercase font-bold text-red-500 gap-2 border border-red-500/10" onClick={stopAllSounds}>
              Force Stop All
            </Button>
          )}
        </div>

        <Card className="p-4 space-y-6">
          <div className="flex items-center justify-between bg-gray-50 dark:bg-white/5 p-4 rounded-xl border border-black/5 dark:border-white/5">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary/10 rounded-lg text-primary">
                <Music size={20} />
              </div>
              <div>
                <p className="text-sm font-bold">Custom Sounds</p>
                <p className="text-xs text-gray-500">Upload your own study tracks</p>
              </div>
            </div>
            {user ? (
              <label className="cursor-pointer">
                <input type="file" accept="audio/*" className="hidden" onChange={handleFileUpload} disabled={isUploading} />
                <div className={cn(
                  "flex items-center gap-2 text-xs font-bold px-4 py-2 rounded-xl bg-primary text-white shadow-lg shadow-primary/20 hover:bg-primary-hover transition-all active:scale-95",
                  isUploading && "opacity-50 pointer-events-none"
                )}>
                  {isUploading ? <Sparkles size={14} className="animate-pulse" /> : <Plus size={14} />}
                  {isUploading ? 'Uploading...' : 'Add Music'}
                </div>
              </label>
            ) : (
              <Button onClick={login} size="sm" variant="ghost" className="text-xs">Login to add</Button>
            )}
          </div>

          <div className="space-y-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Built-in Sounds</p>
            {SOUNDS.map(sound => (
              <div key={sound.id} className="space-y-2">
                <div className="flex items-center justify-between">
                  <button 
                    onClick={() => toggleSound(sound.id, sound.type)}
                    className={cn(
                      "flex items-center gap-2 text-sm font-bold transition-colors",
                      activeSounds[sound.id] ? "text-primary" : "text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                    )}
                  >
                    {activeSounds[sound.id] ? <Volume2 size={16} /> : <VolumeX size={16} />}
                    {sound.label}
                  </button>
                  {activeSounds[sound.id] && (
                    <span className="text-[10px] font-mono text-gray-400">{Math.round(activeSounds[sound.id] * 100)}%</span>
                  )}
                </div>
                {activeSounds[sound.id] && (
                  <input 
                    type="range" 
                    min="0" 
                    max="1" 
                    step="0.01" 
                    value={activeSounds[sound.id]} 
                    onChange={(e) => updateVolume(sound.id, parseFloat(e.target.value))}
                    className="w-full h-1 bg-gray-100 dark:bg-white/10 rounded-lg appearance-none cursor-pointer accent-primary"
                  />
                )}
              </div>
            ))}
          </div>

          {customSounds.length > 0 && (
            <div className="space-y-4 pt-4 border-t border-black/5 dark:border-white/5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Your Music</p>
              {customSounds.map(sound => (
                <div key={sound.id} className="space-y-2">
                  <div className="flex items-center justify-between group">
                    <button 
                      onClick={() => toggleSound(sound.id, '', sound.url)}
                      className={cn(
                        "flex items-center gap-2 text-sm font-bold transition-colors",
                        activeSounds[sound.id] ? "text-primary" : "text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                      )}
                    >
                      {activeSounds[sound.id] ? <Music size={16} /> : <VolumeX size={16} />}
                      <span className="truncate max-w-[120px]">{sound.name}</span>
                    </button>
                    <div className="flex items-center gap-2">
                      {activeSounds[sound.id] && (
                        <span className="text-[10px] font-mono text-gray-400">{Math.round(activeSounds[sound.id] * 100)}%</span>
                      )}
                      <button 
                        onClick={() => deleteCustomSound(sound.id, sound.url)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-gray-300 hover:text-red-500 transition-all"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  {activeSounds[sound.id] && (
                    <input 
                      type="range" 
                      min="0" 
                      max="1" 
                      step="0.01" 
                      value={activeSounds[sound.id]} 
                      onChange={(e) => updateVolume(sound.id, parseFloat(e.target.value))}
                      className="w-full h-1 bg-gray-100 dark:bg-white/10 rounded-lg appearance-none cursor-pointer accent-primary"
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function ConfigInput({ label, value, onChange }: { label: string, value: number, onChange: (v: number) => void }) {
  return (
    <Card className="p-4 flex items-center justify-between">
      <span className="text-sm font-bold text-gray-500 dark:text-gray-400">{label}</span>
      <div className="flex items-center gap-3">
        <button onClick={() => onChange(Math.max(1, value - 1))} className="p-1 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg">-</button>
        <span className="w-8 text-center font-bold">{value}</span>
        <button onClick={() => onChange(value + 1)} className="p-1 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg">+</button>
      </div>
    </Card>
  );
}

// --- Notes View ---

function NotesView({ user }: { user: User | null }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [newNote, setNewNote] = useState({ title: '', content: '' });
  const [activeQuiz, setActiveQuiz] = useState<Note | null>(null);
  const [quizMode, setQuizMode] = useState<'flashcards' | 'multiple-choice' | 'dynamic' | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [activeTab, setActiveTab] = useState<'manual' | 'audio' | 'topic'>('manual');
  const [topicInput, setTopicInput] = useState({ topic: '', explanation: '' });
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);
  const [shareCode, setShareCode] = useState('');
  const [isConfiguringQuiz, setIsConfiguringQuiz] = useState<Note | null>(null);
  const [quizConfig, setQuizConfig] = useState({ count: 5, difficulty: 'Medium', type: 'Multiple Choice' });

  useEffect(() => {
    if (!user) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const notesRef = collection(db, 'users', user.uid, 'notes');
    const unsub = onSnapshot(notesRef, (snap) => {
      setNotes(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Note)));
      setIsLoading(false);
    }, (e) => {
      handleFirestoreError(e, OperationType.GET, 'notes');
      setIsLoading(false);
    });
    return unsub;
  }, [user]);

  const handleAddNote = async () => {
    if (!user) {
      alert('Please sign in to save notes and generate study sets.');
      return;
    }
    if (!newNote.title || !newNote.content) {
      alert('Please provide both a title and content for your notes.');
      return;
    }
    setIsGenerating(true);
    
    try {
      // Parse questions
      const questions = await generateQuestionsFromNotes(newNote.content);
      
      const note: Note = {
        uid: user.uid,
        title: newNote.title,
        content: newNote.content,
        questions,
        createdAt: new Date().toISOString(),
      };
      
      await addDoc(collection(db, 'users', user.uid, 'notes'), note).catch(e => handleFirestoreError(e, OperationType.CREATE, 'notes'));
      setIsAdding(false);
      setNewNote({ title: '', content: '' });
    } catch (error) {
      console.error('Failed to generate study set:', error);
      alert('Failed to generate study set. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsParsing(true);
    try {
      const text = await parseDocument(file);
      setNewNote(prev => ({
        ...prev,
        title: prev.title || file.name.replace(/\.[^/.]+$/, ""),
        content: text
      }));
    } catch (error) {
      console.error('Parsing error:', error);
      alert(error instanceof Error ? error.message : 'Failed to parse document');
    } finally {
      setIsParsing(false);
      // Reset input
      const target = e.target as HTMLInputElement;
      target.value = '';
    }
  };

  const handleStartDynamicQuiz = async () => {
    if (!isConfiguringQuiz) return;
    setIsGenerating(true);
    try {
      const generated = await generateQuizFromNotes(isConfiguringQuiz.content, quizConfig.count, quizConfig.difficulty, quizConfig.type);
      if (generated.length > 0) {
        setActiveQuiz({
          ...isConfiguringQuiz,
          questions: generated.map(q => ({ term: q.text, definition: q.correctAnswer, options: q.options, explanation: q.explanation }))
        });
        setQuizMode(quizConfig.type === 'Multiple Choice' ? 'multiple-choice' : 'dynamic' as any);
      }
    } catch (e) {
      alert('Failed to generate quiz');
    } finally {
      setIsGenerating(false);
      setIsConfiguringQuiz(null);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        handleProcessAudio(audioBlob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);
      timerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('Failed to start recording:', err);
      alert('Could not access microphone.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(timerRef.current);
    }
  };

  const handleProcessAudio = async (blob: Blob) => {
    if (!user) return;
    setIsGenerating(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = async () => {
        const base64Data = (reader.result as string).split(',')[1];
        const result = await generateNotesFromAudio(base64Data, 'audio/webm');
        if (result) {
          const note: Note = {
            uid: user.uid,
            title: `Lecture Note - ${new Date().toLocaleDateString()}`,
            content: result.summary,
            questions: result.questions,
            createdAt: new Date().toISOString(),
          };
          await addDoc(collection(db, 'users', user.uid, 'notes'), note);
          setIsAdding(false);
        }
      };
    } catch (e) {
      alert('Failed to process audio');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setIsGenerating(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onloadend = async () => {
        const base64Data = (reader.result as string).split(',')[1];
        const result = await generateNotesFromAudio(base64Data, file.type);
        if (result) {
          const note: Note = {
            uid: user.uid,
            title: file.name.replace(/\.[^/.]+$/, ""),
            content: result.summary,
            questions: result.questions,
            createdAt: new Date().toISOString(),
          };
          await addDoc(collection(db, 'users', user.uid, 'notes'), note);
          setIsAdding(false);
        }
      };
    } catch (e) {
      alert('Failed to process audio file');
    } finally {
      setIsGenerating(false);
      const target = e.target as HTMLInputElement;
      target.value = '';
    }
  };

  const handleTopicNote = async () => {
    if (!user) return;
    if (!topicInput.topic) {
      alert('Please provide a topic');
      return;
    }
    setIsGenerating(true);
    try {
      const result = await generateNotesFromTopic(topicInput.topic, topicInput.explanation);
      if (result) {
        const note: Note = {
          uid: user.uid,
          title: topicInput.topic,
          content: result.summary,
          questions: result.questions,
          createdAt: new Date().toISOString(),
        };
        await addDoc(collection(db, 'users', user.uid, 'notes'), note);
        setIsAdding(false);
        setTopicInput({ topic: '', explanation: '' });
      }
    } catch (e) {
      alert('Failed to generate notes for topic');
    } finally {
      setIsGenerating(false);
    }
  };

  const formatTime = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const deleteNote = async (id: string) => {
    if (!user) return;
    await deleteDoc(doc(db, 'users', user.uid, 'notes', id)).catch(e => handleFirestoreError(e, OperationType.DELETE, 'notes'));
  };

  if (activeQuiz && quizMode) {
    return (
      <QuizView 
        user={user}
        note={activeQuiz} 
        mode={quizMode as any} 
        onClose={() => {
          setActiveQuiz(null);
          setQuizMode(null);
        }} 
      />
    );
  }

  return (
    <div className="space-y-8">
      {isConfiguringQuiz && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-8 space-y-6">
            <h3 className="text-2xl font-bold">Configure Quiz: {isConfiguringQuiz.title}</h3>
            
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-bold opacity-50">Questions</label>
                <div className="flex gap-2">
                  {[5, 10, 15].map(n => (
                    <button key={n} onClick={() => setQuizConfig({...quizConfig, count: n})} className={cn("flex-1 py-2 rounded-xl border font-bold", quizConfig.count === n ? "bg-primary text-white border-primary" : "border-black/5")}>{n}</button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-bold opacity-50">Difficulty</label>
                <div className="flex gap-2">
                  {['Easy', 'Medium', 'Hard'].map(d => (
                    <button key={d} onClick={() => setQuizConfig({...quizConfig, difficulty: d})} className={cn("flex-1 py-2 rounded-xl border font-bold", quizConfig.difficulty === d ? "bg-primary text-white border-primary" : "border-black/5")}>{d}</button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-bold opacity-50">Type</label>
                <div className="flex flex-col gap-2">
                  {['Multiple Choice', 'Short Answer', 'Free Response'].map(t => (
                    <button key={t} onClick={() => setQuizConfig({...quizConfig, type: t})} className={cn("w-full py-2 px-4 rounded-xl border font-bold text-left", quizConfig.type === t ? "bg-primary/10 text-primary border-primary" : "border-black/5")}>{t}</button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-4">
              <Button variant="ghost" className="flex-1" onClick={() => setIsConfiguringQuiz(null)}>Cancel</Button>
              <Button className="flex-1 gap-2" onClick={handleStartDynamicQuiz} disabled={isGenerating}>
                {isGenerating ? <Sparkles size={18} className="animate-pulse" /> : <Play size={18} />}
                Start
              </Button>
            </div>
          </Card>
        </div>
      )}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">My Notes</h2>
        <div className="flex gap-2">
          <div className="flex bg-white dark:bg-[#1E1E1E] border border-black/5 dark:border-white/5 rounded-xl overflow-hidden">
            <input 
              placeholder="Paste quiz code..." 
              value={shareCode}
              onChange={e => setShareCode(e.target.value)}
              className="px-3 py-1.5 text-sm outline-none w-32 sm:w-48 bg-transparent"
            />
            <button 
              onClick={() => {
                try {
                  const data = JSON.parse(atob(shareCode));
                  setActiveQuiz({ ...data, content: 'Shared Quiz', uid: user?.uid || '', createdAt: new Date().toISOString() });
                  setQuizMode('multiple-choice');
                  setShareCode('');
                } catch (e) {
                  alert('Invalid quiz code');
                }
              }}
              className="bg-gray-50 dark:bg-white/5 px-3 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors border-l border-black/5 dark:border-white/5"
            >
              <ExternalLink size={16} className="text-gray-500 dark:text-gray-400" />
            </button>
          </div>
          {!user ? (
            <div className="flex items-center gap-2 text-sm text-gray-500 bg-gray-100 dark:bg-white/5 px-4 py-2 rounded-xl">
              <LogIn size={16} />
              Sign in to add notes
            </div>
          ) : (
            <Button onClick={() => setIsAdding(true)} className="gap-2">
              <Plus size={20} />
              New Note
            </Button>
          )}
        </div>
      </div>

      {isAdding && (
        <Card className="p-6 space-y-6">
          <div className="flex p-1 bg-gray-100 dark:bg-white/5 rounded-xl w-fit">
            {(['manual', 'audio', 'topic'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={cn(
                  "px-4 py-1.5 text-xs font-bold rounded-lg transition-all",
                  activeTab === tab ? "bg-white dark:bg-primary text-primary dark:text-white shadow-sm" : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                )}
              >
                {tab === 'manual' ? 'Paste Text' : tab === 'audio' ? 'Lecture Audio' : 'By Topic'}
              </button>
            ))}
          </div>

          {activeTab === 'manual' && (
            <div className="space-y-4">
              <input 
                placeholder="Note Title (e.g., Biology Chapter 4)" 
                value={newNote.title}
                onChange={e => setNewNote({...newNote, title: e.target.value})}
                className="w-full text-xl font-bold outline-none border-b border-black/5 dark:border-white/5 pb-2 bg-transparent"
              />
              <textarea 
                placeholder="Paste your notes here... Use 'Term: Definition' or 'Term - Definition' for best results."
                value={newNote.content}
                onChange={e => setNewNote({...newNote, content: e.target.value})}
                className="w-full h-64 outline-none resize-none text-gray-600 dark:text-gray-400 leading-relaxed bg-transparent"
              />
              <div className="flex justify-between items-center gap-3">
                <div className="flex gap-2">
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className="gap-2"
                    onClick={() => document.getElementById('note-file-upload')?.click()}
                    disabled={isParsing}
                  >
                    {isParsing ? <LoadingSpinner size={16} /> : <Upload size={16} />}
                    {isParsing ? 'Parsing...' : 'Upload Doc'}
                  </Button>
                  <input 
                    id="note-file-upload"
                    type="file"
                    accept=".docx,.pdf,.pptx,.txt"
                    className="hidden"
                    onChange={handleDocumentUpload}
                  />
                </div>
                <div className="flex gap-3">
                  <Button variant="ghost" onClick={() => setIsAdding(false)}>Cancel</Button>
                  <Button onClick={handleAddNote} disabled={isGenerating || isParsing} className="gap-2">
                    {isGenerating ? <Sparkles size={18} className="animate-pulse" /> : <Sparkles size={18} />}
                    {isGenerating ? 'Analyzing...' : 'Generate Study Set'}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="flex flex-col items-center justify-center py-12 space-y-6 text-center">
              <div className="relative">
                <div className={cn(
                  "w-24 h-24 rounded-full flex items-center justify-center transition-all duration-300",
                  isRecording ? "bg-red-500 animate-pulse scale-110 shadow-lg shadow-red-500/20" : "bg-gray-100 dark:bg-white/5"
                )}>
                  {isRecording ? <Square size={32} className="text-white" /> : <Mic size={32} className="text-primary" />}
                </div>
                {isRecording && (
                  <div className="absolute -top-2 -right-2">
                    <span className="flex h-4 w-4 bg-red-400 rounded-full animate-ping" />
                  </div>
                )}
              </div>
              
              <div className="space-y-2">
                <h4 className="text-xl font-bold">{isRecording ? formatTime(recordingTime) : 'Lecture Recording'}</h4>
                <p className="text-sm text-gray-500 max-w-xs mx-auto">
                  {isRecording ? 'Recording lecture audio...' : 'Record or upload a lecture recording. AI will transcribe and generate organized study notes for you.'}
                </p>
              </div>

              <div className="flex items-center gap-3">
                {isRecording ? (
                  <Button variant="danger" size="lg" className="gap-2" onClick={stopRecording}>
                    <Square size={20} />
                    Stop & Generate
                  </Button>
                ) : (
                  <>
                    <Button size="lg" className="gap-2" onClick={startRecording} disabled={isGenerating}>
                      <Mic size={20} />
                      Start Recording
                    </Button>
                    <label className="cursor-pointer">
                      <input type="file" accept="audio/*" className="hidden" onChange={handleAudioFileUpload} disabled={isGenerating} />
                      <div className="flex items-center gap-2 px-6 py-3 rounded-xl border border-black/5 dark:border-white/5 hover:bg-black/5 dark:hover:bg-white/5 transition-all">
                        <FileAudio size={20} />
                        <span className="font-medium">Upload Audio</span>
                      </div>
                    </label>
                  </>
                )}
              </div>
              
              <Button variant="ghost" onClick={() => setIsAdding(false)}>Cancel</Button>
              {isGenerating && (
                <div className="flex items-center gap-2 text-primary font-bold animate-pulse">
                  <Sparkles size={18} />
                  <span>AI is processing your audio...</span>
                </div>
              )}
            </div>
          )}

          {activeTab === 'topic' && (
            <div className="space-y-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-400 uppercase tracking-widest">Topic to Study</label>
                  <input 
                    placeholder="e.g., Photosynthesis, The French Revolution, Quantum Mechanics" 
                    value={topicInput.topic}
                    onChange={e => setTopicInput({...topicInput, topic: e.target.value})}
                    className="w-full text-xl font-bold outline-none border-b border-black/5 dark:border-white/5 pb-2 bg-transparent"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-400 uppercase tracking-widest">Explain what you are learning (Optional)</label>
                  <textarea 
                    placeholder="Provide some context or specific focus areas (e.g., 'Specifically the light-independent reactions and the Calvin cycle')"
                    value={topicInput.explanation}
                    onChange={e => setTopicInput({...topicInput, explanation: e.target.value})}
                    className="w-full h-32 outline-none resize-none text-gray-600 dark:text-gray-400 leading-relaxed bg-transparent border border-black/5 dark:border-white/5 p-4 rounded-xl"
                  />
                </div>
              </div>
              
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setIsAdding(false)}>Cancel</Button>
                <Button onClick={handleTopicNote} disabled={isGenerating || !topicInput.topic} className="gap-2">
                  {isGenerating ? <Sparkles size={18} className="animate-pulse" /> : <Brain size={18} />}
                  {isGenerating ? 'Generating Notes...' : 'Generate New Study Set'}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="p-6 space-y-4">
              <Skeleton className="w-12 h-12" />
              <Skeleton className="w-3/4 h-6" />
              <Skeleton className="w-full h-12" />
            </Card>
          ))
        ) : notes.length === 0 ? (
          <div className="col-span-full py-20 text-center space-y-4">
            <div className="w-16 h-16 bg-gray-100 dark:bg-white/5 rounded-full flex items-center justify-center mx-auto text-gray-400">
              <History size={32} />
            </div>
            <p className="text-gray-500">No notes yet. Create your first study set to begin!</p>
          </div>
        ) : (
          notes.map(note => (
            <Card key={note.id} className="p-6 flex flex-col h-full">
            <div className="flex justify-between items-start mb-4">
              <h3 className="font-bold text-lg leading-tight">{note.title}</h3>
              <button onClick={() => deleteNote(note.id!)} className="text-gray-300 dark:text-gray-600 hover:text-red-500 transition-colors">
                <Trash2 size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 line-clamp-3 mb-6 flex-grow">{note.content}</p>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-primary bg-primary/10 px-2 py-1 rounded-lg">
                {note.questions.length} cards
              </span>
              <div className="flex gap-2">
                <button 
                  onClick={(e) => {
                    const quizData = btoa(JSON.stringify({ title: note.title, questions: note.questions }));
                    navigator.clipboard.writeText(quizData);
                    const btn = e.currentTarget;
                    const originalContent = btn.innerHTML;
                    btn.innerHTML = '<span class="text-[10px] font-bold">Copied!</span>';
                    setTimeout(() => btn.innerHTML = originalContent, 2000);
                  }}
                  className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg text-gray-400 hover:text-primary transition-colors"
                  title="Share Quiz"
                >
                  <Share2 size={16} />
                </button>
                <Button size="sm" variant="ghost" onClick={() => { setActiveQuiz(note); setQuizMode('flashcards'); }}>Flashcards</Button>
                <Button size="sm" variant="secondary" onClick={() => setIsConfiguringQuiz(note)}>Practice</Button>
              </div>
            </div>
          </Card>
        )))}
      </div>
    </div>
  );
}

function QuizView({ user, note, mode, onClose }: { user: User | null, note: Note, mode: 'flashcards' | 'multiple-choice' | 'dynamic', onClose: () => void }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [score, setScore] = useState(0);
  const [isFinished, setIsFinished] = useState(false);
  const [wrongQuestions, setWrongQuestions] = useState<Question[]>([]);
  const [shuffledOptions, setShuffledOptions] = useState<string[]>([]);
  const [userAnswer, setUserAnswer] = useState('');
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);

  const questions = note.questions;
  const current = questions[currentIndex];

  useEffect(() => {
    if (current && (mode === 'multiple-choice' || mode === 'dynamic')) {
      const options = (current as any).options && (current as any).options.length > 0 
        ? (current as any).options 
        : [current.definition, ...questions.filter(q => q.term !== current.term).map(q => q.definition).sort(() => 0.5 - Math.random()).slice(0, 3)];
      setShuffledOptions(shuffleArray(options));
    }
  }, [currentIndex, current, mode, questions]);

  const handleAnswer = (ans: string | boolean) => {
    const correct = typeof ans === 'boolean' ? ans : ans.trim().toLowerCase() === current.definition.trim().toLowerCase();
    setIsCorrect(correct);
    if (correct) setScore(prev => prev + 1);
    else {
      const q: Question = {
        text: current.term,
        options: [], // Not used for storage
        correctAnswer: current.definition,
        explanation: (current as any).explanation || `The definition of ${current.term} is ${current.definition}.`,
        source: `Notes: ${note.title}`
      };
      setWrongQuestions(prev => [...prev, q]);
      
      // Add to targeted practice
      if (user) {
        const hash = btoa(current.term).slice(0, 16);
        const weakRef = doc(db, 'users', user.uid, 'weakQuestions', hash);
        setDoc(weakRef, {
          uid: user.uid,
          questionHash: hash,
          questionData: q,
          source: `Notes: ${note.title}`,
          streak: 0,
          lastAnsweredAt: new Date().toISOString()
        }, { merge: true }).catch(e => handleFirestoreError(e, OperationType.WRITE, 'weakQuestions'));
      }
    }

    setShowAnswer(true);
  };

  const nextQuestion = () => {
    if (currentIndex < questions.length - 1) {
      setCurrentIndex(prev => prev + 1);
      setShowAnswer(false);
      setUserAnswer('');
      setIsCorrect(null);
    } else {
      setIsFinished(true);
    }
  };

  if (isFinished) {
    return (
      <Card className="p-8 text-center max-w-xl mx-auto">
        <div className="w-20 h-20 bg-teal-100 text-teal-600 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 size={40} />
        </div>
        <h2 className="text-3xl font-black mb-2">Quiz Complete!</h2>
        <p className="text-gray-500 mb-8">You scored {score} out of {questions.length}</p>
        
        <div className="bg-primary/10 rounded-xl p-4 mb-8 text-left">
          <p className="text-sm font-bold text-primary flex items-center gap-2 mb-1">
            <Sparkles size={16} />
            Targeted Practice Updated
          </p>
          <p className="text-xs text-primary opacity-80">
            {wrongQuestions.length} questions you missed have been added to your practice queue for mastery.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <Button 
            variant="secondary" 
            className="w-full gap-2"
            onClick={(e) => {
              const quizData = btoa(JSON.stringify({ title: note.title, questions: note.questions }));
              navigator.clipboard.writeText(quizData);
              const btn = e.currentTarget;
              const originalText = btn.innerHTML;
              btn.innerHTML = 'Copied!';
              setTimeout(() => btn.innerHTML = originalText, 2000);
            }}
          >
            <Share2 size={18} />
            Share this Quiz
          </Button>
          <Button size="lg" className="w-full" onClick={onClose}>Back to Notes</Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={onClose} className="gap-2">
          <ChevronLeft size={18} />
          Exit Quiz
        </Button>
        <div className="text-sm font-bold text-gray-400">
          Question {currentIndex + 1} of {questions.length}
        </div>
      </div>

      <div className="h-2 bg-gray-100 dark:bg-white/5 rounded-full overflow-hidden">
        <motion.div 
          className="h-full bg-primary" 
          initial={{ width: 0 }}
          animate={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
        />
      </div>

      {mode === 'flashcards' ? (
        <div className="perspective-1000 h-96">
          <motion.div 
            className="relative w-full h-full transition-all duration-500 preserve-3d cursor-pointer"
            animate={{ rotateY: showAnswer ? 180 : 0 }}
            onClick={() => setShowAnswer(!showAnswer)}
          >
            <Card className="absolute inset-0 backface-hidden flex items-center justify-center p-8 text-center">
              <h3 className="text-3xl font-bold">{current.term}</h3>
              <p className="absolute bottom-4 text-xs text-gray-400 font-bold uppercase tracking-widest">Tap to reveal</p>
            </Card>
            <Card className="absolute inset-0 backface-hidden flex items-center justify-center p-8 text-center bg-primary/10 rotate-y-180">
              <p className="text-xl leading-relaxed text-primary">{current.definition}</p>
              <p className="absolute bottom-4 text-xs text-primary font-bold uppercase tracking-widest">Tap to flip back</p>
            </Card>
          </motion.div>
          <div className="flex justify-center gap-4 mt-8">
            <Button variant="ghost" onClick={() => handleAnswer(false)} className="text-red-500">Still learning</Button>
            <Button variant="secondary" onClick={() => handleAnswer(true)}>I know this</Button>
          </div>
        </div>
      ) : (
        <Card className="p-8 space-y-8">
          <h3 className="text-2xl font-bold text-center">{current.term}</h3>
          
          {shuffledOptions.length > 0 ? (
            <div className="grid grid-cols-1 gap-3">
              {shuffledOptions.map((opt, i) => (
                <button
                  key={i}
                  disabled={showAnswer}
                  onClick={() => handleAnswer(opt)}
                  className={cn(
                    "w-full p-4 text-left rounded-xl border transition-all font-medium flex items-center gap-4",
                    showAnswer 
                      ? opt.trim().toLowerCase() === current.definition.trim().toLowerCase()
                        ? "bg-teal-50 border-teal-500 text-teal-700"
                        : "bg-red-50 border-red-200 text-red-700 opacity-50"
                      : "border-black/5 hover:border-primary hover:bg-primary/5"
                  )}
                >
                  <span className="w-8 h-8 rounded-lg bg-black/5 flex items-center justify-center text-xs font-bold text-gray-500">
                    {String.fromCharCode(65 + i)}
                  </span>
                  {opt}
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              <textarea 
                disabled={showAnswer}
                placeholder="Type your answer here..."
                value={userAnswer}
                onChange={e => setUserAnswer(e.target.value)}
                className="w-full h-32 p-4 rounded-xl border border-black/5 bg-transparent outline-none focus:border-primary transition-all resize-none"
              />
              {!showAnswer && (
                <Button className="w-full" onClick={() => handleAnswer(userAnswer)}>Submit Answer</Button>
              )}
            </div>
          )}

          {showAnswer && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4 pt-4 border-t border-black/5">
              <div className="flex items-center gap-3">
                <div className={cn("w-10 h-10 rounded-full flex items-center justify-center", isCorrect ? "bg-teal-100 text-teal-600" : "bg-red-100 text-red-600")}>
                  {isCorrect ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
                </div>
                <div>
                  <p className="text-sm font-bold">{isCorrect ? 'Correct!' : 'Not quite right'}</p>
                  {!isCorrect && <p className="text-xs opacity-70">Correct Answer: {current.definition}</p>}
                </div>
              </div>
              <p className="text-sm text-gray-600 leading-relaxed">{(current as any).explanation || `The definition of ${current.term} is ${current.definition}.`}</p>
              <Button className="w-full" onClick={nextQuestion}>Next Question</Button>
            </motion.div>
          )}
        </Card>
      )}
    </div>
  );
}

// --- Test Prep View ---

const TEST_RESOURCES = {
  'SAT': [
    { title: 'Khan Academy SAT', url: 'https://www.youtube.com/@khanacademy', description: 'Official SAT practice and full-length tests.' },
    { title: 'SupertutorTV', url: 'https://www.youtube.com/@SupertutorTV', description: 'Expert SAT strategy and walkthroughs.' },
    { title: 'Scalar Learning', url: 'https://www.youtube.com/@ScalarLearning', description: 'SAT Math practice and tips.' }
  ],
  'ACT': [
    { title: 'ACT YouTube Channel', url: 'https://www.youtube.com/@ACTorg', description: 'Official videos from the ACT makers.' },
    { title: 'The Organic Chemistry Tutor', url: 'https://www.youtube.com/@TheOrganicChemistryTutor', description: 'Excellent ACT Math and Science reviews.' },
    { title: 'Star Tutors', url: 'https://www.youtube.com/@StarTutors', description: 'Live ACT practice tests and strategies.' }
  ],
  'AP Biology': [
    { title: 'Bozeman Science', url: 'https://www.youtube.com/@bozemanscience', description: 'Clear explanations of complex AP Bio concepts.' },
    { title: 'Amoeba Sisters', url: 'https://www.youtube.com/@AmoebaSisters', description: 'Fun, visual biology explanations.' },
    { title: 'Mr. Ws Rhythm n\' Bluegrass', url: 'https://www.youtube.com/@sciencemusicvideos', description: 'Songs and tutorials for AP Biology.' }
  ],
  'AP US History': [
    { title: 'Heimler’s History', url: 'https://www.youtube.com/@SteveHeimler', description: 'The gold standard for AP History prep.' },
    { title: 'Jocz Productions', url: 'https://www.youtube.com/@joczproductions', description: 'Fast-paced, comprehensive APUSH reviews.' },
    { title: 'CrashCourse US History', url: 'https://www.youtube.com/@crashcourse', description: 'Engaging broad historical narratives.' }
  ],
  'AP Psychology': [
    { title: 'Mandy Rice', url: 'https://www.youtube.com/@MandyRicePsych', description: 'Unit-by-unit AP Psych video lectures.' },
    { title: 'Psychology with Mr. Mayo', url: 'https://www.youtube.com/@PsychologywithMrMayo', description: 'Comprehensive AP Psych course content.' }
  ],
  'AP Government': [
    { title: 'Heimler’s History', url: 'https://www.youtube.com/@SteveHeimler', description: 'Excellent AP Gov unit reviews.' },
    { title: 'Carey LaManna', url: 'https://www.youtube.com/@CareyLaManna', description: 'Detailed AP Gov content and testing tips.' }
  ],
  'LSAT': [
    { title: 'LSAT Lab', url: 'https://www.youtube.com/@LSATLab', description: 'Free lessons on Logic Games and LR.' },
    { title: '7Sage', url: 'https://www.youtube.com/@7Sage', description: 'Famous for Logic Game explanations.' },
    { title: 'Insight LSAT', url: 'https://www.youtube.com/@InsightLSAT', description: 'LSAT study courses and strategy.' }
  ],
  'MCAT': [
    { title: 'Khan Academy MCAT', url: 'https://www.youtube.com/@khanacademymcat', description: 'Official partner for MCAT prep.' },
    { title: 'Kaplan MCAT Prep', url: 'https://www.youtube.com/@kaplanmcatprep', description: 'MCAT subjects and strategy breakdowns.' },
    { title: 'Medical School HQ', url: 'https://www.youtube.com/@MedicalSchoolHQ', description: 'Admissions and MCAT holistic prep.' }
  ],
  'GRE': [
    { title: 'GregMat', url: 'https://www.youtube.com/@GregMat', description: 'High-level GRE strategies for Quant and Verbal.' },
    { title: 'Magoosh GRE', url: 'https://www.youtube.com/@magoosh', description: 'Quick GRE tips and concept reviews.' },
    { title: 'The Tested Tutor', url: 'https://www.youtube.com/@TheTestedTutor', description: 'Excellent GRE and GMAT explanations.' }
  ]
};

const TEST_BANKS = {
  'ACT': [
    { text: 'Which of the following is a complete sentence?', options: ['Running down the street.', 'The dog barked loudly.', 'Because it was raining.', 'In the middle of the night.'], correctAnswer: 'The dog barked loudly.', explanation: 'A complete sentence requires a subject and a verb.', source: 'ACT · English' },
    { text: 'Solve for x: 2x + 5 = 13', options: ['4', '6', '8', '9'], correctAnswer: '4', explanation: '2x = 8, so x = 4.', source: 'ACT · Math' },
  ],
  'PSAT': [
    { text: 'In the expression 3x + 5, what is the coefficient of x?', options: ['3', '5', 'x', '8'], correctAnswer: '3', explanation: 'The coefficient is the numerical factor of a term.', source: 'PSAT · Math' },
    { text: 'Which word is a synonym for "diligent"?', options: ['Hardworking', 'Lazy', 'Fast', 'Quiet'], correctAnswer: 'Hardworking', explanation: 'Diligent means showing care and conscientiousness in one\'s work.', source: 'PSAT · Reading' },
  ],
  'AP Biology': [
    { text: 'Which organelle is known as the powerhouse of the cell?', options: ['Mitochondria', 'Nucleus', 'Ribosome', 'Vacuole'], correctAnswer: 'Mitochondria', explanation: 'Mitochondria generate most of the cell\'s supply of adenosine triphosphate (ATP).', source: 'AP Bio · Unit 1' },
  ],
  'AP Calculus AB': [
    { text: 'What is the derivative of sin(x)?', options: ['cos(x)', '-cos(x)', 'sin(x)', 'tan(x)'], correctAnswer: 'cos(x)', explanation: 'The derivative of sine is cosine.', source: 'AP Calc · Derivatives' },
  ],
  'AP US History': [
    { text: 'In what year was the Declaration of Independence signed?', options: ['1776', '1789', '1812', '1492'], correctAnswer: '1776', explanation: 'The Declaration was adopted on July 4, 1776.', source: 'APUSH · Period 3' },
  ],
  'AP World History': [
    { text: 'The Silk Road primarily connected which two regions?', options: ['China and the Mediterranean', 'Africa and South America', 'Europe and North America', 'India and Australia'], correctAnswer: 'China and the Mediterranean', explanation: 'The Silk Road was a network of trade routes connecting the East and West.', source: 'AP World · Unit 2' },
  ],
  'AP Psychology': [
    { text: 'Who is known as the father of psychoanalysis?', options: ['Sigmund Freud', 'B.F. Skinner', 'Jean Piaget', 'Ivan Pavlov'], correctAnswer: 'Sigmund Freud', explanation: 'Freud developed the psychoanalytic theory of personality.', source: 'AP Psych · History' },
  ],
  'AP Chemistry': [
    { text: 'Which of the following is a strong acid?', options: ['HCl', 'CH3COOH', 'NH3', 'HF'], correctAnswer: 'HCl', explanation: 'Hydrochloric acid (HCl) is one of the seven strong acids.', source: 'AP Chem · Unit 4' },
  ],
  'AP Physics 1': [
    { text: 'What is the unit of force in the SI system?', options: ['Newton', 'Joule', 'Watt', 'Pascal'], correctAnswer: 'Newton', explanation: 'The Newton (N) is the SI unit of force.', source: 'AP Physics · Dynamics' },
  ],
  'AP Environmental Science': [
    { text: 'Which of the following is a non-renewable resource?', options: ['Coal', 'Solar', 'Wind', 'Geothermal'], correctAnswer: 'Coal', explanation: 'Coal is a fossil fuel and takes millions of years to form.', source: 'APES · Energy' },
  ],
  'AP Statistics': [
    { text: 'What is the probability of flipping a fair coin and getting heads?', options: ['0.5', '0.25', '1.0', '0.75'], correctAnswer: '0.5', explanation: 'A fair coin has two equally likely outcomes.', source: 'AP Stats · Probability' },
  ],
  'AP Computer Science A': [
    { text: 'Which of the following is used to declare a constant in Java?', options: ['final', 'static', 'const', 'immutable'], correctAnswer: 'final', explanation: 'The "final" keyword in Java is used to declare constants.', source: 'AP CSA · Basics' },
  ],
  'AP Macroeconomics': [
    { text: 'What does GDP stand for?', options: ['Gross Domestic Product', 'General Demand Process', 'Global Development Program', 'Gross Deposit Profit'], correctAnswer: 'Gross Domestic Product', explanation: 'GDP is the total value of goods and services produced in a country.', source: 'AP Macro · Unit 2' },
  ],
  'AP Microeconomics': [
    { text: 'In a perfectly competitive market, firms are:', options: ['Price takers', 'Price makers', 'Monopolists', 'Oligopolists'], correctAnswer: 'Price takers', explanation: 'Firms in perfect competition must accept the market price.', source: 'AP Micro · Unit 3' },
  ],
  'AP European History': [
    { text: 'The Renaissance began in which country?', options: ['Italy', 'France', 'Germany', 'England'], correctAnswer: 'Italy', explanation: 'The Renaissance started in Italian city-states like Florence.', source: 'AP Euro · Period 1' },
  ],
  'AP Human Geography': [
    { text: 'What is the study of the distribution of people on Earth?', options: ['Demography', 'Cartography', 'Geology', 'Topography'], correctAnswer: 'Demography', explanation: 'Demography is the statistical study of human populations.', source: 'AP Human Geo · Unit 2' },
  ],
  'AP Art History': [
    { text: 'Who painted the "Mona Lisa"?', options: ['Leonardo da Vinci', 'Michelangelo', 'Raphael', 'Donatello'], correctAnswer: 'Leonardo da Vinci', explanation: 'The Mona Lisa is a masterpiece by Leonardo da Vinci.', source: 'AP Art History · Renaissance' },
  ],
  'AP Music Theory': [
    { text: 'What is the interval between C and G?', options: ['Perfect fifth', 'Major third', 'Perfect fourth', 'Major sixth'], correctAnswer: 'Perfect fifth', explanation: 'C to G is a perfect fifth (7 semitones).', source: 'AP Music Theory · Intervals' },
  ],
  'AP Spanish Language': [
    { text: 'Translate "The library" to Spanish:', options: ['La biblioteca', 'El libro', 'La escuela', 'La oficina'], correctAnswer: 'La biblioteca', explanation: '"La biblioteca" means the library.', source: 'AP Spanish · Vocab' },
  ],
  'AP French Language': [
    { text: 'Translate "The house" to French:', options: ['La maison', 'Le livre', 'L\'école', 'Le jardin'], correctAnswer: 'La maison', explanation: '"La maison" means the house.', source: 'AP French · Vocab' },
  ],
  'AP German Language': [
    { text: 'Translate "The water" to German:', options: ['Das Wasser', 'Der Wein', 'Das Brot', 'Die Milch'], correctAnswer: 'Das Wasser', explanation: '"Das Wasser" means the water.', source: 'AP German · Vocab' },
  ],
  'AP Chinese Language': [
    { text: 'How do you say "Hello" in Mandarin?', options: ['Nǐ hǎo', 'Xièxiè', 'Zàijiàn', 'Duìbùqǐ'], correctAnswer: 'Nǐ hǎo', explanation: '"Nǐ hǎo" is the standard greeting in Mandarin.', source: 'AP Chinese · Basics' },
  ],
  'AP Japanese Language': [
    { text: 'How do you say "Thank you" in Japanese?', options: ['Arigatō', 'Konnichiwa', 'Sayōnara', 'Sumimasen'], correctAnswer: 'Arigatō', explanation: '"Arigatō" means thank you.', source: 'AP Japanese · Basics' },
  ],
  'AP Latin': [
    { text: 'Translate "Amor vincit omnia":', options: ['Love conquers all', 'Time flies', 'Seize the day', 'I came, I saw, I conquered'], correctAnswer: 'Love conquers all', explanation: 'A famous quote from Virgil.', source: 'AP Latin · Literature' },
  ],
  'AP Italian Language': [
    { text: 'Translate "The family" to Italian:', options: ['La famiglia', 'La casa', 'Il libro', 'La scuola'], correctAnswer: 'La famiglia', explanation: '"La famiglia" means the family.', source: 'AP Italian · Vocab' },
  ],
  'AP Government': [
    { text: 'How many branches of government are there in the US?', options: ['3', '2', '4', '5'], correctAnswer: '3', explanation: 'Legislative, Executive, and Judicial.', source: 'AP Gov · Basics' },
  ],
  'AP Comparative Government': [
    { text: 'Which of the following is a federal state?', options: ['Mexico', 'China', 'United Kingdom', 'Iran'], correctAnswer: 'Mexico', explanation: 'Mexico is a federal republic.', source: 'AP Comp Gov · Unit 1' },
  ],
  'AP Environmental Science ': [
    { text: 'What is the primary cause of ocean acidification?', options: ['CO2 absorption', 'Oil spills', 'Plastic pollution', 'Overfishing'], correctAnswer: 'CO2 absorption', explanation: 'The ocean absorbs CO2 from the atmosphere, lowering its pH.', source: 'APES · Unit 9' },
  ],
  'AP Seminar': [
    { text: 'What is a primary source?', options: ['Original document/artifact', 'Textbook', 'Encyclopedia', 'Review article'], correctAnswer: 'Original document/artifact', explanation: 'Primary sources provide direct evidence about an event.', source: 'AP Seminar · Research' },
  ],
  'AP Research': [
    { text: 'What is a hypothesis?', options: ['Testable prediction', 'Proven fact', 'Research question', 'Conclusion'], correctAnswer: 'Testable prediction', explanation: 'A hypothesis is a proposed explanation made on the basis of limited evidence.', source: 'AP Research · Methodology' },
  ],
  'AP 2-D Art and Design': [
    { text: 'Which of the following is a principle of design?', options: ['Balance', 'Color', 'Line', 'Shape'], correctAnswer: 'Balance', explanation: 'Balance is a principle; color, line, and shape are elements.', source: 'AP 2-D · Principles' },
  ],
  'AP 3-D Art and Design': [
    { text: 'What is subtractive sculpture?', options: ['Carving away material', 'Adding material', 'Casting', 'Assembling'], correctAnswer: 'Carving away material', explanation: 'Subtractive processes involve removing material.', source: 'AP 3-D · Processes' },
  ],
  'AP Drawing': [
    { text: 'What is cross-hatching?', options: ['Layering parallel lines', 'Blending with a stump', 'Using a single line', 'Stippling'], correctAnswer: 'Layering parallel lines', explanation: 'Cross-hatching uses intersecting sets of parallel lines.', source: 'AP Drawing · Techniques' },
  ],
  'LSAT': [
    { text: 'Which of the following is a logical fallacy?', options: ['Ad hominem', 'Syllogism', 'Premise', 'Conclusion'], correctAnswer: 'Ad hominem', explanation: 'Ad hominem attacks the person instead of the argument.', source: 'LSAT · Logical Reasoning' },
  ],
  'MCAT': [
    { text: 'What is the functional unit of the kidney?', options: ['Nephron', 'Neuron', 'Alveolus', 'Villus'], correctAnswer: 'Nephron', explanation: 'The nephron is responsible for filtering blood.', source: 'MCAT · Biology' },
  ],
  'GMAT': [
    { text: 'If x + y = 10 and x - y = 2, what is x?', options: ['6', '4', '8', '2'], correctAnswer: '6', explanation: 'Adding the equations gives 2x = 12, so x = 6.', source: 'GMAT · Quant' },
  ],
  'SAT': [
    { text: 'What is the value of f(3) if f(x) = x^2 - 2x + 1?', options: ['4', '2', '1', '0'], correctAnswer: '4', explanation: 'f(3) = 3^2 - 2(3) + 1 = 9 - 6 + 1 = 4.', source: 'SAT · Math' },
  ],
  'GRE': [
    { text: 'Choose the word most nearly opposite in meaning to EPHEMERAL:', options: ['Eternal', 'Brief', 'Sudden', 'Vague'], correctAnswer: 'Eternal', explanation: 'Ephemeral means short-lived; eternal means lasting forever.', source: 'GRE · Verbal' },
  ]
};

function TestPrepView({ user }: { user: User | null }) {
  const [selectedTest, setSelectedTest] = useState<string | null>(null);
  const [userResources, setUserResources] = useState<Resource[]>([]);
  const [isAddingResource, setIsAddingResource] = useState(false);
  const [newResource, setNewResource] = useState({ title: '', url: '', description: '' });
  const [isLoadingResources, setIsLoadingResources] = useState(false);

  useEffect(() => {
    if (!user || !selectedTest) {
      setUserResources([]);
      return;
    }
    setIsLoadingResources(true);
    const resourcesRef = collection(db, 'users', user.uid, 'resources');
    const q = query(resourcesRef, where('category', '==', selectedTest));
    
    const unsub = onSnapshot(q, (snap) => {
      setUserResources(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Resource)));
      setIsLoadingResources(false);
    }, (e) => {
      handleFirestoreError(e, OperationType.GET, 'resources');
      setIsLoadingResources(false);
    });
    return unsub;
  }, [user, selectedTest]);

  const handleAddCustomResource = async () => {
    if (!user || !selectedTest) return;
    if (!newResource.title || !newResource.url) {
      alert('Title and URL are required.');
      return;
    }
    if (!newResource.url.startsWith('http')) {
      alert('URL must start with http:// or https://');
      return;
    }

    try {
      const resource: Resource = {
        uid: user.uid,
        title: newResource.title,
        url: newResource.url,
        category: selectedTest, // Using category as the test name
        description: newResource.description,
        createdAt: new Date().toISOString(),
      };
      await addDoc(collection(db, 'users', user.uid, 'resources'), resource);
      setIsAddingResource(false);
      setNewResource({ title: '', url: '', description: '' });
    } catch (e) {
      alert('Failed to save resource');
    }
  };

  const deleteCustomResource = async (id: string) => {
    if (!user) return;
    await deleteDoc(doc(db, 'users', user.uid, 'resources', id)).catch(e => handleFirestoreError(e, OperationType.DELETE, 'resources'));
  };

  const [isConfiguring, setIsConfiguring] = useState(false);
  const [config, setConfig] = useState({ count: 5, difficulty: 'Medium', type: 'Multiple Choice', subtopic: 'All' });
  const [dynamicQuestions, setDynamicQuestions] = useState<Question[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [showExplanation, setShowExplanation] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [userAnswer, setUserAnswer] = useState('');
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [shuffledOptions, setShuffledOptions] = useState<string[]>([]);

  const questions = dynamicQuestions.length > 0 ? dynamicQuestions : (selectedTest ? TEST_BANKS[selectedTest as keyof typeof TEST_BANKS] || [] : []);
  const current = questions[currentIndex];

  useEffect(() => {
    if (current && current.options && current.options.length > 0) {
      setShuffledOptions(shuffleArray(current.options));
    } else {
      setShuffledOptions([]);
    }
  }, [currentIndex, current]);

  const handleStartPractice = async () => {
    if (!selectedTest) return;
    setIsGenerating(true);
    const generated = await generateTestQuestions(selectedTest, config.count, config.difficulty, config.type, config.subtopic);
    if (generated.length > 0) {
      setDynamicQuestions(generated);
    }
    setIsGenerating(false);
    setIsConfiguring(false);
    setCurrentIndex(0);
    setScore(0);
    setIsFinished(false);
    setShowExplanation(false);
    setUserAnswer('');
    setIsCorrect(null);
  };

  const handleAnswer = (opt: string) => {
    const correct = opt.trim().toLowerCase() === current.correctAnswer.trim().toLowerCase();
    setIsCorrect(correct);
    if (correct) setScore(prev => prev + 1);
    else if (user) {
      // Add to targeted practice
      const hash = btoa(current.text).slice(0, 16);
      setDoc(doc(db, 'users', user.uid, 'weakQuestions', hash), {
        uid: user.uid,
        questionHash: hash,
        questionData: current,
        source: current.source,
        streak: 0,
        lastAnsweredAt: new Date().toISOString()
      }, { merge: true }).catch(e => handleFirestoreError(e, OperationType.WRITE, 'weakQuestions'));
    }
    setShowExplanation(true);
  };

  const getSubtopics = (test: string) => {
    if (test.startsWith('AP')) {
      return ['All', 'Unit 1', 'Unit 2', 'Unit 3', 'Unit 4', 'Unit 5', 'Unit 6', 'Unit 7', 'Unit 8', 'Unit 9'];
    }
    if (test === 'ACT' || test === 'SAT' || test === 'PSAT') {
      return ['All', 'Math', 'English', 'Reading', 'Science', 'Writing'];
    }
    return ['All'];
  };

  if (!selectedTest) {
    return (
      <div className="space-y-8">
        <h2 className="text-2xl font-bold">Standardized Test Prep</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {Object.keys(TEST_BANKS).map(test => (
            <Card key={test} className="p-6 hover:shadow-md transition-all cursor-pointer group" onClick={() => { setSelectedTest(test); setIsConfiguring(true); setConfig({...config, subtopic: 'All'}); }}>
              <div className="w-12 h-12 bg-primary/10 text-primary rounded-xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <GraduationCap size={24} />
              </div>
              <h3 className="text-xl font-bold mb-2">{test}</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">Practice questions covering all major sections of the {test}.</p>
              {TEST_RESOURCES[test as keyof typeof TEST_RESOURCES] && (
                <div className="flex items-center gap-1.5 mb-4 text-[10px] font-bold text-red-500 uppercase tracking-wider">
                  <Youtube size={12} />
                  Includes Video Resources
                </div>
              )}
              <Button variant="ghost" className="w-full gap-2">
                Start Practice
                <ChevronRight size={18} />
              </Button>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (isConfiguring) {
    return (
      <div className="max-w-xl mx-auto space-y-8">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => setSelectedTest(null)}>
            <ChevronLeft size={18} />
          </Button>
          <h2 className="text-2xl font-bold">Configure: {selectedTest}</h2>
        </div>

        <Card className="p-8 space-y-6">
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-500">Topic / Unit</label>
              <select 
                value={config.subtopic}
                onChange={e => setConfig({...config, subtopic: e.target.value})}
                className="w-full p-3 rounded-xl border border-black/5 dark:border-white/5 bg-white dark:bg-[#1E1E1E] text-gray-900 dark:text-gray-100 font-bold outline-none focus:border-primary"
              >
                {getSubtopics(selectedTest).map(s => <option key={s} value={s} className="bg-white dark:bg-[#1E1E1E] text-gray-900 dark:text-gray-100">{s}</option>)}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-500">Number of Questions</label>
              <div className="flex items-center gap-4">
                {[5, 10, 15, 20].map(n => (
                  <button 
                    key={n}
                    onClick={() => setConfig({...config, count: n})}
                    className={cn(
                      "flex-1 py-2 rounded-xl border font-bold transition-all",
                      config.count === n ? "bg-primary text-white border-primary" : "border-black/5 dark:border-white/5 hover:bg-black/5"
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-500">Difficulty</label>
              <div className="flex items-center gap-4">
                {['Easy', 'Medium', 'Hard'].map(d => (
                  <button 
                    key={d}
                    onClick={() => setConfig({...config, difficulty: d})}
                    className={cn(
                      "flex-1 py-2 rounded-xl border font-bold transition-all",
                      config.difficulty === d ? "bg-primary text-white border-primary" : "border-black/5 dark:border-white/5 hover:bg-black/5"
                    )}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-500">Question Type</label>
              <div className="flex flex-col gap-2">
                {['Multiple Choice', 'Short Answer', 'Free Response'].map(t => (
                  <button 
                    key={t}
                    onClick={() => setConfig({...config, type: t})}
                    className={cn(
                      "w-full py-3 px-4 rounded-xl border font-bold transition-all text-left flex items-center justify-between",
                      config.type === t ? "bg-primary/10 text-primary border-primary" : "border-black/5 dark:border-white/5 hover:bg-black/5"
                    )}
                  >
                    {t}
                    {config.type === t && <CheckCircle2 size={18} />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <Button 
            size="lg" 
            className="w-full gap-2" 
            onClick={handleStartPractice}
            disabled={isGenerating}
          >
            {isGenerating ? <Sparkles size={20} className="animate-pulse" /> : <Play size={20} />}
            {isGenerating ? 'Generating Questions...' : 'Start Practice Session'}
          </Button>
        </Card>

        {/* Resources Section */}
        {selectedTest && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-bold flex items-center gap-2">
                <Youtube className="text-red-500" />
                Study Resources
              </h3>
              <Button 
                variant="ghost" 
                size="sm" 
                className="gap-2 border border-black/5 dark:border-white/5"
                onClick={() => setIsAddingResource(!isAddingResource)}
              >
                <Plus size={16} />
                Add Your Own
              </Button>
            </div>

            {isAddingResource && (
              <Card className="p-4 space-y-4 border-primary/20 bg-primary/5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input 
                    placeholder="Resource Title"
                    value={newResource.title}
                    onChange={e => setNewResource({...newResource, title: e.target.value})}
                    className="p-2 rounded-lg bg-white dark:bg-black/20 outline-none border border-black/5 dark:border-white/5 font-medium"
                  />
                  <input 
                    placeholder="URL (https://...)"
                    value={newResource.url}
                    onChange={e => setNewResource({...newResource, url: e.target.value})}
                    className="p-2 rounded-lg bg-white dark:bg-black/20 outline-none border border-black/5 dark:border-white/5 font-medium"
                  />
                </div>
                <textarea 
                  placeholder="Short description..."
                  value={newResource.description}
                  onChange={e => setNewResource({...newResource, description: e.target.value})}
                  className="w-full p-2 rounded-lg bg-white dark:bg-black/20 outline-none border border-black/5 dark:border-white/5 h-20 resize-none font-medium"
                />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setIsAddingResource(false)}>Cancel</Button>
                  <Button size="sm" onClick={handleAddCustomResource}>Save Resource</Button>
                </div>
              </Card>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Default Recommended Resources */}
              {TEST_RESOURCES[selectedTest as keyof typeof TEST_RESOURCES]?.map((res, i) => (
                <a 
                  key={`default-${i}`} 
                  href={res.url} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="p-4 bg-white dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-xl hover:bg-gray-50 dark:hover:bg-white/10 transition-all group flex flex-col h-full relative"
                >
                  <div className="flex justify-between items-start mb-2">
                    <p className="font-bold group-hover:text-primary transition-colors text-sm">{res.title}</p>
                    <ExternalLink size={14} className="text-gray-400 group-hover:text-primary transition-colors shrink-0" />
                  </div>
                  <p className="text-[10px] text-gray-500 dark:text-gray-400 flex-grow">{res.description}</p>
                  <div className="mt-2 text-[8px] font-black uppercase tracking-widest text-primary/50">Recommended</div>
                </a>
              ))}

              {/* User Custom Resources */}
              {userResources.map((res) => (
                <div 
                  key={res.id} 
                  className="p-4 bg-white dark:bg-white/5 border border-primary/20 rounded-xl hover:bg-primary/5 transition-all group flex flex-col h-full relative"
                >
                  <button 
                    onClick={() => deleteCustomResource(res.id!)}
                    className="absolute top-2 right-2 p-1 text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all"
                  >
                    <Trash2 size={14} />
                  </button>
                  <a href={res.url} target="_blank" rel="noopener noreferrer" className="flex-grow">
                    <div className="flex justify-between items-start mb-2 pr-6">
                      <p className="font-bold text-sm line-clamp-1">{res.title}</p>
                      <ExternalLink size={14} className="text-primary shrink-0" />
                    </div>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400 line-clamp-2">{res.description || 'Your custom study resource.'}</p>
                  </a>
                  <div className="mt-2 text-[8px] font-black uppercase tracking-widest text-green-500">My Resource</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (isFinished) {
    return (
      <Card className="p-8 text-center max-w-xl mx-auto">
        <h2 className="text-3xl font-black mb-2">Results: {selectedTest}</h2>
        <p className="text-gray-500 dark:text-gray-400 mb-8">You got {score} out of {questions.length} correct.</p>
        <div className="flex flex-col gap-3">
          <Button size="lg" className="w-full" onClick={() => { setIsConfiguring(true); setDynamicQuestions([]); }}>Try Again</Button>
          <Button size="lg" variant="ghost" className="w-full" onClick={() => setSelectedTest(null)}>Back to Tests</Button>
        </div>

        {/* Resources Section at end of quiz */}
        {selectedTest && TEST_RESOURCES[selectedTest as keyof typeof TEST_RESOURCES] && (
          <div className="space-y-4 pt-8 text-left border-t border-black/5 dark:border-white/5 mt-8">
            <h3 className="text-xl font-bold flex items-center gap-2">
              <Youtube className="text-red-500" />
              Keep Learning
            </h3>
            <div className="grid grid-cols-1 gap-3">
              {TEST_RESOURCES[selectedTest as keyof typeof TEST_RESOURCES].map((res, i) => (
                <a 
                  key={i} 
                  href={res.url} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="p-4 bg-white dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-xl hover:bg-gray-50 dark:hover:bg-white/10 transition-all group flex items-center justify-between"
                >
                  <div className="flex flex-col">
                    <p className="font-bold group-hover:text-primary transition-colors">{res.title}</p>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400">{res.description}</p>
                  </div>
                  <ChevronRight size={18} className="text-gray-400 group-hover:text-primary transition-colors" />
                </a>
              ))}
            </div>
          </div>
        )}
      </Card>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={() => setSelectedTest(null)} className="gap-2">
          <ChevronLeft size={18} />
          Exit
        </Button>
        <span className="text-sm font-bold text-gray-400 dark:text-gray-500">{selectedTest} · {currentIndex + 1}/{questions.length}</span>
      </div>

      <Card className="p-8 space-y-6">
        <p className="text-lg font-medium leading-relaxed">{current.text}</p>
        
        {shuffledOptions.length > 0 ? (
          <div className="grid grid-cols-1 gap-3">
            {shuffledOptions.map((opt, i) => (
              <button
                key={i}
                disabled={showExplanation}
                onClick={() => handleAnswer(opt)}
                className={cn(
                  "w-full p-4 text-left rounded-xl border transition-all font-medium flex items-center gap-4",
                  showExplanation 
                    ? opt.trim().toLowerCase() === current.correctAnswer.trim().toLowerCase()
                      ? "bg-teal-50 dark:bg-teal-500/10 border-teal-500 text-teal-700 dark:text-teal-400" 
                      : "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-400 opacity-50"
                    : "border-black/5 dark:border-white/5 hover:border-primary dark:hover:border-primary hover:bg-primary/5 dark:hover:bg-primary/10"
                )}
              >
                <span className="w-8 h-8 rounded-lg bg-black/5 dark:bg-white/5 flex items-center justify-center text-xs font-bold">
                  {String.fromCharCode(65 + i)}
                </span>
                {opt}
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <textarea 
              disabled={showExplanation}
              placeholder="Type your answer here..."
              value={userAnswer}
              onChange={e => setUserAnswer(e.target.value)}
              className="w-full h-32 p-4 rounded-xl border border-black/5 dark:border-white/5 bg-transparent outline-none focus:border-primary transition-all resize-none"
            />
            {!showExplanation && (
              <Button className="w-full" onClick={() => handleAnswer(userAnswer)}>Submit Answer</Button>
            )}
          </div>
        )}

        {showExplanation && (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn(
              "p-6 rounded-xl space-y-4 border",
              isCorrect ? "bg-teal-50 dark:bg-teal-500/5 border-teal-200 dark:border-teal-900/30" : "bg-red-50 dark:bg-red-500/5 border-red-200 dark:border-red-900/30"
            )}
          >
            <div className="flex items-center gap-3">
              <div className={cn(
                "w-10 h-10 rounded-full flex items-center justify-center",
                isCorrect ? "bg-teal-100 text-teal-600" : "bg-red-100 text-red-600"
              )}>
                {isCorrect ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
              </div>
              <div>
                <p className="text-sm font-bold">{isCorrect ? 'Correct!' : 'Not quite right'}</p>
                {!isCorrect && <p className="text-xs opacity-70">Correct Answer: {current.correctAnswer}</p>}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-bold opacity-70">Explanation</p>
              <p className="text-sm leading-relaxed">{current.explanation}</p>
            </div>

            <Button 
              className="w-full" 
              onClick={() => {
                if (currentIndex < questions.length - 1) {
                  setCurrentIndex(prev => prev + 1);
                  setShowExplanation(false);
                  setUserAnswer('');
                  setIsCorrect(null);
                } else {
                  setIsFinished(true);
                }
              }}
            >
              Next Question
            </Button>
          </motion.div>
        )}
      </Card>
    </div>
  );
}

// --- Homework Help View ---

function HomeworkHelpView({ user }: { user: User | null }) {
  const [sessions, setSessions] = useState<TutorSession[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant', text: string, image?: string }[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [subject, setSubject] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [selectedImage, setSelectedImage] = useState<{ file: File, preview: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isTyping]);

  // Load sessions
  useEffect(() => {
    if (!user) {
      setIsLoadingSessions(false);
      return;
    }
    setIsLoadingSessions(true);
    const sessionsRef = collection(db, 'users', user.uid, 'tutorSessions');
    const q = query(sessionsRef, orderBy('lastUpdatedAt', 'desc'));
    const unsub = onSnapshot(q, (snap) => {
      setSessions(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as TutorSession)));
      setIsLoadingSessions(false);
    }, (e) => {
      handleFirestoreError(e, OperationType.GET, 'tutorSessions');
      setIsLoadingSessions(false);
    });
    return unsub;
  }, [user]);

  // Handle session selection
  useEffect(() => {
    if (activeSessionId) {
      const session = sessions.find(s => s.id === activeSessionId);
      if (session) {
        setMessages(session.messages);
        setSubject(session.subject);
      }
    } else {
      setMessages([]);
      setSubject(null);
    }
  }, [activeSessionId, sessions]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const preview = URL.createObjectURL(file);
      setSelectedImage({ file, preview });
    }
  };

  const handleSend = async () => {
    if (!input.trim() && !selectedImage) return;
    const userMsg = input;
    const imageToUpload = selectedImage;
    
    setIsTyping(true);
    setInput('');
    setSelectedImage(null);

    let imageUrl = '';
    let imageData: { data: string; mimeType: string } | undefined;

    if (imageToUpload && user) {
      const storageRef = ref(storage, `users/${user.uid}/tutor_images/${Date.now()}_${imageToUpload.file.name}`);
      await uploadBytes(storageRef, imageToUpload.file);
      imageUrl = await getDownloadURL(storageRef);

      // Convert to base64 for Gemini
      const reader = new FileReader();
      imageData = await new Promise((resolve) => {
        reader.onload = () => {
          const base64 = (reader.result as string).split(',')[1];
          resolve({ data: base64, mimeType: imageToUpload.file.type });
        };
        reader.readAsDataURL(imageToUpload.file);
      });
    }

    const newMessages = [...messages, { role: 'user' as const, text: userMsg, image: imageUrl }];
    setMessages(newMessages);

    let currentSubject = subject;
    if (!currentSubject) {
      currentSubject = await detectSubject(userMsg || "Help with this image");
      setSubject(currentSubject);
    }

    const history = newMessages.map(m => ({ 
      role: m.role === 'user' ? 'user' : 'model', 
      parts: [{ text: m.text }] 
    }));
    
    const response = await getTutorResponse(currentSubject, newMessages[0].text || "Help with this image", history.slice(1), imageData);
    
    const finalMessages = [...newMessages, { role: 'assistant' as const, text: response }];
    setMessages(finalMessages);
    setIsTyping(false);

    // Save to Firestore
    if (user) {
      const sessionData: any = {
        uid: user.uid,
        subject: currentSubject,
        messages: finalMessages,
        lastUpdatedAt: new Date().toISOString(),
        title: (newMessages[0].text || "Image Problem").slice(0, 40) + ((newMessages[0].text?.length || 0) > 40 ? '...' : '')
      };

      if (activeSessionId) {
        await updateDoc(doc(db, 'users', user.uid, 'tutorSessions', activeSessionId), sessionData)
          .catch(e => handleFirestoreError(e, OperationType.UPDATE, 'tutorSessions'));
      } else {
        const docRef = await addDoc(collection(db, 'users', user.uid, 'tutorSessions'), sessionData)
          .catch(e => handleFirestoreError(e, OperationType.CREATE, 'tutorSessions'));
        if (docRef) setActiveSessionId(docRef.id);
      }
    }
  };

  const createNewSession = () => {
    setActiveSessionId(null);
    setMessages([]);
    setSubject(null);
  };

  const deleteSession = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!user) return;
    await deleteDoc(doc(db, 'users', user.uid, 'tutorSessions', id))
      .catch(e => handleFirestoreError(e, OperationType.DELETE, 'tutorSessions'));
    if (activeSessionId === id) createNewSession();
  };

  return (
    <div className="max-w-6xl mx-auto h-[calc(100vh-12rem)] flex gap-6 relative">
      {/* Sidebar */}
      <AnimatePresence>
        {isSidebarOpen && (
          <>
            {/* Mobile Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSidebarOpen(false)}
              className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 sm:hidden"
            />
            <motion.div 
              initial={{ width: 0, opacity: 0, x: -20 }}
              animate={{ width: window.innerWidth < 640 ? '85%' : 280, opacity: 1, x: 0 }}
              exit={{ width: 0, opacity: 0, x: -20 }}
              className={cn(
                "flex flex-col gap-4 overflow-hidden z-50",
                "fixed inset-y-0 left-0 bg-white dark:bg-[#121212] sm:relative sm:bg-transparent"
              )}
            >
            <div className="flex items-center justify-between sm:hidden p-4 border-b border-black/5 dark:border-white/5">
              <span className="font-bold">Chat History</span>
              <Button variant="ghost" size="sm" onClick={() => setIsSidebarOpen(false)}>
                <XCircle size={20} />
              </Button>
            </div>
            <div className="p-4 sm:p-0 flex flex-col gap-4 h-full">
              <Button onClick={() => { createNewSession(); if(window.innerWidth < 640) setIsSidebarOpen(false); }} className="w-full gap-2 py-3">
                <Plus size={18} />
                New Chat
              </Button>
              <div className="flex-grow overflow-y-auto space-y-2 pr-2">
                {isLoadingSessions ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="p-3 space-y-2">
                      <Skeleton className="w-3/4 h-4" />
                      <Skeleton className="w-1/2 h-3" />
                    </div>
                  ))
                ) : sessions.map(s => (
                  <div 
                    key={s.id}
                    onClick={() => { setActiveSessionId(s.id!); if(window.innerWidth < 640) setIsSidebarOpen(false); }}
                    className={cn(
                      "p-3 rounded-xl cursor-pointer transition-all group flex items-center justify-between",
                      activeSessionId === s.id ? "bg-primary/10 text-primary border border-primary/20" : "hover:bg-black/5 dark:hover:bg-white/5 border border-transparent"
                    )}
                  >
                    <div className="flex flex-col overflow-hidden">
                      <span className="text-sm font-bold truncate">{s.title}</span>
                      <span className="text-[10px] opacity-50 font-medium">{s.subject} • {new Date(s.lastUpdatedAt).toLocaleDateString()}</span>
                    </div>
                    <button 
                      onClick={(e) => deleteSession(e, s.id!)}
                      className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-500 transition-all"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>

      {/* Main Chat Area */}
      <Card className="flex-grow flex flex-col overflow-hidden relative">
        <div className="p-4 border-b border-black/5 dark:border-white/5 bg-gray-50 dark:bg-white/5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg transition-colors"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-primary" />
              <span className="font-bold">Socratic Tutor</span>
              {subject && <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-bold">{subject}</span>}
            </div>
          </div>
        </div>

        <div className="flex-grow overflow-y-auto p-6 space-y-6">
          {messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-4 text-gray-400">
              <HelpCircle size={48} />
              <div>
                <p className="text-lg font-bold text-gray-600 dark:text-gray-300">How can I help you today?</p>
                <p className="text-sm">Paste a problem, ask a question, or upload an image.</p>
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={cn("flex", m.role === 'user' ? "justify-end" : "justify-start")}>
              <div className={cn(
                "max-w-[80%] p-4 rounded-2xl text-sm leading-relaxed",
                m.role === 'user' ? "bg-primary text-white shadow-lg shadow-primary/10" : "bg-gray-100 dark:bg-white/10 text-gray-800 dark:text-gray-200"
              )}>
                {m.image && (
                  <img 
                    src={m.image} 
                    alt="Uploaded problem" 
                    className="max-w-full rounded-lg mb-3 border border-white/20" 
                    referrerPolicy="no-referrer"
                  />
                )}
                <div className="markdown-body">
                  <ReactMarkdown 
                    remarkPlugins={[remarkMath]} 
                    rehypePlugins={[rehypeKatex]}
                    components={{
                      code({ node, inline, className, children, ...props }: any) {
                        const match = /language-(\w+)/.exec(className || '');
                        if (!inline && match && match[1] === 'graph') {
                          return <GraphComponent data={String(children).replace(/\n$/, '')} />;
                        }
                        return (
                          <code className={className} {...props}>
                            {children}
                          </code>
                        );
                      }
                    }}
                  >
                    {m.text}
                  </ReactMarkdown>
                </div>
              </div>
            </div>
          ))}
          {isTyping && (
            <div className="flex justify-start">
              <div className="bg-gray-100 dark:bg-white/10 p-4 rounded-2xl flex gap-1">
                <div className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" />
                <div className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:0.2s]" />
                <div className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:0.4s]" />
              </div>
            </div>
          )}
          <div ref={scrollRef} />
        </div>

        <div className="p-4 border-t border-black/5 dark:border-white/5 bg-white dark:bg-[#1E1E1E]">
          {selectedImage && (
            <div className="mb-3 relative inline-block">
              <img src={selectedImage.preview} alt="Preview" className="h-20 w-20 object-cover rounded-lg border-2 border-primary" />
              <button 
                onClick={() => setSelectedImage(null)}
                className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 shadow-lg"
              >
                <X size={12} />
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <input 
              type="file"
              ref={fileInputRef}
              onChange={handleImageSelect}
              accept="image/*"
              className="hidden"
            />
            <button 
              onClick={() => fileInputRef.current?.click()}
              className="p-3 hover:bg-black/5 dark:hover:bg-white/5 rounded-xl transition-colors text-gray-400"
            >
              <Upload size={20} />
            </button>
            <input 
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSend()}
              placeholder="Type your response..."
              className="flex-grow bg-gray-50 dark:bg-white/5 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary/20 transition-all text-gray-900 dark:text-gray-100"
            />
            <Button onClick={handleSend} disabled={isTyping}>
              <Send size={20} />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

// --- Targeted Practice View ---

function TargetedPracticeView({ user }: { user: User | null }) {
  const [weakQuestions, setWeakQuestions] = useState<WeakQuestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showExplanation, setShowExplanation] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [isConfiguring, setIsConfiguring] = useState(true);
  const [config, setConfig] = useState({ masteryThreshold: 3, mode: 'Auto' });
  const [shuffledOptions, setShuffledOptions] = useState<string[]>([]);

  const current = weakQuestions[currentIndex]?.questionData;
  const useMultipleChoice = config.mode === 'Multiple Choice' || (config.mode === 'Auto' && current?.options?.length > 0);

  useEffect(() => {
    if (current && useMultipleChoice) {
      const options = current.options.length > 0 
        ? current.options 
        : [current.correctAnswer, 'Option B', 'Option C', 'Option D'];
      setShuffledOptions(shuffleArray(options));
    } else {
      setShuffledOptions([]);
    }
  }, [currentIndex, current, useMultipleChoice]);

  useEffect(() => {
    if (!user) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const weakRef = collection(db, 'users', user.uid, 'weakQuestions');
    const unsub = onSnapshot(weakRef, (snap) => {
      setWeakQuestions(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as WeakQuestion)));
      setIsLoading(false);
    }, (e) => {
      handleFirestoreError(e, OperationType.GET, 'weakQuestions');
      setIsLoading(false);
    });
    return unsub;
  }, [user]);

  const handleAnswer = async (isCorrect: boolean) => {
    if (!user) return;
    const current = weakQuestions[currentIndex];
    const newStreak = isCorrect ? current.streak + 1 : 0;
    
    if (newStreak >= config.masteryThreshold) {
      // Mastered!
      await deleteDoc(doc(db, 'users', user.uid, 'weakQuestions', current.id!)).catch(e => handleFirestoreError(e, OperationType.DELETE, 'weakQuestions'));
      // Update profile mastered count
      const profileRef = doc(db, 'users', user.uid);
      updateDoc(profileRef, {
        masteredQuestionsCount: increment(1)
      }).catch(e => handleFirestoreError(e, OperationType.UPDATE, 'users'));
    } else {
      await updateDoc(doc(db, 'users', user.uid, 'weakQuestions', current.id!), {
        streak: newStreak,
        lastAnsweredAt: new Date().toISOString()
      }).catch(e => handleFirestoreError(e, OperationType.UPDATE, 'weakQuestions'));
    }
    
    setShowExplanation(true);
  };

  if (isLoading) {
    return (
      <div className="max-w-md mx-auto space-y-8">
        <div className="text-center space-y-4">
          <Skeleton className="w-48 h-10 mx-auto" />
          <Skeleton className="w-64 h-4 mx-auto" />
        </div>
        <Card className="p-8 space-y-6">
          <Skeleton className="w-full h-12" />
          <Skeleton className="w-full h-12" />
          <Skeleton className="w-full h-12" />
        </Card>
      </div>
    );
  }

  if (weakQuestions.length === 0) {
    return (
      <div className="h-96 flex flex-col items-center justify-center text-center space-y-4">
        <div className="w-20 h-20 bg-teal-100 dark:bg-teal-500/20 text-teal-600 dark:text-teal-400 rounded-full flex items-center justify-center">
          <CheckCircle2 size={40} />
        </div>
        <div>
          <h2 className="text-2xl font-bold">All caught up!</h2>
          <p className="text-gray-500 dark:text-gray-400">You've mastered all your weak spots. Keep studying!</p>
        </div>
      </div>
    );
  }

  if (isConfiguring) {
    return (
      <div className="max-w-md mx-auto space-y-8">
        <div className="text-center space-y-2">
          <h2 className="text-3xl font-black">Targeted Practice</h2>
          <p className="text-gray-500">Focus on the {weakQuestions.length} questions you've missed.</p>
        </div>

        <Card className="p-8 space-y-6">
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-500">Mastery Goal</label>
              <div className="flex gap-2">
                {[3, 5, 10].map(n => (
                  <button 
                    key={n}
                    onClick={() => setConfig({...config, masteryThreshold: n})}
                    className={cn(
                      "flex-1 py-2 rounded-xl border font-bold transition-all",
                      config.masteryThreshold === n ? "bg-primary text-white border-primary" : "border-black/5 dark:border-white/5"
                    )}
                  >
                    {n}x Correct
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-gray-400">How many times in a row must you get it right to "master" it?</p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-500">Practice Mode</label>
              <div className="flex flex-col gap-2">
                {['Auto', 'Multiple Choice', 'Self-Grade'].map(m => (
                  <button 
                    key={m}
                    onClick={() => setConfig({...config, mode: m})}
                    className={cn(
                      "w-full py-3 px-4 rounded-xl border font-bold text-left flex items-center justify-between",
                      config.mode === m ? "bg-primary/10 text-primary border-primary" : "border-black/5 dark:border-white/5"
                    )}
                  >
                    {m}
                    {config.mode === m && <CheckCircle2 size={18} />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <Button size="lg" className="w-full" onClick={() => setIsConfiguring(false)}>Start Session</Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => setIsConfiguring(true)}>
            <ChevronLeft size={18} />
          </Button>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Target size={24} className="text-red-500" />
            Targeted Practice
          </h2>
        </div>
        <span className="text-sm font-bold text-gray-400 dark:text-gray-500">{currentIndex + 1} of {weakQuestions.length}</span>
      </div>

      <Card className="p-8 space-y-6">
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500">Source: {weakQuestions[currentIndex].source}</span>
          <div className="flex gap-1">
            {Array.from({ length: config.masteryThreshold }).map((_, i) => (
              <div key={i} className={cn("w-6 h-1.5 rounded-full", i < weakQuestions[currentIndex].streak ? "bg-teal-500" : "bg-gray-200 dark:bg-white/10")} />
            ))}
          </div>
        </div>

        <p className="text-lg font-medium leading-relaxed">{current.text}</p>
        
        {useMultipleChoice ? (
          <div className="grid grid-cols-1 gap-3">
            {shuffledOptions.map((opt, i) => (
              <button
                key={i}
                disabled={showExplanation}
                onClick={() => handleAnswer(opt.trim().toLowerCase() === current.correctAnswer.trim().toLowerCase())}
                className={cn(
                  "w-full p-4 text-left rounded-xl border transition-all font-medium flex items-center gap-4",
                  showExplanation 
                    ? opt.trim().toLowerCase() === current.correctAnswer.trim().toLowerCase()
                      ? "bg-teal-50 dark:bg-teal-500/10 border-teal-500 text-teal-700 dark:text-teal-400" 
                      : "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-400 opacity-50"
                    : "border-black/5 dark:border-white/5 hover:border-primary dark:hover:border-primary hover:bg-primary/5 dark:hover:bg-primary/10"
                )}
              >
                <span className="w-8 h-8 rounded-lg bg-black/5 dark:bg-white/5 flex items-center justify-center text-xs font-bold">
                  {String.fromCharCode(65 + i)}
                </span>
                {opt}
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {!showAnswer ? (
              <Button className="w-full" onClick={() => setShowAnswer(true)}>Show Answer</Button>
            ) : (
              <div className="p-6 bg-primary/10 rounded-xl border border-primary/20 text-center">
                <p className="text-xl font-bold text-primary">{current.correctAnswer}</p>
                <div className="flex justify-center gap-4 mt-6">
                  <Button variant="ghost" onClick={() => { handleAnswer(false); setShowAnswer(false); }} className="text-red-500">Still wrong</Button>
                  <Button variant="secondary" onClick={() => { handleAnswer(true); setShowAnswer(false); }}>Got it right!</Button>
                </div>
              </div>
            )}
          </div>
        )}

        {showExplanation && (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-4 bg-gray-50 dark:bg-white/5 rounded-xl space-y-2"
          >
            <p className="text-sm font-bold text-gray-700 dark:text-gray-300">Explanation</p>
            <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">{current.explanation}</p>
            <Button 
              className="w-full mt-4" 
              onClick={() => {
                setShowAnswer(false);
                if (currentIndex < weakQuestions.length - 1) {
                  setCurrentIndex(prev => prev + 1);
                  setShowExplanation(false);
                } else {
                  setCurrentIndex(0);
                  setShowExplanation(false);
                }
              }}
            >
              Next Question
            </Button>
          </motion.div>
        )}
      </Card>
    </div>
  );
}
