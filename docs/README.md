# SupportDesk – IT Service Ticket Management System

SupportDesk is a web-based help-desk system where employees report IT problems, technicians resolve them, and administrators manage the workload through a dashboard. Every ticket has an owner, a status and a full history, so requests no longer get lost in calls, chats and spreadsheets.

Built as an MCA project at Jagan Institute of Management Studies, Rohini (GGSIPU).

**Stack:** React · Node.js · Express · MySQL · JWT · Chart.js

<!-- TODO: add a screenshot of the admin dashboard -->
![Admin dashboard]("C:\Users\Pallak Anand\Downloads\SEM3\IT Support Ticket Management\IT-Service-Ticket-Management-System\docs\screenshots\login.png")

---

## Features

**Employee**
- Raise tickets with title, description, category and priority
- Track own tickets and discuss them through comments
- Confirm or reject a resolution; a ticket closes only after the employee confirms

**Technician**
- Personal queue of assigned tickets
- Update status and add resolution notes (notes are required to mark a ticket resolved)
- Comment on tickets

**Administrator**
- Dashboard with summary cards and interactive charts (status, priority, category, technician workload)
- Queue of unassigned tickets and manual assignment
- User management (create, edit, activate or deactivate users)
- Reports with CSV export and an activity log
- Technician specialisations and live workload view

**Platform**
- JWT login with three roles: `EMPLOYEE`, `TECHNICIAN`, `ADMIN`
- Role rules enforced on the server, not only in the interface
- Full ticket history (who changed what, old and new value, when)

---

## How tickets are handled

```mermaid
stateDiagram-v2
    [*] --> OPEN: Employee raises ticket
    OPEN --> ASSIGNED: Auto-assigned or admin assigns
    ASSIGNED --> IN_PROGRESS: Technician starts work
    IN_PROGRESS --> RESOLVED: Technician adds notes and resolves
    RESOLVED --> CLOSED: Employee confirms
    RESOLVED --> IN_PROGRESS: Employee rejects the fix
    CLOSED --> [*]
```

Key rules:

- **Automatic assignment.** When a ticket is created, it is assigned to a technician who is qualified for that category and has the fewest active tickets.
- **Capacity limit.** A technician can hold at most 5 active tickets (`OPEN`, `ASSIGNED`, `IN_PROGRESS`). If no qualified technician has capacity, the ticket stays `OPEN` for an administrator to assign.
- **Concurrency safety.** Ticket creation and updates run in transactions, and technician rows are locked with `FOR UPDATE` so simultaneous requests cannot overload one technician.
- **Employee confirmation.** Technicians and admins cannot close a ticket directly. Only the employee who raised it can confirm the fix.
- **Closed tickets are read-only.**
- **Live account check.** The server re-checks the user's role and active status on every request, so deactivating a user or changing a role takes effect immediately.

---

## Tech stack

| Layer | Technology |
|---|---|
| Front end | React, Chart.js |
| Back end | Node.js, Express |
| Database | MySQL (`mysql2`) |
| Authentication | JSON Web Tokens (HS256, 4-hour expiry), `bcryptjs` password hashing |
| Other | `cors`, `dotenv` |

---

## Getting started

### Prerequisites

- Node.js 18 or newer
- MySQL 8 (or compatible)
- Git

### 1. Clone the repository

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
```

### 2. Create the database

Create an empty database and run the setup SQL.

```sql
CREATE DATABASE supportdesk;
```

```bash
# TODO: replace with your actual SQL file name(s)
mysql -u <user> -p supportdesk < database/schema.sql
```

The schema includes these tables: `users`, `tickets`, `categories`, `technician_categories`, `ticket_comments`, `ticket_history`. Technicians must be linked to categories in `technician_categories`, otherwise automatic assignment has nobody to choose from.

### 3. Configure the back end

Create a `.env` file in the back-end folder:

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=your_mysql_user
DB_PASSWORD=your_mysql_password
DB_NAME=supportdesk
JWT_SECRET=use_a_long_random_string
PORT=5000
```

Never commit `.env`. Make sure it is listed in `.gitignore`.

### 4. Run the back end

```bash
cd server          # TODO: use your back-end folder name
npm install
npm start          # TODO: or: node server.js
```

The API runs at `http://localhost:5000`. Check it with `GET /api/health`, which should report that the backend and database are connected.

### 5. Run the front end

