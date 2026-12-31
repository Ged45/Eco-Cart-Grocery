import { Module } from '@nestjs/common';
<<<<<<< HEAD
import { CategoriesService } from './categories.service';
import { CategoriesController } from './categories.controller';
import { AdminCategoriesController } from './admin-categories.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [CategoriesController, AdminCategoriesController],
=======
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';

@Module({
  controllers: [CategoriesController],
>>>>>>> origin/main
  providers: [CategoriesService],
  exports: [CategoriesService],
})
export class CategoriesModule {}
