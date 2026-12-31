/**
 * Manual Login API Test Script
 * 
 * This script tests the login endpoint directly via HTTP
 * to verify functionality when Jest tests are blocked by ESM compatibility
 * 
 * Prerequisites:
 * 1. Database must be running and migrated
 * 2. Backend server must be running (npm run start:dev)
 * 3. At least one user must exist (run registration or seed script first)
 * 
 * Usage: node test-login.js
 */

const http = require('http');

const BASE_URL = 'localhost';
const PORT = 3000;
const API_VERSION = 'v1';

// ANSI color codes for terminal output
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

async function testLoginSuccess() {
  logSection('TEST 1: Successful Login (Customer)');
  
  try {
    const response = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
      password: 'CustomerSecure123!',
    });

    console.log('Status Code:', response.statusCode);
    console.log('Response:', JSON.stringify(response.body, null, 2));

    if (response.statusCode === 200) {
      log('✓ Login successful', colors.green);
      
      if (response.body.data?.accessToken) {
        log('✓ Access token received', colors.green);
        console.log('  Token preview:', response.body.data.accessToken.substring(0, 50) + '...');
      } else {
        log('✗ Access token missing', colors.red);
      }

      if (response.body.data?.user) {
        log('✓ User information returned', colors.green);
        console.log('  User ID:', response.body.data.user.id);
        console.log('  Email:', response.body.data.user.email);
        console.log('  Role:', response.body.data.user.role);
        
        if (response.body.data.user.passwordHash) {
          log('✗ WARNING: Password hash exposed in response!', colors.red);
        } else {
          log('✓ Password hash not exposed', colors.green);
        }
      }

      if (response.body.data?.tokenType === 'Bearer') {
        log('✓ Token type is Bearer', colors.green);
      }

      if (response.body.data?.expiresIn) {
        log(`✓ Token expires in ${response.body.data.expiresIn} seconds`, colors.green);
      }

      return response.body.data?.accessToken;
    } else {
      log('✗ Unexpected status code', colors.red);
      return null;
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
    return null;
  }
}

