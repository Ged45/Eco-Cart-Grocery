# PHASE 09: PRODUCT CATEGORY MANAGEMENT - IMPLEMENTATION PLAN

## OBJECTIVE
Implement a complete category management system for the grocery e-commerce platform with customer-facing and admin endpoints.

---

## DATABASE SCHEMA

### Category Model

```prisma
model Category {
  id          String    @id @default(uuid())
  name        String    @unique
  slug        String    @unique
  description String?
  imageUrl    String?
  isActive    Boolean   @default(true)
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  
  // Self-referential relationship for parent-child categories
  parentId    String?
  parent      Category?  @relation("CategoryToParent", fields: [parentId], references: [id], onDelete: SetNull)
  children    Category[] @relation("CategoryToParent")
  
  // Relationship to products (Phase 10)
  products    Product[]
  
  @@index([slug])
  @@index([parentId])
  @@index([isActive])
  @@map("categories")
}
```

**Key Features**:
- Unique name and slug
- Optional parent category (hierarchical structure)
- Soft activation (isActive flag)
- Optional description and image
- Prevents circular references via validation
- Optimized indexes for queries

---

## API ENDPOINTS

### Customer Endpoints (Public - read-only active categories)

#### 1. GET /api/v1/categories
**Purpose**: List all active categories  
**Authentication**: None (public)  
**Query Parameters**:
- `page` (optional, default: 1)
- `limit` (optional, default: 10, max: 50)
- `parentId` (optional, filter by parent)

**Response**:
```json
{
  "statusCode": 200,
  "message": "Categories retrieved successfully",
  "data": {
    "categories": [...],
    "pagination": {
      "total": 50,
      "page": 1,
      "limit": 10,
      "totalPages": 5
    }
  }
}
```

#### 2. GET /api/v1/categories/:id
**Purpose**: Get single category by ID  
**Authentication**: None (public)  
**Returns**: Only if category is active

#### 3. GET /api/v1/categories/slug/:slug
**Purpose**: Get category by slug  
**Authentication**: None (public)  
**Returns**: Only if category is active

---

### Admin Endpoints (Protected - ADMIN role required)

#### 4. POST /api/v1/admin/categories
**Purpose**: Create new category  
**Authentication**: JWT + ADMIN role  
**Request Body**:
```json
{
  "name": "Fresh Vegetables",
  "description": "Organic vegetables from local farms",
  "parentId": null,
  "imageUrl": "https://...",
  "isActive": true
}
```

**Validation**:
- Name: required, 2-100 characters, unique
- Slug: auto-generated from name, unique
- ParentId: optional, must exist, cannot be self
- Description: optional, max 500 characters
- ImageUrl: optional, valid URL format
- Circular reference check

#### 5. GET /api/v1/admin/categories
**Purpose**: List all categories (including inactive)  
**Authentication**: JWT + ADMIN role  
**Query Parameters**: Same as customer endpoint + `isActive` filter

#### 6. GET /api/v1/admin/categories/:id
**Purpose**: Get any category (including inactive)  
**Authentication**: JWT + ADMIN role

#### 7. PATCH /api/v1/admin/categories/:id
**Purpose**: Update category  
**Authentication**: JWT + ADMIN role  
**Request Body**: Partial update (all fields optional)
**Validation**: Same as create + prevent circular parent relationships

#### 8. PATCH /api/v1/admin/categories/:id/status
**Purpose**: Toggle category active status  
**Authentication**: JWT + ADMIN role  
**Request Body**:
```json
{
  "isActive": false
}
```

#### 9. DELETE /api/v1/admin/categories/:id
**Purpose**: Delete category (safe)  
**Authentication**: JWT + ADMIN role  
**Logic**:
- If category has products → Reject with 400 (or deactivate instead)
- If category has children → Reject with 400 (or orphan children)
- Otherwise → Soft delete (set isActive=false) OR hard delete

**Preferred**: Soft delete (deactivate) to preserve data integrity

---

## BUSINESS LOGIC

### Slug Generation
- Convert name to lowercase
- Replace spaces with hyphens
- Remove special characters
- Ensure uniqueness (append number if needed)

Example: "Fresh Vegetables" → "fresh-vegetables"

### Parent-Child Validation
1. Parent must exist
2. Parent cannot be self
3. Parent cannot be a descendant (prevent circular reference)
4. Max depth recommendation: 3 levels

### Cascading Effects
- Deactivating parent → Should children be hidden too? (Business decision)
- Deleting parent → Orphan children OR block deletion

---

## IMPLEMENTATION STEPS

### Step 1: Database Schema
1. Update `prisma/schema.prisma`
2. Create migration: `npm run prisma:migrate`
3. Generate Prisma Client: `npm run prisma:generate`

### Step 2: DTOs
1. `CreateCategoryDto`
2. `UpdateCategoryDto`
3. `UpdateCategoryStatusDto`
4. `CategoryQueryDto` (pagination)

