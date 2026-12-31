/**
 * Phase 07: Security Review and Hardening Test Script
 * 
 * Comprehensive security testing for authentication and authorization
 * 
 * Prerequisites:
 * 1. Database running and migrated
 * 2. Backend server running (npm run start:dev)
 * 3. Test users seeded
 * 
 * Usage: node test-security.js
 */

const http = require('http');
const crypto = require('crypto');

const BASE_URL = 'localhost';
const PORT = 3000;
const API_VERSION = 'v1';

// ANSI colors
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[36m',
  bold: '\x1b[1m',
  magenta: '\x1b[35m',
};

let testsPassed = 0;
let testsFailed = 0;

function log(message, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

function logSection(title) {
  console.log('\n' + '='.repeat(70));
  log(title, colors.bold + colors.blue);
  console.log('='.repeat(70));
}

function assertTest(condition, testName) {
  if (condition) {
    testsPassed++;
    log(`  ✓ ${testName}`, colors.green);
    return true;
  } else {
    testsFailed++;
    log(`  ✗ ${testName}`, colors.red);
    return false;
  }
}

function makeRequest(path, method, data = null, token = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: BASE_URL,
      port: PORT,
      path: `/api/${API_VERSION}${path}`,
      method: method,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let body = '';
      
      res.on('data', (chunk) => {
        body += chunk;
      });

      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: parsed,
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

    if (data) {
      req.write(JSON.stringify(data));
    }

    req.end();
  });
}

