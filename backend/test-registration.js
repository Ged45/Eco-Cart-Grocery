/**
 * Manual Registration API Test Script
 * 
 * Tests the registration endpoint directly via HTTP
 * 
 * Prerequisites:
 * 1. Database must be running and migrated
 * 2. Backend server must be running (npm run start:dev)
 * 
 * Usage: node test-registration.js
 */

const http = require('http');

const BASE_URL = 'localhost';
const PORT = 3000;
const API_VERSION = 'v1';

// ANSI color codes
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[36m',
  bold: '\x1b[1m',
};

function log(message, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

function logSection(title) {
  console.log('\n' + '='.repeat(60));
  log(title, colors.bold + colors.blue);
  console.log('='.repeat(60));
}

function makeRequest(path, method, data = null) {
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

async function testSuccessfulRegistration() {
  logSection('TEST 1: Successful Registration');
  
  const uniqueEmail = `test-${Date.now()}@example.com`;
  
  try {
    const response = await makeRequest('/auth/register', 'POST', {
      fullName: 'Test User',
      email: uniqueEmail,
      password: 'TestPassword123!',
    });

    console.log('Status Code:', response.statusCode);
    console.log('Response:', JSON.stringify(response.body, null, 2));

    if (response.statusCode === 201) {
      log('✓ Registration successful', colors.green);
      
      if (response.body.data?.role === 'CUSTOMER') {
        log('✓ Default role is CUSTOMER', colors.green);
      }
      
      if (!response.body.data?.passwordHash) {
        log('✓ Password hash not exposed', colors.green);
      }
    } else {
      log('✗ Unexpected status code', colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testDuplicateEmail() {
  logSection('TEST 2: Duplicate Email');
  
  const email = 'duplicate@example.com';
  
  try {
    // First registration
    await makeRequest('/auth/register', 'POST', {
      fullName: 'First User',
      email: email,
      password: 'Password123!',
    });

    // Try duplicate
    const response = await makeRequest('/auth/register', 'POST', {
      fullName: 'Second User',
      email: email,
      password: 'Password123!',
    });

    console.log('Status Code:', response.statusCode);

    if (response.statusCode === 409) {
      log('✓ Duplicate email correctly rejected with 409', colors.green);
    } else {
      log(`✗ Expected 409, got ${response.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testInvalidEmail() {
  logSection('TEST 3: Invalid Email');
  
  try {
    const response = await makeRequest('/auth/register', 'POST', {
      fullName: 'Invalid Email User',
      email: 'not-an-email',
      password: 'Password123!',
    });

    console.log('Status Code:', response.statusCode);

    if (response.statusCode === 400) {
      log('✓ Invalid email correctly rejected with 400', colors.green);
    } else {
      log(`✗ Expected 400, got ${response.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testWeakPassword() {
  logSection('TEST 4: Weak Password');
  
  try {
    const response = await makeRequest('/auth/register', 'POST', {
      fullName: 'Weak Password User',
      email: `weak-${Date.now()}@example.com`,
      password: 'weak',
    });

    console.log('Status Code:', response.statusCode);

    if (response.statusCode === 400) {
      log('✓ Weak password correctly rejected with 400', colors.green);
    } else {
      log(`✗ Expected 400, got ${response.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function runAllTests() {
  console.log('\n');
  log('╔════════════════════════════════════════════════════════════╗', colors.bold + colors.blue);
  log('║      ECO-CART REGISTRATION API - INTEGRATION TESTS         ║', colors.bold + colors.blue);
  log('╚════════════════════════════════════════════════════════════╝', colors.bold + colors.blue);
  console.log('\n');

  await testSuccessfulRegistration();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testDuplicateEmail();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testInvalidEmail();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testWeakPassword();

  logSection('TESTS COMPLETE');
  log('All registration tests completed!', colors.green);
  console.log('\n');
}

runAllTests().catch(error => {
  log(`\nFatal error: ${error.message}`, colors.red);
  console.error(error);
  process.exit(1);
});