### Step 3: Service Layer
1. Create `CategoriesService`
2. Implement CRUD operations
3. Implement slug generation
4. Implement circular reference prevention
5. Implement safe delete logic
6. Add logging

### Step 4: Controllers
1. Create `CategoriesController` (public)
2. Create `AdminCategoriesController` (admin)
3. Apply guards (@Roles('ADMIN'))
4. Apply pagination
5. Consistent response format

### Step 5: Module
1. Create `CategoriesModule`
2. Import PrismaModule
3. Register in AppModule

### Step 6: Testing
1. Create manual test script
2. Test category creation
3. Test slug generation
4. Test parent-child relationships
5. Test circular reference prevention
6. Test soft delete
7. Test admin/customer separation

---

## VALIDATION RULES

### Create Category
- ✅ name: required, 2-100 chars, unique
- ✅ slug: auto-generated, unique
- ✅ description: optional, max 500 chars
- ✅ parentId: optional, must exist, not self
- ✅ imageUrl: optional, valid URL
- ✅ isActive: optional, default true
- ✅ No circular parent references

### Update Category
- ✅ All fields optional
- ✅ Name change → regenerate slug
- ✅ ParentId change → validate no circular ref
- ✅ Cannot set parentId to self
- ✅ Cannot set parentId to descendant

### Delete Category
- ✅ Cannot delete if has products (future)
- ✅ Warn if has children
- ✅ Preferred: soft delete (isActive=false)

---

## ERROR HANDLING

| Error | Status | Message |
|-------|--------|---------|
| Category not found | 404 | "Category not found" |
| Duplicate name | 409 | "Category name already exists" |
| Duplicate slug | 409 | "Category slug already exists" |
| Parent not found | 400 | "Parent category not found" |
| Self-reference | 400 | "Category cannot be its own parent" |
| Circular reference | 400 | "Circular category relationship detected" |
| Has products | 400 | "Cannot delete category with products" |
| Has children | 400 | "Cannot delete category with children" |
| Validation failed | 400 | Specific validation message |

---

## SECURITY CONSIDERATIONS

1. **Public Endpoints**: Only return `isActive: true` categories
2. **Admin Endpoints**: Require ADMIN role via @Roles guard
3. **Input Sanitization**: All string inputs trimmed and validated
4. **SQL Injection**: Prevented by Prisma ORM
5. **Mass Assignment**: Prevented by DTO validation
6. **Rate Limiting**: Use default global rate limit

---

## TESTING CHECKLIST

### Category Creation
- [ ] Create category with valid data
- [ ] Create category with parent
- [ ] Reject duplicate name
- [ ] Reject duplicate slug
- [ ] Reject invalid parent
- [ ] Reject self-reference
- [ ] Generate unique slug automatically
- [ ] Admin only

### Category Retrieval
- [ ] List active categories (customer)
- [ ] List all categories (admin)
- [ ] Get by ID (customer - active only)
- [ ] Get by ID (admin - any)
- [ ] Get by slug (customer - active only)
- [ ] Pagination works
- [ ] Filter by parent works

### Category Update
- [ ] Update name
- [ ] Update description
- [ ] Update parent
- [ ] Update imageUrl
- [ ] Reject circular reference
- [ ] Slug updates on name change
- [ ] Admin only

### Category Status
- [ ] Activate category
- [ ] Deactivate category
- [ ] Deactivated not visible to customers
- [ ] Deactivated visible to admin
- [ ] Admin only

### Category Deletion
- [ ] Soft delete category
- [ ] Reject if has products (future)
- [ ] Handle children categories
- [ ] Admin only

### Security
- [ ] Customers cannot create categories
- [ ] Customers cannot update categories
- [ ] Customers cannot delete categories
- [ ] Inactive categories hidden from customers

---

## SUCCESS CRITERIA

✅ Category model created in Prisma schema  
✅ Database migration successful  
✅ 3 public endpoints working  
✅ 6 admin endpoints working  
✅ Slug generation automatic  
✅ Circular reference prevention working  
✅ Safe delete implemented  
✅ Customer/admin separation enforced  
✅ All validation rules working  
✅ Build successful  
✅ Tests passing (minimum 25 tests)

---

## DEPENDENCIES

**Required**:
- Phase 01-08: ✅ Complete
- PrismaModule: ✅ Available
- AuthModule: ✅ Available
- JWT Guards: ✅ Available
- Roles Guards: ✅ Available

**Blocks**:
- Phase 10: Product Management (needs Category model)

---

## ESTIMATED COMPLETION TIME
- Schema & Migration: 15 minutes
- DTOs: 20 minutes
- Service: 45 minutes
- Controllers: 30 minutes
- Module & Integration: 10 minutes
- Testing: 40 minutes
- **Total**: ~2.5 hours

---

**Status**: Ready to implement  
**Next**: Update Prisma schema