```bash
cd client          # TODO: use your front-end folder name
npm install
npm run dev
```

The app opens at `http://localhost:5173`. The back end allows this origin through CORS; if you change the front-end port, update the `cors` setting in the server file.

### Demo accounts

<!-- TODO: fill in your own seeded demo users, or delete this section -->

| Role | Email | Password |
|---|---|---|
| Admin | `admin@example.com` | `<password>` |
| Technician | `tech@example.com` | `<password>` |
| Employee | `employee@example.com` | `<password>` |

---

## API overview

All routes except login and health need the header `Authorization: Bearer <token>`.

| Method and endpoint | Who can use it | Purpose |
|---|---|---|
| `POST /api/auth/login` | Public | Log in and receive a token |
| `GET /api/health` | Public | Check API and database connection |
| `GET /api/tickets` | All roles | List tickets (admin: all, employee: own, technician: assigned) |
| `POST /api/tickets` | Employee | Raise a ticket (auto-assigned when possible) |
| `PATCH /api/tickets/:id` | Admin, Technician | Change status, technician or resolution notes |
| `PATCH /api/tickets/:id/confirmation` | Employee | Confirm or reject a resolution |
| `GET /api/tickets/:id/comments` | All roles (own tickets) | Read comments |
| `POST /api/tickets/:id/comments` | All roles (own tickets) | Add a comment |
| `GET /api/tickets/:id/history` | All roles (own tickets) | Ticket history |
| `GET /api/technicians` | Admin | Technicians with specialisations and active ticket count |
| `GET /api/analytics` | Admin | Data for dashboard cards and charts |

Further admin, technician and employee endpoints (users, reports, profile and so on) are defined in `adminRoutes`, `technicianRoutes` and `employeeRoutes`.

Typical responses use these status codes: `200`/`201` success, `400` invalid input, `401` not logged in or expired session, `403` role not allowed, `404` not found, `409` technician at capacity, `500` server error.

---

## Database overview

```mermaid
erDiagram
    USERS ||--o{ TICKETS : "creates"
    USERS ||--o{ TICKETS : "is assigned"
    CATEGORIES ||--o{ TICKETS : "classifies"
    USERS ||--o{ TECHNICIAN_CATEGORIES : "specialises in"
    CATEGORIES ||--o{ TECHNICIAN_CATEGORIES : "covered by"
    TICKETS ||--o{ TICKET_COMMENTS : "has"
    TICKETS ||--o{ TICKET_HISTORY : "logs"
    USERS ||--o{ TICKET_COMMENTS : "writes"
    USERS ||--o{ TICKET_HISTORY : "performs"
```

Example query used for the dashboard status chart:

```sql
SELECT status, COUNT(*) AS total
FROM tickets
GROUP BY status;
```

---

## Project structure

<!-- TODO: adjust to match your actual folders -->

```
supportdesk/
├── server/        Express API, database access, route files
├── client/        React application (pages, components, API helpers)
├── database/      SQL setup scripts
└── docs/          Screenshots and report material
```

---

## Security notes

- Passwords are stored only as salted `bcrypt` hashes.
- All SQL uses parameterised queries to prevent SQL injection.
- Tokens are signed with `JWT_SECRET` and expire after 4 hours.
- Role checks happen in server middleware on every protected route.
- Change `JWT_SECRET` and all demo passwords before any real deployment.

---

## Screenshots

<!-- TODO: add your images under docs/screenshots and update the file names -->

| Login | Admin dashboard |
|---|---|
| ![Login]("C:\Users\Pallak Anand\Downloads\SEM3\images\Screenshot 2026-11-13 231331.png") | ![Dashboard]("C:\Users\Pallak Anand\Downloads\SEM3\images\Screenshot 2026-11-13 231547.png") |

| Unassigned queue | Reports |
|---|---|
| ![Queue]("C:\Users\Pallak Anand\Downloads\SEM3\images\Screenshot 2026-11-13 232359.png") | ![Reports]("C:\Users\Pallak Anand\Downloads\SEM3\images\Screenshot 2026-11-14 000119.png") |

---

## Known limitations and future work

- No e-mail or SMS notifications
- No SLA tracking or automatic escalation of overdue tickets
- No file attachments
- Login uses the application's own user table (no single sign-on)
- Planned: notifications, attachments, knowledge base, multi-factor authentication and automated tests

---