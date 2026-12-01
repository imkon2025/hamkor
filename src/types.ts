export type UserRole = 'super_admin' | 'admin' | 'teacher' | 'student';

export type CourseName = 'English' | 'Chinese' | 'Korean' | 'German' | 'TOEFL' | string;

export const DEFAULT_COURSES: string[] = [
  'English',
  'Chinese',
  'Korean',
  'German',
  'TOEFL',
];

export const ROLE_LABELS_TG: Record<UserRole, string> = {
  super_admin: 'Роҳбари кулл',
  admin: 'Маъмури марказ',
  teacher: 'Омӯзгор',
  student: 'Донишҷӯ',
};

export const ATTENDANCE_LABELS_TG: Record<'present' | 'absent' | 'late', string> = {
  present: 'Ҳозир',
  absent: 'Ғоиб',
  late: 'Дермонда',
};

export const BLUEPRINT_LIMITS = {
  NAME_MAX: 120,
  EMAIL_MAX: 150,
  PHONE_MAX: 40,
  SCHEDULE_MAX: 100,
  TITLE_MAX: 160,
  DESCRIPTION_MAX: 400,
  NOTE_MAX: 300,
  COURSES_MAX: 20,
  TEACHER_COURSES_MAX: 10,
  QUESTIONS_MAX: 30,
  DUE_DATE_MAX: 32,
} as const;

export interface Center {
  id: string;
  name: string;
  courses: string[];
  isActive: boolean;
  adminEmail?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserAccount {
  uid: string;
  email: string;
  fullName: string;
  phone?: string;
  role: UserRole;
  centerId: string;
  isActive: boolean;
  mustChangePassword: boolean;
  linkedRecordId?: string;
  inviteCode?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuthInvite {
  inviteCode: string;
  centerId: string;
  centerName: string;
  role: 'admin' | 'teacher' | 'student';
  fullName: string;
  targetEmail: string;
  linkedRecordId?: string;
  used: boolean;
  claimedByUid?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Teacher {
  id: string;
  centerId: string;
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  courses: string[];
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Group {
  id: string;
  centerId: string;
  name: string;
  course: string;
  teacherId: string;
  teacherUid: string;
  teacherName: string;
  schedule: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  id: string;
  centerId: string;
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  groupId: string;
  groupName: string;
  course: string;
  teacherUid: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JournalEntry {
  id: string;
  centerId: string;
  groupId: string;
  teacherUid: string;
  studentId: string;
  studentUid: string;
  studentName: string;
  date: string;
  attendance: 'present' | 'absent' | 'late';
  grade?: number | null;
  note?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AttendanceStatus = 'present' | 'absent' | 'late';

export interface AttendanceRecord {
  id: string;
  centerId: string;
  groupId: string;
  studentId: string;
  studentUid: string;
  studentName: string;
  date: string;
  status: AttendanceStatus;
  teacherId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GradeRecord {
  id: string;
  centerId: string;
  groupId: string;
  studentId: string;
  studentUid: string;
  studentName: string;
  date: string;
  score: number;
  comment: string;
  teacherId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TestQuestion {
  id: string;
  type: 'mcq' | 'written';
  prompt: string;
  options?: string[];
  points: number;
}

export type TestStatus = 'draft' | 'published' | 'unpublished';

export interface WeeklyTest {
  id: string;
  centerId: string;
  course: string;
  groupId: string;
  title: string;
  description?: string;
  durationMinutes: number;
  teacherUid: string;
  teacherName: string;
  isPublished: boolean;
  status?: TestStatus;
  publishedAt?: unknown;
  dueDate?: string;
  questions: TestQuestion[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnswerKeyItem {
  questionId: string;
  type: 'mcq' | 'written';
  correctIndex?: number;
  sampleAnswer?: string;
  explanation?: string;
}

export interface TestAnswerKey {
  testId: string;
  centerId: string;
  teacherUid: string;
  answers: AnswerKeyItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubmissionAnswerItem {
  questionId: string;
  selectedIndex?: number | null;
  writtenText?: string;
  isCorrect?: boolean | null;
  pointsAwarded?: number;
}

export interface TestSubmission {
  id: string;
  centerId: string;
  testId: string;
  testTitle: string;
  course: string;
  groupId: string;
  studentId: string;
  studentUid: string;
  studentName: string;
  teacherUid: string;
  answers: SubmissionAnswerItem[];
  autoScore: number;
  manualScore: number;
  totalScore: number;
  maxScore: number;
  percentage: number;
  timeSpentSeconds?: number;
  status: 'pending_review' | 'graded';
  submittedAt?: unknown;
  gradedAt?: unknown;
}
