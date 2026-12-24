/**
 * Phase 09: Product Category Management - Manual HTTP Tests
 * Tests category CRUD, slug generation, circular reference prevention, admin/customer separation
 */

const BASE_URL = 'http://localhost:3000/api/v1';

// Test counters
let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const results = [];

// ANSI color codes
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  blue: '\x1b[34m',
};

function logTest(name, passed, details = '') {
  totalTests++;
  if (passed) {
    passedTests++;
    console.log(`${colors.green}✓${colors.reset} ${name}`);
  } else {
    failedTests++;
    console.log(`${colors.red}✗${colors.reset} ${name}`);
    if (details) console.log(`  ${colors.red}${details}${colors.reset}`);
  }
  results.push({ name, passed, details });
}

async function makeRequest(endpoint, options = {}) {
  try {
    const response = await fetch(`${BASE_URL}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });
    const data = await response.json();
    return { response, data };
  } catch (error) {
    return { error: error.message };
  }
}

// Store tokens and created category IDs
let adminToken = '';
let customerToken = '';
let category1Id = '';
let category2Id = '';
let category3Id = '';
let parentCategoryId = '';

async function runTests() {
  console.log('\n' + '='.repeat(70));
  console.log(`${colors.cyan}PHASE 09: PRODUCT CATEGORY MANAGEMENT TESTS${colors.reset}`);
  console.log('='.repeat(70) + '\n');

  // ========================================
  // SETUP: Login
  // ========================================
  console.log(`${colors.blue}[SETUP] Logging in test users...${colors.reset}\n`);

  const adminLogin = await makeRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'admin@ecocart.com',
      password: 'AdminSecure123!',
    }),
  });

  if (adminLogin.data?.data?.accessToken) {
    adminToken = adminLogin.data.data.accessToken;
    console.log(`${colors.green}✓${colors.reset} Admin logged in`);
  } else {
    console.log(`${colors.red}✗${colors.reset} Admin login failed`);
    return;
  }

  const customerLogin = await makeRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'customer@ecocart.com',
      password: 'CustomerSecure123!',
    }),
  });

  if (customerLogin.data?.data?.accessToken) {
    customerToken = customerLogin.data.data.accessToken;
    console.log(`${colors.green}✓${colors.reset} Customer logged in\n`);
  } else {
    console.log(`${colors.red}✗${colors.reset} Customer login failed\n`);
    return;
  }

  // ========================================
  // TEST GROUP 1: Category Creation (Admin)
  // ========================================
  console.log(`${colors.yellow}[TEST GROUP 1] Category Creation (Admin)${colors.reset}\n`);

  // Test 1: Create category without authentication
  const noAuthCreate = await makeRequest('/admin/categories', {
    method: 'POST',
    body: JSON.stringify({ name: 'Unauthorized Category' }),
  });
  logTest(
    'Should reject category creation without authentication',
    noAuthCreate.response?.status === 401,
  );

  // Test 2: Create category as customer (should fail - admin only)
  const customerCreate = await makeRequest('/admin/categories', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ name: 'Customer Category' }),
  });
  logTest(
    'Should reject category creation by customer (admin only)',
    customerCreate.response?.status === 403,
  );

  // Test 3: Create valid category as admin
  const validCategory = await makeRequest('/admin/categories', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Fresh Vegetables',
      description: 'Organic vegetables from local farms',
      isActive: true,
    }),
  });
  logTest(
    'Should create category with valid data',
    validCategory.response?.status === 201 &&
      validCategory.data?.data?.name === 'Fresh Vegetables',
  );
  if (validCategory.data?.data?.id) {
    category1Id = validCategory.data.data.id;
  }

  // Test 4: Verify slug was auto-generated
  logTest(
    'Should auto-generate slug from name',
    validCategory.data?.data?.slug === 'fresh-vegetables',
  );

  // Test 5: Create duplicate name (should fail)
  const duplicateName = await makeRequest('/admin/categories', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: 'Fresh Vegetables' }),
  });
  logTest('Should reject duplicate category name', duplicateName.response?.status === 409);

  // Test 6: Create category with special characters in name
  const specialChars = await makeRequest('/admin/categories', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: 'Dairy & Eggs!' }),
  });
  logTest(
    'Should handle special characters in name',
    specialChars.response?.status === 201,
  );
  if (specialChars.data?.data?.id) {
    category2Id = specialChars.data.data.id;
  }

  // Test 7: Verify slug sanitization
  logTest(
    'Should sanitize slug (remove special characters)',
    specialChars.data?.data?.slug === 'dairy-eggs',
  );

  // Test 8: Create category with invalid parent
  const invalidParent = await makeRequest('/admin/categories', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Subcategory',
      parentId: '00000000-0000-0000-0000-000000000000',
    }),
  });
  logTest('Should reject invalid parent ID', invalidParent.response?.status === 400);

  // Test 9: Create parent category
  const parentCategory = await makeRequest('/admin/categories', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: 'Beverages' }),
  });
  logTest('Should create parent category', parentCategory.response?.status === 201);
  if (parentCategory.data?.data?.id) {
    parentCategoryId = parentCategory.data.data.id;
  }

  // Test 10: Create child category
  const childCategory = await makeRequest('/admin/categories', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Soft Drinks',
      parentId: parentCategoryId,
    }),
  });
  logTest(
    'Should create child category with valid parent',
    childCategory.response?.status === 201 &&
      childCategory.data?.data?.parentId === parentCategoryId,
  );
  if (childCategory.data?.data?.id) {
    category3Id = childCategory.data.data.id;
  }

  // Test 11: Create inactive category
  const inactiveCategory = await makeRequest('/admin/categories', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Inactive Category',
      isActive: false,
    }),
  });
  logTest(
    'Should create inactive category',
    inactiveCategory.response?.status === 201 &&
      inactiveCategory.data?.data?.isActive === false,
  );

  // ========================================
  // TEST GROUP 2: Category Retrieval (Customer)
  // ========================================
  console.log(
    `\n${colors.yellow}[TEST GROUP 2] Category Retrieval (Customer)${colors.reset}\n`,
  );

  // Test 12: Get all active categories (no auth required)
  const publicCategories = await makeRequest('/categories?page=1&limit=10');
  logTest(
    'Should retrieve active categories without authentication',
    publicCategories.response?.status === 200 &&
      Array.isArray(publicCategories.data?.data?.categories),
  );

  // Test 13: Verify inactive categories not returned to customers
  const categoryNames = publicCategories.data?.data?.categories.map((c) => c.name) || [];
  logTest(
    'Should not return inactive categories to customers',
    !categoryNames.includes('Inactive Category'),
  );

  // Test 14: Get category by ID (customer)
  const categoryById = await makeRequest(`/categories/${category1Id}`);
  logTest(
    'Should retrieve category by ID',
    categoryById.response?.status === 200 &&
      categoryById.data?.data?.id === category1Id,
  );

  // Test 15: Get category by slug (customer)
  const categoryBySlug = await makeRequest('/categories/slug/fresh-vegetables');
  logTest(
    'Should retrieve category by slug',
    categoryBySlug.response?.status === 200 &&
      categoryBySlug.data?.data?.slug === 'fresh-vegetables',
  );

  // Test 16: Get non-existent category
  const notFound = await makeRequest('/categories/00000000-0000-0000-0000-000000000000');
  logTest('Should return 404 for non-existent category', notFound.response?.status === 404);

  // Test 17: Pagination works
  logTest(
    'Should return pagination metadata',
    publicCategories.data?.data?.pagination?.total !== undefined &&
      publicCategories.data?.data?.pagination?.page === 1,
  );

  // ========================================
  // TEST GROUP 3: Category Update (Admin)
  // ========================================
  console.log(`\n${colors.yellow}[TEST GROUP 3] Category Update (Admin)${colors.reset}\n`);

  // Test 18: Update category without authentication
  const noAuthUpdate = await makeRequest(`/admin/categories/${category1Id}`, {
    method: 'PATCH',
    body: JSON.stringify({ name: 'Updated Name' }),
  });
  logTest(
    'Should reject update without authentication',
    noAuthUpdate.response?.status === 401,
  );

  // Test 19: Update category as customer
  const customerUpdate = await makeRequest(`/admin/categories/${category1Id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ name: 'Updated Name' }),
  });
  logTest(
    'Should reject update by customer (admin only)',
    customerUpdate.response?.status === 403,
  );

  // Test 20: Update category name
  const updateName = await makeRequest(`/admin/categories/${category1Id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: 'Fresh Organic Vegetables' }),
  });
  logTest(
    'Should update category name',
    updateName.response?.status === 200 &&
      updateName.data?.data?.name === 'Fresh Organic Vegetables',
  );

  // Test 21: Verify slug updated with name
  logTest(
    'Should update slug when name changes',
    updateName.data?.data?.slug === 'fresh-organic-vegetables',
  );

  // Test 22: Update category description
  const updateDesc = await makeRequest(`/admin/categories/${category1Id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ description: 'Updated description' }),
  });
  logTest(
    'Should update category description',
    updateDesc.response?.status === 200 &&
      updateDesc.data?.data?.description === 'Updated description',
  );

  // Test 23: Update with duplicate name
  const duplicateUpdate = await makeRequest(`/admin/categories/${category1Id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: 'Dairy & Eggs!' }),
  });
  logTest('Should reject update with duplicate name', duplicateUpdate.response?.status === 409);

  // Test 24: Set category parent
  const setParent = await makeRequest(`/admin/categories/${category2Id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ parentId: parentCategoryId }),
  });
  logTest(
    'Should set category parent',
    setParent.response?.status === 200 &&
      setParent.data?.data?.parentId === parentCategoryId,
  );

  // Test 25: Circular reference prevention (child cannot be parent of its parent)
  const circularRef = await makeRequest(`/admin/categories/${parentCategoryId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ parentId: category3Id }),
  });
  logTest(
    'Should prevent circular category relationship',
    circularRef.response?.status === 400 &&
      circularRef.data?.message?.includes('Circular'),
  );

  // Test 26: Self-reference prevention
  const selfRef = await makeRequest(`/admin/categories/${category1Id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ parentId: category1Id }),
  });
  logTest(
    'Should prevent category from being its own parent',
    selfRef.response?.status === 400,
  );

  // ========================================
  // TEST GROUP 4: Category Status Management
  // ========================================
  console.log(
    `\n${colors.yellow}[TEST GROUP 4] Category Status Management${colors.reset}\n`,
  );

  // Test 27: Update category status
  const deactivate = await makeRequest(`/admin/categories/${category1Id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ isActive: false }),
  });
  logTest(
    'Should deactivate category',
    deactivate.response?.status === 200 &&
      deactivate.data?.data?.isActive === false,
  );

  // Test 28: Verify deactivated category not visible to customers
  const deactivatedCheck = await makeRequest(`/categories/${category1Id}`);
  logTest(
    'Should not return deactivated category to customers',
    deactivatedCheck.response?.status === 404,
  );

  // Test 29: Verify admin can still see deactivated category
  const adminCheck = await makeRequest(`/admin/categories/${category1Id}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  logTest(
    'Should return deactivated category to admin',
    adminCheck.response?.status === 200 && adminCheck.data?.data?.isActive === false,
  );

  // Test 30: Reactivate category
  const reactivate = await makeRequest(`/admin/categories/${category1Id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ isActive: true }),
  });
  logTest(
    'Should reactivate category',
    reactivate.response?.status === 200 && reactivate.data?.data?.isActive === true,
  );

  // ========================================
  // TEST GROUP 5: Category Deletion
  // ========================================
  console.log(`\n${colors.yellow}[TEST GROUP 5] Category Deletion${colors.reset}\n`);

  // Test 31: Delete category without authentication
  const noAuthDelete = await makeRequest(`/admin/categories/${category2Id}`, {
    method: 'DELETE',
  });
  logTest(
    'Should reject deletion without authentication',
    noAuthDelete.response?.status === 401,
  );

  // Test 32: Delete category as customer
  const customerDelete = await makeRequest(`/admin/categories/${category2Id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  logTest(
    'Should reject deletion by customer',
    customerDelete.response?.status === 403,
  );

  // Test 33: Delete category with children (should fail)
  const deleteWithChildren = await makeRequest(`/admin/categories/${parentCategoryId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  logTest(
    'Should prevent deletion of category with children',
    deleteWithChildren.response?.status === 400 &&
      deleteWithChildren.data?.message?.includes('children'),
  );

  // Test 34: Delete category without children
  const deleteSuccess = await makeRequest(`/admin/categories/${category2Id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  logTest(
    'Should soft delete category (deactivate)',
    deleteSuccess.response?.status === 200,
  );

  // Test 35: Verify deleted category is deactivated, not removed
  const deletedCheck = await makeRequest(`/admin/categories/${category2Id}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  logTest(
    'Should deactivate category instead of hard delete',
    deletedCheck.response?.status === 200 &&
      deletedCheck.data?.data?.isActive === false,
  );

  // ========================================
  // TEST GROUP 6: Admin vs Customer Access
  // ========================================
  console.log(
    `\n${colors.yellow}[TEST GROUP 6] Admin vs Customer Access${colors.reset}\n`,
  );

  // Test 36: Admin can list all categories (including inactive)
  const adminList = await makeRequest('/admin/categories', {
    method: 'GET',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  logTest(
    'Admin should see all categories (including inactive)',
    adminList.response?.status === 200 &&
      adminList.data?.data?.categories.some((c) => !c.isActive),
  );

  // Test 37: Customer can only list active categories
  const customerList = await makeRequest('/categories');
  const allActive = customerList.data?.data?.categories.every((c) => c.isActive);
  logTest(
    'Customer should only see active categories',
    customerList.response?.status === 200 && allActive,
  );

  // Test 38: Filter categories by isActive (admin)
  const filterInactive = await makeRequest('/admin/categories?isActive=false', {
    method: 'GET',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const allInactive = filterInactive.data?.data?.categories.every((c) => !c.isActive);
  logTest(
    'Admin should filter by isActive status',
    filterInactive.response?.status === 200 && allInactive,
  );

  // ========================================
  // SUMMARY
  // ========================================
  console.log('\n' + '='.repeat(70));
  console.log(`${colors.cyan}TEST SUMMARY${colors.reset}`);
  console.log('='.repeat(70));
  console.log(`Total Tests: ${totalTests}`);
  console.log(
    `${colors.green}Passed: ${passedTests}${colors.reset} (${((passedTests / totalTests) * 100).toFixed(1)}%)`,
  );
  console.log(
    `${colors.red}Failed: ${failedTests}${colors.reset} (${((failedTests / totalTests) * 100).toFixed(1)}%)`,
  );
  console.log('='.repeat(70));

  if (failedTests > 0) {
    console.log(`\n${colors.red}Failed Tests:${colors.reset}`);
    results
      .filter((r) => !r.passed)
      .forEach((r) => {
        console.log(`  - ${r.name}`);
        if (r.details) console.log(`    ${r.details}`);
      });
  }

  console.log(
    `\n${colors.cyan}Phase 09 Status:${colors.reset} ${failedTests === 0 ? `${colors.green}✓ ALL TESTS PASSED${colors.reset}` : `${colors.red}✗ SOME TESTS FAILED${colors.reset}`}\n`,
  );

  process.exit(failedTests > 0 ? 1 : 0);
}

console.log(`${colors.cyan}Starting Phase 09 tests...${colors.reset}`);
console.log(
  `${colors.yellow}Note: Ensure the backend server is running on ${BASE_URL}${colors.reset}\n`,
);

runTests().catch((error) => {
  console.error(`${colors.red}Fatal error:${colors.reset}`, error);
  process.exit(1);
});
