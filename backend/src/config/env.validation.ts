import { Logger } from '@nestjs/common';

const logger = new Logger('EnvironmentValidation');

export function validateEnvironment() {
  const requiredVariables = [
    'DATABASE_URL',
    'JWT_SECRET',
    'JWT_EXPIRES_IN',
  ];

  const missingVariables: string[] = [];
  const warnings: string[] = [];

  // Check required variables
  for (const variable of requiredVariables) {
    if (!process.env[variable]) {
      missingVariables.push(variable);
    }
  }

  if (missingVariables.length > 0) {
    logger.error('❌ Missing required environment variables:');
    missingVariables.forEach((variable) => {
      logger.error(`   - ${variable}`);
    });
    throw new Error(
      `Missing required environment variables: ${missingVariables.join(', ')}`,
    );
  }

  // Security checks
  const jwtSecret = process.env.JWT_SECRET || '';
  
  // Check JWT secret strength
  if (jwtSecret.length < 32) {
    warnings.push('JWT_SECRET should be at least 32 characters for production');
  }

  // Check for default development secret
  if (
    jwtSecret.includes('development') ||
    jwtSecret.includes('change-in-production') ||
    jwtSecret === 'secret'
  ) {
    warnings.push(
      'JWT_SECRET appears to be a default development secret - CHANGE FOR PRODUCTION',
    );
  }

  // Check NODE_ENV
  const nodeEnv = process.env.NODE_ENV || 'development';
  if (nodeEnv === 'production' && warnings.length > 0) {
    logger.error('❌ Security warnings in PRODUCTION environment:');
    warnings.forEach((warning) => {
      logger.error(`   - ${warning}`);
    });
    throw new Error('Cannot start in production with security warnings');
  }

  if (warnings.length > 0) {
    logger.warn('⚠️  Environment warnings:');
    warnings.forEach((warning) => {
      logger.warn(`   - ${warning}`);
    });
  }

  logger.log('✓ Environment validation passed');
  
  return {
    valid: true,
    warnings,
  };
}
