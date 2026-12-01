# Security Specification: Cambridge Academy Multi-Center Platform

## Data Invariants
1. **Strict Center Isolation**: Every center-scoped record (`teachers`, `groups`, `students`, `journal_entries`, `tests`, `test_answer_keys`, `test_submissions`) carries a valid `centerId` matching an existing `/centers/{centerId}` document. Users in Center A can never read or mutate Center B documents.
2. **Server-Enforced RBAC**: Roles (`super_admin`, `admin`, `teacher`, `student`) live exclusively in `/users/{uid}`. Users can never elevate their own `role`, reassign their `centerId`, or activate/deactivate themselves.
3. **Bootstrapped Super Admin Verification**: The runtime super admin email check requires `request.auth.token.email_verified == true`.
4. **PII Isolation**: Student and teacher emails and phone numbers are never readable by other students or teachers from unrelated groups.
5. **Protected Test Answer Keys**: `/test_answer_keys/{testId}` is strictly unreadable by students until `/test_submissions/{studentUid}_{testId}` exists. `list` queries on `test_answer_keys` are denied for students.
6. **Single-Attempt Test Lock**: `/test_submissions/{submissionId}` enforces deterministic ID `${request.auth.uid}_${testId}`, denies updates/deletes by students, and rejects duplicate creates.
7. **Schema & Timestamp Integrity**: Every write passes `isValid[Entity]()` checking required fields, `hasOnly()` key allowlists, string length bounds, ID regexes, and `request.time` timestamp integrity.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Privilege Escalation**: Student updates `/users/{studentUid}` with `{ "role": "admin" }`.
2. **Cross-Center Read**: Admin of Center A calls `get` or `list` on `/students` where `centerId == "center_b"`.
3. **Pre-Submission Answer Key Leak**: Student reads `/test_answer_keys/{testId}` before `/test_submissions/{uid}_{testId}` exists.
4. **Answer Key List Scraping**: Student queries `list` on `/test_answer_keys`.
5. **Second Test Attempt**: Student attempts `create` on `/test_submissions/{uid}_{testId}` a second time or uses a custom random ID.
6. **Student Score Tampering**: Student attempts `update` on `/test_submissions/{uid}_{testId}` to change `totalScore` to `100`.
7. **Shadow Ghost Field Injection**: Teacher creates a test with `{ ..., "isVerified": true, "secretBypass": 1 }`.
8. **Teacher Cross-Group Access**: Teacher A attempts to read or write `/journal_entries` belonging to Teacher B (`teacherUid != request.auth.uid`).
9. **ID Poisoning**: Attacker writes to `/groups/{1500_char_invalid_id}` or `/centers/bad$id!`.
10. **Email Spoofing**: Unverified user (`email_verified: false`) claims super admin email to create a center.
11. **Admin Role Escalation**: Center Admin attempts to create a `super_admin` or `admin` user in `/users/{uid}`.
12. **Timestamp Forgery**: Client attempts to create a center or test with a backdated `createdAt` not equal to `request.time`.
