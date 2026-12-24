/**
 * Manual RBAC and Protected Endpoints Test Script
 * 
 * This script tests role-based access control via HTTP
 * 
 * Prerequisites:
 * 1. Database must be running and migrated
 * 2. Backend server must be running (npm run start:dev)
 * 3. Test users must exist (run seed script)
 * 
 * Usage: node test-rbac.js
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

let customerToken = null;
let adminToken = null;

async function testLogin() {
  logSection('STEP 1: Login as Customer and Admin');

  try {
    // Login as customer
    log('\n1a. Login as Customer...', colors.yellow);
    const customerResponse = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
      password: 'CustomerSecure123!',
    });

    if (customerResponse.statusCode === 200) {
      customerToken = customerResponse.body.data.accessToken;
      log('✓ Customer login successful', colors.green);
      console.log('  Token preview:', customerToken.substring(0, 50) + '...');
    } else {
      log('✗ Customer login failed', colors.red);
      console.log('  Response:', JSON.stringify(customerResponse.body, null, 2));
      return false;
    }

    // Login as admin
    log('\n1b. Login as Admin...', colors.yellow);
    const adminResponse = await makeRequest('/auth/login', 'POST', {
      email: 'admin@ecocart.com',
      password: 'AdminSecure123!',
    });

    if (adminResponse.statusCode === 200) {
      adminToken = adminResponse.body.data.accessToken;
      log('✓ Admin login successful', colors.green);
      console.log('  Token preview:', adminToken.substring(0, 50) + '...');
    } else {
      log('✗ Admin login failed', colors.red);
      console.log('  Response:', JSON.stringify(adminResponse.body, null, 2));
      return false;
    }

    return true;
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
    return false;
  }
}

async function testAuthMe() {
  logSection('STEP 2: Test /auth/me Endpoint');

  try {
    // Test without token
    log('\n2a. Access /auth/me without token...', colors.yellow);
    const noTokenResponse = await makeRequest('/auth/me', 'GET');
    
    if (noTokenResponse.statusCode === 401) {
      log('✓ Correctly returns 401 without token', colors.green);
    } else {
      log(`✗ Expected 401, got ${noTokenResponse.statusCode}`, colors.red);
    }

    // Test with invalid token
    log('\n2b. Access /auth/me with invalid token...', colors.yellow);
    const invalidTokenResponse = await makeRequest('/auth/me', 'GET', null, 'invalid-token');
    
    if (invalidTokenResponse.statusCode === 401) {
      log('✓ Correctly returns 401 with invalid token', colors.green);
    } else {
      log(`✗ Expected 401, got ${invalidTokenResponse.statusCode}`, colors.red);
    }

    // Test with customer token
    log('\n2c. Access /auth/me with customer token...', colors.yellow);
    const customerMeResponse = await makeRequest('/auth/me', 'GET', null, customerToken);
    
    if (customerMeResponse.statusCode === 200) {
      log('✓ Customer can access /auth/me', colors.green);
      console.log('  User:', JSON.stringify(customerMeResponse.body.data, null, 2));
      
      if (customerMeResponse.body.data.role === 'CUSTOMER') {
        log('✓ Role is CUSTOMER', colors.green);
      } else {
        log('✗ Role is not CUSTOMER', colors.red);
      }

      if (!customerMeResponse.body.data.passwordHash) {
        log('✓ Password hash not exposed', colors.green);
      } else {
        log('✗ WARNING: Password hash exposed!', colors.red);
      }
    } else {
      log(`✗ Expected 200, got ${customerMeResponse.statusCode}`, colors.red);
    }

    // Test with admin token
    log('\n2d. Access /auth/me with admin token...', colors.yellow);
    const adminMeResponse = await makeRequest('/auth/me', 'GET', null, adminToken);
    
    if (adminMeResponse.statusCode === 200) {
      log('✓ Admin can access /auth/me', colors.green);
      
      if (adminMeResponse.body.data.role === 'ADMIN') {
        log('✓ Role is ADMIN', colors.green);
      } else {
        log('✗ Role is not ADMIN', colors.red);
      }
    } else {
      log(`✗ Expected 200, got ${adminMeResponse.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testCustomerEndpoint() {
  logSection('STEP 3: Test /access/customer Endpoint');

  try {
    // Test without token
    log('\n3a. Access /access/customer without token...', colors.yellow);
    const noTokenResponse = await makeRequest('/access/customer', 'GET');
    
    if (noTokenResponse.statusCode === 401) {
      log('✓ Correctly returns 401 without token', colors.green);
    } else {
      log(`✗ Expected 401, got ${noTokenResponse.statusCode}`, colors.red);
    }

    // Test with customer token
    log('\n3b. Access /access/customer with CUSTOMER token...', colors.yellow);
    const customerResponse = await makeRequest('/access/customer', 'GET', null, customerToken);
    
    if (customerResponse.statusCode === 200) {
      log('✓ Customer can access customer endpoint', colors.green);
      console.log('  Response:', JSON.stringify(customerResponse.body, null, 2));
    } else {
      log(`✗ Expected 200, got ${customerResponse.statusCode}`, colors.red);
      console.log('  Response:', JSON.stringify(customerResponse.body, null, 2));
    }

    // Test with admin token
    log('\n3c. Access /access/customer with ADMIN token...', colors.yellow);
    const adminResponse = await makeRequest('/access/customer', 'GET', null, adminToken);
    
    if (adminResponse.statusCode === 200) {
      log('✓ Admin can access customer endpoint', colors.green);
      console.log('  Response:', JSON.stringify(adminResponse.body, null, 2));
    } else {
      log(`✗ Expected 200, got ${adminResponse.statusCode}`, colors.red);
      console.log('  Response:', JSON.stringify(adminResponse.body, null, 2));
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testAdminEndpoint() {
  logSection('STEP 4: Test /access/admin Endpoint');

  try {
    // Test without token
    log('\n4a. Access /access/admin without token...', colors.yellow);
    const noTokenResponse = await makeRequest('/access/admin', 'GET');
    
    if (noTokenResponse.statusCode === 401) {
      log('✓ Correctly returns 401 without token', colors.green);
    } else {
      log(`✗ Expected 401, got ${noTokenResponse.statusCode}`, colors.red);
    }

    // Test with customer token
    log('\n4b. Access /access/admin with CUSTOMER token...', colors.yellow);
    const customerResponse = await makeRequest('/access/admin', 'GET', null, customerToken);
    
    if (customerResponse.statusCode === 403) {
      log('✓ Customer correctly denied access (403)', colors.green);
      console.log('  Message:', customerResponse.body.message);
    } else {
      log(`✗ Expected 403, got ${customerResponse.statusCode}`, colors.red);
      console.log('  Response:', JSON.stringify(customerResponse.body, null, 2));
    }

    // Test with admin token
    log('\n4c. Access /access/admin with ADMIN token...', colors.yellow);
    const adminResponse = await makeRequest('/access/admin', 'GET', null, adminToken);
    
    if (adminResponse.statusCode === 200) {
      log('✓ Admin can access admin endpoint', colors.green);
      console.log('  Response:', JSON.stringify(adminResponse.body, null, 2));
    } else {
      log(`✗ Expected 200, got ${adminResponse.statusCode}`, colors.red);
      console.log('  Response:', JSON.stringify(adminResponse.body, null, 2));
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testRegressionPublicEndpoints() {
  logSection('STEP 5: Regression Test - Public Endpoints');

  try {
    // Test registration still works
    log('\n5a. Test registration endpoint (public)...', colors.yellow);
    const uniqueEmail = `test-rbac-${Date.now()}@example.com`;
    
    const registerResponse = await makeRequest('/auth/register', 'POST', {
      fullName: 'RBAC Test User',
      email: uniqueEmail,
      password: 'TestPassword123!',
    });

    if (registerResponse.statusCode === 201) {
      log('✓ Registration still works', colors.green);
      
      if (registerResponse.body.data.role === 'CUSTOMER') {
        log('✓ Default role is still CUSTOMER', colors.green);
      } else {
        log('✗ Default role is not CUSTOMER', colors.red);
      }
    } else {
      log(`✗ Registration failed with status ${registerResponse.statusCode}`, colors.red);
    }

    // Test login still works
    log('\n5b. Test login endpoint (public)...', colors.yellow);
    const loginResponse = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
      password: 'CustomerSecure123!',
    });

    if (loginResponse.statusCode === 200) {
      log('✓ Login still works', colors.green);
      
      if (loginResponse.body.data.accessToken) {
        log('✓ Access token still returned', colors.green);
      } else {
        log('✗ No access token in response', colors.red);
      }
    } else {
      log(`✗ Login failed with status ${loginResponse.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function runAllTests() {
  console.log('\n');
  log('╔════════════════════════════════════════════════════════════╗', colors.bold + colors.blue);
  log('║          ECO-CART RBAC - INTEGRATION TESTS                 ║', colors.bold + colors.blue);
  log('╚════════════════════════════════════════════════════════════╝', colors.bold + colors.blue);
  console.log('\n');

  log('Prerequisites:', colors.yellow);
  log('  • Backend server running on http://localhost:3000', colors.yellow);
  log('  • Database migrated and seeded', colors.yellow);
  log('  • Admin and customer accounts exist', colors.yellow);
  console.log('\n');

  // Run tests sequentially
  const loginSuccess = await testLogin();
  
  if (!loginSuccess) {
    log('\nCannot proceed without valid tokens. Please check server and credentials.', colors.red);
    return;
  }

  await new Promise(resolve => setTimeout(resolve, 500));
  await testAuthMe();
  
  await new Promise(resolve => setTimeout(resolve, 500));
  await testCustomerEndpoint();
  
  await new Promise(resolve => setTimeout(resolve, 500));
  await testAdminEndpoint();
  
  await new Promise(resolve => setTimeout(resolve, 500));
  await testRegressionPublicEndpoints();

  // Summary
  logSection('TEST SUMMARY');
  log('All RBAC tests completed!', colors.green);
  log('\nAccess Control Matrix:', colors.yellow);
  log('  PUBLIC    → /auth/register ✓', colors.green);
  log('  PUBLIC    → /auth/login ✓', colors.green);
  log('  CUSTOMER  → /auth/me ✓', colors.green);
  log('  ADMIN     → /auth/me ✓', colors.green);
  log('  CUSTOMER  → /access/customer ✓', colors.green);
  log('  ADMIN     → /access/customer ✓', colors.green);
  log('  CUSTOMER  → /access/admin ✗ (403)', colors.yellow);
  log('  ADMIN     → /access/admin ✓', colors.green);
  console.log('\n');
}

// Run tests
runAllTests().catch(error => {
  log(`\nFatal error: ${error.message}`, colors.red);
  console.error(error);
  process.exit(1);
});
