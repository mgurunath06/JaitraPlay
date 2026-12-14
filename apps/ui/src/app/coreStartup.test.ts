import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { expectedVersion, gitHead } from "../../electron/coreStartup";

const commit = "0123456789abcdef0123456789abcdef01234567";
const otherCommit = "fedcba9876543210fedcba9876543210fedcba98";
const ref = "refs/heads/windows-migration";
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "jaitra-core-startup-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it("reads a detached HEAD", async () => {
  const git = join(root, ".git");
  await mkdir(git);
  await writeFile(join(git, "HEAD"), `${commit}\n`);

  expect(await gitHead(root)).toBe(commit);
});

it("prefers the loose ref over the packed ref", async () => {
  const git = join(root, ".git");
  await mkdir(join(git, "refs", "heads"), { recursive: true });
  await writeFile(join(git, "HEAD"), `ref: ${ref}\n`);
  await writeFile(join(git, ...ref.split("/")), `${commit}\n`);
  await writeFile(join(git, "packed-refs"), `${otherCommit} ${ref}\n`);

  expect(await gitHead(root)).toBe(commit);
});

it("reads the exact ref from packed-refs", async () => {
  const git = join(root, ".git");
  await mkdir(git);
  await writeFile(join(git, "HEAD"), `ref: ${ref}\n`);
  await writeFile(join(git, "packed-refs"),
    `# pack-refs with: peeled fully-peeled sorted\n${otherCommit} ${ref}-old\n${commit} ${ref}\n`);

  expect(await gitHead(root)).toBe(commit);
});

it("uses the packaged Core version when Git metadata is absent", async () => {
  const dist = join(root, "dist-electron");
  await mkdir(dist);
  await writeFile(join(dist, "core-version.txt"), `${commit}\n`);

  expect(await gitHead(root)).toBeNull();
  expect(await expectedVersion(root)).toBe(commit);
});
