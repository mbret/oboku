import { CouchRequestError } from "./couchRequestError.js"

export const couchAnswered = (status: number, reason?: string) =>
  new CouchRequestError(`CouchDB answered ${status}`, { status, reason })

export const couchMissingDatabase = () =>
  couchAnswered(404, "Database does not exist.")
