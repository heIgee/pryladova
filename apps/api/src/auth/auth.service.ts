import { Injectable, UnauthorizedException } from "@nestjs/common";
import { compare } from "bcryptjs";
import type { Response } from "express";
import { requirePanelAuth } from "../config.js";
import { ConfigService } from "../config.service.js";
import {
  createSessionToken,
  readSessionCookie,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from "./session.js";

@Injectable()
export class AuthService {
  constructor(private readonly configService: ConfigService) {}

  async login(password: string, response: Pick<Response, "cookie">): Promise<void> {
    const { panelPasswordHash, sessionSecret } = requirePanelAuth(this.configService.config);
    if (!(await compare(password, panelPasswordHash))) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const token = createSessionToken(sessionSecret);
    response.cookie(
      SESSION_COOKIE_NAME,
      token,
      sessionCookieOptions(this.configService.config.runtime.isProduction),
    );
  }

  logout(response: Pick<Response, "clearCookie">): void {
    const secure = this.configService.config.runtime.isProduction;
    response.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions(secure));
  }

  isAuthenticated(cookieHeader: string | undefined): boolean {
    const { sessionSecret } = requirePanelAuth(this.configService.config);
    return readSessionCookie(cookieHeader, sessionSecret);
  }
}
