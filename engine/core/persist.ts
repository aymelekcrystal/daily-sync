import { execFileSync } from "node:child_process";

/** Commit the profile state and push; throws when the push fails (callers then do nothing irreversible). */
export function gitPersist(root: string) {
  return async (why: string): Promise<void> => {
    const git = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "pipe" }).toString();
    git("add", "profile");
    if (!git("status", "--porcelain", "profile").trim()) return;
    git("-c", "user.name=daily-sync", "-c", "user.email=daily-sync@users.noreply.github.com", "commit", "-q", "-m", `state: ${why}`);
    for (let i = 0; i < 3; i++) {
      try {
        git("pull", "-q", "--rebase");
        git("push", "-q");
        return;
      } catch (e) {
        if (i === 2) throw new Error(`state push failed: ${(e as Error).message.split("\n")[0]}`);
      }
    }
  };
}
