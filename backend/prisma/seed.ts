// Development seed. Runs automatically when the backend container starts and
// is safe to run many times. Existing categories, products, and admin users
// are left unchanged.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type SeedProduct = {
  id: string;
  name: string;
  category: string;
  price: number;
  unit: string;
  image: string;
  organic: boolean;
  outOfStock: boolean;
};

const prisma = new PrismaClient();

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

async function main() {
<<<<<<< HEAD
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
=======
  if (process.env.NODE_ENV === 'production') {
    console.log('Seed skipped: development seed is disabled in production.');
    return;
  }

  const products = JSON.parse(
    readFileSync(join(__dirname, 'products.seed.json'), 'utf8'),
  ) as SeedProduct[];

  let categoriesCreated = 0;
  let productsCreated = 0;
  let productsExisting = 0;

  for (const item of products) {
    const categorySlug = slugify(item.category);
    const existingCategory = await prisma.category.findUnique({
      where: { slug: categorySlug },
    });
    const category =
      existingCategory ??
      (await prisma.category.create({
        data: { slug: categorySlug, name: item.category },
      }));
    if (!existingCategory) categoriesCreated += 1;

    const productSlug = slugify(item.name);
    const existingProduct = await prisma.product.findUnique({
      where: { slug: productSlug },
    });
    if (existingProduct) {
      productsExisting += 1;
      continue;
    }

    await prisma.product.create({
      data: {
        slug: productSlug,
        legacyId: item.id,
        name: item.name,
        categoryId: category.id,
        unit: item.unit,
        imageUrl: item.image,
        organic: item.organic,
        priceCents: Math.round(item.price * 100),
        isActive: true,
        stock: item.outOfStock ? 0 : 100,
      },
    });
    productsCreated += 1;
  }

  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  let adminSummary = 'not configured';

  if (email || password) {
    if (!email || !password || password.length < 12) {
      console.warn(
        'Seed warning: admin skipped. Set both SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD. The password must have at least 12 characters.',
      );
      adminSummary = 'skipped (invalid settings)';
    } else {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (!existing) {
        await prisma.user.create({
          data: {
            email,
            fullName: 'Development Admin',
            role: 'ADMIN',
            emailVerified: true,
            emailVerifiedAt: new Date(),
            passwordHash: await bcrypt.hash(password, 12),
          },
        });
        adminSummary = `created (${email})`;
      } else if (existing.role === 'ADMIN') {
        // Keep the existing password and profile; do not overwrite them.
        adminSummary = `already exists (${email})`;
      } else {
        console.warn(
          `Seed warning: admin skipped. ${email} already belongs to a non-admin user. Use a different SEED_ADMIN_EMAIL or change that user's role in the admin UI.`,
        );
        adminSummary = 'skipped (email belongs to a customer)';
      }
    }
  }

  console.log(
    `Seed complete: ${categoriesCreated} categories created, ${productsCreated} products created, ${productsExisting} products already existed, admin ${adminSummary}.`,
  );
>>>>>>> origin/main
}

main()
  .catch((error) => {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
