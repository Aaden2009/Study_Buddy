export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  totalFocusMinutes: number;
  masteredQuestionsCount: number;
  createdAt: string;
}

export interface Note {
  id?: string;
  uid: string;
  title: string;
  content: string;
  questions: { term: string; definition: string }[];
  createdAt: string;
}

export interface Question {
  id?: string;
  text: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  passage?: string | null;
  source: string;
}

export interface WeakQuestion {
  id?: string;
  uid: string;
  questionHash: string;
  questionData: Question;
  source: string;
  streak: number;
  lastAnsweredAt: string;
}

export interface FocusSession {
  id?: string;
  uid: string;
  duration: number;
  type: 'focus' | 'short-break' | 'long-break';
  completedAt: string;
}

export interface CustomSound {
  id: string;
  uid: string;
  name: string;
  url: string;
  createdAt: string;
}

export interface TutorSession {
  id?: string;
  uid: string;
  subject: string;
  title: string;
  messages: { role: 'user' | 'assistant'; text: string; image?: string }[];
  lastUpdatedAt: string;
}

export interface Resource {
  id?: string;
  uid: string;
  title: string;
  url: string;
  category: string;
  description: string;
  createdAt: string;
}

export type View = 'home' | 'focus' | 'notes' | 'test-prep' | 'homework-help' | 'targeted-practice';
