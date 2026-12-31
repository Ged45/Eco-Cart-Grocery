# Automated Database Setup Script for Eco-Cart Backend
# This script sets up the PostgreSQL database and runs migrations

$ErrorActionPreference = "Stop"

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "ECO-CART DATABASE SETUP" -ForegroundColor Green
Write-Host "========================================`n" -ForegroundColor Cyan

# Check if PostgreSQL service is running
Write-Host "1. Checking PostgreSQL service..." -ForegroundColor Yellow
$pgService = Get-Service -Name "postgresql*" -ErrorAction SilentlyContinue

if ($pgService) {
    if ($pgService.Status -eq "Running") {
        Write-Host "   ✓ PostgreSQL service is running" -ForegroundColor Green
    } else {
        Write-Host "   ⚠ PostgreSQL service is not running" -ForegroundColor Red
        Write-Host "   Attempting to start service..." -ForegroundColor Yellow
        Start-Service $pgService.Name
        Write-Host "   ✓ PostgreSQL service started" -ForegroundColor Green
    }
} else {
    Write-Host "   ⚠ PostgreSQL service not found" -ForegroundColor Red
    Write-Host "   Please install PostgreSQL and try again" -ForegroundColor Yellow
    exit 1
}

# Validate Prisma schema
Write-Host "`n2. Validating Prisma schema..." -ForegroundColor Yellow
npx prisma validate
if ($LASTEXITCODE -ne 0) {
    Write-Host "   ✗ Prisma schema validation failed" -ForegroundColor Red
    exit 1
}
Write-Host "   ✓ Prisma schema is valid" -ForegroundColor Green

# Generate Prisma client
Write-Host "`n3. Generating Prisma client..." -ForegroundColor Yellow
npx prisma generate
if ($LASTEXITCODE -ne 0) {
    Write-Host "   ✗ Prisma client generation failed" -ForegroundColor Red
    exit 1
}
Write-Host "   ✓ Prisma client generated successfully" -ForegroundColor Green

# Run migrations
Write-Host "`n4. Running database migrations..." -ForegroundColor Yellow
npx prisma migrate dev
if ($LASTEXITCODE -ne 0) {
    Write-Host "   ✗ Database migration failed" -ForegroundColor Red
    exit 1
}
Write-Host "   ✓ Database migrations completed" -ForegroundColor Green

# Seed database
Write-Host "`n5. Seeding database..." -ForegroundColor Yellow
$seedChoice = Read-Host "Do you want to seed the database with admin account? (y/n)"
if ($seedChoice -eq 'y' -or $seedChoice -eq 'Y') {
    npx prisma db seed
    if ($LASTEXITCODE -ne 0) {
        Write-Host "   ⚠ Database seeding had warnings (may already be seeded)" -ForegroundColor Yellow
    } else {
        Write-Host "   ✓ Database seeded successfully" -ForegroundColor Green
    }
} else {
    Write-Host "   ⊘ Skipping database seeding" -ForegroundColor Yellow
}

# Verify connection
Write-Host "`n6. Verifying database connection..." -ForegroundColor Yellow
if (Test-Path "scripts\verify-db-connection.ts") {
    npx ts-node scripts\verify-db-connection.ts
    if ($LASTEXITCODE -ne 0) {
        Write-Host "   ⚠ Database connection verification had issues" -ForegroundColor Yellow
    } else {
        Write-Host "   ✓ Database connection verified" -ForegroundColor Green
    }
} else {
    Write-Host "   ⊘ Skipping verification (script not found)" -ForegroundColor Yellow
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "✓ DATABASE SETUP COMPLETE!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan

Write-Host "`nNext steps:" -ForegroundColor Yellow
Write-Host "  1. Update your .env file with database credentials" -ForegroundColor White
Write-Host "  2. Run: npm run start:dev" -ForegroundColor White
Write-Host "  3. Test API: http://localhost:3000/api`n" -ForegroundColor White
