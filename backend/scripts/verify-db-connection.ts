import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[36m',
};

function log(message: string, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

async function verifyConnection() {
  try {
    console.log('\n' + '='.repeat(60));
    log('DATABASE CONNECTION VERIFICATION', colors.blue);
    console.log('='.repeat(60) + '\n');

    // Test connection
    log('Testing database connection...', colors.yellow);
    await prisma.$connect();
    log('✓ Database connection successful', colors.green);

    // Check database version
    const dbVersion = await prisma.$queryRaw<any[]>`SELECT version()`;
    log(`✓ Database: ${dbVersion[0].version.split(' ')[0]} ${dbVersion[0].version.split(' ')[1]}`, colors.green);

    // Count users
    const userCount = await prisma.user.count();
    log(`✓ Total users: ${userCount}`, colors.green);

    // Check for admin
    const adminCount = await prisma.user.count({
      where: { role: 'ADMIN' },
    });
    log(`✓ Admin users: ${adminCount}`, colors.green);

    // Check for customers
    const customerCount = await prisma.user.count({
      where: { role: 'CUSTOMER' },
    });
    log(`✓ Customer users: ${customerCount}`, colors.green);

    // Verify tables
    const tables = await prisma.$queryRaw<any[]>`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `;
    
    log(`✓ Tables in database: ${tables.length}`, colors.green);
    tables.forEach((table) => {
      log(`  - ${table.table_name}`, colors.blue);
    });

    console.log('\n' + '='.repeat(60));
    log('✓ VERIFICATION COMPLETE - Database is ready!', colors.green);
    console.log('='.repeat(60) + '\n');

    process.exit(0);
  } catch (error) {
    log(`\n✗ Connection failed: ${error.message}`, colors.red);
    log('\nPlease check:', colors.yellow);
    log('  1. PostgreSQL is running', colors.yellow);
    log('  2. DATABASE_URL in .env is correct', colors.yellow);
    log('  3. Database exists and is accessible', colors.yellow);
    console.log();
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

verifyConnection();
