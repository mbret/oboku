import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { Test } from "@nestjs/testing"
import { AppConfigService } from "../config/AppConfigService.js"
import { CoversFsService } from "./covers-fs.service.js"

const COVER = Buffer.from("cover")

const createService = async () => {
  const coversDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "oboku-covers-fs-"),
  )
  onTestFinished(function removeCoversDirectory() {
    return fs.promises.rm(coversDir, { recursive: true, force: true })
  })
  const module = await Test.createTestingModule({
    providers: [
      CoversFsService,
      { provide: AppConfigService, useValue: { COVERS_DIR: coversDir } },
    ],
  }).compile()

  return { service: module.get(CoversFsService), coversDir }
}

describe("CoversFsService", () => {
  it.each([
    ["a UUID", "cover-ab12-1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed"],
    ["a CouchDB id", "cover-ab12-5bd5e930810a42af978796ad8fdc0de9"],
    ["an RxDB id", "cover-ab12-abcdefghij:1640995200000"],
  ])(
    "names the file of a key that ends with %s after the key",
    async (_id, key) => {
      const { service, coversDir } = await createService()

      await service.saveCover(COVER, key)

      expect(await fs.promises.readdir(coversDir)).toEqual([`${key}.webp`])
    },
  )

  it("saves, reads and deletes a key that holds separators as one file", async () => {
    const { service, coversDir } = await createService()
    const key = "cover-ab12-a/../b"

    await service.saveCover(COVER, key)

    expect(await fs.promises.readdir(coversDir)).toEqual([
      "cover-ab12-a_.._b.webp",
    ])
    expect(await service.isCoverExist(key)).toBe(true)
    expect(await service.getCover(key)).toEqual(COVER)

    await service.deleteCovers([key])

    expect(await fs.promises.readdir(coversDir)).toEqual([])
  })
})