// SECTION 1: Registration Security Tests
async function testRegistrationSecurity() {
  logSection('SECTION 1: Registration Security Testing');

  try {
    // Test 1.1: Valid registration
    log('\n1.1 Valid Registration', colors.yellow);
    const uniqueEmail = `security-test-${Date.now()}@example.com`;
    const response = await makeRequest('/auth/register', 'POST', {
      fullName: 'Security Test User',
      email: uniqueEmail,
      password: 'SecurePassword123!',
    });
    
    assertTest(response.statusCode === 201, 'Returns HTTP 201');
    assertTest(response.body.data?.role === 'CUSTOMER', 'Default role is CUSTOMER');
    assertTest(!response.body.data?.passwordHash, 'Password hash not exposed');
    assertTest(!response.body.data?.password, 'Password not exposed');

    // Test 1.2: Duplicate email
    log('\n1.2 Duplicate Email', colors.yellow);
    const dupResponse = await makeRequest('/auth/register', 'POST', {
      fullName: 'Duplicate User',
      email: uniqueEmail,
      password: 'AnotherPassword123!',
    });
    
    assertTest(dupResponse.statusCode === 409, 'Returns HTTP 409 for duplicate');

    // Test 1.3: Email case normalization
    log('\n1.3 Email Case Normalization', colors.yellow);
    const upperEmail = uniqueEmail.toUpperCase();
    const caseResponse = await makeRequest('/auth/register', 'POST', {
      fullName: 'Case Test',
      email: upperEmail,
      password: 'Password123!',
    });
    
    assertTest(caseResponse.statusCode === 409, 'Uppercase email recognized as duplicate');

    // Test 1.4: Invalid email
    log('\n1.4 Invalid Email', colors.yellow);
    const invalidEmailResponse = await makeRequest('/auth/register', 'POST', {
      fullName: 'Invalid Email User',
      email: 'not-an-email',
      password: 'Password123!',
    });
    
    assertTest(invalidEmailResponse.statusCode === 400, 'Returns HTTP 400 for invalid email');

    // Test 1.5: Missing fullName
    log('\n1.5 Missing Full Name', colors.yellow);
    const noNameResponse = await makeRequest('/auth/register', 'POST', {
      email: 'noname@example.com',
      password: 'Password123!',
    });
    
    assertTest(noNameResponse.statusCode === 400, 'Returns HTTP 400 for missing fullName');

    // Test 1.6: Missing password
    log('\n1.6 Missing Password', colors.yellow);
    const noPasswordResponse = await makeRequest('/auth/register', 'POST', {
      fullName: 'No Password User',
      email: 'nopassword@example.com',
    });
    
    assertTest(noPasswordResponse.statusCode === 400, 'Returns HTTP 400 for missing password');

    // Test 1.7: Weak password
    log('\n1.7 Weak Password', colors.yellow);
    const weakPasswordResponse = await makeRequest('/auth/register', 'POST', {
      fullName: 'Weak Password User',
      email: 'weak@example.com',
      password: 'weak',
    });
    
    assertTest(weakPasswordResponse.statusCode === 400, 'Returns HTTP 400 for weak password');

    // Test 1.8: Client-submitted ADMIN role
    log('\n1.8 Client-Submitted ADMIN Role', colors.yellow);
    const adminAttemptEmail = `admin-attempt-${Date.now()}@example.com`;
    const adminAttemptResponse = await makeRequest('/auth/register', 'POST', {
      fullName: 'Admin Attempt',
      email: adminAttemptEmail,
      password: 'AdminAttempt123!',
      role: 'ADMIN',
    });
    
    // Should either reject or ignore the role
    if (adminAttemptResponse.statusCode === 201) {
      assertTest(adminAttemptResponse.body.data?.role === 'CUSTOMER', 'ADMIN role ignored, CUSTOMER assigned');
    } else {
      assertTest(adminAttemptResponse.statusCode === 400, 'Request with extra properties rejected');
    }

    // Test 1.9: Client-submitted isActive false
    log('\n1.9 Client-Submitted isActive False', colors.yellow);
    const inactiveAttemptEmail = `inactive-attempt-${Date.now()}@example.com`;
    const inactiveAttemptResponse = await makeRequest('/auth/register', 'POST', {
      fullName: 'Inactive Attempt',
      email: inactiveAttemptEmail,
      password: 'InactiveAttempt123!',
      isActive: false,
    });
    
    if (inactiveAttemptResponse.statusCode === 201) {
      assertTest(inactiveAttemptResponse.body.data?.isActive === true, 'isActive manipulation ignored');
    } else {
      assertTest(inactiveAttemptResponse.statusCode === 400, 'Request with extra properties rejected');
    }

    // Test 1.10: Client-submitted passwordHash
    log('\n1.10 Client-Submitted Password Hash', colors.yellow);
    const hashAttemptEmail = `hash-attempt-${Date.now()}@example.com`;
    const hashAttemptResponse = await makeRequest('/auth/register', 'POST', {
      fullName: 'Hash Attempt',
      email: hashAttemptEmail,
      password: 'Password123!',
      passwordHash: '$2b$10$fakehash',
    });
    
    assertTest(
      hashAttemptResponse.statusCode === 400 || hashAttemptResponse.statusCode === 201,
      'Extra property handled safely'
    );

  } catch (error) {
    log(`✗ Error in registration tests: ${error.message}`, colors.red);
    testsFailed++;
  }
}

