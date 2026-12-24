/**
 * Verify Registration Database Script
 * 
 * Checks if users are properly stored in the database after registration
 * 
 * Usage: node verify-registration-db.js
 */

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[36m',
  bold: '\x1b[1m',
};

function log(message, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

async function verifyDatabase() {
  try {
    console.log('\n' + '='.repeat(60));
    log('DATABASE VERIFICATION', colors.bold + colors.blue);
    console.log('='.repeat(60) + '\n');

    // Check database connection
    await prisma.$connect();
    log('✓ Database connection successful', colors.green);

    // Count total users
    const userCount = await prisma.user.count();
    log(`✓ Total users in database: ${userCount}`, colors.blue);

    // List all users (without passwords)
    const users = await prisma.user.findMany({
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    console.log('\nUSERS:');
    users.forEach((user, index) => {
      console.log(`\n${index + 1}. ${user.fullName}`);
      console.log(`   Email: ${user.email}`);
      console.log(`   Role: ${user.role}`);
      console.log(`   Active: ${user.isActive}`);
      console.log(`   Created: ${user.createdAt.toISOString()}`);
    });

    // Verify password hashes exist
    const usersWithHashes = await prisma.user.findMany({
      select: {
        email: true,
        passwordHash: true,
      },
    });

    const allHaveHashes = usersWithHashes.every(u => u.passwordHash && u.passwordHash.length > 0);
    
    if (allHaveHashes) {
      log('\n✓ All users have password hashes', colors.green);
    } else {
      log('\n✗ Some users missing password hashes!', colors.red);
    }

    // Check for CUSTOMER role
    const customerCount = await prisma.user.count({
      where: { role: 'CUSTOMER' },
    });
    log(`✓ CUSTOMER users: ${customerCount}`, colors.green);

    // Check for ADMIN role
    const adminCount = await prisma.user.count({
      where: { role: 'ADMIN' },
    });
    log(`✓ ADMIN users: ${adminCount}`, colors.green);

    console.log('\n' + '='.repeat(60));
    log('VERIFICATION COMPLETE', colors.bold + colors.green);
    console.log('='.repeat(60) + '\n');

  } catch (error) {
    log(`\n✗ Error: ${error.message}`, colors.red);
    console.error(error);
  } finally {
    await prisma.$disconnect();
  }
}

verifyDatabase();
