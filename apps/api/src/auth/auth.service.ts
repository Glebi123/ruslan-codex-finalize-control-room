import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

import { AppConfigService } from "../config/app-config.service";
import { DatabaseService } from "../database/database.service";
import { SmsService } from "../integrations/sms/sms.service";
import { WhatsappService } from "../integrations/whatsapp/whatsapp.service";
import type { UserRole } from "./auth.types";
import { JwtService } from "./jwt.service";

type AuthUserRow = {
  id: string;
  role: UserRole;
  phone: string;
  full_name: string;
  password_hash?: string | null;
};

type SalesManagerContactRow = {
  sales_manager_id: string;
  user_id: string;
  full_name: string | null;
  phone: string;
  city_id: string | null;
  city_name: string | null;
};

type SpecialistWhitelistRow = {
  id: string;
  phone: string;
  city_id: string | null;
  full_name: string | null;
  sales_manager_id: string;
};

type SpecialistWhitelistCategoryRow = {
  category_id: string;
  monthly_fee_amount: string | number;
  lead_share_percent: string | number;
  call_share_percent: string | number;
  is_test_period: boolean;
  test_period_end_at: string | null;
};

const scrypt = promisify(scryptCallback);

@Injectable()
export class AuthService {
  constructor(
    private readonly appConfigService: AppConfigService,
    private readonly databaseService: DatabaseService,
    private readonly smsService: SmsService,
    private readonly whatsappService: WhatsappService,
    private readonly jwtService: JwtService,
  ) {}

  async requestWhatsappCode(input: {
    phone: string;
    role: UserRole;
    fullName?: string;
    cityId?: string;
  }) {
    const phone = normalizePhone(input.phone);
    await this.ensureUserForOtp({
      phone,
      role: input.role,
      fullName: input.fullName,
      cityId: input.cityId,
    });

    const code = String(randomInt(100000, 1000000));
    const codeHash = hashOtp(code);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.databaseService.query(
      `
        INSERT INTO auth_otp_codes (
          id,
          phone,
          role,
          code_hash,
          expires_at
        )
        VALUES ($1, $2, $3::user_role, $4, $5)
      `,
      [randomUUID(), phone, input.role, codeHash, expiresAt.toISOString()],
    );

    const isDevelopment = this.appConfigService.envName === "development";
    let deliveryChannel: "whatsapp" | "development" = isDevelopment
      ? "development"
      : "whatsapp";
    let testCode: string | undefined = isDevelopment ? code : undefined;

    try {
      await this.whatsappService.sendTextMessage({
        phone,
        text: `ECO-SERVICE ??? ?????: ${code}. ??? ????????? 10 ?????.`,
      });
    } catch (error) {
      if (!isDevelopment) {
        throw error;
      }
    }
    return {
      deliveryChannel,
      phone,
      expiresAt: expiresAt.toISOString(),
      ...(testCode ? { testCode } : {}),
    };
  }

  async requestSmsCode(input: {
    phone: string;
    role: UserRole;
    fullName?: string;
    cityId?: string;
  }) {
    // ТЗ раздел 3.1 пункт 1 и раздел 4.1 пункт 2: SMS OTP как базовый способ подтверждения
    const phone = normalizePhone(input.phone);
    await this.ensureUserForOtp({
      phone,
      role: input.role,
      fullName: input.fullName,
      cityId: input.cityId,
    });

    const code = String(randomInt(100000, 1000000));
    const codeHash = hashOtp(code);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.databaseService.query(
      `
        INSERT INTO auth_otp_codes (
          id,
          phone,
          role,
          code_hash,
          expires_at
        )
        VALUES ($1, $2, $3::user_role, $4, $5)
      `,
      [randomUUID(), phone, input.role, codeHash, expiresAt.toISOString()],
    );

    const delivery = await this.smsService.sendTextMessage({
      phone,
      text: `ECO-SERVICE code: ${code}. Valid for 10 minutes.`,
    });

    return {
      deliveryChannel: delivery.deliveryChannel,
      phone,
      expiresAt: expiresAt.toISOString(),
      ...(delivery.delivered ? {} : { testCode: code }),
    };
  }

  async verifyWhatsappCode(input: {
    phone: string;
    role: UserRole;
    code: string;
    fullName?: string;
  }) {
    const phone = normalizePhone(input.phone);
    const codeHash = hashOtp(input.code);

    const otpResult = await this.databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM auth_otp_codes
        WHERE phone = $1
          AND role = $2::user_role
          AND code_hash = $3
          AND used_at IS NULL
          AND expires_at > NOW()
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [phone, input.role, codeHash],
    );

    const otp = otpResult.rows[0];
    if (!otp) {
      throw new UnauthorizedException("Неверный или истекший код.");
    }

