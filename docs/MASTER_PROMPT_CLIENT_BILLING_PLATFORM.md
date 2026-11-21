# MASTER DEVELOPMENT PROMPT --- MULTI-CLIENT BILL GENERATION PLATFORM

Act as a Senior MERN Stack Developer, Software Architect, Security
Engineer, and UI/UX Designer.

Develop a professional, secure, responsive, multi-client Bill Generation
and Management Web Application using the existing MERN Stack boilerplate
in this repository.

The application allows businesses to manage their company information,
buyers, generate bills using a standard fixed template, view bill
history, edit bills while preserving previous versions, download PDFs,
and print bills.

This is NOT a GST compliance, GST filing, or legal invoice-generation
platform. The document will follow the supplied GST-style bill layout,
but do not claim legal GST compliance or implement government
integrations.

Keep the architecture practical, maintainable, and appropriate for small
and medium-sized businesses.

------------------------------------------------------------------------

# BILL DESIGN REFERENCE FILES — ALREADY SAVED IN THE REPOSITORY

The user has saved both bill reference images in the repository at:

`docs/references/`

The exact filenames are:

- `docs/references/blank-bill-reference.jpg` — the blank Mahadev Polymers bill. Use this as the primary reference for the standard bill form, layout and structure.
- `docs/references/completed-bill-reference.jpg` — the completed sample bill. Use this to understand how populated bill details, calculations and totals should appear.

These files have already been saved by the user following the instructed folder structure. Do not ask the user to upload or save them again.

Before implementing the bill form, PDF generation or print layout, open and inspect both files directly from `docs/references/`. If either file is missing or cannot be opened, report that clearly instead of guessing its contents.

Do not hardcode Mahadev Polymers information. Populate the fixed template dynamically using the authenticated Client's saved company profile.

---

# 1. FIRST TASK --- INSPECT THE EXISTING MERN BOILERPLATE

Before writing or modifying code, inspect the existing repository
thoroughly.

The repository already contains a generic MERN boilerplate. Reuse and
extend it rather than recreating the project.

Read: - `AGENTS.md` - `README.md` - `PRODUCT.md`, if present - Existing
architecture documentation. - Existing project memory and development
status.

Inspect: - `client/` - `server/` - `docs/` - Existing authentication and
JWT implementation. - Protected frontend routes. - Backend authorization
middleware. - Database configuration. - API client. - Existing UI
components. - Tailwind and design configuration. - Installed
dependencies and design skills.

Check Git status before making changes.

### Boilerplate reuse rules

-   Do not recreate the existing MERN project.
-   Do not create another frontend or backend.
-   Reuse working authentication, routing, API utilities and UI
    components.
-   Do not unnecessarily reinstall existing dependencies.
-   Do not replace working configurations without a reason.
-   Extend existing architecture instead of duplicating it.
-   Keep the generic boilerplate clean.
-   Add project-specific functionality only where required.

After inspection, provide a concise implementation plan and identify any
conflicts between existing code and these requirements.

------------------------------------------------------------------------

# 2. PROJECT OBJECTIVE

Build a multi-client bill-generation platform with exactly two initial
roles:

1.  Admin
2.  Client

One Client account represents one company.

Admin manages client accounts and access.

Clients independently manage their company information, buyers, bills,
bill history and downloads.

All client data must remain completely isolated.

There must be one common login page.

There must be no public signup or registration page.

------------------------------------------------------------------------

# 3. USER ROLES

## Admin

Admin responsibilities:

-   Create client accounts.
-   View all client accounts.
-   View individual client details.
-   Edit client information.
-   Reset client login credentials.
-   Freeze client accounts.
-   Unfreeze client accounts.
-   Search and filter clients.
-   View account status.
-   View onboarding completion.
-   Review relevant account activity.

Admin does NOT generate, upload, or provide bills.

Admin only manages client accounts and platform access.

## Client

One Client account represents one company.

Client responsibilities:

-   Complete company onboarding.
-   View and edit company profile.
-   Manage multiple company contacts.
-   Manage multiple company addresses.
-   Manage multiple GST registrations.
-   Manage saved buyers.
-   Generate bills.
-   View previously generated bills.
-   Edit previously generated bills.
-   View bill version history.
-   Download bills as PDF.
-   Print bills.