// SECTION 2: Login Security Tests
async function testLoginSecurity() {
  logSection('SECTION 2: Login Security Testing');

  try {
    // Test 2.1: Valid customer login
    log('\n2.1 Valid Customer Login', colors.yellow);
    const customerLogin = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
      password: 'CustomerSecure123!',
    });
    
    assertTest(customerLogin.statusCode === 200, 'Returns HTTP 200');
    assertTest(!!customerLogin.body.data?.accessToken, 'Access token returned');
    assertTest(customerLogin.body.data?.tokenType === 'Bearer', 'Token type is Bearer');
    assertTest(!customerLogin.body.data?.user?.passwordHash, 'Password hash not exposed');
    
    const customerToken = customerLogin.body.data?.accessToken;

    // Test 2.2: Valid admin login
    log('\n2.2 Valid Admin Login', colors.yellow);
    const adminLogin = await makeRequest('/auth/login', 'POST', {
      email: 'admin@ecocart.com',
      password: 'AdminSecure123!',
    });
    
    assertTest(adminLogin.statusCode === 200, 'Admin login successful');
    assertTest(adminLogin.body.data?.user?.role === 'ADMIN', 'Admin role returned');

    // Test 2.3: Incorrect password
    log('\n2.3 Incorrect Password', colors.yellow);
    const wrongPasswordResponse = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
      password: 'WrongPassword123!',
    });
    
    assertTest(wrongPasswordResponse.statusCode === 401, 'Returns HTTP 401');
    assertTest(
      wrongPasswordResponse.body.message === 'Invalid email or password',
      'Generic error message used'
    );

    // Test 2.4: Unknown email
    log('\n2.4 Unknown Email', colors.yellow);
    const unknownEmailResponse = await makeRequest('/auth/login', 'POST', {
      email: 'nonexistent@example.com',
      password: 'SomePassword123!',
    });
    
    assertTest(unknownEmailResponse.statusCode === 401, 'Returns HTTP 401');
    assertTest(
      unknownEmailResponse.body.message === 'Invalid email or password',
      'Same generic error as incorrect password'
    );

    // Test 2.5: Missing credentials
    log('\n2.5 Missing Credentials', colors.yellow);
    const noEmailResponse = await makeRequest('/auth/login', 'POST', {
      password: 'Password123!',
    });
    assertTest(noEmailResponse.statusCode === 400, 'Missing email returns HTTP 400');

    const noPasswordResponse = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
    });
    assertTest(noPasswordResponse.statusCode === 400, 'Missing password returns HTTP 400');

    // Test 2.6: Email normalization
    log('\n2.6 Email Normalization', colors.yellow);
    const uppercaseLoginResponse = await makeRequest('/auth/login', 'POST', {
      email: 'CUSTOMER@ECOCART.COM',
      password: 'CustomerSecure123!',
    });
    
    assertTest(uppercaseLoginResponse.statusCode === 200, 'Uppercase email normalized');

    return customerToken;
  } catch (error) {
    log(`✗ Error in login tests: ${error.message}`, colors.red);
    testsFailed++;
    return null;
  }
}

// SECTION 3: JWT Security Tests
async function testJWTSecurity(validToken) {
  logSection('SECTION 3: JWT Security Testing');

  if (!validToken) {
    log('⊘ Skipping JWT tests - no valid token available', colors.yellow);
    return;
  }

  try {
    // Test 3.1: Valid JWT accepted
    log('\n3.1 Valid JWT Accepted', colors.yellow);
    const validJWTResponse = await makeRequest('/auth/me', 'GET', null, validToken);
    assertTest(validJWTResponse.statusCode === 200, 'Valid JWT accepted');

    // Test 3.2: Missing JWT rejected
    log('\n3.2 Missing JWT Rejected', colors.yellow);
    const noJWTResponse = await makeRequest('/auth/me', 'GET');
    assertTest(noJWTResponse.statusCode === 401, 'Missing JWT returns HTTP 401');

    // Test 3.3: Invalid JWT rejected
    log('\n3.3 Invalid JWT Rejected', colors.yellow);
    const invalidJWTResponse = await makeRequest('/auth/me', 'GET', null, 'invalid.jwt.token');
    assertTest(invalidJWTResponse.statusCode === 401, 'Invalid JWT returns HTTP 401');

    // Test 3.4: Malformed JWT rejected
    log('\n3.4 Malformed JWT Rejected', colors.yellow);
    const malformedJWTResponse = await makeRequest('/auth/me', 'GET', null, 'malformed-token');
    assertTest(malformedJWTResponse.statusCode === 401, 'Malformed JWT returns HTTP 401');

    // Test 3.5: Modified JWT payload rejected
    log('\n3.5 Modified JWT Payload Rejected', colors.yellow);
    const parts = validToken.split('.');
    if (parts.length === 3) {
      // Modify the payload
      const modifiedPayload = Buffer.from('{"sub":"fake-id","role":"ADMIN"}').toString('base64');
      const modifiedToken = `${parts[0]}.${modifiedPayload}.${parts[2]}`;
      
      const modifiedJWTResponse = await makeRequest('/auth/me', 'GET', null, modifiedToken);
      assertTest(modifiedJWTResponse.statusCode === 401, 'Modified JWT rejected');
    }

    // Test 3.6: JWT without signature rejected
    log('\n3.6 JWT Without Signature Rejected', colors.yellow);
    const noSigToken = validToken.split('.').slice(0, 2).join('.');
    const noSigResponse = await makeRequest('/auth/me', 'GET', null, noSigToken);
    assertTest(noSigResponse.statusCode === 401, 'JWT without signature rejected');

  } catch (error) {
    log(`✗ Error in JWT tests: ${error.message}`, colors.red);
    testsFailed++;
  }
}