async function testLoginAdmin() {
  logSection('TEST 2: Admin Login');
  
  try {
    const response = await makeRequest('/auth/login', 'POST', {
      email: 'admin@ecocart.com',
      password: 'AdminSecure123!',
    });

    console.log('Status Code:', response.statusCode);

    if (response.statusCode === 200) {
      log('✓ Admin login successful', colors.green);
      
      if (response.body.data?.user?.role === 'ADMIN') {
        log('✓ User has ADMIN role', colors.green);
      } else {
        log('✗ User does not have ADMIN role', colors.red);
      }

      return response.body.data?.accessToken;
    } else {
      log(`✗ Login failed with status ${response.statusCode}`, colors.red);
      console.log('Response:', JSON.stringify(response.body, null, 2));
      return null;
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
    return null;
  }
}

async function testInvalidEmail() {
  logSection('TEST 3: Invalid Email');
  
  try {
    const response = await makeRequest('/auth/login', 'POST', {
      email: 'nonexistent@example.com',
      password: 'SomePassword123!',
    });

    console.log('Status Code:', response.statusCode);
    console.log('Response:', JSON.stringify(response.body, null, 2));

    if (response.statusCode === 401) {
      log('✓ Returns 401 for invalid email', colors.green);
      
      if (response.body.message === 'Invalid email or password') {
        log('✓ Generic error message used', colors.green);
      } else {
        log('✗ Error message reveals too much information', colors.red);
      }
    } else {
      log(`✗ Expected 401, got ${response.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testInvalidPassword() {
  logSection('TEST 4: Invalid Password');
  
  try {
    const response = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
      password: 'WrongPassword123!',
    });

    console.log('Status Code:', response.statusCode);
    console.log('Response:', JSON.stringify(response.body, null, 2));

    if (response.statusCode === 401) {
      log('✓ Returns 401 for invalid password', colors.green);
      
      if (response.body.message === 'Invalid email or password') {
        log('✓ Generic error message used (doesn\'t reveal password is wrong)', colors.green);
      } else {
        log('✗ Error message reveals too much information', colors.red);
      }
    } else {
      log(`✗ Expected 401, got ${response.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testMissingEmail() {
  logSection('TEST 5: Missing Email');
  
  try {
    const response = await makeRequest('/auth/login', 'POST', {
      password: 'SomePassword123!',
    });

    console.log('Status Code:', response.statusCode);
    console.log('Response:', JSON.stringify(response.body, null, 2));

    if (response.statusCode === 400) {
      log('✓ Returns 400 for missing email', colors.green);
    } else {
      log(`✗ Expected 400, got ${response.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testMissingPassword() {
  logSection('TEST 6: Missing Password');
  
  try {
    const response = await makeRequest('/auth/login', 'POST', {
      email: 'customer@ecocart.com',
    });

    console.log('Status Code:', response.statusCode);
    console.log('Response:', JSON.stringify(response.body, null, 2));

    if (response.statusCode === 400) {
      log('✓ Returns 400 for missing password', colors.green);
    } else {
      log(`✗ Expected 400, got ${response.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testMalformedEmail() {
  logSection('TEST 7: Malformed Email');
  
  try {
    const response = await makeRequest('/auth/login', 'POST', {
      email: 'not-an-email',
      password: 'SomePassword123!',
    });

    console.log('Status Code:', response.statusCode);
    console.log('Response:', JSON.stringify(response.body, null, 2));

    if (response.statusCode === 400) {
      log('✓ Returns 400 for malformed email', colors.green);
    } else {
      log(`✗ Expected 400, got ${response.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testEmailNormalization() {
  logSection('TEST 8: Email Normalization');
  
  try {
    const response = await makeRequest('/auth/login', 'POST', {
      email: 'CUSTOMER@ECOCART.COM',
      password: 'CustomerSecure123!',
    });

    console.log('Status Code:', response.statusCode);

    if (response.statusCode === 200) {
      log('✓ Login successful with uppercase email', colors.green);
      
      if (response.body.data?.user?.email === 'customer@ecocart.com') {
        log('✓ Email normalized to lowercase', colors.green);
      } else {
        log('✗ Email not normalized', colors.red);
      }
    } else {
      log(`✗ Expected 200, got ${response.statusCode}`, colors.red);
    }
  } catch (error) {
    log(`✗ Error: ${error.message}`, colors.red);
  }
}

async function testJWTVerification(token) {
  logSection('TEST 9: JWT Token Structure');
  
  if (!token) {
    log('⊘ Skipped: No token available', colors.yellow);
    return;
  }

  try {
    const parts = token.split('.');
    
    if (parts.length === 3) {
      log('✓ Token has 3 parts (header.payload.signature)', colors.green);
      
      // Decode payload (without verification)
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
      console.log('\nDecoded Payload:');
      console.log(JSON.stringify(payload, null, 2));
      
      if (payload.sub) {
        log('✓ Payload contains "sub" (user ID)', colors.green);
      } else {
        log('✗ Payload missing "sub"', colors.red);
      }

      if (payload.email) {
        log('✓ Payload contains email', colors.green);
      }

      if (payload.role) {
        log('✓ Payload contains role', colors.green);
      }

      if (payload.exp) {
        log('✓ Payload contains expiration (exp)', colors.green);
        const expiresAt = new Date(payload.exp * 1000);
        console.log('  Expires at:', expiresAt.toISOString());
      }

      if (payload.iat) {
        log('✓ Payload contains issued at (iat)', colors.green);
      }

      // Check for sensitive data
      if (payload.password || payload.passwordHash) {
        log('✗ WARNING: Sensitive data in JWT payload!', colors.red);
      } else {
        log('✓ No sensitive data in JWT payload', colors.green);
      }
    } else {
      log('✗ Token does not have 3 parts', colors.red);
    }
  } catch (error) {
    log(`✗ Error decoding token: ${error.message}`, colors.red);
  }
}

async function runAllTests() {
  console.log('\n');
  log('╔════════════════════════════════════════════════════════════╗', colors.bold + colors.blue);
  log('║          ECO-CART LOGIN API - INTEGRATION TESTS            ║', colors.bold + colors.blue);
  log('╚════════════════════════════════════════════════════════════╝', colors.bold + colors.blue);
  console.log('\n');

  log('Prerequisites:', colors.yellow);
  log('  • Backend server running on http://localhost:3000', colors.yellow);
  log('  • Database migrated and seeded', colors.yellow);
  log('  • Admin and customer accounts exist', colors.yellow);
  console.log('\n');

  let token = null;

  // Run tests sequentially
  token = await testLoginSuccess();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testLoginAdmin();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testInvalidEmail();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testInvalidPassword();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testMissingEmail();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testMissingPassword();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testMalformedEmail();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testEmailNormalization();
  await new Promise(resolve => setTimeout(resolve, 500));
  
  await testJWTVerification(token);

  // Summary
  logSection('TEST SUMMARY');
  log('All login API tests completed!', colors.green);
  log('\nNote: These are integration tests against a running server.', colors.yellow);
  log('For comprehensive testing, also run unit tests when Jest ESM', colors.yellow);
  log('compatibility is resolved.', colors.yellow);
  console.log('\n');
}

// Run tests
runAllTests().catch(error => {
  log(`\nFatal error: ${error.message}`, colors.red);
  console.error(error);
  process.exit(1);
});
