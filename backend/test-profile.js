/**
 * Phase 08: User Profile Management - Manual HTTP Tests
 * Tests profile retrieval, update, and password change
 */

const BASE_URL = 'http://localhost:3000/api/v1';

// Test counters
let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

// Test results storage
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

// Store tokens and test data
let customerToken = '';
let adminToken = '';
let customerId = '';

async function runTests() {
  console.log('\n' + '='.repeat(60));
  console.log(`${colors.cyan}PHASE 08: USER PROFILE MANAGEMENT TESTS${colors.reset}`);
  console.log('='.repeat(60) + '\n');

  // ========================================
  // SETUP: Login to get tokens
  // ========================================
  console.log(`${colors.blue}[SETUP] Logging in test users...${colors.reset}\n`);

  // Login as customer
  const customerLogin = await makeRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'customer@ecocart.com',
      password: 'CustomerSecure123!',
    }),
  });

  if (customerLogin.data?.data?.accessToken) {
    customerToken = customerLogin.data.data.accessToken;
    customerId = customerLogin.data.data.user.id;
    console.log(`${colors.green}✓${colors.reset} Customer logged in successfully`);
  } else {
    console.log(`${colors.red}✗${colors.reset} Customer login failed`);
    console.log('Response:', JSON.stringify(customerLogin.data, null, 2));
    return;
  }

  // Login as admin
  const adminLogin = await makeRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'admin@ecocart.com',
      password: 'AdminSecure123!',
    }),
  });

  if (adminLogin.data?.data?.accessToken) {
    adminToken = adminLogin.data.data.accessToken;
    console.log(`${colors.green}✓${colors.reset} Admin logged in successfully\n`);
  } else {
    console.log(`${colors.red}✗${colors.reset} Admin login failed\n`);
    console.log('Response:', JSON.stringify(adminLogin.data, null, 2));
    return;
  }

  // ========================================
  // TEST GROUP 1: Profile Retrieval
  // ========================================
  console.log(`${colors.yellow}[TEST GROUP 1] Profile Retrieval${colors.reset}\n`);

  // Test 1: Get profile without authentication
  const noAuthProfile = await makeRequest('/users/profile', {
    method: 'GET',
  });
  logTest(
    'Should reject profile access without authentication',
    noAuthProfile.response?.status === 401,
    noAuthProfile.response?.status !== 401
      ? `Expected 401, got ${noAuthProfile.response?.status}`
      : '',
  );

  // Test 2: Get customer profile with valid token
  const customerProfile = await makeRequest('/users/profile', {
    method: 'GET',
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  logTest(
    'Should retrieve customer profile successfully',
    customerProfile.response?.status === 200 &&
      customerProfile.data?.data?.email === 'customer@ecocart.com',
    customerProfile.response?.status !== 200
      ? `Expected 200, got ${customerProfile.response?.status}`
      : '',
  );

  // Test 3: Verify profile doesn't contain password hash
  logTest(
    'Should not expose password hash in profile',
    customerProfile.data?.data?.passwordHash === undefined,
    customerProfile.data?.data?.passwordHash
      ? 'Password hash is exposed in response'
      : '',
  );

  // Test 4: Get admin profile
  const adminProfile = await makeRequest('/users/profile', {
    method: 'GET',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  logTest(
    'Should retrieve admin profile successfully',
    adminProfile.response?.status === 200 &&
      adminProfile.data?.data?.role === 'ADMIN',
    adminProfile.response?.status !== 200
      ? `Expected 200, got ${adminProfile.response?.status}`
      : '',
  );

  // ========================================
  // TEST GROUP 2: Profile Update
  // ========================================
  console.log(`\n${colors.yellow}[TEST GROUP 2] Profile Update${colors.reset}\n`);

  // Test 5: Update profile without authentication
  const noAuthUpdate = await makeRequest('/users/profile', {
    method: 'PATCH',
    body: JSON.stringify({ fullName: 'Hacker' }),
  });
  logTest(
    'Should reject profile update without authentication',
    noAuthUpdate.response?.status === 401,
    noAuthUpdate.response?.status !== 401
      ? `Expected 401, got ${noAuthUpdate.response?.status}`
      : '',
  );

  // Test 6: Update profile with valid data
  const validUpdate = await makeRequest('/users/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ fullName: 'Updated Customer Name' }),
  });
  logTest(
    'Should update profile with valid data',
    validUpdate.response?.status === 200 &&
      validUpdate.data?.data?.fullName === 'Updated Customer Name',
    validUpdate.response?.status !== 200
      ? `Expected 200, got ${validUpdate.response?.status}`
      : '',
  );

  // Test 7: Verify profile was actually updated
  const verifyUpdate = await makeRequest('/users/profile', {
    method: 'GET',
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  logTest(
    'Should persist profile update in database',
    verifyUpdate.data?.data?.fullName === 'Updated Customer Name',
    verifyUpdate.data?.data?.fullName !== 'Updated Customer Name'
      ? `Name not updated: ${verifyUpdate.data?.data?.fullName}`
      : '',
  );

  // Test 8: Update with empty fullName (should fail validation)
  const emptyNameUpdate = await makeRequest('/users/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ fullName: '' }),
  });
  logTest(
    'Should reject update with empty fullName',
    emptyNameUpdate.response?.status === 400,
    emptyNameUpdate.response?.status !== 400
      ? `Expected 400, got ${emptyNameUpdate.response?.status}`
      : '',
  );

  // Test 9: Update with too short fullName
  const shortNameUpdate = await makeRequest('/users/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ fullName: 'A' }),
  });
  logTest(
    'Should reject update with too short fullName',
    shortNameUpdate.response?.status === 400,
    shortNameUpdate.response?.status !== 400
      ? `Expected 400, got ${shortNameUpdate.response?.status}`
      : '',
  );

  // Test 10: Update with no fields (should return current profile)
  const emptyUpdate = await makeRequest('/users/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({}),
  });
  logTest(
    'Should handle empty update gracefully',
    emptyUpdate.response?.status === 200,
    emptyUpdate.response?.status !== 200
      ? `Expected 200, got ${emptyUpdate.response?.status}`
      : '',
  );

  // ========================================
  // TEST GROUP 3: Password Change
  // ========================================
  console.log(`\n${colors.yellow}[TEST GROUP 3] Password Change${colors.reset}\n`);

  // Test 11: Change password without authentication
  const noAuthPassword = await makeRequest('/users/change-password', {
    method: 'PATCH',
    body: JSON.stringify({
      currentPassword: 'CustomerSecure123!',
      newPassword: 'NewPassword123!',
    }),
  });
  logTest(
    'Should reject password change without authentication',
    noAuthPassword.response?.status === 401,
    noAuthPassword.response?.status !== 401
      ? `Expected 401, got ${noAuthPassword.response?.status}`
      : '',
  );

  // Test 12: Change password with wrong current password
  const wrongCurrentPassword = await makeRequest('/users/change-password', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      currentPassword: 'WrongPassword123!',
      newPassword: 'NewPassword123!',
    }),
  });
  logTest(
    'Should reject password change with wrong current password',
    wrongCurrentPassword.response?.status === 401,
    wrongCurrentPassword.response?.status !== 401
      ? `Expected 401, got ${wrongCurrentPassword.response?.status}`
      : '',
  );

  // Test 13: Change password with same password as current
  const samePassword = await makeRequest('/users/change-password', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      currentPassword: 'CustomerSecure123!',
      newPassword: 'CustomerSecure123!',
    }),
  });
  logTest(
    'Should reject password change when new password equals current',
    samePassword.response?.status === 400,
    samePassword.response?.status !== 400
      ? `Expected 400, got ${samePassword.response?.status}`
      : '',
  );

  // Test 14: Change password with weak new password
  await new Promise(resolve => setTimeout(resolve, 65000)); // Wait 65s to avoid rate limit
  const weakPassword = await makeRequest('/users/change-password', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      currentPassword: 'CustomerSecure123!',
      newPassword: 'weak',
    }),
  });
  logTest(
    'Should reject weak new password',
    weakPassword.response?.status === 400,
    weakPassword.response?.status !== 400
      ? `Expected 400, got ${weakPassword.response?.status}`
      : '',
  );

  // Test 15: Change password successfully
  await new Promise(resolve => setTimeout(resolve, 65000)); // Wait 65s to avoid rate limit
  const successfulPasswordChange = await makeRequest('/users/change-password', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      currentPassword: 'CustomerSecure123!',
      newPassword: 'NewSecurePassword123!',
    }),
  });
  logTest(
    'Should change password successfully',
    successfulPasswordChange.response?.status === 200,
    successfulPasswordChange.response?.status !== 200
      ? `Expected 200, got ${successfulPasswordChange.response?.status}`
      : '',
  );

  // Test 16: Verify old password no longer works
  const loginWithOldPassword = await makeRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'customer@ecocart.com',
      password: 'CustomerSecure123!',
    }),
  });
  logTest(
    'Should reject login with old password after change',
    loginWithOldPassword.response?.status === 401,
    loginWithOldPassword.response?.status !== 401
      ? `Expected 401, got ${loginWithOldPassword.response?.status}`
      : '',
  );

  // Test 17: Verify new password works
  const loginWithNewPassword = await makeRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'customer@ecocart.com',
      password: 'NewSecurePassword123!',
    }),
  });
  logTest(
    'Should login successfully with new password',
    loginWithNewPassword.response?.status === 200 &&
      loginWithNewPassword.data?.data?.accessToken,
    loginWithNewPassword.response?.status !== 200
      ? `Expected 200, got ${loginWithNewPassword.response?.status}`
      : '',
  );

  // Update customer token for cleanup
  if (loginWithNewPassword.data?.data?.accessToken) {
    customerToken = loginWithNewPassword.data.data.accessToken;
  }

  // ========================================
  // TEST GROUP 4: Security and Ownership
  // ========================================
  console.log(`\n${colors.yellow}[TEST GROUP 4] Security and Ownership${colors.reset}\n`);

  // Test 18: Verify users can only access their own profile
  logTest(
    'Should only return authenticated user profile (ownership enforced)',
    customerProfile.data?.data?.id === customerId,
    'Profile returned does not match authenticated user',
  );

  // Test 19: Verify profile updates are user-specific
  const adminProfileCheck = await makeRequest('/users/profile', {
    method: 'GET',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  logTest(
    'Should maintain separate profiles for different users',
    adminProfileCheck.data?.data?.fullName !== 'Updated Customer Name',
    'Admin profile incorrectly shows customer data',
  );

  // Test 20: Verify password hash is never exposed
  logTest(
    'Should never expose password hash in any response',
    !JSON.stringify(customerProfile.data).includes('passwordHash') &&
      !JSON.stringify(validUpdate.data).includes('passwordHash'),
    'Password hash found in response data',
  );

  // ========================================
  // CLEANUP: Restore original customer data
  // ========================================
  console.log(`\n${colors.blue}[CLEANUP] Restoring original data...${colors.reset}\n`);

  // Restore original name
  await makeRequest('/users/profile', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ fullName: 'Test Customer' }),
  });

  // Restore original password
  await makeRequest('/users/change-password', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      currentPassword: 'NewSecurePassword123!',
      newPassword: 'CustomerSecure123!',
    }),
  });

  console.log(`${colors.green}✓${colors.reset} Data restored to original state\n`);

  // ========================================
  // SUMMARY
  // ========================================
  console.log('='.repeat(60));
  console.log(`${colors.cyan}TEST SUMMARY${colors.reset}`);
  console.log('='.repeat(60));
  console.log(`Total Tests: ${totalTests}`);
  console.log(
    `${colors.green}Passed: ${passedTests}${colors.reset} (${((passedTests / totalTests) * 100).toFixed(1)}%)`,
  );
  console.log(
    `${colors.red}Failed: ${failedTests}${colors.reset} (${((failedTests / totalTests) * 100).toFixed(1)}%)`,
  );
  console.log('='.repeat(60));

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
    `\n${colors.cyan}Phase 08 Status:${colors.reset} ${failedTests === 0 ? `${colors.green}✓ ALL TESTS PASSED${colors.reset}` : `${colors.red}✗ SOME TESTS FAILED${colors.reset}`}\n`,
  );

  process.exit(failedTests > 0 ? 1 : 0);
}

// Run tests
console.log(`${colors.cyan}Starting Phase 08 tests...${colors.reset}`);
console.log(
  `${colors.yellow}Note: Ensure the backend server is running on ${BASE_URL}${colors.reset}\n`,
);

runTests().catch((error) => {
  console.error(`${colors.red}Fatal error:${colors.reset}`, error);
  process.exit(1);
});
