const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://stockly:stockly_dev@localhost:5432/stockly_test?schema=public';

// Chốt chặn 1: tên database phải kết thúc bằng _test.
const databaseName = new URL(TEST_DATABASE_URL).pathname.replace(/^\//, '');
if (!databaseName.endsWith('_test')) {
  throw new Error(
    `Refusing to run integration tests on database "${databaseName}": its name must end with "_test".`,
  );
}

// Ghi đè hẳn, để test không bao giờ dùng database trong file .env.
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET =
  'integration-test-secret-integration-test-secret';
process.env.JWT_ACCESS_TTL_SECONDS = '900';
process.env.REFRESH_TOKEN_TTL_DAYS = '7';
