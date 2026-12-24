/**
 * Phase 03 - Database Verification Script
 * Verifies registration data in PostgreSQL database
 */

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function verifyDatabase() {
  console.log('Phase 03 - Database Verification\n');
  console.log('='.repeat(60));

  try {
    // Test 1: Check if users table exists and query works
    console.log('\n1. Testing database connectivity...');
    const userCount = await prisma.user.count();
    console.log(`   ✓ Users table accessible: ${userCount} total users`);

    // Test 2: Find a recently created customer
    console.log('\n2. Checking for CUSTOMER users...');
    const customers = await prisma.user.findMany({
      where: { role: 'CUSTOMER' },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    console.log(`   ✓ Found ${customers.length} customer(s)`);

    if (customers.length > 0) {
      const recentCustomer = customers[0];
      console.log(`\n3. Verifying recent customer: ${recentCustomer.email}`);
      console.log(`   - ID: ${recentCustomer.id}`);
      console.log(`   - Full Name: ${recentCustomer.fullName}`);
      console.log(`   - Email: ${recentCustomer.email}`);
      console.log(`   - Role: ${recentCustomer.role}`);
      console.log(`   - Active: ${recentCustomer.isActive}`);
      console.log(`   - Created: ${recentCustomer.createdAt}`);

      // Test 3: Verify password is hashed
      console.log('\n4. Verifying password hash...');
      const passwordHash = recentCustomer.passwordHash;
      console.log(`   - Hash length: ${passwordHash.length} characters`);
      console.log(`   - Hash format: ${passwordHash.substring(0, 7)}...`);
      
      if (passwordHash.length === 60) {
        console.log('   ✓ Hash length is correct (60 chars)');
      } else {
        console.log('   ✗ Hash length is incorrect');
      }

      if (passwordHash.startsWith('$2b$') || passwordHash.startsWith('$2a$')) {
        console.log('   ✓ Hash format is bcrypt');
      } else {
        console.log('   ✗ Hash format is not bcrypt');
      }

      // Test 4: Verify role is CUSTOMER
      console.log('\n5. Verifying role assignment...');
      if (recentCustomer.role === 'CUSTOMER') {
        console.log('   ✓ Role is CUSTOMER');
      } else {
        console.log(`   ✗ Role is ${recentCustomer.role}, expected CUSTOMER`);
      }

      // Test 5: Verify isActive is true
      console.log('\n6. Verifying active status...');
      if (recentCustomer.isActive === true) {
        console.log('   ✓ User is active');
      } else {
        console.log('   ✗ User is not active');
      }

      // Test 6: Test a password hash validation
      console.log('\n7. Testing bcrypt hash validation...');
      const testPasswords = ['SecurePassword123!', 'WrongPassword'];
      for (const pwd of testPasswords) {
        try {
          const isValid = await bcrypt.compare(pwd, passwordHash);
          console.log(`   - "${pwd}": ${isValid ? '✓ Valid' : '✗ Invalid'}`);
        } catch (error) {
          console.log(`   - "${pwd}": Error - ${error.message}`);
        }
      }
    }

    // Test 7: Check for duplicate prevention
    console.log('\n8. Verifying email uniqueness constraint...');
    const emailGroups = await prisma.$queryRaw`
      SELECT email, COUNT(*) as count 
      FROM users 
      GROUP BY email 
      HAVING COUNT(*) > 1
    `;
    
    if (emailGroups.length === 0) {
      console.log('   ✓ No duplicate emails found');
    } else {
      console.log(`   ✗ Found ${emailGroups.length} duplicate email(s)`);
      emailGroups.forEach(group => {
        console.log(`     - ${group.email}: ${group.count} occurrences`);
      });
    }

    // Test 8: Check for ADMIN users (should only be from seed)
    console.log('\n9. Checking ADMIN users...');
    const admins = await prisma.user.findMany({
      where: { role: 'ADMIN' },
    });
    console.log(`   - Found ${admins.length} ADMIN user(s)`);
    admins.forEach(admin => {
      console.log(`     - ${admin.email} (${admin.fullName})`);
    });

    // Test 9: Verify no plain text passwords
    console.log('\n10. Verifying no plain text passwords...');
    const users = await prisma.user.findMany({ take: 10 });
    let plainTextFound = false;
    for (const user of users) {
      // Check if hash looks like plain text (no bcrypt format)
      if (!user.passwordHash.startsWith('$2')) {
        console.log(`   ✗ User ${user.email} has non-bcrypt hash`);
        plainTextFound = true;
      }
    }
    if (!plainTextFound) {
      console.log('   ✓ All passwords are properly hashed');
    }

    console.log('\n' + '='.repeat(60));
    console.log('Database verification complete');
    console.log('='.repeat(60));

  } catch (error) {
    console.error('\n❌ Database verification error:', error.message);
    console.error('\nMake sure:');
    console.error('1. PostgreSQL is running');
    console.error('2. Database is migrated: npm run prisma:migrate');
    console.error('3. .env has correct DATABASE_URL');
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

verifyDatabase();
