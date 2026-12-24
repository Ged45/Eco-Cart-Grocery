// Development seed. Copy alongside products.seed.json in backend/prisma/.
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
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Development seed is disabled in production.');
  }

  const products = JSON.parse(
    readFileSync(join(__dirname, 'products.seed.json'), 'utf8'),
  ) as SeedProduct[];

  for (const item of products) {
    const category = await prisma.category.upsert({
      where: { slug: slugify(item.category) },
      update: { name: item.category },
      create: { slug: slugify(item.category), name: item.category },
    });
    const data = {
      legacyId: item.id,
      name: item.name,
      categoryId: category.id,
      unit: item.unit,
      imageUrl: item.image,
      organic: item.organic,
      priceCents: Math.round(item.price * 100),
      isActive: true,
    };
    await prisma.product.upsert({
      where: { slug: slugify(item.name) },
      update: data,
      create: {
        slug: slugify(item.name),
        ...data,
        stock: item.outOfStock ? 0 : 100,
      },
    });
  }

  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (email || password) {
    if (!email || !password || password.length < 12) {
      throw new Error(
        'Provide both admin seed values and a 12+ character password.',
      );
    }
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && existing.role !== 'ADMIN') {
      throw new Error('Seed email belongs to a non-admin user.');
    }
    if (!existing) {
      await prisma.user.create({
        data: {
          email,
          fullName: 'Development Admin',
          role: 'ADMIN',
          passwordHash: await bcrypt.hash(password, 12),
        },
      });
    }
  }
}

main()
  .catch((error) => {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
