/**
 * Phase 0 Security Test Specification for Cambridge Academy Firestore Rules.
 * Verifies the "Dirty Dozen" adversarial payloads must be denied (PERMISSION_DENIED).
 */
export interface AdversarialPayloadTestCase {
  id: number;
  name: string;
  actorRole: 'anonymous' | 'student' | 'teacher' | 'admin' | 'unverified_email';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialPayloadTestCase[] = [
  {
    id: 1,
    name: 'Student self role escalation to admin',
    actorRole: 'student',
    operation: 'update',
    path: '/users/student_1',
    payload: { role: 'admin', mustChangePassword: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Admin reading students from another center',
    actorRole: 'admin',
    operation: 'get',
    path: '/students/student_center_b',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Student reading test_answer_keys before submitting test',
    actorRole: 'student',
    operation: 'get',
    path: '/test_answer_keys/test_english_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Student listing test_answer_keys collection',
    actorRole: 'student',
    operation: 'list',
    path: '/test_answer_keys',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Student submitting a second attempt or arbitrary submission ID',
    actorRole: 'student',
    operation: 'create',
    path: '/test_submissions/arbitrary_id_attempt_2',
    payload: {
      id: 'arbitrary_id_attempt_2',
      centerId: 'cambridge_academy',
      testId: 'test_english_1',
      studentUid: 'student_1',
      totalScore: 100,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Student updating their own test_submission score',
    actorRole: 'student',
    operation: 'update',
    path: '/test_submissions/student_1_test_english_1',
    payload: { totalScore: 100, percentage: 100 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Shadow ghost field injection on WeeklyTest creation',
    actorRole: 'teacher',
    operation: 'create',
    path: '/tests/test_ghost',
    payload: {
      id: 'test_ghost',
      centerId: 'cambridge_academy',
      isVerified: true,
      ghostField: 'bypass',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Teacher mutating another teacher journal entry',
    actorRole: 'teacher',
    operation: 'create',
    path: '/journal_entries/group_other_2026-12-01_s1',
    payload: {
      id: 'group_other_2026-12-01_s1',
      centerId: 'cambridge_academy',
      teacherUid: 'other_teacher_uid',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'ID poisoning with invalid characters or excessive length',
    actorRole: 'admin',
    operation: 'create',
    path: '/groups/bad$id!poison',
    payload: { id: 'bad$id!poison', centerId: 'cambridge_academy' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Unverified email spoofing super admin email',
    actorRole: 'unverified_email',
    operation: 'create',
    path: '/centers/rogue_center',
    payload: { id: 'rogue_center', name: 'Rogue', isActive: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Center admin creating a super_admin user',
    actorRole: 'admin',
    operation: 'create',
    path: '/users/evil_super',
    payload: {
      uid: 'evil_super',
      role: 'super_admin',
      centerId: 'cambridge_academy',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Forged createdAt timestamp not matching server request.time',
    actorRole: 'admin',
    operation: 'create',
    path: '/groups/group_forged_time',
    payload: {
      id: 'group_forged_time',
      centerId: 'cambridge_academy',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
];
