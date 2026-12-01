import { listKoofrPlaces } from "@oboku/shared"
import type { TestConnectionFn } from "../../../connectors/TestConnection"

export const testKoofrConnection: TestConnectionFn = async ({
  username,
  password,
}) => {
  try {
    await listKoofrPlaces({ username, password })
    return true
  } catch {
    return false
  }
}