Clients must only access their own information.

------------------------------------------------------------------------

# 4. AUTHENTICATION AND LOGIN

There must be only ONE login page.

Do not create: - Signup page. - Public registration. - Public client
account creation. - Public Admin registration.

Admin accounts must be created through a secure seed script or
controlled setup process.

Only Admin can create Client accounts.

### Client creation process

1.  Admin creates a Client account.
2.  Admin enters basic account information.
3.  The application creates login credentials or a temporary password.
4.  Client receives credentials through the configured communication
    process.
5.  Client logs in.
6.  First login redirects to company onboarding.
7.  Client completes company details.
8.  Client enters the dashboard.

### Login page

Fields: - Email or username. - Password.

After authentication: - Admin redirects to Admin dashboard. - Client
redirects to Client dashboard or onboarding.

If a Client cannot log in, show:

"Unable to access your account? Please contact the administrator."

Do not add public signup or unnecessary password recovery workflows.

### JWT security

Reuse and complete the existing boilerplate authentication system.

Requirements: - Short-lived access JWT. - Refresh JWT. - Secure HttpOnly
cookies. - Password hashing using bcrypt. - Refresh token rotation. -
Session revocation. - Logout. - Authentication middleware. - Role-based
authorization. - Protected frontend routes. - Protected backend APIs. -
Secure cookie and CORS configuration. - Appropriate CSRF protection.

Never store refresh tokens in localStorage or sessionStorage.

Never trust frontend roles or client IDs.

------------------------------------------------------------------------

# 5. PROTECTED ROUTES AND DATA ISOLATION

Create or reuse: - PublicRoute. - ProtectedRoute. - RoleRoute. -
OnboardingRoute.

Backend middleware: - authenticate - authorizeRoles -
requireActiveClient - validateRequest

Admin APIs require role `admin`.

Client APIs require role `client` and an active associated Client
account.

Every client-owned database record must be scoped to the authenticated
Client ID.

Use the authenticated database-backed identity:

``` js
const clientId = req.user.clientId;
```

Never rely on a clientId submitted by the frontend to establish
ownership.

Protect: - Client profiles. - Contacts. - Addresses. - GST
registrations. - Buyers. - Bills. - Bill versions. - PDF downloads. -
Audit history.

Test cross-client access using direct API requests and manipulated
resource IDs.

------------------------------------------------------------------------

# 6. ADMIN PANEL

### Sidebar

1.  Dashboard
2.  All Clients
3.  Create Client
4.  Settings

### Dashboard

Display: - Total clients. - Active clients. - Frozen clients. - Recently
created accounts. - Incomplete profiles.

### All Clients

Display: - Company name. - Client username/email. - Contact
information. - Account creation date. - Onboarding status. - Account
status.

Actions: - View. - Edit. - Reset password. - Freeze. - Unfreeze.

Support search and filtering.

### Create Client

Fields: - Company/account name. - Primary contact person. - Email. -
Phone. - Login username/email. - Temporary password or securely
generated credentials.

Do not require the Admin to complete all company profile details. The
Client completes those after login.

Admin must never generate or manage Client bills.

------------------------------------------------------------------------

# 7. CLIENT ONBOARDING AND PROFILE

First login redirects to company onboarding.

Support:

### Company details

-   Legal company name.
-   Trade name.
-   Company logo.
-   Business description/type, optional.
-   Email.
-   Website, optional.

### Multiple contacts

Each contact: - Contact person. - Designation. - Phone. - Email. -
Contact type. - Default indicator.

Allow adding, editing and deleting contacts.

### Multiple addresses

Each address: - Address label. - Address type. - Address lines. -
Area. - City. - State. - State code. - PIN. - Country. - Default
indicator.

Support registered office, factory, warehouse, billing, dispatch and
other addresses.

### Multiple GST registrations

Each registration: - GSTIN. - State. - State code. - Associated
address. - Registration type, if needed. - Active/inactive status. -
Default registration.

Allow multiple registrations per Client.

### Bill preferences