// SECTION 4: RBAC Tests
async function testRBAC() {
  logSection('SECTION 4: Role-Based Authorization Testing');

  try {
    // Login as customer and admin
    const customerLogin = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
      password: 'CustomerSecure123!',
    });
    const customerToken = customerLogin.body.data?.accessToken;

    const adminLogin = await makeRequest('/auth/login', 'POST', {
      email: 'admin@ecocart.com',
      password: 'AdminSecure123!',
    });
    const adminToken = adminLogin.body.data?.accessToken;

    // Test 4.1: Customer accesses own profile
    log('\n4.1 Customer Accesses Own Profile', colors.yellow);
    const customerMeResponse = await makeRequest('/auth/me', 'GET', null, customerToken);
    assertTest(customerMeResponse.statusCode === 200, 'Customer can access /auth/me');
    assertTest(customerMeResponse.body.data?.role === 'CUSTOMER', 'Role is CUSTOMER');

    // Test 4.2: Admin accesses own profile
    log('\n4.2 Admin Accesses Own Profile', colors.yellow);
    const adminMeResponse = await makeRequest('/auth/me', 'GET', null, adminToken);
    assertTest(adminMeResponse.statusCode === 200, 'Admin can access /auth/me');
    assertTest(adminMeResponse.body.data?.role === 'ADMIN', 'Role is ADMIN');

    // Test 4.3: Customer accesses customer endpoint
    log('\n4.3 Customer Accesses Customer Endpoint', colors.yellow);
    const customerEndpointResponse = await makeRequest('/access/customer', 'GET', null, customerToken);
    assertTest(customerEndpointResponse.statusCode === 200, 'Customer can access customer endpoint');

    // Test 4.4: Admin accesses customer endpoint
    log('\n4.4 Admin Accesses Customer Endpoint', colors.yellow);
    const adminCustomerResponse = await makeRequest('/access/customer', 'GET', null, adminToken);
    assertTest(adminCustomerResponse.statusCode === 200, 'Admin can access customer endpoint');

    // Test 4.5: Customer attempts admin endpoint (DENIED)
    log('\n4.5 Customer Attempts Admin Endpoint', colors.yellow);
    const customerAdminResponse = await makeRequest('/access/admin', 'GET', null, customerToken);
    assertTest(customerAdminResponse.statusCode === 403, 'Customer denied access (HTTP 403)');
    assertTest(
      customerAdminResponse.body.message === 'Insufficient permissions',
      'Appropriate error message'
    );

    // Test 4.6: Admin accesses admin endpoint
    log('\n4.6 Admin Accesses Admin Endpoint', colors.yellow);
    const adminAdminResponse = await makeRequest('/access/admin', 'GET', null, adminToken);
    assertTest(adminAdminResponse.statusCode === 200, 'Admin can access admin endpoint');

    // Test 4.7: Unauthenticated access denied
    log('\n4.7 Unauthenticated Access Denied', colors.yellow);
    const noAuthResponse = await makeRequest('/access/admin', 'GET');
    assertTest(noAuthResponse.statusCode === 401, 'Unauthenticated returns HTTP 401');

  } catch (error) {
    log(`✗ Error in RBAC tests: ${error.message}`, colors.red);
    testsFailed++;
  }
}

