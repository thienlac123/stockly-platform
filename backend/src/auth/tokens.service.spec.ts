import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { hashToken, TokensService } from './tokens.service';

describe('TokensService', () => {
  const prisma = {
    refreshToken: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    user: { findUnique: jest.fn() },
  };
  const jwt = { signAsync: jest.fn() };
  const config = { getOrThrow: jest.fn() };

  const service = new TokensService(
    jwt as unknown as JwtService,
    prisma as unknown as PrismaService,
    config as unknown as ConfigService,
  );

  const record = (override: Record<string, unknown> = {}) => ({
    id: 't1',
    userId: 'u1',
    familyId: 'f1',
    tokenHash: 'h',
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    ...override,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    config.getOrThrow.mockImplementation((key: string) =>
      key === 'REFRESH_TOKEN_TTL_DAYS' ? 7 : 900,
    );
    jwt.signAsync.mockResolvedValue('access-token');
    prisma.refreshToken.create.mockResolvedValue({});
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    prisma.user.findUnique.mockResolvedValue({ status: 'ACTIVE' });
  });

  describe('rotate', () => {
    it('revokes the old token and issues a new one in the same family', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(record());

      const result = await service.rotate('raw-token');

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 't1', revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
      const created = prisma.refreshToken.create.mock.calls[0][0] as {
        data: { userId: string; familyId: string; tokenHash: string };
      };
      expect(created.data.userId).toBe('u1');
      expect(created.data.familyId).toBe('f1');
      expect(result.accessToken).toBe('access-token');
      expect(result.refreshToken).not.toBe('raw-token');
      expect(created.data.tokenHash).toBe(hashToken(result.refreshToken));
    });

    it('rejects an unknown token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);
      await expect(service.rotate('x')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('revokes the whole family when a revoked token is reused', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(
        record({ revokedAt: new Date() }),
      );

      await expect(service.rotate('stolen')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: 'f1', revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('rejects an expired token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(
        record({ expiresAt: new Date(Date.now() - 1000) }),
      );
      await expect(service.rotate('old')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('rejects when the user is disabled', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(record());
      prisma.user.findUnique.mockResolvedValue({ status: 'DISABLED' });

      await expect(service.rotate('t')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('treats a lost race as reuse and revokes the family', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(record());
      prisma.refreshToken.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.rotate('t')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledTimes(2);
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  describe('revokeByToken', () => {
    it('revokes the family of a known token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(record());
      await service.revokeByToken('t');
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: 'f1', revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
    });

    it('does nothing for an unknown token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);
      await service.revokeByToken('unknown');
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('hashToken', () => {
    it('is deterministic and never returns the raw token', () => {
      expect(hashToken('abc')).toBe(hashToken('abc'));
      expect(hashToken('abc')).not.toBe('abc');
    });
  });
});