-   Bill prefix.
-   Starting sequence.
-   Default payment terms.
-   Terms and conditions.
-   Logo visibility.
-   Signature visibility.
-   Company stamp visibility.
-   Default address.
-   Default GST registration.

Allow profile updates after onboarding.

Historical bills must not change when the Client updates profile
details.

------------------------------------------------------------------------

# 8. CLIENT DASHBOARD AND NAVIGATION

### Sidebar

1.  Dashboard
2.  Generate Bill
3.  My Bills
4.  Buyers
5.  My Profile
6.  Settings

### Dashboard

Display: - Total bills. - Bills generated this month. - Recent bills. -
Recent bill activity. - Quick Generate Bill action.

Use actual database data.

Do not add unnecessary analytics or reports.

------------------------------------------------------------------------

# 9. BUYER MANAGEMENT

Create a dedicated Buyers section.

Each Client has its own saved buyers.

Buyer fields: - Buyer/business name. - Contact person. - GSTIN. -
Email. - Phone. - Billing address. - Shipping address. - State. - State
code. - PIN. - Optional notes.

Features: - Add. - Edit. - View. - Delete when safe. - Search. - Select
buyer in bill form.

When a saved buyer is selected, automatically populate available
details.

When a new buyer is entered in the bill form, save the details against
the authenticated Client after successful bill generation.

Avoid creating duplicate buyer records.

------------------------------------------------------------------------

# 10. STANDARD BILL TEMPLATE

Use the two uploaded bill images as the primary design references.

-   The blank Mahadev Polymers bill is the main reference for layout.
-   The completed bill is the reference for populated output.

The generated document must closely resemble the reference layout.

Do not replace it with a generic modern invoice design.

The layout is fixed and controlled by the application. Clients enter
information but cannot customize the template.

### Company header

Display: - Logo. - GSTIN. - State code. - TAX INVOICE heading as shown
in the reference. - Phone. - Company name. - Business description. -
Address. - Email.

Automatically populate details from the Client profile.

### Invoice details

-   Reverse charge: Yes/No.
-   Invoice number.
-   Invoice date.

Generate unique numbers using a configurable prefix and atomic sequence.

### Buyer information

-   M/s / Buyer name.
-   Billing address.
-   Shipping address.
-   State code.
-   GSTIN.

Include saved buyer dropdown and new buyer entry.

### Other details

-   Purchase Order Number.
-   Date.
-   Place of Supply.
-   Time of Supply.
-   G.R. Number.
-   G.R. Date.
-   Vehicle Number.
-   Transport.

### Dynamic goods table

Columns: - Serial number. - Description of goods/services. - HSN/SAC. -
Quantity. - UOM. - Rate. - Amount.

Allow adding, editing and removing rows.

Common units: - KGS. - PCS. - NOS. - MTR. - LTR. - BOX. - BAG. - TON. -
Custom.

### Calculations

Support: - Total sale value. - Discount. - Taxable value. - Freight. -
Packaging. - Insurance. - SGST. - CGST. - IGST. - Round off. - Grand
total. - Amount in words.

Support CGST + SGST and IGST.

Use decimal-safe monetary calculations. Backend must recalculate and
validate financial values.

### Footer

Include: - Terms and conditions. - Declaration. - E. & O.E. - Authorized
signature area. - Company stamp area. - Computer-generated document
text, where appropriate.

Do not claim legal GST compliance.

------------------------------------------------------------------------

# 11. BILL GENERATION WORKFLOW

1.  Client opens Generate Bill.
2.  Company details are prefilled.
3.  Client selects a saved buyer or enters a new buyer.
4.  Client enters invoice details.
5.  Client adds goods/services.
6.  Client enters applicable tax and charges.
7.  Totals are calculated.
8.  Client previews the bill.
9.  Client generates and saves it.
10. The bill is stored with its first version.
11. Client can download or print it.

All bills belong to the authenticated Client.

------------------------------------------------------------------------

# 12. PDF GENERATION, DOWNLOAD AND PRINT --- MANDATORY

The application must support both PDF downloading and direct printing.

These are separate actions and both must work.

## A. PDF generation

Generate an A4 PDF matching the supplied reference.

