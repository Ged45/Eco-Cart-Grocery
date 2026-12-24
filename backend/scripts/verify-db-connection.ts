import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function verifyConnection() {
  console.log('🔍 Verifying database connection...');
  console.log(`📍 Database URL: ${process.env.DATABASE_URL?.replace(/:[^:@]+@/, ':****@')}`);

  try {
    // Test connection
    await prisma.$connect();
    console.log('✅ Successfully connected to database');

    // Test query
    const result = await prisma.$queryRaw`SELECT current_database(), current_user, version()`;
    console.log('✅ Database query executed successfully');
    console.log('📊 Database info:', result);

    // Check if User table exists
    try {
      const userCount = await prisma.user.count();
      console.log(`✅ User table exists with ${userCount} record(s)`);
    } catch (error) {
      console.log('⚠️  User table does not exist yet. Run migrations first.');
    }

    console.log('🎉 Database verification completed successfully!');
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    throw error;
  } finally {
    await prisma.$disconnect();
    console.log('🔌 Disconnected from database');
  }
}

verifyConnection()
  .then(() => process.exit(0))
  .catch(() => process.exit(1));
