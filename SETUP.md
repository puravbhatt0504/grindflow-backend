# GrindFlow Backend Setup Guide

This guide will help you set up the GrindFlow backend for development.

## 🎯 Prerequisites

- **Node.js** v20 or higher
- **npm** or **yarn**
- **Git**
- **Supabase account** (free tier works)

## 🚀 Step-by-Step Setup

### 1. Clone the Repository
```bash
git clone <your-repository-url>
cd grindflow-backend
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Set Up Supabase

#### Create Supabase Project
1. Go to [supabase.com](https://supabase.com)
2. Sign up/Login
3. Click "New Project"
4. Choose organization
5. Project name: `grindflow-backend`
6. Database password: Create a strong password (save it!)
7. Region: Choose closest to your location
8. Click "Create new project"

#### Get API Keys
1. Go to **Settings** → **API**
2. Copy these values:
   - **Project URL** (looks like: `https://abcdefgh.supabase.co`)
   - **service_role** key (starts with `eyJ...`)

### 4. Set Up Environment Variables
```bash
cp env.example .env
```

Edit `.env` file with your Supabase credentials:
```bash
SUPABASE_URL=https://your-actual-project-id.supabase.co
SUPABASE_KEY=your-actual-service-role-key-here
SUPABASE_STORAGE_BUCKET=documents
```

### 5. Set Up Database

#### Run Database Migrations
1. Go to **Supabase Dashboard** → **SQL Editor**
2. Create new query
3. Copy and paste content from `src/db/migrations/001_init.sql`
4. Click **"Run"**
5. Create another query
6. Copy and paste content from `src/db/migrations/002_functions.sql`
7. Click **"Run"**

#### Create Storage Bucket
1. Go to **Storage** in Supabase dashboard
2. Click **"New bucket"**
3. Name: `documents`
4. Public bucket: **No** (keep private)
5. File size limit: `50 MB`
6. Allowed MIME types: `application/pdf,text/plain,text/markdown,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/csv,application/rtf`
7. Click **"Create bucket"**

### 6. Start the Development Server
```bash
npm run dev
```

You should see:
```
🚀 GrindFlow API server running on http://0.0.0.0:3000
📚 API documentation available at http://0.0.0.0:3000/docs
🏥 Health check available at http://0.0.0.0:3000/health
```

### 7. Test the Setup

#### Health Check
Visit: http://localhost:3000/health
Expected response:
```json
{
  "status": "healthy",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "uptime": 123.456,
  "version": "1.0.0"
}
```

#### API Documentation
Visit: http://localhost:3000/docs
- Interactive API documentation
- Test all endpoints
- See request/response schemas

## 🧪 Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run with coverage
npm run test -- --coverage
```

## 🐛 Troubleshooting

### Common Issues

#### "Missing Supabase configuration"
- Check your `.env` file has correct values
- Ensure no extra spaces in the values
- Restart the server after changing `.env`

#### "Table doesn't exist"
- Run the database migrations
- Check Supabase project is active

#### "Storage bucket not found"
- Create the `documents` bucket in Supabase Storage
- Check bucket name matches `.env` file

#### "Connection failed"
- Check your SupABASE_URL is correct
- Ensure your Supabase project is active
- Check internet connection

### Getting Help

1. Check the main README.md
2. Review the CONTRIBUTING.md
3. Check existing GitHub issues
4. Ask questions in discussions

## 🚀 Next Steps

Once setup is complete:

1. **Explore the API** at http://localhost:3000/docs
2. **Read the code** to understand the architecture
3. **Check the tests** for usage examples
4. **Start developing** new features!

## 📚 Additional Resources

- [Fastify Documentation](https://www.fastify.io/docs/latest/)
- [Supabase Documentation](https://supabase.com/docs)
- [TypeScript Documentation](https://www.typescriptlang.org/docs/)
- [Jest Testing Framework](https://jestjs.io/docs/getting-started)

Happy coding! 🎉