Include: - Company header. - Buyer details. - Invoice details. - Goods
table. - Tax and charges. - Grand total. - Amount in words. - Terms and
conditions. - Signature and stamp areas.

Ensure: - Correct margins. - No overlapping text. - No clipped
content. - Readable typography. - Correct column widths. - Multipage
support. - Repeated table headers on subsequent pages. - Consistent
borders and spacing.

Provide a preview before final use.

## B. Download

Provide a clearly visible Download PDF action.

The downloaded PDF must represent the selected bill version.

## C. Direct print

Provide a clearly visible Print action.

When clicked: - Open the browser's native print dialog or an equivalent
print workflow. - Print the formatted bill, not the application
dashboard. - Use A4 paper configuration. - Hide navigation, buttons,
sidebars and application UI. - Preserve the bill's tables, borders,
fonts, spacing and alignment. - Avoid blank extra pages. - Prevent
content clipping.

Create a dedicated print layout or print stylesheet using appropriate
`@media print` rules.

Do not simply call `window.print()` on the entire dashboard.

## D. Print from bill history

Clients must also be able to print previously generated bills.

If an older version is selected, print that exact historical version
rather than the latest version.

## E. Mobile printing

Make the print action accessible on mobile.

Use the device/browser's supported print workflow. If a browser does not
support direct printing, provide a clear PDF download/open option so the
user can print through the device's PDF viewer.

Verify PDF and print output on desktop and mobile.

------------------------------------------------------------------------

# 13. MY BILLS

Create a dedicated bill history page.

Display: - Bill number. - Buyer name. - Bill date. - Taxable value. -
Tax amount. - Grand total. - Last updated date.

Features: - Search by bill number. - Search by buyer. - Filter by
date. - Filter by status. - Pagination. - View. - Edit. - Download
PDF. - Print. - View version history.

All results must be scoped to the authenticated Client.

------------------------------------------------------------------------

# 14. BILL EDITING AND VERSION HISTORY --- OPTION B

Never overwrite previous bill versions.

Example: - Version 1: Original bill. - Version 2: Buyer address
updated. - Version 3: Goods quantity updated.

Rules: - Preserve every previous version. - Save each successful edit as
a new version. - Keep the same logical bill record and bill number
unless a separate correction workflow is introduced. - Display the
latest version by default. - Allow viewing older versions. - Allow
downloading older PDFs. - Allow printing older versions. - Store version
number, modification date and actor. - Preserve immutable snapshots. -
Failed edits must not affect the previous valid version.

------------------------------------------------------------------------

# 15. MY PROFILE

Allow Clients to: - View and edit company details. - Manage multiple
contacts. - Manage multiple addresses. - Manage multiple GST
registrations. - Update company logo. - Update bill preferences. -
Update terms and conditions.

Profile changes must not modify historical bill snapshots.

------------------------------------------------------------------------

# 16. FREEZE AND UNFREEZE

Admin can manually freeze or unfreeze Clients.

Frozen Clients: - Cannot log in. - Cannot refresh sessions. - Cannot
access protected APIs. - Lose access through existing sessions. - See a
clear frozen-account message.

Preserve all data.

Record: - Freeze date. - Reason. - Admin who froze the account. -
Unfreeze date.

Do not implement subscription or payment-based freezing.

------------------------------------------------------------------------

# 17. DATABASE MODELS

Use Mongoose models:

### User

-   name
-   email
-   username
-   passwordHash
-   role
-   clientId
-   isActive
-   onboardingCompleted
-   timestamps

### Client

-   userId
-   legalName
-   tradeName
-   logo
-   contacts\[\]
-   addresses\[\]
-   gstRegistrations\[\]
-   invoicePreferences
-   isFrozen
-   frozenAt
-   frozenReason
-   timestamps

### RefreshSession

-   userId
-   tokenHash
-   expiresAt
-   revokedAt
-   timestamps

### Buyer

-   clientId
-   name
-   contactPerson
-   GSTIN
-   email
-   phone
-   billingAddress
-   shippingAddress
-   state
-   stateCode
-   notes
-   timestamps

### Bill