// SECTION 5: Password Security Tests
async function testPasswordSecurity() {
  logSection('SECTION 5: Password Security Testing');

  try {
    // Test 5.1: Password never in response
    log('\n5.1 Password Never In Response', colors.yellow);
    const registerResponse = await makeRequest('/auth/register', 'POST', {
      fullName: 'Password Test User',
      email: `password-test-${Date.now()}@example.com`,
      password: 'PasswordTest123!',
    });
    
    assertTest(!registerResponse.body.data?.password, 'Password not in registration response');

    const loginResponse = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
      password: 'CustomerSecure123!',
    });
    
    assertTest(!loginResponse.body.data?.password, 'Password not in login response');
    assertTest(!loginResponse.body.data?.user?.password, 'Password not in user object');

    // Test 5.2: Password hash never exposed
    log('\n5.2 Password Hash Never Exposed', colors.yellow);
    assertTest(!registerResponse.body.data?.passwordHash, 'Hash not in registration response');
    assertTest(!loginResponse.body.data?.passwordHash, 'Hash not in login response');
    assertTest(!loginResponse.body.data?.user?.passwordHash, 'Hash not in user object');

    const token = loginResponse.body.data?.accessToken;
    const meResponse = await makeRequest('/auth/me', 'GET', null, token);
    assertTest(!meResponse.body.data?.passwordHash, 'Hash not in /auth/me response');

  } catch (error) {
    log(`✗ Error in password security tests: ${error.message}`, colors.red);
    testsFailed++;
  }
}

// SECTION 6: Error Message Security
async function testErrorMessageSecurity() {
  logSection('SECTION 6: Error Message Security Testing');

  try {
    // Test 6.1: Generic authentication errors
    log('\n6.1 Generic Authentication Errors', colors.yellow);
    
    const wrongPasswordResponse = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
      password: 'WrongPassword123!',
    });
    
    const unknownEmailResponse = await makeRequest('/auth/login', 'POST', {
      email: 'nonexistent@example.com',
      password: 'SomePassword123!',
    });
    
    assertTest(
      wrongPasswordResponse.body.message === unknownEmailResponse.body.message,
      'Same error message for wrong password and unknown email'
    );
    
    assertTest(
      wrongPasswordResponse.body.message === 'Invalid email or password',
      'Generic error message used'
    );

    // Test 6.2: No internal error exposure
    log('\n6.2 No Internal Error Exposure', colors.yellow);
    // Errors should not expose stack traces or internal details
    assertTest(!wrongPasswordResponse.body.stack, 'No stack trace in error response');
    assertTest(!unknownEmailResponse.body.stack, 'No stack trace in error response');

  } catch (error) {
    log(`✗ Error in error message security tests: ${error.message}`, colors.red);
    testsFailed++;
  }
}

// Run all tests
async function runAllTests() {
  console.log('\n');
  log('╔══════════════════════════════════════════════════════════════════╗', colors.bold + colors.magenta);
  log('║      PHASE 07: SECURITY REVIEW AND HARDENING TEST SUITE         ║', colors.bold + colors.magenta);
  log('╚══════════════════════════════════════════════════════════════════╝', colors.bold + colors.magenta);
  console.log('\n');

  log('Testing authentication and authorization security...', colors.yellow);
  console.log('\n');

  await testRegistrationSecurity();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  const validToken = await testLoginSecurity();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testJWTSecurity(validToken);
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testRBAC();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testPasswordSecurity();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testErrorMessageSecurity();

  // Final summary
  logSection('TEST SUMMARY');
  
  const totalTests = testsPassed + testsFailed;
  const passRate = totalTests > 0 ? ((testsPassed / totalTests) * 100).toFixed(1) : 0;
  
  log(`\nTests Passed: ${testsPassed}`, colors.green);
  log(`Tests Failed: ${testsFailed}`, testsFailed > 0 ? colors.red : colors.green);
  log(`Total Tests: ${totalTests}`, colors.blue);
  log(`Pass Rate: ${passRate}%`, passRate >= 95 ? colors.green : colors.yellow);
  
  if (testsFailed === 0) {
    log('\n✓ All security tests passed!', colors.bold + colors.green);
  } else {
    log(`\n⚠ ${testsFailed} security test(s) failed!`, colors.bold + colors.red);
  }
  
  console.log('\n');
}

// Run tests
runAllTests().catch(error => {
  log(`\nFatal error: ${error.message}`, colors.red);
  console.error(error);
  process.exit(1);
});
