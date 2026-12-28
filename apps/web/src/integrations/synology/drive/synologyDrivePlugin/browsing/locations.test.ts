import { i18n } from "@lingui/core"
import { beforeAll, describe, expect, it } from "vitest"
import { activateLocale } from "../../../../../i18n/activateLocale"
import { toSynologyDriveNodes } from "./locations"

describe("toSynologyDriveNodes", () => {
  beforeAll(function activateFrench() {
    return activateLocale("fr")
  })

  it("names My Drive and Team Folders in the app's language, not with the names the server sends", () => {
    const nodes = toSynologyDriveNodes(
      [
        {
          id: "root:my-drive",
          name: "My Drive",
          type: "folder",
          hasChildren: true,
        },
        {
          id: "root:team-folders",
          name: "Team Folders",
          type: "folder",
          hasChildren: true,
        },
      ],
      { i18n },
    )

    expect(nodes.map((node) => node.label)).toEqual([
      "Mon Drive",
      "Dossiers d'équipe",
    ])
  })
})
