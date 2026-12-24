import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seed...');

  // Get environment variables
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminFullName = process.env.ADMIN_FULL_NAME;
  const bcryptRounds = parseInt(process.env.BCRYPT_ROUNDS || '10', 10);

  // Validate required environment variables
  if (!adminEmail || !adminPassword || !adminFullName) {
    throw new Error(
      'Missing required environment variables: ADMIN_EMAIL, ADMIN_PASSWORD, or ADMIN_FULL_NAME',
    );
  }

  console.log(`📧 Admin email: ${adminEmail}`);
  console.log(`👤 Admin name: ${adminFullName}`);
  console.log(`🔐 Bcrypt rounds: ${bcryptRounds}`);

  // Check if admin already exists
  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (existingAdmin) {
    console.log('⚠️  Admin user already exists. Skipping creation.');
    console.log(`   User ID: ${existingAdmin.id}`);
    console.log(`   Email: ${existingAdmin.email}`);
    console.log(`   Role: ${existingAdmin.role}`);
    console.log(`   Active: ${existingAdmin.isActive}`);
    console.log('   Password will NOT be updated (security measure).');
  } else {
    // Hash the password
    console.log('🔒 Hashing admin password...');
    const passwordHash = await bcrypt.hash(adminPassword, bcryptRounds);

    // Create admin user
    const admin = await prisma.user.create({
      data: {
        email: adminEmail,
        fullName: adminFullName,
        passwordHash: passwordHash,
        role: 'ADMIN',
        isActive: true,
      },
    });

    console.log('✅ Admin user created successfully!');
    console.log(`   User ID: ${admin.id}`);
    console.log(`   Email: ${admin.email}`);
    console.log(`   Full Name: ${admin.fullName}`);
    console.log(`   Role: ${admin.role}`);
    console.log(`   Active: ${admin.isActive}`);
    console.log(`   Created At: ${admin.createdAt}`);
  }

  // Create test customer user
  console.log('\n🌱 Creating test customer user...');
  const testCustomerEmail = 'customer@ecocart.com';
  const testCustomerPassword = 'CustomerSecure123!';

  const existingCustomer = await prisma.user.findUnique({
    where: { email: testCustomerEmail },
  });

  if (existingCustomer) {
    console.log('⚠️  Test customer already exists. Skipping creation.');
  } else {
    const customerPasswordHash = await bcrypt.hash(testCustomerPassword, bcryptRounds);
    const customer = await prisma.user.create({
      data: {
        email: testCustomerEmail,
        fullName: 'Test Customer',
        passwordHash: customerPasswordHash,
        role: 'CUSTOMER',
        isActive: true,
      },
    });

    console.log('✅ Test customer created successfully!');
    console.log(`   User ID: ${customer.id}`);
    console.log(`   Email: ${customer.email}`);
    console.log(`   Full Name: ${customer.fullName}`);
    console.log(`   Role: ${customer.role}`);
  }
}

main()
  .then(async () => {
    console.log('🎉 Seed completed successfully!');
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error('❌ Seed failed:', error);
    await prisma.$disconnect();
    process.exit(1);
  });