    await this.databaseService.query(
      `
        UPDATE auth_otp_codes
        SET used_at = NOW()
        WHERE id = $1
      `,
      [otp.id],
    );

    const user = await this.ensureUserForOtp({
      phone,
      role: input.role,
      fullName: input.fullName,
    });

    return this.jwtService.issueTokens({
      userId: user.id,
      role: user.role,
      phone: user.phone,
      fullName: user.full_name,
    });
  }

  async setSpecialistPassword(input: {
    phone: string;
    code: string;
    password: string;
  }) {
    // ТЗ раздел 4.1 пункт 2: первый вход арендатора через OTP с последующей установкой пароля
    const phone = normalizePhone(input.phone);
    const codeHash = hashOtp(input.code);

    const user = await this.findUserByPhoneAndRole(phone, "specialist");
    if (!user) {
      throw new BadRequestException("Специалист с этим номером не найден.");
    }

    const otp = await this.databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM auth_otp_codes
        WHERE phone = $1
          AND role = 'specialist'::user_role
          AND code_hash = $2
          AND used_at IS NULL
          AND expires_at > NOW()
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [phone, codeHash],
    );

    if (!otp.rows[0]) {
      throw new UnauthorizedException("Неверный или истекший код.");
    }

    const passwordHash = await hashPassword(input.password);

    await this.databaseService.withTransaction(async (client) => {
      await client.query(
        `
          UPDATE auth_otp_codes
          SET used_at = NOW()
          WHERE id = $1
        `,
        [otp.rows[0].id],
      );

      await client.query(
        `
          UPDATE users
          SET
            password_hash = $2,
            password_set_at = NOW(),
            updated_at = NOW()
          WHERE id = $1
        `,
        [user.id, passwordHash],
      );
    });

    return this.jwtService.issueTokens({
      userId: user.id,
      role: user.role,
      phone: user.phone,
      fullName: user.full_name,
    });
  }

  async loginSpecialistWithPassword(input: { phone: string; password: string }) {
    // ТЗ раздел 4.1 пункт 1: последующие входы арендатора по телефону и паролю
    const phone = normalizePhone(input.phone);
    const user = await this.findUserByPhoneAndRole(phone, "specialist");
    if (!user?.password_hash) {
      throw new UnauthorizedException("Пароль не установлен для этого номера.");
    }

    const isValid = await verifyPassword(input.password, user.password_hash);
    if (!isValid) {
      throw new UnauthorizedException("Неверный телефон или пароль.");
    }

    return this.jwtService.issueTokens({
      userId: user.id,
      role: user.role,
      phone: user.phone,
      fullName: user.full_name,
    });
  }

  private async ensureUserForOtp(input: {
    phone: string;
    role: UserRole;
    fullName?: string;
    cityId?: string;
  }) {
    const existing = await this.findUserByPhoneAndRole(input.phone, input.role);
    if (existing) {
      return existing;
    }

    if (input.role === "specialist") {
      return this.ensureSpecialistUserFromWhitelist(input);
    }

    if (input.role !== "client") {
      throw new BadRequestException("Пользователь с этим номером не найден.");
    }

    const userId = randomUUID();
    const fullName = input.fullName?.trim() || "Клиент ECO-SERVICE";

    await this.databaseService.withTransaction(async (client) => {
      await client.query(
        `
          INSERT INTO users (
            id,
            role,
            phone,
            full_name,
            is_active
          )
          VALUES ($1, 'client'::user_role, $2, $3, TRUE)
        `,
        [userId, input.phone, fullName],
      );

      await client.query(
        `
          INSERT INTO bonus_accounts (
            id,
            user_id,
            balance
          )
          VALUES ($1, $2, 0)
        `,
        [randomUUID(), userId],
      );
    });

    return {
      id: userId,
      role: "client" as const,
      phone: input.phone,
      full_name: fullName,
    };
  }

  private async ensureSpecialistUserFromWhitelist(input: {
    phone: string;
    role: UserRole;
    fullName?: string;
    cityId?: string;
  }) {
    // ТЗ раздел 5 пункт 2: арендатор может зарегистрироваться только если номер добавлен МП в whitelist.
    const whitelistResult = await this.databaseService.query<SpecialistWhitelistRow>(
      `
        SELECT
          whitelist.id::text AS id,
          whitelist.phone,
          whitelist.city_id::text AS city_id,
          NULL::text AS full_name,
          whitelist.added_by_manager_id::text AS sales_manager_id
        FROM specialist_phone_whitelist AS whitelist
        WHERE whitelist.phone = $1
          AND whitelist.is_active = TRUE
          AND ($2::uuid IS NULL OR whitelist.city_id IS NULL OR whitelist.city_id = $2::uuid)
        ORDER BY whitelist.created_at DESC
        LIMIT 1
      `,
      [input.phone, input.cityId ?? null],
    );

    const whitelist = whitelistResult.rows[0];
    if (!whitelist) {
      const managerContacts = await this.loadSalesManagerContacts(input.cityId);
      throw new BadRequestException({
        code: "SPECIALIST_WHITELIST_REQUIRED",
        phone: input.phone,
        cityId: input.cityId ?? null,
        managerContacts,
      });
    }

    const categoryResult = await this.databaseService.query<SpecialistWhitelistCategoryRow>(
      `
        SELECT
          category_id::text AS category_id,
          monthly_fee_amount,
          lead_share_percent,
          call_share_percent,
          is_test_period,
          test_period_end_at
        FROM specialist_phone_whitelist_categories
        WHERE whitelist_id = $1
        ORDER BY created_at ASC
      `,
      [whitelist.id],
    );

    const specialistUserId = randomUUID();
    const specialistId = randomUUID();
    const fullName =
      input.fullName?.trim() ||
      whitelist.full_name?.trim() ||
      "Специалист ECO-SERVICE";
    const testPeriodEndAt = categoryResult.rows
      .filter((row) => row.is_test_period && row.test_period_end_at)
      .map((row) => row.test_period_end_at as string)
      .sort()
      .at(-1);

    await this.databaseService.withTransaction(async (client) => {
      await client.query(
        `
          INSERT INTO users (
            id,
            role,
            phone,
            full_name,
            city_id,
            is_active
          )
          VALUES ($1, 'specialist'::user_role, $2, $3, $4::uuid, TRUE)
        `,
        [specialistUserId, input.phone, fullName, whitelist.city_id],
      );

      await client.query(
        `
          INSERT INTO specialists (
            id,
            user_id,
            description,
            rating,
            is_approved,
            is_on_test_period,
            test_period_end_at,
            bonus_balance
          )
          VALUES ($1, $2, '', 0, FALSE, $3, $4, 0)
        `,
        [
          specialistId,
          specialistUserId,
          Boolean(testPeriodEndAt),
          testPeriodEndAt ?? null,
        ],
      );

      for (const row of categoryResult.rows) {
        await client.query(
          `
            INSERT INTO specialist_categories (
              id,
              specialist_id,
              category_id,
              monthly_fee_amount,
              lead_share_percent,
              call_share_percent,
              is_active
            )
            VALUES ($1, $2, $3::uuid, $4, $5, $6, TRUE)
          `,
          [
            randomUUID(),
            specialistId,
            row.category_id,
            Number(row.monthly_fee_amount),
            Number(row.lead_share_percent),
            Number(row.call_share_percent),
          ],
        );
      }
    });

    return {
      id: specialistUserId,
      role: "specialist" as const,
      phone: input.phone,
      full_name: fullName,
    };
  }

  private async loadSalesManagerContacts(cityId?: string) {
    const result = await this.databaseService.query<SalesManagerContactRow>(
      `
        SELECT
          sales_managers.id::text AS sales_manager_id,
          users.id::text AS user_id,
          users.full_name,
          users.phone,
          sales_managers.city_id::text AS city_id,
          cities.name AS city_name
        FROM sales_managers
        INNER JOIN users ON users.id = sales_managers.user_id
        LEFT JOIN cities ON cities.id = sales_managers.city_id
        WHERE ($1::uuid IS NULL OR sales_managers.city_id = $1::uuid)
        ORDER BY users.full_name ASC NULLS LAST, users.phone ASC
      `,
      [cityId ?? null],
    );

    return result.rows.map((row) => ({
      salesManagerId: row.sales_manager_id,
      userId: row.user_id,
      fullName: row.full_name ?? "Менеджер продаж ECO-SERVICE",
      phone: row.phone,
      cityId: row.city_id,
      cityName: row.city_name,
    }));
  }

  private async findUserByPhoneAndRole(phone: string, role: UserRole) {
    const result = await this.databaseService.query<AuthUserRow>(
      `
        SELECT id, role::text AS role, phone, full_name, password_hash
        FROM users
        WHERE phone = $1
          AND role = $2::user_role
        LIMIT 1
      `,
      [phone, role],
    );

    return result.rows[0] ?? null;
  }
}

function hashOtp(code: string) {
  return createHash("sha256").update(code.trim()).digest("hex");
}

function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const normalized = `+${digits}`;
  if (normalized.length < 8) {
    throw new BadRequestException("???????????????????????? ?????????? ????????????????.");
  }
  return normalized;
}

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

async function verifyPassword(password: string, storedHash: string) {
  const [salt, expectedHash] = storedHash.split(":");
  if (!salt || !expectedHash) {
    return false;
  }

  const derived = (await scrypt(password, salt, 64)) as Buffer;
  const expected = Buffer.from(expectedHash, "hex");
  if (derived.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(derived, expected);
}
