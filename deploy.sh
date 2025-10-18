#!/bin/bash

# GrindFlow Backend Deployment Script
# This script helps deploy the GrindFlow backend to various platforms

set -e

echo "🚀 GrindFlow Backend Deployment Script"
echo "======================================"

# Check if .env file exists
if [ ! -f .env ]; then
    echo "❌ Error: .env file not found!"
    echo "Please copy env.example to .env and fill in your values."
    exit 1
fi

# Load environment variables
source .env

# Check required environment variables
required_vars=("SUPABASE_URL" "SUPABASE_KEY" "SUPABASE_STORAGE_BUCKET")
for var in "${required_vars[@]}"; do
    if [ -z "${!var}" ]; then
        echo "❌ Error: $var is not set in .env file"
        exit 1
    fi
done

echo "✅ Environment variables validated"

# Install dependencies
echo "📦 Installing dependencies..."
npm install

# Run tests
echo "🧪 Running tests..."
npm test

# Build the project
echo "🔨 Building project..."
npm run build

echo "✅ Build completed successfully!"

# Check if we're in a CI/CD environment
if [ "$CI" = "true" ]; then
    echo "🤖 Running in CI/CD environment"
    echo "✅ Deployment ready for CI/CD pipeline"
    exit 0
fi

# Interactive deployment options
echo ""
echo "Choose deployment option:"
echo "1) Local development server"
echo "2) Docker container"
echo "3) Render deployment"
echo "4) Vercel deployment"
echo "5) Manual deployment"

read -p "Enter your choice (1-5): " choice

case $choice in
    1)
        echo "🚀 Starting local development server..."
        npm run dev
        ;;
    2)
        echo "🐳 Building Docker container..."
        if [ ! -f Dockerfile ]; then
            echo "Creating Dockerfile..."
            cat > Dockerfile << EOF
FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy built application
COPY dist/ ./dist/

# Expose port
EXPOSE 3000

# Start the application
CMD ["node", "dist/server.js"]
EOF
        fi
        
        docker build -t grindflow-backend .
        echo "✅ Docker image built successfully!"
        echo "Run with: docker run -p 3000:3000 --env-file .env grindflow-backend"
        ;;
    3)
        echo "🌐 Deploying to Render..."
        echo "Please ensure your repository is connected to Render and environment variables are set."
        echo "Render will automatically build and deploy from your repository."
        ;;
    4)
        echo "▲ Deploying to Vercel..."
        if ! command -v vercel &> /dev/null; then
            echo "Installing Vercel CLI..."
            npm install -g vercel
        fi
        vercel --prod
        ;;
    5)
        echo "📋 Manual deployment instructions:"
        echo "1. Ensure your server has Node.js 20+ installed"
        echo "2. Copy the dist/ folder to your server"
        echo "3. Copy .env file to your server"
        echo "4. Install production dependencies: npm ci --only=production"
        echo "5. Start the server: node dist/server.js"
        echo "6. Use PM2 for process management: pm2 start dist/server.js --name grindflow-backend"
        ;;
    *)
        echo "❌ Invalid choice. Please run the script again."
        exit 1
        ;;
esac

echo ""
echo "🎉 Deployment process completed!"
echo "📚 API documentation: http://localhost:3000/docs"
echo "🏥 Health check: http://localhost:3000/health"
