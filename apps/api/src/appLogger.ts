import { ConsoleLogger } from "@nestjs/common"
import { COUCH_ACCESS_SECRET_HEADER } from "./couch/couch.service.js"

/** Masks the CouchDB access secret: nano keeps a request's headers on its error and masks only Authorization and cookie. */
export const createAppLogger = () =>
  new ConsoleLogger({ redact: [COUCH_ACCESS_SECRET_HEADER] })
