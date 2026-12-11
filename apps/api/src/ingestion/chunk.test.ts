import { describe, expect, test } from "bun:test"
import { chunkPage } from "./chunk.js"
import { documentIdFromPath, splitPages } from "./parse.js"

const sample = `# Introduction (/docs)

Ampere is managed hosting for OpenClaw.

# Telegram (/docs/core-features/telegram)

## Setup [#setup]

Create a bot with @BotFather, copy the token, paste it into Channels > Telegram.

## Groups

Add the bot to a group.
`

describe("doc parsing", () => {
  test("splits the llms-full export on page headings", () => {
    const pages = splitPages(sample)
    expect(pages.map((page) => page.path)).toEqual(["/docs", "/docs/core-features/telegram"])
    expect(documentIdFromPath("/docs")).toBe("introduction")
    expect(documentIdFromPath("/docs/core-features/telegram")).toBe("core-features/telegram")
  })

  test("keeps the heading path on each chunk and drops the anchor suffix", () => {
    const page = splitPages(sample)[1]
    expect(page).toBeDefined()
    const chunks = chunkPage(page!, 2400, 320)
    expect(chunks.map((chunk) => chunk.section)).toEqual(["Setup", "Groups"])
    expect(chunks[0]?.content).toContain("# Telegram")
    expect(chunks[0]?.content).toContain("## Setup")
    expect(chunks[0]?.content).not.toContain("[#setup]")
    expect(chunks[0]?.content).not.toContain("Table of contents:")
    expect(chunks[0]?.toc).toEqual(["Setup", "Groups"])
    expect(chunks[0]?.anchor).toBe("setup")
    expect(chunks[1]?.anchor).toBe("groups")
    expect(chunks[0]?.embedText).toContain("Table of contents:")
    expect(chunks[0]?.embedText).toContain("- Setup")
    expect(chunks[0]?.embedText).toContain("- Groups")
    expect(chunks[1]?.embedText).toContain("- Setup")
  })
})