-   clientId
-   billNumber
-   financialYear
-   sequenceNumber
-   currentVersion
-   currentSnapshot
-   status
-   createdBy
-   timestamps

### BillVersion

-   billId
-   clientId
-   versionNumber
-   completeBillSnapshot
-   changedBy
-   changeSummary
-   createdAt

### BillCounter

-   clientId
-   financialYear
-   prefix
-   lastSequence

### AuditLog

-   actorUserId
-   actorRole
-   clientId
-   action
-   entityType
-   entityId
-   details
-   timestamp

Add appropriate validation, indexes and compound uniqueness constraints.

Use atomic bill sequence generation.

Do not create subscription, software payment or transaction models.

------------------------------------------------------------------------

# 18. API STRUCTURE

Organize APIs:

``` text
/api/auth
/api/admin/clients
/api/client/profile
/api/client/buyers
/api/client/bills
/api/client/settings
/api/audit
/api/health
```

Protect every endpoint.

Derive Client ID from the authenticated user.

Verify ownership for bill views, edits, versions, downloads, printing
and exports.

------------------------------------------------------------------------

# 19. AUDIT LOGGING AND AI PROJECT MEMORY

Maintain persistent MongoDB audit records for meaningful actions.

### Admin actions

-   Client created.
-   Client details edited.
-   Password reset.
-   Account frozen.
-   Account unfrozen.

### Client actions

-   Onboarding completed.
-   Profile updated.
-   Contact/address/GST registration changed.
-   Buyer created, edited or deleted.
-   Bill generated.
-   Bill edited.
-   Bill version created.
-   PDF downloaded.
-   Bill printed, where the print workflow can reliably record the
    event.

Record actor, role, Client ID, action, entity, timestamp and safe
metadata.

Never log passwords, tokens or secrets.

Separately maintain AI coding agent project memory using: - AGENTS.md -
docs/ARCHITECTURE.md - docs/DEVELOPMENT_STATUS.md -
docs/SESSION_HANDOFF.md - docs/DECISIONS.md when needed.

Update these files after substantial work so future agents can continue
without losing context.

Do not confuse application audit logs with AI project documentation.

------------------------------------------------------------------------

# 20. MOBILE-FIRST AND RESPONSIVE DESIGN --- CRITICAL REQUIREMENT

The entire application must work properly on mobile, tablet, laptop and
desktop.

Do not build a desktop-only application and attempt to fix mobile layout
at the end.

Use a mobile-first responsive development approach from the beginning.

### Required viewport testing

At minimum, verify: - Small mobile: 320--375px. - Standard mobile:
390--430px. - Tablet: 768px. - Laptop: 1024--1440px. - Large desktop:
1440px and above.

### Responsive navigation

Desktop: - Sidebar navigation. - Main content area. - Appropriate
content width.

Mobile: - Collapsible drawer or compact navigation. - Accessible menu
button. - Proper overlay and close behavior. - No permanently visible
desktop sidebar. - Adequate touch targets.

### Responsive forms

-   Use one-column layouts on narrow screens.
-   Use two-column layouts where space allows.
-   Labels must remain readable.
-   Inputs must not overflow.
-   Buttons must be easy to tap.
-   Dialogs must fit the screen.
-   Long forms must scroll correctly.
-   Important actions must remain accessible.

### Responsive tables

Do not allow wide tables to break the entire page.

For goods tables: - Use a horizontally scrollable table container where
appropriate. - Alternatively, provide a mobile-friendly stacked row/card
layout. - Keep field labels understandable. - Do not hide essential bill
information.

For bill history and buyer lists: - Use responsive table/card
patterns. - Keep view, edit, download and print actions accessible.

### Bill generation on mobile

Clients must be able to: - Complete the bill form on mobile. - Select
saved buyers. - Add and edit goods rows. - Enter quantities and rates. -
Review calculations. - Preview the bill. - Generate the bill. - Download
its PDF. - Print using supported device workflows.

Do not make bill creation dependent on desktop-only interactions.

### Responsive PDF and print

The bill preview should fit the available screen while retaining the
original document proportions.

The final PDF and printed bill must preserve the standard A4 layout
regardless of the screen size used to generate it.

