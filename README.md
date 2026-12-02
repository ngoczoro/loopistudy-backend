# Loopi Study - Backend API

A comprehensive Learning Management System (LMS) backend built with **Node.js**, **Express.js**, **PostgreSQL**, and **Sequelize ORM**.

## 📋 Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Installation](#installation)
- [Docker](#docker)
- [Environment Setup](#environment-setup)
- [Running the Server](#running-the-server)
- [API Documentation](#api-documentation)
- [Database Schema](#database-schema)
- [Authentication](#authentication)
- [Error Handling](#error-handling)
- [Contributing](#contributing)

---

## ✨ Features

### User Features

- ✅ User Authentication (Register, Login, Logout)
- ✅ Token Refresh & Session Management
- ✅ Subject Management (CRUD)
- ✅ Study Plans (AI-generated or manual)
- ✅ Study Sessions Tracking
- ✅ Pomodoro Timer Management
- ✅ Notes Taking Per Subject
- ✅ Quiz System with Scoring
- ✅ Progress Tracking & Analytics
- ✅ Goal Setting & Achievement System
- ✅ Notifications & Reminders

### Admin Features

- ✅ User Management
- ✅ Content Moderation
- ✅ Warning & Ban System
- ✅ Activity Logging & Audit Trail
- ✅ Platform Statistics

---

## 🛠 Tech Stack

| Layer                | Technology         |
| -------------------- | ------------------ |
| **Runtime**          | Node.js (v18+)     |
| **Framework**        | Express.js v5.2.1  |
| **ORM**              | Sequelize v6.35.2  |
| **Database**         | PostgreSQL v8+     |
| **Authentication**   | JWT (jsonwebtoken) |
| **Password Hashing** | Bcrypt             |
| **Validation**       | Joi                |
| **Rate Limiting**    | express-rate-limit |
| **CORS**             | cors               |
| **Environment**      | dotenv             |

---

## 📁 Project Structure

```
loopistudy-backend/
├── src/
│   ├── config/              # Configuration files
│   │   ├── database.js      # Database connection
│   │   └── constants.js     # App constants
│   │
│   ├── models/              # Sequelize Models
│   │   ├── User.js
│   │   ├── Subject.js
│   │   ├── StudyPlan.js
│   │   ├── StudySession.js
│   │   ├── PomodoroSession.js
│   │   └── index.js        # Model initialization & associations
│   │
│   ├── controllers/         # Request handlers
│   │   ├── authController.js
│   │   ├── subjectController.js
│   │   ├── pomodoroController.js
│   │   └── ...
│   │
│   ├── services/            # Business logic
│   │   ├── authService.js
│   │   ├── progressService.js
│   │   └── ...
│   │
│   ├── middlewares/         # Custom middlewares
│   │   ├── authMiddleware.js
│   │   ├── errorMiddleware.js
│   │   ├── rateLimitMiddleware.js
│   │   └── corsMiddleware.js
│   │
│   ├── routes/              # API routes
│   │   ├── authRoutes.js
│   │   ├── subjectRoutes.js
│   │   ├── pomodoroRoutes.js
│   │   └── index.js
│   │
│   ├── validations/         # Request validations
│   │   └── schemas.js
│   │
│   ├── utils/               # Utility functions
│   │   ├── jwt.js
│   │   ├── password.js
│   │   ├── ApiError.js
│   │   ├── asyncHandler.js
│   │   └── response.js
│   │
│   └── app.js              # Express app setup
│
├── .env.example            # Environment template
├── package.json
├── server.js               # Server entry point
└── README.md
```

---

## 🚀 Installation

### Prerequisites

- Node.js v18 or higher
- npm or yarn
- PostgreSQL 12 or higher
- Git
- eSpeak NG, for vocabulary flashcard audio (generated on this server, not an external TTS API)
  - macOS: `brew install espeak-ng`
  - Windows: install from the [eSpeak NG releases](https://github.com/espeak-ng/espeak-ng/releases), then add it to PATH or set `ESPEAK_BIN` in `.env`

### Step 1: Clone Repository

```bash
git clone https://github.com/yourname/loopistudy-backend.git
cd loopistudy-backend
```

### Step 2: Install Dependencies

```bash
npm install
```

### Step 3: Setup Environment Variables

```bash
cp .env.example .env
```

Then edit `.env` with your configuration:

```env
# Server
NODE_ENV=development
PORT=5000

# Database
DB_HOST=localhost
DB_PORT=5432
DB_NAME=loopi_study_db
DB_USER=postgres
DB_PASSWORD=your_password

# JWT
JWT_SECRET=your_jwt_secret_key_min_32_characters_long
JWT_REFRESH_SECRET=your_jwt_refresh_secret_key_min_32_characters_long

# Frontend
FRONTEND_URL=http://localhost:5173
```

### Step 4: Create Database

```bash
# Login to PostgreSQL
psql -U postgres

# Create database
CREATE DATABASE loopi_study_db;

# Exit
\q
```

### Step 5: Start Server

```bash
npm run dev
```

Server should be running at `http://localhost:5000`

---

## Docker

`docker-compose.yml` chạy backend, AI service ([services/ai-service](services/ai-service/README.md)) và Postgres trong container. Frontend vẫn chạy như bình thường (`npm run dev` trong repo frontend) và gọi `http://localhost:5000/api/v1`.

### Chuẩn bị `.env`

Compose dùng chính file `.env` của backend. Ngoài các biến thường dùng, cần thêm:

| Biến | Ghi chú |
|---|---|
| `AI_SERVICE_KEY` | **Bắt buộc.** Một chuỗi ngẫu nhiên dài, ví dụ tạo bằng `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `JWT_SECRET`, `JWT_REFRESH_SECRET`, `FRONTEND_URL` | Như khi chạy không có Docker |
| `OPENAI_API_KEY` | Dùng khi Ollama bận hoặc không có. AI service cũng đọc biến này |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Tài khoản admin được tạo ở lần chạy đầu |
| `OLLAMA_URL_DOCKER` | Không bắt buộc. Mặc định là Ollama cài trên máy (`http://host.docker.internal:11434`). Đặt `http://ollama:11434` khi chạy kèm `--profile ollama`. Để trống để tắt Ollama |

Các biến `DB_HOST`, `DB_PORT`, `AI_SERVICE_URL` được compose tự đặt cho đúng với môi trường bên trong Docker, nên không cần sửa trong `.env`.

### Chạy

```bash
docker compose up --build              # backend: http://localhost:5000
docker compose --profile ollama up -d  # chạy kèm Ollama trong container
docker compose logs -f backend         # xem log
docker compose down                    # dừng (dữ liệu vẫn được giữ trong volume)
docker compose down -v                 # dừng và XÓA dữ liệu (DB, file upload, cache model)
```

- **Lần chạy đầu:** backend tự chạy migration để tạo bảng trên DB trống. AI service tải model embedding e5 (khoảng 120 MB) vào volume `hf-cache`. Trong lúc tải, Ask AI tạm tìm theo từ khóa.
- **Ollama chạy trong container (`--profile ollama`):** phải tải model một lần bằng lệnh `docker compose exec ollama ollama pull qwen2.5:3b`.
- **Postgres trong Docker mở ở cổng `5433` trên máy**, để không trùng với Postgres cài sẵn ở cổng `5432`. Đây là một DB riêng, trống; dữ liệu trong DB `loopi_study` trên máy không có ở đây.
- **AI service không mở cổng ra ngoài.** Chỉ backend gọi được nó, qua mạng nội bộ của Docker.

### Deploy lên internet

Hướng dẫn deploy (Azure for Students cho backend, Vercel miễn phí cho frontend, tự deploy khi merge vào `main`) nằm trong [deploy/README.md](deploy/README.md).

### Chạy không dùng Docker

```bash
npm run dev:all   # backend (nodemon) + AI service (node --watch) trong một terminal
```

Cần có `services/ai-service/.env` (chép từ `.env.example`), và `AI_SERVICE_URL=http://localhost:5100` cùng `AI_SERVICE_KEY` trong `.env` của backend. Muốn backend tự làm mọi việc như trước, chỉ cần `npm run dev` và để trống `AI_SERVICE_URL`.

---

## 🌍 Environment Setup

Create a `.env` file in the root directory with the following variables:

```env
# Server Configuration
NODE_ENV=development
PORT=5000

# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=loopi_study_db
DB_USER=postgres
DB_PASSWORD=postgres

# JWT Configuration
JWT_SECRET=your_secure_jwt_secret_key_must_be_at_least_32_characters_long
JWT_REFRESH_SECRET=your_secure_jwt_refresh_secret_must_be_at_least_32_characters_long
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# Frontend URL
FRONTEND_URL=http://localhost:5173

# Logging
LOG_LEVEL=info
```

---

## 📝 Running the Server

### Development Mode

```bash
npm run dev          # With auto-reload using nodemon
```

### Production Mode

```bash
npm start            # Direct node execution
```

### Database Operations

```bash
npm run db:migrate   # Run migrations
npm run db:seed      # Run seeders
npm run db:reset     # Migrate + Seed
```

### Linting

```bash
npm run lint         # Check code style
npm run lint:fix     # Fix code style
```

---

## 📚 API Documentation

### Base URL

```
http://localhost:5000/api/v1
```

### Authentication Endpoints

#### Register User

```http
POST /auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePassword123!",
  "confirmPassword": "SecurePassword123!",
  "fullName": "John Doe"
}

Response (201):
{
  "success": true,
  "message": "User registered successfully",
  "data": {
    "user": { ... },
    "accessToken": "eyJhbGc...",
    "refreshToken": "eyJhbGc..."
  }
}
```

#### Login User

```http
POST /auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePassword123!"
}

Response (200):
{
  "success": true,
  "message": "Login successful",
  "data": {
    "user": { ... },
    "accessToken": "eyJhbGc...",
    "refreshToken": "eyJhbGc..."
  }
}
```

#### Refresh Token

```http
POST /auth/refresh-token
Content-Type: application/json

{
  "refreshToken": "eyJhbGc..."
}

Response (200):
{
  "success": true,
  "message": "Token refreshed",
  "data": {
    "accessToken": "eyJhbGc...",
    "refreshToken": "eyJhbGc..."
  }
}
```

### Subject Endpoints

#### Create Subject

```http
POST /subjects
Authorization: Bearer {accessToken}
Content-Type: application/json

{
  "title": "Mathematics",
  "description": "Advanced Calculus",
  "color": "#FF5733",
  "difficulty": "hard",
  "targetHours": 40
}

Response (201):
{
  "success": true,
  "message": "Subject created successfully",
  "data": { ... }
}
```

#### Get All Subjects

```http
GET /subjects?status=active&page=1&limit=10
Authorization: Bearer {accessToken}

Response (200):
{
  "success": true,
  "message": "Subjects fetched successfully",
  "data": [ ... ],
  "pagination": { ... }
}
```

#### Get Subject by ID

```http
GET /subjects/:id
Authorization: Bearer {accessToken}

Response (200):
{
  "success": true,
  "message": "Subject fetched successfully",
  "data": { ... }
}
```

#### Update Subject

```http
PUT /subjects/:id
Authorization: Bearer {accessToken}
Content-Type: application/json

{
  "title": "Advanced Mathematics",
  "targetHours": 50
}

Response (200):
{
  "success": true,
  "message": "Subject updated successfully",
  "data": { ... }
}
```

#### Delete Subject

```http
DELETE /subjects/:id
Authorization: Bearer {accessToken}

Response (200):
{
  "success": true,
  "message": "Subject deleted successfully"
}
```

---

## 🔐 Authentication

### JWT Flow

1. **Register/Login**: User receives `accessToken` and `refreshToken`
2. **Store Tokens**: Save tokens in localStorage (frontend)
3. **API Requests**: Include `Authorization: Bearer {accessToken}` header
4. **Token Expiry**: When access token expires (15 min), use refresh token to get new one
5. **Logout**: Clear tokens from localStorage

### Token Format

```
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### Protected Routes

All routes except auth endpoints require:

```javascript
Authorization: Bearer {accessToken}
```

---

## ⚠️ Error Handling

All errors follow a standard format:

```json
{
  "success": false,
  "message": "Error message",
  "errors": null // Details in development
}
```

### HTTP Status Codes

| Code | Meaning                              |
| ---- | ------------------------------------ |
| 200  | OK - Request successful              |
| 201  | Created - Resource created           |
| 400  | Bad Request - Invalid input          |
| 401  | Unauthorized - Authentication failed |
| 403  | Forbidden - Insufficient permissions |
| 404  | Not Found - Resource not found       |
| 409  | Conflict - Duplicate entry           |
| 500  | Internal Server Error                |

---

## 🔗 Frontend Integration

### Connect React Frontend

1. **Install Axios**

```bash
npm install axios
```

2. **Create Axios Instance**

```javascript
// src/lib/axios-instance.js
import axios from "axios";

const api = axios.create({
  baseURL: "http://localhost:5000/api/v1",
  timeout: 10000,
});

// Add token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("accessToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
```

3. **Use in Services**

```javascript
// src/services/subjectService.js
import api from "../lib/axios-instance";

export const subjectService = {
  async createSubject(data) {
    const response = await api.post("/subjects", data);
    return response.data;
  },

  async getSubjects(params) {
    const response = await api.get("/subjects", { params });
    return response.data;
  },
};
```

---

## 📊 Database Schema

See `BACKEND_ARCHITECTURE.md` for complete database schema documentation.

Key Tables:

- `users` - User accounts
- `subjects` - Study subjects
- `study_plans` - Learning plans
- `study_sessions` - Study sessions
- `pomodoro_sessions` - Pomodoro timers
- `quizzes` - Quiz content
- `goals` - User goals
- `achievements` - Achievements/badges
- `notifications` - User notifications

---

## 📝 Contributing

1. Create a feature branch
2. Make changes
3. Commit with clear messages
4. Push and create a Pull Request

---

## Ask AI (RAG chatbot)

Setup Ollama, env vars, API overview, and teammate instructions:

See `src/modules/assistant/README.md`

## License

MIT License - See LICENSE file

---

## 🤝 Support

For issues or questions, please create an issue on GitHub.

---

**Last Updated:** May 16, 2026  
**Version:** 1.0.0  
**Status:** Production Ready
