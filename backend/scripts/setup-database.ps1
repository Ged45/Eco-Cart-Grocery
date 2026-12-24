# Eco-Cart Database Setup Script for Windows
# This script automates PostgreSQL database setup

Write-Host "🚀 Eco-Cart Database Setup Script" -ForegroundColor Cyan
Write-Host "=================================" -ForegroundColor Cyan
Write-Host ""

# Check if PostgreSQL service is running
Write-Host "🔍 Checking PostgreSQL service..." -ForegroundColor Yellow

$pgService = Get-Service -Name "postgresql*" -ErrorAction SilentlyContinue

if ($null -eq $pgService) {
    Write-Host "❌ PostgreSQL service not found!" -ForegroundColor Red
    Write-Host "   Please install PostgreSQL first." -ForegroundColor Red
    Write-Host "   See POSTGRESQL_SETUP.md for installation guide." -ForegroundColor Red
    exit 1
}

if ($pgService.Status -ne "Running") {
    Write-Host "⚠️  PostgreSQL service is not running. Starting..." -ForegroundColor Yellow
    Start-Service $pgService.Name
    Start-Sleep -Seconds 2
    
    $pgService = Get-Service -Name $pgService.Name
    if ($pgService.Status -eq "Running") {
        Write-Host "✅ PostgreSQL service started successfully" -ForegroundColor Green
    } else {
        Write-Host "❌ Failed to start PostgreSQL service" -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "✅ PostgreSQL service is running" -ForegroundColor Green
}

Write-Host ""

# Load environment variables
Write-Host "📄 Loading environment variables..." -ForegroundColor Yellow

if (-not (Test-Path ".env")) {
    Write-Host "❌ .env file not found!" -ForegroundColor Red
    Write-Host "   Please copy .env.example to .env and configure it." -ForegroundColor Red
    exit 1
}

Get-Content ".env" | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]+)=(.*)$') {
        $key = $matches[1].Trim()
        $value = $matches[2].Trim().Trim('"')
        [System.Environment]::SetEnvironmentVariable($key, $value, "Process")
    }
}

Write-Host "✅ Environment variables loaded" -ForegroundColor Green
Write-Host ""

# Validate Prisma schema
Write-Host "🔍 Validating Prisma schema..." -ForegroundColor Yellow
npx prisma validate

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Prisma schema validation failed!" -ForegroundColor Red
    exit 1
}

Write-Host "✅ Prisma schema is valid" -ForegroundColor Green
Write-Host ""

# Generate Prisma Client
Write-Host "⚙️  Generating Prisma Client..." -ForegroundColor Yellow
npm run prisma:generate

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Prisma Client generation failed!" -ForegroundColor Red
    exit 1
}

Write-Host "✅ Prisma Client generated successfully" -ForegroundColor Green
Write-Host ""

# Create database (if needed) and run migrations
Write-Host "🗄️  Running database migrations..." -ForegroundColor Yellow
Write-Host "   Migration name: init_auth_user_management" -ForegroundColor Cyan

# Use migrate deploy in non-interactive mode, or migrate dev
$migrationName = "init_auth_user_management"

# Check if migrations folder exists
if (-not (Test-Path "prisma/migrations")) {
    Write-Host "   Creating initial migration..." -ForegroundColor Cyan
    npx prisma migrate dev --name $migrationName --skip-seed
    
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ Database migration failed!" -ForegroundColor Red
        Write-Host "   Check your DATABASE_URL in .env file" -ForegroundColor Red
        Write-Host "   Ensure PostgreSQL is accessible at the specified host and port" -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "   Applying existing migrations..." -ForegroundColor Cyan
    npx prisma migrate deploy
    
    if ($LASTEXITCODE -ne 0) {
        Write-Host "⚠️  Could not apply migrations. Trying migrate dev..." -ForegroundColor Yellow
        npx prisma migrate dev --skip-seed
        
        if ($LASTEXITCODE -ne 0) {
            Write-Host "❌ Database migration failed!" -ForegroundColor Red
            exit 1
        }
    }
}

Write-Host "✅ Database migrations completed successfully" -ForegroundColor Green
Write-Host ""

# Seed database
Write-Host "🌱 Seeding database with admin user..." -ForegroundColor Yellow
npm run prisma:seed

if ($LASTEXITCODE -ne 0) {
    Write-Host "⚠️  Database seeding failed or admin already exists" -ForegroundColor Yellow
} else {
    Write-Host "✅ Database seeded successfully" -ForegroundColor Green
}

Write-Host ""

# Verify database connection
Write-Host "✅ Verifying database connection..." -ForegroundColor Yellow
npx ts-node scripts/verify-db-connection.ts

if ($LASTEXITCODE -ne 0) {
    Write-Host "⚠️  Database verification failed" -ForegroundColor Yellow
} else {
    Write-Host "✅ Database verification completed" -ForegroundColor Green
}

Write-Host ""
Write-Host "🎉 Database setup completed successfully!" -ForegroundColor Green
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "  1. Run 'npm run start:dev' to start the backend" -ForegroundColor White
Write-Host "  2. Open Prisma Studio with 'npm run prisma:studio' to view data" -ForegroundColor White
Write-Host "  3. Test the API endpoints" -ForegroundColor White
Write-Host ""
