import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { TokensService } from './tokens.service';
import { UsersService } from '../users/users.service';

describe('AuthService', () => {
  const users = { findByEmail: jest.fn(), create: jest.fn() };
  const tokens = { issue: jest.fn() };
  const service = new AuthService(
    users as unknown as UsersService,
    tokens as unknown as TokensService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('register', () => {
    const dto: RegisterDto = {
      email: 'minh@example.com',
      password: 'matkhau123',
      fullName: 'Minh',
    };

    it('hashes the password with argon2id and creates the user', async () => {
      users.findByEmail.mockResolvedValue(null);
      users.create.mockImplementation((data: { email: string }) =>
        Promise.resolve({ id: 'u1', email: data.email }),
      );

      await service.register(dto);

      const arg = users.create.mock.calls[0][0] as {
        email: string;
        passwordHash: string;
      };
      expect(arg.passwordHash).not.toBe(dto.password);
      expect(arg.passwordHash.startsWith('$argon2id$')).toBe(true);
      await expect(argon2.verify(arg.passwordHash, dto.password)).resolves.toBe(
        true,
      );
    });

    it('rejects an email that is already registered', async () => {
      users.findByEmail.mockResolvedValue({ id: 'u1' });
      await expect(service.register(dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(users.create).not.toHaveBeenCalled();
    });

    it('maps a unique-constraint race (P2002) to a conflict', async () => {
      users.findByEmail.mockResolvedValue(null);
      users.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      await expect(service.register(dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('does not hide unexpected database errors', async () => {
      users.findByEmail.mockResolvedValue(null);
      users.create.mockRejectedValue(new Error('connection lost'));
      await expect(service.register(dto)).rejects.toThrow('connection lost');
    });
  });

  describe('login', () => {
    const dto: LoginDto = { email: 'minh@example.com', password: 'matkhau123' };
    let passwordHash: string;

    beforeAll(async () => {
      passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    });

    const activeUser = () => ({
      id: 'u1',
      email: 'minh@example.com',
      fullName: 'Minh',
      status: 'ACTIVE',
      passwordHash,
    });

    it('returns tokens and a public user for valid credentials', async () => {
      users.findByEmail.mockResolvedValue(activeUser());
      tokens.issue.mockResolvedValue({ accessToken: 'a' });

      const result = await service.login(dto);

      expect(tokens.issue).toHaveBeenCalledWith('u1');
      expect(result.user).toEqual({
        id: 'u1',
        email: 'minh@example.com',
        fullName: 'Minh',
      });
      expect(result.user).not.toHaveProperty('passwordHash');
    });

    it('rejects a wrong password with a generic message', async () => {
      users.findByEmail.mockResolvedValue(activeUser());
      await expect(
        service.login({ ...dto, password: 'sai-mat-khau' }),
      ).rejects.toThrow('Invalid email or password');
      expect(tokens.issue).not.toHaveBeenCalled();
    });

    it('rejects an unknown email with the same generic message', async () => {
      users.findByEmail.mockResolvedValue(null);
      await expect(service.login(dto)).rejects.toThrow(
        'Invalid email or password',
      );
      expect(tokens.issue).not.toHaveBeenCalled();
    });

    it('rejects a disabled account even with the right password', async () => {
      users.findByEmail.mockResolvedValue({
        ...activeUser(),
        status: 'DISABLED',
      });
      await expect(service.login(dto)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(tokens.issue).not.toHaveBeenCalled();
    });
  });
});

describe('RegisterDto', () => {
  it('trims and lowercases the email, and trims the name', async () => {
    const instance = plainToInstance(RegisterDto, {
      email: '  Minh@Example.COM ',
      password: 'matkhau123',
      fullName: '  Minh  ',
    });
    expect(await validate(instance)).toHaveLength(0);
    expect(instance.email).toBe('minh@example.com');
    expect(instance.fullName).toBe('Minh');
  });

  it('rejects a short password and an invalid email', async () => {
    const instance = plainToInstance(RegisterDto, {
      email: 'abc',
      password: '123',
      fullName: 'Minh',
    });
    const fields = (await validate(instance)).map((e) => e.property).sort();
    expect(fields).toEqual(['email', 'password']);
  });
});
