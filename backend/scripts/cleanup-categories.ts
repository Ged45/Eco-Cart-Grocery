import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function cleanup() {
  console.log('🧹 Cleaning up test categories...');
  
  const result = await prisma.category.deleteMany({});
  
  console.log(`✅ Deleted ${result.count} categories`);
  
  await prisma.$disconnect();
}

cleanup().catch(console.error);
