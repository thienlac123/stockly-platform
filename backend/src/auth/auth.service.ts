import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { argon2id, hash, verify } from 'argon2';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { TokensService } from './tokens.service';

@Injectable()
export class AuthService {
  // Hash giả để thời gian xử lý giống nhau dù email có tồn tại hay không.
  private readonly dummyHash = hash('timing-equalizer', { type: argon2id });

  constructor(
    private readonly users: UsersService,
    private readonly tokens: TokensService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.users.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await hash(dto.password, { type: argon2id });

    try {
      return await this.users.create({
        email: dto.email,
        passwordHash,
        fullName: dto.fullName,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
  }

  async login(dto: LoginDto) {
    const user = await this.users.findByEmail(dto.email);
    const hashToCheck = user?.passwordHash ?? (await this.dummyHash);
    const passwordOk = await verify(hashToCheck, dto.password).catch(
      () => false,
    );

    if (!user || !passwordOk || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = await this.tokens.issue(user.id);
    return {
      tokens,
      user: { id: user.id, email: user.email, fullName: user.fullName },
    };
  }
    refresh(rawToken: string) {
    return this.tokens.rotate(rawToken);
  }

  async logout(rawToken: string | undefined) {
    if (rawToken) {
      await this.tokens.revokeByToken(rawToken);
    }
  }
}