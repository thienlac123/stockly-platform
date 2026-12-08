import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedRequest } from './authenticated-request';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  const jwt = { verifyAsync: jest.fn() };
  const prisma = { user: { findUnique: jest.fn() } };
  const guard = new JwtAuthGuard(
    jwt as unknown as JwtService,
    prisma as unknown as PrismaService,
  );

  const contextFor = (req: Partial<AuthenticatedRequest>) =>
    ({
      switchToHttp: () => ({ getRequest: () => req }),
    }) as unknown as ExecutionContext;

  const bearer = (token = 'tok'): Partial<AuthenticatedRequest> => ({
    headers: { authorization: `Bearer ${token}` },
  });

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('rejects a request without an Authorization header', async () => {
    await expect(
      guard.canActivate(contextFor({ headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
  });

  it('rejects a non-Bearer scheme', async () => {
    await expect(
      guard.canActivate(
        contextFor({ headers: { authorization: 'Basic abc' } }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
  });

  it('rejects an invalid or expired token without touching the database', async () => {
    jwt.verifyAsync.mockRejectedValue(new Error('jwt expired'));
    await expect(
      guard.canActivate(contextFor(bearer())),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a token without a subject', async () => {
    jwt.verifyAsync.mockResolvedValue({});
    await expect(
      guard.canActivate(contextFor(bearer())),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects when the user no longer exists', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'u1' });
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      guard.canActivate(contextFor(bearer())),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a disabled user even with a valid token', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'u1' });
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', status: 'DISABLED' });
    await expect(
      guard.canActivate(contextFor(bearer())),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts an active user and attaches it to the request', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'u1' });
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', status: 'ACTIVE' });
    const req = bearer();

    await expect(guard.canActivate(contextFor(req))).resolves.toBe(true);
    expect(req.user).toEqual({ id: 'u1' });
  });
});
