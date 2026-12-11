import type { LookupAddress } from "node:dns"
import type { NetworkInterfaceInfo } from "node:os"
import {
  createNonPublicAddressError,
  findNonPublicAddressError,
  isPublicAddress,
  lookupPublicAddress,
  NonPublicAddressError,
} from "./publicAddress.js"

const resolvedAddresses = vi.hoisted(() => ({
  current: [] as LookupAddress[],
}))

const serverInterfaceAddresses = vi.hoisted(() => {
  const current: Pick<NetworkInterfaceInfo, "address" | "family">[] = []

  return { current }
})

vi.mock("node:dns", () => ({
  lookup: (
    _hostname: string,
    _options: unknown,
    callback: (error: Error | null, addresses: LookupAddress[]) => void,
  ) => callback(null, resolvedAddresses.current),
}))

vi.mock("node:os", () => ({
  networkInterfaces: () => ({ eth0: serverInterfaceAddresses.current }),
}))

afterEach(() => {
  serverInterfaceAddresses.current = []
})

const lookup = (hostname: string, options: { all?: boolean } = {}) =>
  new Promise<{
    error: Error | null
    address: string | LookupAddress[]
    family?: number
  }>((resolve) => {
    lookupPublicAddress(hostname, options, (error, address, family) =>
      resolve({ error, address, family }),
    )
  })

describe("isPublicAddress", () => {
  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "2606:4700:4700::1111",
    "2001:4860:4860::8888",
    "::ffff:8.8.8.8",
    "64:ff9b::808:808",
  ])("accepts %s", (address) => {
    expect(isPublicAddress(address)).toBe(true)
  })

  it("refuses the server's own addresses, public ones included", () => {
    serverInterfaceAddresses.current = [
      { address: "93.184.215.14", family: "IPv4" },
      { address: "2606:2800:21f:cb07:6820:80da:af6b:8b2c", family: "IPv6" },
    ]

    expect(isPublicAddress("93.184.215.14")).toBe(false)
    expect(isPublicAddress("::ffff:93.184.215.14")).toBe(false)
    expect(isPublicAddress("64:ff9b::5db8:d70e")).toBe(false)
    expect(isPublicAddress("2606:2800:21f:cb07:6820:80da:af6b:8b2c")).toBe(
      false,
    )
  })

  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.10",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:a9fe:a9fe",
    "64:ff9b::a9fe:a9fe",
    "64:ff9b::10.0.0.5",
    "64:ff9b:1::a00:5",
    "100:0:0:1::1",
    "2001::1",
    "2001:2::1",
    "2001:db8::1",
    "2002:a00:1::1",
    "3fff::1",
    "5f00::1",
    "fd00::1",
    "fe80::1",
    "fec0::1",
    "ff02::1",
    "::ffff:0:a00:1",
    "4000::1",
    "not an address",
  ])("refuses %s", (address) => {
    expect(isPublicAddress(address)).toBe(false)
  })
})

describe("lookupPublicAddress", () => {
  it("answers with the first address of a public host", async () => {
    resolvedAddresses.current = [
      { address: "93.184.215.14", family: 4 },
      { address: "2606:2800:21f:cb07:6820:80da:af6b:8b2c", family: 6 },
    ]

    expect(await lookup("example.com")).toEqual({
      error: null,
      address: "93.184.215.14",
      family: 4,
    })
  })

  it("answers with every address when asked for all", async () => {
    resolvedAddresses.current = [{ address: "93.184.215.14", family: 4 }]

    const { address } = await lookup("example.com", { all: true })

    expect(address).toEqual([{ address: "93.184.215.14", family: 4 }])
  })

  it("refuses a host with any non-public address", async () => {
    resolvedAddresses.current = [
      { address: "93.184.215.14", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ]

    const { error } = await lookup("rebinding.example")

    expect(error).toBeInstanceOf(NonPublicAddressError)
  })

  it("refuses a host that resolves to the server itself", async () => {
    serverInterfaceAddresses.current = [
      { address: "93.184.215.14", family: "IPv4" },
    ]
    resolvedAddresses.current = [{ address: "93.184.215.14", family: 4 }]

    const { error } = await lookup("oboku.example")

    expect(error).toBeInstanceOf(NonPublicAddressError)
  })

  it("refuses a host that resolves to nothing", async () => {
    resolvedAddresses.current = []

    const { error } = await lookup("nowhere.example")

    expect(error).toBeInstanceOf(NonPublicAddressError)
  })
})

describe("findNonPublicAddressError", () => {
  it("finds the refusal itself", () => {
    const refusal = createNonPublicAddressError("10.0.0.5")

    expect(findNonPublicAddressError(refusal)).toBe(refusal)
  })

  it("finds the refusal that axios keeps as cause, under an error that copied its code", () => {
    const refusal = createNonPublicAddressError("10.0.0.5")
    const wrapped = Object.assign(
      new Error("request failed", {
        cause: new Error("connection failed", { cause: refusal }),
      }),
      { code: refusal.code },
    )

    expect(findNonPublicAddressError(wrapped)).toBe(refusal)
  })

  it("rebuilds the refusal of an error that only copied its code, as node-fetch does", () => {
    const copied = Object.assign(
      new Error("request to https://10.0.0.5/ failed"),
      { code: createNonPublicAddressError("10.0.0.5").code },
    )

    const refusal = findNonPublicAddressError(copied)

    expect(refusal).toBeInstanceOf(NonPublicAddressError)
    expect(refusal?.message).toBe("request to https://10.0.0.5/ failed")
  })

  it("finds nothing in other errors", () => {
    const refusedConnection = Object.assign(new Error("connect failed"), {
      code: "ECONNREFUSED",
    })

    expect(findNonPublicAddressError(refusedConnection)).toBeUndefined()
    expect(findNonPublicAddressError("ERR_NON_PUBLIC_ADDRESS")).toBeUndefined()
  })
})
