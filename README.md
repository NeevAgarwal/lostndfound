# FindIt

FindIt is a campus lost and found app designed to use Supabase Auth, Postgres, Row Level Security, and a private Storage bucket. The repository contains the client integration and database schema. Live persistence is enabled only after you create a Supabase project, apply the schema, and set the project URL and publishable key.

## Connect a Supabase project

1. Create a Supabase project in the Supabase Dashboard. Choose a region near your college and save the database password securely.
2. In the Supabase Dashboard, open SQL Editor and run all of supabase/schema.sql.
3. Open the project's Connect dialog or Settings > API Keys. Copy the Project URL and the publishable key (preferred) or legacy anon key into js/supabase-config.js.
4. In Authentication > URL Configuration, set the site URL to http://localhost:8000 for local use. Add http://localhost:8000/** and your deployed site to allowed redirect URLs. For Vercel, include https://your-project.vercel.app/** (and your custom domain if used) so signup and password recovery can return to FindIt.
5. In Authentication > Providers, enable Email. Set the Auth password minimum to 12 characters to match the app's validation. Email confirmation is recommended. Configure an SMTP provider before production so confirmation and recovery messages can be delivered reliably.
6. Start the local web server with npm start, then open http://localhost:8000.

The sign-in page uses Supabase email/password authentication. Student registration creates a student-only profile through the database trigger in `supabase/schema.sql`; authority roles cannot be supplied by the browser. If email confirmation is enabled, the sign-in page can resend the verification email. Password recovery emails return to `reset-password.html`, where a valid recovery session can set a new password. The confirmation and recovery redirect URLs must be in Supabase's allowed redirect URLs.

The Supabase project URL and publishable/anon key are designed for browser use. Never paste a secret key or service-role key into this app. RLS is the security boundary for every browser request.

## Set up the first college authority

Student registrations are active without manual college approval. Authority access remains separate and cannot be granted through signup metadata. Use this one-time owner-controlled setup for the first authority:

1. Register through the student registration form using the official authority email and a unique student ID value such as AUTHORITY-1.
2. If email confirmation is enabled, confirm the account.
3. In the Supabase SQL Editor, run the following statement with the exact account email:

    update public.profiles
       set role = 'authority', approval_status = 'approved', rejection_reason = '', updated_at = now()
     where email = lower('authority@college.edu');

4. Confirm that exactly one row was changed. The account can now sign in at the Authority Portal. Delete any duplicate or test accounts before use.

Perform authority role changes only as the Supabase project owner in SQL Editor. The client has no permission to change profile roles or approval status.

## Approval and data access

- Signups create an active student profile; students do not wait for manual account approval. Role assignment is set by a database trigger, not by browser input. Supabase email confirmation, if enabled, is still required before the first sign-in.
- Signed-in students can submit lost and found reports. A report appears in the public item list and announcements immediately with an **Under Review** label; the database creates one announcement per report. College authorities can approve or reject the report, and a rejection removes it from public views while preserving the record and decision note.
- Public pages never show reporter names, student IDs, email addresses, phone numbers, or claim evidence. Students cannot contact each other through the site. Return requests are handled by college authorities.
- Public item queries use an explicit safe column list. Reporter identifiers and contacts are only returned by the authority-gated `authority_items` view; the `my_items` view returns only the signed-in student's own reports.
- Signed-in students can request a return for an approved found item they did not report. A student can have one active request per item; different students may request the same item. Only the claimant and college authorities can read claim evidence. The authority portal shows item details, claimant profile, and evidence; approval requires the authority to check the claimant's college ID in person, verify ownership evidence, and complete the physical handover. The database checks these attestations, writes decisions to the audit log, rejects other active requests for that returned item, then marks it returned and closes its announcement.
- Authorities can resolve an approved lost report with an audited note, remove inappropriate or duplicate reports without erasing the record, and deactivate official announcements. Found items are marked returned only through the verified handover workflow.
- Authority actions run through database functions that check the caller's approved authority profile. Direct browser updates to roles, approvals, claims, audit history, and announcements are denied.
- Report photos are compressed in the browser and uploaded to a private Storage bucket. Short-lived signed URLs are created only when the viewer can read the related public report, their own report, or the authority queue.
- The event date is stored as a calendar date. There is no approximate-time field.

If you already ran the schema, run the updated supabase/schema.sql again in SQL Editor. It activates existing student accounts, removes the student-account review function, migrates the pending-claim constraint, report status checks, announcement trigger and policies, and installs the guarded return-review, report-removal, resolution, and announcement-management functions. The schema can be rerun safely.

## Run and deploy

The Node server only serves static files; Supabase handles authentication and all persistence. No database password, Supabase secret key, or backend package is needed locally.

For deployment, serve the static files over HTTPS, set the correct Supabase Auth site and redirect URLs, use production email delivery, and restrict authority account creation to approved college staff. Review the policies in supabase/schema.sql before changing access rules.

The previous local SQLite data is not automatically copied to Supabase. This setup starts with an empty Supabase project.

