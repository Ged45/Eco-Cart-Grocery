/**
 * Phase 03 - Registration API Integration Test
 * This script tests the registration endpoint directly without Jest ESM issues
 */

const http = require('http');

const BASE_URL = 'http://localhost:3000';
const API_URL = `${BASE_URL}/api/v1/auth/register`;

// Test results tracking
let testsRun = 0;
let testsPassed = 0;
let testsFailed = 0;

// Helper function to make HTTP requests
function makeRequest(data) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(data);
    
    const options = {
      hostname: 'localhost',
      port: 3000,
      path: '/api/v1/auth/register',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
      },
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: body ? JSON.parse(body) : null,
          });
        } catch (e) {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: body,
          });
        }
      });
    });

    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

// Test assertion helper
function assert(condition, testName) {
  testsRun++;
  if (condition) {
    testsPassed++;
    console.log(`✓ ${testName}`);
  } else {
    testsFailed++;
    console.error(`✗ ${testName}`);
  }
}

// Main test suite
async function runTests() {
  console.log('Starting Phase 03 Registration API Tests\n');
  console.log('=' .repeat(60));

  try {
    // Test 1: Valid registration
    console.log('\n📝 Test 1: Successful Registration (201)');
    const test1 = await makeRequest({
      fullName: 'Integration Test User',
      email: `test-${Date.now()}@example.com`,
      password: 'SecurePassword123!',
    });
    assert(test1.statusCode === 201, 'Returns HTTP 201');
    assert(test1.body && test1.body.data, 'Response has data field');
    assert(test1.body.data.role === 'CUSTOMER', 'User role is CUSTOMER');
    assert(test1.body.data.isActive === true, 'User is active');
    assert(!test1.body.data.password, 'Password not in response');
    assert(!test1.body.data.passwordHash, 'PasswordHash not in response');
    
    // Test 2: Missing fullName
    console.log('\n📝 Test 2: Missing fullName (400)');
    const test2 = await makeRequest({
      email: 'test@example.com',
      password: 'SecurePassword123!',
    });
    assert(test2.statusCode === 400, 'Returns HTTP 400');

    // Test 3: Invalid email
    console.log('\n📝 Test 3: Invalid email format (400)');
    const test3 = await makeRequest({
      fullName: 'Test User',
      email: 'invalid-email',
      password: 'SecurePassword123!',
    });
    assert(test3.statusCode === 400, 'Returns HTTP 400');

    // Test 4: Weak password - no uppercase
    console.log('\n📝 Test 4: Weak password - no uppercase (400)');
    const test4 = await makeRequest({
      fullName: 'Test User',
      email: 'test@example.com',
      password: 'lowercase123!',
    });
    assert(test4.statusCode === 400, 'Returns HTTP 400');

    // Test 5: Weak password - too short
    console.log('\n📝 Test 5: Password too short (400)');
    const test5 = await makeRequest({
      fullName: 'Test User',
      email: 'test@example.com',
      password: 'Short1!',
    });
    assert(test5.statusCode === 400, 'Returns HTTP 400');

    // Test 6: Weak password - no special char
    console.log('\n📝 Test 6: Password without special character (400)');
    const test6 = await makeRequest({
      fullName: 'Test User',
      email: 'test@example.com',
      password: 'NoSpecial123',
    });
    assert(test6.statusCode === 400, 'Returns HTTP 400');

    // Test 7: Duplicate email
    console.log('\n📝 Test 7: Duplicate email (409)');
    const uniqueEmail = `duplicate-${Date.now()}@example.com`;
    await makeRequest({
      fullName: 'First User',
      email: uniqueEmail,
      password: 'SecurePassword123!',
    });
    const test7 = await makeRequest({
      fullName: 'Second User',
      email: uniqueEmail,
      password: 'DifferentPassword456!',
    });
    assert(test7.statusCode === 409, 'Returns HTTP 409');

    // Test 8: Email normalization
    console.log('\n📝 Test 8: Email normalized to lowercase');
    const test8 = await makeRequest({
      fullName: 'Test User',
      email: `UPPERCASE-${Date.now()}@EXAMPLE.COM`,
      password: 'SecurePassword123!',
    });
    assert(test8.statusCode === 201, 'Registration succeeds');
    if (test8.body && test8.body.data) {
      const normalizedEmail = test8.body.data.email;
      assert(normalizedEmail === normalizedEmail.toLowerCase(), 'Email is lowercase');
    }

    // Test 9: Security - attempt ADMIN role
    console.log('\n📝 Test 9: Security - cannot register as ADMIN');
    const test9 = await makeRequest({
      fullName: 'Malicious User',
      email: `malicious-${Date.now()}@example.com`,
      password: 'SecurePassword123!',
      role: 'ADMIN',
    });
    // Should either reject with 400 or ignore and create CUSTOMER
    if (test9.statusCode === 201) {
      assert(test9.body.data.role === 'CUSTOMER', 'Role is CUSTOMER, not ADMIN');
    } else {
      assert(test9.statusCode === 400, 'Rejects unknown field (whitelist)');
    }

    // Test 10: Security - attempt to set isActive false
    console.log('\n📝 Test 10: Security - cannot set isActive false');
    const test10 = await makeRequest({
      fullName: 'Test User',
      email: `active-test-${Date.now()}@example.com`,
      password: 'SecurePassword123!',
      isActive: false,
    });
    // Should either reject with 400 or ignore and create active user
    if (test10.statusCode === 201) {
      assert(test10.body.data.isActive === true, 'User is active despite client input');
    } else {
      assert(test10.statusCode === 400, 'Rejects unknown field (whitelist)');
    }

    // Final results
    console.log('\n' + '='.repeat(60));
    console.log('Test Results:');
    console.log(`  Total: ${testsRun}`);
    console.log(`  ✓ Passed: ${testsPassed}`);
    console.log(`  ✗ Failed: ${testsFailed}`);
    console.log('=' .repeat(60));

    if (testsFailed === 0) {
      console.log('\n🎉 All tests passed!');
      process.exit(0);
    } else {
      console.error('\n❌ Some tests failed');
      process.exit(1);
    }

  } catch (error) {
    console.error('\n❌ Test execution error:', error.message);
    console.error('\nMake sure the backend is running: npm run start:dev');
    process.exit(1);
  }
}

// Check if server is running first
function checkServer() {
  return new Promise((resolve) => {
    const req = http.request({ hostname: 'localhost', port: 3000, path: '/api/v1/auth/register', method: 'GET' }, (res) => {
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.end();
  });
}

// Main execution
(async () => {
  console.log('Checking if backend server is running...');
  const isRunning = await checkServer();
  
  if (!isRunning) {
    console.error('❌ Backend server is not running on http://localhost:3000');
    console.error('Please start the server with: npm run start:dev');
    process.exit(1);
  }
  
  console.log('✓ Backend server is running\n');
  await runTests();
})();
