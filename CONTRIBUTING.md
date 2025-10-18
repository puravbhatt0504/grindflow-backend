# Contributing to GrindFlow Backend

Welcome to the GrindFlow Backend project! This guide will help you get started with development.

## 🚀 Quick Start

### Prerequisites
- Node.js v20 or higher
- npm or yarn
- Supabase account and project

### Setup
1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd grindflow-backend
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment**
   ```bash
   cp env.example .env
   # Edit .env with your Supabase credentials
   ```

4. **Set up database**
   - Create Supabase project
   - Run migrations in `src/db/migrations/`
   - Create storage bucket named `documents`

5. **Start development server**
   ```bash
   npm run dev
   ```

## 🏗️ Project Structure

```
src/
├── server.ts              # Main Fastify server
├── routes/                # API route handlers
│   ├── auth.ts           # Authentication
│   ├── upload.ts         # File upload
│   ├── documents.ts      # Document management
│   ├── feed.ts           # Shared documents feed
│   └── users.ts          # User profiles & monetization
├── services/              # Core business logic
│   ├── supabase.ts       # Database client
│   ├── ai.ts             # AI service mocks
│   └── monetization.ts   # Coin system
├── jobs/                  # Background workers
│   └── aiWorker.ts       # AI processing worker
└── db/migrations/         # Database schema
    ├── 001_init.sql      # Main tables
    └── 002_functions.sql # Helper functions
```

## 🧪 Testing

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run with coverage
npm run test -- --coverage
```

## 📝 Development Guidelines

### Code Style
- Use TypeScript strict mode
- Follow ESLint configuration
- Write comprehensive tests
- Document API endpoints with Zod schemas

### Git Workflow
1. Create feature branch: `git checkout -b feature/your-feature`
2. Make changes and test
3. Commit with descriptive messages
4. Push and create pull request

### API Development
- All endpoints return JSON
- Use Zod for validation
- Include proper error handling
- Update API documentation

## 🔧 Available Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm start` - Start production server
- `npm test` - Run tests
- `npm run lint` - Check code style
- `npm run lint:fix` - Fix code style issues

## 🐛 Bug Reports

When reporting bugs, please include:
- Steps to reproduce
- Expected behavior
- Actual behavior
- Environment details

## 💡 Feature Requests

For new features:
- Check existing issues first
- Describe the use case
- Consider backward compatibility
- Include implementation ideas if possible

## 📚 Documentation

- API docs: http://localhost:3000/docs
- Database schema: `src/db/migrations/`
- Code examples: `tests/` directory

## 🤝 Getting Help

- Check the README.md
- Review existing issues
- Ask questions in discussions
- Contact the maintainers

Happy coding! 🚀