Do not convert the final printed A4 document into a mobile-shaped
invoice.

### General mobile quality

-   No horizontal overflow at the page level.
-   No overlapping elements.
-   No cut-off buttons.
-   No tiny unreadable text.
-   No broken modals.
-   No inaccessible navigation.
-   No hover-only interactions.
-   Respect safe areas on mobile devices.
-   Support keyboard navigation and focus states.

Use responsive Tailwind breakpoints and reusable layout patterns.

Do not introduce a separate mobile application.

------------------------------------------------------------------------

# 21. UI/UX DESIGN

Reuse the existing design foundation and relevant installed skills.

Design principles: - Clean and professional. - Consistent typography. -
Proper spacing. - Clear hierarchy. - Responsive components. - Accessible
controls. - Useful loading, empty and error states. - Light and dark
themes. - Subtle, purposeful animations.

The bill PDF should match the reference documents even if the web
interface is more modern.

Do not compromise print accuracy for decorative design.

------------------------------------------------------------------------

# 22. SECURITY AND TESTING

Verify:

### Authentication

-   No public signup.
-   Valid and invalid login.
-   JWT refresh.
-   Logout and revocation.
-   Admin/client role restrictions.
-   Frozen account restrictions.

### Client isolation

Use two test Clients and verify they cannot access each other's
profiles, buyers, bills, versions or PDFs.

### Bill functionality

-   Company autofill.
-   Buyer selection and saving.
-   Multiple line items.
-   GST-style calculations.
-   Unique numbering.
-   Version history.
-   Old version PDF download.
-   Old version printing.
-   Current version printing.

### Responsive testing

-   Login on mobile.
-   Admin client management on mobile.
-   Client dashboard on mobile.
-   Onboarding on mobile.
-   Buyer management on mobile.
-   Bill generation on mobile.
-   Bill preview on mobile.
-   PDF download on mobile.
-   Print workflow on mobile.
-   No horizontal page overflow.

Use browser-based visual testing at the specified viewport sizes where
available.

Do not claim a layout is responsive without verifying it.

------------------------------------------------------------------------

# 23. DEVELOPMENT PHASES

1.  Inspect and understand the existing boilerplate.
2.  Complete authentication and Admin account management.
3.  Implement Client creation and freeze/unfreeze.
4.  Implement onboarding and profile management.
5.  Implement Buyers.
6.  Implement standard bill form.
7.  Implement calculations and numbering.
8.  Implement PDF preview, download and printing.
9.  Implement bill history and version control.
10. Implement audit logging.
11. Verify mobile responsiveness across all modules.
12. Perform security, functional and deployment checks.

Do not build every module simultaneously.

------------------------------------------------------------------------

# 24. FINAL EXECUTION RULES

-   Inspect and reuse the existing boilerplate.
-   Use exactly two roles: Admin and Client.
-   No public signup.
-   Admin manages accounts only.
-   Clients generate their own bills.
-   One Client account represents one company.
-   Support multiple contacts, addresses and GST registrations.
-   Support saved buyers.
-   Use the uploaded blank bill as the primary design reference.
-   Prefill company details.
-   Use a fixed standard bill template.
-   Preserve every bill version.
-   Support PDF preview and download.
-   Support direct printing.
-   Support printing historical versions.
-   Build mobile-first and verify responsive behavior.
-   Protect all frontend routes and backend APIs.
-   Enforce complete Client data isolation.
-   Record meaningful actions in persistent audit logs.
-   Maintain AI project memory.
-   Do not create subscriptions, software payments or software
    transaction functionality.
-   Do not introduce unnecessary enterprise architecture.

At the end of each substantial phase, report: - Features implemented. -
Files created or modified. - APIs and database changes. - Security
checks. - Tests executed and results. - Desktop and mobile
verification. - Known limitations. - Updated project memory. - Next
development tasks.

**FINAL GOAL:** Deliver a secure, professional, mobile-responsive
multi-client bill-generation platform built on the existing MERN
boilerplate, with Admin account management, Client onboarding, saved
buyers, a fixed bill template matching the supplied reference, accurate
calculations, PDF download, direct printing, immutable bill version
history, and persistent audit records.
