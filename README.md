# GrindFlow Backend

🚀 **AI-powered peer-to-peer knowledge exchange platform** where students upload study materials, the system rates and enhances them using generative AI, and contributors earn rewards through a monetization system.

## 🏗️ Architecture

- **Runtime**: Node.js (v20+)
- **Language**: TypeScript
- **Framework**: Fastify
- **Database**: Supabase (PostgreSQL)
- **Auth**: Supabase Auth (JWT-based)
- **Storage**: Supabase Storage
- **Realtime**: Supabase Realtime
- **Validation**: Zod
- **Testing**: Jest
- **Queue**: In-process worker (ready for BullMQ)

## 🚀 Quick Start

### Prerequisites

- Node.js v20 or higher
- npm or yarn
- Supabase account and project

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd grindflow-backend
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   ```bash
   cp env.example .env
   # Edit .env with your actual values
   ```

4. **Set up Supabase database**
   - Create a new Supabase project
   - Run the migration file: `src/db/migrations/001_init.sql`
   - Get your project URL and service role key

5. **Start the development server**
   ```bash
   npm run dev
   ```

The API will be available at `http://localhost:3000`

## 📚 API Documentation

Once the server is running, visit `http://localhost:3000/docs` for interactive API documentation.

### Key Endpoints

#### Authentication
- `GET /api/me` - Get current user profile
- `POST /api/auth/profile` - Create/update user profile
- `PATCH /api/auth/profile` - Update user profile

#### Document Upload & Processing
- `POST /api/upload` - Upload a document
- `GET /api/upload/status/:jobId` - Get processing status
- `GET /api/upload/stats` - Get upload statistics

#### Document Management
- `GET /api/documents/:id` - Get document details
- `GET /api/documents/:id/download` - Get download URL
- `POST /api/documents/:id/analyze` - Force re-analysis
- `POST /api/documents/:id/toggle-share` - Toggle sharing
- `POST /api/documents/:id/generate-flow` - Regenerate flow map
- `POST /api/documents/:id/generate-quiz` - Regenerate quiz
- `POST /api/documents/:id/record-event` - Record interaction

#### Feed & Discovery
- `GET /api/feed` - Get shared documents feed
- `GET /api/feed/trending` - Get trending documents
- `GET /api/feed/search` - Search documents
- `GET /api/feed/categories` - Get document categories

#### Users & Monetization
- `GET /api/users/:id/wallet` - Get user wallet
- `GET /api/users/:id/profile` - Get user profile
- `GET /api/users/:id/documents` - Get user documents
- `GET /api/users/leaderboard` - Get leaderboard
- `GET /api/users/stats` - Get platform statistics

## 🧠 AI Features

The platform includes mock AI services that can be easily replaced with real AI APIs:

### Document Rating
- Analyzes document quality and structure
- Provides scores (1-10) and detailed critiques
- Breaks down clarity, depth, and conciseness

### Flow Map Generation
- Creates gamified study steps
- Adapts difficulty based on content
- Provides time estimates for each step

### Quiz Generation
- Generates multiple-choice and short-answer questions
- Includes explanations and correct answers
- Adapts to document content and complexity

### Image Generation
- Creates educational infographics
- Visualizes key concepts and relationships
- Stores images in Supabase Storage

## 💰 Monetization System

### Earning Coins
Users earn coins through document interactions:
- **View**: 0.01 coins (base amount)
- **Flow Use**: 0.05 coins (base amount)
- **Quiz Use**: 0.10 coins (base amount)

### Dynamic Multipliers
Coin amounts are multiplied based on document AI rating:
- Higher ratings = higher multipliers (up to 2x)
- Lower ratings = lower multipliers (down to 0.5x)
- Formula: `base * Math.max(0.5, Math.min(2.0, 1 + (rating - 5) / 10))`

### Wallet Management
- View vault coins and transaction history
- Track total earned vs. spent
- Process payouts (withdraw coins)

## 🗄️ Database Schema

The database includes the following main tables:

- **user_profiles**: User information and vault coins
- **documents**: Uploaded file metadata
- **documents_metadata**: AI-generated content and analytics
- **quizzes**: Generated quiz questions
- **monetization_ledger**: All coin transactions

See `src/db/migrations/001_init.sql` for the complete schema.

## 🧪 Testing

Run the test suite:

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test -- --coverage
```

### Test Structure
- `tests/upload.test.ts` - Upload functionality tests
- `tests/monetization.test.ts` - Monetization system tests
- `tests/setup.ts` - Test configuration and mocks

## 🚀 Deployment

### Render Deployment

1. **Connect your repository to Render**
2. **Set environment variables** in Render dashboard
3. **Deploy** - Render will automatically build and deploy

### Vercel Deployment

1. **Install Vercel CLI**
   ```bash
   npm i -g vercel
   ```

2. **Deploy**
   ```bash
   vercel
   ```

3. **Set environment variables** in Vercel dashboard

### Environment Variables for Production

```bash
SUPABASE_URL=your-production-supabase-url
SUPABASE_KEY=your-production-service-role-key
SUPABASE_STORAGE_BUCKET=documents
NODE_ENV=production
PORT=3000
CORS_ORIGIN=https://your-frontend-domain.com
```

## 🔧 Development

### Project Structure

```
src/
├── server.ts              # Main server file
├── routes/                # API route handlers
│   ├── auth.ts           # Authentication routes
│   ├── upload.ts         # File upload routes
│   ├── documents.ts      # Document management routes
│   ├── feed.ts           # Feed and discovery routes
│   └── users.ts          # User and monetization routes
├── services/              # Core business logic
│   ├── supabase.ts       # Supabase client and helpers
│   ├── ai.ts             # AI service mocks
│   └── monetization.ts   # Monetization logic
├── jobs/                  # Background workers
│   └── aiWorker.ts       # AI processing worker
└── db/                    # Database files
    └── migrations/        # SQL migration files
        └── 001_init.sql  # Initial schema
```

### Adding New Features

1. **Create route handlers** in `src/routes/`
2. **Add business logic** in `src/services/`
3. **Update database schema** if needed
4. **Add tests** in `tests/`
5. **Update API documentation** (auto-generated from schemas)

### Code Style

- Use TypeScript strict mode
- Follow ESLint configuration
- Write comprehensive tests
- Document API endpoints with Zod schemas
- Use meaningful variable and function names

## 🔌 Frontend Integration

### Authentication
```javascript
// Get JWT token from Supabase Auth
const { data: { session } } = await supabase.auth.getSession();
const token = session?.access_token;

// Use token in API requests
const response = await fetch('http://localhost:3000/api/me', {
  headers: {
    'Authorization': `Bearer ${token}`
  }
});
```

### Upload Document
```javascript
const formData = new FormData();
formData.append('file', file);

const response = await fetch('http://localhost:3000/api/upload', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${token}`
  },
  body: formData
});

const result = await response.json();
console.log('Document ID:', result.document_id);
console.log('Job ID:', result.job_id);
```

### Get Feed
```javascript
const response = await fetch('http://localhost:3000/api/feed?sort=rating&limit=20', {
  headers: {
    'Authorization': `Bearer ${token}`
  }
});

const feed = await response.json();
console.log('Documents:', feed.documents);
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests for new functionality
5. Ensure all tests pass
6. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🆘 Support

For support and questions:
- Create an issue in the repository
- Check the API documentation at `/docs`
- Review the test files for usage examples

## 🔮 Roadmap

- [ ] Replace mock AI with real AI APIs (Gemini, Imagen)
- [ ] Add BullMQ for production job processing
- [ ] Implement real-time notifications
- [ ] Add document versioning
- [ ] Create admin dashboard
- [ ] Add document collaboration features
- [ ] Implement advanced search with Elasticsearch
- [ ] Add mobile app support
- [ ] Create analytics dashboard

---

**Built with ❤️ for the GrindFlow community**
