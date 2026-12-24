import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module';
import { buildOpenApiDocument, configureApp } from './main';
import { PrismaService } from './prisma/prisma.service';

async function exportOpenApi(): Promise<void> {
  process.env.REDIS_ENABLED = 'false';
  process.env.RABBITMQ_ENABLED = 'false';

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(PrismaService)
    .useValue({
      $connect: async () => undefined,
      $disconnect: async () => undefined,
    })
    .compile();

  const app = moduleRef.createNestApplication();
  configureApp(app);

  const document = buildOpenApiDocument(app);
  const outDir = resolve(__dirname, '../../contracts');
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, 'openapi.json');
  writeFileSync(outPath, JSON.stringify(document, null, 2), 'utf8');

  await app.close();
  console.log(`Exported OpenAPI contract to ${outPath}`);
}

exportOpenApi().catch((err) => {
  console.error('Failed to export OpenAPI document:', err);
  process.exit(1);
});
