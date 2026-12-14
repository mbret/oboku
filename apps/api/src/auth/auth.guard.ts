import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  Logger,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import { JwtService, TokenExpiredError } from "@nestjs/jwt"
import { Request } from "express"
import { SecretsService } from "../config/SecretsService.js"
import { ACCESS_TOKEN_COOKIE } from "./auth-cookies.js"
import { toStackWithCauses } from "../http/stackWithCauses.js"

export const IS_PUBLIC_KEY = "isPublic"
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true)

export type TokenPayload = {
  name: string
  sub: string
  userId: number
  role?: string
  "couchdb.roles": string[]
}

export type AuthUser = TokenPayload & {
  email: string
}

export const WithAuthUser = createParamDecorator((_, req) => {
  return req.switchToHttp().getRequest().user
})

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name)

  constructor(
    private jwtService: JwtService,
    private reflector: Reflector,
    private secretsService: SecretsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])

    if (isPublic) {
      return true
    }

    const request = context.switchToHttp().getRequest()
    const token = this.extractToken(request)

    if (!token) {
      throw new UnauthorizedException()
    }

    try {
      const payload = await this.jwtService.verifyAsync<TokenPayload>(token, {
        publicKey: await this.secretsService.getJwtPublicKey(),
        algorithms: ["RS256"],
      })

      // Tokens issued before the userId migration don't carry this field.
      // Reject them so the client is forced to re-authenticate.
      // This guard can be removed once all active sessions have been refreshed.
      if (typeof payload.userId !== "number") {
        throw new UnauthorizedException()
      }

      request.user = {
        ...payload,
        email: payload.name,
      }
    } catch (error) {
      if (error instanceof TokenExpiredError) {
        throw new UnauthorizedException()
      }

      this.logger.error(
        "Could not authenticate a request",
        toStackWithCauses(error),
      )

      throw new UnauthorizedException()
    }

    return true
  }

  /**
   * Cookie first (the web app), `Authorization: Bearer` as fallback (the
   * admin app).
   */
  private extractToken(request: Request): string | undefined {
    const cookieToken: string | undefined =
      request.cookies?.[ACCESS_TOKEN_COOKIE]

    if (cookieToken) {
      return cookieToken
    }

    const [type, token] = request.headers.authorization?.split(" ") ?? []
    return type === "Bearer" ? token : undefined
  }
}
