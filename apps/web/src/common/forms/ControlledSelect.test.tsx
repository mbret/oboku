import { cleanup, render, screen } from "@testing-library/react"
import { useForm } from "react-hook-form"
import { afterEach, describe, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { ControlledSelect } from "./ControlledSelect"

const tagOptions = [
  { label: "Fantasy", value: "tag-fantasy", id: "tag-fantasy" },
  { label: "Comics", value: "tag-comics", id: "tag-comics" },
]

function TagsForm({
  tags,
  onSubmit,
}: {
  tags: string[]
  onSubmit: (data: { tags: string[] }) => void
}) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { control, handleSubmit } = useForm({ defaultValues: { tags } })

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <ControlledSelect
        name="tags"
        label="Tags"
        control={control}
        multiple
        options={tagOptions}
      />
      <button type="submit">Save</button>
    </form>
  )
}

describe("ControlledSelect", () => {
  afterEach(cleanup)

  it("shows only the values that match an option", () => {
    render(
      <TagsForm tags={["tag-fantasy", "tag-deleted"]} onSubmit={vi.fn()} />,
    )

    expect(screen.getByRole("combobox").textContent).toBe("Fantasy")
  })

  it("leaves out a value without an option when the user changes the selection", async () => {
    const onSubmit = vi.fn()
    render(
      <TagsForm tags={["tag-fantasy", "tag-deleted"]} onSubmit={onSubmit} />,
    )

    await userEvent.click(screen.getByRole("combobox"))
    await userEvent.click(screen.getByRole("option", { name: "Comics" }))
    await userEvent.keyboard("{Escape}")
    await userEvent.click(screen.getByRole("button", { name: "Save" }))

    await vi.waitFor(function expectSubmittedTags() {
      expect(onSubmit).toHaveBeenCalledWith(
        { tags: ["tag-fantasy", "tag-comics"] },
        expect.anything(),
      )
    })
  })
})
