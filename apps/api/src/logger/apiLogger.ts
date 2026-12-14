import { ConsoleLogger, type LogLevel } from "@nestjs/common"
import { toStackWithCauses } from "./stackWithCauses.js"

/**
 * The API's logger. It prints a logged error as its stack and the stack of
 * each cause, and never the other fields of an error: they can hold a
 * request's credentials. It also covers the errors that Nest logs itself.
 */
export class ApiLogger extends ConsoleLogger {
  protected override stringifyMessage(message: unknown, logLevel: LogLevel) {
    return message instanceof Error
      ? this.colorize(toStackWithCauses(message), logLevel)
      : super.stringifyMessage(message, logLevel)
  }
}
